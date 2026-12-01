import * as fs from 'fs';
import * as path from 'path';
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from '@playwright/test/reporter';
import { allImages, duration, html, ImageStore, ResultCollector, RunResult, ScenarioResult, Status } from './results';

/**
 * An HTML report in the style of the Extent Spark report agentic-qa-java writes (target/reports/extent/index.html),
 * at reports/extent/index.html. ExtentReports itself is a Java / .NET library with no maintained Node.js version,
 * so this reporter writes the same kind of page from Playwright's results:
 *
 * - Dashboard: totals, pass rate, a chart per status, start and end time, features and tags with their results,
 * - Tests: every scenario with its tags, its Gherkin steps (status, time, error), the screenshot after each step,
 *   the failure screenshot, and the scenario's log (core/log.ts); filter by status, search by name,
 * - Tags: scenarios per tag (Extent's categories),
 * - Environment: the settings of the run (Extent's system info).
 *
 * Screenshots are written to reports/extent/screenshots/ as the run goes (each one once), so a large run never holds
 * them in memory or makes a huge HTML file. When all of them together are at most `embedScreenshotsUpToMb` (5 MB by
 * default), they are embedded at the end instead and the folder is removed: a small report is one file that can be
 * mailed or archived as it is (agentic-qa-java's extent.reporter.spark.base64imagesrc=true). A large report needs
 * its screenshots folder next to it: archive the reports/extent folder.
 */
export default class ExtentReporter implements Reporter {
    private readonly results: ResultCollector;
    private readonly store: ImageStore;
    private ran = false;
    private readonly file: string;
    private readonly title: string;
    private readonly embedBytes: number;

    constructor(options: { outputFile?: string; title?: string; embedScreenshotsUpToMb?: number } = {}) {
        this.file = path.resolve(options.outputFile ?? 'reports/extent/index.html');
        this.title = options.title ?? 'Test report';
        this.embedBytes = (options.embedScreenshotsUpToMb ?? 5) * 1024 * 1024;
        this.store = new ImageStore(path.dirname(this.file), 'screenshots');
        this.results = new ResultCollector(this.store);
    }

    onBegin(config: FullConfig, suite: Suite): void {
        this.results.begin(config, suite);
    }

    onTestEnd(test: TestCase, result: TestResult): void {
        if (!this.ran) this.store.clear(); // the first scenario of this run: drop the last run's screenshots
        this.ran = true;
        this.results.testEnd(test, result);
    }

    onEnd(result: FullResult): void {
        if (!this.ran) return; // --list, or no scenario selected: keep the reports of the last run
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        const run = this.results.end(result.status);
        this.store.inline(allImages(run), this.embedBytes);
        fs.writeFileSync(this.file, page(this.title, run));
    }

    printsToStdio(): boolean {
        return false;
    }
}

const COLORS: Record<Status, string> = { passed: '#2e9e5b', failed: '#d64545', skipped: '#8a94a6', flaky: '#d9a400' };
const ICONS: Record<string, string> = { passed: '✔', failed: '✘', skipped: '–', flaky: '!' };

