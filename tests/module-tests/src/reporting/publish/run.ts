import * as fs from 'fs';
import * as path from 'path';
import { env } from '../../config/env';

/** What the publishers share. */

/** Whether to publish: in CI, unless PUBLISH_REPORTS says otherwise. */
export function shouldPublish(): boolean {
    if (env.publish.reports === 'true') return true;
    if (env.publish.reports === 'false') return false;
    const ci = (process.env.CI ?? '').trim();
    return ci !== '' && ci.toLowerCase() !== 'false';
}

/** The run's id: the pipeline's build number, else its start time ("20261204-153012"). */
export function runId(started: Date): string {
    const ci = ['BUILD_NUMBER', 'CI_PIPELINE_ID', 'GITHUB_RUN_ID', 'BUILD_BUILDID']
        .map((key) => (process.env[key] ?? '').trim())
        .find(Boolean);
    return ci || started.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
}

/** The pipeline job's URL, or "". */
export function jobUrl(): string {
    return (
        ['BUILD_URL', 'CI_JOB_URL', 'CI_PIPELINE_URL'].map((key) => (process.env[key] ?? '').trim()).find(Boolean) ?? ''
    );
}

/** Every file under a folder, relative, with forward slashes. */
export function filesIn(dir: string): string[] {
    if (!fs.existsSync(dir)) return [];
    return fs
        .readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
}

/**
 * Returns the response if it is 2xx.
 *
 * @throws Error with the status and body start otherwise
 */
export async function ok(response: Response, what: string): Promise<Response> {
    if (response.ok) return response;
    const body = await response.text().catch(() => '');
    throw new Error(`${what}: ${response.status} ${response.statusText} ${body.slice(0, 300)}`.trim());
}
