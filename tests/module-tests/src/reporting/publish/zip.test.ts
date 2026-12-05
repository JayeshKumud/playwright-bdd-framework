import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { expect, test } from '@playwright/test';
import { zipFolder } from './zip';

/** The files of a zip, read back from its central directory: name → content. */
function unzip(file: string): Record<string, string> {
    const zip = fs.readFileSync(file);
    const end = zip.length - 22;
    expect(zip.readUInt32LE(end), 'end of central directory').toBe(0x06054b50);
    const files: Record<string, string> = {};
    let at = zip.readUInt32LE(end + 16);
    for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
        const nameLength = zip.readUInt16LE(at + 28);
        const name = zip.subarray(at + 46, at + 46 + nameLength).toString('utf8');
        const local = zip.readUInt32LE(at + 42);
        const data = local + 30 + zip.readUInt16LE(local + 26);
        const content = zlib.inflateRawSync(zip.subarray(data, data + zip.readUInt32LE(at + 20)));
        expect(zlib.crc32(content), `CRC of ${name}`).toBe(zip.readUInt32LE(at + 16));
        files[name] = content.toString('utf8');
        at += 46 + nameLength;
    }
    return files;
}

test('zipFolder zips every file of a folder, sub-folders included', async ({}, testInfo) => {
    const dir = testInfo.outputPath('extent');
    fs.mkdirSync(path.join(dir, 'screenshots'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), '<html>'.repeat(1000));
    fs.writeFileSync(path.join(dir, 'screenshots', 'é.txt'), 'shot');

    const zip = zipFolder(dir, testInfo.outputPath('report.zip'));

    expect(unzip(zip)).toEqual({ 'index.html': '<html>'.repeat(1000), 'screenshots/é.txt': 'shot' });
    expect(fs.statSync(zip).size).toBeLessThan(6000);
});
