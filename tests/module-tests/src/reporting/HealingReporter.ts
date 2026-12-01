import * as fs from 'fs';
import * as path from 'path';
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter';
import { env } from '../config/env';
import { Fingerprint } from '../healing/Fingerprint';
import { BaselineChanges, FingerprintStore } from '../healing/FingerprintStore';
import { HealEvent } from '../healing/HealEvent';
import { duration, heals, html, scenarioLocation } from './results';

/** The tag of scenarios that heal on purpose (features/ui/self_healing.feature): their heals are expected. */
const EXPECTED_TAG = '@healing';

/** A heal with the scenario it happened in. */
interface ScenarioHeal extends HealEvent {
    scenario: string;
    file: string;
    /** The feature file and line of the scenario. */
    location: string;
    status: string;
    expected: boolean;
}

/** One locator to fix: every heal of the same element to the same selector. */
interface Fix {
    file: string;
    key: string;
    name: string;
    description: string;
    oldSelector: string;
    newSelector: string;
    score: number;
    runnerUp: number;
    heals: number;
    scenarios: string[];
    expected: boolean;
}

/**
 * The self-healing report and the baseline update, the same information agentic-qa-java spreads over heals.jsonl,
 * the "self-healing" attachment and the run summary, in one place:
 *
 * | File (reports/healing/) | What |
 * |---|---|
 * | healing-report.html | what to fix in which locator file, every heal with its scenario, the baseline changes |
 * | healing-report.json | the same as data, for a pipeline |
 * | heals.jsonl | one line per heal, written by the workers as they heal (src/healing/Healer.ts) |
 * | fingerprints.updated.json | the new baseline, when HEALING_UPDATE_BASELINE=false keeps the real one unchanged |
 *
 * At the end of the run it merges the fingerprints the workers captured (reports/healing/captures/) into
 * HEALING_FINGERPRINTS_FILE, and prints `[HEAL]` lines: what healed, what to fix, what the baseline got.
 */
export default class HealingReporter implements Reporter {
    private readonly dir: string;
    private readonly fingerprintsFile: string;
    private readonly updateBaseline: boolean;
    private readonly byTest = new Map<TestCase, ScenarioHeal[]>();
    private startTime = new Date();
    private ran = false;

    /**
     * @param options.outputDir        the report folder (HEALING_REPORT_DIR)
     * @param options.fingerprintsFile the baseline (HEALING_FINGERPRINTS_FILE)
     * @param options.updateBaseline   write the merged baseline back (HEALING_UPDATE_BASELINE)
     */
    constructor(options: { outputDir?: string; fingerprintsFile?: string; updateBaseline?: boolean } = {}) {
        this.dir = path.resolve(options.outputDir ?? env.healing.reportDir);
        this.fingerprintsFile = path.resolve(options.fingerprintsFile ?? env.healing.fingerprintsFile);
        this.updateBaseline = options.updateBaseline ?? env.healing.updateBaseline;
    }

    onBegin(): void {
        this.startTime = new Date();
    }

    onTestBegin(): void {
        if (this.ran) return;
        this.ran = true;
        // the files of an earlier run (npm run bdd:test cleans reports/ anyway; a plain `playwright test` does not). Workers have
        // only just started: a worker rewrites its whole captures file on every change, so nothing it captured is lost.
        for (const name of [
            'captures',
            'heals.jsonl',
            'healing-report.html',
            'healing-report.json',
            'fingerprints.updated.json',
        ]) {
            fs.rmSync(path.join(this.dir, name), { recursive: true, force: true });
        }
    }

    onTestEnd(test: TestCase, result: TestResult): void {
        const { file, line } = scenarioLocation(test);
        const expected = test.tags.includes(EXPECTED_TAG);
        // the last attempt wins, like the other reports
        this.byTest.set(
            test,
            heals(result).map((h) => ({
                ...h,
                scenario: test.title,
                location: `${file}:${line}`,
                status: result.status,
                expected,
            })),
        );
    }

