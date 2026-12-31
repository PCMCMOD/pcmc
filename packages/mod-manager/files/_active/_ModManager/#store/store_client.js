/**
 * @fileoverview PCMC Store Client Engine v2.0 (CommonJS).
 * Supports logical path tokens (@active/@user/@localization), OS-filtered files,
 * hybrid ZIP-bundle + delta-file transfers with bounded concurrency, live progress,
 * cancellation, SHA-256 verification, pcmc-mod.json disk manifests, multi-repo
 * federation, version pinning, and reversible ModOps backups.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const storeZip = require('./store_zip.js');

const DEFAULT_REPO_URL = 'https://pcmcmod.github.io/pcmc';
const MAX_REDIRECTS = 5;
const DEFAULT_TIMEOUT_MS = 30000;
const DOWNLOAD_CONCURRENCY = 6;
const DELTA_FILE_LIMIT = 8;
const DISK_MANIFEST_NAME = 'pcmc-mod.json';

/** Computes lowercase hex SHA-256 digest of a Buffer. */
function sha256Buffer(buf) {
    return crypto.createHash('sha256').update(buf).digest('hex');
}

/** Computes SHA-256 of a file on disk, or null if missing/unreadable. */
function sha256File(filePath) {
    if (!fs.existsSync(filePath)) return null;
    try {
        return sha256Buffer(fs.readFileSync(filePath));
    } catch (e) {
        return null;
    }
}

/** Creates a lightweight cancellation token for aborting in-flight HTTP requests. */
function createCancelToken() {
    const listeners = [];
    const token = {
        cancelled: false,
        cancel() {
            if (token.cancelled) return;
            token.cancelled = true;
            listeners.splice(0).forEach((fn) => { try { fn(); } catch (e) {} });
        },
        onCancel(fn) {
            if (token.cancelled) { try { fn(); } catch (e) {} return; }
            listeners.push(fn);
        },
        throwIfCancelled() {
            if (token.cancelled) throw new Error('Operation cancelled by user');
        },
    };
    return token;
}

/** Detects the highest-numbered Mods_X_Y_Z folder inside modsDir (matches injector.js). */
function detectActiveVersionDir(modsDir) {
    try {
        if (!fs.existsSync(modsDir)) return 'Mods_2_2_3';
        const dirs = fs.readdirSync(modsDir, { withFileTypes: true })
            .filter((d) => d.isDirectory() && /^Mods_\d+/.test(d.name))
            .map((d) => d.name)
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        return dirs.length ? dirs[dirs.length - 1] : 'Mods_2_2_3';
    } catch (e) {
        return 'Mods_2_2_3';
    }
}

/** Validates that a relative path cannot escape its root or exploit Windows path normalization. */
function assertSafeRelPath(relPath) {
    if (typeof relPath !== 'string' || !relPath.trim()) {
        throw new Error('Invalid empty file path in package manifest');
    }
    const normalized = relPath.replace(/\\/g, '/');
    if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized) || /[\u0000-\u001f]/.test(normalized)) {
        throw new Error(`Unsafe absolute or control path in manifest: ${relPath}`);
    }
    const parts = normalized.split('/');
    if (parts.some((p) => p === '..' || p === '.' || p === '' || /[:~]/.test(p) || /[. ]$/.test(p))) {
        throw new Error(`Unsafe path segment rejected in manifest: ${relPath}`);
    }
    return normalized;
}

/** Resolves logical tokens (@active, @user, @localization) into concrete paths relative to Mods/. */
function resolveLogicalPath(logicalPath, activeVersionDir) {
    const clean = assertSafeRelPath(logicalPath);
    if (clean.startsWith('@active/')) return assertSafeRelPath(`${activeVersionDir}/${clean.slice(8)}`);
    if (clean === '@active') return assertSafeRelPath(activeVersionDir);
    if (clean.startsWith('@user/')) return assertSafeRelPath(`User_mods/${clean.slice(6)}`);
    if (clean === '@user') return 'User_mods';
    if (clean.startsWith('@localization/')) return assertSafeRelPath(`${activeVersionDir}/localization/${clean.slice(14)}`);
    return clean;
}

/** Encodes each path segment so '#', '+', and spaces work reliably over HTTP/GitHub Raw. */
function joinRepoUrl(baseUrl, relPath) {
    const cleanBase = String(baseUrl || '').trim().replace(/\/+$/, '');
    const encoded = assertSafeRelPath(relPath).split('/').map(encodeURIComponent).join('/');
    return `${cleanBase}/${encoded}`;
}

/** Compares dot-separated numeric versions (returns 1 if a > b, -1 if a < b, 0 if equal). */
function compareVersions(a, b) {
    const parse = (v) => String(v || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const pa = parse(a);
    const pb = parse(b);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i += 1) {
        const diff = (pa[i] || 0) - (pb[i] || 0);
        if (diff !== 0) return diff > 0 ? 1 : -1;
    }
    return 0;
}

/** Checks whether a file entry applies to the target OS platform. */
function matchesPlatform(fileSpec, platform = process.platform) {
    if (!fileSpec || !fileSpec.os) return true;
    if (Array.isArray(fileSpec.os)) return fileSpec.os.includes(platform);
    return fileSpec.os === platform;
}

/** Returns only package files applicable to the given OS platform. */
function filterFilesForPlatform(pkg, platform = process.platform) {
    return (Array.isArray(pkg && pkg.files) ? pkg.files : []).filter((f) => matchesPlatform(f, platform));
}

