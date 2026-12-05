import { APIResponse, expect, test } from '@playwright/test';
import { callName, formatRequest, formatResponse } from './apiCallFormatter';
import { ApiLog } from './ApiLog';

/** A response as Playwright's APIResponse gives it, without a server. */
function response(status: number, body: string): APIResponse {
    return {
        url: () => 'https://api.example.com/customers?page=2',
        status: () => status,
        statusText: () => 'Created',
        headersArray: () => [
            { name: 'Content-Type', value: 'application/json' },
            { name: 'Set-Cookie', value: 'session=secret' },
        ],
        text: async () => body,
    } as unknown as APIResponse;
}

test.describe('the text of an API call', () => {
    test('a request shows its line, its headers with secrets masked, and its JSON body indented', () => {
        const text = formatRequest({
            method: 'POST',
            url: 'https://api.example.com/customers',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer abc' },
            body: { name: 'Ada' },
        });
        expect(text).toBe(
            'POST https://api.example.com/customers\nContent-Type: application/json\nAuthorization: ***\n\n{\n  "name": "Ada"\n}',
        );
    });

    test('a response shows its status, its headers and its body, cut when long', () => {
        const text = formatResponse({ status: 200, statusText: 'OK', headers: [], body: 'x'.repeat(5000) });
        expect(text.startsWith('200 OK\n\nxxx')).toBe(true);
        expect(text.endsWith('... (cut)')).toBe(true);
    });

    test('a call is named by its method and path', () => {
        expect(callName('GET', 'https://api.example.com/customers/42?x=1')).toBe('GET /customers/42?x=1');
    });
});

test.describe('ApiLog', () => {
    test('attaches the request and the response of every call', async () => {
        const attached: [string, string][] = [];
        const log = new ApiLog(async (name, text) => attached.push([name, text]));
        await log.call('POST', '/customers', { body: { name: 'Ada' } }, async () => response(201, '{"id":1}'));
        expect(attached.map(([name]) => name)).toEqual([
            'Request: POST /customers?page=2',
            'Response: 201 POST /customers?page=2',
        ]);
        expect(attached[1][1]).toContain('Set-Cookie: ***');
        expect(attached[1][1]).toContain('{"id":1}');
        expect(log.calls).toHaveLength(1);
    });

    test('a request that gets no response is attached with the error, which is thrown', async () => {
        const attached: [string, string][] = [];
        const log = new ApiLog(async (name, text) => attached.push([name, text]));
        const send = () => log.call('GET', '/customers', {}, () => Promise.reject(new Error('connect ECONNREFUSED')));
        await expect(send()).rejects.toThrow('ECONNREFUSED');
        expect(attached).toEqual([
            ['Request: GET /customers', 'GET /customers'],
            ['Response: none GET /customers', 'No response: connect ECONNREFUSED'],
        ]);
    });
});
