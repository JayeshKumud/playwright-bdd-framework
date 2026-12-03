import { APIRequestContext, APIResponse } from '@playwright/test';
import { Logger } from '../core/log';
import { ApiLog } from './ApiLog';

const log = Logger.of(__filename);

/** The HTTP methods the generic steps send. */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD';

export interface RequestOptions {
    /** A JSON body (an object or a list), or text. */
    body?: unknown;
    /** Query parameters, added to the URL. */
    query?: Record<string, string | number | boolean>;
    headers?: Record<string, string>;
}

/**
 * Any REST API, without a class of its own: the `api` fixture. Like the typed clients (CustomersApi), it runs on the
 * scenario's browser context, so it shares cookies and the session with the GUI steps; every call goes to the
 * scenario's API log (attached when the scenario fails) and to the run log.
 *
 *   const response = await api.send('POST', '/orders', { body: { item: 'book' } });
 *   api.deleteAfterScenario(`/orders/${(await response.json()).id}`);
 *
 * A path is relative to the base URL (`/orders`, FE_MODULE's), or a full URL for another service: a backend module
 * (`${getUrl('BE_MODULE01')}/orders` in code, `${url:BE_MODULE01}/orders` in a feature; src/config/urls.ts),
 * or `${env:ORDERS_URL}/orders` in a feature. Resources registered with {@link deleteAfterScenario} are deleted
 * after the scenario, newest first, while its browser context is still open.
 *
 * A typed client is still worth writing for an API many steps use (see CustomersApi): it gives names and types.
 * For an API a few scenarios call, the generic steps (steps/api/rest.steps.ts) and a request template are enough.
 */
export class ApiClient {
    private readonly deletes: string[] = [];

    constructor(
        private readonly request: APIRequestContext,
        private readonly apiLog: ApiLog,
    ) {}

    /** Sends a request and returns the response, whatever its status. */
    async send(method: HttpMethod, path: string, options: RequestOptions = {}): Promise<APIResponse> {
        const { body, query, headers } = options;
        const response = await this.request.fetch(path, {
            method,
            params: query,
            headers,
            ...(body === undefined ? {} : { data: body }),
        });
        // the scenario deleted it itself: nothing left to clean up
        if (method === 'DELETE' && response.ok()) this.cancelDelete(path);
        return this.apiLog.record(method, response);
    }

    /** Deletes the resource at the path after the scenario (DELETE; 404 counts as already gone). */
    deleteAfterScenario(path: string): void {
        if (!this.deletes.includes(path)) this.deletes.push(path);
    }

    /** Forgets a registered delete, for a resource the scenario deleted itself. */
    cancelDelete(path: string): void {
        const i = this.deletes.indexOf(path);
        if (i >= 0) this.deletes.splice(i, 1);
    }

    /** Runs the registered deletes, newest first; returns the ones that failed. Called by the `api` fixture. */
    async runDeletes(): Promise<string[]> {
        const failures: string[] = [];
        for (const path of [...this.deletes].reverse()) {
            try {
                const response = await this.send('DELETE', path);
                if (response.status() >= 300 && response.status() !== 404)
                    failures.push(`DELETE ${path}: ${response.status()}`);
            } catch (error) {
                failures.push(`DELETE ${path}: ${error instanceof Error ? error.message : String(error)}`);
                log.error('Could not delete {}', path, error);
            }
        }
        this.deletes.length = 0;
        return failures;
    }
}

/** The value at a dotted path of a JSON value (`id`, `items[0].name`), or undefined. */
export function jsonPath(value: unknown, path: string): unknown {
    for (const part of path.split('.')) {
        const match = /^([^[\]]*)((?:\[\d+\])*)$/.exec(part);
        if (!match) throw new Error(`Bad field path "${path}": use name, a.b or list[0].name`);
        if (match[1])
            value = value && typeof value === 'object' ? (value as Record<string, unknown>)[match[1]] : undefined;
        for (const index of match[2].matchAll(/\[(\d+)\]/g))
            value = Array.isArray(value) ? value[Number(index[1])] : undefined;
    }
    return value;
}
