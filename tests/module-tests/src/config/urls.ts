import { Logger } from '../core/log';
import { env } from './env';

const log = Logger.of(__filename);

/** The environment where every module is the namespace's URL. */
export const DEV_ENVIRONMENT = 'dev-z';

/**
 * The module whose URL is Playwright's base URL (`page.goto('/')`): the `BASE_MODULE` setting of the environment
 * (FE_MODULE in kt-1, FE_MODULE01 in dev-z). Outside dev-z its URL carries {@link BASE_MODULE_QUERY}.
 */
export const BASE_MODULE = env.urls.baseModule;

/** What {@link BASE_MODULE}'s URL ends with, outside dev-z. */
export const BASE_MODULE_QUERY = '/?enableV=1&disableMultiMonitor=1';

/**
 * The URL of a module in the current environment (TEST_ENV), the same as Java's getUrl(moduleName).
 *
 * | Environment | URL |
 * |---|---|
 * | dev-z | `https://<NAMESPACE><BASE_DOMAIN>`, for every module |
 * | kt-1, the base module (FE_MODULE) | `https://<FE_MODULE>-<TEST_ENV><BASE_DOMAIN>/?enableV=1&disableMultiMonitor=1` |
 * | kt-1, any other module | `https://<its key's value><TEST_ENV><BASE_DOMAIN>` |
 *
 * A module exists in an environment when its key is in that environment's files: the front ends in
 * env/<TEST_ENV>.env (FE_MODULE in kt-1; FE_MODULE01 and FE_MODULE02 in dev-z, where they may be empty), the back
 * ends, which every environment has, in env/common.env. NAMESPACE and BASE_DOMAIN are in env/<TEST_ENV>.env, and a
 * real `NAMESPACE` environment variable wins over env/dev-z.env.
 *
 * @param moduleName - the module's key (any case): `FE_MODULE`, `FE_MODULE01`, `BE_MODULE01`, ...
 * @returns the module's URL
 * @throws Error if the module does not exist in this environment, if BASE_DOMAIN is not set, in dev-z if NAMESPACE
 *         is not set, and elsewhere if the key is empty
 *
 * @example
 * await page.goto(getUrl('FE_MODULE01'));
 * await api.send('GET', `${getUrl('BE_MODULE01')}/orders`);
 */
export function getUrl(moduleName: string): string {
    const key = moduleName.toUpperCase();
    const { namespace, domain } = env.urls;
    if (!exists(key))
        throw new Error(
            `${key} is not a module of ${env.name}: add it to env/${env.name}.env, or to env/common.env if every environment has it`,
        );
    if (!domain) throw new Error(`Did not find BASE_DOMAIN in env/${env.name}.env, for the url of ${key}`);

    let url: string;
    if (env.name === DEV_ENVIRONMENT) {
        if (!namespace)
            throw new Error(
                `Did not find NAMESPACE for the url of ${key}: set it ($env:NAMESPACE="my-namespace") or add it to env/${DEV_ENVIRONMENT}.env`,
            );
        url = `https://${namespace}${domain}`;
    } else {
        const module = env.urls.modules[key];
        if (!module) throw new Error(`Did not find the application url in the config properties for: ${key}`);
        url =
            key === BASE_MODULE
                ? `https://${module}-${env.name}${domain}${BASE_MODULE_QUERY}`
                : `https://${module}${env.name}${domain}`;
    }
    log.debug('Url of {} in {}: {}', key, env.name, url);
    return url;
}

/**
 * Whether {@link getUrl} can compose the module's URL, without throwing: for skipping the scenarios of a module that
 * this environment does not have, or that is not configured.
 *
 * @param moduleName - the module's key
 * @returns true when the module exists in this environment and its settings are there
 */
export function hasUrl(moduleName: string): boolean {
    const key = moduleName.toUpperCase();
    const { namespace, domain } = env.urls;
    return exists(key) && !!domain && (env.name === DEV_ENVIRONMENT ? !!namespace : !!env.urls.modules[key]);
}

/**
 * Why {@link hasUrl} is false, for a skipped scenario's report.
 *
 * @param moduleName - the module's key
 * @returns what is missing; empty when the URL can be composed
 */
export function missingUrlReason(moduleName: string): string {
    const key = moduleName.toUpperCase();
    if (hasUrl(key)) return '';
    if (!exists(key)) return `${key} is not a module of ${env.name} (env/${env.name}.env, env/common.env)`;
    if (!env.urls.domain) return `${key} needs BASE_DOMAIN in env/${env.name}.env`;
    if (env.name === DEV_ENVIRONMENT) return `${key} needs NAMESPACE in dev-z ($env:NAMESPACE="my-namespace")`;
    return `${key} is empty in ${env.name}`;
}

/**
 * Playwright's base URL (`page.goto('/')`, and API paths like `/customers`): {@link BASE_MODULE}'s URL, or BASE_URL
 * when it is set and NAMESPACE is not (the sample app).
 */
export const baseUrl = (!env.urls.namespace && env.urls.baseUrlOverride) || getUrl(BASE_MODULE);

/** Whether the module's key is in this environment's files, even with an empty value. */
function exists(key: string): boolean {
    return key in env.urls.modules;
}
