/**
 * The text of an API request and response, as the reports show them, the same as agentic-qa-java's ApiCallText:
 * the request line or status line, the headers (secrets masked) and the body (cut after {@link MAX_BODY}).
 */

/** Characters of a body shown in the report; the rest is cut. */
export const MAX_BODY = 4000;

/** Headers whose value is a secret: shown as `***`. */
const SECRET_HEADERS = new Set(['authorization', 'proxy-authorization', 'cookie', 'set-cookie', 'x-api-key']);

/** A request as the report shows it. */
export type RequestDetails = { method: string; url: string; headers?: Record<string, string>; body?: unknown };

/** A response as the report shows it. */
export type ResponseDetails = {
    status: number;
    statusText: string;
    headers: { name: string; value: string }[];
    body: string;
};

/**
 * @param request - the request sent
 * @returns "POST https://.../customers", its headers, a blank line and its body
 *
 * @example
 * formatRequest({ method: 'POST', url: 'https://x/customers', body: { name: 'Ada' } });
 */
export function formatRequest(request: RequestDetails): string {
    const headers = Object.entries(request.headers ?? {}).map(([name, value]) => ({ name, value }));
    return section(`${request.method} ${request.url}`, headers, bodyText(request.body));
}

/**
 * @param response - the response received
 * @returns "201 Created", its headers, a blank line and its body
 */
export function formatResponse(response: ResponseDetails): string {
    return section(`${response.status} ${response.statusText}`.trim(), response.headers, cut(response.body));
}

/**
 * @param method - the HTTP method
 * @param url - the full URL
 * @returns a short name for the report: "POST /customers/42" (the path and query, without the host)
 */
export function callName(method: string, url: string): string {
    try {
        const { pathname, search } = new URL(url);
        return `${method} ${pathname}${search}`;
    } catch {
        return `${method} ${url}`;
    }
}

/** The first line, the header lines and, when there is one, a blank line and the body. */
function section(firstLine: string, headers: { name: string; value: string }[], body: string): string {
    const lines = [firstLine, ...headers.map(headerLine)];
    return body ? `${lines.join('\n')}\n\n${body}` : lines.join('\n');
}

/** "Content-Type: application/json"; a secret header's value is masked. */
function headerLine(header: { name: string; value: string }): string {
    return `${header.name}: ${SECRET_HEADERS.has(header.name.toLowerCase()) ? '***' : header.value}`;
}

/** A request body as text: JSON indented, text as it is, nothing for no body. */
function bodyText(body: unknown): string {
    if (body === undefined || body === null) return '';
    return cut(typeof body === 'string' ? body : JSON.stringify(body, null, 2));
}

/** The body, cut after {@link MAX_BODY} characters. */
function cut(body: string): string {
    return body.length > MAX_BODY ? `${body.slice(0, MAX_BODY)}... (cut)` : body;
}