function page(title: string, run: RunResult): string {
    const { totals } = run;
    const ran = totals.total - totals.skipped;
    const rate = ran ? Math.round(((totals.passed + totals.flaky) / ran) * 100) : 0;
    const end = new Date(run.startTime.getTime() + run.durationMs);
    const steps = run.scenarios.flatMap((s) => s.steps);
    const stepTotals = { passed: 0, failed: 0, skipped: 0 };
    for (const st of steps) stepTotals[st.status]++;
    return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${html(title)}</title>
<style>${STYLE}</style></head>
<body>
<nav>
  <div class="logo">${html(title)}</div>
  <a href="#" data-view="dashboard" class="active">Dashboard</a>
  <a href="#" data-view="tests">Tests</a>
  <a href="#" data-view="tags">Tags</a>
  <a href="#" data-view="environment">Environment</a>
</nav>
<main>
<section id="dashboard" class="view">
  <h1>Dashboard</h1>
  <div class="muted">${html(run.startTime.toLocaleString())} → ${html(end.toLocaleString())} · ${duration(run.durationMs)} · result: ${html(run.status)}</div>
  <div class="cards">
    <div class="card"><b>${totals.total}</b>Scenarios</div>
    <div class="card"><b style="color:${COLORS.passed}">${totals.passed}</b>Passed</div>
    <div class="card"><b style="color:${COLORS.failed}">${totals.failed}</b>Failed</div>
    <div class="card"><b style="color:${COLORS.skipped}">${totals.skipped}</b>Skipped</div>
    <div class="card"><b style="color:${COLORS.flaky}">${totals.flaky}</b>Flaky</div>
    <div class="card"><b>${rate}%</b>Pass rate</div>
  </div>
  <div class="charts">
    <div class="chart"><h3>Scenarios</h3>${donut(totals)}</div>
    <div class="chart"><h3>Steps</h3>${donut({ ...stepTotals, flaky: 0 })}</div>
  </div>
  <h2>Features</h2>${groupTable(run.scenarios, (s) => [s.feature])}
  <h2>Tags</h2>${groupTable(run.scenarios, (s) => s.tags)}
</section>
<section id="tests" class="view hidden">
  <h1>Tests</h1>
  <div class="filters">
    <button data-filter="all" class="active">All ${totals.total}</button>
    ${(['passed', 'failed', 'skipped', 'flaky'] as const).map((st) => `<button data-filter="${st}">${st} ${totals[st]}</button>`).join('')}
    <input id="search" type="search" placeholder="Search scenarios">
  </div>
  ${run.scenarios.map((s) => scenario(s)).join('\n')}
</section>
<section id="tags" class="view hidden">
  <h1>Tags</h1>
  ${tagSections(run.scenarios)}
</section>
<section id="environment" class="view hidden">
  <h1>Environment</h1>
  <table class="grid">${Object.entries(run.environment)
      .map(([k, v]) => `<tr><th>${html(k)}</th><td>${html(v)}</td></tr>`)
      .join('')}</table>
</section>
</main>
<div id="zoom" class="hidden"><img alt=""></div>
<script>${SCRIPT}</script>
</body></html>`;
}

function scenario(s: ScenarioResult): string {
    const steps = s.steps
        .map(
            (
                st,
            ) => `<li class="step ${st.status}"><span class="icon">${ICONS[st.status]}</span><span class="st-title">${html(st.title)}</span><span class="time">${duration(st.durationMs)}</span>
${st.error ? `<pre class="error">${html(st.error)}</pre>` : ''}${st.images.map((i) => `<img class="shot" src="${i.src}" alt="${html(i.name)}">`).join('')}</li>`,
        )
        .join('');
    return `<details class="test ${s.status}" data-status="${s.status}" data-name="${html(`${s.title} ${s.feature} ${s.tags.join(' ')}`.toLowerCase())}">
<summary><span class="badge ${s.status}">${s.status}</span><span class="t-title">${html(s.title)}</span>${s.heals.length ? `<span class="healed">healed ${s.heals.length}</span>` : ''}<span class="time">${duration(s.durationMs)}</span></summary>
<div class="body">
  <div class="muted">${html(s.feature)} · ${html(s.file)}:${s.line} · ${html(s.project)} · started ${html(new Date(s.startTime).toLocaleTimeString())}${s.retries ? ` · retry ${s.retries}` : ''}</div>
  <div class="tags">${s.tags.map((t) => `<span class="tag">${html(t)}</span>`).join('')}</div>
  ${s.error && !s.steps.some((st) => st.error) ? `<pre class="error">${html(s.error)}</pre>` : ''}
  <ol class="steps">${steps}</ol>
  ${s.heals.length ? `<div class="heals"><h4>Locators healed - update the locator file</h4><ul>${s.heals.map((h) => `<li><b>${html(h.description)}</b> <span class="muted">(${html(h.file)})</span>: <code>${html(h.oldSelector)}</code> → <code>${html(h.newSelector)}</code> <span class="muted">score ${h.score.toFixed(2)}, runner-up ${h.runnerUp.toFixed(2)}</span></li>`).join('')}</ul></div>` : ''}
  ${s.images.length ? `<h4>Screenshots</h4>${s.images.map((i) => `<figure><img class="shot" src="${i.src}" alt="${html(i.name)}"><figcaption>${html(i.name)}</figcaption></figure>`).join('')}` : ''}
  ${s.log ? `<details class="log"><summary>Log</summary><pre>${html(s.log)}</pre></details>` : ''}
</div></details>`;
}

function groupTable(scenarios: ScenarioResult[], keys: (s: ScenarioResult) => string[]): string {
    const groups = new Map<string, Record<Status, number>>();
    for (const s of scenarios) {
        for (const key of keys(s)) {
            const g = groups.get(key) ?? { passed: 0, failed: 0, skipped: 0, flaky: 0 };
            g[s.status]++;
            groups.set(key, g);
        }
    }
    const rows = [...groups.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, g]) => {
            const total = g.passed + g.failed + g.skipped + g.flaky;
            const bar = (['passed', 'flaky', 'failed', 'skipped'] as const)
                .map((st) =>
                    g[st]
                        ? `<span style="width:${(g[st] / total) * 100}%;background:${COLORS[st]}" title="${g[st]} ${st}"></span>`
                        : '',
                )
                .join('');
            return `<tr><td>${html(name)}</td><td class="n">${g.passed}</td><td class="n">${g.failed}</td><td class="n">${g.skipped}</td><td class="n">${g.flaky}</td><td class="bar">${bar}</td></tr>`;
        })
        .join('');
    return `<table class="grid"><thead><tr><th>Name</th><th>Passed</th><th>Failed</th><th>Skipped</th><th>Flaky</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
}

