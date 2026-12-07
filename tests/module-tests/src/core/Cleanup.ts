import { Logger } from './log';

const log = Logger.of(__filename);

/**
 * Clean-up actions, run after the scenario, newest first, pass or fail. A failing action is reported; the others
 * still run.
 *
 *   cleanup.add(`delete file ${name}`, () => fs.promises.rm(name));
 */
export class Cleanup {
    private readonly actions: { name: string; run: () => Promise<unknown> }[] = [];

    /**
     * @param name - what it does, shown if it fails
     * @param run - the action
     */
    add(name: string, run: () => Promise<unknown>): void {
        this.actions.push({ name, run });
    }

    /** Runs the actions newest first; returns the failures as "name: message" lines. */
    async runAll(): Promise<string[]> {
        const failures: string[] = [];
        for (const action of this.actions.reverse()) {
            try {
                await action.run();
            } catch (error) {
                failures.push(`${action.name}: ${error instanceof Error ? error.message : String(error)}`);
                log.error('Clean-up failed: {}', action.name, error);
            }
        }
        this.actions.length = 0;
        return failures;
    }
}
