import { expect, test } from '@playwright/test';
import { env } from '../../config/env';
import { FingerprintStore } from '../../healing/FingerprintStore';
import { Healer } from '../../healing/Healer';
import { plainLocator } from '../../healing/HealingLocator';
import { expectSameElement } from '../expectSameElement';
import { HomePage } from './HomePage';

/** Each HomePage locator finds the element its old selector found. */
const HOME = `
  <title>Open Platform</title>
  <div class="add-tool-button-wrapper">+</div>
  <button>Save Layout</button><button>Load Layout</button>
  <h2 data-testid="change-role">Change role</h2>
  <button class="button button-large button-ghost role_login_Admin">Select</button>
  <button class="button button-large button-ghost role_login_Viewer">Select</button>
  <button class="button-small button-kkk role_login_Ada">Select</button>
  <button class="button-small role_login_Admin">Select</button>
  <span>Log out</span>
  <div row-index="0"><div col-id="title">Maintenance</div><div col-id="severity">high</div></div>
  <div row-index="1"><div col-id="title">Release</div></div>`;

test.describe('HomePage locators', () => {
    test.beforeEach(async ({ page }) => {
        new Healer(FingerprintStore.inMemory(), { ...env.healing, enabled: true }).attachTo(page.context());
        await page.setContent(HOME);
    });

    test('find the same elements as the selectors of locators/home.json', async ({ page }) => {
        const home = new HomePage(page);
        await expectSameElement(page, home.addToolButton, '.add-tool-button-wrapper');
        await expectSameElement(page, home.saveLayoutButton, 'text=Save Layout');
        await expectSameElement(page, home.loadLayoutButton, 'text=Load Layout');
        await expectSameElement(page, home.roleTitle, "[data-testid='change-role']");
        await expectSameElement(page, home.logOutButton, "//*[contains(text(),'Log out')]");
        await expectSameElement(
            page,
            home.roleLogin('Admin'),
            'button.button.button-large.button-ghost.role_login_Admin',
        );
        await expectSameElement(page, home.selectButtonByName('Ada'), 'button.button-small.button-kkk.role_login_Ada');
        await expectSameElement(page, home.notificationTitle(0), "[row-index='0'] div[col-id='title']");
        await expectSameElement(page, home.notificationCell('severity'), "[row-index='0'] div[col-id='severity']");
        await expectSameElement(page, home.firstNotification, "[row-index='0']");
    });

    test('elements that may be missing are plain locators', async ({ page }) => {
        const home = new HomePage(page);
        const title = home.notificationTitle(0);
        for (const element of [home.layoutSavedBanner, home.modalBox, home.tableRows, home.firstNotification, title]) {
            expect(plainLocator(element), `${element} is a plain locator`).toBe(element);
        }
        // and the others heal
        expect(plainLocator(home.roleTitle)).not.toBe(home.roleTitle);
    });

    test('verifyDisplayed checks the title on the healing page', async ({ page }) => {
        const home = new HomePage(page);
        await page.setContent(`${HOME}<button data-testid="dropdown-menu-tools">Tools</button>`);
        await home.verifyDisplayed();
    });
});
