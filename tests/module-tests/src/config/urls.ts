import { Logger } from '../core/log';
import { env } from './env';

const log = Logger.of(__filename);

/** The environment where every module is the namespace's URL. */
export const DEV_ENVIRONMENT = 'dev-z';

/** The module whose URL is Playwright's base URL (`page.goto('/')`); its URL carries {@link BASE_MODULE_QUERY}. */
export const BASE_MODULE = 'FE_MODULE';

/** What {@link BASE_MODULE}'s URL ends with, outside dev-z. */
export const BASE_MODULE_QUERY = '/?enableV=1&disableMultiMonitor=1';

/**
 * The URL of a module in the current environment (TEST_ENV), the same as Java's getUrl(moduleName).
 *
 * | Environment | URL |
 * |---|---|
 * | dev-z | `https://<NAMESPACE><BASE_DOMAIN>`, for every module |
 * | kt-1, FE_MODULE | `https://<FE_MODULE>-<TEST_ENV><BASE_DOMAIN>/?enableV=1&disableMultiMonitor=1` |
 * | kt-1, any other module | `https://<its key's value><TEST_ENV><BASE_DOMAIN>` |
 *
 * The module keys (`FE_...`, `BE_...`) are in env/common.env; NAMESPACE and BASE_DOMAIN are in env/<TEST_ENV>.env,
 * and a real `NAMESPACE` environment variable wins over env/dev-z.env.
 *
 * @param moduleName - the module's key in env/common.env (any case): `FE_MODULE`, `FE_MODULE2`, `BE_MODULE1`, ...
 * @returns the module's URL
 * @throws Error in dev-z if NAMESPACE is not set; elsewhere if the key is not set; and if BASE_DOMAIN is not set
 *
 * @example
 * await page.goto(getUrl('FE_MODULE2'));
 * await api.send('GET', `${getUrl('BE_MODULE1')}/orders`);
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
                `Did not find the application url in the config properties for: ${moduleName.toUpperCase()} (env/common.env)`,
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
 * @param moduleName - the module's key in env/common.env
 * @returns true when its settings are there
 */

export function hasUrl(moduleName: string): boolean {
    const { namespace, domain } = env.urls;
    return !!domain && (env.name === DEV_ENVIRONMENT ? !!namespace : !!moduleChunk(moduleName));
}

/**
 * Playwright's base URL (`page.goto('/')`, and API paths like `/customers`): {@link BASE_MODULE}'s URL, or BASE_URL when it is
 * set and NAMESPACE is not (the sample app).
 */
export const baseUrl = (!env.urls.namespace && env.urls.baseUrlOverride) || getUrl(BASE_MODULE);

/**
 * @param moduleName - the module's key
 * @returns the key's value; empty when it is not set
 */
function moduleChunk(moduleName: string): string {
    return env.urls.modules[moduleName.toUpperCase()] ?? '';
}

function isBaseModule(moduleName: string): boolean {
    return moduleName.toUpperCase() === BASE_MODULE;
}
