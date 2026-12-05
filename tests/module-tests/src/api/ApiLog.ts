import { APIResponse } from '@playwright/test';
import { Logger } from '../core/log';
import { callName, MAX_BODY, RequestDetails, formatRequest, ResponseDetails, formatResponse } from './apiCallFormatter';

const log = Logger.of(__filename);

/** One API call of the scenario. */
export type ApiCall = { method: string; url: string; status: number; body: string };

/** Adds a text attachment to the report, at the step that is running (testInfo.attach). */
export type Attach = (name: string, text: string) => Promise<unknown>;

/**
 * The API calls of one scenario, oldest first. Every call is attached to the reports (Allure, Extent) at the step that
 * made it, the same as agentic-qa-java's AllureReportLogFilter and ExtentReportLogFilter: "Request: POST /customers"
 * (method, URL, headers, body) and "Response: 201 POST /customers" (status, headers, body). Secret headers are
 * masked and bodies cut after 4000 characters.
 *
 * Use {@link call} in an API client: it also attaches the request when no response comes back (the service is down).
 * {@link record} only sees the response, so its request shows the method and URL alone.
 *
 * @example
 * return this.log.call('POST', CustomersApi.PATH, { body: input }, () => this.request.post(CustomersApi.PATH, { data: input }));
 * return this.log.record('GET', await this.request.get(CustomersApi.PATH));
 */
export class ApiLog {
    readonly calls: ApiCall[] = [];

    /**
     * @param attach - adds an attachment to the running step; none (unit tests): calls are only logged
     */
    constructor(private readonly attach?: Attach) {}

    /**
     * Sends a request and records it with its response; when no response comes back, records the request with the
     * error and throws it.
     *
     * @param method - the HTTP method
     * @param path - the path or URL, as given to Playwright (for the report until the response gives the full URL)
     * @param request - the headers and body sent
     * @param send - sends the request
     * @returns the response, unchanged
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

    /**
     * Records a response and returns it unchanged.
     *
     * @param method - the HTTP method
     * @param response - the response
     * @param request - the headers and body sent, when known
     * @returns the same response
     */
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

    /** @returns the calls as readable text */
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

/** The status, headers and body of a response; a body that can't be read says so. */
async function responseDetails(response: APIResponse): Promise<ResponseDetails> {
    const body = await response.text().catch(() => '(the response body could not be read)');
    return { status: response.status(), statusText: response.statusText(), headers: response.headersArray(), body };
}

/** One line in the run log per call; server errors as errors. */
function logCall(method: string, url: string, status: number): void {
    if (status >= 500) log.error('{} {} -> {}', method, url, status);
    else log.info('{} {} -> {}', method, url, status);
}
