/**
 * @fileoverview PCMC Store UI v2.1 (Tile Grid, Mod SVG Icons, Icon-First Indicators).
 * Follows a quiet graphite CAD aesthetic on a 4px spacing grid: adaptive tile cards,
 * vector mod icons in 36x36 wells, 6px status dots, icon indicators with tooltips,
 * collapsible repository drawer, GPU-composited progress bar, and version pinning.
 */
'use strict';

const SVG_ATTR = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';
const mkSvg = (size, body) => `<svg width="${size}" height="${size}" ${SVG_ATTR}>${body}</svg>`;

/** Unified 18px line glyphs for packages without a bundled SVG asset. */
const FALLBACK_MOD_ICONS = {
    box: mkSvg(18, '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>'),
    cpu: mkSvg(18, '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M15 2v2M15 20v2M2 15h2M2 9h2M20 15h2M20 9h2M9 2v2M9 20v2"/>'),
    layers: mkSvg(18, '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>'),
    palette: mkSvg(18, '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c2.76 0 5-2.24 5-5 0-4.42-4.03-8-9-8Z"/>'),
    bridge: mkSvg(18, '<path d="M4 18V9a8 8 0 0 1 16 0v9"/><path d="M2 14h20"/><path d="M8 14v4M16 14v4"/>'),
    scale: mkSvg(18, '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>'),
    radial: mkSvg(18, '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v6M12 15v6M3 12h6M15 12h6"/>'),
    sliders: mkSvg(18, '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>'),
    pip: mkSvg(18, '<rect x="2" y="4" width="20" height="16" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1"/>'),
};