const UNSAFE_URL_CHARS_RE = /[\u0000-\u001f\u007f\s"'<>`\\{}|^~[\]]|%(?:00|0a|0d|2e|2f|5c|3c|3e|22|27)/i;
const FORBIDDEN_RECORD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Copies only safe package IDs into a plain object (blocks __proto__/constructor injection). */
function sanitizePackageMap(rawMap) {
    const out = {};
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return out;
    Object.keys(rawMap).forEach((k) => {
        if (!FORBIDDEN_RECORD_KEYS.has(k) && SAFE_PKG_ID_RE.test(k)) {
            out[k] = rawMap[k];
        }
    });
    return out;
}

/** Downloads a URL as a Buffer with redirect safety, size cap, byte progress, and cancellation. */
function fetchBuffer(rawUrl, {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    redirectsLeft = MAX_REDIRECTS,
    maxBytes = 0,
    sameOriginOnly = false,
    onProgress,
    cancelToken,
} = {}) {
    return new Promise((resolve, reject) => {
        if (cancelToken && cancelToken.cancelled) {
            reject(new Error('Operation cancelled by user'));
            return;
        }
        if (typeof rawUrl !== 'string' || !rawUrl.trim() || rawUrl.length > 2048 || UNSAFE_URL_CHARS_RE.test(rawUrl.trim())) {
            reject(new Error('Invalid URL characters rejected'));
            return;
        }
        let parsed;
        try {
            parsed = new URL(rawUrl);
        } catch (e) {
            reject(new Error(`Invalid URL: ${rawUrl}`));
            return;
        }
        const transport = parsed.protocol === 'https:' ? https : (parsed.protocol === 'http:' ? http : null);
        if (!transport) {
            reject(new Error(`Unsupported protocol: ${parsed.protocol}`));
            return;
        }

        const req = transport.get(parsed, { headers: { 'User-Agent': 'PCMC-Store/2.0' } }, (res) => {
            const code = res.statusCode || 0;
            if ([301, 302, 303, 307, 308].includes(code) && res.headers.location && redirectsLeft > 0) {
                res.resume();
                let nextParsed;
                try {
                    nextParsed = new URL(res.headers.location, parsed);
                } catch (e) {
                    reject(new Error(`Invalid redirect URL from ${rawUrl}`));
                    return;
                }
                if (parsed.protocol === 'https:' && nextParsed.protocol !== 'https:') {
                    reject(new Error('Blocked insecure HTTPS -> HTTP redirect'));
                    return;
                }
                if (sameOriginOnly && nextParsed.origin !== parsed.origin) {
                    reject(new Error('Blocked cross-origin redirect on trust-sensitive resource'));
                    return;
                }
                resolve(fetchBuffer(nextParsed.toString(), {
                    timeoutMs, redirectsLeft: redirectsLeft - 1, maxBytes, sameOriginOnly, onProgress, cancelToken,
                }));
                return;
            }
            if (code < 200 || code >= 300) {
                res.resume();
                reject(new Error(`HTTP ${code} for ${rawUrl}`));
                return;
            }
            const total = parseInt(res.headers['content-length'] || '0', 10) || 0;
            if (maxBytes > 0 && total > maxBytes) {
                res.destroy();
                reject(new Error(`Response exceeds size limit (${maxBytes} bytes)`));
                return;
            }
            let loaded = 0;
            const chunks = [];
            res.on('data', (chunk) => {
                loaded += chunk.length;
                if (maxBytes > 0 && loaded > maxBytes) {
                    res.destroy();
                    reject(new Error(`Response exceeds size limit (${maxBytes} bytes)`));
                    return;
                }
                chunks.push(chunk);
                if (onProgress) onProgress({ loaded, total });
            });
            res.on('end', () => resolve(Buffer.concat(chunks)));
            res.on('error', reject);
        });

        if (cancelToken) cancelToken.onCancel(() => req.destroy(new Error('Operation cancelled by user')));
        req.setTimeout(timeoutMs, () => req.destroy(new Error(`Request timed out: ${rawUrl}`)));
        req.on('error', reject);
    });
}

/** Downloads a URL with one automatic retry on transient failures (never retries on cancel/4xx/security blocks). */
async function fetchBufferWithRetry(url, opts = {}) {
    try {
        return await fetchBuffer(url, opts);
    } catch (err) {
        if (opts.cancelToken && opts.cancelToken.cancelled) throw err;
        if (/HTTP 4\d\d|Invalid URL|Unsupported protocol|Blocked |exceeds size limit/.test(err.message)) throw err;
        return fetchBuffer(url, opts);
    }
}

/** Fetches and parses a JSON document from a repository URL. */
async function fetchJson(url, opts) {
    const buf = await fetchBufferWithRetry(url, opts);
    try {
        return JSON.parse(buf.toString('utf-8'));
    } catch (e) {
        throw new Error(`Invalid JSON from ${url}: ${e.message}`);
    }
}

/** Fetches and validates a single repository's registry.json (returning parsed data + raw bytes for signature checks). */
async function fetchRegistry(repoUrl, opts) {
    const url = joinRepoUrl(repoUrl, 'registry.json');
    const rawBytes = await fetchBufferWithRetry(url, { ...(opts || {}), maxBytes: 16 * 1024 * 1024, sameOriginOnly: true });
    let data;
    try {
        data = JSON.parse(rawBytes.toString('utf-8'));
    } catch (e) {
        throw new Error(`Invalid JSON from ${url}: ${e.message}`);
    }
    if (!data || !Array.isArray(data.packages)) {
        throw new Error('Malformed registry.json: missing packages array');
    }
    if (opts && opts.withRawBytes) return { data, rawBytes };
    return data;
}

/** Normalizes persisted state, filtering unsafe repository URLs and blocking prototype pollution. */
function normalizeStoreState(raw) {
    const safeRaw = raw && typeof raw === 'object' ? raw : {};
    const legacyClean = typeof safeRaw.repoUrl === 'string' ? normalizeRepoUrl(safeRaw.repoUrl) : '';
    const fallbackUrl = legacyClean || DEFAULT_REPO_URL;

    const rawRepos = Array.isArray(safeRaw.repositories) ? safeRaw.repositories : [];
    const repos = [];
    const seenUrls = new Set();
    rawRepos.forEach((r, i) => {
        if (!r || typeof r.url !== 'string') return;
        const cleanUrl = normalizeRepoUrl(r.url);
        if (!cleanUrl || seenUrls.has(cleanUrl)) return;
        seenUrls.add(cleanUrl);
        const rawId = typeof r.id === 'string' && /^[a-z0-9_-]{1,48}$/i.test(r.id) ? r.id : `repo-${i + 1}`;
        const rawName = typeof r.name === 'string' && r.name.trim() && !UNSAFE_URL_CHARS_RE.test(r.name)
            ? r.name.trim().slice(0, 120)
            : cleanUrl;
        repos.push({
            id: rawId,
            name: rawName,
            url: cleanUrl,
            enabled: isOfficialRepoUrl(cleanUrl) ? true : r.enabled !== false,
        });
    });

    if (!repos.length) {
        repos.push({ id: 'primary', name: 'Primary Store', url: fallbackUrl, enabled: true });
    }

    const primaryUrl = (repos.find((r) => r.enabled) || repos[0]).url;
    const cachedRevokedRepos = Array.isArray(safeRaw.cachedRevokedRepos)
        ? [...new Set(safeRaw.cachedRevokedRepos.map(normalizeRepoUrl).filter(Boolean))]
        : [];
    const lastOfficialGeneratedAt = typeof safeRaw.lastOfficialGeneratedAt === 'string' && Number.isFinite(Date.parse(safeRaw.lastOfficialGeneratedAt))
        ? safeRaw.lastOfficialGeneratedAt
        : null;
    return {
        repoUrl: primaryUrl,
        repositories: repos,
        installed: sanitizePackageMap(safeRaw.installed),
        pinned: sanitizePackageMap(safeRaw.pinned),
        cachedRevokedRepos,
        lastOfficialGeneratedAt,
    };
}

/** Loads persisted store configuration, repositories, pinned flags, and installed tracking. */
function loadStoreState(stateFile) {
    if (!fs.existsSync(stateFile)) return normalizeStoreState({});
    try {
        return normalizeStoreState(JSON.parse(fs.readFileSync(stateFile, 'utf-8')));
    } catch (e) {
        return normalizeStoreState({});
    }
}

/** Persists store state cleanly to showcase.json. */
function saveStoreState(stateFile, state) {
    const normalized = normalizeStoreState(state);
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify(normalized, null, 2), 'utf-8');
    return normalized;
}

const TRUST_PUBLIC_KEY_PEM = [
    '-----BEGIN PUBLIC KEY-----',
    'MCowBQYDK2VwAyEA+NzeUJ8FEXQEAeHchiwhn/aDrWUbLHA8SqNh9ETgsDM=',
    '-----END PUBLIC KEY-----',
].join('\n');

const TRUST_ROTATION_PUBLIC_KEY_PEM = [
    '-----BEGIN PUBLIC KEY-----',
    'MCowBQYDK2VwAyEAWxwi/3Cvk3VQM2H5jxKmrKqXNyhrPn6KWizmMoU6tyI=',
    '-----END PUBLIC KEY-----',
].join('\n');

// Trusted Ed25519 root public keys (primary + standby rotation key for zero-downtime failover).
const TRUST_PUBLIC_KEYS_PEM = Object.freeze([
    TRUST_PUBLIC_KEY_PEM,
    TRUST_ROTATION_PUBLIC_KEY_PEM,
]);

const REGISTRY_DOMAIN_PREFIX = 'PCMC-REGISTRY-V1\n';
const CERT_DOMAIN_PREFIX = 'PCMC-REPO-CERT-V1\n';
const ALLOWED_THIRD_PARTY_KINDS = new Set(['mod', 'theme', 'asset', 'bridge']);

const PROTECTED_CORE_IDS = new Set([
    'pcmc-core',
    'pcmc-editor',
    'mod-manager',
    'boot-screen',
    'mod-panel',
    'mod-panel-hider',
]);

const PROTECTED_CORE_DIRS = new Set([
    '_pcmc_core',
    '_pcmc_editor',
    '_modmanager',
    '_bootscreen',
    'modpanel',
    'modpanel_hider',
]);

const OFFICIAL_REPO_URLS = new Set([
    DEFAULT_REPO_URL.replace(/\/+$/, '').toLowerCase(),
    'http://127.0.0.1:8787',
    'http://localhost:8787',
]);

const SAFE_PKG_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const SAFE_PKG_VERSION_RE = /^[a-z0-9._+-]{1,32}$/i;
const THIRD_PARTY_ROOT_RE = /^@(?:active|user)\/[^/\\:~]+$/i;

