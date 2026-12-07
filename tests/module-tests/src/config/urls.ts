import { Logger } from '../core/log';
import { env } from './env';

const log = Logger.of(__filename);

/** The environment where every module is the namespace's URL. */
export const DEV_ENVIRONMENT = 'dev-z';

/** The module of Playwright's base URL (`BASE_MODULE`). Outside dev-z its URL ends with {@link BASE_MODULE_QUERY}. */
export const BASE_MODULE = env.urls.baseModule;

/** What {@link BASE_MODULE}'s URL ends with, outside dev-z. */
export const BASE_MODULE_QUERY = '/?enableV=1&disableMultiMonitor=1';

/**
 * The URL of a module in the current environment (TEST_ENV).
 *
 * | Environment | URL |
 * |---|---|
 * | dev-z | `https://<NAMESPACE><BASE_DOMAIN>`, for every module |
 * | kt-1, the base module (FE_MODULE) | `https://<FE_MODULE>-<TEST_ENV><BASE_DOMAIN>/?enableV=1&disableMultiMonitor=1` |
 * | kt-1, any other module | `https://<its key's value><TEST_ENV><BASE_DOMAIN>` |
 *
 * A module exists when its key is in the environment's files (front ends in env/<TEST_ENV>.env, back ends in
 * env/common.env), even empty.
 *
 * @param moduleName - the module's key, any case
 * @throws Error if the module is missing, or a needed setting is not set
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

/** Whether {@link getUrl} can compose the module's URL. */
export function hasUrl(moduleName: string): boolean {
    const key = moduleName.toUpperCase();
    const { namespace, domain } = env.urls;
    return exists(key) && !!domain && (env.name === DEV_ENVIRONMENT ? !!namespace : !!env.urls.modules[key]);
}

/** Why {@link hasUrl} is false; empty when it is true. */
export function missingUrlReason(moduleName: string): string {
    const key = moduleName.toUpperCase();
    if (hasUrl(key)) return '';
    if (!exists(key)) return `${key} is not a module of ${env.name} (env/${env.name}.env, env/common.env)`;
    if (!env.urls.domain) return `${key} needs BASE_DOMAIN in env/${env.name}.env`;
    if (env.name === DEV_ENVIRONMENT) return `${key} needs NAMESPACE in dev-z ($env:NAMESPACE="my-namespace")`;
    return `${key} is empty in ${env.name}`;
}

/** Playwright's base URL: {@link BASE_MODULE}'s, or BASE_URL when set and NAMESPACE is not. */
export const baseUrl = (!env.urls.namespace && env.urls.baseUrlOverride) || getUrl(BASE_MODULE);

/** Whether the module's key is in this environment's files, even empty. */
function exists(key: string): boolean {
    return key in env.urls.modules;
}
