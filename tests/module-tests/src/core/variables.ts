import { getUrl } from '../config/urls';
import { Keys } from './keys';
import { ScenarioState } from './ScenarioState';

/** Values a feature reads as `${name}`, saved by an earlier step of the same scenario. */

/** Saves a variable for the rest of the scenario. */
export function putVariable(data: ScenarioState, name: string, value: string): void {
    (data.find(Keys.VARIABLES) ?? data.put(Keys.VARIABLES, new Map())).set(name, value);
}

/** A variable saved earlier in the scenario, or undefined. */
export function variable(data: ScenarioState, name: string): string | undefined {
    return data.find(Keys.VARIABLES)?.get(name);
}

/**
 * Replaces `${name}` (a variable), `${env:NAME}` (a setting) and `${url:MODULE}` (a module's URL) in a feature's text.
 *
 * @throws Error if a placeholder can't be filled
 */
export function resolve(data: ScenarioState, text: string): string {
    return text.replace(/\$\{([^}]+)\}/g, (_, name: string) => {
        if (name.startsWith('url:')) return getUrl(name.slice(4));
        if (name.startsWith('env:')) {
            const value = process.env[name.slice(4)];
            if (value === undefined)
                throw new Error(`The setting ${name.slice(4)} is not set: add it to env/<env>.env or env/local.env`);
            return value;
        }
        const value = variable(data, name);
        if (value === undefined) {
            const known = JSON.stringify([...(data.find(Keys.VARIABLES)?.keys() ?? [])]);
            throw new Error(`No variable "${name}" in this scenario (saved: ${known}): an earlier step has to save it`);
        }
        return value;
    });
}
