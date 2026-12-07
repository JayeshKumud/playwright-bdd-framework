import { APIResponse } from '@playwright/test';
import { Logger } from '../core/log';
import { callName, MAX_BODY, RequestDetails, formatRequest, ResponseDetails, formatResponse } from './apiCallFormatter';

const log = Logger.of(__filename);

/** One API call of the scenario. */
export type ApiCall = { method: string; url: string; status: number; body: string };

/** Adds a text attachment at the running step. */
export type Attach = (name: string, text: string) => Promise<unknown>;

/**
 * A scenario's API calls. Each request and response is attached at the step that made it, secrets masked. Prefer
 * {@link call}: it also records requests that got no response.
 *
 * @example
 * return this.log.call('POST', path, { body }, () => this.request.post(path, { data: body }));
 */
export class ApiLog {
    readonly calls: ApiCall[] = [];

    /** @param attach - adds an attachment; none in unit tests */
    constructor(private readonly attach?: Attach) {}

    /**
     * Sends a request and records it with its response, or with the error.
     *
     * @throws the error of `send`, after recording it
     */
    async call(
        method: string,
        path: string,
        request: Omit<RequestDetails, 'method' | 'url'>,
        send: () => Promise<APIResponse>,
    ): Promise<APIResponse> {
        let response: APIResponse;
        try {
            response = await send();
        } catch (error) {
            await this.recordFailure({ method, url: path, ...request }, error);
            throw error;
        }
        return this.record(method, response, request);
    }

    /** Records a response and returns it unchanged. */
    async record(
        method: string,
        response: APIResponse,
        request: Omit<RequestDetails, 'method' | 'url'> = {},
    ): Promise<APIResponse> {
        const details = await responseDetails(response);
        const name = callName(method, response.url());
        this.calls.push({ method, url: response.url(), status: details.status, body: details.body.slice(0, MAX_BODY) });
        logCall(method, response.url(), details.status);
        await this.attach?.(`Request: ${name}`, formatRequest({ method, url: response.url(), ...request }));
        await this.attach?.(`Response: ${details.status} ${name}`, formatResponse(details));
        return response;
    }

    /** The calls as text. */
    toString(): string {
        return this.calls.map((c) => `${c.method} ${c.url} -> ${c.status}\n${c.body}`).join('\n\n');
    }

    /** Records a request that got no response. */
    private async recordFailure(request: RequestDetails, error: unknown): Promise<void> {
        const message = error instanceof Error ? error.message : String(error);
        log.error('{} {} -> no response: {}', request.method, request.url, message.split('\n')[0]);
        const name = callName(request.method, request.url);
        await this.attach?.(`Request: ${name}`, formatRequest(request));
        await this.attach?.(`Response: none ${name}`, `No response: ${message}`);
    }
}

/** A response's status, headers and body. */
async function responseDetails(response: APIResponse): Promise<ResponseDetails> {
    const body = await response.text().catch(() => '(the response body could not be read)');
    return { status: response.status(), statusText: response.statusText(), headers: response.headersArray(), body };
}

/** One line in the run log per call; server errors as errors. */
function logCall(method: string, url: string, status: number): void {
    if (status >= 500) log.error('{} {} -> {}', method, url, status);
    else log.info('{} {} -> {}', method, url, status);
}
