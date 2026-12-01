import * as fs from 'fs';
import * as path from 'path';
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';
import { allImages, duration, html, ImageStore, ResultCollector, RunResult } from './results';

/**
 * The run summary, the same files as agentic-qa-java's RunSummaryPlugin and JsonReporter, in reports/:
 *
 * | File | What |
 * |---|---|
 * | run-summary.html | totals, environment, one row per scenario, failure screenshots and errors |
 * | run-summary.json | the same as data |
 * | test-execution-summary.json | `{ total, passed, failed, testResults: [{ testId, duration, status }] }` |
 * | failed-scenarios.txt | one failed scenario per line (`file:line title`), empty when all passed |
 *
 * and a `[REPORT]` line in the console with the totals and where the reports are.
 */
export default class SummaryReporter implements Reporter {
    private readonly results: ResultCollector;
    private readonly store: ImageStore;
    private ran = false;
    private readonly dir: string;

    /**
     * @param options.outputDir              the folder of the files (reports/)
     * @param options.embedScreenshotsUpToMb failure screenshots are embedded in run-summary.html up to this total (5 MB),
     *                                       else linked from reports/run-summary-screenshots/
     */
    constructor(private readonly options: { outputDir?: string; embedScreenshotsUpToMb?: number } = {}) {
        this.dir = path.resolve(options.outputDir ?? 'reports');
        this.store = new ImageStore(this.dir, 'run-summary-screenshots');
        // only the failure screenshots: the step screenshots are in the other reports
        this.results = new ResultCollector(this.store, false);
    }

    onBegin(config: FullConfig, suite: Suite): void {
        this.results.begin(config, suite);
    }

    onTestEnd(test: TestCase, result: TestResult): void {
        if (!this.ran) this.store.clear();
        this.ran = true;
        this.results.testEnd(test, result);
    }

    onEnd(result: FullResult): void {
        if (!this.ran) return; // --list, or no scenario selected: keep the reports of the last run
        const run = this.results.end(result.status);
        fs.mkdirSync(this.dir, { recursive: true });
        const { scenarios, totals } = run;

        fs.writeFileSync(path.join(this.dir, 'run-summary.json'), JSON.stringify(withoutImages(run), null, 2));
        fs.writeFileSync(
            path.join(this.dir, 'test-execution-summary.json'),
            JSON.stringify(
                {
                    total: totals.total,
                    passed: totals.passed + totals.flaky,
                    failed: totals.failed,
                    skipped: totals.skipped,
                    testResults: scenarios.map((s) => ({
                        testId: s.testId,
                        duration: Number((s.durationMs / 1000).toFixed(3)),
                        status: s.status === 'failed' ? 'Failed' : s.status === 'skipped' ? 'Skipped' : 'Passed',
                    })),
                },
                null,
                2,
            ),
        );
        fs.writeFileSync(
            path.join(this.dir, 'failed-scenarios.txt'),
            scenarios
                .filter((s) => s.status === 'failed')
                .map((s) => `${s.file}:${s.line} ${s.title}`)
                .join('\n'),
        );
        this.store.inline(allImages(run), (this.options.embedScreenshotsUpToMb ?? 5) * 1024 * 1024);
        fs.writeFileSync(path.join(this.dir, 'run-summary.html'), page(run));

        const parts = [`${totals.passed} passed`, `${totals.failed} failed`, `${totals.skipped} skipped`];
        if (totals.flaky) parts.push(`${totals.flaky} flaky`);
        const healed = scenarios.reduce((n, s) => n + s.heals.length, 0);
        if (healed) parts.push(`${healed} locator(s) healed (reports/healing/healing-report.html)`);
        console.log(
            `[REPORT] ${totals.total} scenarios: ${parts.join(', ')} in ${duration(run.durationMs)}. ` +
                `Summary: ${path.join(this.dir, 'run-summary.html')} | Extent: ${path.join(this.dir, 'extent', 'index.html')}`,
        );
        const alone = sequentialCost(run);
        if (alone) console.log(alone);
    }

    printsToStdio(): boolean {
        return false;
    }
}

/**
 * What the strict @Sequential scenarios cost: they run alone after everything else, so their time adds to the run
 * one by one. Shown when they took a noticeable part of it, with what to do about it.
 */
function sequentialCost(run: RunResult): string | undefined {
    const ran = run.scenarios.filter((s) => s.project === 'sequential' && s.status !== 'skipped');
    if (!ran.length) return undefined;
    const start = Math.min(...ran.map((s) => Date.parse(s.startTime)));
    const end = Math.max(...ran.map((s) => Date.parse(s.startTime) + s.durationMs));
    const share = Math.round(((end - start) / Math.max(run.durationMs, 1)) * 100);
    const line = `[REPORT] @Sequential: ${ran.length} scenario(s) ran alone after the others, ${duration(end - start)} (${share}% of the run).`;
    return share >= 20
        ? `${line} Tag scenarios that only clash with each other @Sequential:<group> instead, so they run beside the rest (docs/execution-modes.md).`
        : line;
}

function withoutImages(run: RunResult): unknown {
    return {
        ...run,
        heals: run.scenarios.reduce((n, s) => n + s.heals.length, 0),
        scenarios: run.scenarios.map(({ images, steps, ...s }) => ({
            ...s,
            screenshots: images.length + steps.reduce((n, st) => n + st.images.length, 0),
            steps: steps.map(({ images: _images, ...st }) => st),
        })),
    };
}