/** Strictly normalizes and validates a repository URL (HTTPS required except localhost/127.0.0.1). */
function normalizeRepoUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return '';
    const str = rawUrl.trim();
    if (!str || str.length > 512 || UNSAFE_URL_CHARS_RE.test(str)) return '';
    try {
        const parsed = new URL(str);
        if (parsed.username || parsed.password || parsed.search || parsed.hash) return '';
        const host = parsed.hostname.toLowerCase();
        if (!host) return '';
        const isLocal = host === '127.0.0.1' || host === 'localhost';
        if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && isLocal)) return '';
        if (parsed.pathname.includes('..') || /%(?:2e|2f|5c)/i.test(parsed.pathname)) return '';
        const cleanPath = parsed.pathname.replace(/\/registry\.json$/i, '').replace(/\/+$/, '');
        const defaultPort = (parsed.protocol === 'https:' && parsed.port === '443')
            || (parsed.protocol === 'http:' && parsed.port === '80');
        const portPart = parsed.port && !defaultPort ? `:${parsed.port}` : '';
        return `${parsed.protocol}//${host}${portPart}${cleanPath}`;
    } catch (e) {
        return '';
    }
}

/** Validates user-supplied repository URL input and returns { ok, url, reasonKey }. */
function validateRepoInputUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return { ok: false, reasonKey: 'store_err_bad_repo_url' };
    const str = rawUrl.trim();
    if (!str || str.length > 512 || UNSAFE_URL_CHARS_RE.test(str)) {
        return { ok: false, reasonKey: 'store_err_bad_repo_url' };
    }
    const norm = normalizeRepoUrl(str);
    if (!norm) return { ok: false, reasonKey: 'store_err_bad_repo_url' };
    return { ok: true, url: norm };
}

/** True only when a repository points to an official PCMC Store URL (never based on list position). */
function isOfficialRepoUrl(url) {
    const norm = normalizeRepoUrl(url);
    return Boolean(norm && OFFICIAL_REPO_URLS.has(norm));
}

/** True when a package is a protected system/core module that only the official repository may supply. */
function isProtectedCorePkg(pkg) {
    return Boolean(pkg && (pkg.core || pkg.kind === 'core' || PROTECTED_CORE_IDS.has(pkg.id)));
}

/** True when a logical target path attempts to touch protected core folders, injector.js, or Windows path tricks. */
function isProtectedTargetPath(logicalPath) {
    const clean = String(logicalPath || '').replace(/\\/g, '/').trim();
    if (!clean || clean.startsWith('/') || /[\u0000-\u001f]/.test(clean)) return true;
    const segments = clean.split('/').filter(Boolean);
    if (!segments.length) return true;
    return segments.some((rawSeg) => {
        if (/[:~]/.test(rawSeg) || /[. ]$/.test(rawSeg)) return true;
        const seg = rawSeg.replace(/[. ]+$/, '').toLowerCase();
        return !seg || seg === '..' || seg === '.' || seg === 'injector.js' || seg.startsWith('_pcmc_') || PROTECTED_CORE_DIRS.has(seg);
    });
}

/** Validates that a third-party package is strictly confined inside its own safe @active/<dir> or @user/<dir> installRoot. */
function validateThirdPartyContainment(pkg) {
    const root = typeof pkg.installRoot === 'string' ? pkg.installRoot.replace(/\\/g, '/').replace(/\/+$/, '') : '';
    if (!root || !THIRD_PARTY_ROOT_RE.test(root) || isProtectedTargetPath(root)) return false;
    const folderName = root.split('/')[1].toLowerCase();
    if (folderName === 'localization' || folderName === 'icons') return false;
    const files = Array.isArray(pkg.files) ? pkg.files : [];
    const prefix = `${root}/`.toLowerCase();
    return files.every((f) => {
        if (!f || typeof f.path !== 'string') return false;
        const norm = f.path.replace(/\\/g, '/');
        return !isProtectedTargetPath(norm) && norm.toLowerCase().startsWith(prefix);
    });
}

/** Builds deterministic canonical JSON for a repository trust certificate (excluding signature). */
function canonicalCertPayload(cert) {
    const kinds = [...new Set((cert.allowedKinds || []).map((k) => String(k).toLowerCase()))]
        .filter((k) => ALLOWED_THIRD_PARTY_KINDS.has(k))
        .sort();
    return JSON.stringify({
        version: 1,
        issuer: String(cert.issuer || 'PCMC'),
        url: normalizeRepoUrl(cert.url),
        author: String(cert.author || '').trim(),
        allowedKinds: kinds,
        issuedAt: String(cert.issuedAt || ''),
        expiresAt: String(cert.expiresAt || ''),
    });
}

/** Normalizes a single PEM string or array of PEM strings into a non-empty array of public keys. */
function normalizePublicKeyList(keyOrKeys) {
    const raw = Array.isArray(keyOrKeys) ? keyOrKeys : [keyOrKeys];
    const clean = raw.filter((k) => typeof k === 'string' && k.trim());
    return clean.length ? clean : [...TRUST_PUBLIC_KEYS_PEM];
}

/** Verifies an Ed25519 signature against any trusted public key in the list (supports zero-downtime key rotation). */
function verifyEd25519WithAnyKey(message, signatureBase64, keyOrKeys) {
    const sigBuf = Buffer.from(signatureBase64, 'base64');
    return normalizePublicKeyList(keyOrKeys).some((pubKey) => {
        try {
            return crypto.verify(null, message, pubKey, sigBuf);
        } catch (e) {
            return false;
        }
    });
}

/** Verifies official registry.json raw bytes against registry.sig using any trusted Ed25519 public key. */
function verifyRegistryBytes(rawBytes, sigDoc, publicKeys = TRUST_PUBLIC_KEYS_PEM) {
    if (!sigDoc || sigDoc.algorithm !== 'ed25519' || typeof sigDoc.signature !== 'string') {
        return { ok: false, reason: 'invalid_sig' };
    }
    const expectedHash = sha256Buffer(rawBytes);
    if (sigDoc.sha256 && sigDoc.sha256 !== expectedHash) {
        return { ok: false, reason: 'invalid_sig' };
    }
    try {
        const message = Buffer.concat([Buffer.from(REGISTRY_DOMAIN_PREFIX, 'utf-8'), rawBytes]);
        const valid = verifyEd25519WithAnyKey(message, sigDoc.signature, publicKeys);
        return valid ? { ok: true, issuer: 'PCMC' } : { ok: false, reason: 'invalid_sig' };
    } catch (e) {
        return { ok: false, reason: 'invalid_sig' };
    }
}

/** Verifies a third-party repo-cert.json against trusted public keys, exact repo URL, and expiration/not-before. */
function verifyRepoCert(cert, expectedUrl, publicKeys = TRUST_PUBLIC_KEYS_PEM, nowMs = Date.now()) {
    if (!cert || typeof cert !== 'object' || cert.algorithm !== 'ed25519' || typeof cert.signature !== 'string') {
        return { ok: false, reason: 'invalid_sig' };
    }
    const normalizedExpected = normalizeRepoUrl(expectedUrl);
    const normalizedCertUrl = normalizeRepoUrl(cert.url);
    if (!normalizedExpected || !normalizedCertUrl || normalizedCertUrl !== normalizedExpected) {
        return { ok: false, reason: 'url_mismatch' };
    }
    const expMs = Date.parse(cert.expiresAt);
    const issMs = Date.parse(cert.issuedAt);
    if (!Number.isFinite(expMs) || !Number.isFinite(issMs) || expMs <= nowMs || expMs <= issMs || issMs > nowMs + 300000) {
        return { ok: false, reason: 'expired' };
    }
    try {
        const canonical = canonicalCertPayload(cert);
        const message = Buffer.from(CERT_DOMAIN_PREFIX + canonical, 'utf-8');
        const valid = verifyEd25519WithAnyKey(message, cert.signature, publicKeys);
        if (!valid) return { ok: false, reason: 'invalid_sig' };
        const allowedKinds = [...new Set((cert.allowedKinds || []).map((k) => String(k).toLowerCase()))]
            .filter((k) => ALLOWED_THIRD_PARTY_KINDS.has(k));
        if (!allowedKinds.length) return { ok: false, reason: 'invalid_sig' };
        return { ok: true, author: String(cert.author || '').trim(), expiresAt: cert.expiresAt, allowedKinds };
    } catch (e) {
        return { ok: false, reason: 'invalid_sig' };
    }
}

