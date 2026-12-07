import { Page } from '@playwright/test';
import { env } from '../../config/env';
import { hasUrl, missingUrlReason } from '../../config/urls';
import { CommonActions } from '../../pages/shared/CommonActions';
import { HomePage } from '../../pages/fe-module/HomePage';
import { LoginPage } from '../../pages/fe-module/LoginPage';
import { Pages } from '../../pages/Pages';
import { Window } from '../../pages/Window';
import { Before, expect, Given, Then, When } from '../../fixtures/test';

// Steps every window of the application has, and sign in / log out. They act on the current window.
//
//   When I open help
//   When I log out
//   When I sign in

// The application's scenarios run only where it is; elsewhere they are skipped with the reason.
Before({ tags: '@windows' }, async ({ $test }) => {
    $test.skip(!env.realApp, '@windows needs the real application: set REAL_APP=true and NAMESPACE (or BASE_URL)');
});

// Every @windows scenario starts on the home page, signed in if asked. A separate hook, so skipped scenarios open
// no browser.
Before({ tags: '@windows' }, async ({ page, pages }) => {
    await openHomePage(page, pages);
});

Before({ tags: '@klm' }, async ({ $test }) => {
    $test.skip(
        !hasUrl('FE_KLM'),
        `@klm needs the KLM GUI: no URL in ${env.name} (NAMESPACE in dev-z, FE_KLM and BASE_DOMAIN)`,
    );
});

Before({ tags: '@gsn' }, async ({ $test }) => {
    $test.skip(
        !hasUrl('FE_GSN'),
        `@gsn needs the GSN GUI: no URL in ${env.name} (NAMESPACE in dev-z, FE_GSN and BASE_DOMAIN)`,
    );
});

When('I open help', async ({ windows }) => {
    await CommonActions.openHelp(windows.current().window());
});

When('I open the keyboard shortcuts', async ({ windows }) => {
    await CommonActions.openKeyboardShortcuts(windows.current().window());
});

// Logging out is on the home page, so go back to the first window first.
When('I log out', async ({ windows, pages }) => {
    await windows.switchToWindow(Window.HOME);
    await CommonActions.logout(pages.home());
});

// APP_USERNAME / APP_PASSWORD (env/local.env).
When('I sign in', async ({ pages }) => {
    if (!env.appUsername) throw new Error('APP_USERNAME is not set: add it and APP_PASSWORD to env/local.env');
    await pages.login().signIn(env.appUsername, env.appPassword);
});

Given('I am on the home page', async ({ page, pages }) => {
    await openHomePage(page, pages);
});

Then('the home page is displayed', async ({ pages }) => {
    await pages.home().verifyDisplayed();
});

// A front-end module at its URL; skipped where the environment lacks it.
When('I open the login page of {string}', async ({ $test, pages }, moduleName: string) => {
    $test.skip(!hasUrl(moduleName), missingUrlReason(moduleName));
    await pages.login().open(moduleName);
});

Then('the login page is displayed', async ({ pages }) => {
    await pages.login().verifyDisplayed();
});

/** Opens the app, signs in if asked, and checks the home page. */
async function openHomePage(page: Page, pages: Pages): Promise<void> {
    await page.goto('/');
    const titles = [HomePage.TITLE, LoginPage.TITLE];
    await expect
        .poll(() => page.title(), { message: `the page title is one of ${JSON.stringify(titles)}` })
        .toMatch(new RegExp(`^(${titles.map((t) => t.replace(/[^\w\s]/g, '\\$&')).join('|')})$`));
    if ((await page.title()) === LoginPage.TITLE) {
        if (!env.appUsername)
            throw new Error('The app asks to sign in: add APP_USERNAME and APP_PASSWORD to env/local.env');
        await pages.login().signIn(env.appUsername, env.appPassword);
    }
    await pages.home().verifyDisplayed();
}
