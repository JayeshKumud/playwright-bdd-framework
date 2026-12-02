import { env } from './env';

/**
 * The URLs of the applications, built from the env files (getDefaultUrl(apiName) in Java):
 *
 *   dev, with NAMESPACE set   https://<NAMESPACE><BASE_DOMAIN>
 *   dev                       https://<ENVIRONMENT_CHUNK>-<APP_CHUNK><BASE_DOMAIN>
 *   any other environment     https://<URL_<APINAME>>-<ENVIRONMENT_CHUNK><BASE_DOMAIN>
 *
 * URL_<APINAME> and BASE_DOMAIN are in env/common.env; ENVIRONMENT_CHUNK and APP_CHUNK in env/<TEST_ENV>.env.
 *
 *   await page.goto(appUrl('klm'));
 */

/** The apiName of the application under test: its URL is Playwright's base URL. */
export const MAIN_APP = 'app';

/** The URL of an application, by its apiName ('app', 'klm', 'gsn', ...: the URL_<APINAME> keys). */
export function appUrl(apiName: string): string {
    const { namespace, environmentChunk, domain } = env.urls;
    const isDev = env.name === 'dev';
    const app = appChunk(apiName);
    if (!app) throw new Error(`No URL for "${apiName}": set ${appChunkKey(apiName)} in the env files`);
    if (!environmentChunk) throw new Error(`No URL for "${apiName}": set ENVIRONMENT_CHUNK in env/${env.name}.env`);
    if (!domain) throw new Error(`No URL for "${apiName}": set BASE_DOMAIN in env/common.env`);

    const host = !isDev ? `${app}-${environmentChunk}` : namespace || `${environmentChunk}-${app}`;
    return `https://${host}${domain}`;
}

/** Whether appUrl(apiName) can be built: for skipping the scenarios of an application that is not configured. */
export function hasAppUrl(apiName: string): boolean {
    return !!(appChunk(apiName) && env.urls.environmentChunk && env.urls.domain);
}

/**
 * The application under test (Playwright's baseURL, the API's base URL): BASE_URL when it is set and NAMESPACE is
 * not (the sample app, a one-off URL), else appUrl(MAIN_APP).
 */
export const baseUrl = (!env.urls.namespace && env.urls.baseUrlOverride) || appUrl(MAIN_APP);

/** The application's part of the host name: APP_CHUNK in dev without a namespace, else URL_<APINAME>. */
function appChunk(apiName: string): string {
    return appChunkKey(apiName) === 'APP_CHUNK' ? env.urls.appChunk : (env.urls.appChunks[apiName.toLowerCase()] ?? '');
}

function appChunkKey(apiName: string): string {
    return env.name === 'dev' && !env.urls.namespace ? 'APP_CHUNK' : `URL_${apiName.toUpperCase()}`;
}
