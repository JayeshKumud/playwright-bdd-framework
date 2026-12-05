import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { Logger } from '../../core/log';
import { filesIn, ok } from './run';
import { zipFolder } from './zip';

const log = Logger.of(__filename);

/** Where the report is uploaded and how to sign in. */
export type ArtifactorySettings = {
    url: string;
    repository: string;
    path: string;
    token: string;
    username: string;
    password: string;
};

/**
 * Zips the Extent report and uploads the zip to JFrog Artifactory, the same as agentic-qa-java's
 * ArtifactoryPublisher.publishArtifactoryReports. The zip is written next to the report's folder
 * (reports/extent-report-kt-1-1234.zip, so the pipeline can keep it too) and uploaded to
 * `<ARTIFACTORY_URL>/<ARTIFACTORY_REPO>/<ARTIFACTORY_PATH>/<artifact>`.
 *
 * @param reportDir - the Extent report's folder (reports/extent)
 * @param settings - the Artifactory (ARTIFACTORY_URL, _REPO, _PATH, and _TOKEN or _USER and _PASSWORD)
 * @param artifact - the zip's path under ARTIFACTORY_PATH, for example "kt-1/extent-report-kt-1-1234.zip"
 * @returns the uploaded zip's URL, or undefined when ARTIFACTORY_URL or _REPO is empty or there is no report
 * @throws Error if Artifactory refuses the zip (the message has its status and answer)
 */
export async function publishArtifactoryReports(
    reportDir: string,
    settings: ArtifactorySettings,
    artifact: string,
): Promise<string | undefined> {
    if (!settings.url || !settings.repository) return skip('ARTIFACTORY_URL or ARTIFACTORY_REPO is empty');
    if (!filesIn(reportDir).includes('index.html')) return skip(`there is no report in ${reportDir}`);
    const zip = zipFolder(reportDir, path.join(path.dirname(reportDir), path.basename(artifact)));
    const url = artifactUrl(settings, artifact);
    await uploadFile(url, zip, settings);
    log.info('Extent report published: {}', url);
    return url;
}

/** Logs why nothing was uploaded. */
function skip(reason: string): undefined {
    log.warn('The Extent report was not uploaded to Artifactory: {}', reason);
    return undefined;
}

/** The zip's URL: `<url>/<repository>/<path>/<artifact>`, each part once slashed. */
function artifactUrl(settings: ArtifactorySettings, artifact: string): string {
    const parts = [settings.url, settings.repository, settings.path, artifact].map((p) => p.replace(/^\/+|\/+$/g, ''));
    return parts.filter(Boolean).join('/');
}

/**
 * Uploads one file (Artifactory's deploy: a PUT of the file to its URL), with its checksums, so Artifactory checks
 * the upload arrived whole.
 */
async function uploadFile(url: string, file: string, settings: ArtifactorySettings): Promise<void> {
    const content = fs.readFileSync(file);
    const response = await fetch(encodeURI(url), {
        method: 'PUT',
        headers: { ...authHeaders(settings), ...checksumHeaders(content), 'Content-Type': 'application/zip' },
        body: content,
    });
    await ok(response, `Artifactory upload of ${path.basename(file)}`);
}

/** The SHA-1 and SHA-256 of the content, as Artifactory's deploy headers. */
function checksumHeaders(content: Buffer): Record<string, string> {
    return {
        'X-Checksum-Sha1': crypto.createHash('sha1').update(content).digest('hex'),
        'X-Checksum-Sha256': crypto.createHash('sha256').update(content).digest('hex'),
    };
}

/** An access token as Bearer, else a user and password as Basic, else nothing (anonymous deploy). */
function authHeaders(settings: ArtifactorySettings): Record<string, string> {
    if (settings.token) return { Authorization: `Bearer ${settings.token}` };
    if (settings.username) {
        const basic = Buffer.from(`${settings.username}:${settings.password}`).toString('base64');
        return { Authorization: `Basic ${basic}` };
    }
    return {};
}
