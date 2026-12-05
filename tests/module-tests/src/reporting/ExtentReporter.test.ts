import * as fs from 'fs';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { expect, test } from '@playwright/test';
import type { FullConfig, FullResult, Suite, TestCase, TestResult, TestStep } from '@playwright/test/reporter';
import ExtentReporter from './ExtentReporter';

/**
 * The Extent report of one scenario, built from Playwright's results as a run would give them, then opened in a
 * browser: the step's screenshot is embedded and opens full size from its icon; its data table, request and response
 * and the error's stack trace are shown.
 */

/** A tiny JPEG-typed image (the content does not matter to the report). */
const IMAGE = Buffer.from('ffd8ffe000104a464946', 'hex');

/** A Gherkin step as playwright-bdd reports it. */
function step(title: string, attachments: TestStep['attachments'], error?: TestStep['error']): TestStep {
    return {
        category: 'test.step',
        title,
        startTime: new Date(),
        duration: 120,
        error,
        attachments,
        steps: [],
    } as unknown as TestStep;
}

/** The scenario: a passed step with a table, a request, a response and a screenshot; a failed step with a stack. */
function scenario(): { test: TestCase; result: TestResult } {
    const steps = [
        step('When I create a customer', [
            { name: 'Data table', contentType: 'text/csv', body: Buffer.from('name,city\nAda,"London, UK"') },
            {
                name: 'Request: POST /customers',
                contentType: 'text/plain',
                body: Buffer.from('POST http://x/customers'),
            },
            { name: 'Response: 201 POST /customers', contentType: 'text/plain', body: Buffer.from('201 Created') },
            { name: 'When I create a customer', contentType: 'image/jpeg', body: IMAGE },
        ]),
        step('Then the customer is shown', [], {
            message: 'expected shown',
            stack: 'Error: expected shown\n    at steps.ts:12',
        }),
    ];
    const test = {
        title: 'Create a customer',
        titlePath: () => ['', 'parallel', 'customers.feature.spec.js', 'Customers', 'Create a customer'],
        parent: { title: 'Customers' },
        tags: ['@ui'],
        location: { file: 'features/ui/customers.feature.spec.js', line: 6 },
    } as unknown as TestCase;
    const result = {
        status: 'failed',
        retry: 0,
        duration: 240,
        startTime: new Date(),
        errors: [{ message: 'expected shown', stack: 'Error: expected shown\n    at steps.ts:12' }],
        attachments: [],
        steps,
    } as unknown as TestResult;
    return { test, result };
}

test('the Extent report shows tables, API calls and stack traces, and opens an embedded screenshot from its icon', async ({
    page,
}, testInfo) => {
    const file = testInfo.outputPath('extent', 'index.html');
    const reporter = new ExtentReporter({ outputFile: file, title: 'Report' });
    reporter.onBegin({ workers: 1 } as FullConfig, {} as Suite);
    const { test: scenarioCase, result } = scenario();
    reporter.onTestEnd(scenarioCase, result);
    reporter.onEnd({ status: 'failed' } as FullResult);

    expect(fs.existsSync(path.join(path.dirname(file), 'screenshots')), 'no screenshots folder: embedded').toBe(false);
    await page.goto(pathToFileURL(file).href);
    await page.locator('nav a[data-view="tests"]').click();
    await page.locator('details.test > summary').click();

    await expect(page.locator('table.data tr')).toHaveCount(2);
    await expect(page.locator('table.data tr').nth(1).locator('td')).toHaveText(['Ada', 'London, UK']);
    await expect(page.locator('details.att > summary')).toContainText([
        'Request: POST /customers',
        'Response: 201 POST /customers',
        'Stack trace',
    ]);

    await expect(page.locator('#zoom')).toBeHidden();
    await page.locator('button.shot').click();
    await expect(page.locator('#zoom')).toBeVisible();
    expect(await page.locator('#zoom img').getAttribute('src')).toMatch(/^data:image\/jpeg;base64,/);
    await page.keyboard.press('Escape');
    await expect(page.locator('#zoom')).toBeHidden();
});
