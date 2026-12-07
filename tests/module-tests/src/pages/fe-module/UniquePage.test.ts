import { expect, test } from '@playwright/test';
import { env } from '../../config/env';
import { FingerprintStore } from '../../healing/FingerprintStore';
import { Healer } from '../../healing/Healer';
import { expectSameElement } from '../expectSameElement';
import { UniquePage } from './UniquePage';

/** One element per UniquePage example, plus look-alikes it must not find. */
const UNIQUE = `
  <title>Unique Window</title>
  <h1>Unique Window</h1><h2>Unique Window details</h2>
  <button id="save">Save</button>
  <a href="/help">Help</a>
  <label>Name <input id="name"></label>
  <label for="email">Email</label><input id="email">
  <input id="search" placeholder="Search by name">
  <input type="checkbox" id="checked" checked><input type="checkbox" id="unchecked">
  <div role="tablist"><button role="tab" id="tab-on" aria-selected="true">One</button><button role="tab" aria-selected="false">Two</button></div>
  <p id="welcome">Welcome back, Ada</p>
  <span id="ready">Ready</span><span>Ready soon</span>
  <img id="logo" src="data:," alt="Company logo">
  <span id="info" title="More information">i</span>
  <button id="submit" data-testid="submit">Submit</button>
  <div id="unique-panel"><button id="apply">Apply</button></div>
  <button id="primary" class="primary" type="submit">Go</button>
  <div class="unique-footer" id="footer">Footer</div>
  <table>
    <tr id="row-0"><td>Ada</td><td>Active</td></tr>
    <tr id="row-1"><td>Alan</td><td>Draft</td><td><input type="checkbox"></td></tr>
    <tr id="row-2"><td>Grace</td><td>Draft</td><td><button id="grace-edit">Edit</button></td></tr>
  </table>
  <p class="message" id="shown">Saved</p><p class="message" hidden>Old</p>
  <p id="no-data">No data found</p>
  <button id="close">Close</button>`;

test.describe('UniquePage example locators', () => {
    test.beforeEach(async ({ page }) => {
        new Healer(FingerprintStore.inMemory(), { ...env.healing, enabled: true }).attachTo(page.context());
        await page.setContent(UNIQUE);
    });

    test('each finds the element it is written for', async ({ page }) => {
        const unique = new UniquePage(page);
        const expected: [string, string][] = [
            ['heading', 'h1'],
            ['exactSaveButton', '#save'],
            ['helpLink', 'a'],
            ['nameField', '#name'],
            ['checkedBox', '#checked'],
            ['selectedTab', '#tab-on'],
            ['welcomeText', '#welcome'],
            ['readyStatus', '#ready'],
            ['emailField', '#email'],
            ['searchField', '#search'],
            ['logo', '#logo'],
            ['infoIcon', '#info'],
            ['submitButton', '#submit'],
            ['panel', '#unique-panel'],
            ['primaryButton', '#primary'],
            ['footer', '#footer'],
            ['firstRow', '#row-0'],
            ['lastRow', '#row-2'],
            ['thirdRow', '#row-2'],
            ['activeRows', '#row-0'],
            ['rowsWithCheckbox', '#row-1'],
            ['visibleMessages', '#shown'],
            ['panelApply', '#apply'],
            ['enabledSave', '#save'],
            ['saveOrSubmit', '#save'],
            ['noDataMessage', '#no-data'],
            ['closeButton', '#close'],
        ];
        for (const [property, selector] of expected) {
            await expectSameElement(page, unique[property as keyof UniquePage] as never, selector);
        }
        await expectSameElement(page, unique.saveButton, '#save');
        await expectSameElement(page, unique.rowButton('Grace', 'Edit'), '#grace-edit');
        await expect(unique.rowsWithoutDraft).toHaveCount(1);
        await expect(unique.rowsWithoutButton).toHaveCount(2);
        await expect(unique.row('Alan')).toHaveCount(1);
    });
});
