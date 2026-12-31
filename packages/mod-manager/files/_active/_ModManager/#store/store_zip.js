/**
 * @fileoverview Zero-dependency PKZIP 2.0 archive builder and safe extractor on Node zlib.
 * Supports UTF-8 filenames, 0-byte entries, Store (0) and Deflate (8) compression,
 * CRC-32 verification, and strict zip-slip path containment.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;
const FLAG_UTF8 = 0x0800;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;

const INCOMPRESSIBLE_EXTS = new Set(['.zip', '.gz', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.yak', '.7z']);

/** Lazily initialized IEEE 802.3 CRC-32 lookup table for Node versions lacking zlib.crc32. */
const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i += 1) {
        let c = i;
        for (let k = 0; k < 8; k += 1) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        table[i] = c >>> 0;
    }
    return table;
})();

/** Computes unsigned 32-bit CRC-32 of a Buffer. */
function crc32(buf) {
    if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
        crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
}

/** Validates that a ZIP entry name is strictly relative and cannot escape targetDir. */
function assertSafeZipEntry(entryName) {
    if (typeof entryName !== 'string' || !entryName.trim()) {
        throw new Error('ZIP entry has an empty name');
    }
    const normalized = entryName.replace(/\\/g, '/');
    if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized) || normalized.includes('\0')) {
        throw new Error(`Unsafe absolute ZIP entry rejected: ${entryName}`);
    }
    const parts = normalized.split('/').filter((p) => p.length > 0);
    if (parts.some((p) => p === '..' || p === '.')) {
        throw new Error(`Zip-slip path traversal rejected: ${entryName}`);
    }
    return normalized;
}

/** Chooses Store vs Deflate for an entry based on size and extension. */
function encodeEntryData(entryName, rawBuf) {
    const ext = path.extname(entryName).toLowerCase();
    if (rawBuf.length < 64 || INCOMPRESSIBLE_EXTS.has(ext)) {
        return { method: METHOD_STORE, payload: rawBuf };
    }
    const deflated = zlib.deflateRawSync(rawBuf, { level: 6 });
    if (deflated.length >= rawBuf.length) {
        return { method: METHOD_STORE, payload: rawBuf };
    }
    return { method: METHOD_DEFLATE, payload: deflated };
}

/** Builds a Local File Header buffer for a single ZIP entry. */
function buildLocalHeader(nameBuf, meta) {
    const buf = Buffer.alloc(30 + nameBuf.length);
    buf.writeUInt32LE(SIG_LOCAL, 0);
    buf.writeUInt16LE(20, 4);
    buf.writeUInt16LE(FLAG_UTF8, 6);
    buf.writeUInt16LE(meta.method, 8);
    buf.writeUInt16LE(0, 10);
    buf.writeUInt16LE(0, 12);
    buf.writeUInt32LE(meta.crc, 14);
    buf.writeUInt32LE(meta.compSize, 18);
    buf.writeUInt32LE(meta.rawSize, 22);
    buf.writeUInt16LE(nameBuf.length, 26);
    buf.writeUInt16LE(0, 28);
    nameBuf.copy(buf, 30);
    return buf;
}

/** Builds a Central Directory Header buffer for a single ZIP entry. */
function buildCentralHeader(nameBuf, meta) {
    const buf = Buffer.alloc(46 + nameBuf.length);
    buf.writeUInt32LE(SIG_CENTRAL, 0);
    buf.writeUInt16LE(20, 4);
    buf.writeUInt16LE(20, 6);
    buf.writeUInt16LE(FLAG_UTF8, 8);
    buf.writeUInt16LE(meta.method, 10);
    buf.writeUInt16LE(0, 12);
    buf.writeUInt16LE(0, 14);
    buf.writeUInt32LE(meta.crc, 16);
    buf.writeUInt32LE(meta.compSize, 20);
    buf.writeUInt32LE(meta.rawSize, 24);
    buf.writeUInt16LE(nameBuf.length, 28);
    buf.writeUInt16LE(0, 30);
    buf.writeUInt16LE(0, 32);
    buf.writeUInt16LE(0, 34);
    buf.writeUInt16LE(0, 36);
    buf.writeUInt32LE(0, 38);
    buf.writeUInt32LE(meta.offset, 42);
    nameBuf.copy(buf, 46);
    return buf;
}

