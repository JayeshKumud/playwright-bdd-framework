import { getUrl } from '../config/urls';
import { Keys } from './keys';
import { ScenarioState } from './ScenarioState';

/**
 * Values a feature file reads as `${name}`, the same as agentic-qa-java's Variables. A step saves one, a later step
 * of the same scenario reads it; parallel scenarios never see each other's:
 *
 *   Given I save the zone id as "firstZone"
 *   Then the zone id is not "${firstZone}"
 */

/** Saves a variable for the rest of the scenario. */
export function putVariable(data: ScenarioState, name: string, value: string): void {
    (data.find(Keys.VARIABLES) ?? data.put(Keys.VARIABLES, new Map())).set(name, value);
}

/** A variable saved earlier in the scenario, or undefined. */
export function variable(data: ScenarioState, name: string): string | undefined {
    return data.find(Keys.VARIABLES)?.get(name);
}

/**
 * Replaces the placeholders of a feature's text.
 *
 * @param data - the scenario's state, which holds its saved variables
 * @param text - the text: `${name}` is a saved variable, `${env:NAME}` the setting NAME (an environment variable or a
 *               key of env/*.env), `${url:moduleName}` the module's URL ({@link getUrl}), for example
 *               `${url:BE_MODULE01}/orders`
 * @returns the text with every placeholder replaced
 * @throws Error if a `${name}` was never saved in this scenario, a `${env:NAME}` is not set, or a `${url:...}` can't
 *         be composed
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
