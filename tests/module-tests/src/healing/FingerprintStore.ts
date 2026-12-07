import * as fs from 'fs';
import * as path from 'path';
import { env } from '../config/env';
import { Fingerprint, normalize, sameFingerprint } from './Fingerprint';

/** A fingerprint captured in this run; the newest wins on merge. */
export interface Capture {
    fingerprint: Fingerprint;
    at: string;
    /** The page it was captured on. */
    url: string;
}

/** What a merge changed in the baseline. */
export interface BaselineChanges {
    added: string[];
    updated: string[];
    /** All fingerprints after the merge. */
    fingerprints: Record<string, Fingerprint>;
}

/**
 * The fingerprint baseline (healing/fingerprints.<TEST_ENV>.json). Each worker reads it once and writes its captures to its own
 * file; HealingReporter merges them after the run. Heals never change it.
 */
export class FingerprintStore {
    private static instance?: FingerprintStore;

    private readonly captures = new Map<string, Capture>();

    /**
     * @param fingerprints - the baseline, by key
     * @param capturesFile - this worker's captures file; none in memory
     */
    constructor(
        private readonly fingerprints: Map<string, Fingerprint>,
        private readonly capturesFile?: string,
    ) {}

    /** This worker's store, read on first use. */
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

    /** A store that writes nothing, for tests. */
    static inMemory(fingerprints: Record<string, Fingerprint> = {}): FingerprintStore {
        return new FingerprintStore(new Map(Object.entries(fingerprints)));
    }

    /**
     * @param key - the element key
     * @returns its fingerprint, if it ever worked
     */
    get(key: string): Fingerprint | undefined {
        return this.fingerprints.get(key);
    }

    /** All keys, sorted. */
    keys(): string[] {
        return [...this.fingerprints.keys()].sort();
    }

    /**
     * Records a working element's fingerprint; writes the captures file only if it changed.
     *
     * @returns whether it changed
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
     * Reads a fingerprints file; {} if missing.
     *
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

    /** Writes fingerprints sorted by key, so the file diffs cleanly. */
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
     * Merges the workers' captures into a baseline; the newest capture wins.
     *
     * @param baseline - the baseline before the run
     * @param capturesDir - the workers' captures folder
     */
    static mergeCaptures(baseline: Record<string, Fingerprint>, capturesDir: string): BaselineChanges {
        const newest = new Map<string, Capture>();
        if (fs.existsSync(capturesDir)) {
            for (const file of fs.readdirSync(capturesDir).filter((f) => f.endsWith('.json'))) {
                let captures: Record<string, Capture>;
                try {
                    captures = JSON.parse(fs.readFileSync(path.join(capturesDir, file), 'utf8'));
                } catch {
                    continue; // a worker died while writing; the next run captures again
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