/** Builds the End of Central Directory record. */
function buildEocd(entryCount, cdSize, cdOffset) {
    const buf = Buffer.alloc(22);
    buf.writeUInt32LE(SIG_EOCD, 0);
    buf.writeUInt16LE(0, 4);
    buf.writeUInt16LE(0, 6);
    buf.writeUInt16LE(entryCount, 8);
    buf.writeUInt16LE(entryCount, 10);
    buf.writeUInt32LE(cdSize, 12);
    buf.writeUInt32LE(cdOffset, 16);
    buf.writeUInt16LE(0, 20);
    return buf;
}

/**
 * Creates a ZIP Buffer from `{ name, data }` entries.
 * Deterministic headers (zeroed timestamps) ensure identical inputs yield identical SHA-256 digests.
 */
function createZipBuffer(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
        const safeName = assertSafeZipEntry(entry.name);
        const nameBuf = Buffer.from(safeName, 'utf-8');
        const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
        const { method, payload } = encodeEntryData(safeName, rawBuf);
        const meta = {
            method,
            crc: crc32(rawBuf),
            compSize: payload.length,
            rawSize: rawBuf.length,
            offset,
        };
        const localHdr = buildLocalHeader(nameBuf, meta);
        localParts.push(localHdr, payload);
        centralParts.push(buildCentralHeader(nameBuf, meta));
        offset += localHdr.length + payload.length;
    }

    const cdBuf = Buffer.concat(centralParts);
    const eocdBuf = buildEocd(entries.length, cdBuf.length, offset);
    return Buffer.concat([...localParts, cdBuf, eocdBuf]);
}

/** Locates the End of Central Directory signature scanning backwards from the end of buf. */
function findEocdOffset(buf) {
    const minOffset = Math.max(0, buf.length - 65557);
    for (let i = buf.length - 22; i >= minOffset; i -= 1) {
        if (buf.readUInt32LE(i) === SIG_EOCD) return i;
    }
    throw new Error('Invalid ZIP archive: EOCD signature not found');
}

const MAX_ZIP_ENTRIES = 5000;
const MAX_ENTRY_BYTES = 128 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED = 512 * 1024 * 1024;

/** Decompresses and validates CRC-32 + uncompressed size of a single ZIP entry with zip-bomb caps. */
function extractEntryBuffer(buf, entry) {
    if (entry.localOffset < 0 || entry.localOffset + 30 > buf.length) {
        throw new Error(`Corrupt ZIP local header bounds for ${entry.name}`);
    }
    if (buf.readUInt32LE(entry.localOffset) !== SIG_LOCAL) {
        throw new Error(`Corrupt ZIP local header for ${entry.name}`);
    }
    if (entry.rawSize > MAX_ENTRY_BYTES) {
        throw new Error(`ZIP entry exceeds max size limit (${MAX_ENTRY_BYTES} bytes): ${entry.name}`);
    }
    const nameLen = buf.readUInt16LE(entry.localOffset + 26);
    const extraLen = buf.readUInt16LE(entry.localOffset + 28);
    const dataStart = entry.localOffset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + entry.compSize;
    if (dataStart < 0 || dataEnd > buf.length || dataEnd < dataStart) {
        throw new Error(`Truncated ZIP entry: ${entry.name}`);
    }

    const compressed = buf.subarray(dataStart, dataEnd);
    let raw;
    if (entry.method === METHOD_STORE) {
        raw = Buffer.from(compressed);
    } else if (entry.method === METHOD_DEFLATE) {
        raw = zlib.inflateRawSync(compressed, { maxOutputLength: Math.max(1, entry.rawSize) });
    } else {
        throw new Error(`Unsupported ZIP compression method ${entry.method} for ${entry.name}`);
    }

    if (raw.length !== entry.rawSize) {
        throw new Error(`ZIP size mismatch for ${entry.name}: expected ${entry.rawSize}, got ${raw.length}`);
    }
    if (crc32(raw) !== entry.crc) {
        throw new Error(`ZIP CRC-32 mismatch for ${entry.name}`);
    }
    return raw;
}

