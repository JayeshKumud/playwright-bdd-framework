import * as fs from 'fs';
import * as path from 'path';
import type { FullResult, Reporter, TestCase } from '@playwright/test/reporter';
import { env } from '../config/env';
import { Logger } from '../core/log';
import { publishAllureReports } from './publish/AllurePublisher';
import { publishArtifactoryReports } from './publish/ArtifactoryPublisher';
import { jobUrl, runId, shouldPublish } from './publish/run';

const log = Logger.of(__filename);

/** The report URLs, as written to test-execution-summary.json. */
type ReportUrls = { jfrog_report_url?: string; allure_report_url?: string };

/**
 * Publishes the reports when the run ends (in CI, or with PUBLISH_REPORTS=true): the Extent zip to Artifactory, the
 * Allure results to Allure Docker Service. Must be the last reporter. Failures are logged, never fail the run.
 */
export default class PublishReporter implements Reporter {
    private readonly started = new Date();
    private ran = false;

    /** @param options - the report folders and the summary file */
    constructor(private readonly options: { allureResultsDir: string; extentDir: string; summaryFile: string }) {}

    onTestEnd(_test: TestCase): void {
        this.ran = true;
    }

    async onEnd(_result: FullResult): Promise<void> {
        if (!this.ran) return; // --list, or no scenario selected: nothing new to publish
        if (!shouldPublish()) {
            log.info('Reports not published: not a pipeline run (PUBLISH_REPORTS=true publishes anyway)');
            return;
        }
        const id = runId(this.started);
        const urls: ReportUrls = {
            jfrog_report_url: await attempt('Artifactory', () =>
                publishArtifactoryReports(
                    this.options.extentDir,
                    env.publish.artifactory,
                    `${env.name}/extent-report-${env.name}-${id}.zip`,
                ),
            ),
            allure_report_url: await attempt('Allure', () =>
                publishAllureReports(this.options.allureResultsDir, env.publish.allure, {
                    name: `${env.name} ${id}`,
                    from: jobUrl(),
                }),
            ),
        };
        printUrls(urls);
        addToSummary(this.options.summaryFile, urls);
    }

    printsToStdio(): boolean {
        return false;
    }
}

/** Runs one publisher; a failure is only logged. */
async function attempt(name: string, publish: () => Promise<string | undefined>): Promise<string | undefined> {
    try {
        return await publish();
    } catch (error) {
        log.error('Publishing to {} failed: {}', name, error instanceof Error ? error.message : String(error));
        return undefined;
    }
}

/** Prints the URLs. */
function printUrls(urls: ReportUrls): void {
    if (urls.jfrog_report_url) console.log(`JFROG ARTIFACTORY REPORT URL : ${urls.jfrog_report_url}`);
    if (urls.allure_report_url) console.log(`ALLURE REPORT URL : ${urls.allure_report_url}`);
}

/** Adds the URLs to test-execution-summary.json, if it exists. */
function addToSummary(file: string, urls: ReportUrls): void {
    if (!fs.existsSync(file)) return;
    const summary = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
    for (const [key, url] of Object.entries(urls)) if (url) summary[key] = url;
    fs.writeFileSync(path.resolve(file), JSON.stringify(summary, null, 2));
}
