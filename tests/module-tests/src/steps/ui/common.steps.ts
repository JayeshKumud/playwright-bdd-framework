import { Page } from '@playwright/test';
import { env } from '../../config/env';
import { hasUrl } from '../../config/urls';
import { CommonActions } from '../../pages/CommonActions';
import { HomePage } from '../../pages/HomePage';
import { LoginPage } from '../../pages/LoginPage';
import { Pages } from '../../pages/Pages';
import { Window } from '../../pages/Window';
import { Before, expect, Given, Then, When } from '../../fixtures/test';

// Steps every window of the real application has, the same as agentic-qa-java's CommonSteps, and the sign in /
// log out steps. They act on the window the scenario is on (WindowNavigator), without moving to another one.
//
//   When I open help
//   And I open the keyboard shortcuts
//   When I log out
//   Then the login page is displayed
//   When I sign in
//   Then the home page is displayed

// The real application is not the sample app, so its scenarios only run where it is: the same as agentic-qa-java,
// where they are not part of the CI suites. Skipped (not failed) elsewhere, with the reason in the report.
Before({ tags: '@windows' }, async ({ $test }) => {
    $test.skip(!env.realApp, '@windows needs the real application: set REAL_APP=true and NAMESPACE (or BASE_URL)');
});

// Then every @windows scenario starts on the home page, signed in (APP_USERNAME / APP_PASSWORD) if the app asks.
// A separate hook, so a skipped scenario never opens a browser.
Before({ tags: '@windows' }, async ({ page, pages }) => {
    await openHomePage(page, pages);
});

Before({ tags: '@klm' }, async ({ $test }) => {
    $test.skip(
        !hasUrl('klm'),
        `@klm needs the KLM GUI: no URL in ${env.name} (NAMESPACE in dev-z, FE_KLM and BASE_DOMAIN)`,
    );
});

Before({ tags: '@gsn' }, async ({ $test }) => {
    $test.skip(
        !hasUrl('gsn'),
        `@gsn needs the GSN GUI: no URL in ${env.name} (NAMESPACE in dev-z, FE_GSN and BASE_DOMAIN)`,
    );
});

When('I open help', async ({ windows }) => {
    await CommonActions.openHelp(windows.current);
});

When('I open the keyboard shortcuts', async ({ windows }) => {
    await CommonActions.openKeyboardShortcuts(windows.current);
});

// Logging out is on the home page, so this goes back to the first window first.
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

// A front-end module at its URL (getUrl): skipped, not failed, while the URL can't be composed in this environment.
When('I open the login page of {string}', async ({ $test, pages }, moduleName: string) => {
    $test.skip(
        !hasUrl(moduleName),
        `${moduleName} has no URL in ${env.name}: set NAMESPACE (dev-z), or FE_${moduleName.toUpperCase()} or BE_${moduleName.toUpperCase()} (env/common.env), and BASE_DOMAIN`,
    );
    await pages.login().open(moduleName);
});

Then('the login page is displayed', async ({ pages }) => {
    await pages.login().verifyDisplayed();
});

/** Opens the application (BASE_URL), signs in if it shows the login page, and checks the home page is shown. */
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
