/** API requests and responses as report text: first line, headers (secrets masked) and body (cut). */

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

/** A request as text: "POST https://.../items", its headers and body. */
export function formatRequest(request: RequestDetails): string {
    const headers = Object.entries(request.headers ?? {}).map(([name, value]) => ({ name, value }));
    return section(`${request.method} ${request.url}`, headers, bodyText(request.body));
}

/** A response as text: "201 Created", its headers and body. */
export function formatResponse(response: ResponseDetails): string {
    return section(`${response.status} ${response.statusText}`.trim(), response.headers, cut(response.body));
}

/** A short name for the report: "POST /items/42", without the host. */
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