    onEnd(result: FullResult): void {
        if (!this.ran) return; // --list, or nothing selected: keep the last run's report and baseline
        const all = [...this.byTest.values()].flat().sort((a, b) => a.at.localeCompare(b.at));
        const fixes = toFixes(all);
        const baseline = this.mergeBaseline();

        fs.mkdirSync(this.dir, { recursive: true });
        const report = {
            startTime: this.startTime.toISOString(),
            durationMs: Date.now() - this.startTime.getTime(),
            status: result.status,
            settings: { ...env.healing, fingerprintsFile: this.fingerprintsFile, updateBaseline: this.updateBaseline },
            totals: {
                heals: all.length,
                unexpected: all.filter((h) => !h.expected).length,
                expected: all.filter((h) => h.expected).length,
                scenarios: new Set(all.map((h) => h.location)).size,
                locatorsToFix: fixes.filter((f) => !f.expected).length,
                baselineAdded: baseline.changes.added.length,
                baselineUpdated: baseline.changes.updated.length,
            },
            fixes,
            heals: all,
            baseline: {
                file: baseline.file,
                written: baseline.written,
                added: baseline.changes.added,
                updated: baseline.changes.updated,
            },
        };
        fs.writeFileSync(path.join(this.dir, 'healing-report.json'), JSON.stringify(report, null, 2));
        const htmlFile = path.join(this.dir, 'healing-report.html');
        fs.writeFileSync(htmlFile, page(report, baseline.changes));

        const unexpected = fixes.filter((f) => !f.expected);
        if (all.length) {
            console.log(
                `[HEAL] ${all.length} locator heal(s) in ${report.totals.scenarios} scenario(s)` +
                    (report.totals.expected
                        ? ` (${report.totals.expected} expected, in ${EXPECTED_TAG} scenarios)`
                        : '') +
                    `. Report: ${htmlFile}`,
            );
            for (const f of unexpected)
                console.log(
                    `[HEAL]   update ${f.file}: "${f.name}" '${f.oldSelector}' -> '${f.newSelector}' (score ${f.score.toFixed(2)})`,
                );
        }
        if (baseline.changes.added.length || baseline.changes.updated.length) {
            console.log(
                `[HEAL] baseline: ${baseline.changes.added.length} new, ${baseline.changes.updated.length} changed fingerprint(s) ` +
                    (baseline.written
                        ? `written to ${baseline.file}`
                        : `in ${baseline.file} (HEALING_UPDATE_BASELINE=false)`),
            );
        }
    }

    /** Merges the workers' captures into the baseline; writes it back, or next to the report if updates are off. */
    private mergeBaseline(): { changes: BaselineChanges; file: string; written: boolean } {
        let before: Record<string, Fingerprint> = {};
        try {
            before = FingerprintStore.read(this.fingerprintsFile);
        } catch (e) {
            console.log(`[HEAL] ${(e as Error).message}; the baseline is left as it is`);
            return {
                changes: { added: [], updated: [], fingerprints: {} },
                file: this.fingerprintsFile,
                written: false,
            };
        }
        const changes = FingerprintStore.mergeCaptures(before, path.join(this.dir, 'captures'));
        if (!changes.added.length && !changes.updated.length)
            return { changes, file: this.fingerprintsFile, written: false };
        if (this.updateBaseline) {
            FingerprintStore.write(this.fingerprintsFile, changes.fingerprints);
            return { changes, file: this.fingerprintsFile, written: true };
        }
        const copy = path.join(this.dir, 'fingerprints.updated.json');
        FingerprintStore.write(copy, changes.fingerprints);
        return { changes, file: copy, written: false };
    }

    printsToStdio(): boolean {
        return false;
    }
}

/** Groups the heals by element and new selector: one line per thing to change in a locator file. */
function toFixes(all: ScenarioHeal[]): Fix[] {
    const byKey = new Map<string, Fix>();
    for (const h of all) {
        const id = `${h.key} ${h.newSelector}`;
        let fix = byKey.get(id);
        if (!fix) {
            fix = {
                file: h.file,
                key: h.key,
                name: h.key.split('.')[1] ?? h.key,
                description: h.description,
                oldSelector: h.oldSelector,
                newSelector: h.newSelector,
                score: h.score,
                runnerUp: h.runnerUp,
                heals: 0,
                scenarios: [],
                expected: true,
            };
            byKey.set(id, fix);
        }
        fix.heals++;
        fix.score = Math.min(fix.score, h.score);
        fix.runnerUp = Math.max(fix.runnerUp, h.runnerUp);
        fix.expected &&= h.expected;
        if (!fix.scenarios.includes(h.scenario)) fix.scenarios.push(h.scenario);
    }
    return [...byKey.values()].sort(
        (a, b) => Number(a.expected) - Number(b.expected) || a.file.localeCompare(b.file) || a.key.localeCompare(b.key),
    );
}