function tagSections(scenarios: ScenarioResult[]): string {
    const byTag = new Map<string, ScenarioResult[]>();
    for (const s of scenarios) for (const t of s.tags) byTag.set(t, [...(byTag.get(t) ?? []), s]);
    return [...byTag.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(
            ([tag, list]) =>
                `<details class="tag-group"><summary><span class="tag">${html(tag)}</span> ${list.length} scenario(s)</summary><ul>${list
                    .map(
                        (s) =>
                            `<li><span class="badge ${s.status}">${s.status}</span> ${html(s.title)} <span class="muted">${html(s.feature)}</span></li>`,
                    )
                    .join('')}</ul></details>`,
        )
        .join('');
}

/** An SVG donut chart of the statuses. */
function donut(counts: Record<Status, number>): string {
    const total = counts.passed + counts.failed + counts.skipped + counts.flaky;
    const r = 40;
    const c = 2 * Math.PI * r;
    let offset = 0;
    const arcs = (['passed', 'flaky', 'failed', 'skipped'] as const)
        .filter((st) => counts[st])
        .map((st) => {
            const len = (counts[st] / total) * c;
            const arc = `<circle r="${r}" cx="50" cy="50" fill="none" stroke="${COLORS[st]}" stroke-width="14" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-offset}"><title>${counts[st]} ${st}</title></circle>`;
            offset += len;
            return arc;
        })
        .join('');
    const legend = (['passed', 'failed', 'skipped', 'flaky'] as const)
        .map((st) => `<li><i style="background:${COLORS[st]}"></i>${st} ${counts[st]}</li>`)
        .join('');
    return `<div class="donut"><svg viewBox="0 0 100 100" width="140" height="140"><g transform="rotate(-90 50 50)">${
        total ? arcs : `<circle r="${r}" cx="50" cy="50" fill="none" stroke="#e3e7ee" stroke-width="14"/>`
    }</g><text x="50" y="55" text-anchor="middle" font-size="16" font-weight="600">${total}</text></svg><ul class="legend">${legend}</ul></div>`;
}

const STYLE = `
* { box-sizing: border-box; }
body { margin: 0; font: 14px/1.45 system-ui, -apple-system, Segoe UI, sans-serif; color: #1f2733; background: #f3f5f8; display: flex; min-height: 100vh; }
nav { width: 200px; background: #1f2733; color: #cfd6e0; padding: 16px 0; position: sticky; top: 0; height: 100vh; flex-shrink: 0; }
nav .logo { font-weight: 700; color: #fff; padding: 0 16px 16px; font-size: 15px; }
nav a { display: block; padding: 9px 16px; color: inherit; text-decoration: none; }
nav a.active, nav a:hover { background: #2c3747; color: #fff; }
main { flex: 1; padding: 20px 28px; min-width: 0; }
h1 { font-size: 20px; margin: 0 0 4px; } h2 { font-size: 15px; margin: 24px 0 8px; } h3 { font-size: 13px; margin: 0 0 8px; color: #5b6576; }
.muted { color: #6b7585; font-size: 12px; } .hidden { display: none !important; }
.cards { display: flex; gap: 12px; flex-wrap: wrap; margin: 16px 0; }
.card { background: #fff; border-radius: 8px; padding: 12px 18px; min-width: 120px; box-shadow: 0 1px 2px rgba(0,0,0,.06); color: #5b6576; }
.card b { display: block; font-size: 26px; color: #1f2733; }
.charts { display: flex; gap: 12px; flex-wrap: wrap; }
.chart { background: #fff; border-radius: 8px; padding: 14px 18px; box-shadow: 0 1px 2px rgba(0,0,0,.06); }
.donut { display: flex; align-items: center; gap: 16px; } .legend { list-style: none; padding: 0; margin: 0; font-size: 12px; }
.legend i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 6px; }
table.grid { border-collapse: collapse; width: 100%; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 2px rgba(0,0,0,.06); }
.grid th, .grid td { text-align: left; padding: 7px 10px; border-bottom: 1px solid #edf0f4; } .grid th { color: #5b6576; font-weight: 500; }
.grid td.n { width: 70px; } .grid td.bar { width: 30%; } .bar span { display: inline-block; height: 8px; }
.filters { display: flex; gap: 6px; margin: 14px 0; flex-wrap: wrap; align-items: center; }
.filters button { border: 1px solid #ccd3dd; background: #fff; border-radius: 14px; padding: 4px 12px; cursor: pointer; text-transform: capitalize; }
.filters button.active { background: #1f2733; color: #fff; border-color: #1f2733; }
.filters input { margin-left: auto; padding: 5px 10px; border: 1px solid #ccd3dd; border-radius: 6px; min-width: 240px; }
details.test { background: #fff; border-radius: 8px; margin-bottom: 8px; box-shadow: 0 1px 2px rgba(0,0,0,.06); border-left: 4px solid #8a94a6; }
details.test.passed { border-left-color: ${COLORS.passed}; } details.test.failed { border-left-color: ${COLORS.failed}; } details.test.flaky { border-left-color: ${COLORS.flaky}; }
details.test > summary { padding: 10px 14px; cursor: pointer; display: flex; gap: 10px; align-items: center; }
.t-title { flex: 1; font-weight: 500; } .time { color: #6b7585; font-size: 12px; white-space: nowrap; }
.badge { font-size: 10px; font-weight: 700; text-transform: uppercase; padding: 2px 7px; border-radius: 10px; color: #fff; background: #8a94a6; }
.badge.passed { background: ${COLORS.passed}; } .badge.failed { background: ${COLORS.failed}; } .badge.flaky { background: ${COLORS.flaky}; }
.healed { font-size: 10px; font-weight: 700; text-transform: uppercase; padding: 2px 7px; border-radius: 10px; color: #7a5200; background: #fff1c2; margin-right: 8px; }
.heals { border: 1px solid #f0d58a; background: #fffbea; border-radius: 6px; padding: 4px 12px; margin: 8px 0; } .heals h4 { margin: 6px 0; } .heals ul { margin: 4px 0 6px; padding-left: 18px; }
.body { padding: 0 14px 14px; } .tags { margin: 6px 0; } .tag { display: inline-block; background: #eef1f6; border-radius: 4px; padding: 1px 6px; margin: 0 4px 4px 0; font-size: 12px; }
ol.steps { list-style: none; padding: 0; margin: 10px 0; }
.step { padding: 6px 8px; border-bottom: 1px solid #f0f2f5; } .step .icon { display: inline-block; width: 18px; font-weight: 700; }
.step.passed .icon { color: ${COLORS.passed}; } .step.failed .icon { color: ${COLORS.failed}; } .step.skipped { color: #8a94a6; }
.step .st-title { margin-right: 8px; }
pre { white-space: pre-wrap; font-size: 12px; background: #f6f8fa; padding: 8px; border-radius: 6px; max-height: 360px; overflow: auto; }
pre.error { background: #fff4f4; border: 1px solid #f3c4c4; }
img.shot { display: block; max-width: 240px; margin: 6px 0 0 18px; border: 1px solid #dde2e9; border-radius: 4px; cursor: zoom-in; }
figure { margin: 6px 0; display: inline-block; } figcaption { font-size: 12px; color: #6b7585; margin-left: 18px; }
details.log > summary, details.tag-group > summary { cursor: pointer; color: #3b6fd8; margin-top: 8px; }
details.tag-group { background: #fff; border-radius: 8px; padding: 8px 14px; margin-bottom: 8px; box-shadow: 0 1px 2px rgba(0,0,0,.06); }
#zoom { position: fixed; inset: 0; background: rgba(0,0,0,.75); display: flex; align-items: center; justify-content: center; cursor: zoom-out; }
#zoom img { max-width: 95vw; max-height: 95vh; }
`;

const SCRIPT = `
document.querySelectorAll('nav a').forEach(function (a) {
  a.addEventListener('click', function (e) {
    e.preventDefault();
    document.querySelectorAll('nav a').forEach(function (x) { x.classList.toggle('active', x === a); });
    document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('hidden', v.id !== a.dataset.view); });
  });
});
var filter = 'all';
function apply() {
  var q = document.getElementById('search').value.toLowerCase();
  document.querySelectorAll('details.test').forEach(function (t) {
    var show = (filter === 'all' || t.dataset.status === filter) && (!q || t.dataset.name.indexOf(q) >= 0);
    t.classList.toggle('hidden', !show);
  });
}
document.querySelectorAll('.filters button').forEach(function (b) {
  b.addEventListener('click', function () {
    filter = b.dataset.filter;
    document.querySelectorAll('.filters button').forEach(function (x) { x.classList.toggle('active', x === b); });
    apply();
  });
});
document.getElementById('search').addEventListener('input', apply);
var zoom = document.getElementById('zoom');
document.addEventListener('click', function (e) {
  if (e.target.classList && e.target.classList.contains('shot')) { zoom.querySelector('img').src = e.target.src; zoom.classList.remove('hidden'); }
  else if (zoom.contains(e.target)) zoom.classList.add('hidden');
});
`;
