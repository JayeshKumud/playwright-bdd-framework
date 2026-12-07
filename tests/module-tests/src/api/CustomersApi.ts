import { APIRequestContext, APIResponse, expect } from '@playwright/test';
import { ApiLog } from './ApiLog';
import { Customer, CustomerInput } from './model/Customer';

/**
 * The sample app's typed API client, on the scenario's browser context. `...Response` methods return the raw
 * response; the others check the status. Created entries are deleted after the scenario.
 */
export class CustomersApi {
    static readonly PATH = '/customers';

    private readonly tracked = new Set<number>();

    constructor(
        private readonly request: APIRequestContext,
        private readonly log: ApiLog,
    ) {}

    async list(): Promise<Customer[]> {
        return this.ok(await this.listResponse(), 200);
    }

    async listResponse(): Promise<APIResponse> {
        return this.log.call('GET', CustomersApi.PATH, {}, () => this.request.get(CustomersApi.PATH));
    }

    async get(id: number): Promise<Customer> {
        return this.ok(await this.getResponse(id), 200);
    }

    async getResponse(id: number): Promise<APIResponse> {
        const path = `${CustomersApi.PATH}/${id}`;
        return this.log.call('GET', path, {}, () => this.request.get(path));
    }

    async create(input: CustomerInput): Promise<Customer> {
        const customer = await this.ok<Customer>(await this.createResponse(input), 201);
        this.track(customer.id);
        return customer;
    }

    async createResponse(input: CustomerInput): Promise<APIResponse> {
        return this.log.call('POST', CustomersApi.PATH, { body: input }, () =>
            this.request.post(CustomersApi.PATH, { data: input }),
        );
    }

    async update(id: number, input: CustomerInput): Promise<Customer> {
        return this.ok(await this.updateResponse(id, input), 200);
    }

    /** PUT by id, whatever the status. */
    async updateResponse(id: number, input: CustomerInput): Promise<APIResponse> {
        const path = `${CustomersApi.PATH}/${id}`;
        return this.log.call('PUT', path, { body: input }, () => this.request.put(path, { data: input }));
    }

    async deleteResponse(id: number): Promise<APIResponse> {
        const path = `${CustomersApi.PATH}/${id}`;
        return this.log.call('DELETE', path, {}, () => this.request.delete(path));
    }

    /** Deletes an entry; 404 is fine. */
    async deleteIfExists(id: number): Promise<void> {
        const response = await this.deleteResponse(id);
        expect([204, 404], `DELETE ${CustomersApi.PATH}/${id} status`).toContain(response.status());
    }

    /** Deletes an entry created another way after the scenario. */
    track(id: number): void {
        this.tracked.add(id);
    }

    /** Deletes every tracked entry, newest first; returns the failures. */
    async deleteTracked(): Promise<string[]> {
        const failures: string[] = [];
        for (const id of [...this.tracked].reverse()) {
            try {
                await this.deleteIfExists(id);
            } catch (error) {
                failures.push(`delete customer ${id}: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
        this.tracked.clear();
        return failures;
    }

    /** The entries named exactly `name`. */
    async findByName(name: string): Promise<Customer[]> {
        return (await this.list()).filter((c) => c.name === name);
    }

    private async ok<T>(response: APIResponse, status: number): Promise<T> {
        expect(response.status(), `${response.url()} status (body: ${await response.text()})`).toBe(status);
        return (await response.json()) as T;
    }
}