function page(run: RunResult): string {
    const { totals } = run;
    const rate =
        totals.total - totals.skipped
            ? Math.round(((totals.passed + totals.flaky) / (totals.total - totals.skipped)) * 100)
            : 0;
    const rows = run.scenarios
        .map(
            (s) => `<tr class="${s.status}">
  <td><span class="badge ${s.status}">${s.status}</span></td>
  <td>${html(s.testId)}</td>
  <td>${html(s.feature)}<div class="muted">${html(s.file)}:${s.line}</div></td>
  <td>${html(s.title)}${s.heals.length ? ` <span class="chip" title="${html(s.heals.map((h) => `${h.description}: ${h.oldSelector} -> ${h.newSelector}`).join('\n'))}">healed ${s.heals.length}</span>` : ''}${s.error ? `<pre>${html(s.error)}</pre>` : ''}${s.images
      .map((i) => `<img src="${i.src}" alt="${html(i.name)}" title="${html(i.name)}">`)
      .join('')}</td>
  <td>${html(s.project)}</td>
  <td class="num">${duration(s.durationMs)}${s.retries ? `<div class="muted">retry ${s.retries}</div>` : ''}</td>
</tr>`,
        )
        .join('\n');
    const heals = run.scenarios.flatMap((s) =>
        s.heals.map((h) => ({ ...h, scenario: s.title, location: `${s.file}:${s.line}` })),
    );
    const healRows = heals
        .map(
            (
                h,
            ) => `<tr><td>${html(h.description)}<div class="muted">${html(h.file)}</div></td><td><code>${html(h.oldSelector)}</code> → <code>${html(h.newSelector)}</code></td>
  <td class="num">${h.score.toFixed(2)} <span class="muted">vs ${h.runnerUp.toFixed(2)}</span></td><td>${html(h.scenario)}<div class="muted">${html(h.location)}</div></td></tr>`,
        )
        .join('\n');
    const healSection = heals.length
        ? `<h2>Healed locators</h2>
<p class="muted">Selectors that found nothing; the test used the element on the right. Update the locator file. Details: <a href="healing/healing-report.html">healing report</a>.</p>
<table><thead><tr><th>Element</th><th>Selector</th><th>Score</th><th>Scenario</th></tr></thead><tbody>${healRows}</tbody></table>`
        : '';
    const env = Object.entries(run.environment)
        .map(([k, v]) => `<tr><th>${html(k)}</th><td>${html(v)}</td></tr>`)
        .join('');
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Run summary</title>
<style>
  body { font: 14px/1.45 system-ui, sans-serif; margin: 24px; color: #1f2328; }
  h1 { font-size: 20px; margin: 0 0 4px; } .muted { color: #656d76; font-size: 12px; }
  .cards { display: flex; gap: 12px; margin: 16px 0; flex-wrap: wrap; }
  .card { border: 1px solid #d0d7de; border-radius: 8px; padding: 10px 16px; min-width: 110px; }
  .card b { display: block; font-size: 24px; }
  .passed b, .badge.passed { color: #1a7f37; } .failed b, .badge.failed { color: #cf222e; }
  .skipped b, .badge.skipped { color: #656d76; } .flaky b, .badge.flaky { color: #9a6700; }
  table { border-collapse: collapse; width: 100%; } th, td { text-align: left; vertical-align: top; padding: 6px 8px; border-bottom: 1px solid #d0d7de; }
  .badge { font-weight: 600; text-transform: uppercase; font-size: 11px; } .num { white-space: nowrap; }
  pre { white-space: pre-wrap; background: #fff8f8; border: 1px solid #ffcecb; padding: 8px; font-size: 12px; max-height: 240px; overflow: auto; }
  img { max-width: 320px; display: block; margin-top: 6px; border: 1px solid #d0d7de; }
  .env { width: auto; margin-bottom: 16px; } .env th { font-weight: 500; color: #656d76; }
  h2 { font-size: 16px; margin: 24px 0 8px; } .healed b { color: #9a6700; }
  .chip { background: #fff8c5; color: #9a6700; border: 1px solid #d4a72c; border-radius: 10px; padding: 0 6px; font-size: 11px; white-space: nowrap; }
  code { font: 12px ui-monospace, Consolas, monospace; background: #f6f8fa; padding: 1px 4px; border-radius: 4px; }
</style></head><body>
<h1>Run summary</h1>
<div class="muted">${html(run.startTime.toLocaleString())} · ${duration(run.durationMs)} · result: ${html(run.status)}</div>
<div class="cards">
  <div class="card"><b>${totals.total}</b>scenarios</div>
  <div class="card passed"><b>${totals.passed}</b>passed</div>
  <div class="card failed"><b>${totals.failed}</b>failed</div>
  <div class="card skipped"><b>${totals.skipped}</b>skipped</div>
  <div class="card flaky"><b>${totals.flaky}</b>flaky</div>
  <div class="card"><b>${rate}%</b>pass rate (run scenarios)</div>
  <div class="card healed"><b>${heals.length}</b>locators healed</div>
</div>
<table class="env">${env}</table>
<table><thead><tr><th>Status</th><th>Test id</th><th>Feature</th><th>Scenario</th><th>Project</th><th>Time</th></tr></thead>
<tbody>
${rows}
</tbody></table>
${healSection}
</body></html>`;
}
