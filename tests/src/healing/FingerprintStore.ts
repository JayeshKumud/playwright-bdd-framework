import * as fs from 'fs';
import * as path from 'path';
import { env } from '../config/env';
import { Fingerprint, normalize, sameFingerprint } from './Fingerprint';

/** A fingerprint captured during this run, with when, so the newest one wins when the workers' files are merged. */
export interface Capture {
    fingerprint: Fingerprint;
    at: string;
    /** The page it was captured on. */
    url: string;
}

/** What merging a run's captures changed in the baseline. */
export interface BaselineChanges {
    added: string[];
    updated: string[];
    /** Every fingerprint after the merge, sorted by key. */
    fingerprints: Record<string, Fingerprint>;
}

/**
 * The baseline of element fingerprints: what each element looked like the last time its selector worked. The same
 * as agentic-qa-java's FingerprintStore, with one difference that comes from Playwright running workers as separate
 * processes (Java has one JVM):
 *
 * - every worker reads `healing/fingerprints.json` once, on first use, and keeps its own copy;
 * - a fingerprint that changed is used at once by that worker, and written to the worker's own file in
 *   `reports/healing/captures/` (so workers never write the same file);
 * - at the end of the run, HealingReporter merges those files into `healing/fingerprints.json` (newest capture
 *   wins, keys sorted so the file diffs cleanly), see {@link FingerprintStore.mergeCaptures}.
 *
 * Heals never write to the baseline, so it keeps describing the element the page object means.
 */
export class FingerprintStore {
    private static instance?: FingerprintStore;

    private readonly captures = new Map<string, Capture>();

    /**
     * @param fingerprints the baseline, by element key
     * @param capturesFile where this process writes what it captured; none for an in-memory store (unit tests)
     */
    constructor(
        private readonly fingerprints: Map<string, Fingerprint>,
        private readonly capturesFile?: string,
    ) {}

    /** The store of this worker process: the baseline file of the settings, read on first use. */
    static shared(): FingerprintStore {
        if (!FingerprintStore.instance) {
            const dir = path.join(env.healing.reportDir, 'captures');
            FingerprintStore.instance = new FingerprintStore(
                new Map(Object.entries(FingerprintStore.read(env.healing.fingerprintsFile))),
                path.join(dir, `worker-${process.pid}.json`),
            );
        }
        return FingerprintStore.instance;
    }

    /** A store that writes nothing, for unit tests. */
    static inMemory(fingerprints: Record<string, Fingerprint> = {}): FingerprintStore {
        return new FingerprintStore(new Map(Object.entries(fingerprints)));
    }

    /**
     * @param key the element key, for example "customers.searchInput"
     * @return its last known fingerprint, or undefined if the element never worked yet
     */
    get(key: string): Fingerprint | undefined {
        return this.fingerprints.get(key);
    }

    /** Every key with a fingerprint. */
    keys(): string[] {
        return [...this.fingerprints.keys()].sort();
    }

    /**
     * Records the fingerprint of an element whose selector worked. Writes this worker's captures file only when the
     * fingerprint differs from the one known.
     *
     * @return true if it changed
     */
    put(key: string, fingerprint: Fingerprint, url = ''): boolean {
        const clean = normalize(fingerprint);
        if (sameFingerprint(clean, this.fingerprints.get(key))) return false;
        this.fingerprints.set(key, clean);
        this.captures.set(key, { fingerprint: clean, at: new Date().toISOString(), url });
        if (this.capturesFile) {
            fs.mkdirSync(path.dirname(this.capturesFile), { recursive: true });
            fs.writeFileSync(this.capturesFile, JSON.stringify(Object.fromEntries(this.captures), null, 2));
        }
        return true;
    }

    /**
     * Reads a fingerprints file.
     *
     * @return its content, or {} if it does not exist
     * @throws Error if it is not valid JSON
     */
    static read(file: string): Record<string, Fingerprint> {
        if (!fs.existsSync(file)) return {};
        try {
            const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, Fingerprint>;
            return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, normalize(v)]));
        } catch (e) {
            throw new Error(`Cannot read the healing baseline ${file}: ${(e as Error).message}`);
        }
    }

    /** Writes fingerprints sorted by key, two-space indented, so the file diffs cleanly in version control. */
    static write(file: string, fingerprints: Record<string, Fingerprint>): void {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const sorted = Object.fromEntries(
            Object.keys(fingerprints)
                .sort()
                .map((k) => [k, normalize(fingerprints[k])]),
        );
        fs.writeFileSync(file, `${JSON.stringify(sorted, null, 2)}\n`);
    }

    /**
     * Merges every worker's captures of a run into a baseline: the newest capture of each key wins.
     *
     * @param baseline    the baseline as it was before the run
     * @param capturesDir the folder of the workers' captures files
     */
    static mergeCaptures(baseline: Record<string, Fingerprint>, capturesDir: string): BaselineChanges {
        const newest = new Map<string, Capture>();
        if (fs.existsSync(capturesDir)) {
            for (const file of fs.readdirSync(capturesDir).filter((f) => f.endsWith('.json'))) {
                let captures: Record<string, Capture>;
                try {
                    captures = JSON.parse(fs.readFileSync(path.join(capturesDir, file), 'utf8'));
                } catch {
                    continue; // a worker killed while writing; its other captures are lost, the next run captures them again
                }
                for (const [key, capture] of Object.entries(captures)) {
                    const known = newest.get(key);
                    if (!known || known.at < capture.at) newest.set(key, capture);
                }
            }
        }
        const fingerprints = { ...baseline };
        const added: string[] = [];
        const updated: string[] = [];
        for (const [key, { fingerprint }] of newest) {
            if (sameFingerprint(fingerprint, fingerprints[key])) continue;
            (fingerprints[key] ? updated : added).push(key);
            fingerprints[key] = normalize(fingerprint);
        }
        return { added: added.sort(), updated: updated.sort(), fingerprints };
    }
}
