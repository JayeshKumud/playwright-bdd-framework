import { Logger } from '../core/log';
import { env } from './env';

const log = Logger.of(__filename);

/** The environment where every module is the namespace's URL. */
export const DEV_ENVIRONMENT = 'dev-z';

/** The module whose URL is Playwright's base URL (`page.goto('/')`); its URL carries {@link BASE_MODULE_QUERY}. */
export const BASE_MODULE = 'feModule';

/** What {@link BASE_MODULE}'s URL ends with, outside dev-z. */
export const BASE_MODULE_QUERY = '/?enableV=1&disableMultiMonitor=1';

/**
 * The URL of a module in the current environment (TEST_ENV), the same as Java's getUrl(moduleName).
 *
 * | Environment | URL |
 * |---|---|
 * | dev-z | `https://<NAMESPACE><BASE_DOMAIN>`, for every module |
 * | kt-1, feModule | `https://<FE_FEMODULE>-<TEST_ENV><BASE_DOMAIN>/?enableV=1&disableMultiMonitor=1` |
 * | kt-1, any other module | `https://<FE_/BE_<MODULE>><TEST_ENV><BASE_DOMAIN>` |
 *
 * `FE_<MODULE>` / `BE_<MODULE>` is in env/common.env; NAMESPACE and BASE_DOMAIN are in env/<TEST_ENV>.env, and a real `NAMESPACE`
 * environment variable wins over env/dev-z.env.
 *
 * @param moduleName - the module, as in its `FE_<MODULE>` / `BE_<MODULE>` key (any case): `feModule`, `feModule2`, `beModule1`, ...
 * @returns the module's URL
 * @throws Error in dev-z if NAMESPACE is not set; elsewhere if the module has no `FE_<MODULE>` / `BE_<MODULE>`; and if BASE_DOMAIN
 *         is not set
 *
 * @example
 * await page.goto(getUrl('feModule2'));
 * await api.send('GET', `${getUrl('beModule1')}/orders`);
 */
export function getUrl(moduleName: string): string {
    const { namespace, domain } = env.urls;
    if (!domain) throw new Error(`Did not find BASE_DOMAIN in env/${env.name}.env, for the url of ${moduleName}`);

    let url: string;
    if (env.name === DEV_ENVIRONMENT) {
        if (!namespace)
            throw new Error(
                `Did not find NAMESPACE for the url of ${moduleName}: set it ($env:NAMESPACE="my-namespace") or add it to env/${DEV_ENVIRONMENT}.env`,
            );
        url = `https://${namespace}${domain}`;
    } else {
        const module = moduleChunk(moduleName);
        if (!module)
            throw new Error(
                `Did not find the application url in the config properties for: FE_${moduleName.toUpperCase()} or BE_${moduleName.toUpperCase()} (env/common.env)`,
            );
        url = isBaseModule(moduleName)
            ? `https://${module}-${env.name}${domain}${BASE_MODULE_QUERY}`
            : `https://${module}${env.name}${domain}`;
    }
    log.debug('Url of {} in {}: {}', moduleName, env.name, url);
    return url;
}

/**
 * Whether {@link getUrl} can compose the module's URL, without throwing: for skipping the scenarios of a module that
 * is not configured.
 *
 * @param moduleName - the module, as in its `FE_<MODULE>` / `BE_<MODULE>` key
 * @returns true when its settings are there
 */

export function hasUrl(moduleName: string): boolean {
    const { namespace, domain } = env.urls;
    return !!domain && (env.name === DEV_ENVIRONMENT ? !!namespace : !!moduleChunk(moduleName));
}

/**
 * Playwright's base URL (`page.goto('/')`, and API paths like `/customers`): feModule's URL, or BASE_URL when it is
 * set and NAMESPACE is not (the sample app).
 */
export const baseUrl = (!env.urls.namespace && env.urls.baseUrlOverride) || getUrl(BASE_MODULE);

/**
 * @param moduleName - the module
 * @returns its `FE_<MODULE>` / `BE_<MODULE>` value; empty when it is not set
 */
function moduleChunk(moduleName: string): string {
    return env.urls.modules[moduleName.toLowerCase()] ?? '';
}

function isBaseModule(moduleName: string): boolean {
    return moduleName.toLowerCase() === BASE_MODULE.toLowerCase();
}
