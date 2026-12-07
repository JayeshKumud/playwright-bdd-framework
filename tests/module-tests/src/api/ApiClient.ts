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
 * Any REST API (the `api` fixture), on the scenario's browser context, so it shares the GUI's session. Paths are
 * relative to the base URL, or full URLs. Calls are logged; registered deletes run after the scenario, newest first.
 *
 *   const response = await api.send('POST', '/orders', { body: { item: 'book' } });
 *   api.deleteAfterScenario(`/orders/${(await response.json()).id}`);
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
        const response = await this.apiLog.call(method, path, { headers, body }, () =>
            this.request.fetch(path, { method, params: query, headers, ...(body === undefined ? {} : { data: body }) }),
        );
        // the scenario deleted it itself: nothing left to clean up
        if (method === 'DELETE' && response.ok()) this.cancelDelete(path);
        return response;
    }

    /** Deletes a resource after the scenario (404 counts as gone). */
    deleteAfterScenario(path: string): void {
        if (!this.deletes.includes(path)) this.deletes.push(path);
    }

    /** Forgets a registered delete. */
    cancelDelete(path: string): void {
        const i = this.deletes.indexOf(path);
        if (i >= 0) this.deletes.splice(i, 1);
    }

    /** Runs the registered deletes, newest first; returns the failures. */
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