/** Fetches and verifies an official repository (registry.json + registry.sig + mandatory generatedAt rollback check). */
async function fetchVerifiedOfficialRepo(repo, opts, publicKeys) {
    const fetchOpts = { ...(opts || {}), withRawBytes: true };
    const [{ data: reg, rawBytes }, sigDoc] = await Promise.all([
        fetchRegistry(repo.url, fetchOpts),
        fetchJson(joinRepoUrl(repo.url, 'registry.sig'), { ...(opts || {}), maxBytes: 64 * 1024, sameOriginOnly: true })
            .catch(() => null),
    ]);
    if (!sigDoc) {
        const err = new Error('Official repository signature (registry.sig) is missing');
        err.trustStatus = 'missing_sig';
        throw err;
    }
    const check = verifyRegistryBytes(rawBytes, sigDoc, publicKeys);
    if (!check.ok) {
        const err = new Error('Official repository signature verification failed');
        err.trustStatus = check.reason;
        throw err;
    }
    // Reject official registries without a valid timestamp so rollback protection can never be bypassed.
    const curMs = typeof reg.generatedAt === 'string' && reg.generatedAt.trim() ? Date.parse(reg.generatedAt) : NaN;
    if (!Number.isFinite(curMs)) {
        const err = new Error('Official repository is missing a valid generatedAt timestamp');
        err.trustStatus = 'invalid_sig';
        throw err;
    }
    const lastMs = opts && opts.lastOfficialGeneratedAt ? Date.parse(opts.lastOfficialGeneratedAt) : NaN;
    if (Number.isFinite(lastMs) && curMs < lastMs) {
        const err = new Error('Official repository rollback detected (older generatedAt timestamp)');
        err.trustStatus = 'invalid_sig';
        throw err;
    }
    return { repo, reg, trust: { verified: true, level: 'official', issuer: 'PCMC' } };
}

/** Fetches and verifies an approved third-party repository via repo-cert.json before loading registry.json. */
async function fetchVerifiedThirdPartyRepo(repo, opts, publicKeys, revokedSet) {
    const normUrl = normalizeRepoUrl(repo.url);
    if (!normUrl) {
        const err = new Error('Invalid or insecure repository URL (HTTPS required)');
        err.trustStatus = 'invalid_url';
        throw err;
    }
    if (revokedSet.has(normUrl)) {
        const err = new Error('Repository has been revoked by PCMC');
        err.trustStatus = 'revoked';
        throw err;
    }
    const certUrl = joinRepoUrl(normUrl, 'repo-cert.json');
    let cert;
    try {
        cert = await fetchJson(certUrl, { ...(opts || {}), maxBytes: 64 * 1024, sameOriginOnly: true });
    } catch (e) {
        const err = new Error('Repository approval certificate (repo-cert.json) is missing or unreachable');
        err.trustStatus = 'missing_cert';
        throw err;
    }
    const check = verifyRepoCert(cert, normUrl, publicKeys, (opts && opts.nowMs) || Date.now());
    if (!check.ok) {
        const err = new Error(`Repository certificate rejected (${check.reason})`);
        err.trustStatus = check.reason;
        throw err;
    }
    const reg = await fetchRegistry(normUrl, opts);
    return {
        repo,
        reg,
        trust: {
            verified: true,
            level: 'approved',
            author: check.author,
            expiresAt: check.expiresAt,
            allowedKinds: check.allowedKinds,
        },
    };
}

/**
 * Fetches all enabled repositories in two trust phases:
 * 1) Official repos are fetched and Ed25519-verified first to obtain the latest `revokedRepos` list.
 * 2) Third-party repos require a valid Ed25519 `repo-cert.json` bound to their exact URL,
 *    must not be revoked, cannot supply core packages or touch core/other-mod directories, and cannot
 *    silently shadow package IDs from earlier repositories.
 */
async function fetchAllRegistries(repositories, opts = {}) {
    const publicKeyPem = normalizePublicKeyList(opts.publicKeysPem || opts.publicKeyPem || TRUST_PUBLIC_KEYS_PEM);
    const extraOfficial = new Set((opts.officialUrls || []).map(normalizeRepoUrl).filter(Boolean));
    const isOfficial = (url) => isOfficialRepoUrl(url) || extraOfficial.has(normalizeRepoUrl(url));
    const active = (repositories || []).filter((r) => r && r.enabled !== false && r.url);
    const officialRepos = active.filter((r) => isOfficial(r.url));
    const thirdPartyRepos = active.filter((r) => !isOfficial(r.url));

    const pkgMap = new Map();
    const claimedRoots = new Set();
    const claimedPaths = new Set();
    const loadedRepos = [];
    const errors = [];
    const repoConflicts = [];
    const revokedSet = new Set((opts.cachedRevokedRepos || []).map(normalizeRepoUrl).filter(Boolean));
    let latestOfficialGeneratedAt = opts.lastOfficialGeneratedAt || null;
    let officialDefaults = null;

    const recordClaimed = (pkg) => {
        if (pkg.installRoot) claimedRoots.add(String(pkg.installRoot).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase());
        (Array.isArray(pkg.files) ? pkg.files : []).forEach((f) => {
            if (f && typeof f.path === 'string') claimedPaths.add(f.path.replace(/\\/g, '/').toLowerCase());
        });
    };

    const officialSettled = await Promise.allSettled(
        officialRepos.map((repo) => fetchVerifiedOfficialRepo(repo, opts, publicKeyPem))
    );
    officialSettled.forEach((item, idx) => {
        const repo = officialRepos[idx];
        if (item.status === 'rejected') {
            errors.push({
                repo,
                error: item.reason ? item.reason.message : 'Unknown error',
                trustStatus: (item.reason && item.reason.trustStatus) || 'network_error',
            });
            return;
        }
        const { reg, trust } = item.value;
        if (reg.generatedAt && Number.isFinite(Date.parse(reg.generatedAt))) {
            if (!latestOfficialGeneratedAt || Date.parse(reg.generatedAt) > Date.parse(latestOfficialGeneratedAt)) {
                latestOfficialGeneratedAt = reg.generatedAt;
            }
        }
        if (!officialDefaults && reg.defaults && reg.defaults.repoPath && Array.isArray(reg.defaults.files)) {
            officialDefaults = { repoUrl: repo.url, defaults: reg.defaults };
        }
        (Array.isArray(reg.revokedRepos) ? reg.revokedRepos : []).forEach((u) => {
            const norm = normalizeRepoUrl(u);
            if (norm) revokedSet.add(norm);
        });
        const repoName = reg.repositoryName || repo.name;
        loadedRepos.push({ ...repo, repositoryName: repoName, count: reg.packages.length, isPrimary: true, trust });
        reg.packages.forEach((pkg) => {
            if (!pkg || !SAFE_PKG_ID_RE.test(String(pkg.id || '')) || !SAFE_PKG_VERSION_RE.test(String(pkg.version || ''))) return;
            if (!pkgMap.has(pkg.id)) {
                pkgMap.set(pkg.id, { ...pkg, _repoId: repo.id, _repoUrl: repo.url, _repoName: repoName, _isPrimaryRepo: true, _trust: trust });
                recordClaimed(pkg);
            }
        });
    });

    const thirdPartySettled = await Promise.allSettled(
        thirdPartyRepos.map((repo) => fetchVerifiedThirdPartyRepo(repo, opts, publicKeyPem, revokedSet))
    );
    thirdPartySettled.forEach((item, idx) => {
        const repo = thirdPartyRepos[idx];
        if (item.status === 'rejected') {
            errors.push({
                repo,
                error: item.reason ? item.reason.message : 'Unknown error',
                trustStatus: (item.reason && item.reason.trustStatus) || 'network_error',
            });
            return;
        }
        const { reg, trust } = item.value;
        const repoName = reg.repositoryName || repo.name;
        const allowedKinds = new Set(trust.allowedKinds || []);
        let acceptedCount = 0;
        reg.packages.forEach((pkg) => {
            if (!pkg || !pkg.id) return;
            if (!SAFE_PKG_ID_RE.test(String(pkg.id)) || !SAFE_PKG_VERSION_RE.test(String(pkg.version || ''))) {
                repoConflicts.push({ id: String(pkg.id), reason: 'invalid_metadata', shadowedRepo: repoName, shadowedUrl: repo.url, shadowedVersion: pkg.version });
                return;
            }
            if (isProtectedCorePkg(pkg)) {
                repoConflicts.push({ id: pkg.id, reason: 'core_blocked', shadowedRepo: repoName, shadowedUrl: repo.url, shadowedVersion: pkg.version });
                return;
            }
            const pkgKind = String(pkg.kind || 'mod').toLowerCase();
            if (!allowedKinds.has(pkgKind)) {
                repoConflicts.push({ id: pkg.id, reason: 'kind_not_allowed', shadowedRepo: repoName, shadowedUrl: repo.url, shadowedVersion: pkg.version });
                return;
            }
            if (!validateThirdPartyContainment(pkg)) {
                repoConflicts.push({ id: pkg.id, reason: 'protected_path_blocked', shadowedRepo: repoName, shadowedUrl: repo.url, shadowedVersion: pkg.version });
                return;
            }
            const normRoot = String(pkg.installRoot).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
            const files = Array.isArray(pkg.files) ? pkg.files : [];
            const collidesPath = claimedRoots.has(normRoot)
                || files.some((f) => claimedPaths.has(String(f.path).replace(/\\/g, '/').toLowerCase()));
            if (collidesPath) {
                repoConflicts.push({ id: pkg.id, reason: 'path_collision_blocked', shadowedRepo: repoName, shadowedUrl: repo.url, shadowedVersion: pkg.version });
                return;
            }
            const prev = pkgMap.get(pkg.id);
            if (prev) {
                const entry = {
                    id: pkg.id,
                    reason: 'duplicate_id',
                    keptRepo: prev._repoName,
                    keptVersion: prev.version,
                    shadowedRepo: repoName,
                    shadowedUrl: repo.url,
                    shadowedVersion: pkg.version,
                };
                repoConflicts.push(entry);
                prev._shadowedBy = [...(prev._shadowedBy || []), entry];
                return;
            }
            acceptedCount += 1;
            pkgMap.set(pkg.id, { ...pkg, _repoId: repo.id, _repoUrl: repo.url, _repoName: repoName, _isPrimaryRepo: false, _trust: trust });
            recordClaimed(pkg);
        });
        loadedRepos.push({ ...repo, repositoryName: repoName, count: acceptedCount, isPrimary: false, trust });
    });

    return {
        packages: Array.from(pkgMap.values()),
        loadedRepos,
        errors,
        repoConflicts,
        revokedRepos: Array.from(revokedSet),
        lastOfficialGeneratedAt: latestOfficialGeneratedAt,
        officialDefaults,
    };
}