/** Parses Central Directory entries from a ZIP Buffer without touching disk. */
function readZipEntries(buf) {
    const eocdOff = findEocdOffset(buf);
    const totalEntries = buf.readUInt16LE(eocdOff + 10);
    if (totalEntries > MAX_ZIP_ENTRIES) {
        throw new Error(`ZIP archive exceeds max entry limit (${MAX_ZIP_ENTRIES})`);
    }
    const cdSize = buf.readUInt32LE(eocdOff + 12);
    const cdOffset = buf.readUInt32LE(eocdOff + 16);
    if (cdOffset + cdSize > buf.length) throw new Error('Corrupt ZIP Central Directory bounds');

    const entries = [];
    let cursor = cdOffset;
    for (let i = 0; i < totalEntries; i += 1) {
        if (cursor + 46 > buf.length) throw new Error('Truncated ZIP Central Directory entry');
        if (buf.readUInt32LE(cursor) !== SIG_CENTRAL) throw new Error('Corrupt ZIP Central Directory entry');
        const method = buf.readUInt16LE(cursor + 10);
        const crc = buf.readUInt32LE(cursor + 16);
        const compSize = buf.readUInt32LE(cursor + 20);
        const rawSize = buf.readUInt32LE(cursor + 24);
        const nameLen = buf.readUInt16LE(cursor + 28);
        const extraLen = buf.readUInt16LE(cursor + 30);
        const commentLen = buf.readUInt16LE(cursor + 32);
        const localOffset = buf.readUInt32LE(cursor + 42);
        const nextCursor = cursor + 46 + nameLen + extraLen + commentLen;
        if (nextCursor > buf.length) throw new Error('Truncated ZIP Central Directory metadata');
        const rawName = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf-8');
        cursor = nextCursor;
        if (rawName.endsWith('/')) continue;
        entries.push({ name: assertSafeZipEntry(rawName), method, crc, compSize, rawSize, localOffset });
    }
    return entries;
}

/**
 * Safely extracts files from a ZIP Buffer into `targetDir` with zip-bomb and selective-entry guards.
 * Returns a Map<entryName, extractedAbsPath>.
 */
function extractZipToDir(zipBuf, targetDir, { allowedEntries = null } = {}) {
    const resolvedRoot = path.resolve(targetDir);
    fs.mkdirSync(resolvedRoot, { recursive: true });
    const entries = readZipEntries(zipBuf);
    const extracted = new Map();
    let totalExtracted = 0;

    for (const entry of entries) {
        if (allowedEntries && !allowedEntries.has(entry.name)) continue;
        totalExtracted += entry.rawSize;
        if (totalExtracted > MAX_TOTAL_UNCOMPRESSED) {
            throw new Error(`ZIP archive exceeds max uncompressed size limit (${MAX_TOTAL_UNCOMPRESSED} bytes)`);
        }
        const destAbs = path.resolve(resolvedRoot, ...entry.name.split('/'));
        const rel = path.relative(resolvedRoot, destAbs);
        if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
            throw new Error(`Zip-slip target escape rejected: ${entry.name}`);
        }
        const data = extractEntryBuffer(zipBuf, entry);
        fs.mkdirSync(path.dirname(destAbs), { recursive: true });
        fs.writeFileSync(destAbs, data);
        extracted.set(entry.name, destAbs);
    }
    return extracted;
}

module.exports = {
    crc32,
    assertSafeZipEntry,
    createZipBuffer,
    readZipEntries,
    extractZipToDir,
};
