import * as fs from 'fs';
import * as path from 'path';
import { Logger } from '../../core/log';
import { filesIn, ok } from './run';

const log = Logger.of(__filename);

/** The size of one send-results call: the service and proxies in front of it refuse very large requests. */
const MAX_BATCH_BYTES = 20 * 1024 * 1024;

/** Where and as what the Allure results are published. */
export type AllureSettings = { url: string; projectId: string; username: string; password: string };

/** The run, as the Allure report shows it in its executor widget. */
export type AllureExecution = { name: string; from: string };

/** Headers of a signed-in session: the cookies and the CSRF token. None when the service has no security. */
type Session = Record<string, string>;

/**
 * Publishes the run's Allure results to Allure Docker Service and has it generate the report, the same as
 * agentic-qa-java's AllurePublisher.publishAllureReports. The project's earlier results are cleaned first, so the
 * report shows this run (the service keeps the history of earlier reports).
 *
 * @param resultsDir - the allure-results folder
 * @param settings - the service (ALLURE_SERVICE_URL, ALLURE_PROJECT_ID, ALLURE_USERNAME, ALLURE_PASSWORD)
 * @param execution - the run's name and the pipeline job it came from
 * @returns the report's URL, or undefined when ALLURE_SERVICE_URL is empty or there are no results
 * @throws Error if the service refuses a call (the message has its status and answer)
 */
export async function publishAllureReports(
    resultsDir: string,
    settings: AllureSettings,
    execution: AllureExecution,
): Promise<string | undefined> {
    if (!settings.url) return skip('ALLURE_SERVICE_URL is empty');
    const files = filesIn(resultsDir);
    if (!files.length) return skip(`no results in ${resultsDir}`);
    const session = await signIn(settings);
    await ensureProject(settings, session);
    await call(settings, session, `clean-results?project_id=${encodeURIComponent(settings.projectId)}`);
    for (const batch of batches(resultsDir, files)) await sendResults(settings, session, batch);
    const url = await generateReport(settings, session, execution);
    log.info('Allure report published: {}', url);
    return url;
}

/** Logs why nothing was published. */
function skip(reason: string): undefined {
    log.warn('The Allure report was not published: {}', reason);
    return undefined;
}

/** Signs in when a user is set: the service answers with its token cookies and a CSRF token. */
async function signIn(settings: AllureSettings): Promise<Session> {
    if (!settings.username) return {};
    const response = await ok(
        await fetch(`${base(settings)}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: settings.username, password: settings.password }),
        }),
        'Allure login',
    );
    const cookies = response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]);
    const csrf = cookies.find((cookie) => cookie.startsWith('csrf_access_token='))?.split('=')[1] ?? '';
    return { Cookie: cookies.join('; '), 'X-CSRF-TOKEN': csrf };
}

/** Creates the project on the service if it does not have it yet. */
async function ensureProject(settings: AllureSettings, session: Session): Promise<void> {
    const id = encodeURIComponent(settings.projectId);
    const found = await fetch(`${base(settings)}/projects/${id}`, { headers: session });
    if (found.ok) return;
    await call(settings, session, 'projects', { id: settings.projectId });
}

/** The result files in groups of at most {@link MAX_BATCH_BYTES}, each file base64-encoded as the service wants. */
function* batches(dir: string, files: string[]): Generator<{ file_name: string; content_base64: string }[]> {
    let batch: { file_name: string; content_base64: string }[] = [];
    let bytes = 0;
    for (const file of files) {
        const content = fs.readFileSync(path.join(dir, file)).toString('base64');
        if (batch.length && bytes + content.length > MAX_BATCH_BYTES) {
            yield batch;
            batch = [];
            bytes = 0;
        }
        batch.push({ file_name: path.basename(file), content_base64: content });
        bytes += content.length;
    }
    if (batch.length) yield batch;
}

/** Sends one group of result files. */
async function sendResults(
    settings: AllureSettings,
    session: Session,
    results: { file_name: string; content_base64: string }[],
): Promise<void> {
    await call(settings, session, `send-results?project_id=${encodeURIComponent(settings.projectId)}`, { results });
}

/** Has the service build the report from the results it was sent, and returns the report's URL. */
async function generateReport(settings: AllureSettings, session: Session, execution: AllureExecution): Promise<string> {
    const query = new URLSearchParams({
        project_id: settings.projectId,
        execution_name: execution.name,
        execution_from: execution.from,
        execution_type: 'playwright',
    });
    const answer = (await (await call(settings, session, `generate-report?${query}`)).json()) as {
        data?: { report_url?: string };
    };
    return (
        answer.data?.report_url ??
        `${base(settings)}/projects/${encodeURIComponent(settings.projectId)}/reports/latest/index.html`
    );
}

/** A call to the service: GET without a body, POST with a JSON body. */
async function call(settings: AllureSettings, session: Session, endpoint: string, body?: unknown): Promise<Response> {
    const init: RequestInit =
        body === undefined
            ? { headers: session }
            : {
                  method: 'POST',
                  headers: { ...session, 'Content-Type': 'application/json' },
                  body: JSON.stringify(body),
              };
    return ok(await fetch(`${base(settings)}/${endpoint}`, init), `Allure ${endpoint.split('?')[0]}`);
}

/** The service's URL without a trailing slash. */
function base(settings: AllureSettings): string {
    return settings.url.replace(/\/+$/, '');
}