/** Scans Mods/<activeVersion>/* and Mods/User_mods/* for on-disk pcmc-mod.json manifests. */
function scanDiskManifests(modsDir) {
    const map = new Map();
    const activeDir = detectActiveVersionDir(modsDir);
    const roots = [path.join(modsDir, activeDir), path.join(modsDir, 'User_mods')];

    roots.forEach((root) => {
        if (!fs.existsSync(root)) return;
        let entries = [];
        try { entries = fs.readdirSync(root, { withFileTypes: true }); } catch (e) { return; }
        entries.forEach((e) => {
            if (!e.isDirectory() || e.name.startsWith('#')) return;
            const manifestPath = path.join(root, e.name, DISK_MANIFEST_NAME);
            if (!fs.existsSync(manifestPath)) return;
            try {
                const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
                if (parsed && parsed.id) map.set(parsed.id, { ...parsed, _dir: path.join(root, e.name) });
            } catch (err) {}
        });
    });
    return map;
}

/** Collects covered file paths and top-level mod folders from repository packages. */
function collectRepoCoverage(repoPackages, activeDir) {
    const coveredFiles = new Set();
    const coveredFolders = new Set();
    for (const pkg of (repoPackages || [])) {
        for (const f of (pkg.files || [])) {
            const rel = resolveLogicalPath(f.path, activeDir);
            coveredFiles.add(rel.toLowerCase());
            const parts = rel.split('/');
            if (parts.length >= 2 && (parts[0] === activeDir || (parts[0] === 'User_mods' && parts.length >= 3))) {
                coveredFolders.add(`${parts[0]}/${parts[1]}`.toLowerCase());
            }
        }
    }
    return { coveredFiles, coveredFolders };
}

/** Strips HTML tags from a string or localized { en, ru } map for plain card summaries. */
function stripHtmlDesc(val) {
    const clean = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!val) return '';
    if (typeof val === 'string') return clean(val);
    if (typeof val === 'object') {
        const out = {};
        for (const [k, v] of Object.entries(val)) {
            if (typeof v === 'string') out[k] = clean(v);
        }
        return out;
    }
    return '';
}

/** Reads optional metadata from pcmc-mod.json or *_info.json inside a local mod directory. */
function readLocalMeta(absPath, isDir, fallbackName) {
    const empty = { name: fallbackName, version: 'local', author: 'Local', description: '', longDescription: '', icon: '' };
    if (!isDir) return empty;
    const candidates = [path.join(absPath, DISK_MANIFEST_NAME)];
    try {
        const infoFile = fs.readdirSync(absPath).find((n) => /_info\.json$/i.test(n));
        if (infoFile) candidates.push(path.join(absPath, infoFile));
    } catch (e) {}
    for (const file of candidates) {
        if (!fs.existsSync(file)) continue;
        try {
            const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
            const rawShort = (data && (data.shortDescription || data.description)) || '';
            const rawLong = (data && (data.longDescription || data.description)) || '';
            return {
                name: (data && data.name) || fallbackName,
                version: (data && data.version) || 'local',
                author: (data && data.author) || 'Local',
                description: stripHtmlDesc(rawShort),
                longDescription: rawLong,
                icon: (data && data.icon) || '',
            };
        } catch (e) {}
    }
    return empty;
}

/** Collects relative logical file entries and total byte size for a local mod on disk. */
function collectLocalFiles(absPath, logicalPrefix, isDir, depth = 0) {
    if (!isDir) {
        try {
            const size = fs.statSync(absPath).size;
            return { files: [{ path: logicalPrefix, size }], totalSize: size };
        } catch (e) {
            return { files: [], totalSize: 0 };
        }
    }
    if (depth > 3) return { files: [], totalSize: 0 };
    const files = [];
    let totalSize = 0;
    let entries = [];
    try { entries = fs.readdirSync(absPath, { withFileTypes: true }); } catch (e) { return { files, totalSize }; }
    for (const entry of entries) {
        if (entry.name.startsWith('#') || entry.name === 'node_modules') continue;
        const childAbs = path.join(absPath, entry.name);
        const childRel = `${logicalPrefix}/${entry.name}`;
        if (entry.isDirectory()) {
            const sub = collectLocalFiles(childAbs, childRel, true, depth + 1);
            files.push(...sub.files);
            totalSize += sub.totalSize;
        } else {
            try {
                const size = fs.statSync(childAbs).size;
                files.push({ path: childRel, size });
                totalSize += size;
            } catch (e) {}
        }
    }
    return { files, totalSize };
}

/** Builds a synthetic local-only package entry for display in the Store bottom category. */
function buildLocalOnlyPackage(absPath, relPath, logicalPrefix, isDir) {
    const fallbackName = isDir ? path.basename(absPath) : path.basename(absPath, path.extname(absPath));
    const meta = readLocalMeta(absPath, isDir, fallbackName);
    const { files, totalSize } = collectLocalFiles(absPath, logicalPrefix, isDir);
    return {
        id: `local:${relPath.toLowerCase()}`,
        name: meta.name,
        version: meta.version,
        author: meta.author,
        category: 'local',
        kind: 'local',
        icon: meta.icon,
        installRoot: isDir ? logicalPrefix : '@user',
        description: meta.description,
        longDescription: meta.longDescription,
        files,
        totalSize,
        _localOnly: true,
        _localRel: relPath,
        _localRootPath: absPath,
    };
}

