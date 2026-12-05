import * as crypto from 'crypto';
import * as fs from 'fs';
import * as http from 'http';
import { AddressInfo } from 'net';
import * as path from 'path';
import { expect, test } from '@playwright/test';
import { publishAllureReports } from './AllurePublisher';
import { publishArtifactoryReports } from './ArtifactoryPublisher';

/**
 * The publishers against a local fake of Allure Docker Service and of Artifactory: what they call, in which order,
 * with which headers and bodies.
 */

type Seen = { method: string; url: string; headers: http.IncomingHttpHeaders; body: string };

/** Starts a server that records every request and answers with `answer`. */
async function fakeServer(
    answer: (req: Seen, res: http.ServerResponse) => void,
): Promise<{ url: string; seen: Seen[]; close: () => void }> {
    const seen: Seen[] = [];
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (chunk) => (body += chunk));
        req.on('end', () => {
            const request = { method: req.method ?? '', url: req.url ?? '', headers: req.headers, body };
            seen.push(request);
            answer(request, res);
        });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    return { url: `http://127.0.0.1:${port}`, seen, close: () => server.close() };
}

/** Writes files into a new folder of the test's output. */
function folderWith(dir: string, files: Record<string, string>): string {
    for (const [name, content] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
        fs.writeFileSync(path.join(dir, name), content);
    }
    return dir;
}

test('publishAllureReports signs in, creates the project, cleans, sends the results and generates the report', async ({}, testInfo) => {
    const server = await fakeServer((req, res) => {
        if (req.url.endsWith('/login')) {
            res.setHeader('Set-Cookie', ['access_token_cookie=a1; Path=/', 'csrf_access_token=c1; Path=/']);
            return res.end('{}');
        }
        if (req.url.startsWith('/allure-docker-service/projects/')) return res.writeHead(404).end('{}');
        if (req.url.startsWith('/allure-docker-service/generate-report')) {
            return res.end(
                JSON.stringify({ data: { report_url: 'http://allure/projects/module-tests/reports/7/index.html' } }),
            );
        }
        res.end('{}');
    });
    try {
        const results = folderWith(testInfo.outputPath('allure-results'), {
            'a-result.json': '{"name":"A"}',
            'b.png': 'png',
        });
        const url = await publishAllureReports(
            results,
            { url: `${server.url}/allure-docker-service`, projectId: 'module-tests', username: 'me', password: 'pw' },
            { name: 'kt-1 1234', from: 'https://ci/job/1' },
        );

        expect(url).toBe('http://allure/projects/module-tests/reports/7/index.html');
        expect(server.seen.map((r) => `${r.method} ${r.url.split('?')[0]}`)).toEqual([
            'POST /allure-docker-service/login',
            'GET /allure-docker-service/projects/module-tests',
            'POST /allure-docker-service/projects',
            'GET /allure-docker-service/clean-results',
            'POST /allure-docker-service/send-results',
            'GET /allure-docker-service/generate-report',
        ]);
        const send = server.seen[4];
        expect(send.headers['x-csrf-token']).toBe('c1');
        expect(send.headers.cookie).toBe('access_token_cookie=a1; csrf_access_token=c1');
        const sent = JSON.parse(send.body).results as { file_name: string; content_base64: string }[];
        expect(sent.map((f) => f.file_name).sort()).toEqual(['a-result.json', 'b.png']);
        expect(
            Buffer.from(sent.find((f) => f.file_name === 'a-result.json')!.content_base64, 'base64').toString(),
        ).toBe('{"name":"A"}');
        expect(server.seen[5].url).toContain('execution_name=kt-1+1234');
    } finally {
        server.close();
    }
});

test('publishAllureReports without ALLURE_SERVICE_URL publishes nothing', async () => {
    expect(
        await publishAllureReports(
            'nowhere',
            { url: '', projectId: 'p', username: '', password: '' },
            { name: '', from: '' },
        ),
    ).toBeUndefined();
});

test('publishArtifactoryReports zips the report and uploads the zip with the token and its checksums', async ({}, testInfo) => {
    const server = await fakeServer((_req, res) => res.writeHead(201).end('{}'));
    try {
        const report = folderWith(testInfo.outputPath('extent'), {
            'index.html': '<html>',
            'screenshots/a.jpeg': 'jpg',
        });
        const url = await publishArtifactoryReports(
            report,
            {
                url: `${server.url}/artifactory/`,
                repository: 'qa-reports',
                path: '/module-tests/reports/',
                token: 't0k',
                username: '',
                password: '',
            },
            'kt-1/extent-report-kt-1-1234.zip',
        );

        expect(url).toBe(`${server.url}/artifactory/qa-reports/module-tests/reports/kt-1/extent-report-kt-1-1234.zip`);
        const zip = testInfo.outputPath('extent-report-kt-1-1234.zip');
        expect(fs.existsSync(zip), 'the zip is kept next to the report').toBe(true);
        expect(server.seen).toHaveLength(1);
        const [upload] = server.seen;
        expect(`${upload.method} ${upload.url}`).toBe(
            'PUT /artifactory/qa-reports/module-tests/reports/kt-1/extent-report-kt-1-1234.zip',
        );
        expect(upload.headers.authorization).toBe('Bearer t0k');
        expect(upload.headers['content-type']).toBe('application/zip');
        const sha1 = crypto.createHash('sha1').update(fs.readFileSync(zip)).digest('hex');
        expect(upload.headers['x-checksum-sha1']).toBe(sha1);
    } finally {
        server.close();
    }
});

test('publishArtifactoryReports refuses clearly when Artifactory says no', async ({}, testInfo) => {
    const server = await fakeServer((_req, res) =>
        res.writeHead(403, 'Forbidden').end('{"errors":["no deploy permission"]}'),
    );
    try {
        const report = folderWith(testInfo.outputPath('extent'), { 'index.html': '<html>' });
        const settings = { url: server.url, repository: 'r', path: 'p', token: 'x', username: '', password: '' };
        await expect(publishArtifactoryReports(report, settings, 'run/report.zip')).rejects.toThrow(
            /403 Forbidden .*no deploy permission/,
        );
    } finally {
        server.close();
    }
});
