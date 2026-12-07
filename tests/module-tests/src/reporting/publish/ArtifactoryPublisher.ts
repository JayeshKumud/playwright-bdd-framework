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
 * Zips the Extent report next to its folder and uploads it to `<url>/<repo>/<path>/<artifact>`.
 *
 * @returns the zip's URL, or undefined when not configured or no report
 * @throws Error if Artifactory refuses the zip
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

/** The zip's URL. */
function artifactUrl(settings: ArtifactorySettings, artifact: string): string {
    const parts = [settings.url, settings.repository, settings.path, artifact].map((p) => p.replace(/^\/+|\/+$/g, ''));
    return parts.filter(Boolean).join('/');
}

/** PUTs one file with its checksums. */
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

/** A token as Bearer, else user and password as Basic, else none. */
function authHeaders(settings: ArtifactorySettings): Record<string, string> {
    if (settings.token) return { Authorization: `Bearer ${settings.token}` };
    if (settings.username) {
        const basic = Buffer.from(`${settings.username}:${settings.password}`).toString('base64');
        return { Authorization: `Basic ${basic}` };
    }
    return {};
}