type Report = {
    startTime: string;
    durationMs: number;
    status: string;
    settings: typeof env.healing;
    totals: Record<string, number>;
    fixes: Fix[];
    heals: ScenarioHeal[];
    baseline: { file: string; written: boolean };
};

function page(report: Report, changes: BaselineChanges): string {
    const { totals, settings } = report;
    const minScore = settings.minScore;
    const scoreBar = (
        score: number,
        runnerUp: number,
    ) => `<span class="score" title="score ${score.toFixed(2)}, runner-up ${runnerUp.toFixed(2)}, minimum ${minScore.toFixed(2)}">
  <span class="bar"><span class="fill" style="width:${Math.round(score * 100)}%"></span><span class="ru" style="left:${Math.round(runnerUp * 100)}%"></span><span class="min" style="left:${Math.round(minScore * 100)}%"></span></span>
  <b>${score.toFixed(2)}</b><span class="muted"> vs ${runnerUp.toFixed(2)}</span></span>`;

    const fixRows = (fixes: Fix[]) =>
        fixes
            .map(
                (f) => `<tr>
  <td><code>${html(f.file)}</code></td>
  <td><b>${html(f.name)}</b><div class="muted">${html(f.description)}</div></td>
  <td><code class="old">${html(f.oldSelector)}</code></td>
  <td><code class="new">${html(f.newSelector)}</code></td>
  <td>${scoreBar(f.score, f.runnerUp)}</td>
  <td class="num">${f.heals}</td>
  <td>${f.scenarios.map((s) => `<div>${html(s)}</div>`).join('')}</td>
</tr>`,
            )
            .join('\n');

    const toFix = report.fixes.filter((f) => !f.expected);
    const expected = report.fixes.filter((f) => f.expected);
    const snippets = [...new Set(toFix.map((f) => f.file))]
        .map((file) => {
            const lines = toFix
                .filter((f) => f.file === file)
                .map((f) => `  "${f.name}": { "selector": "${f.newSelector.replace(/"/g, '\\"')}", ... },`);
            return `<div class="snippet"><div class="muted">src/pages/${html(file)}</div><pre>${html(lines.join('\n'))}</pre></div>`;
        })
        .join('');

    const fixTable = (
        fixes: Fix[],
    ) => `<table><thead><tr><th>Locator file</th><th>Element</th><th>Selector in the file</th><th>Selector that worked</th><th>Score vs runner-up</th><th class="num">Heals</th><th>Scenarios</th></tr></thead>
<tbody>${fixRows(fixes)}</tbody></table>`;

    const healRows = report.heals
        .map(
            (h) => `<tr class="${h.expected ? 'expected' : ''}">
  <td class="num">${html(new Date(h.at).toLocaleTimeString())}</td>
  <td>${html(h.scenario)}<div class="muted">${html(h.location)} · <span class="st ${h.status}">${html(h.status)}</span>${h.expected ? ' · expected' : ''}</div></td>
  <td><b>${html(h.description)}</b><div class="muted">${html(h.key)}</div></td>
  <td><code class="old">${html(h.oldSelector)}</code> → <code class="new">${html(h.newSelector)}</code></td>
  <td>${scoreBar(h.score, h.runnerUp)}</td>
  <td class="url">${html(h.url)}</td>
</tr>`,
        )
        .join('\n');

    const baselineList = (keys: string[]) =>
        keys.length
            ? `<table><tbody>${keys
                  .map(
                      (k) =>
                          `<tr><td><code>${html(k)}</code></td><td><pre class="fp">${html(JSON.stringify(changes.fingerprints[k]))}</pre></td></tr>`,
                  )
                  .join('')}</tbody></table>`
            : '<p class="muted">none</p>';

    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Self-healing report</title>
<style>
  body { font: 14px/1.45 system-ui, sans-serif; margin: 24px; color: #1f2328; max-width: 1400px; }
  h1 { font-size: 20px; margin: 0 0 4px; } h2 { font-size: 16px; margin: 28px 0 8px; } .muted { color: #656d76; font-size: 12px; }
  .cards { display: flex; gap: 12px; margin: 16px 0; flex-wrap: wrap; }
  .card { border: 1px solid #d0d7de; border-radius: 8px; padding: 10px 16px; min-width: 130px; }
  .card b { display: block; font-size: 24px; } .card.warn b { color: #9a6700; } .card.ok b { color: #1a7f37; }
  table { border-collapse: collapse; width: 100%; } th, td { text-align: left; vertical-align: top; padding: 6px 8px; border-bottom: 1px solid #d0d7de; }
  th { font-weight: 600; font-size: 12px; color: #656d76; } .num { white-space: nowrap; text-align: right; }
  code { font: 12px ui-monospace, SFMono-Regular, Consolas, monospace; background: #f6f8fa; padding: 1px 4px; border-radius: 4px; word-break: break-all; }
  code.old { text-decoration: line-through; color: #cf222e; background: #fff8f8; } code.new { color: #1a7f37; background: #f0fff4; }
  .score { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
  .bar { position: relative; display: inline-block; width: 90px; height: 8px; background: #eaeef2; border-radius: 4px; }
  .fill { position: absolute; left: 0; top: 0; bottom: 0; background: #1a7f37; border-radius: 4px; }
  .ru, .min { position: absolute; top: -3px; bottom: -3px; width: 2px; } .ru { background: #9a6700; } .min { background: #1f2328; opacity: .5; }
  .snippet { margin: 8px 0; } pre { background: #f6f8fa; border: 1px solid #d0d7de; padding: 8px; margin: 4px 0; font-size: 12px; white-space: pre-wrap; }
  pre.fp { margin: 0; border: 0; padding: 0; background: none; }
  tr.expected td { color: #656d76; } .st.failed { color: #cf222e; } .st.passed { color: #1a7f37; } .url { font-size: 12px; word-break: break-all; }
  .empty { border: 1px dashed #d0d7de; border-radius: 8px; padding: 16px; color: #656d76; }
  .legend { font-size: 12px; color: #656d76; margin: 4px 0 8px; } .legend i { display: inline-block; width: 10px; height: 8px; margin: 0 4px 0 10px; vertical-align: middle; }
</style></head><body>
<h1>Self-healing report</h1>
<div class="muted">${html(new Date(report.startTime).toLocaleString())} · ${duration(report.durationMs)} · result: ${html(report.status)} ·
healing ${settings.enabled ? 'on' : 'off'}, minimum score ${settings.minScore}, margin ${settings.minMargin}, probe ${settings.probeTimeoutMs} ms</div>
<div class="cards">
  <div class="card ${totals.unexpected ? 'warn' : 'ok'}"><b>${totals.unexpected}</b>unexpected heals</div>
  <div class="card ${totals.locatorsToFix ? 'warn' : 'ok'}"><b>${totals.locatorsToFix}</b>locators to update</div>
  <div class="card"><b>${totals.expected}</b>expected heals (${EXPECTED_TAG})</div>
  <div class="card"><b>${totals.scenarios}</b>scenarios with heals</div>
  <div class="card"><b>${totals.baselineAdded} / ${totals.baselineUpdated}</b>fingerprints new / changed</div>
</div>

<h2>Locators to update</h2>
${
    toFix.length
        ? `<p class="muted">These selectors found nothing, and the test went on with the element shown on the right. Put the new selector in the locator file;
the next passing run then refreshes the baseline. Check that the new selector is the element you mean: a heal is a best guess.</p>
<div class="legend"><i style="background:#1a7f37"></i>score of the element used <i style="background:#9a6700;width:2px"></i>runner-up <i style="background:#1f2328;opacity:.5;width:2px"></i>minimum score</div>
${fixTable(toFix)}
${snippets}`
        : '<div class="empty">Nothing to update: no locator healed outside the self-healing scenarios.</div>'
}

${expected.length ? `<h2>Expected heals (${EXPECTED_TAG} scenarios)</h2>\n<p class="muted">Heals the self-healing scenarios cause on purpose; nothing to fix.</p>\n${fixTable(expected)}` : ''}

<h2>Every heal</h2>
${report.heals.length ? `<table><thead><tr><th class="num">Time</th><th>Scenario</th><th>Element</th><th>Selector</th><th>Score vs runner-up</th><th>Page</th></tr></thead><tbody>${healRows}</tbody></table>` : '<div class="empty">No locator was healed in this run.</div>'}

<h2>Baseline</h2>
<p class="muted">${html(report.baseline.file)} ${report.baseline.written ? '(written by this run)' : changes.added.length || changes.updated.length ? '(not written: HEALING_UPDATE_BASELINE=false)' : '(unchanged)'}.
A fingerprint is captured when an element's selector finds exactly one element; heals never change it.</p>
<h3>New fingerprints</h3>
${baselineList(changes.added)}
<h3>Changed fingerprints</h3>
${baselineList(changes.updated)}
</body></html>`;
}
