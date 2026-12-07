import { expect, Page, test } from '@playwright/test';
import { capture, Fingerprint, normalize } from './Fingerprint';
import { FingerprintStore } from './FingerprintStore';
import { Healer } from './Healer';
import { healingPage } from './HealingPage';
import { score } from './HealingScorer';

/** The role, accessible name and container in a fingerprint: what is left when a release renames ids and names. */

const loginForm = (id = 'username', name = 'username') => `
  <form id="kc-form-login">
    <label for="${id}">Username or email</label><input id="${id}" name="${name}" type="text">
    <label for="password">Password</label><input id="password" name="password" type="password">
    <button type="submit">Sign In</button>
  </form>`;

const registerForm = `
  <form id="register">
    <label for="reg-user">Username or email</label><input id="reg-user" name="reg-user" type="text">
  </form>`;

function setUp(page: Page) {
    const store = FingerprintStore.inMemory();
    const healer = new Healer(store, {
        enabled: true,
        probeTimeoutMs: 300,
        minScore: 0.6,
        minMargin: 0.15,
        reportDir: test.info().outputPath('healing'),
    });
    healer.attachTo(page.context());
    return { store, healer, username: healingPage(page, 'LoginPage').locator('#username') };
}

test.describe('Fingerprint: role, accessible name and container', () => {
    test('are captured: the role the browser gives, the name getByRole matches, the form around it', async ({
        page,
    }) => {
        await page.setContent(loginForm() + '<dialog open aria-label="Help"><button>Close</button></dialog>');
        const of = async (selector: string) => normalize(await page.locator(selector).evaluate(capture));
        expect(await of('#username')).toMatchObject({
            role: 'textbox',
            accessibleName: 'Username or email',
            container: 'form#kc-form-login',
        });
        // a password field has no role of its own
        expect((await of('#password')).role).toBeUndefined();
        expect(await of('button[type=submit]')).toMatchObject({ role: 'button', accessibleName: 'Sign In' });
        expect(await of('dialog button')).toMatchObject({ container: 'dialog Help' });
    });

    test('a renamed id and name: about 0.4 without them, above 0.6 with them', async ({ page }) => {
        await page.setContent(loginForm());
        const before = normalize(await page.locator('#username').evaluate(capture));
        await page.setContent(loginForm('login', 'login'));
        const after = normalize(await page.locator('#login').evaluate(capture));
        const { role, accessibleName, container, ...older }: Fingerprint = before;
        expect([role, accessibleName, container]).toEqual(['textbox', 'Username or email', 'form#kc-form-login']);
        expect(score(older, after)).toBeCloseTo(0.4, 2);
        expect(score(before, after)).toBeCloseTo(10 / 16, 2);
    });

    test('heals a username input whose id and name both changed, not the password field', async ({ page }) => {
        const { store, healer, username } = setUp(page);
        await page.setContent(loginForm());
        await username.fill('first');
        expect(store.get("LoginPage > locator('#username')")).toBeDefined();

        // a release renames the id and the name; the label stays
        await page.setContent(loginForm('login', 'login'));
        await username.fill('ada');
        await expect(page.locator('#login')).toHaveValue('ada');
        await expect(page.locator('#password')).toHaveValue('');
        const [heal] = healer.events();
        expect(heal.newSelector).toBe("getByRole('textbox', { name: 'Username or email', exact: true })");
        expect(heal.score).toBeGreaterThanOrEqual(0.6);
    });

    test('with the same field in another form, too close to call: it refuses rather than guess', async ({ page }) => {
        const { healer, username } = setUp(page);
        await page.setContent(loginForm() + registerForm);
        await username.fill('first');

        await page.setContent(loginForm('login', 'login') + registerForm);
        await expect(username.fill('ada', { timeout: 2_000 })).rejects.toThrow();
        expect(healer.events()).toEqual([]);
        // the form tells them apart (0.63 against 0.53), but not by the 0.15 margin
        expect(healer.lookups().at(-1)?.outcome).toContain(
            "'#login' (0.63) and '#reg-user' (0.53) are too similar to choose safely",
        );
        await expect(page.locator('#reg-user'), 'the look-alike is left alone').toHaveValue('');
    });
});
