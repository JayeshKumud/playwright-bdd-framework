import * as fs from 'fs';
import * as path from 'path';
import { env } from '../config/env';
import { suffixOf } from './keys';
import { ScenarioState } from './ScenarioState';
import { resolve } from './variables';

/**
 * A JSON request read from a template file and changed by the steps that follow, before it is sent or used on the
 * page. Templates live in testdata/requests/<name>.json (TEST_DATA_DIR) and may hold
 * - `{unique}`: the scenario's unique suffix, so "Ada Lovelace {unique}" is the same name as the GUI and API steps
 *   make of "Ada Lovelace" (scenarioName), and parallel scenarios never clash;
 * - `${name}`: a variable saved earlier in the scenario (core/variables.ts), for example a value of the last response.
 *
 *   const request = RequestTemplate.load(data, 'create-customer');
 *   request.set('status', 'inactive');
 *   request.set('customers[1].email', 'x.{unique}@example.com');
 *   request.get('name');   // "Ada Lovelace 3f9c2a1b"
 *
 * A path is a dotted field path with list indexes: `name`, `expected.rows`, `customers[1].status`.
 */
export class RequestTemplate {
    private constructor(
        readonly name: string,
        readonly body: Record<string, unknown>,
        private readonly data: ScenarioState,
    ) {}

    /** The folder of the templates. */
    static readonly DIR = path.join(__dirname, '..', '..', env.testDataDir, 'requests');

    /**
     * Reads testdata/requests/<name>.json and fills in `{unique}` and `${variables}`.
     *
     * @throws Error if the file is missing (the message lists the templates there) or is not a JSON object
     */
    static load(data: ScenarioState, name: string): RequestTemplate {
        const file = path.join(RequestTemplate.DIR, `${name}.json`);
        if (!fs.existsSync(file)) {
            const known = fs.existsSync(RequestTemplate.DIR)
                ? fs
                      .readdirSync(RequestTemplate.DIR)
                      .filter((f) => f.endsWith('.json'))
                      .map((f) => f.replace(/\.json$/, ''))
                : [];
            throw new Error(`No request template "${name}" (${file}). Templates: ${JSON.stringify(known)}`);
        }
        const body = fill(data, JSON.parse(fs.readFileSync(file, 'utf8')) as unknown);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new Error(`The request template "${name}" must be a JSON object`);
        }
        return new RequestTemplate(name, body as Record<string, unknown>, data);
    }

    /** The value at a path, or undefined. */
    get(fieldPath: string): unknown {
        let value: unknown = this.body;
        for (const key of parse(fieldPath)) {
            if (value === null || typeof value !== 'object') return undefined;
            value = (value as Record<string | number, unknown>)[key];
        }
        return value;
    }

    /**
     * Sets the value at a path, creating missing objects on the way. A value from a feature is filled in like the
     * template (`{unique}`, `${name}`), then read as JSON when it is a number, true, false, null, an object or a list
     * ("3" -> 3); write it in quotes to keep it text ("\"3\"" -> "3").
     */
    set(fieldPath: string, value: unknown): void {
        const keys = parse(fieldPath);
        let target = this.body as Record<string | number, unknown>;
        keys.slice(0, -1).forEach((key, i) => {
            if (target[key] === null || typeof target[key] !== 'object')
                target[key] = typeof keys[i + 1] === 'number' ? [] : {};
            target = target[key] as Record<string | number, unknown>;
        });
        target[keys[keys.length - 1]] = typeof value === 'string' ? typed(fill(this.data, value) as string) : value;
    }

    /** Removes the field at a path. */
    remove(fieldPath: string): void {
        const keys = parse(fieldPath);
        const parent = keys.length > 1 ? this.getKeys(keys.slice(0, -1)) : this.body;
        if (parent && typeof parent === 'object')
            delete (parent as Record<string | number, unknown>)[keys[keys.length - 1]];
    }

    /** The value at a path as text, for comparing with a value from a feature. */
    text(fieldPath: string): string {
        const value = this.get(fieldPath);
        return typeof value === 'string' ? value : JSON.stringify(value);
    }

    toString(): string {
        return JSON.stringify(this.body);
    }

    private getKeys(keys: (string | number)[]): unknown {
        return keys.reduce<unknown>(
            (v, k) => (v && typeof v === 'object' ? (v as Record<string | number, unknown>)[k] : undefined),
            this.body,
        );
    }
}

/** "customers[1].status" -> ["customers", 1, "status"] */
function parse(fieldPath: string): (string | number)[] {
    const keys: (string | number)[] = [];
    for (const part of fieldPath.split('.')) {
        const match = /^([^[\]]*)((?:\[\d+\])*)$/.exec(part);
        if (!match) throw new Error(`Bad field path "${fieldPath}": use name, a.b or list[0].name`);
        if (match[1]) keys.push(match[1]);
        for (const index of match[2].matchAll(/\[(\d+)\]/g)) keys.push(Number(index[1]));
    }
    if (!keys.length) throw new Error(`Empty field path "${fieldPath}"`);
    return keys;
}

/** Fills `{unique}` and `${name}` in every text of a JSON value. */
function fill(data: ScenarioState, value: unknown): unknown {
    if (typeof value === 'string')
        return resolve(
            data,
            value.replace(/\{unique\}/g, () => suffixOf(data)),
        );
    if (Array.isArray(value)) return value.map((v) => fill(data, v));
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(data, v)]));
    }
    return value;
}

/** "3" -> 3, "true" -> true, "\"3\"" -> "3", "inactive" -> "inactive". */
function typed(text: string): unknown {
    const trimmed = text.trim();
    if (/^(-?\d+(\.\d+)?|true|false|null|\{.*\}|\[.*\]|".*")$/s.test(trimmed)) {
        try {
            return JSON.parse(trimmed);
        } catch {
            return text;
        }
    }
    return text;
}
