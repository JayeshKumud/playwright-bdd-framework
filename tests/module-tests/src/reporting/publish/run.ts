import * as fs from 'fs';
import * as path from 'path';
import { env } from '../../config/env';

/**
 * What the publishers share: whether to publish, the run's name, and the files of a folder.
 */

/**
 * Whether the reports are published at the end of this run, the same as agentic-qa-java's
 * Config.isRunningInPipeline: in a pipeline (the CI variable is set and not "false"), unless PUBLISH_REPORTS says
 * otherwise (true: also on your machine; false: never).
 *
 * @returns true if the reports are published
 */
export function shouldPublish(): boolean {
    if (env.publish.reports === 'true') return true;
    if (env.publish.reports === 'false') return false;
    const ci = (process.env.CI ?? '').trim();
    return ci !== '' && ci.toLowerCase() !== 'false';
}

/**
 * The run's id: the pipeline's build or run number when there is one, else the time it started.
 *
 * @param started - when the run started
 * @returns for example "1234" or "20261204-153012"
 */
export function runId(started: Date): string {
    const ci = ['BUILD_NUMBER', 'CI_PIPELINE_ID', 'GITHUB_RUN_ID', 'BUILD_BUILDID']
        .map((key) => (process.env[key] ?? '').trim())
        .find(Boolean);
    return ci || started.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}

/**
 * @returns the URL of the pipeline job that ran this, when the pipeline gives it; else ""
 */
export function jobUrl(): string {
    return (
        ['BUILD_URL', 'CI_JOB_URL', 'CI_PIPELINE_URL'].map((key) => (process.env[key] ?? '').trim()).find(Boolean) ?? ''
    );
}

/**
 * Every file in a folder and its sub-folders.
 *
 * @param dir - the folder
 * @returns the files' paths relative to `dir`, with forward slashes; none if the folder does not exist
 */
export function filesIn(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    return fs
        .readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
}

/**
 * Fails clearly when an HTTP call did not succeed.
 *
 * @param response - the response
 * @param what - what was called, for the message
 * @returns the same response
 * @throws Error with the status and the start of the body when it is not 2xx
 */
export async function ok(response: Response, what: string): Promise<Response> {
    if (response.ok) return response;
    const body = await response.text().catch(() => '');
    throw new Error(`${what}: ${response.status} ${response.statusText} ${body.slice(0, 300)}`.trim());
}