/** Compact 14px line icons for card indicators and tile actions. */
const STORE_GLYPHS = {
    search: mkSvg(14, '<circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.65" y2="16.65"/>'),
    server: mkSvg(14, '<rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><line x1="6" y1="6.5" x2="6.01" y2="6.5"/><line x1="6" y1="17.5" x2="6.01" y2="17.5"/>'),
    download: mkSvg(14, '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>'),
    upload: mkSvg(14, '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>'),
    check: mkSvg(14, '<polyline points="20 6 9 17 4 12"/>'),
    deps: mkSvg(13, '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a4 4 0 0 1 4 4v5.5"/>'),
    alert: mkSvg(13, '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>'),
    kindCore: mkSvg(13, '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/>'),
    kindAsset: mkSvg(13, '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/>'),
    kindTheme: mkSvg(13, '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18"/>'),
    kindBridge: mkSvg(13, '<path d="M4 18V9a8 8 0 0 1 16 0v9"/><path d="M2 14h20"/>'),
    close: mkSvg(14, '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
    chevronLeft: mkSvg(16, '<polyline points="15 18 9 12 15 6"/>'),
    chevronRight: mkSvg(16, '<polyline points="9 18 15 12 9 6"/>'),
    settings: mkSvg(14, '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>'),
    viewGrid: mkSvg(14, '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
    viewGallery: mkSvg(14, '<rect x="3" y="3" width="18" height="10" rx="1.5"/><line x1="3" y1="17" x2="15" y2="17"/><line x1="3" y1="21" x2="11" y2="21"/>'),
    viewList: mkSvg(14, '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/>'),
    sortAsc: mkSvg(12, '<polyline points="18 15 12 9 6 15"/>'),
    sortDesc: mkSvg(12, '<polyline points="6 9 12 15 18 9"/>'),
};

/** Recursively computes total byte size of a file or directory on disk (0 if missing). */
function measurePathBytes(absPath) {
    try {
        const fs = require('fs');
        const path = require('path');
        if (!absPath || !fs.existsSync(absPath)) return 0;
        const stat = fs.statSync(absPath);
        if (!stat.isDirectory()) return stat.size || 0;
        return fs.readdirSync(absPath, { withFileTypes: true }).reduce((sum, entry) => {
            const full = path.join(absPath, entry.name);
            return sum + (entry.isDirectory() ? measurePathBytes(full) : (fs.statSync(full).size || 0));
        }, 0);
    } catch (e) {
        return 0;
    }
}

/** Measures declared cache, storage, and localStorage entries for a package on disk. */
function measurePackageDiskData(pkg, paths) {
    const path = require('path');
    const data = (pkg && pkg.data) || {};
    const cacheRoot = (paths && paths.cache) || (paths && paths.data ? path.join(paths.data, 'Cache') : '');
    const storageRoot = (paths && paths.storage) || (paths && paths.data ? path.join(paths.data, 'Storage') : '');
    const measureList = (names, root) => (Array.isArray(names) ? names : []).map((name) => {
        const safe = String(name || '').replace(/^[/\\]+/, '');
        const abs = root && safe && !safe.includes('..') ? path.join(root, safe) : '';
        return { name: safe, absPath: abs, bytes: measurePathBytes(abs) };
    }).filter((x) => x.name);

    const cacheItems = measureList(data.cache, cacheRoot);
    const storageItems = measureList(data.storage, storageRoot);
    const lsKeys = [
        ...(Array.isArray(data.localStorage) ? data.localStorage : []),
        ...(Array.isArray(data.personalLocalStorage) ? data.personalLocalStorage : []),
    ].filter(Boolean);

    return {
        cacheItems,
        storageItems,
        lsKeys,
        cacheBytes: cacheItems.reduce((s, x) => s + x.bytes, 0),
        storageBytes: storageItems.reduce((s, x) => s + x.bytes, 0),
    };
}

const SAFE_HTML_TAGS = new Set(['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'code', 'pre', 'br', 'hr', 'blockquote', 'a']);

/** Picks the best localized description from a package's EN/RU description map. */
function pickDescription(pkg, lang) {
    if (!pkg || !pkg.description) return '';
    if (typeof pkg.description === 'string') return pkg.description;
    return pkg.description[lang] || pkg.description.en || pkg.description.ru || '';
}

/** Escapes attribute-breaking characters so values cannot escape quoted HTML attributes. */
function escapeHtmlAttr(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

/** Validates an http/https URL and rejects any quote, whitespace, or control-character injection. */
function sanitizeHttpUrl(rawHref) {
    if (!rawHref || /["'<>\s\u0000-\u001f]/.test(rawHref)) return '';
    try {
        const parsed = new URL(rawHref);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
        return escapeHtmlAttr(parsed.href);
    } catch (e) {
        return '';
    }
}

const SAFE_ICON_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,63}(\.svg)?$/i;
const SAFE_SVG_TAGS = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'defs', 'clippath', 'title']);
const SAFE_SVG_ATTRS = new Set(['viewbox', 'width', 'height', 'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'fill-rule', 'clip-rule', 'opacity', 'transform', 'xmlns']);

/** Recursively serializes a DOM node keeping only allowlisted safe HTML tags and validated https/http links. */
function serializeSafeHtmlNode(node) {
    if (!node) return '';
    if (node.nodeType === 3) return escapeHtmlAttr(node.nodeValue || '');
    if (node.nodeType !== 1) return '';
    const tag = String(node.tagName || '').toLowerCase();
    const inner = Array.from(node.childNodes || []).map(serializeSafeHtmlNode).join('');
    if (!SAFE_HTML_TAGS.has(tag)) return inner;
    if (tag === 'br' || tag === 'hr') return `<${tag}>`;
    if (tag === 'a') {
        const safeHref = sanitizeHttpUrl(node.getAttribute ? node.getAttribute('href') : '');
        return safeHref ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">${inner}</a>` : `<a>${inner}</a>`;
    }
    return `<${tag}>${inner}</${tag}>`;
}

/** Strips unsafe tags, scripts, styles, and event handlers from HTML descriptions (immune to nested-tag recombination). */
function sanitizeInfoHtml(rawHtml) {
    if (!rawHtml || typeof rawHtml !== 'string') return '';
    if (typeof DOMParser === 'function') {
        const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
        doc.querySelectorAll('script, style, iframe, object, embed, svg, math, template, noscript').forEach((el) => el.remove());
        return Array.from(doc.body.childNodes).map(serializeSafeHtmlNode).join('');
    }
    // Headless Node fallback: iterative fixed-point strip + neutralize any stray '<' that could recombine into a tag.
    let s = rawHtml;
    let prev;
    do {
        prev = s;
        s = s
            .replace(/<(script|style|iframe|object|embed|svg|math|template|noscript)[^>]*>[\s\S]*?<\/\1>/gi, '')
            .replace(/<!--[\s\S]*?-->/g, '');
    } while (s !== prev);

    const tokens = [];
    const safePlaceholder = (html) => {
        const idx = tokens.length;
        tokens.push(html);
        return `\u0000T${idx}\u0000`;
    };
    do {
        prev = s;
        s = s.replace(/<\/?([a-z0-9-]+)([^<>]*)>/gi, (match, tagName, attrs) => {
            const tag = tagName.toLowerCase();
            if (!SAFE_HTML_TAGS.has(tag)) return '';
            if (match.startsWith('</')) return safePlaceholder(`</${tag}>`);
            if (tag === 'a') {
                const hrefMatch = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs || '');
                const safeHref = sanitizeHttpUrl(hrefMatch ? (hrefMatch[1] || hrefMatch[2]) : '');
                return safePlaceholder(safeHref ? `<a href="${safeHref}" target="_blank" rel="noopener noreferrer">` : '<a>');
            }
            return safePlaceholder(`<${tag}>`);
        });
    } while (s !== prev);
    s = escapeHtmlAttr(s).replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] || '');
    return s;
}

/** Resolves a strictly relative media path (e.g. media/<id>/cover.webp) against a package's own repository base URL. */
function resolveMediaUrl(repoUrl, relPath) {
    if (!relPath || typeof relPath !== 'string') return '';
    const trimmed = relPath.trim();
    if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith('//') || trimmed.includes('\\') || trimmed.includes('..') || /%(?:2e|2f|5c)/i.test(trimmed)) {
        return '';
    }
    const base = String(repoUrl || '').replace(/\/registry\.json$/i, '').replace(/\/+$/, '');
    if (!base) return '';
    const segments = trimmed.replace(/^\/+/, '').split('/').filter(Boolean);
    if (!segments.length || segments.some((s) => s === '.' || s === '..')) return '';
    return `${base}/${segments.map(encodeURIComponent).join('/')}`;
}

/** Reads rich HTML description from registry longDescription, mod folder *_info.json, or ModInfoPanel/Credits fallback. */
function resolveLongDescriptionHtml(pkg, lang, client, paths) {
    const pickDesc = (desc) => {
        if (!desc) return '';
        if (typeof desc === 'string') return desc.trim();
        return (desc[lang] || desc.ru || desc.en || '').trim();
    };
    const fromPkg = pickDesc(pkg && pkg.longDescription);
    if (fromPkg) return sanitizeInfoHtml(fromPkg);

    try {
        const fs = require('fs');
        const path = require('path');
        const activeDir = client.detectActiveVersionDir(paths.mods);
        const candidates = [];
        if (pkg.installRoot) {
            const modDir = path.join(paths.mods, ...client.resolveLogicalPath(pkg.installRoot, activeDir).split('/'));
            if (fs.existsSync(modDir) && fs.statSync(modDir).isDirectory()) {
                fs.readdirSync(modDir).filter((f) => f.endsWith('_info.json')).forEach((f) => candidates.push(path.join(modDir, f)));
            }
        }
        const creditsDir = path.join(paths.mods, activeDir, 'ModInfoPanel', 'Credits');
        if (fs.existsSync(creditsDir)) {
            const names = new Set([pkg.name, pkg.id, pkg.installRoot ? path.basename(pkg.installRoot) : '']);
            const files = fs.readdirSync(creditsDir).filter((f) => f.endsWith('_info.json'));
            const byLower = new Map(files.map((f) => [f.replace(/_info\.json$/i, '').toLowerCase(), f]));
            for (const key of names) {
                const hit = byLower.get(String(key || '').toLowerCase());
                if (hit) candidates.push(path.join(creditsDir, hit));
            }
        }
        for (const filePath of candidates) {
            if (!fs.existsSync(filePath)) continue;
            const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            const raw = pickDesc(parsed && parsed.description);
            if (raw) return sanitizeInfoHtml(raw);
        }
    } catch (e) { /* local *_info.json fallback is optional */ }
    return '';
}

/** Maps a computed package status to tone class, label key, and explanatory tooltip key. */
function statusMeta(info) {
    const map = {
        installed: { tone: 'ok', key: 'store_status_installed', tipKey: 'store_tip_status_installed' },
        installed_local: { tone: 'ok', key: 'store_status_local_match', tipKey: 'store_tip_status_local_match' },
        update_available: { tone: 'update', key: 'store_status_update', tipKey: 'store_tip_status_update' },
        modified: { tone: 'warn', key: 'store_status_modified', tipKey: 'store_tip_status_modified' },
        local_diff: { tone: 'warn', key: 'store_status_local_diff', tipKey: 'store_tip_status_local_diff' },
        local_only: { tone: 'local', key: 'store_status_local_only', tipKey: 'store_tip_status_local_only' },
        not_installed: { tone: 'none', key: 'store_status_available', tipKey: 'store_tip_status_available' },
    };
    return map[info.status] || map.not_installed;
}

/** Maps package kind to a quiet 13px icon and tooltip label. */
function kindGlyph(kind) {
    const map = {
        core: { svg: STORE_GLYPHS.kindCore, key: 'store_kind_core' },
        asset: { svg: STORE_GLYPHS.kindAsset, key: 'store_kind_asset' },
        theme: { svg: STORE_GLYPHS.kindTheme, key: 'store_kind_theme' },
        bridge: { svg: STORE_GLYPHS.kindBridge, key: 'store_kind_bridge' },
    };
    return map[kind] || null;
}

/** Formats version text with arrow when an update is available. */
function formatVersionText(pkg, info) {
    if (pkg._localOnly) {
        return (pkg.version && pkg.version !== 'local') ? `v${pkg.version}` : 'local';
    }
    if (info.status === 'update_available' && info.installedVersion) {
        return `v${info.installedVersion} -> v${pkg.version}`;
    }
    return `v${pkg.version}`;
}

/** Sanitizes SVG strictly (allowlisted vector tags & attrs only) and normalizes fill/stroke to currentColor. */
function normalizeModSvg(svgStr) {
    if (!svgStr || typeof svgStr !== 'string') return '';
    let s = svgStr;
    let prev;
    do {
        prev = s;
        s = s
            .replace(/<\?xml[^>]*\?>/gi, '')
            .replace(/<!--[\s\S]*?-->/g, '')
            .replace(/<(script|foreignobject|style|iframe|object|embed|animate\w*|set|use)[^>]*>[\s\S]*?<\/\1>/gi, '')
            .replace(/<(script|foreignobject|style|iframe|object|embed|animate\w*|set|use)[^>]*\/?>/gi, '');
    } while (s !== prev);

    return s.replace(/<\/?([a-z0-9-]+)([^<>]*)>/gi, (match, rawTag, rawAttrs) => {
        const tag = rawTag.toLowerCase();
        if (!SAFE_SVG_TAGS.has(tag)) return '';
        if (match.startsWith('</')) return `</${tag}>`;
        const selfClose = /\/\s*$/.test(rawAttrs || '') ? ' /' : '';
        const kept = [];
        const attrRe = /([a-z0-9:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
        let m;
        while ((m = attrRe.exec(rawAttrs || '')) !== null) {
            const attrName = m[1].toLowerCase();
            let val = m[2] !== undefined ? m[2] : m[3];
            if (!SAFE_SVG_ATTRS.has(attrName) || attrName.startsWith('on')) continue;
            if (/javascript:|data:|expression\(/i.test(val)) continue;
            if ((attrName === 'fill' || attrName === 'stroke') && val.toLowerCase() !== 'none') {
                val = 'currentColor';
            }
            kept.push(`${m[1]}="${escapeHtmlAttr(val)}"`);
        }
        return `<${rawTag}${kept.length ? ` ${kept.join(' ')}` : ''}${selfClose}>`;
    });
}

/** Resolves a package's vector SVG icon via PCMC_IconManager (with strict filename validation) or clean fallback glyph. */
function resolveModIcon(pkg, client, paths) {
    const iconSpec = pkg && pkg.icon ? String(pkg.icon).trim() : '';
    if (iconSpec && !iconSpec.endsWith('.svg') && FALLBACK_MOD_ICONS[iconSpec]) {
        return FALLBACK_MOD_ICONS[iconSpec];
    }
    const mgr = typeof window !== 'undefined' ? window.PCMC_IconManager : null;
    if (iconSpec && SAFE_ICON_NAME_RE.test(iconSpec) && !iconSpec.includes('..') && mgr && typeof mgr.getIcon === 'function') {
        const activeDir = client.detectActiveVersionDir(paths.mods);
        const modDir = pkg.installRoot
            ? require('path').join(paths.mods, ...client.resolveLogicalPath(pkg.installRoot, activeDir).split('/'))
            : require('path').join(paths.mods, activeDir);
        const resolved = mgr.getIcon(iconSpec, modDir, 'MISSING', true);
        if (resolved && resolved !== 'MISSING') {
            const safeSvg = normalizeModSvg(resolved);
            if (safeSvg.includes('<svg')) return safeSvg;
        }
    }
    const byKind = { core: 'cpu', asset: 'layers', theme: 'palette', bridge: 'bridge' };
    return FALLBACK_MOD_ICONS[byKind[pkg && pkg.kind] || 'box'];
}

const DETAIL_WIDTH_KEY = 'pcmc_mm_detail_width';
const VIEW_MODE_KEY = 'pcmc_mm_store_view_mode';
const HIDDEN_CATS_KEY = 'pcmc_mm_hidden_categories';
const VIEW_MODES = ['grid', 'gallery', 'list'];
const MIN_DETAIL_WIDTH = 280;
const DEFAULT_DETAIL_WIDTH = 440;
const MIN_GRID_WIDTH = 196;

/** Creates the Store tab view mounted inside _ModManager. */
function createStoreView({ ctx, client, resolver, env }) {
    const {
        h, t, tf, ICONS, paths, modOps, stateFile, lang, getLang, formatBytes,
        showDialog, cancelButton, toast, promptRestart, configApi, onOpenInstalled, onCatalogLoaded,
    } = env;

    const currentLang = () => (typeof getLang === 'function' ? getLang() : lang);

    const loadHiddenCategories = () => {
        try {
            if (typeof localStorage === 'undefined') return new Set();
            const parsed = JSON.parse(localStorage.getItem(HIDDEN_CATS_KEY) || '[]');
            return new Set(Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x) : []);
        } catch (e) {
            return new Set();
        }
    };

    const saveHiddenCategories = (set) => {
        try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(HIDDEN_CATS_KEY, JSON.stringify([...set]));
        } catch (e) {}
    };

    const loadSavedViewMode = () => {
        try {
            if (typeof localStorage === 'undefined') return 'grid';
            const saved = localStorage.getItem(VIEW_MODE_KEY);
            return VIEW_MODES.includes(saved) ? saved : 'grid';
        } catch (e) {
            return 'grid';
        }
    };

    const saveViewMode = (mode) => {
        try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(VIEW_MODE_KEY, mode);
        } catch (e) {}
    };

    const loadSavedDrawerWidth = () => {
        try {
            if (typeof localStorage === 'undefined') return DEFAULT_DETAIL_WIDTH;
            const n = parseInt(localStorage.getItem(DETAIL_WIDTH_KEY) || '', 10);
            return Number.isFinite(n) && n >= MIN_DETAIL_WIDTH ? n : DEFAULT_DETAIL_WIDTH;
        } catch (e) {
            return DEFAULT_DETAIL_WIDTH;
        }
    };

    const saveDrawerWidth = (w) => {
        try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(DETAIL_WIDTH_KEY, String(Math.round(w)));
        } catch (e) {}
    };

    const state = {
        busy: false,
        loading: false,
        showRepos: false,
        error: null,
        repoPackages: [],
        packages: [],
        pkgMap: new Map(),
        statusMap: new Map(),
        search: '',
        category: 'all',
        statusFilter: 'all',
        viewMode: loadSavedViewMode(),
        hiddenCategories: loadHiddenCategories(),
        sortBy: 'default',
        sortDir: 'asc',
        selectedId: null,
        pendingOpenQuery: null,
        detailWidth: loadSavedDrawerWidth(),
        cancelToken: null,
        storeState: client.loadStoreState(stateFile),
    };

    const root = h('div', { className: 'mm-store-root' });
    const listWrap = h('div', {
        className: 'pcmc-scroll-area mm-store-scroll',
        on: { scroll: () => listWrap.classList.toggle('is-scrolled', (listWrap.scrollTop || 0) > 2) },
    });
    const gridEl = h('div', { className: `mm-store-grid mm-view-${state.viewMode}` });
    listWrap.append(gridEl);
    const detailDrawer = h('aside', { className: 'mm-detail-drawer mm-hidden' });

    const clampDrawerWidth = (rawW = state.detailWidth) => {
        const wsW = workspaceEl && typeof workspaceEl.getBoundingClientRect === 'function'
            ? workspaceEl.getBoundingClientRect().width
            : 0;
        const maxW = wsW > (MIN_DETAIL_WIDTH + MIN_GRID_WIDTH) ? wsW - MIN_GRID_WIDTH : 960;
        return Math.max(MIN_DETAIL_WIDTH, Math.min(Math.round(rawW), maxW));
    };

    const applyDrawerWidth = (w = state.detailWidth) => {
        const clamped = clampDrawerWidth(w);
        state.detailWidth = clamped;
        detailDrawer.style.width = `${clamped}px`;
        return clamped;
    };

    const splitResizer = h('div', {
        className: 'mm-split-resizer mm-hidden',
        title: t('store_tip_resize_split'),
        on: {
            dblclick: () => {
                const wsW = typeof workspaceEl.getBoundingClientRect === 'function'
                    ? workspaceEl.getBoundingClientRect().width
                    : 0;
                const next = wsW > 0 ? Math.round(wsW * 0.48) : DEFAULT_DETAIL_WIDTH;
                saveDrawerWidth(applyDrawerWidth(next));
            },
            mousedown: (e) => {
                if (e.button !== 0 || typeof document === 'undefined') return;
                e.preventDefault();
                const startX = e.clientX;
                const startW = (typeof detailDrawer.getBoundingClientRect === 'function'
                    ? detailDrawer.getBoundingClientRect().width
                    : 0) || state.detailWidth;
                splitResizer.classList.add('is-dragging');
                workspaceEl.classList.add('is-resizing');
                const onMove = (ev) => {
                    applyDrawerWidth(startW + (startX - ev.clientX));
                };
                const onStop = () => {
                    splitResizer.classList.remove('is-dragging');
                    workspaceEl.classList.remove('is-resizing');
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onStop);
                    if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('blur', onStop);
                    saveDrawerWidth(state.detailWidth);
                };
                document.addEventListener('mousemove', onMove);
                document.addEventListener('mouseup', onStop);
                if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('blur', onStop);
            },
        },
    });

    const workspaceEl = h('div', { className: 'mm-store-workspace' }, [listWrap, splitResizer, detailDrawer]);
    if (typeof ResizeObserver === 'function') {
        try {
            new ResizeObserver(() => {
                if (state.selectedId) applyDrawerWidth(state.detailWidth);
            }).observe(workspaceEl);
        } catch (e) {}
    }

    const statusLine = h('div', { className: 'mm-store-status' });
    const reposPanel = h('div', { className: 'mm-store-repos mm-hidden' });
    const progressWrap = h('div', { className: 'mm-store-progress mm-hidden' });
    const progressLabel = h('span', { className: 'mm-store-progress-label' });
    const progressBarFill = h('div', { className: 'mm-store-progress-fill' });
    const cancelOpBtn = h('button', {
        className: 'pcmc-btn mm-store-btn pcmc-btn-danger',
        text: t('act_cancel'),
        on: { click: () => { if (state.cancelToken) state.cancelToken.cancel(); } },
    });
    progressWrap.append(
        h('div', { className: 'mm-store-progress-top' }, [progressLabel, cancelOpBtn]),
        h('div', { className: 'mm-store-progress-track' }, [progressBarFill])
    );

    const searchInput = h('input', {
        className: 'mm-store-input mm-store-search',
        attrs: { type: 'text', placeholder: t('store_search_placeholder') },
        on: { input: () => { state.search = searchInput.value.trim().toLowerCase(); renderCards(); } },
    });
    const categorySelect = h('select', {
        className: 'mm-store-select',
        on: { change: () => { state.category = categorySelect.value; renderCards(); } },
    });
    const statusSelect = h('select', {
        className: 'mm-store-select mm-store-select-sm',
        on: { change: () => { state.statusFilter = statusSelect.value; renderCards(); } },
    }, [
        h('option', { text: t('store_filter_all'), attrs: { value: 'all' } }),
        h('option', { text: t('store_filter_updates'), attrs: { value: 'updates' } }),
        h('option', { text: t('store_filter_installed'), attrs: { value: 'installed' } }),
        h('option', { text: t('store_filter_available'), attrs: { value: 'available' } }),
    ]);
    const updateVisibleBtn = h('button', {
        className: 'pcmc-btn mm-store-btn mm-hidden',
        icon: STORE_GLYPHS.upload,
        on: { click: () => confirmBatchUpdate(true) },
    });
    const updateVisibleText = h('span', { text: '' });
    updateVisibleBtn.append(updateVisibleText);

    const installAllBtn = h('button', {
        className: 'pcmc-btn mm-store-btn',
        icon: STORE_GLYPHS.download,
        on: { click: () => confirmBatchInstall() },
    });
    const installAllText = h('span', { text: tf('store_btn_install_all', { n: 0 }) });
    installAllBtn.append(installAllText);
    installAllBtn.disabled = true;

    const updateAllBtn = h('button', {
        className: 'pcmc-btn mm-store-btn',
        icon: STORE_GLYPHS.upload,
        on: { click: () => confirmBatchUpdate(false) },
    });
    const updateAllText = h('span', { text: tf('store_btn_update_all', { n: 0 }) });
    updateAllBtn.append(updateAllText);
    updateAllBtn.disabled = true;

    function setBusy(flag) {
        state.busy = flag;
        root.classList.toggle('mm-store-busy', flag);
        progressWrap.classList.toggle('mm-hidden', !flag);
        installAllBtn.disabled = flag || Number(installAllBtn.dataset.count || '0') === 0;
        updateAllBtn.disabled = flag || Number(updateAllBtn.dataset.count || '0') === 0;
        updateVisibleBtn.disabled = flag;
        renderCards();
        renderDetailDrawer();
    }

    function setProgress(text, loaded, total) {
        progressLabel.textContent = text;
        const ratio = total > 0 ? Math.max(0, Math.min(1, loaded / total)) : 0;
        progressBarFill.style.transform = `scaleX(${ratio})`;
    }

    const srvDot = h('span', { className: 'mm-srv-dot' });
    const srvCount = h('span', { className: 'mm-srv-count', text: '…' });
    const srvStatusPill = h('button', {
        className: 'mm-srv-pill is-loading',
        title: t('store_msg_loading'),
        on: {
            click: () => {
                state.showRepos = !state.showRepos;
                reposToggleBtn.classList.toggle('is-active', state.showRepos);
                reposPanel.classList.toggle('mm-hidden', !state.showRepos);
                if (state.showRepos) renderReposPanel();
            },
        },
    }, [srvDot, srvCount]);

    function updateStatusLine(text, isError = false) {
        statusLine.textContent = text;
        statusLine.classList.toggle('mm-store-error', isError);
        srvStatusPill.title = text;
        srvStatusPill.classList.toggle('is-loading', state.loading);
        srvStatusPill.classList.toggle('is-error', !state.loading && isError && !state.packages.length);
        srvStatusPill.classList.toggle('is-warn', !state.loading && isError && state.packages.length > 0);
        srvStatusPill.classList.toggle('is-ok', !state.loading && !isError && state.packages.length > 0);
        srvCount.textContent = state.loading ? '…' : String(state.packages.length);
    }

    const LOCAL_CATEGORY_ID = 'local';
    const pkgCategory = (pkg) => (pkg && pkg.category) || 'general';
    const isCategoryHidden = (cat) => state.hiddenCategories.has(cat || 'general');
    const categoryLabel = (cat) => (
        cat === 'all' ? t('store_cat_all')
            : cat === LOCAL_CATEGORY_ID ? t('store_cat_local')
                : cat
    );
    const compareCategoryNames = (a, b) => {
        if (a === 'core') return -1;
        if (b === 'core') return 1;
        if (a === LOCAL_CATEGORY_ID) return 1;
        if (b === LOCAL_CATEGORY_ID) return -1;
        return a.localeCompare(b);
    };

    function refreshUpdateButtons() {
        const pinnedSet = new Set(Object.keys(state.storeState.pinned || {}));
        const allUpdates = resolver.collectBatchUpdates(state.packages, state.statusMap, pinnedSet);
        const visUpdates = allUpdates.filter((p) => !isCategoryHidden(pkgCategory(p)));
        const { queue: installQueue } = resolver.collectBatchInstalls(state.packages, state.statusMap, pinnedSet);

        installAllBtn.dataset.count = String(installQueue.length);
        installAllText.textContent = tf('store_btn_install_all', { n: installQueue.length });
        installAllBtn.disabled = state.busy || installQueue.length === 0;
        installAllBtn.classList.toggle('pcmc-btn-primary', installQueue.length > 0 && allUpdates.length === 0);

        updateAllBtn.dataset.count = String(allUpdates.length);
        updateAllText.textContent = tf('store_btn_update_all', { n: allUpdates.length });
        updateAllBtn.disabled = state.busy || allUpdates.length === 0;
        updateAllBtn.classList.toggle('pcmc-btn-primary', allUpdates.length > 0);

        const showVisibleBtn = visUpdates.length > 0 && visUpdates.length < allUpdates.length;
        updateVisibleText.textContent = tf('store_btn_update_visible', { n: visUpdates.length });
        updateVisibleBtn.classList.toggle('mm-hidden', !showVisibleBtn);
    }

    function computeLocalStatus(pkg) {
        return {
            status: 'local_only',
            installedVersion: pkg.version,
            pinned: false,
            total: (pkg.files || []).length,
            existingCount: (pkg.files || []).length,
            matchingCount: 0,
            changedFiles: [],
        };
    }

    function recomputeStatuses() {
        const diskManifests = client.scanDiskManifests(paths.mods);
        const repoPkgs = Array.isArray(state.repoPackages) ? state.repoPackages : [];
        const localPkgs = typeof client.scanLocalOnlyPackages === 'function'
            ? client.scanLocalOnlyPackages(paths.mods, repoPkgs)
            : [];
        state.packages = [...repoPkgs, ...localPkgs];
        state.pkgMap = new Map(state.packages.map((p) => [p.id, p]));
        state.statusMap = new Map(state.packages.map((p) => [
            p.id,
            p._localOnly
                ? computeLocalStatus(p)
                : client.computePackageStatus(p, state.storeState, paths.mods, { diskManifests }),
        ]));
        refreshUpdateButtons();
    }

    function populateCategories(packages) {
        const allCats = [...new Set(packages.map((p) => pkgCategory(p)).filter(Boolean))].sort(compareCategoryNames);
        const visibleCats = ['all', ...allCats.filter((cat) => !isCategoryHidden(cat))];
        categorySelect.innerHTML = '';
        visibleCats.forEach((cat) => {
            categorySelect.append(h('option', { text: categoryLabel(cat), attrs: { value: cat } }));
        });
        categorySelect.value = visibleCats.includes(state.category) ? state.category : 'all';
        state.category = categorySelect.value;
    }

    let syncSettingsBtnState = () => {};

    function applyHiddenCategoriesChange() {
        saveHiddenCategories(state.hiddenCategories);
        populateCategories(state.packages);
        refreshUpdateButtons();
        syncSettingsBtnState();
        if (state.showRepos) renderReposPanel();
        renderCards();
    }

    function setCategoryHidden(cat, hidden) {
        if (!cat) return;
        if (hidden) state.hiddenCategories.add(cat);
        else state.hiddenCategories.delete(cat);
        applyHiddenCategoriesChange();
    }

    function showAllCategories() {
        state.hiddenCategories.clear();
        applyHiddenCategoriesChange();
    }

    function hideAllCategories() {
        state.packages.forEach((p) => state.hiddenCategories.add(pkgCategory(p)));
        applyHiddenCategoriesChange();
    }

    const repoTrustMap = new Map();

    function formatRepoTrustBadge(repo) {
        const entry = repoTrustMap.get(repo.url);
        if (!entry) return null;
        if (entry.ok && entry.trust) {
            const tr = entry.trust;
            const text = tr.level === 'official'
                ? t('store_trust_official')
                : tf('store_trust_approved', { author: tr.author || 'Partner' });
            const tip = tr.expiresAt ? `${text} (${tr.expiresAt.slice(0, 10)})` : text;
            return h('span', { className: 'mm-repo-trust mm-repo-trust-ok', text, title: tip });
        }
        const reasonKey = `store_trust_${entry.trustStatus || 'missing_cert'}`;
        const label = t(reasonKey) !== reasonKey ? t(reasonKey) : (entry.error || t('store_trust_missing_cert'));
        return h('span', { className: 'mm-repo-trust mm-repo-trust-err', text: label, title: entry.error || label });
    }

    function renderReposPanel() {
        reposPanel.innerHTML = '';
        reposPanel.append(
            h('div', { className: 'mm-settings-sec-head' }, [
                h('span', { className: 'mm-settings-sec-title', text: t('store_settings_repos_title') }),
            ]),
            statusLine
        );
        const repos = state.storeState.repositories || [];
        const validateRepoUrl = (raw) => (
            typeof client.validateRepoInputUrl === 'function'
                ? client.validateRepoInputUrl(raw)
                : { ok: Boolean(raw && /^https:\/\//i.test(raw)), url: String(raw || '').trim().replace(/\/+$/, '') }
        );
        const normRepoKey = (raw) => {
            const v = validateRepoUrl(raw);
            return (v.ok ? v.url : String(raw || '').trim().replace(/\/+$/, '')).toLowerCase();
        };
        const isDuplicateRepo = (candidateUrl, skipIndex = -1) => {
            const key = normRepoKey(candidateUrl);
            return Boolean(key) && repos.some((r, j) => j !== skipIndex && normRepoKey(r.url) === key);
        };
        const persistRepos = () => {
            const saved = typeof client.saveStoreState === 'function'
                ? client.saveStoreState(stateFile, state.storeState)
                : state.storeState;
            state.storeState = saved || state.storeState;
        };

        repos.forEach((repo, idx) => {
            const isOfficial = typeof client.isOfficialRepoUrl === 'function' && client.isOfficialRepoUrl(repo.url);
            const cb = h('input', { attrs: { type: 'checkbox' } });
            cb.checked = isOfficial ? true : repo.enabled !== false;
            cb.disabled = isOfficial;
            cb.onchange = () => {
                if (isOfficial) return;
                repo.enabled = cb.checked;
                persistRepos();
                loadRegistries();
            };

            const urlInput = h('input', {
                className: 'mm-store-input',
                attrs: { type: 'text', value: repo.url, maxlength: '512' },
                on: {
                    change: () => {
                        if (isOfficial) return;
                        const res = validateRepoUrl(urlInput.value);
                        if (!res.ok) {
                            urlInput.value = repo.url;
                            toast(t(res.reasonKey || 'store_err_bad_repo_url'), 'error');
                            return;
                        }
                        if (isDuplicateRepo(res.url, idx)) {
                            urlInput.value = repo.url;
                            toast(t('store_err_dup_repo_url'), 'error');
                            return;
                        }
                        repo.url = res.url;
                        repo.name = res.url;
                        persistRepos();
                        renderReposPanel();
                        loadRegistries();
                    },
                },
            });
            urlInput.readOnly = isOfficial;
            const badge = formatRepoTrustBadge(repo);
            const removeBtn = (!isOfficial && repos.length > 1)
                ? h('button', {
                    className: 'pcmc-icon-btn mm-tile-icon-btn mm-btn-danger-icon',
                    icon: ICONS.trash,
                    title: t('act_delete'),
                    on: {
                        click: () => {
                            state.storeState.repositories.splice(idx, 1);
                            persistRepos();
                            renderReposPanel();
                            loadRegistries();
                        },
                    },
                })
                : null;
            reposPanel.append(h('div', { className: 'mm-repo-row' }, [cb, urlInput, badge, removeBtn]));
        });

        const submitNewRepo = () => {
            const check = validateRepoUrl(addInput.value);
            if (!check.ok) {
                toast(t(check.reasonKey || 'store_err_bad_repo_url'), 'error');
                return;
            }
            if (isDuplicateRepo(check.url)) {
                toast(t('store_err_dup_repo_url'), 'error');
                return;
            }
            state.storeState.repositories.push({ id: `repo-${Date.now()}`, name: check.url, url: check.url, enabled: true });
            persistRepos();
            addInput.value = '';
            renderReposPanel();
            loadRegistries();
        };

        const addInput = h('input', {
            className: 'mm-store-input',
            attrs: { type: 'text', placeholder: t('store_repo_add_placeholder'), maxlength: '512' },
            on: { keydown: (e) => { if (e.key === 'Enter') submitNewRepo(); } },
        });
        const addBtn = h('button', {
            className: 'pcmc-btn mm-store-btn',
            text: t('store_repo_add_btn'),
            on: { click: submitNewRepo },
        });
        reposPanel.append(h('div', { className: 'mm-repo-add' }, [addInput, addBtn]));

        // Category visibility section (allows hiding any category, including core)
        const catCounts = new Map();
        state.packages.forEach((p) => {
            const c = pkgCategory(p);
            catCounts.set(c, (catCounts.get(c) || 0) + 1);
        });
        const allCats = [...catCounts.keys()].sort(compareCategoryNames);
        if (allCats.length) {
            const catChips = allCats.map((cat) => {
                const hidden = isCategoryHidden(cat);
                const cb = h('input', { attrs: { type: 'checkbox' } });
                cb.checked = !hidden;
                cb.onchange = () => setCategoryHidden(cat, !cb.checked);
                return h('label', {
                    className: `mm-cat-chip${hidden ? ' is-hidden-cat' : ''}${cat === 'core' ? ' mm-cat-chip-core' : ''}`,
                    attrs: { 'data-cat-toggle': cat },
                }, [
                    cb,
                    h('span', { text: categoryLabel(cat) }),
                    h('span', { className: 'mm-cat-chip-count', text: `(${catCounts.get(cat)})` }),
                ]);
            });
            const showAllBtn = h('button', {
                className: 'pcmc-btn mm-store-btn',
                text: t('store_cats_show_all'),
                on: { click: showAllCategories },
            });
            showAllBtn.disabled = state.hiddenCategories.size === 0;
            const hideAllBtn = h('button', {
                className: 'pcmc-btn mm-store-btn',
                text: t('store_cats_hide_all'),
                on: { click: hideAllCategories },
            });
            hideAllBtn.disabled = allCats.every((c) => isCategoryHidden(c));
            reposPanel.append(h('div', { className: 'mm-settings-section' }, [
                h('div', { className: 'mm-settings-sec-head' }, [
                    h('span', { className: 'mm-settings-sec-title', text: t('store_settings_cats_title') }),
                    h('div', { className: 'mm-settings-sec-actions' }, [showAllBtn, hideAllBtn]),
                ]),
                h('div', { className: 'mm-cat-chips' }, catChips),
            ]));
        }
    }

    /** Builds a structured callout card for dependencies, missing packages, conflicts, or reverse deps. */
    function createDepCallout(tone, titleText, noteText, items = [], footerNode = null) {
        const iconSvg = tone === 'info' ? STORE_GLYPHS.deps : STORE_GLYPHS.alert;
        const chips = items.length
            ? h('div', { className: 'mm-dlg-chips' }, items.map((label) => h('span', { className: 'mm-dlg-chip', text: label })))
            : null;
        return h('div', { className: `mm-dlg-card mm-dlg-card-${tone}` }, [
            h('div', { className: 'mm-dlg-card-head', icon: iconSvg }, [h('span', { text: titleText })]),
            noteText ? h('div', { className: 'mm-dlg-card-note', text: noteText }) : null,
            chips,
            footerNode,
        ]);
    }

    /** Safely renders markdown changelog text into plain DOM nodes using textContent only. */
    function buildChangelogNodes(rawText, { maxLines = 120 } = {}) {
        const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n').slice(0, maxLines);
        const nodes = [];
        let listItems = [];
        const flushList = () => {
            if (!listItems.length) return;
            nodes.push(h('ul', { className: 'mm-changelog-list' }, listItems));
            listItems = [];
        };
        for (const raw of lines) {
            const line = raw.trim();
            if (!line) { flushList(); continue; }
            if (/^#{2,4}\s+/.test(line)) {
                flushList();
                nodes.push(h('div', { className: 'mm-changelog-h', text: line.replace(/^#{2,4}\s+/, '') }));
            } else if (/^[-*]\s+/.test(line)) {
                listItems.push(h('li', { text: line.replace(/^[-*]\s+/, '') }));
            } else {
                flushList();
                nodes.push(h('p', { className: 'mm-changelog-p', text: line }));
            }
        }
        flushList();
        return nodes;
    }

    function confirmInstall(pkg, info) {
        if (state.busy) return;
        const plan = resolver.resolveInstallPlan(pkg.id, state.pkgMap, state.statusMap);
        if (plan.missingFromCatalog.length) {
            const stack = h('div', { className: 'mm-dlg-stack' }, [
                createDepCallout('danger', t('store_dep_missing_title'), t('store_dep_missing_note'), plan.missingFromCatalog),
            ]);
            showDialog(t('store_dlg_install_title'), [pkg.name], [cancelButton()], stack);
            return;
        }
        const isUpdate = info.status === 'update_available';
        const title = t(isUpdate ? 'store_dlg_update_title' : 'store_dlg_install_title');
        const extraDeps = plan.orderedInstall.filter((p) => p.id !== pkg.id).map((p) => `${p.name} v${p.version}`);
        const totalFiles = plan.orderedInstall.reduce((s, p) => s + client.filterFilesForPlatform(p).length, 0);
        const totalBytes = plan.orderedInstall.reduce((s, p) => s + (p.totalSize || 0), 0);
        const transferSize = (plan.orderedInstall.length === 1 && pkg.bundle && pkg.bundle.size < totalBytes)
            ? `${formatBytes(totalBytes)} (${formatBytes(pkg.bundle.size)} zip)`
            : formatBytes(totalBytes);

        const cards = [];
        if (isUpdate && pkg.changelog) {
            const previewNodes = buildChangelogNodes(pkg.changelog, { maxLines: 12 });
            if (previewNodes.length) {
                cards.push(createDepCallout('info', t('store_dlg_whats_new'), '', [], h('div', { className: 'mm-dlg-changelog' }, previewNodes)));
            }
        }
        if (extraDeps.length) {
            cards.push(createDepCallout('info', t('store_dep_auto_title'), t('store_dep_auto_note'), extraDeps));
        }
        if (plan.conflicts.length) {
            const conflictNames = plan.conflicts.map((c) => (c.conflictPkg ? c.conflictPkg.name : c.conflictId));
            cards.push(createDepCallout('warn', t('store_dep_conflict_title'), t('store_dep_conflict_note'), conflictNames));
        }
        const contentNode = cards.length ? h('div', { className: 'mm-dlg-stack' }, cards) : null;

        const lines = [
            `${pkg.name} (${formatVersionText(pkg, info)})`,
            tf('store_dlg_files_summary', { n: totalFiles, size: transferSize }),
            t('store_dlg_trust_warn'),
            t('msg_backup_note'),
        ];
        showDialog(title, lines, [cancelButton(), {
            label: t(isUpdate ? 'store_act_update' : 'store_act_install'),
            primary: true,
            action: () => executeInstallQueue(plan.orderedInstall, { createRestorePoint: false }),
        }], contentNode);
    }

    function confirmInstallMissingDeps(pkg, missingIds) {
        if (state.busy || !missingIds.length) return;
        const plan = resolver.resolveInstallPlan(pkg.id, state.pkgMap, state.statusMap);
        const queue = plan.orderedInstall.filter((p) => p.id !== pkg.id);
        if (plan.missingFromCatalog.length) {
            const stack = h('div', { className: 'mm-dlg-stack' }, [
                createDepCallout('danger', t('store_dep_missing_title'), t('store_dep_missing_note'), plan.missingFromCatalog),
            ]);
            showDialog(t('store_dlg_install_title'), [pkg.name], [cancelButton()], stack);
            return;
        }
        if (!queue.length) return;
        const labels = queue.map((p) => `${p.name} v${p.version}`);
        const stack = h('div', { className: 'mm-dlg-stack' }, [
            createDepCallout('info', t('store_dep_auto_title'), t('store_dep_auto_note'), labels),
        ]);
        showDialog(t('store_dlg_install_title'), [pkg.name, t('msg_backup_note')], [cancelButton(), {
            label: tf('store_dep_broken_action', { n: queue.length }),
            primary: true,
            action: () => executeInstallQueue(queue, { createRestorePoint: false }),
        }], stack);
    }

    function confirmBatchInstall() {
        if (state.busy) return;
        const pinnedSet = new Set(Object.keys(state.storeState.pinned || {}));
        const { queue, skipped } = resolver.collectBatchInstalls(state.packages, state.statusMap, pinnedSet);
        if (!queue.length) return;
        const names = queue.map((p) => `- ${p.name} (v${p.version})`).join('\n');
        const lines = [
            tf('store_dlg_install_all_text', { n: queue.length }),
            names,
            t('store_dlg_install_all_note'),
        ];
        if (skipped.length) {
            lines.push(tf('store_dlg_install_all_skipped', { names: skipped.map((p) => p.name).join(', ') }));
        }
        showDialog(t('store_dlg_install_all_title'), lines, [cancelButton(), {
            label: tf('store_btn_install_all', { n: queue.length }),
            primary: true,
            action: () => executeInstallQueue(queue, {
                createRestorePoint: false,
                doneKey: 'store_msg_install_batch_done',
            }),
        }]);
    }

    function confirmBatchUpdate(onlyVisible = false) {
        if (state.busy) return;
        const pinnedSet = new Set(Object.keys(state.storeState.pinned || {}));
        const allBatch = resolver.collectBatchUpdates(state.packages, state.statusMap, pinnedSet);
        const batch = onlyVisible ? allBatch.filter((p) => !isCategoryHidden(pkgCategory(p))) : allBatch;
        if (!batch.length) return;
        const names = batch.map((p) => `- ${p.name} (${formatVersionText(p, state.statusMap.get(p.id))})`).join('\n');
        const titleKey = onlyVisible ? 'store_dlg_update_visible_title' : 'store_dlg_batch_title';
        const btnKey = onlyVisible ? 'store_btn_update_visible' : 'store_btn_update_all';
        showDialog(t(titleKey), [
            tf('store_dlg_batch_text', { n: batch.length }),
            names,
            t('store_dlg_batch_rp_note'),
        ], [cancelButton(), {
            label: tf(btnKey, { n: batch.length }),
            primary: true,
            action: () => executeInstallQueue(batch, { createRestorePoint: true }),
        }]);
    }

    async function executeInstallQueue(queue, { createRestorePoint = false, doneKey = 'store_msg_batch_done' } = {}) {
        state.cancelToken = client.createCancelToken();
        setBusy(true);
        let succeeded = 0;
        try {
            if (createRestorePoint && typeof modOps.createRestorePoint === 'function') {
                setProgress(t('store_msg_restore_point'), 0, 1);
                modOps.createRestorePoint(false);
            }
            for (let i = 0; i < queue.length; i += 1) {
                const pkg = queue[i];
                state.cancelToken.throwIfCancelled();
                const prefix = queue.length > 1 ? `[${i + 1}/${queue.length}] ${pkg.name}` : pkg.name;
                await client.installPackage({
                    repoUrl: pkg._repoUrl || state.storeState.repoUrl,
                    pkg,
                    paths,
                    modOps,
                    stateFile,
                    configApi,
                    cancelToken: state.cancelToken,
                    onProgress: ({ phase, mode, loaded, total }) => {
                        const bytesText = total > 0 && phase === 'downloading'
                            ? ` (${formatBytes(loaded)} / ${formatBytes(total)})`
                            : '';
                        setProgress(`${prefix}: ${t(`store_phase_${phase}`)} [${mode}]${bytesText}`, loaded, total);
                    },
                });
                succeeded += 1;
            }
            state.storeState = client.loadStoreState(stateFile);
            if (state.officialDefaults && typeof client.syncDefaultSettings === 'function') {
                const storageDir = (paths && paths.storage) || (paths && paths.data ? require('path').join(paths.data, 'Storage') : '');
                if (storageDir) {
                    try {
                        await client.syncDefaultSettings({
                            repoUrl: state.officialDefaults.repoUrl,
                            defaults: state.officialDefaults.defaults,
                            storageDir,
                            stageParent: paths.data,
                            cancelToken: state.cancelToken,
                        });
                    } catch (e) {}
                }
            }
            recomputeStatuses();
            const msg = queue.length === 1
                ? tf('store_msg_installed', { name: queue[0].name, version: queue[0].version, n: client.filterFilesForPlatform(queue[0]).length })
                : tf(doneKey, { n: succeeded });
            toast(msg, 'success');
            ctx.hooks.onStoreChanged();
            promptRestart();
        } catch (err) {
            state.storeState = client.loadStoreState(stateFile);
            recomputeStatuses();
            const isCancel = err.message && err.message.includes('cancelled');
            toast(isCancel ? t('store_msg_cancelled') : `${t('err_operation')} ${err.message}`, isCancel ? 'info' : 'error');
            if (!isCancel) updateStatusLine(`${t('err_operation')} ${err.message}`, true);
        } finally {
            state.cancelToken = null;
            setBusy(false);
        }
    }

    function isSystemPackage(pkg) {
        return Boolean(pkg && (pkg.core || pkg.kind === 'core'));
    }

    function confirmUninstall(pkg) {
        if (state.busy) return;
        if (pkg.id === 'mod-manager' || isSystemPackage(pkg)) {
            toast(t(pkg.id === 'mod-manager' ? 'store_err_self_remove' : 'store_err_core_remove'), 'error');
            return;
        }
        const dependents = resolver.resolveReverseDeps(pkg.id, state.pkgMap, state.statusMap);
        const contentNode = dependents.length
            ? h('div', { className: 'mm-dlg-stack' }, [
                createDepCallout('warn', t('store_dep_rev_title'), t('store_dep_rev_note'), dependents.map((d) => d.name)),
            ])
            : null;
        const lines = [
            tf('store_dlg_remove_text', { name: pkg.name, n: client.filterFilesForPlatform(pkg).length }),
            t('msg_backup_note'),
        ];
        showDialog(t('store_dlg_remove_title'), lines, [cancelButton(), {
            label: t('act_delete'),
            danger: true,
            action: () => executeUninstall(pkg),
        }], contentNode);
    }

    function executeUninstall(pkg) {
        setBusy(true);
        try {
            client.uninstallPackage({ pkg, paths, modOps, stateFile });
            state.storeState = client.loadStoreState(stateFile);
            recomputeStatuses();
            toast(tf('store_msg_removed', { name: pkg.name }), 'success');
            ctx.hooks.onStoreChanged();
            promptRestart();
        } catch (err) {
            toast(`${t('err_operation')} ${err.message}`, 'error');
        } finally {
            setBusy(false);
        }
    }

    function onTogglePin(pkg) {
        if (state.busy) return;
        const pinned = client.togglePinPackage(stateFile, pkg.id);
        state.storeState = client.loadStoreState(stateFile);
        recomputeStatuses();
        renderCards();
        renderDetailDrawer();
        toast(tf(pinned ? 'store_msg_pinned' : 'store_msg_unpinned', { name: pkg.name }), 'info');
    }

    function createIndicators(pkg, info) {
        const items = [];
        const kg = kindGlyph(pkg.kind);
        if (kg) {
            items.push(h('span', { className: `mm-ind mm-ind-${pkg.kind}`, icon: kg.svg, title: t(kg.key) }));
        }
        const missingDeps = resolver.isInstalledStatus(info)
            ? resolver.getMissingRequiredIds(pkg, state.statusMap)
            : [];
        if (missingDeps.length) {
            items.push(h('span', {
                className: 'mm-ind mm-ind-broken',
                icon: STORE_GLYPHS.alert,
                title: tf('store_dep_broken_tip', { deps: missingDeps.join(', ') }),
            }));
        }
        const reqs = resolver.getRequiredIds(pkg);
        if (reqs.length) {
            items.push(h('span', {
                className: 'mm-ind',
                icon: STORE_GLYPHS.deps,
                title: `${t('store_lbl_requires')}: ${reqs.join(', ')}`,
            }, [h('span', { className: 'mm-ind-count', text: String(reqs.length) })]));
        }
        const conflicts = resolver.getConflictIds(pkg);
        if (conflicts.length) {
            items.push(h('span', {
                className: 'mm-ind mm-ind-conflict',
                icon: STORE_GLYPHS.alert,
                title: `${t('store_lbl_conflicts')}: ${conflicts.join(', ')}`,
            }));
        }
        return items.length ? h('div', { className: 'mm-tile-inds' }, items) : null;
    }

    function createTileActions(pkg, info) {
        const row = h('div', { className: 'mm-tile-actions' });
        const sysPkg = isSystemPackage(pkg);
        const st = statusMeta(info);
        const stopAnd = (fn) => (e) => { if (e && e.stopPropagation) e.stopPropagation(); fn(); };
        const mkPrimary = (label, iconSvg, isAccent, title, onClick) => {
            const btn = h('button', {
                className: `pcmc-btn mm-store-btn mm-tile-cta${isAccent ? ' pcmc-btn-primary' : ''}`,
                icon: iconSvg,
                title,
                on: { click: stopAnd(onClick) },
            }, [h('span', { text: label })]);
            btn.disabled = state.busy;
            return btn;
        };
        const mkIconBtn = (iconSvg, title, extraCls, onClick) => {
            const btn = h('button', {
                className: `pcmc-icon-btn mm-tile-icon-btn ${extraCls}`.trim(),
                icon: iconSvg,
                title,
                on: { click: stopAnd(onClick) },
            });
            btn.disabled = state.busy;
            return btn;
        };

        if (pkg._localOnly) {
            row.append(h('span', { className: `mm-tile-state mm-state-${st.tone}`, icon: ICONS.folder, title: t(st.tipKey) }, [
                h('span', { text: t(st.key) }),
            ]));
            const openDisk = () => {
                try {
                    const { shell } = require('electron');
                    if (shell && typeof shell.showItemInFolder === 'function' && pkg._localRootPath) {
                        shell.showItemInFolder(pkg._localRootPath);
                    }
                } catch (e) {}
            };
            const rightGroup = h('div', { className: 'mm-tile-icon-group' }, [
                typeof onOpenInstalled === 'function'
                    ? mkIconBtn(STORE_GLYPHS.settings, t('store_tip_open_settings'), 'mm-settings-teleport-btn', () => onOpenInstalled(pkg))
                    : null,
                pkg._localRootPath
                    ? mkIconBtn(ICONS.folder, t('store_tip_open_folder'), '', openDisk)
                    : null,
            ]);
            row.append(rightGroup);
            return row;
        }

        if (info.status === 'not_installed') {
            row.append(mkPrimary(t('store_act_install'), STORE_GLYPHS.download, false, t(st.tipKey), () => confirmInstall(pkg, info)));
            return row;
        }
        if (info.status === 'update_available') {
            row.append(mkPrimary(t('store_act_update'), STORE_GLYPHS.upload, true, t(st.tipKey), () => confirmInstall(pkg, info)));
        } else {
            row.append(h('span', { className: `mm-tile-state mm-state-${st.tone}`, icon: STORE_GLYPHS.check, title: t(st.tipKey) }, [
                h('span', { text: t(st.key) }),
            ]));
            row.append(mkIconBtn(ICONS.refresh, t('store_act_reinstall'), '', () => confirmInstall(pkg, info)));
        }

        const canTeleport = info.status !== 'not_installed' && typeof onOpenInstalled === 'function';
        const rightGroup = h('div', { className: 'mm-tile-icon-group' }, [
            canTeleport
                ? mkIconBtn(STORE_GLYPHS.settings, t('store_tip_open_settings'), 'mm-settings-teleport-btn', () => onOpenInstalled(pkg))
                : null,
            mkIconBtn(ICONS.pin, t(info.pinned ? 'store_tip_unpin' : 'store_tip_pin'), info.pinned ? 'mm-pin-btn is-pinned' : 'mm-pin-btn', () => onTogglePin(pkg)),
            (!sysPkg && pkg.id !== 'mod-manager')
                ? mkIconBtn(ICONS.trash, t('act_delete'), 'mm-btn-danger-icon', () => confirmUninstall(pkg))
                : null,
        ]);
        row.append(rightGroup);
        return row;
    }

    function createTileCover(pkg) {
        const coverUrl = pkg.media && pkg.media.cover ? resolveMediaUrl(pkg._repoUrl || '', pkg.media.cover) : '';
        if (coverUrl) {
            return h('div', { className: 'mm-tile-cover' }, [
                h('img', { attrs: { src: coverUrl, alt: pkg.name, loading: 'lazy' } }),
            ]);
        }
        return h('div', { className: 'mm-tile-cover mm-tile-cover-empty' }, [
            h('span', { className: 'mm-tile-glyph', icon: resolveModIcon(pkg, client, paths) }),
        ]);
    }

    function createPackageTile(pkg) {
        const info = state.statusMap.get(pkg.id);
        const st = statusMeta(info);
        const sysPkg = isSystemPackage(pkg);
        const desc = pickDescription(pkg, currentLang()) || (pkg._localOnly ? pkg._localRel : '') || '';
        const fileCount = client.filterFilesForPlatform(pkg).length;
        const sizeDisplay = (pkg.bundle && pkg.bundle.size && pkg.bundle.size < (pkg.totalSize || 0))
            ? formatBytes(pkg.bundle.size)
            : formatBytes(pkg.totalSize || 0);
        const metaTitle = `${fileCount} ${t('store_lbl_files')} · ${formatBytes(pkg.totalSize || 0)}`;

        const iconWell = h('div', { className: 'mm-tile-icon' }, [
            h('span', { className: 'mm-tile-glyph', icon: resolveModIcon(pkg, client, paths) }),
        ]);

        const headText = h('div', { className: 'mm-tile-head-text' }, [
            h('div', { className: 'mm-tile-title', text: pkg.name, title: pkg.name }),
            h('div', { className: 'mm-tile-meta', text: `${formatVersionText(pkg, info)} · ${sizeDisplay}`, title: metaTitle }),
        ]);

        const tileCls = [
            'mm-store-card', 'mm-tile', `mm-tile-${st.tone}`,
            sysPkg && 'mm-tile-core',
            pkg._localOnly && 'mm-tile-local',
            (!sysPkg && info.pinned) && 'mm-tile-pinned',
            state.selectedId === pkg.id && 'is-selected',
        ].filter(Boolean).join(' ');

        return h('div', {
            className: tileCls,
            attrs: { 'data-pkg-id': pkg.id },
            on: { click: () => selectPackage(pkg.id) },
        }, [
            state.viewMode === 'gallery' ? createTileCover(pkg) : null,
            h('div', { className: 'mm-tile-head' }, [iconWell, headText, createIndicators(pkg, info)]),
            h('div', { className: 'mm-tile-desc', text: desc, title: desc }),
            createTileActions(pkg, info),
        ]);
    }

    /** Fullscreen image viewer for cover and screenshots in the Product Detail Drawer. */
    function openLightbox(urls, startIdx = 0) {
        if (!urls.length || typeof document === 'undefined' || !document.body) return;
        let idx = Math.max(0, Math.min(startIdx, urls.length - 1));
        const img = h('img', { className: 'mm-lightbox-img', attrs: { src: urls[idx], alt: '' } });
        const closeBox = () => {
            if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('keydown', onKey);
            overlay.remove();
        };
        const step = (delta) => {
            idx = (idx + delta + urls.length) % urls.length;
            img.src = urls[idx];
        };
        const onKey = (e) => {
            if (e.key === 'Escape') closeBox();
            else if (urls.length > 1 && e.key === 'ArrowLeft') step(-1);
            else if (urls.length > 1 && e.key === 'ArrowRight') step(1);
        };
        const closeBtn = h('button', {
            className: 'mm-lightbox-close',
            icon: STORE_GLYPHS.close,
            title: t('store_detail_lightbox_close'),
            on: { click: (e) => { e.stopPropagation(); closeBox(); } },
        });
        const navBtns = urls.length > 1 ? [
            h('button', {
                className: 'mm-lightbox-nav mm-lightbox-prev',
                icon: STORE_GLYPHS.chevronLeft,
                title: t('store_detail_prev'),
                on: { click: (e) => { e.stopPropagation(); step(-1); } },
            }),
            h('button', {
                className: 'mm-lightbox-nav mm-lightbox-next',
                icon: STORE_GLYPHS.chevronRight,
                title: t('store_detail_next'),
                on: { click: (e) => { e.stopPropagation(); step(1); } },
            }),
        ] : [];
        const overlay = h('div', {
            className: 'mm-lightbox',
            on: { click: (e) => { if (e.target === overlay) closeBox(); } },
        }, [img, closeBtn, ...navBtns]);
        document.body.append(overlay);
        if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('keydown', onKey);
    }

    /** Finds a package by exact ID or case-insensitive name and opens its detail drawer. */
    function selectPackage(pkgIdOrName) {
        if (!pkgIdOrName) return;
        const query = String(pkgIdOrName).trim().toLowerCase();
        const found = state.pkgMap.get(pkgIdOrName)
            || state.packages.find((p) => p.id.toLowerCase() === query || String(p.name || '').toLowerCase() === query);
        if (!found) {
            state.pendingOpenQuery = pkgIdOrName;
            return;
        }
        state.pendingOpenQuery = null;
        state.selectedId = found.id;
        renderCards();
        renderDetailDrawer();
    }

    function closeDetailDrawer() {
        state.selectedId = null;
        detailDrawer.classList.add('mm-hidden');
        splitResizer.classList.add('mm-hidden');
        detailDrawer.innerHTML = '';
        renderCards();
    }

    function createRelationChips(ids, toneResolver) {
        return h('div', { className: 'mm-detail-chips' }, ids.map((id) => {
            const target = state.pkgMap.get(id);
            const label = target ? target.name : id;
            const tone = toneResolver(id, target);
            const cls = `mm-detail-chip${tone ? ` mm-detail-chip-${tone}` : ''}`;
            return h('button', {
                className: cls,
                text: label,
                title: label,
                on: { click: () => { if (target) selectPackage(target.id); } },
            });
        }));
    }

    function buildDetailCover(pkg, repoUrl, allMediaUrls) {
        const coverRel = pkg.media && pkg.media.cover;
        const coverUrl = coverRel ? resolveMediaUrl(repoUrl, coverRel) : '';
        if (coverUrl) {
            const img = h('img', {
                attrs: { src: coverUrl, alt: pkg.name },
                on: { click: () => openLightbox(allMediaUrls, 0) },
            });
            return h('div', { className: 'mm-detail-cover' }, [img]);
        }
        return h('div', { className: 'mm-detail-cover' }, [
            h('div', { className: 'mm-detail-cover-placeholder' }, [
                h('span', { icon: resolveModIcon(pkg, client, paths) }),
                pkg.category ? h('span', { className: 'mm-detail-cover-cat', text: categoryLabel(pkg.category) }) : null,
            ]),
        ]);
    }

    function getPackageConfigState(pkg) {
        const cfg = configApi && typeof configApi.getConfig === 'function' ? (configApi.getConfig() || {}) : {};
        const activeDir = client.detectActiveVersionDir(paths.mods);
        const codeFiles = client.filterFilesForPlatform(pkg)
            .filter((f) => /\.(js|css)$/i.test(f.path))
            .map((f) => client.resolveLogicalPath(f.path, activeDir));
        if (!codeFiles.length) return null;
        const enabled = codeFiles.filter((rel) => cfg[rel] !== false).length;
        if (enabled === codeFiles.length) return 'enabled';
        if (enabled === 0) return 'disabled';
        return 'partial';
    }

    function resolvePackageInstallPath(pkg) {
        const activeDir = client.detectActiveVersionDir(paths.mods);
        if (pkg.installRoot) return client.resolveLogicalPath(pkg.installRoot, activeDir);
        const first = (pkg.files || []).find((f) => f && f.path && !String(f.path).startsWith('@localization/'));
        return first ? client.resolveLogicalPath(first.path, activeDir) : '';
    }

    function buildDetailRelations(pkg) {
        const reqs = resolver.getRequiredIds(pkg);
        const recs = Array.isArray(pkg.recommends) ? pkg.recommends : [];
        const usedBy = state.packages
            .filter((p) => p.id !== pkg.id && resolver.getRequiredIds(p).includes(pkg.id))
            .map((p) => p.id);
        const conflicts = resolver.getConflictIds(pkg);
        if (!reqs.length && !recs.length && !usedBy.length && !conflicts.length) return null;

        const blocks = [];
        if (reqs.length) {
            blocks.push(h('div', { className: 'mm-detail-section' }, [
                h('div', { className: 'mm-detail-sec-title', text: t('store_lbl_requires') }),
                createRelationChips(reqs, (id) => (resolver.isInstalledStatus(state.statusMap.get(id)) ? 'ok' : 'warn')),
            ]));
        }
        if (recs.length) {
            blocks.push(h('div', { className: 'mm-detail-section' }, [
                h('div', { className: 'mm-detail-sec-title', text: t('store_detail_recommends') }),
                createRelationChips(recs, (id) => (resolver.isInstalledStatus(state.statusMap.get(id)) ? 'ok' : '')),
            ]));
        }
        if (usedBy.length) {
            blocks.push(h('div', { className: 'mm-detail-section' }, [
                h('div', { className: 'mm-detail-sec-title', text: `${t('store_detail_used_by')} (${usedBy.length})` }),
                createRelationChips(usedBy, (id) => (resolver.isInstalledStatus(state.statusMap.get(id)) ? 'ok' : '')),
            ]));
        }
        if (conflicts.length) {
            blocks.push(h('div', { className: 'mm-detail-section' }, [
                h('div', { className: 'mm-detail-sec-title', text: t('store_lbl_conflicts') }),
                createRelationChips(conflicts, () => 'danger'),
            ]));
        }
        return h('div', { className: 'mm-detail-section' }, [
            h('div', { className: 'mm-detail-sec-title', text: t('store_detail_deps') }),
            ...blocks,
        ]);
    }

    function buildDetailFilesFold(pkg, info) {
        const activeDir = client.detectActiveVersionDir(paths.mods);
        const files = client.filterFilesForPlatform(pkg);
        const disabledSet = new Set((pkg.disabledFiles || []).map((p) => client.resolveLogicalPath(p, activeDir).toLowerCase()));
        const modSet = new Set(((info && info.modifiedFiles) || []).map((p) => String(p).toLowerCase()));
        const rows = files.map((f) => {
            const rel = client.resolveLogicalPath(f.path, activeDir);
            const tags = [];
            if (disabledSet.has(rel.toLowerCase())) tags.push(h('span', { className: 'mm-file-tag', text: t('store_tag_disabled') }));
            if (f.os) tags.push(h('span', { className: 'mm-file-tag', text: Array.isArray(f.os) ? f.os.join('/') : String(f.os) }));
            if (modSet.has(rel.toLowerCase()) || modSet.has(String(f.path).toLowerCase())) {
                tags.push(h('span', { className: 'mm-file-tag mm-file-tag-warn', text: t('store_tag_modified') }));
            }
            return h('div', { className: 'mm-detail-file-row' }, [
                h('span', { className: 'mm-detail-file-path', text: rel, title: rel }),
                ...tags,
                h('span', { className: 'mm-detail-file-size', text: formatBytes(f.size || 0) }),
            ]);
        });
        return h('details', { className: 'mm-detail-fold' }, [
            h('summary', { className: 'mm-detail-fold-sum', text: tf('store_detail_files_list', { n: files.length }) }),
            h('div', { className: 'mm-detail-file-list' }, rows),
        ]);
    }

    function confirmClearPackageCache(pkg, diskData) {
        if (state.busy || !modOps || typeof modOps.remove !== 'function') return;
        const cachePaths = (diskData.cacheItems || [])
            .filter((it) => it.bytes > 0 && it.absPath)
            .map((it) => it.absPath);
        if (!cachePaths.length) return;
        showDialog(
            t('store_dlg_clear_cache_title'),
            [tf('store_dlg_clear_cache_text', { name: pkg.name, size: formatBytes(diskData.cacheBytes) }), t('msg_backup_note')],
            [cancelButton(), {
                label: t('store_act_clear_cache'),
                danger: true,
                action: () => {
                    try {
                        modOps.remove('reset', cachePaths);
                        toast(t('msg_cache_cleared'), 'success');
                        renderDetailDrawer();
                    } catch (err) {
                        toast(`${t('err_operation')} ${err.message}`, 'error');
                    }
                },
            }]
        );
    }

    function createClearCacheBtn(pkg, diskData) {
        const btn = h('button', {
            className: 'pcmc-btn mm-store-btn mm-clear-cache-btn',
            icon: ICONS.trash,
            title: t('store_act_clear_cache'),
            attrs: { 'data-clear-cache': pkg.id },
            on: { click: () => confirmClearPackageCache(pkg, diskData) },
        }, [h('span', { text: t('store_act_clear_cache') })]);
        btn.disabled = state.busy;
        return btn;
    }

    function buildDetailChangelogFold(pkg) {
        if (!pkg || !pkg.changelog) return null;
        const nodes = buildChangelogNodes(pkg.changelog);
        if (!nodes.length) return null;
        return h('details', { className: 'mm-detail-fold mm-detail-changelog-fold', attrs: { 'data-changelog-fold': pkg.id } }, [
            h('summary', { className: 'mm-detail-fold-sum', text: t('store_detail_changelog') }),
            h('div', { className: 'mm-changelog-body' }, nodes),
        ]);
    }

    function buildDetailDataFold(pkg, diskData) {
        const totalItems = diskData.cacheItems.length + diskData.storageItems.length + diskData.lsKeys.length;
        const sumSize = diskData.cacheBytes + diskData.storageBytes;
        const summaryLabel = sumSize > 0
            ? `${t('store_detail_data_title')} (${formatBytes(sumSize)})`
            : t('store_detail_data_title');
        if (!totalItems) {
            return h('details', { className: 'mm-detail-fold' }, [
                h('summary', { className: 'mm-detail-fold-sum', text: summaryLabel }),
                h('div', { className: 'mm-detail-data-empty', text: t('store_detail_data_empty') }),
            ]);
        }
        const groups = [];
        const addGroup = (titleKey, items, showBytes, actionNode = null) => {
            if (!items.length) return;
            const head = actionNode
                ? h('div', { className: 'mm-detail-data-head' }, [h('div', { className: 'mm-detail-sec-title', text: t(titleKey) }), actionNode])
                : h('div', { className: 'mm-detail-sec-title', text: t(titleKey) });
            groups.push(h('div', { className: 'mm-detail-data-group' }, [
                head,
                ...items.map((it) => h('div', { className: 'mm-detail-file-row' }, [
                    h('span', { className: 'mm-detail-file-path', text: showBytes ? it.name : it, title: showBytes ? it.name : it }),
                    showBytes ? h('span', { className: 'mm-detail-file-size', text: formatBytes(it.bytes) }) : null,
                ])),
            ]));
        };
        const clearBtn = diskData.cacheBytes > 0 ? createClearCacheBtn(pkg, diskData) : null;
        addGroup('store_detail_data_cache', diskData.cacheItems, true, clearBtn);
        addGroup('store_detail_data_storage', diskData.storageItems, true);
        addGroup('store_detail_data_ls', diskData.lsKeys, false);
        return h('details', { className: 'mm-detail-fold' }, [
            h('summary', { className: 'mm-detail-fold-sum', text: summaryLabel }),
            h('div', { className: 'mm-detail-file-list' }, groups),
        ]);
    }

    function renderDetailDrawer() {
        const pkg = state.selectedId ? state.pkgMap.get(state.selectedId) : null;
        if (!pkg) {
            detailDrawer.classList.add('mm-hidden');
            splitResizer.classList.add('mm-hidden');
            detailDrawer.innerHTML = '';
            return;
        }
        const info = state.statusMap.get(pkg.id);
        const repoUrl = pkg._repoUrl || state.storeState.repoUrl;
        const shotUrls = (pkg.media && Array.isArray(pkg.media.screenshots) ? pkg.media.screenshots : [])
            .map((rel) => resolveMediaUrl(repoUrl, rel))
            .filter(Boolean);
        const coverUrl = pkg.media && pkg.media.cover ? resolveMediaUrl(repoUrl, pkg.media.cover) : '';
        const allMediaUrls = [coverUrl, ...shotUrls].filter(Boolean);

        const header = h('div', { className: 'mm-detail-head' }, [
            h('div', { className: 'mm-tile-icon' }, [
                h('span', { className: 'mm-tile-glyph', icon: resolveModIcon(pkg, client, paths) }),
            ]),
            h('div', { className: 'mm-detail-head-text' }, [
                h('div', { className: 'mm-detail-title', text: pkg.name, title: pkg.name }),
                h('div', { className: 'mm-detail-sub', text: `${formatVersionText(pkg, info)} · ${pkg.author || 'Community'}` }),
            ]),
            h('button', {
                className: 'pcmc-icon-btn mm-tile-icon-btn',
                icon: STORE_GLYPHS.close,
                title: t('store_detail_close'),
                on: { click: closeDetailDrawer },
            }),
        ]);

        const bodyItems = [
            buildDetailCover(pkg, repoUrl, allMediaUrls),
            h('div', { className: 'mm-detail-actions' }, [createTileActions(pkg, info)]),
        ];

        if (info && info.status === 'update_available' && pkg.changelog) {
            const previewNodes = buildChangelogNodes(pkg.changelog, { maxLines: 14 });
            if (previewNodes.length) {
                bodyItems.push(h('div', { className: 'mm-detail-whats-new', attrs: { 'data-whats-new': pkg.id } }, [
                    h('div', { className: 'mm-detail-whats-new-head' }, [
                        h('span', { icon: STORE_GLYPHS.upload }),
                        h('span', { text: `${t('store_dlg_whats_new')} (${formatVersionText(pkg, info)})` }),
                    ]),
                    h('div', { className: 'mm-detail-whats-new-body' }, previewNodes),
                ]));
            }
        }

        const missingDeps = resolver.isInstalledStatus(info)
            ? resolver.getMissingRequiredIds(pkg, state.statusMap)
            : [];
        if (missingDeps.length) {
            const repairBtn = h('button', {
                className: 'pcmc-btn pcmc-btn-primary mm-store-btn',
                icon: STORE_GLYPHS.download,
                on: { click: () => confirmInstallMissingDeps(pkg, missingDeps) },
            }, [h('span', { text: tf('store_dep_broken_action', { n: missingDeps.length }) })]);
            repairBtn.disabled = state.busy;
            const missingNames = missingDeps.map((id) => (state.pkgMap.get(id) ? state.pkgMap.get(id).name : id));
            bodyItems.push(createDepCallout('warn', t('store_dep_broken_title'), t('store_dep_auto_note'), missingNames, repairBtn));
        }

        if (pkg._shadowedBy && pkg._shadowedBy.length) {
            const items = pkg._shadowedBy.map((c) => `${c.shadowedRepo} (v${c.shadowedVersion})`);
            bodyItems.push(createDepCallout('warn', t('store_repo_shadow_title'), t('store_repo_shadow_note'), items));
        }

        if (shotUrls.length) {
            const offset = coverUrl ? 1 : 0;
            const strip = h('div', { className: 'mm-detail-shots' }, shotUrls.map((url, idx) => h('button', {
                className: 'mm-detail-shot',
                on: { click: () => openLightbox(allMediaUrls, idx + offset) },
            }, [h('img', { attrs: { src: url, alt: `${pkg.name} ${idx + 1}` } })])));
            bodyItems.push(h('div', { className: 'mm-detail-section' }, [
                h('div', { className: 'mm-detail-sec-title', text: t('store_detail_screenshots') }),
                strip,
            ]));
        }

        const richHtml = resolveLongDescriptionHtml(pkg, currentLang(), client, paths);
        const descBox = h('div', { className: 'mm-detail-rich' });
        if (richHtml) {
            descBox.innerHTML = richHtml;
        } else {
            descBox.textContent = pickDescription(pkg, currentLang()) || pkg._localRel || t('store_detail_no_desc');
        }
        bodyItems.push(h('div', { className: 'mm-detail-section' }, [
            h('div', { className: 'mm-detail-sec-title', text: t('store_detail_about') }),
            descBox,
        ]));

        const relSection = buildDetailRelations(pkg);
        if (relSection) bodyItems.push(relSection);

        const fileCount = client.filterFilesForPlatform(pkg).length;
        const sizeLabel = (pkg.bundle && pkg.bundle.size && pkg.bundle.size < (pkg.totalSize || 0))
            ? `${formatBytes(pkg.totalSize || 0)} (${formatBytes(pkg.bundle.size)} zip)`
            : formatBytes(pkg.totalSize || 0);
        const diskData = measurePackageDiskData(pkg, paths);
        const installPath = pkg._localOnly ? pkg._localRel : resolvePackageInstallPath(pkg);
        const cfgState = resolver.isInstalledStatus(info) ? getPackageConfigState(pkg) : null;
        const trustEntry = repoTrustMap.get(repoUrl);
        const sourceLabel = pkg._localOnly
            ? t('store_status_local_only')
            : (pkg._repoName || (trustEntry && trustEntry.ok ? t('store_trust_official') : repoUrl || 'PCMC Store'));
        const catTypeLabel = pkg._localOnly ? t('store_cat_local') : formatCategoryKind(pkg);

        const cacheValueNode = diskData.cacheBytes > 0
            ? h('span', { className: 'mm-detail-meta-v mm-detail-cache-val' }, [
                h('span', { text: formatBytes(diskData.cacheBytes) }),
                createClearCacheBtn(pkg, diskData),
            ])
            : formatBytes(diskData.cacheBytes);

        const metaPairs = [
            [t('store_detail_id'), pkg.id],
            [t('store_detail_category'), catTypeLabel],
            [t('store_detail_author'), pkg.author || 'Community'],
            [t('store_detail_version'), formatVersionText(pkg, info)],
            [t('store_detail_source'), sourceLabel],
            installPath ? [t('store_detail_path'), installPath] : null,
            cfgState ? [t('store_detail_config_state'), t(`store_cfg_${cfgState}`)] : null,
            [t('store_detail_ghost'), t(pkg.ghost ? 'store_detail_ghost_yes' : 'store_detail_ghost_no')],
            [t('store_detail_files'), String(fileCount)],
            [t('store_detail_size'), sizeLabel],
            [t('store_detail_cache_size'), cacheValueNode],
            diskData.storageItems.length ? [t('store_detail_storage_size'), formatBytes(diskData.storageBytes)] : null,
        ].filter(Boolean);

        bodyItems.push(h('div', { className: 'mm-detail-section' }, [
            h('div', { className: 'mm-detail-sec-title', text: t('store_detail_info') }),
            h('div', { className: 'mm-detail-meta-grid' }, metaPairs.flatMap(([k, v]) => [
                h('span', { className: 'mm-detail-meta-k', text: k }),
                typeof v === 'string' ? h('span', { className: 'mm-detail-meta-v', text: v, title: v }) : v,
            ])),
        ]));
        const changelogFold = buildDetailChangelogFold(pkg);
        if (changelogFold) bodyItems.push(changelogFold);
        bodyItems.push(buildDetailFilesFold(pkg, info));
        bodyItems.push(buildDetailDataFold(pkg, diskData));

        detailDrawer.innerHTML = '';
        detailDrawer.classList.remove('mm-hidden');
        splitResizer.classList.remove('mm-hidden');
        applyDrawerWidth(state.detailWidth);
        detailDrawer.append(header, h('div', { className: 'pcmc-scroll-area mm-detail-body' }, bodyItems));
    }

    function matchesStatusFilter(info) {
        if (state.statusFilter === 'all') return true;
        if (state.statusFilter === 'updates') return info.status === 'update_available';
        if (state.statusFilter === 'installed') return resolver.isInstalledStatus(info);
        if (state.statusFilter === 'available') return info.status === 'not_installed';
        return true;
    }

    function packageOrderTier(pkg) {
        if (pkg._localOnly) return 3;
        if (isSystemPackage(pkg)) return 0;
        const info = state.statusMap.get(pkg.id);
        if (info && info.pinned) return 1;
        return 2;
    }

    function toggleTableSort(colKey) {
        if (state.sortBy !== colKey) {
            state.sortBy = colKey;
            state.sortDir = 'asc';
        } else if (state.sortDir === 'asc') {
            state.sortDir = 'desc';
        } else {
            state.sortBy = 'default';
            state.sortDir = 'asc';
        }
        renderCards();
    }

    function comparePackagesBySort(a, b) {
        if (state.viewMode !== 'list' || state.sortBy === 'default') {
            return packageOrderTier(a) - packageOrderTier(b);
        }
        const dir = state.sortDir === 'desc' ? -1 : 1;
        const col = state.sortBy;
        let cmp = 0;
        if (col === 'name') cmp = String(a.name || '').localeCompare(String(b.name || ''));
        else if (col === 'category') cmp = String(a.category || '').localeCompare(String(b.category || ''));
        else if (col === 'author') cmp = String(a.author || '').localeCompare(String(b.author || ''));
        else if (col === 'version') cmp = client.compareVersions ? client.compareVersions(a.version, b.version) : String(a.version || '').localeCompare(String(b.version || ''));
        else if (col === 'status') cmp = String((state.statusMap.get(a.id) || {}).status || '').localeCompare(String((state.statusMap.get(b.id) || {}).status || ''));
        else if (col === 'size') cmp = (a.totalSize || 0) - (b.totalSize || 0);
        return cmp !== 0 ? cmp * dir : String(a.name || '').localeCompare(String(b.name || ''));
    }

    function createTableHeader() {
        const cols = [
            { key: 'name', label: 'store_col_mod', cls: 'mm-tbl-mod' },
            { key: 'category', label: 'store_col_category', cls: 'mm-tbl-cat' },
            { key: 'author', label: 'store_col_author', cls: 'mm-tbl-author' },
            { key: 'version', label: 'store_col_version', cls: 'mm-tbl-ver' },
            { key: 'status', label: 'store_col_status', cls: 'mm-tbl-status' },
            { key: 'size', label: 'store_col_size', cls: 'mm-tbl-size' },
            { key: null, label: 'store_col_actions', cls: 'mm-tbl-actions' },
        ];
        return h('div', { className: 'mm-table-head' }, cols.map((c) => {
            if (!c.key) return h('div', { className: `mm-table-th ${c.cls}`, text: t(c.label) });
            const active = state.sortBy === c.key;
            const icon = active ? (state.sortDir === 'desc' ? STORE_GLYPHS.sortDesc : STORE_GLYPHS.sortAsc) : null;
            return h('button', {
                className: `mm-table-th mm-table-th-sort ${c.cls}${active ? ' is-sorted' : ''}`,
                attrs: { 'data-sort-col': c.key },
                on: { click: () => toggleTableSort(c.key) },
            }, [
                h('span', { text: t(c.label) }),
                icon ? h('span', { className: 'mm-sort-icon', icon }) : null,
            ]);
        }));
    }

    function formatCategoryKind(pkg) {
        const cat = pkg.category || 'general';
        const kind = pkg.kind || 'mod';
        if (kind === 'mod' || cat === kind || cat === `${kind}s`) return cat;
        return `${cat} · ${kind}`;
    }

    function createPackageTableRow(pkg) {
        const info = state.statusMap.get(pkg.id);
        const st = statusMeta(info);
        const sysPkg = isSystemPackage(pkg);
        const desc = pickDescription(pkg, currentLang()) || (pkg._localOnly ? pkg._localRel : '') || '';
        const fileCount = client.filterFilesForPlatform(pkg).length;
        const sizeDisplay = (pkg.bundle && pkg.bundle.size && pkg.bundle.size < (pkg.totalSize || 0))
            ? formatBytes(pkg.bundle.size)
            : formatBytes(pkg.totalSize || 0);
        const cfgState = resolver.isInstalledStatus(info) ? getPackageConfigState(pkg) : null;
        const catText = pkg._localOnly ? t('store_cat_local') : formatCategoryKind(pkg);

        const rowCls = [
            'mm-store-card', 'mm-tile', 'mm-table-row', `mm-tile-${st.tone}`,
            sysPkg && 'mm-tile-core',
            pkg._localOnly && 'mm-tile-local',
            (!sysPkg && info.pinned) && 'mm-tile-pinned',
            state.selectedId === pkg.id && 'is-selected',
        ].filter(Boolean).join(' ');

        return h('div', {
            className: rowCls,
            attrs: { 'data-pkg-id': pkg.id },
            on: { click: () => selectPackage(pkg.id) },
        }, [
            h('div', { className: 'mm-tbl-cell mm-tbl-mod' }, [
                h('div', { className: 'mm-tile-icon' }, [
                    h('span', { className: 'mm-tile-glyph', icon: resolveModIcon(pkg, client, paths) }),
                ]),
                h('div', { className: 'mm-tbl-mod-text' }, [
                    h('div', { className: 'mm-tile-title', text: pkg.name, title: pkg.name }),
                    h('div', { className: 'mm-tile-desc', text: desc, title: desc }),
                ]),
                createIndicators(pkg, info),
            ]),
            h('div', { className: 'mm-tbl-cell mm-tbl-cat', text: catText, title: catText }),
            h('div', { className: 'mm-tbl-cell mm-tbl-author', text: pkg.author || 'Community', title: pkg.author || 'Community' }),
            h('div', { className: 'mm-tbl-cell mm-tbl-ver', text: formatVersionText(pkg, info) }),
            h('div', { className: 'mm-tbl-cell mm-tbl-status' }, [
                h('span', { className: `mm-tbl-pill mm-state-${st.tone}`, text: t(st.key), title: t(st.tipKey) }),
                cfgState ? h('span', { className: `mm-tbl-cfg mm-tbl-cfg-${cfgState}`, text: t(`store_cfg_${cfgState}`) }) : null,
            ]),
            h('div', { className: 'mm-tbl-cell mm-tbl-size', text: `${sizeDisplay} · ${fileCount} ${t('store_lbl_files')}` }),
            h('div', { className: 'mm-tbl-cell mm-tbl-actions' }, [createTileActions(pkg, info)]),
        ]);
    }

    function filterPackages({ includeHidden = false } = {}) {
        return state.packages
            .filter((pkg) => {
                if (!includeHidden && isCategoryHidden(pkgCategory(pkg))) return false;
                if (state.category !== 'all' && pkgCategory(pkg) !== state.category) return false;
                if (!matchesStatusFilter(state.statusMap.get(pkg.id))) return false;
                if (!state.search) return true;
                const hay = `${pkg.name} ${pkg.id} ${pkg.author || ''} ${pkg.category || ''} ${pkg.kind || ''} ${pkg._localRel || ''} ${pickDescription(pkg, currentLang())}`.toLowerCase();
                return hay.includes(state.search);
            })
            .sort(comparePackagesBySort);
    }

    function renderEmptyWithReset(message) {
        const showBtn = h('button', {
            className: 'pcmc-btn pcmc-btn-primary mm-store-btn',
            text: t('store_cats_show_all'),
            on: { click: showAllCategories },
        });
        gridEl.append(h('div', { className: 'mm-store-empty' }, [
            h('div', { text: message }),
            h('div', { className: 'mm-empty-actions' }, [showBtn]),
        ]));
    }

    function createLocalSectionHeader(count) {
        return h('div', { className: 'mm-store-section-head', attrs: { 'data-local-section': '1' } }, [
            h('span', { text: t('store_cat_local') }),
            h('span', { className: 'mm-store-section-count', text: String(count) }),
        ]);
    }

    function renderCards() {
        gridEl.innerHTML = '';
        if (state.loading) {
            gridEl.append(h('div', { className: 'mm-store-empty', text: t('store_msg_loading') }));
            return;
        }
        if (state.error && !state.packages.length) {
            gridEl.append(h('div', { className: 'mm-store-empty mm-store-error', text: state.error }));
            return;
        }
        if (!state.packages.length) {
            gridEl.append(h('div', { className: 'mm-store-empty', text: t('store_msg_empty') }));
            return;
        }
        const visible = filterPackages();
        if (!visible.length) {
            const allCatsHidden = state.packages.every((p) => isCategoryHidden(pkgCategory(p)));
            if (allCatsHidden) {
                renderEmptyWithReset(t('store_msg_all_cats_hidden'));
                return;
            }
            if (state.hiddenCategories.size > 0) {
                const hiddenMatches = filterPackages({ includeHidden: true }).length;
                if (hiddenMatches > 0) {
                    renderEmptyWithReset(tf('store_msg_found_in_hidden', { n: hiddenMatches }));
                    return;
                }
            }
            gridEl.append(h('div', { className: 'mm-store-empty', text: t('store_msg_no_match') }));
            return;
        }

        const localCount = visible.filter((p) => p._localOnly).length;
        const appendItem = state.viewMode === 'list' ? createPackageTableRow : createPackageTile;
        if (state.viewMode === 'list') gridEl.append(createTableHeader());

        let localHeaderAdded = false;
        visible.forEach((pkg) => {
            if (pkg._localOnly && !localHeaderAdded && localCount > 0) {
                gridEl.append(createLocalSectionHeader(localCount));
                localHeaderAdded = true;
            }
            gridEl.append(appendItem(pkg));
        });
    }

    async function loadRegistries() {
        if (state.busy) return;
        state.loading = true;
        state.error = null;
        updateStatusLine(t('store_msg_loading'));
        renderCards();

        try {
            const res = await client.fetchAllRegistries(state.storeState.repositories, {
                cachedRevokedRepos: state.storeState.cachedRevokedRepos || [],
                lastOfficialGeneratedAt: state.storeState.lastOfficialGeneratedAt || null,
            });
            repoTrustMap.clear();
            (res.loadedRepos || []).forEach((r) => repoTrustMap.set(r.url, { ok: true, trust: r.trust }));
            (res.errors || []).forEach((e) => repoTrustMap.set(e.repo.url, { ok: false, trustStatus: e.trustStatus, error: e.error }));

            state.repoPackages = res.packages;
            state.officialDefaults = res.officialDefaults || null;
            if (typeof onCatalogLoaded === 'function' && Array.isArray(res.packages)) onCatalogLoaded(res.packages);
            state.storeState = client.loadStoreState(stateFile);
            if ((res.loadedRepos || []).some((r) => r.isPrimary)) {
                if (Array.isArray(res.revokedRepos)) state.storeState.cachedRevokedRepos = res.revokedRepos;
                if (res.lastOfficialGeneratedAt) state.storeState.lastOfficialGeneratedAt = res.lastOfficialGeneratedAt;
                if (typeof client.saveStoreState === 'function') {
                    state.storeState = client.saveStoreState(stateFile, state.storeState);
                }
            }
            recomputeStatuses();
            populateCategories(state.packages);
            syncSettingsBtnState();
            if (state.showRepos) renderReposPanel();

            state.loading = false;
            if (!res.loadedRepos.length && res.errors.length) {
                state.error = `${t('store_err_connect')}\n${res.errors.map((e) => `${e.repo.url}: ${e.error}`).join('\n')}`;
                updateStatusLine(t('store_err_connect'), true);
            } else {
                const label = res.loadedRepos.map((r) => r.repositoryName).join(', ');
                const errSuffix = res.errors.length ? ` (${tf('store_err_partial_repos', { n: res.errors.length })})` : '';
                const conflictCount = (res.repoConflicts || []).length;
                const conflictSuffix = conflictCount ? ` · ${tf('store_warn_repo_conflicts', { n: conflictCount })}` : '';
                updateStatusLine(`${tf('store_status_loaded', { name: label, n: state.packages.length })}${errSuffix}${conflictSuffix}`, res.errors.length > 0 || conflictCount > 0);
            }
        } catch (err) {
            state.loading = false;
            state.repoPackages = [];
            state.packages = [];
            state.error = `${t('store_err_connect')}\n${err.message}`;
            updateStatusLine(t('store_err_connect'), true);
        } finally {
            state.loading = false;
            if (state.pendingOpenQuery) selectPackage(state.pendingOpenQuery);
            else {
                renderCards();
                renderDetailDrawer();
            }
        }
    }

    const reposToggleBtn = h('button', {
        className: 'pcmc-icon-btn mm-tile-icon-btn mm-store-settings-btn',
        icon: STORE_GLYPHS.settings,
        title: t('store_btn_settings'),
        attrs: { 'data-store-settings': '1' },
        on: {
            click: () => {
                state.showRepos = !state.showRepos;
                reposToggleBtn.classList.toggle('is-active', state.showRepos);
                reposPanel.classList.toggle('mm-hidden', !state.showRepos);
                if (state.showRepos) renderReposPanel();
            },
        },
    });

    syncSettingsBtnState = () => {
        const hiddenCount = state.hiddenCategories.size;
        reposToggleBtn.classList.toggle('has-hidden', hiddenCount > 0);
        reposToggleBtn.title = hiddenCount > 0
            ? `${t('store_btn_settings')} (${tf('store_status_hidden_cats', { n: hiddenCount })})`
            : t('store_btn_settings');
    };
    syncSettingsBtnState();

    const refreshBtn = h('button', {
        className: 'pcmc-icon-btn mm-tile-icon-btn',
        icon: ICONS.refresh,
        title: t('store_tip_refresh'),
        on: { click: loadRegistries },
    });

    const searchWrap = h('div', { className: 'mm-search-wrap' }, [
        h('span', { className: 'mm-search-icon', icon: STORE_GLYPHS.search }),
        searchInput,
    ]);

    const viewBtns = {};
    const setViewMode = (mode) => {
        if (!VIEW_MODES.includes(mode)) return;
        state.viewMode = mode;
        saveViewMode(mode);
        VIEW_MODES.forEach((m) => {
            gridEl.classList.toggle(`mm-view-${m}`, m === mode);
            if (viewBtns[m]) viewBtns[m].classList.toggle('is-active', m === mode);
        });
        renderCards();
    };
    const mkViewBtn = (mode, iconSvg, tipKey) => {
        const btn = h('button', {
            className: `pcmc-icon-btn mm-view-btn${state.viewMode === mode ? ' is-active' : ''}`,
            icon: iconSvg,
            title: t(tipKey),
            attrs: { 'data-view-mode': mode },
            on: { click: () => setViewMode(mode) },
        });
        viewBtns[mode] = btn;
        return btn;
    };
    const viewSwitch = h('div', { className: 'mm-view-switch' }, [
        mkViewBtn('grid', STORE_GLYPHS.viewGrid, 'store_view_grid'),
        mkViewBtn('gallery', STORE_GLYPHS.viewGallery, 'store_view_gallery'),
        mkViewBtn('list', STORE_GLYPHS.viewList, 'store_view_list'),
    ]);

    const controlsBar = h('div', { className: 'mm-store-bar' }, [
        searchWrap,
        srvStatusPill,
        categorySelect,
        statusSelect,
        installAllBtn,
        updateVisibleBtn,
        updateAllBtn,
        viewSwitch,
        reposToggleBtn,
        refreshBtn,
    ]);

    if (typeof window !== 'undefined' && window.PCMC_UI && typeof window.PCMC_UI.convertSelect === 'function') {
        try {
            window.PCMC_UI.convertSelect(categorySelect);
            window.PCMC_UI.convertSelect(statusSelect);
        } catch (e) {}
    }

    root.append(controlsBar, reposPanel, progressWrap, workspaceEl);
    loadRegistries();
    return {
        element: root,
        refresh: loadRegistries,
        openPackage: selectPackage,
        getSelectedId: () => state.selectedId,
        setViewMode,
        getViewMode: () => state.viewMode,
        getHiddenCategories: () => [...state.hiddenCategories],
        setCategoryHidden,
        showAllCategories,
        hideAllCategories,
    };
}

module.exports = { createStoreView, resolveModIcon, normalizeModSvg, sanitizeInfoHtml, resolveMediaUrl, measurePackageDiskData, FALLBACK_MOD_ICONS };