/** Scans Mods/<activeVersion>/* and Mods/User_mods/* for installed mods absent from repoPackages. */
function scanLocalOnlyPackages(modsDir, repoPackages = []) {
    const activeDir = detectActiveVersionDir(modsDir);
    const { coveredFiles, coveredFolders } = collectRepoCoverage(repoPackages, activeDir);
    const found = [];

    const activeRoot = path.join(modsDir, activeDir);
    if (fs.existsSync(activeRoot)) {
        try {
            for (const e of fs.readdirSync(activeRoot, { withFileTypes: true })) {
                if (!e.isDirectory() || e.name.startsWith('#')) continue;
                const rel = `${activeDir}/${e.name}`;
                if (coveredFolders.has(rel.toLowerCase())) continue;
                found.push(buildLocalOnlyPackage(path.join(activeRoot, e.name), rel, `@active/${e.name}`, true));
            }
        } catch (e) {}
    }

    const userRoot = path.join(modsDir, 'User_mods');
    if (fs.existsSync(userRoot)) {
        try {
            for (const e of fs.readdirSync(userRoot, { withFileTypes: true })) {
                if (e.name.startsWith('#')) continue;
                const rel = `User_mods/${e.name}`;
                if (e.isDirectory()) {
                    if (!coveredFolders.has(rel.toLowerCase())) {
                        found.push(buildLocalOnlyPackage(path.join(userRoot, e.name), rel, `@user/${e.name}`, true));
                    }
                } else if (/\.js$/i.test(e.name) && !coveredFiles.has(rel.toLowerCase())) {
                    found.push(buildLocalOnlyPackage(path.join(userRoot, e.name), rel, `@user/${e.name}`, false));
                }
            }
        } catch (e) {}
    }

    return found.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

/** Inspects local disk presence and SHA-256 matches for all platform-applicable files of a package. */
function inspectLocalFiles(pkg, modsDir, { platform = process.platform, activeVersionDir } = {}) {
    const activeDir = activeVersionDir || detectActiveVersionDir(modsDir);
    const files = filterFilesForPlatform(pkg, platform);
    let existingCount = 0;
    let matchingCount = 0;
    const changedFiles = [];

    files.forEach((f) => {
        const concreteRel = resolveLogicalPath(f.path, activeDir);
        const abs = path.join(modsDir, ...concreteRel.split('/'));
        const hash = sha256File(abs);
        if (!hash) {
            changedFiles.push({ ...f, concreteRel, abs });
            return;
        }
        existingCount += 1;
        if (hash === String(f.sha256 || '').toLowerCase()) {
            matchingCount += 1;
        } else {
            changedFiles.push({ ...f, concreteRel, abs });
        }
    });

    return { total: files.length, existingCount, matchingCount, changedFiles, activeDir };
}

/**
 * Computes installation status of a catalog package against disk, pcmc-mod.json, and showcase.json.
 * Returns { status, installedVersion, pinned, matchingCount, existingCount, total }.
 */
function computePackageStatus(pkg, state, modsDir, { platform = process.platform, diskManifests } = {}) {
    const diskMap = diskManifests || scanDiskManifests(modsDir);
    const diskManifest = diskMap.get(pkg.id) || null;
    const tracked = state.installed[pkg.id] || null;
    const pinned = Boolean(state.pinned && state.pinned[pkg.id]);
    const disk = inspectLocalFiles(pkg, modsDir, { platform });

    if (disk.existingCount === 0) {
        return { status: 'not_installed', installedVersion: null, pinned, ...disk };
    }
    const knownVersion = (diskManifest && diskManifest.version) || (tracked && tracked.version) || null;
    if (knownVersion) {
        if (compareVersions(pkg.version, knownVersion) > 0) {
            return { status: 'update_available', installedVersion: knownVersion, pinned, ...disk };
        }
        const status = disk.matchingCount === disk.total ? 'installed' : 'modified';
        return { status, installedVersion: knownVersion, pinned, ...disk };
    }
    const status = disk.matchingCount === disk.total ? 'installed_local' : 'local_diff';
    return { status, installedVersion: null, pinned, ...disk };
}

/** Verifies buffer byte size and SHA-256 against a manifest entry. */
function verifyBuffer(buf, fileSpec) {
    if (typeof fileSpec.size === 'number' && buf.length !== fileSpec.size) {
        throw new Error(`Size mismatch for ${fileSpec.path}: expected ${fileSpec.size}, got ${buf.length}`);
    }
    const expected = String(fileSpec.sha256 || '').toLowerCase();
    if (!expected) throw new Error(`Missing SHA-256 digest in manifest for ${fileSpec.path}`);
    if (sha256Buffer(buf) !== expected) throw new Error(`SHA-256 mismatch for ${fileSpec.path}`);
}

/** Chooses between compressed ZIP bundle download and delta parallel file download. */
function chooseTransferPlan(pkg, diskInfo) {
    const changed = diskInfo.changedFiles;
    const changedBytes = changed.reduce((sum, f) => sum + (f.size || 0), 0);
    if (!pkg.bundle || !pkg.bundle.repoPath || !pkg.bundle.sha256 || changed.length === 0) {
        return { mode: 'delta', changed, changedBytes };
    }
    const bundleSize = pkg.bundle.size || 0;
    const preferBundle = changed.length > DELTA_FILE_LIMIT
        || (changedBytes > 0 && bundleSize > 0 && bundleSize < changedBytes);
    return preferBundle
        ? { mode: 'bundle', changed, changedBytes }
        : { mode: 'delta', changed, changedBytes };
}

/** Runs an async worker over items with bounded parallelism. */
async function mapPool(items, concurrency, worker) {
    const results = new Array(items.length);
    let cursor = 0;
    async function next() {
        while (cursor < items.length) {
            const idx = cursor;
            cursor += 1;
            results[idx] = await worker(items[idx], idx);
        }
    }
    const slots = Math.min(concurrency, Math.max(1, items.length));
    await Promise.all(Array.from({ length: slots }, () => next()));
    return results;
}

const MAX_BUNDLE_BYTES = 256 * 1024 * 1024;
const MAX_DELTA_FILE_BYTES = 64 * 1024 * 1024;

/** Downloads and verifies a package via its compressed bundle.zip with size, origin, and selective extraction guards. */
async function stageViaBundle({ repoUrl, pkg, applicableFiles, activeDir, modsDir, stageRoot, onProgress, cancelToken }) {
    const emit = (p) => { if (onProgress) onProgress(p); };
    const expectedBundleSize = Number(pkg.bundle.size) || 0;
    const bundleLimit = expectedBundleSize > 0 ? Math.min(expectedBundleSize, MAX_BUNDLE_BYTES) : MAX_BUNDLE_BYTES;
    emit({ phase: 'downloading', mode: 'bundle', loaded: 0, total: expectedBundleSize });

    const zipBuf = await fetchBufferWithRetry(joinRepoUrl(repoUrl, pkg.bundle.repoPath), {
        cancelToken,
        sameOriginOnly: true,
        maxBytes: bundleLimit,
        onProgress: ({ loaded, total }) => emit({ phase: 'downloading', mode: 'bundle', loaded, total: total || expectedBundleSize }),
    });
    if (cancelToken) cancelToken.throwIfCancelled();

    emit({ phase: 'verifying', mode: 'bundle', loaded: zipBuf.length, total: zipBuf.length });
    verifyBuffer(zipBuf, { path: pkg.bundle.repoPath, size: pkg.bundle.size, sha256: pkg.bundle.sha256 });

    const allowedEntries = new Set();
    applicableFiles.forEach((f) => {
        allowedEntries.add(assertSafeRelPath(f.bundlePath || f.path));
        allowedEntries.add(resolveLogicalPath(f.path, activeDir));
    });

    const extractRoot = path.join(stageRoot, '_extract');
    const extractedMap = storeZip.extractZipToDir(zipBuf, extractRoot, { allowedEntries });

    return applicableFiles.map((fileSpec) => {
        const concreteRel = resolveLogicalPath(fileSpec.path, activeDir);
        const entryKey = assertSafeRelPath(fileSpec.bundlePath || fileSpec.path);
        const extractedPath = extractedMap.get(entryKey) || extractedMap.get(concreteRel);
        if (!extractedPath || !fs.existsSync(extractedPath)) {
            throw new Error(`Bundle is missing expected file: ${entryKey}`);
        }
        verifyBuffer(fs.readFileSync(extractedPath), fileSpec);
        return {
            src: extractedPath,
            dest: path.join(modsDir, ...concreteRel.split('/')),
            rel: concreteRel,
            executable: Boolean(fileSpec.executable),
        };
    });
}

/** Downloads only changed/missing files in parallel with origin/size caps and verifies each SHA-256. */
async function stageViaDeltaFiles({ repoUrl, pkg, changedFiles, modsDir, stageRoot, onProgress, cancelToken }) {
    const totalBytes = changedFiles.reduce((sum, f) => sum + (f.size || 0), 0);
    let completedBytes = 0;
    const emit = (phase) => {
        if (onProgress) onProgress({ phase, mode: 'delta', loaded: completedBytes, total: totalBytes });
    };
    emit('downloading');

    return mapPool(changedFiles, DOWNLOAD_CONCURRENCY, async (fileSpec) => {
        if (cancelToken) cancelToken.throwIfCancelled();
        const repoRel = assertSafeRelPath(fileSpec.repoPath || `packages/${pkg.id}/files/${fileSpec.concreteRel}`);
        const expectedSize = Number(fileSpec.size) || 0;
        const fileLimit = expectedSize > 0 ? Math.min(expectedSize, MAX_DELTA_FILE_BYTES) : MAX_DELTA_FILE_BYTES;
        const buf = await fetchBufferWithRetry(joinRepoUrl(repoUrl, repoRel), {
            cancelToken,
            sameOriginOnly: true,
            maxBytes: fileLimit,
        });
        verifyBuffer(buf, fileSpec);
        completedBytes += buf.length;
        emit('downloading');
        const stagedAbs = path.join(stageRoot, ...fileSpec.concreteRel.split('/'));
        fs.mkdirSync(path.dirname(stagedAbs), { recursive: true });
        fs.writeFileSync(stagedAbs, buf);
        return {
            src: stagedAbs,
            dest: path.join(modsDir, ...fileSpec.concreteRel.split('/')),
            rel: fileSpec.concreteRel,
            executable: Boolean(fileSpec.executable),
        };
    });
}

/** Writes a compact pcmc-mod.json inside a folder package's installRoot so disk discovery works. */
function buildDiskManifestPair(pkg, activeDir, modsDir, stageRoot, installedRels) {
    if (!pkg.installRoot) return null;
    const rootRel = resolveLogicalPath(pkg.installRoot, activeDir);
    const manifestRel = `${rootRel}/${DISK_MANIFEST_NAME}`;
    const payload = {
        id: pkg.id,
        name: pkg.name,
        version: pkg.version,
        kind: pkg.kind || 'mod',
        author: pkg.author || 'Community',
        core: Boolean(pkg.core),
        ghost: Boolean(pkg.ghost),
        requires: pkg.requires || {},
        recommends: pkg.recommends || [],
        conflicts: pkg.conflicts || [],
        data: pkg.data || { cache: [], storage: [], localStorage: [], personalLocalStorage: [] },
        files: [...installedRels, manifestRel],
    };
    const stagedAbs = path.join(stageRoot, ...manifestRel.split('/'));
    fs.mkdirSync(path.dirname(stagedAbs), { recursive: true });
    fs.writeFileSync(stagedAbs, JSON.stringify(payload, null, 2), 'utf-8');
    return { src: stagedAbs, dest: path.join(modsDir, ...manifestRel.split('/')), rel: manifestRel, executable: false };
}

/** Applies defaultEnabled / disabledFiles overrides to mods_config.json if saveConfig is provided. */
function applyConfigRules(pkg, installedRels, activeDir, { getConfig, saveConfig } = {}) {
    if (typeof getConfig !== 'function' || typeof saveConfig !== 'function') return;
    const disabledSet = new Set((pkg.disabledFiles || []).map((p) => resolveLogicalPath(p, activeDir)));
    const disableAll = pkg.defaultEnabled === false;
    if (!disableAll && disabledSet.size === 0) return;

    const current = { ...(getConfig() || {}) };
    let changed = false;
    installedRels.forEach((rel) => {
        if (!/\.(js|css)$/i.test(rel)) return;
        if (disableAll || disabledSet.has(rel)) {
            if (current[rel] !== false) { current[rel] = false; changed = true; }
        }
    });
    if (changed) saveConfig(current);
}

/** Computes paths previously installed by a package that are no longer in the new version. */
function findObsoleteFiles(tracked, nextRelSet, modsDir) {
    if (!tracked || !Array.isArray(tracked.files)) return [];
    return tracked.files
        .filter((rel) => !nextRelSet.has(rel))
        .map((rel) => path.join(modsDir, ...assertSafeRelPath(rel).split('/')))
        .filter((abs) => fs.existsSync(abs));
}

/**
 * Atomically installs or updates a package using hybrid ZIP bundle or delta downloads.
 * Every file is verified by SHA-256 in Mods_data/#tmp/ before ModOps backs up and applies changes.
 */
async function installPackage({
    repoUrl, pkg, paths, modOps, stateFile,
    platform = process.platform, onProgress, cancelToken, configApi,
}) {
    if (!pkg || !SAFE_PKG_ID_RE.test(String(pkg.id || '')) || !SAFE_PKG_VERSION_RE.test(String(pkg.version || ''))) {
        throw new Error('Security block: invalid package id or version format');
    }
    const applicableFiles = filterFilesForPlatform(pkg, platform);
    if (applicableFiles.length === 0) {
        throw new Error('Package has no files applicable to this platform');
    }
    const sourceUrl = repoUrl || pkg._repoUrl || DEFAULT_REPO_URL;
    const state = loadStoreState(stateFile);
    const activeDir = detectActiveVersionDir(paths.mods);
    if (Array.isArray(pkg.disabledFiles)) {
        pkg.disabledFiles.forEach((p) => resolveLogicalPath(p, activeDir));
    }
    const isFromOfficial = pkg._isPrimaryRepo === true || isOfficialRepoUrl(sourceUrl);
    if (!isFromOfficial) {
        if (isProtectedCorePkg(pkg)) {
            throw new Error(`Security block: third-party repository cannot install core package "${pkg.id}"`);
        }
        if (!validateThirdPartyContainment(pkg)) {
            throw new Error(`Security block: third-party package "${pkg.id}" must be confined to its own safe installRoot`);
        }
        const ownedByOthers = new Set();
        Object.entries(state.installed || {}).forEach(([otherId, rec]) => {
            if (otherId === pkg.id || !rec || !Array.isArray(rec.files)) return;
            rec.files.forEach((f) => ownedByOthers.add(String(f).replace(/\\/g, '/').toLowerCase()));
        });
        const conflictFile = applicableFiles.find((f) => ownedByOthers.has(resolveLogicalPath(f.path, activeDir).toLowerCase()));
        if (conflictFile) {
            throw new Error(`Security block: third-party package "${pkg.id}" attempts to overwrite another installed mod`);
        }
    }
    const prev = state.installed[pkg.id] || null;
    const action = prev ? 'store_update' : 'store_install';
    const diskInfo = inspectLocalFiles(pkg, paths.mods, { platform });
    const plan = chooseTransferPlan(pkg, diskInfo);
    const stageRoot = path.join(paths.data, '#tmp', `${pkg.id}-${pkg.version}-${Date.now()}`);
    fs.mkdirSync(stageRoot, { recursive: true });

    try {
        const pairs = plan.mode === 'bundle'
            ? await stageViaBundle({
                repoUrl: sourceUrl, pkg, applicableFiles, activeDir: diskInfo.activeDir,
                modsDir: paths.mods, stageRoot, onProgress, cancelToken,
            })
            : await stageViaDeltaFiles({
                repoUrl: sourceUrl, pkg, changedFiles: plan.changed,
                modsDir: paths.mods, stageRoot, onProgress, cancelToken,
            });

        if (cancelToken) cancelToken.throwIfCancelled();
        if (onProgress) onProgress({ phase: 'applying', mode: plan.mode, loaded: 1, total: 1 });

        const allRels = applicableFiles.map((f) => resolveLogicalPath(f.path, diskInfo.activeDir));
        const diskManifestPair = buildDiskManifestPair(pkg, diskInfo.activeDir, paths.mods, stageRoot, allRels);
        if (diskManifestPair) {
            pairs.push(diskManifestPair);
            allRels.push(diskManifestPair.rel);
        }

        const obsolete = findObsoleteFiles(prev, new Set(allRels), paths.mods);
        if (obsolete.length) modOps.remove(action, obsolete);
        const manifest = pairs.length ? modOps.overwrite(action, pairs) : null;

        if (platform !== 'win32') {
            pairs.filter((p) => p.executable && fs.existsSync(p.dest)).forEach((p) => {
                try { fs.chmodSync(p.dest, 0o755); } catch (e) {}
            });
        }

        applyConfigRules(pkg, allRels, diskInfo.activeDir, configApi);

        state.installed[pkg.id] = {
            version: pkg.version,
            installedAt: new Date().toISOString(),
            repoUrl: sourceUrl,
            files: allRels,
        };
        saveStoreState(stateFile, state);
        return {
            manifest,
            action,
            transferMode: plan.mode,
            downloadedFiles: pairs.length - (diskManifestPair ? 1 : 0),
            installedFiles: applicableFiles.length,
        };
    } finally {
        fs.rmSync(stageRoot, { recursive: true, force: true });
    }
}

/** Removes now-empty subdirectories created by a package without touching top-level roots. */
function pruneEmptyDirs(filePaths, modsDir) {
    const rootAbs = path.resolve(modsDir);
    const protectedDirs = new Set([rootAbs, path.resolve(modsDir, 'User_mods')]);
    const dirs = [...new Set(filePaths.map((p) => path.dirname(p)))]
        .sort((a, b) => b.length - a.length);
    dirs.forEach((dir) => {
        let cur = path.resolve(dir);
        while (cur.startsWith(rootAbs) && !protectedDirs.has(cur)) {
            const relParts = path.relative(rootAbs, cur).split(path.sep).filter(Boolean);
            if (relParts.length <= 1 || relParts[relParts.length - 1] === 'localization') break;
            if (!fs.existsSync(cur) || fs.readdirSync(cur).length > 0) break;
            try { fs.rmdirSync(cur); } catch (e) { break; }
            cur = path.dirname(cur);
        }
    });
}

/** Removes all files belonging to a package through ModOps (reversible backup) and clears tracking. */
function uninstallPackage({ pkg, paths, modOps, stateFile, platform = process.platform }) {
    const state = loadStoreState(stateFile);
    const activeDir = detectActiveVersionDir(paths.mods);
    const tracked = state.installed[pkg.id];
    const relList = (tracked && Array.isArray(tracked.files) && tracked.files.length)
        ? tracked.files
        : [
            ...filterFilesForPlatform(pkg, platform).map((f) => resolveLogicalPath(f.path, activeDir)),
            ...(pkg.installRoot ? [`${resolveLogicalPath(pkg.installRoot, activeDir)}/${DISK_MANIFEST_NAME}`] : []),
        ];

    const targets = [...new Set(relList)]
        .map((rel) => path.join(paths.mods, ...assertSafeRelPath(rel).split('/')))
        .filter((abs) => fs.existsSync(abs));

    const manifest = targets.length ? modOps.remove('store_remove', targets) : null;
    if (targets.length) pruneEmptyDirs(targets, paths.mods);
    delete state.installed[pkg.id];
    if (state.pinned) delete state.pinned[pkg.id];
    saveStoreState(stateFile, state);
    return { manifest, removedCount: targets.length };
}

/** Toggles version pin flag for a package in showcase.json. */
function togglePinPackage(stateFile, pkgId) {
    const state = loadStoreState(stateFile);
    if (state.pinned[pkgId]) delete state.pinned[pkgId];
    else state.pinned[pkgId] = true;
    saveStoreState(stateFile, state);
    return Boolean(state.pinned[pkgId]);
}

/**
 * Downloads and verifies official defaults/bundle.zip, writing files into Mods_data/Storage/.
 * Only accepts the official PCMC repository URL and skips existing files unless overwrite is true.
 */
async function syncDefaultSettings({ repoUrl, defaults, storageDir, stageParent, overwrite = false, cancelToken }) {
    if (!repoUrl || !isOfficialRepoUrl(repoUrl)) return { applied: 0, total: 0, skipped: true };
    if (!defaults || !defaults.repoPath || !defaults.sha256 || !Array.isArray(defaults.files) || !storageDir) {
        return { applied: 0, total: 0, skipped: true };
    }
    const candidates = defaults.files.filter((f) => {
        const safeName = path.basename(String((f && f.name) || ''));
        if (!safeName || safeName !== f.name || !safeName.toLowerCase().endsWith('.json')) return false;
        return overwrite || !fs.existsSync(path.join(storageDir, safeName));
    });
    if (!candidates.length) return { applied: 0, total: defaults.files.length, skipped: false };

    const zipBuf = await fetchBufferWithRetry(joinRepoUrl(repoUrl, defaults.repoPath), {
        cancelToken,
        sameOriginOnly: true,
        maxBytes: Math.min(Number(defaults.size) || MAX_BUNDLE_BYTES, MAX_BUNDLE_BYTES),
    });
    verifyBuffer(zipBuf, { path: defaults.repoPath, size: defaults.size, sha256: defaults.sha256 });

    const stageRoot = path.join(stageParent || path.dirname(storageDir), '#tmp', `defaults-${Date.now()}`);
    const allowedEntries = new Set(candidates.map((f) => assertSafeRelPath(f.name)));
    fs.mkdirSync(stageRoot, { recursive: true });
    fs.mkdirSync(storageDir, { recursive: true });
    try {
        const extractedMap = storeZip.extractZipToDir(zipBuf, stageRoot, { allowedEntries });
        let applied = 0;
        for (const fileSpec of candidates) {
            const safeName = assertSafeRelPath(fileSpec.name);
            const extracted = extractedMap.get(safeName);
            if (!extracted || !fs.existsSync(extracted)) continue;
            const buf = fs.readFileSync(extracted);
            verifyBuffer(buf, { path: fileSpec.name, size: fileSpec.size, sha256: fileSpec.sha256 });
            const dest = path.join(storageDir, safeName);
            if (overwrite || !fs.existsSync(dest)) {
                fs.writeFileSync(dest, buf);
                applied += 1;
            }
        }
        return { applied, total: defaults.files.length, skipped: false };
    } finally {
        fs.rmSync(stageRoot, { recursive: true, force: true });
    }
}

module.exports = {
    DEFAULT_REPO_URL,
    syncDefaultSettings,
    DISK_MANIFEST_NAME,
    TRUST_PUBLIC_KEY_PEM,
    TRUST_PUBLIC_KEYS_PEM,
    sha256Buffer,
    sha256File,
    createCancelToken,
    detectActiveVersionDir,
    assertSafeRelPath,
    resolveLogicalPath,
    joinRepoUrl,
    normalizeRepoUrl,
    validateRepoInputUrl,
    isOfficialRepoUrl,
    isProtectedCorePkg,
    isProtectedTargetPath,
    verifyRegistryBytes,
    verifyRepoCert,
    compareVersions,
    matchesPlatform,
    filterFilesForPlatform,
    fetchBuffer,
    fetchJson,
    fetchRegistry,
    fetchAllRegistries,
    loadStoreState,
    saveStoreState,
    scanDiskManifests,
    scanLocalOnlyPackages,
    inspectLocalFiles,
    computePackageStatus,
    chooseTransferPlan,
    installPackage,
    uninstallPackage,
    togglePinPackage,
};
