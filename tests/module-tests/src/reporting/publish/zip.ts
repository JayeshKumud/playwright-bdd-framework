import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import { filesIn } from './run';

/**
 * Zips a folder with Node's own zlib: no package to install (installs come from JFrog only). Writes the standard ZIP
 * format (deflated entries, UTF-8 names) that Windows, macOS, `unzip` and Artifactory's archive browsing open.
 */

/** "Version needed to extract": 2.0, deflate. */
const VERSION = 20;
/** General purpose flag bit 11: the names are UTF-8. */
const UTF8 = 0x0800;
/** Compression method 8: deflate. */
const DEFLATE = 8;

/** One file in the zip, with what the central directory repeats about it. */
type Entry = {
    name: Buffer;
    crc: number;
    size: number;
    compressed: number;
    offset: number;
    time: number;
    date: number;
};

/**
 * Zips every file of a folder and its sub-folders.
 *
 * @param dir - the folder to zip; its files are at the root of the zip (index.html, screenshots/a.jpeg)
 * @param zipFile - the zip to write; replaced if it exists
 * @returns `zipFile`
 *
 * @example
 * zipFolder('reports/extent', 'reports/extent-report-kt-1-1234.zip');
 */
export function zipFolder(dir: string, zipFile: string): string {
    const parts: Buffer[] = [];
    const entries: Entry[] = [];
    let offset = 0;
    for (const file of filesIn(dir)) {
        const { header, data, entry } = fileEntry(file, fs.readFileSync(path.join(dir, file)), offset);
        parts.push(header, data);
        entries.push(entry);
        offset += header.length + data.length;
    }
    const directory = Buffer.concat(entries.map(centralHeader));
    parts.push(directory, endOfDirectory(entries.length, directory.length, offset));
    fs.writeFileSync(zipFile, Buffer.concat(parts));
    return zipFile;
}

/** A file's local header and its deflated content. */
function fileEntry(name: string, content: Buffer, offset: number): { header: Buffer; data: Buffer; entry: Entry } {
    const data = zlib.deflateRawSync(content);
    const { time, date } = dosDateTime(new Date());
    const entry = {
        name: Buffer.from(name, 'utf8'),
        crc: zlib.crc32(content),
        size: content.length,
        compressed: data.length,
        offset,
        time,
        date,
    };
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); // local file header signature
    header.writeUInt16LE(VERSION, 4);
    header.writeUInt16LE(UTF8, 6);
    header.writeUInt16LE(DEFLATE, 8);
    writeFileFields(header, 10, entry);
    header.writeUInt16LE(entry.name.length, 26);
    header.writeUInt16LE(0, 28); // no extra field
    return { header: Buffer.concat([header, entry.name]), data, entry };
}

/** A file's entry in the central directory, at the end of the zip. */
function centralHeader(entry: Entry): Buffer {
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50, 0); // central directory header signature
    header.writeUInt16LE(VERSION, 4); // made by
    header.writeUInt16LE(VERSION, 6); // needed to extract
    header.writeUInt16LE(UTF8, 8);
    header.writeUInt16LE(DEFLATE, 10);
    writeFileFields(header, 12, entry);
    header.writeUInt16LE(entry.name.length, 28);
    // extra field, comment, disk number, internal and external attributes: 0 (bytes 30-41 stay zero)
    header.writeUInt32LE(entry.offset, 42);
    return Buffer.concat([header, entry.name]);
}

/** The fields the local and the central header share: time, date, CRC-32, compressed and full size. */
function writeFileFields(header: Buffer, at: number, entry: Entry): void {
    header.writeUInt16LE(entry.time, at);
    header.writeUInt16LE(entry.date, at + 2);
    header.writeUInt32LE(entry.crc >>> 0, at + 4);
    header.writeUInt32LE(entry.compressed, at + 8);
    header.writeUInt32LE(entry.size, at + 12);
}

/** The end of the central directory: how many entries, and where the directory is. */
function endOfDirectory(count: number, size: number, offset: number): Buffer {
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); // end of central directory signature
    end.writeUInt16LE(count, 8); // entries on this disk
    end.writeUInt16LE(count, 10); // entries in all
    end.writeUInt32LE(size, 12);
    end.writeUInt32LE(offset, 16);
    return end;
}

/** A time in the zip's (MS-DOS) format: seconds in 2s steps, years from 1980. */
function dosDateTime(at: Date): { time: number; date: number } {
    const time = (at.getHours() << 11) | (at.getMinutes() << 5) | Math.floor(at.getSeconds() / 2);
    const date = ((at.getFullYear() - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();
    return { time, date };
}
