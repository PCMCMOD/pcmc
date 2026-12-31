/**
 * Command Hub — Command Ecosystem & Presets Manager
 * @version 1.3.2
 *
 * Window with all Plasticity / PCMC commands, presets, favorites and shortcut editing.
 * Depends on (optional): _PCMC_Commands_core.js, _PCMC_UI_Core.js, PCMC_IconManager.
 * Exposes: window.CommandHub, window.PCMC_Keymap.
 */
(function () {
    'use strict';

    // ══════════════════════════════════════════════════════════════
    // 1. API, GUARD & CONSTANTS
    // ══════════════════════════════════════════════════════════════
    const api = window.__plasticity_mods_api;
    if (!api) return;
    // Guard before any global side effects, so a second copy of the file defines nothing.
    if (window.__cmdhub_loaded) return;
    window.__cmdhub_loaded = true;

    const VERSION = '1.3.2';
    const MOD_NAME = 'CommandHub';
    const LOG = `[PCMC] [${MOD_NAME}]`;
    const fs = api.fs;
    const path = api.path;
    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';

    const STORAGE = {
        presets: 'command_hub_presets',
        favsPinned: 'cmdhub_favs_pinned',
        favsLayout: 'cmdhub_favs_toolbar_layout',
        knownCommands: 'pcmc_known_commands'
    };
    const DEFAULT_CONTEXT = 'body:not([gizmo])';
    const ROW_HEIGHT = { header: 28, cmd: 30, preset: 26 };
    const PICKER_ROW_HEIGHT = 28;
    const RENDER_BUFFER = 5;
    const SEARCH_DEBOUNCE_MS = 150;
    const PCMC_PREFIX_RE = /^(command:)?pcmc-mod:/;
    const MACRO_PREFIX_RE = /^(command:)?macro:/;

    // ══════════════════════════════════════════════════════════════
    // 2. PURE UTILITIES
    // ══════════════════════════════════════════════════════════════
    const isPcmcCommand = (id) => PCMC_PREFIX_RE.test(id);
    const isMacroCommand = (id) => MACRO_PREFIX_RE.test(id);
    const titleCase = (slug) => slug.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

    function signedHash(str) {
        let hash = 0;
        // Same formula as v1.0 so macro badge and preset dot colors stay stable.
        for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
        return hash;
    }
    const hashCode = (str) => Math.abs(signedHash(str));
    const getPresetHue = (name) => ((signedHash(name) % 360) + 360) % 360;

    function debounce(fn, ms) {
        let timer = null;
        const wrapped = (...args) => {
            clearTimeout(timer);
            timer = setTimeout(() => fn(...args), ms);
        };
        wrapped.cancel = () => clearTimeout(timer);
        return wrapped;
    }

    /** Coalesces calls into one per animation frame (scroll handlers fire many times per frame). */
    function rafThrottle(fn) {
        let pending = false;
        return () => {
            if (pending) return;
            pending = true;
            requestAnimationFrame(() => { pending = false; fn(); });
        };
    }

    const isPointInRect = (e, rect, pad = 0) => (
        e.clientX >= rect.left - pad && e.clientX <= rect.right + pad &&
        e.clientY >= rect.top - pad && e.clientY <= rect.bottom + pad
    );

    /** Creates an element with optional class and text; text always goes through textContent. */
    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function toast(message, type) {
        if (window.PCMC_UI && window.PCMC_UI.showToast) window.PCMC_UI.showToast(message, type);
    }

    function storageGet(key) {
        try { return api.storage ? api.storage.get(key) : null; } catch (e) { return null; }
    }

    function storageSet(key, value) {
        try { if (api.storage) api.storage.set(key, value); } catch (e) { console.error(`${LOG} storage.set failed:`, key, e); }
    }

    function getEditor() {
        return window.__editor || (window.PCMC_Editor && window.PCMC_Editor._editor) || null;
    }

    function getCurrentLang() {
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        return localStorage.getItem('pls_boot_lang') || sysLang || 'en';
    }

    // ══════════════════════════════════════════════════════════════
    // 3. ICONS
    // ══════════════════════════════════════════════════════════════
    const svg = (size, body, attrs = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"') =>
        `<svg width="${size}" height="${size}" viewBox="0 0 24 24" ${attrs}>${body}</svg>`;

    const RAW_ICONS = {
        CommandHub: svg(24, '<circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/><path d="M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83"/>', 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'),
        execute: svg(12, '<path d="M8 5v14l11-7z"/>', 'fill="currentColor"'),
        trash: svg(12, '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'),
        menu_horizontal: svg(14, '<circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/><circle cx="5" cy="12" r="1.5"/>'),
        documentation: svg(14, '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>'),
        keyboard: svg(14, '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 8h.01M10 8h.01M14 8h.01M18 8h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M7 16h10"/>'),
        edit2: svg(14, '<path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/>'),
        undo: svg(14, '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>'),
        star: svg(14, '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'),
        pin: svg(14, '<path d="M9.5 14.5L3 21"/><path d="M5 9.5l9.2 9.2 1.7-1.7-.4-3.8 5.5-4.7-5.8-5.8-4.7 5.5-3.8-.4-1.7 1.7z"/>'),
        sort: svg(14, '<path d="M7 4v16"/><path d="M3 8l4-4 4 4"/><path d="M17 20V4"/><path d="M13 16l4 4 4-4"/>'),
        shortcutSort: svg(14, '<rect x="2" y="3" width="9" height="7" rx="1.5"/><path d="M5 6.5h3"/><path d="M15 5h7M15 9h5M2 14h20M2 18h14M2 22h9"/>')
    };

    const ICON_FILES = {
        execute: 'play.svg', CommandHub: 'CommandHub.svg', menu_horizontal: 'menu-horizontal.svg',
        documentation: 'documentation.svg', keyboard: 'keyboard.svg', edit2: 'Edit2.svg', undo: 'undo.svg',
        trash: 'trash.svg', star: 'star.svg', pin: 'pin.svg', sort: 'filter-saved.svg'
    };

    const ICONS = Object.fromEntries(Object.entries(RAW_ICONS).map(([key, raw]) => [
        key,
        window.PCMC_IconManager ? window.PCMC_IconManager.getIcon(ICON_FILES[key] || `${key}.svg`, modDir, raw) : raw
    ]));

    // ══════════════════════════════════════════════════════════════
    // 4. INTERNATIONALIZATION
    // ══════════════════════════════════════════════════════════════
    const langData = {
        title: 'Command Hub',
        lbl_commands: 'Commands',
        lbl_search: 'Search commands...',
        lbl_no_results: 'No commands found',
        lbl_execute: 'Execute',
        lbl_delete_preset: 'Delete preset',
        lbl_presets: 'presets',
        lbl_preset_deleted: 'Preset deleted',
        lbl_preset_applied: 'Preset applied',
        lbl_sort_presets: 'Sort: presets first',
        lbl_sort_categories: 'Group by category',
        lbl_sort_shortcuts: 'Group by shortcuts',
        lbl_pin_picker: 'Keep picker open after adding',
        lbl_unpin_picker: 'Close picker after adding',
        lbl_pin_favorites: 'Pin favorites as toolbar',
        lbl_unpin_favorites: 'Unpin favorites panel',
        lbl_favs_toolbar_name: 'Favorites',
        lbl_more_options: 'More options',
        lbl_doc: 'Documentation',
        lbl_assign_shortcut: 'Assign shortcut',
        lbl_change_shortcut: 'Change shortcut',
        lbl_remove_shortcut: 'Remove shortcut',
        lbl_unset_default: 'Unset default shortcut',
        lbl_reset_default: 'Reset to default',
        lbl_add_favorite: 'Add to favorites',
        lbl_remove_favorite: 'Remove from favorites',
        lbl_press_keys: 'Press desired shortcut...',
        lbl_esc_cancel: 'Press Escape to cancel',
        lbl_shortcut_taken: 'Already used by: {0}. Press the same keys again to replace.',
        lbl_shortcut_unsupported: 'Shortcut capture is not available in this Plasticity version',
        lbl_config_unreadable: 'Cannot read {0}: file left untouched',
        lbl_config_write_failed: 'Cannot write {0}',
        lbl_execute_failed: 'Command failed: {0}',
        lbl_select_command: 'Select Command',
        lbl_select_preset: 'Select Preset',
        lbl_cancel: 'Cancel',
        lbl_delete: 'Delete',
        lbl_shortcut_user: 'User shortcut',
        lbl_shortcut_default: 'Default shortcut',
        lbl_shortcut_original: 'Original shortcut: {0}',
        lbl_shortcut_original_disabled: 'Original shortcut {0} is disabled',
        lbl_conflict_ambiguous: 'Conflict: {0} uses the same keys, scope and priority; the winner depends on load order',
        lbl_conflict_shadowed: 'Never fires: always overridden by {0}',
        lbl_conflict_overridden: 'Replaced by your shortcut for {0}',
        lbl_conflict_overrides: 'Overrides {0} in the same scope',
        lbl_conflict_prefix: 'Fires with a delay: also starts a key sequence of {0}',
        cat_macro: 'Macros',
        cat_command: 'Modeling',
        cat_interface: 'Interface',
        cat_pcmc_mod: 'PCMC commands',
        cat_pcmc_windows: 'PCMC Mods',
        cat_pcmc_commands: 'PCMC commands',
        cat_pcmc_modifiers: 'Modifiers',
        cat_edit: 'Edit',
        cat_file: 'File',
        cat_viewport: 'Viewport',
        cat_view: 'View',
        cat_outliner: 'Outliner',
        cat_selection: 'Selection',
        cat_snaps: 'Snaps',
        cat_orbit: 'Orbit',
        cat_tab: 'Tab',
        cat_with_presets: 'Commands with presets',
        cat_other: 'Others',
        cat_plasticity_commands: 'Plasticity commands',
        cat_sc_conflict: 'Shortcut conflicts',
        cat_sc_warning: 'Overrides and delays',
        cat_sc_user: 'User shortcuts',
        cat_sc_default: 'Default shortcuts',
        cat_sc_unset: 'Disabled default shortcuts',
        cat_sc_none: 'Without shortcut'
    };

    function findTranslationFile(lang) {
        const baseDir = modDir || (api.env && api.env.mods);
        if (!baseDir) return null;
        const fileName = `${MOD_NAME}_lang_${lang}.json`;
        const modsDir = api.env && api.env.mods ? api.env.mods : '';
        return [
            path.join(baseDir, fileName),
            path.join(baseDir, 'localization', fileName),
            path.join(path.dirname(baseDir), 'localization', fileName),
            modsDir ? path.join(modsDir, 'localization', fileName) : null
        ].find(p => p && fs.existsSync(p)) || null;
    }

    function loadTranslations() {
        if (!fs || !path) return;
        const lang = getCurrentLang();
        if (lang === 'en') return;
        try {
            const file = findTranslationFile(lang);
            if (file) Object.assign(langData, JSON.parse(fs.readFileSync(file, 'utf-8')));
        } catch (e) { console.error(`${LOG} I18N error:`, e); }
    }
    loadTranslations();

    /**
     * Translates a key; "{0}", "{1}"... are replaced by extra arguments.
     * @param {string} key
     * @param {...string} args
     * @returns {string}
     */
    function t(key, ...args) {
        const text = langData[key] !== undefined ? langData[key] : key;
        return args.reduce((acc, arg, i) => acc.split(`{${i}}`).join(String(arg)), text);
    }

    // ══════════════════════════════════════════════════════════════
    // 5. PRESET STORAGE
    // ══════════════════════════════════════════════════════════════
    // Format: { "FILLET": { "Fillet 5cm G2": [...controls...] }, ... }
    function loadPresets() {
        const data = storageGet(STORAGE.presets);
        return (data && typeof data === 'object') ? data : {};
    }

    function notifyPresetsChanged(commandKey) {
        window.dispatchEvent(new CustomEvent('cmdhub:presets-updated', { detail: { command: commandKey } }));
    }

    function getPresetsForCommand(commandKey) {
        return loadPresets()[commandKey] || {};
    }

    function addPreset(commandKey, name, controlsData) {
        const presets = loadPresets();
        presets[commandKey] = Object.assign({}, presets[commandKey], { [name]: controlsData });
        storageSet(STORAGE.presets, presets);
        notifyPresetsChanged(commandKey);
    }

    function removePreset(commandKey, name) {
        const presets = loadPresets();
        if (!presets[commandKey]) return;
        delete presets[commandKey][name];
        if (Object.keys(presets[commandKey]).length === 0) delete presets[commandKey];
        storageSet(STORAGE.presets, presets);
        notifyPresetsChanged(commandKey);
    }

    const presetCount = (presets) => Object.keys(presets || {}).length;

    /** Presets keep insertion order by `_ts` when both have it, otherwise alphabetical. */
    function sortPresetEntries(presets) {
        return Object.entries(presets || {}).sort((a, b) => {
            const tsA = (a[1] && a[1]._ts) || 0;
            const tsB = (b[1] && b[1]._ts) || 0;
            return (tsA && tsB) ? tsA - tsB : a[0].localeCompare(b[0]);
        });
    }

    // ══════════════════════════════════════════════════════════════
    // 6. CONFIG FILES (JSONC parsing, atomic writes, rotating backups)
    // ══════════════════════════════════════════════════════════════
    function safeRequire(name) {
        try { return api.require ? api.require(name) : null; } catch (e) { return null; }
    }
    const os = safeRequire('os');
    const userHome = (os && typeof os.homedir === 'function')
        ? os.homedir()
        : (api.process?.env?.USERPROFILE || api.process?.env?.HOME || '');
    // Without a home dir the paths would resolve against cwd (Plasticity install dir), so config IO is disabled.
    const CONFIG_DIR = userHome ? path.join(userHome, '.plasticity', 'config', 'v2') : null;
    const KEYMAP_PATH = CONFIG_DIR ? path.join(CONFIG_DIR, 'keymap.json') : null;
    const SETTINGS_PATH = CONFIG_DIR ? path.join(CONFIG_DIR, 'settings.json') : null;
    const BACKUP_DIR = CONFIG_DIR ? path.join(CONFIG_DIR, 'pcmc-backups') : null;
    const MAX_BACKUPS_PER_FILE = 10;
    const CONFIG_RECHECK_MS = 1000;

    const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

    /**
     * Minimal JSON5 reader (Plasticity writes keymap/settings as JSON5: unquoted keys, single quotes,
     * comments, trailing commas). Parses without evaluating code.
     */
    const JSON5_IDENT_RE = /[A-Za-z_$][\w$]*/y;
    const JSON5_NUMBER_RE = /[+-]?(?:Infinity|NaN|0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/y;
    const JSON5_ESCAPES = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', 0: '\0' };

    function createJson5Reader(text) {
        let pos = 0;
        const fail = (msg) => { throw new SyntaxError(`JSON5: ${msg} at ${pos}`); };

        function skipSpace() {
            for (;;) {
                while (pos < text.length && /[\s ﻿]/.test(text[pos])) pos++;
                if (text.startsWith('//', pos)) {
                    const end = text.indexOf('\n', pos);
                    pos = end === -1 ? text.length : end + 1;
                } else if (text.startsWith('/*', pos)) {
                    const end = text.indexOf('*/', pos + 2);
                    if (end === -1) fail('unclosed comment');
                    pos = end + 2;
                } else return;
            }
        }

        function readEscape() {
            const ch = text[pos++];
            if (ch in JSON5_ESCAPES) return JSON5_ESCAPES[ch];
            if (ch === 'u' || ch === 'x') {
                const len = ch === 'u' ? 4 : 2;
                const hex = text.substr(pos, len);
                if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length !== len) fail('bad escape');
                pos += len;
                return String.fromCharCode(parseInt(hex, 16));
            }
            if (ch === '\r' && text[pos] === '\n') pos++;
            return (ch === '\n' || ch === '\r' || ch === ' ' || ch === ' ') ? '' : ch;
        }

        function readString() {
            const quote = text[pos++];
            let out = '';
            while (pos < text.length && text[pos] !== quote) {
                const ch = text[pos++];
                if (ch === '\n') fail('newline in string');
                out += ch === '\\' ? readEscape() : ch;
            }
            if (text[pos] !== quote) fail('unterminated string');
            pos++;
            return out;
        }

        function readToken(re) {
            re.lastIndex = pos;
            const m = re.exec(text);
            if (!m) return null;
            pos += m[0].length;
            return m[0];
        }

        function readKey() {
            if (text[pos] === '"' || text[pos] === "'") return readString();
            return readToken(JSON5_IDENT_RE) || fail('expected key');
        }

        /** Reads "{...}" or "[...]" items, accepting trailing commas. */
        function readContainer(close, readItem) {
            pos++;
            for (;;) {
                skipSpace();
                if (text[pos] === close) { pos++; return; }
                readItem();
                skipSpace();
                if (text[pos] === ',') { pos++; continue; }
                if (text[pos] === close) { pos++; return; }
                fail(`expected , or ${close}`);
            }
        }

        function readObject() {
            const obj = {};
            readContainer('}', () => {
                const key = readKey();
                skipSpace();
                if (text[pos++] !== ':') fail('expected :');
                // defineProperty so a "__proto__" key cannot change the prototype.
                Object.defineProperty(obj, key, { value: readValue(), enumerable: true, writable: true, configurable: true });
            });
            return obj;
        }

        function readArray() {
            const arr = [];
            readContainer(']', () => arr.push(readValue()));
            return arr;
        }

        function readLiteral() {
            for (const [word, value] of [['true', true], ['false', false], ['null', null]]) {
                if (text.startsWith(word, pos)) { pos += word.length; return value; }
            }
            const num = readToken(JSON5_NUMBER_RE);
            if (num === null) fail('unexpected token');
            const sign = num[0] === '-' ? -1 : 1;
            const body = num.replace(/^[+-]/, '');
            if (body === 'Infinity') return sign * Infinity;
            if (body === 'NaN') return NaN;
            return /^0x/i.test(body) ? sign * parseInt(body, 16) : Number(num);
        }

        function readValue() {
            skipSpace();
            const ch = text[pos];
            if (ch === '{') return readObject();
            if (ch === '[') return readArray();
            if (ch === '"' || ch === "'") return readString();
            return readLiteral();
        }

        return function parseAll() {
            const value = readValue();
            skipSpace();
            if (pos < text.length) fail('trailing content');
            return value;
        };
    }

    /**
     * Parses JSON / JSONC / JSON5 config text without evaluating code.
     * @param {string} text
     * @returns {{ok: boolean, value?: any, error?: Error}}
     */
    function parseConfigText(text) {
        if (!text || !text.trim()) return { ok: true, value: {} };
        try { return { ok: true, value: createJson5Reader(text)() }; } catch (e) { return { ok: false, error: e }; }
    }

    const JSON5_KEY_RE = /^[A-Za-z_$][\w$]*$/;
    const quoteJson5 = (s) => "'" + JSON.stringify(s).slice(1, -1).replace(/\\"/g, '"').replace(/'/g, "\\'") + "'";

    function stringifyNumber(n) {
        if (Number.isFinite(n)) return String(n);
        if (Number.isNaN(n)) return 'NaN';
        return n > 0 ? 'Infinity' : '-Infinity';
    }

    /**
     * Serializes in Plasticity's own config style (unquoted keys, single quotes, trailing commas, 4 spaces)
     * so files stay diff-friendly and readable by Plasticity.
     */
    function stringifyJson5(value, indent = '') {
        const inner = indent + '    ';
        if (Array.isArray(value)) {
            return value.length ? `[\n${value.map(v => `${inner}${stringifyJson5(v, inner)},\n`).join('')}${indent}]` : '[]';
        }
        if (isPlainObject(value)) {
            const entries = Object.entries(value).filter(([, v]) => v !== undefined && typeof v !== 'function');
            const key = (k) => (JSON5_KEY_RE.test(k) ? k : quoteJson5(k));
            return entries.length ? `{\n${entries.map(([k, v]) => `${inner}${key(k)}: ${stringifyJson5(v, inner)},\n`).join('')}${indent}}` : '{}';
        }
        if (typeof value === 'string') return quoteJson5(value);
        if (typeof value === 'number') return stringifyNumber(value);
        return JSON.stringify(value);
    }

    /**
     * Reads a config file. `ok: false` means the file exists but must not be overwritten.
     * @param {string|null} filePath
     * @returns {{exists: boolean, ok: boolean, data: object|null}}
     */
    function readConfig(filePath) {
        if (!filePath) return { exists: false, ok: false, data: null };
        try {
            if (!fs.existsSync(filePath)) return { exists: false, ok: true, data: {} };
            const parsed = parseConfigText(fs.readFileSync(filePath, 'utf-8'));
            if (parsed.ok && isPlainObject(parsed.value)) return { exists: true, ok: true, data: parsed.value };
            console.error(`${LOG} Unreadable config, left untouched:`, filePath, parsed.error);
        } catch (e) {
            console.error(`${LOG} Config read failed:`, filePath, e);
        }
        return { exists: true, ok: false, data: null };
    }

    const configCache = new Map();

    function fileMtime(filePath) {
        try { return fs.existsSync(filePath) ? fs.statSync(filePath).mtimeMs : -1; } catch (e) { return -1; }
    }

    /** Read-only cached view; stat is re-checked at most once per CONFIG_RECHECK_MS because UI rows query it per frame. */
    function readConfigCached(filePath) {
        if (!filePath) return readConfig(null);
        const now = Date.now();
        const cached = configCache.get(filePath);
        if (cached && now - cached.checkedAt < CONFIG_RECHECK_MS) return cached.result;
        const mtime = fileMtime(filePath);
        if (cached && cached.mtime === mtime) {
            cached.checkedAt = now;
            return cached.result;
        }
        const result = readConfig(filePath);
        configCache.set(filePath, { checkedAt: now, mtime, result });
        return result;
    }

    function pruneBackups(baseName) {
        const prefix = baseName + '.';
        fs.readdirSync(BACKUP_DIR)
            .filter(name => name.startsWith(prefix) && name.endsWith('.bak'))
            .sort()
            .slice(0, -MAX_BACKUPS_PER_FILE)
            .forEach(name => fs.unlinkSync(path.join(BACKUP_DIR, name)));
    }

    /** Copies the current file into pcmc-backups/ before every write; returns false to abort the write. */
    function backupConfig(filePath) {
        if (!fs.existsSync(filePath)) return true;
        try {
            const legacyBak = filePath + '.bak';
            if (!fs.existsSync(legacyBak)) fs.copyFileSync(filePath, legacyBak);
            if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
            const baseName = path.basename(filePath);
            const stamp = new Date().toISOString().replace(/[:.]/g, '-');
            fs.copyFileSync(filePath, path.join(BACKUP_DIR, `${baseName}.${stamp}.bak`));
            pruneBackups(baseName);
            return true;
        } catch (e) {
            console.error(`${LOG} Backup failed, write aborted:`, filePath, e);
            return false;
        }
    }

    /** Writes via temp file + rename so a crash never leaves a half-written config. */
    function writeConfigAtomic(filePath, data) {
        const tmpPath = filePath + '.pcmc-tmp';
        try {
            const dir = path.dirname(filePath);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            if (!backupConfig(filePath)) return false;
            fs.writeFileSync(tmpPath, stringifyJson5(data) + '\n', 'utf-8');
            fs.renameSync(tmpPath, filePath);
            configCache.delete(filePath);
            return true;
        } catch (e) {
            console.error(`${LOG} Config write failed:`, filePath, e);
            try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (err) { /* nothing left to clean */ }
            return false;
        }
    }

    /**
     * Read-modify-write of a config file. Never writes when the current file cannot be parsed.
     * @param {string|null} filePath
     * @param {function(object): boolean} mutator Mutates data in place, returns true if anything changed.
     * @param {{requireExisting?: boolean}} [options]
     * @returns {boolean} true if the file was written.
     */
    function updateConfig(filePath, mutator, options = {}) {
        const current = readConfig(filePath);
        if (!current.ok) {
            toast(t('lbl_config_unreadable', filePath ? path.basename(filePath) : 'config'), 'error');
            return false;
        }
        if (options.requireExisting && !current.exists) return false;
        if (!mutator(current.data)) return false;
        if (writeConfigAtomic(filePath, current.data)) return true;
        toast(t('lbl_config_write_failed', path.basename(filePath)), 'error');
        return false;
    }

    // ══════════════════════════════════════════════════════════════
    // 7. KEYMAP & FAVORITES SERVICE (window.PCMC_Keymap)
    // ══════════════════════════════════════════════════════════════
    const BINDING_INDEX_TTL_MS = 1000;
    const KEY_LABELS = { ctrl: 'Ctrl', shift: 'Shift', alt: 'Alt', space: 'Space', enter: 'Enter', backspace: 'Backspace', delete: 'Del' };
    const isDirective = (command) => typeof command === 'string' && command.endsWith('!');

    function readEditorBindings() {
        const ed = getEditor();
        if (!ed || !ed.keymaps) return [];
        const km = ed.keymaps;
        return (typeof km.getKeyBindings === 'function' ? km.getKeyBindings() : km.keyBindings) || [];
    }

    function pushToMap(map, key, value) {
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(value);
    }

    function buildBindingIndex() {
        const byCommand = new Map();
        const byKeystroke = new Map();
        const orderOf = new WeakMap();
        readEditorBindings().forEach((b, order) => {
            if (!b || !b.command || b.enabled === false) return;
            pushToMap(byCommand, b.command, b);
            if (b.keystrokes) pushToMap(byKeystroke, keystrokeKey(b.keystrokes), b);
            orderOf.set(b, order);
        });
        return { builtAt: Date.now(), byCommand, byKeystroke, orderOf, infoCache: new Map(), analysisCache: new Map() };
    }

    let bindingIndex = null;
    function getBindingIndex() {
        if (!bindingIndex || Date.now() - bindingIndex.builtAt > BINDING_INDEX_TTL_MS) bindingIndex = buildBindingIndex();
        return bindingIndex;
    }
    const invalidateBindings = () => { bindingIndex = null; };

    function pickHighest(bindings, source) {
        return bindings
            .filter(b => b.source === source)
            .reduce((best, b) => (!best || b.priority > best.priority ? b : best), null);
    }

    /** `unset!` only works in the same selector as the default binding (Atom keymap semantics). */
    function isBindingUnset(binding) {
        const keymap = readConfigCached(KEYMAP_PATH);
        if (!keymap.ok || !keymap.data) return false;
        const ctx = keymap.data[binding.selector || DEFAULT_CONTEXT];
        return isPlainObject(ctx) && ctx[binding.keystrokes] === 'unset!';
    }

    function formatKeystrokes(keystrokes) {
        if (!keystrokes) return '';
        return keystrokes.split('-').map(part => KEY_LABELS[part.toLowerCase()] || part.toUpperCase()).join('+');
    }

    const MODIFIER_ORDER = ['ctrl', 'alt', 'shift', 'cmd'];
    const MODIFIER_ALIASES = { control: 'ctrl', ctl: 'ctrl', option: 'alt', opt: 'alt', meta: 'cmd', win: 'cmd', command: 'cmd', super: 'cmd', del: 'delete' };

    /** Canonical form of one chord ("shift-ctrl-p" and "ctrl-P" -> "ctrl-shift-p"). */
    function normalizeChord(chord) {
        const raw = chord.split(/\s*[+-]\s*/).filter(Boolean);
        // Atom treats "ctrl-A" as "ctrl-shift-a".
        const impliedShift = raw.some(tok => tok.length === 1 && tok !== tok.toLowerCase()) ? ['shift'] : [];
        const tokens = raw.map(tok => tok.toLowerCase()).map(tok => MODIFIER_ALIASES[tok] || tok).concat(impliedShift);
        const mods = MODIFIER_ORDER.filter(m => tokens.includes(m));
        const keys = Array.from(new Set(tokens.filter(tok => !MODIFIER_ORDER.includes(tok))));
        return keys.length === 1 ? mods.concat(keys).join('-') : null;
    }

    /**
     * Normalizes an Atom keystroke string; multi-chord sequences are space separated.
     * @param {string} text
     * @returns {string|null} null when the text is not a shortcut.
     */
    function normalizeKeystroke(text) {
        if (!text || typeof text !== 'string') return null;
        const chords = text.trim().replace(/\s*\+\s*/g, '+').split(/\s+/).map(normalizeChord);
        return chords.every(Boolean) ? chords.join(' ') : null;
    }

    /** Bindings straight from the user keymap file (commands Plasticity did not load, file-level unset!). */
    function userKeymapBindings(includeDirectives) {
        const keymap = readConfigCached(KEYMAP_PATH);
        if (!keymap.ok || !keymap.data) return [];
        return Object.entries(keymap.data).filter(([, ctx]) => isPlainObject(ctx)).flatMap(([selector, ctx]) =>
            Object.entries(ctx).filter(([, command]) => typeof command === 'string' && (includeDirectives || !isDirective(command)))
                .map(([keystrokes, command]) => ({ command, keystrokes, selector, source: '/user', priority: USER_PRIORITY })));
    }

    /** Commands that only exist in the user keymap file (e.g. removed mods); shown so their bindings can be cleaned up. */
    function getUserBoundCommands() {
        return Array.from(new Set(userKeymapBindings().map(b => b.command)));
    }

    // ══════════════════════════════════════════════════════════════
    // 7.5. CONFLICT ANALYSIS (Atom keymap resolution model)
    // ══════════════════════════════════════════════════════════════
    // Plasticity resolves a keystroke like atom-keymap: walk from the focused element up to <html>;
    // at the first element matched by any binding, the highest priority wins, then specificity, then load order.
    // So "same keys in different selectors" is usually an intended context override, not a conflict.
    const USER_PRIORITY = 100;
    const MAX_TARGETS_PER_SELECTOR = 25;
    const SOURCE_PRIORITY = { '/user': USER_PRIORITY, '/default': 0 };

    const keystrokeKey = (keystrokes) => normalizeKeystroke(keystrokes) || keystrokes;
    const bindingPriority = (b) => (typeof b.priority === 'number' ? b.priority : (SOURCE_PRIORITY[b.source] || 0));
    const sameSelector = (a, b) => (a || '').replace(/\s+/g, ' ').trim() === (b || '').replace(/\s+/g, ' ').trim();

    /** Splits "a, b:not(c, d)" on top-level commas only. */
    function splitSelectorList(selector) {
        const parts = [];
        let depth = 0;
        let current = '';
        for (const ch of selector) {
            if (ch === '(' || ch === '[') depth++;
            if (ch === ')' || ch === ']') depth--;
            if (ch === ',' && depth === 0) { parts.push(current); current = ''; continue; }
            current += ch;
        }
        return parts.concat(current).map(p => p.trim()).filter(Boolean);
    }

    const toSpecificityNumber = ([a, b, c]) => a * 1e6 + b * 1e3 + c;

    /** CSS specificity [ids, classes/attrs/pseudo-classes, types]; :not/:is take their argument, :where counts 0. */
    function complexSpecificity(selector) {
        const counts = [0, 0, 0];
        const bump = (idx) => () => { counts[idx]++; return ' '; };
        let s = selector.replace(/:(not|is|matches|has)\(([^()]*)\)/g, (m, fn, inner) => {
            const best = splitSelectorList(inner).map(complexSpecificity).sort((x, y) => toSpecificityNumber(y) - toSpecificityNumber(x))[0] || [0, 0, 0];
            best.forEach((v, i) => { counts[i] += v; });
            return ' ';
        });
        s = s.replace(/:where\([^()]*\)/g, ' ')
            .replace(/\[[^\]]*\]/g, bump(1))
            .replace(/#[\w-]+/g, bump(0))
            .replace(/\.[\w-]+/g, bump(1))
            .replace(/::[\w-]+/g, bump(2))
            .replace(/:[\w-]+/g, bump(1));
        (s.match(/[a-zA-Z][\w-]*/g) || []).forEach(() => counts[2]++);
        return counts;
    }

    const specificityCache = new Map();
    function selectorSpecificity(selector) {
        if (!specificityCache.has(selector)) {
            const best = Math.max(0, ...splitSelectorList(selector || '').map(p => toSpecificityNumber(complexSpecificity(p))));
            specificityCache.set(selector, best);
        }
        return specificityCache.get(selector);
    }

    function bindingSpecificity(b) {
        return typeof b.specificity === 'number' ? b.specificity : selectorSpecificity(b.selector || '');
    }

    /** Negative when `a` wins (atom-keymap order: priority, specificity, later load wins). */
    function compareBindings(a, b, orderOf) {
        return (bindingPriority(b) - bindingPriority(a))
            || (bindingSpecificity(b) - bindingSpecificity(a))
            || (orderOf(b) - orderOf(a));
    }

    const isTie = (a, b) => bindingPriority(a) === bindingPriority(b) && bindingSpecificity(a) === bindingSpecificity(b);

    function safeMatches(node, selector) {
        try { return node.matches(selector); } catch (e) { return false; }
    }

    function safeQueryAll(selector) {
        try { return Array.from(document.querySelectorAll(selector)).slice(0, MAX_TARGETS_PER_SELECTOR); } catch (e) { return []; }
    }

    function appliesTo(target, binding) {
        for (let node = target; node && node.nodeType === 1; node = node.parentElement) {
            if (safeMatches(node, binding.selector)) return true;
        }
        return false;
    }

    /** Which binding handles the keystroke when `target` is focused; ties at the deciding element are reported. */
    function resolveAt(target, bindings, orderOf) {
        for (let node = target; node && node.nodeType === 1; node = node.parentElement) {
            const here = bindings.filter(b => safeMatches(node, b.selector)).sort((a, b) => compareBindings(a, b, orderOf));
            if (!here.length) continue;
            const winner = here[0];
            const ambiguous = here.slice(1).filter(b => b.command !== winner.command && isTie(b, winner));
            return { winner, sameLevel: here.slice(1), ambiguous };
        }
        return null;
    }

    /** `unset!` hides bindings with the same selector and keystroke at the same or lower priority. */
    function applyUnsets(bindings, keyNorm) {
        const fileUnsets = userKeymapBindings(true).filter(b => b.command === 'unset!' && keystrokeKey(b.keystrokes) === keyNorm);
        const unsets = bindings.filter(b => b.command === 'unset!').concat(fileUnsets);
        return bindings.filter(b => b.command !== 'unset!'
            && !unsets.some(u => sameSelector(u.selector, b.selector) && bindingPriority(u) >= bindingPriority(b)));
    }

    function emptyReport() {
        return { applies: false, wins: false, domKnown: false, ambiguousWith: new Set(), shadowedBy: new Set(), overrides: new Set(), prefixOf: new Set() };
    }

    function collectTargets(active, reports) {
        const targets = new Set();
        active.forEach(b => {
            const els = safeQueryAll(b.selector);
            reports.get(b).domKnown = els.length > 0;
            els.forEach(el => targets.add(el));
        });
        return targets;
    }

    function recordResolution(target, resolution, active, reports) {
        const { winner } = resolution;
        reports.get(winner).wins = true;
        resolution.ambiguous.forEach(b => {
            reports.get(b).ambiguousWith.add(winner);
            reports.get(winner).ambiguousWith.add(b);
        });
        resolution.sameLevel.filter(b => b.command !== winner.command).forEach(b => reports.get(winner).overrides.add(b));
        active.filter(b => b !== winner && b.command !== winner.command && appliesTo(target, b)).forEach(b => {
            reports.get(b).applies = true;
            reports.get(b).shadowedBy.add(winner);
        });
    }

    /** Selectors absent from the current DOM (closed dialogs) are only compared with identical selectors. */
    function staticPass(active, reports, orderOf) {
        active.filter(b => !reports.get(b).domKnown).forEach(b => {
            const peers = active.filter(o => o !== b && o.command !== b.command && sameSelector(o.selector, b.selector));
            if (!peers.length) return;
            const ranked = [b].concat(peers).sort((x, y) => compareBindings(x, y, orderOf));
            const winner = ranked[0];
            const report = reports.get(b);
            report.applies = true;
            if (winner === b) {
                report.wins = true;
                peers.forEach(p => (isTie(p, b) ? report.ambiguousWith : report.overrides).add(p));
            } else {
                (isTie(winner, b) ? report.ambiguousWith : report.shadowedBy).add(winner);
            }
        });
    }

    function selectorsOverlap(a, b) {
        if (sameSelector(a.selector, b.selector)) return true;
        return safeQueryAll(a.selector).some(el => appliesTo(el, b)) || safeQueryAll(b.selector).some(el => appliesTo(el, a));
    }

    /** A single-chord binding that also starts a multi-chord sequence waits for the sequence timeout. */
    function markPrefixes(keyNorm, active, reports, index) {
        const sequences = Array.from(index.byKeystroke.entries())
            .filter(([key]) => key.startsWith(keyNorm + ' '))
            .flatMap(([, list]) => list.filter(b => !isDirective(b.command)));
        active.forEach(b => sequences.filter(seq => seq.command !== b.command && selectorsOverlap(b, seq)).forEach(seq => reports.get(b).prefixOf.add(seq)));
    }

    /**
     * Full analysis of every binding sharing one normalized keystroke.
     * @returns {Map<object, object>} binding -> report
     */
    function analyzeBindings(bindings, keyNorm, index) {
        const orderOf = (b) => (typeof b.index === 'number' ? b.index : (index.orderOf.has(b) ? index.orderOf.get(b) : Infinity));
        const active = applyUnsets(bindings, keyNorm);
        const reports = new Map(active.map(b => [b, emptyReport()]));
        collectTargets(active, reports).forEach(target => {
            const resolution = resolveAt(target, active, orderOf);
            if (resolution) recordResolution(target, resolution, active, reports);
        });
        staticPass(active, reports, orderOf);
        markPrefixes(keyNorm, active, reports, index);
        return reports;
    }

    function analyzeKeystroke(keyNorm) {
        const index = getBindingIndex();
        if (!index.analysisCache.has(keyNorm)) {
            index.analysisCache.set(keyNorm, analyzeBindings(index.byKeystroke.get(keyNorm) || [], keyNorm, index));
        }
        return index.analysisCache.get(keyNorm);
    }

    const commandsOf = (bindings) => Array.from(new Set(Array.from(bindings).map(b => b.command)));

    /** Turns a raw report into {level, kind, commands}; level 'error' means the shortcut does not reliably fire. */
    function classifyReport(report, binding) {
        if (!report) return { level: null, kind: null, commands: [] };
        if (report.ambiguousWith.size) return { level: 'error', kind: 'ambiguous', commands: commandsOf(report.ambiguousWith) };
        if (report.applies && !report.wins) {
            const byUser = Array.from(report.shadowedBy).every(b => bindingPriority(b) > bindingPriority(binding));
            return { level: byUser ? 'warning' : 'error', kind: byUser ? 'overridden' : 'shadowed', commands: commandsOf(report.shadowedBy) };
        }
        if (report.prefixOf.size) return { level: 'warning', kind: 'prefix', commands: commandsOf(report.prefixOf) };
        if (report.overrides.size) return { level: 'warning', kind: 'overrides', commands: commandsOf(report.overrides) };
        return { level: null, kind: null, commands: [] };
    }

    function analyzeActiveBinding(binding) {
        if (!binding || !binding.keystrokes) return classifyReport(null);
        return classifyReport(analyzeKeystroke(keystrokeKey(binding.keystrokes)).get(binding), binding);
    }

    /**
     * Commands affected if `commandId` gets `keystrokes` in `context` as a user binding.
     * @returns {string[]}
     */
    function getShortcutConflicts(commandId, keystrokes, context) {
        const index = getBindingIndex();
        const keyNorm = keystrokeKey(keystrokes);
        const proposed = { command: commandId, keystrokes, selector: context || contextForCommand(commandId), source: '/user', priority: USER_PRIORITY, index: Number.MAX_SAFE_INTEGER };
        const existing = (index.byKeystroke.get(keyNorm) || []).filter(b => b.command !== commandId);
        const reports = analyzeBindings(existing.concat(proposed), keyNorm, index);
        const affected = existing.filter(b => {
            const r = reports.get(b);
            return r && (r.shadowedBy.has(proposed) || r.ambiguousWith.has(proposed));
        });
        const own = reports.get(proposed);
        const blockers = own ? Array.from(own.shadowedBy).concat(Array.from(own.ambiguousWith)) : [];
        return commandsOf(affected.concat(blockers));
    }

    function computeBindingInfo(commandId) {
        const own = getBindingIndex().byCommand.get(commandId) || [];
        const userBinding = pickHighest(own, '/user');
        const defaultBinding = pickHighest(own, '/default');
        const isUnset = !!defaultBinding && isBindingUnset(defaultBinding);
        const active = userBinding || (isUnset ? null : defaultBinding);
        const conflict = analyzeActiveBinding(active);
        return {
            command: commandId,
            keystrokes: active ? active.keystrokes : null,
            formatted: active ? formatKeystrokes(active.keystrokes) : '',
            source: userBinding ? '/user' : (defaultBinding && !isUnset ? '/default' : null),
            isConflict: conflict.level === 'error',
            conflictLevel: conflict.level,
            conflictKind: conflict.kind,
            conflictCommands: conflict.commands,
            isUnset,
            hasUser: !!userBinding,
            hasDefault: !!defaultBinding,
            defaultKeystrokes: defaultBinding ? defaultBinding.keystrokes : null,
            defaultFormatted: defaultBinding ? formatKeystrokes(defaultBinding.keystrokes) : '',
            defaultSelector: defaultBinding ? (defaultBinding.selector || DEFAULT_CONTEXT) : null
        };
    }

    function getBindingInfo(commandId) {
        const cache = getBindingIndex().infoCache;
        if (!cache.has(commandId)) cache.set(commandId, computeBindingInfo(commandId));
        return cache.get(commandId);
    }

    function removeCommandBindings(keymap, commandId) {
        let changed = false;
        Object.values(keymap).filter(isPlainObject).forEach(ctx => {
            Object.keys(ctx).filter(ks => ctx[ks] === commandId).forEach(ks => { delete ctx[ks]; changed = true; });
        });
        return changed;
    }

    function ensureContext(keymap, context) {
        if (!isPlainObject(keymap[context])) keymap[context] = {};
        return keymap[context];
    }

    function reloadKeymap() {
        const ed = getEditor();
        if (!ed || !ed.keymaps) return;
        try {
            const km = ed.keymaps;
            if (typeof km.removeBindingsFromSource === 'function') km.removeBindingsFromSource('/user');
            const keymap = readConfig(KEYMAP_PATH);
            if (keymap.ok && keymap.exists && typeof km.add === 'function') km.add('/user', keymap.data, USER_PRIORITY);
        } catch (e) {
            console.error(`${LOG} reloadKeymap failed:`, e);
        }
    }

    function commitKeymapChange(commandId, mutator, extraDetail) {
        if (!updateConfig(KEYMAP_PATH, mutator)) return false;
        invalidateBindings();
        reloadKeymap();
        window.dispatchEvent(new CustomEvent('pcmc:keymap-updated', { detail: Object.assign({ command: commandId }, extraDetail) }));
        return true;
    }

    const contextForCommand = (commandId) => getBindingInfo(commandId).defaultSelector || DEFAULT_CONTEXT;

    function assignShortcut(commandId, keystrokes, context) {
        if (!commandId || !keystrokes) return false;
        const ctxName = context || contextForCommand(commandId);
        return commitKeymapChange(commandId, (keymap) => {
            removeCommandBindings(keymap, commandId);
            ensureContext(keymap, ctxName)[keystrokes] = commandId;
            return true;
        }, { keystrokes });
    }

    function removeUserShortcut(commandId) {
        return commitKeymapChange(commandId, keymap => removeCommandBindings(keymap, commandId));
    }

    function unsetDefaultShortcut(commandId) {
        const info = getBindingInfo(commandId);
        if (!info.defaultKeystrokes) return false;
        return commitKeymapChange(commandId, (keymap) => {
            removeCommandBindings(keymap, commandId);
            ensureContext(keymap, info.defaultSelector)[info.defaultKeystrokes] = 'unset!';
            return true;
        });
    }

    function restoreDefaultShortcut(commandId) {
        const info = getBindingInfo(commandId);
        // v1.0 always wrote unset! into DEFAULT_CONTEXT, so legacy entries are cleaned there too.
        const contexts = new Set([info.defaultSelector, DEFAULT_CONTEXT].filter(Boolean));
        return commitKeymapChange(commandId, (keymap) => {
            let changed = removeCommandBindings(keymap, commandId);
            contexts.forEach(ctxName => {
                const ctx = keymap[ctxName];
                if (!info.defaultKeystrokes || !isPlainObject(ctx) || ctx[info.defaultKeystrokes] !== 'unset!') return;
                delete ctx[info.defaultKeystrokes];
                changed = true;
            });
            return changed;
        });
    }

    function getFavorites() {
        const ed = getEditor();
        const live = ed && ed.settings && ed.settings.CommandPalette && ed.settings.CommandPalette.favorites;
        if (Array.isArray(live)) return live.slice();
        const settings = readConfigCached(SETTINGS_PATH);
        const stored = settings.ok && settings.data && settings.data.CommandPalette && settings.data.CommandPalette.favorites;
        return Array.isArray(stored) ? stored.slice() : [];
    }

    function setFavorite(commandId, state) {
        const current = getFavorites();
        const favs = state
            ? (current.includes(commandId) ? current : current.concat(commandId))
            : current.filter(id => id !== commandId);
        const ed = getEditor();
        if (ed && ed.settings && ed.settings.CommandPalette) ed.settings.CommandPalette.favorites = favs;
        updateConfig(SETTINGS_PATH, (settings) => {
            settings.CommandPalette = Object.assign({}, settings.CommandPalette, { favorites: favs });
            return true;
        }, { requireExisting: true });
        window.dispatchEvent(new CustomEvent('pcmc:favorites-updated', { detail: { command: commandId, favorites: favs } }));
        return favs;
    }

    const DOC_PREFIX_RE = /^(command|edit|viewport|view):/;
    const DOC_CATEGORIES = [
        { re: /curve|line|arc|circle|spline|offset-curve/i, name: 'curve' },
        { re: /sheet|patch/i, name: 'sheet' },
        { re: /move|rotate|scale|mirror|duplicate|delete|cut|join|align/i, name: 'common' }
    ];

    function openExternalUrl(url) {
        const electron = safeRequire('electron');
        if (electron && electron.shell) {
            electron.shell.openExternal(url);
            return;
        }
        window.open(url, '_blank');
    }

    function openDocumentation(commandId) {
        if (!commandId || typeof commandId !== 'string') return;
        const slug = commandId.replace(DOC_PREFIX_RE, '');
        const category = (DOC_CATEGORIES.find(c => c.re.test(slug)) || { name: 'solid' }).name;
        openExternalUrl(`https://doc.plasticity.xyz/${category}/${encodeURIComponent(slug)}.${encodeURIComponent(getCurrentLang())}`);
    }

    /**
     * Shared keymap/favorites API used by CommandHub UI and other PCMC mods.
     * All writes go through updateConfig: unreadable configs are never overwritten.
     */
    window.PCMC_Keymap = window.PCMC_Keymap || {
        getFavorites,
        isFavorite: (commandId) => getFavorites().includes(commandId),
        setFavorite,
        toggleFavorite: (commandId) => setFavorite(commandId, !getFavorites().includes(commandId)),
        getKeyBindings: readEditorBindings,
        formatKeystrokes,
        getBindingInfo,
        getShortcutConflicts,
        normalizeKeystroke,
        getUserBoundCommands,
        assignShortcut,
        removeUserShortcut,
        unsetDefaultShortcut,
        restoreDefaultShortcut,
        reloadKeymap,
        invalidate: () => { invalidateBindings(); configCache.clear(); },
        analyzeKeystroke: (keystrokes) => analyzeKeystroke(keystrokeKey(keystrokes)),
        openDocumentation,
        parseConfigText
    };
    const Keymap = window.PCMC_Keymap;

    // ══════════════════════════════════════════════════════════════
    // 8. COMMAND MODEL (sources, names, categories)
    // ══════════════════════════════════════════════════════════════
    const CATEGORIES = [
        { key: 'macro', labelKey: 'cat_macro', prefix: 'command:macro:' },
        { key: 'interface', labelKey: 'cat_interface', prefix: 'command:interface:' },
        { key: 'pcmc-windows', labelKey: 'cat_pcmc_windows' },
        { key: 'pcmc-modifiers', labelKey: 'cat_pcmc_modifiers' },
        { key: 'pcmc-mod', labelKey: 'cat_pcmc_commands' },
        { key: 'command', labelKey: 'cat_command', prefix: 'command:' },
        { key: 'edit', labelKey: 'cat_edit', prefix: 'edit:' },
        { key: 'file', labelKey: 'cat_file', prefix: 'file:' },
        { key: 'viewport', labelKey: 'cat_viewport', prefix: 'viewport:' },
        { key: 'view', labelKey: 'cat_view', prefix: 'view:' },
        { key: 'outliner', labelKey: 'cat_outliner', prefix: 'outliner:' },
        { key: 'selection', labelKey: 'cat_selection', prefix: 'selection:' },
        { key: 'snaps', labelKey: 'cat_snaps', prefix: 'snaps:' },
        { key: 'orbit', labelKey: 'cat_orbit', prefix: 'orbit:' },
        { key: 'tab', labelKey: 'cat_tab', prefix: 'tab:' }
    ];
    const EXTRA_GROUP_LABELS = { 'with-presets': 'cat_with_presets', other: 'cat_plasticity_commands' };
    const PRESETS_FIRST_ORDER = ['macro', 'interface', 'pcmc-windows', 'pcmc-modifiers', 'pcmc-mod', 'with-presets', 'other'];
    const PRESETS_FIRST_KEEP = new Set(['macro', 'interface', 'pcmc-windows', 'pcmc-modifiers', 'pcmc-mod']);

    const KNOWN_PCMC_MOD_SLUGS = new Set([
        'mod-manager', 'theme-engine', 'command-hub', 'macros', 'workspace-browser', 'asset-browser',
        'matcap-studio', 'measure-hud', 'mass-inspector', 'matcaps', 'style-measure', 'mass-calculator', 'local-storage-viewer',
        'mod-info-panel', 'layout-fixer', 'overlay-grid', 'config-editor',
        'custom-cursors', 'outliner-groups', 'icon-colorizer', 'bottom-dock', 'style-outliner', 'style-svg', 'custom-bottompanel',
        'rhino-bridge', 'custom-toolbars', 'help', 'subd-engine',
        'smart-context-menu', 'workflow-analytics'
    ]);
    const PCMC_ACTION_SLUGS = new Set(['subd-bake', 'subd-toggle-preview']);

    function groupLabel(key) {
        const cat = CATEGORIES.find(c => c.key === key);
        return t(cat ? cat.labelKey : (EXTRA_GROUP_LABELS[key] || key));
    }

    const commandsApi = () => window.PCMC_Commands || null;

    function getCommandMeta(commandId) {
        const core = commandsApi();
        return core && typeof core.getCommandMeta === 'function' ? core.getCommandMeta(commandId) : null;
    }

    function isModifierCommand(commandId) {
        const core = commandsApi();
        return !!(core && typeof core.isModifier === 'function' && core.isModifier(commandId));
    }

    /** Single source for the command list: core registry first, last known snapshot as fallback. */
    function getAllCommands() {
        const core = commandsApi();
        const fromCore = core
            ? (typeof core.getAll === 'function' ? core.getAll() : (typeof core.getAvailableCommands === 'function' ? core.getAvailableCommands() : []))
            : [];
        if (fromCore && fromCore.length) return fromCore;
        const stored = storageGet(STORAGE.knownCommands);
        return (stored && Array.isArray(stored.all_commands)) ? stored.all_commands : [];
    }

    function getPcmcCommandCategory(commandId) {
        const slug = commandId.replace(PCMC_PREFIX_RE, '').toLowerCase();
        const meta = getCommandMeta(commandId);
        const isModifier = isModifierCommand(commandId)
            || !!(meta && (meta.isModifier || meta.type === 'modifier' || meta.category === 'modifier'))
            || slug.endsWith('-modifier');
        if (isModifier) return 'pcmc-modifiers';

        const isAction = (meta && (meta.type === 'action' || meta.category === 'pcmc-mod' || meta.category === 'action'))
            || slug.includes('deselect') || slug.includes('select-similar') || PCMC_ACTION_SLUGS.has(slug);
        if (isAction) return 'pcmc-mod';

        const isWindow = KNOWN_PCMC_MOD_SLUGS.has(slug) || !!(meta && (meta.type === 'ui' || meta.category === 'pcmc-windows'));
        return isWindow ? 'pcmc-windows' : 'pcmc-mod';
    }

    /** @returns {string|null} Category key, or null when the command has no known prefix. */
    function classifyCommand(commandId) {
        if (isPcmcCommand(commandId)) return getPcmcCommandCategory(commandId);
        const cat = CATEGORIES.find(c => c.prefix && commandId.startsWith(c.prefix));
        return cat ? cat.key : null;
    }

    /**
     * Converts a command id to its preset storage key: command:corner-box -> CORNERBOX.
     * Delegates to PCMC_Commands so every mod uses the same keys.
     * @param {string} commandId
     * @returns {string}
     */
    function commandToKey(commandId) {
        const core = commandsApi();
        if (core && typeof core.commandToKey === 'function') return core.commandToKey(commandId);
        if (!commandId || typeof commandId !== 'string') return '';
        const parts = commandId.split(':');
        const name = parts.length > 1 ? parts.slice(1).join('') : commandId;
        return name.replace(/-/g, '').toUpperCase();
    }

    function stripMacroId(commandId) {
        return commandId.replace(MACRO_PREFIX_RE, '').replace(/_\d+$/, '');
    }

    /**
     * Human readable command name: command:corner-box -> Corner Box.
     * @param {string} commandId
     * @returns {string}
     */
    function prettyName(commandId) {
        const meta = getCommandMeta(commandId);
        if (meta && meta.title) return meta.title;
        if (isMacroCommand(commandId)) return stripMacroId(commandId).replace(/_/g, ' ');
        if (isPcmcCommand(commandId)) return titleCase(commandId.replace(PCMC_PREFIX_RE, ''));
        const parts = commandId.split(':');
        return titleCase(parts.length > 1 ? parts.slice(1).join('-') : commandId);
    }

    /** Resolves every name once; prettyName hits PCMC_Commands meta, too slow to call inside a comparator. */
    function sortByName(commandIds) {
        const names = new Map(commandIds.map(id => [id, prettyName(id)]));
        return commandIds.slice().sort((a, b) => names.get(a).localeCompare(names.get(b)));
    }

    function filterByText(commands, query, allPresets) {
        const core = commandsApi();
        if (core && typeof core.search === 'function') {
            const found = new Set(core.search(query));
            return commands.filter(cmd => found.has(cmd));
        }
        return commands.filter(cmd => {
            const presetNames = Object.keys(allPresets[commandToKey(cmd)] || {}).join(' ').toLowerCase();
            return prettyName(cmd).toLowerCase().includes(query) || cmd.includes(query) || presetNames.includes(query);
        });
    }

    function filterCommands(commands, query, allPresets) {
        return query ? filterByText(commands, query, allPresets) : commands;
    }

    /** Registry commands plus commands that only exist in the user keymap file. */
    function withUserBoundCommands(commands) {
        const extra = Keymap.getUserBoundCommands ? Keymap.getUserBoundCommands() : [];
        if (!extra.length) return commands;
        const known = new Set(commands);
        return commands.concat(extra.filter(cmd => !known.has(cmd)));
    }

    const hasPresets = (commandId, allPresets) => presetCount(allPresets[commandToKey(commandId)]) > 0;

    function toGroups(buckets, order) {
        return order
            .filter(key => buckets[key] && buckets[key].length > 0)
            .map(key => ({ key, label: groupLabel(key), cmds: sortByName(buckets[key]) }));
    }

    function groupPresetsFirst(commands, allPresets) {
        const buckets = {};
        commands.forEach(cmd => {
            const cat = classifyCommand(cmd);
            const key = PRESETS_FIRST_KEEP.has(cat) ? cat : (hasPresets(cmd, allPresets) ? 'with-presets' : 'other');
            (buckets[key] = buckets[key] || []).push(cmd);
        });
        return toGroups(buckets, PRESETS_FIRST_ORDER);
    }

    /** Category view; "with presets" is an extra group right after PCMC commands (commands also stay in their own category). */
    function groupByCategory(commands, allPresets) {
        const buckets = { 'with-presets': commands.filter(cmd => hasPresets(cmd, allPresets)) };
        commands.forEach(cmd => {
            // Unknown prefixes go to "other" instead of disappearing (e.g. commands that exist only in keymap.json).
            const key = classifyCommand(cmd) || 'other';
            (buckets[key] = buckets[key] || []).push(cmd);
        });
        const order = CATEGORIES.map(c => c.key).concat('other');
        order.splice(order.indexOf('pcmc-mod') + 1, 0, 'with-presets');
        return toGroups(buckets, order);
    }

    const SHORTCUT_GROUP_ORDER = ['sc-conflict', 'sc-warning', 'sc-user', 'sc-default', 'sc-unset', 'sc-none'];
    Object.assign(EXTRA_GROUP_LABELS, {
        'sc-conflict': 'cat_sc_conflict', 'sc-warning': 'cat_sc_warning', 'sc-user': 'cat_sc_user', 'sc-default': 'cat_sc_default',
        'sc-unset': 'cat_sc_unset', 'sc-none': 'cat_sc_none'
    });

    function shortcutGroupKey(info) {
        if (info.conflictLevel === 'error') return 'sc-conflict';
        if (info.conflictLevel === 'warning') return 'sc-warning';
        if (info.source === '/user') return 'sc-user';
        if (info.source === '/default') return 'sc-default';
        return info.isUnset ? 'sc-unset' : 'sc-none';
    }

    /** Sort key "p|ctrl-shift": main key first, so Ctrl+P and Shift+P end up next to each other. */
    function shortcutSortKey(keystrokes) {
        const parts = (Keymap.normalizeKeystroke(keystrokes) || keystrokes || '').split('-');
        const key = parts.pop() || '';
        return `${key}|${parts.length}|${parts.join('-')}`;
    }

    function sortByShortcut(commandIds, keystrokesOf) {
        const keys = new Map(commandIds.map(id => [id, keystrokesOf(id) ? shortcutSortKey(keystrokesOf(id)) : '']));
        const names = new Map(commandIds.map(id => [id, prettyName(id)]));
        return commandIds.slice().sort((a, b) => keys.get(a).localeCompare(keys.get(b)) || names.get(a).localeCompare(names.get(b)));
    }

    /** Groups by binding state (error / warning / user / default / unset / none), each sorted by key. */
    function groupByShortcut(commands) {
        const infos = new Map(commands.map(cmd => [cmd, Keymap.getBindingInfo(cmd)]));
        const buckets = {};
        commands.forEach(cmd => {
            const key = shortcutGroupKey(infos.get(cmd));
            (buckets[key] = buckets[key] || []).push(cmd);
        });
        const keystrokesOf = (id) => infos.get(id).keystrokes || infos.get(id).defaultKeystrokes;
        return SHORTCUT_GROUP_ORDER
            .filter(key => buckets[key] && buckets[key].length > 0)
            .map(key => ({ key, label: groupLabel(key), cmds: key === 'sc-none' ? sortByName(buckets[key]) : sortByShortcut(buckets[key], keystrokesOf) }));
    }

    // ══════════════════════════════════════════════════════════════
    // 9. SHARED ROW BUILDERS
    // ══════════════════════════════════════════════════════════════
    function createMacroBadge(commandId) {
        const badge = el('div', 'cmdhub-macro-badge', stripMacroId(commandId).replace(/_/g, ' ').trim().substring(0, 4).toUpperCase() || 'MACR');
        badge.style.backgroundColor = `hsl(${hashCode(commandId) % 360}, 30%, 25%)`;
        return badge;
    }

    function pcmcFallbackIcon(commandId) {
        const iconManager = window.PCMC_IconManager;
        if (iconManager && isModifierCommand(commandId)) {
            const modifierIcon = iconManager.getIcon('modifier.svg', modDir);
            if (modifierIcon) return modifierIcon;
        }
        return null;
    }

    /** Icon cell for a command row; icon HTML only ever comes from PCMC_IconManager or local SVG constants. */
    function createCommandIcon(commandId) {
        const iconDiv = el('div', 'cmdhub-cmd-icon');
        if (isMacroCommand(commandId)) {
            iconDiv.appendChild(createMacroBadge(commandId));
            return iconDiv;
        }
        const iconManager = window.PCMC_IconManager;
        const iconHtml = (iconManager ? iconManager.getCommandIcon(commandId, modDir) : null)
            || (isPcmcCommand(commandId) ? pcmcFallbackIcon(commandId) : null);
        if (iconHtml) {
            iconDiv.innerHTML = iconHtml;
        } else if (isPcmcCommand(commandId)) {
            const letter = (commandId.replace(PCMC_PREFIX_RE, '').charAt(0) || 'M').toUpperCase();
            iconDiv.appendChild(el('div', 'cmdhub-letter-icon', letter));
        }
        return iconDiv;
    }

    /**
     * Small icon button; `iconHtml` must be a trusted SVG string.
     * @returns {HTMLButtonElement}
     */
    function createIconButton(className, iconHtml, title, onClick) {
        const btn = el('button', className);
        btn.type = 'button';
        btn.innerHTML = iconHtml;
        btn.title = title;
        btn.setAttribute('aria-label', title);
        btn.onclick = (e) => {
            e.stopPropagation();
            onClick(e);
        };
        return btn;
    }

    function createPresetDot(presetName) {
        const dot = el('div', 'cmdhub-preset-dot');
        dot.style.background = `hsl(${getPresetHue(presetName)}, 55%, 55%)`;
        return dot;
    }

    function createSearchField({ onChange, onEscape, onKeyDown }) {
        const debounced = debounce(onChange, SEARCH_DEBOUNCE_MS);
        const ui = window.PCMC_UI;
        // Fallback keeps keyboard navigation working when PCMC_UI is not loaded yet.
        const wrapper = ui && ui.createSearchInput
            ? ui.createSearchInput({
                placeholder: t('lbl_search'),
                variant: 'underline',
                onChange: (val) => debounced(val),
                onClear: () => { debounced.cancel(); onChange(''); }
            })
            : createPlainSearchInput(debounced);
        const input = wrapper.input;
        if (ui && ui.preventGlobalHotkeys) ui.preventGlobalHotkeys(input);
        input.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Escape') return onEscape();
            if (onKeyDown) onKeyDown(e);
        });
        ['keyup', 'keypress'].forEach(type => input.addEventListener(type, (e) => e.stopPropagation()));
        wrapper.style.flexGrow = '1';
        return wrapper;
    }

    function createPlainSearchInput(onChange) {
        const wrapper = el('div', 'cmdhub-plain-search');
        const input = el('input', 'pcmc-input');
        input.type = 'text';
        input.placeholder = t('lbl_search');
        input.oninput = () => onChange(input.value);
        wrapper.appendChild(input);
        wrapper.input = input;
        return wrapper;
    }
    // ══════════════════════════════════════════════════════════════
    // 9.5. STYLES
    // ══════════════════════════════════════════════════════════════
    const STYLES = `
            /* ═══ MAIN WINDOW ═══ */
            #cmdhub-window {
                width: 480px;
                height: 520px;
                display: none;
                flex-direction: column;
                transition: none !important;
            }
            #cmdhub-window .cmdhub-body {
                display: flex;
                flex-direction: column;
                flex-grow: 1;
                min-height: 0;
                overflow: hidden;
            }
            #cmdhub-window .cmdhub-search-wrap {
                padding: 10px 14px 6px 14px;
                flex-shrink: 0;
                display: flex;
                align-items: center;
                gap: 8px;
                cursor: move;
                user-select: none;
            }
            #cmdhub-window .cmdhub-list {
                flex-grow: 1;
                min-height: 0;
                padding: 4px 6px;
                position: relative;
                overflow-y: auto;
                overflow-x: hidden;
            }
            .cmdhub-virtual-spacer {
                position: relative;
                width: 100%;
                pointer-events: none;
            }
            .cmdhub-virtual-content {
                position: absolute;
                top: 0;
                left: 0;
                width: 100%;
                will-change: transform;
            }
            .cmdhub-cat-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                height: 28px;
                padding: 0 10px;
                cursor: pointer;
                user-select: none;
                font-size: 12px;
                font-weight: 700;
                color: rgb(var(--neutral-300));
                border-radius: 6px;
                transition: background 0.1s;
                letter-spacing: 0.3px;
                box-sizing: border-box;
                margin: 2px 0;
            }
            .cmdhub-cat-header:hover {
                background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.5));
            }
            .cmdhub-cat-header .cmdhub-cat-chevron {
                width: 8px;
                height: 8px;
                border-right: 2px solid rgb(var(--neutral-400));
                border-bottom: 2px solid rgb(var(--neutral-400));
                transform: rotate(-45deg);
                transition: transform 0.2s ease;
                flex-shrink: 0;
            }
            .cmdhub-cat-header.open .cmdhub-cat-chevron {
                transform: rotate(45deg);
            }
            .cmdhub-cat-count {
                font-size: 10px;
                font-weight: 400;
                color: rgb(var(--neutral-500));
                margin-left: 6px;
            }
            #cmdhub-window .cmdhub-footer {
                padding: 6px 12px;
                border-top: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));
                font-size: 10px;
                color: rgb(var(--neutral-500));
                text-align: center;
                flex-shrink: 0;
            }

            /* ═══ COMMAND ROWS ═══ */
            .cmdhub-cmd-row {
                display: flex;
                align-items: center;
                height: 30px;
                padding: 0 6px 0 10px;
                cursor: pointer;
                border-radius: 4px;
                transition: background 0.1s;
                gap: 7px;
                margin: 0;
                box-sizing: border-box;
            }
            .cmdhub-cmd-row:hover {
                background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.5));
            }
            .cmdhub-cmd-icon {
                width: 16px;
                height: 16px;
                display: flex;
                align-items: center;
                justify-content: center;
                color: rgb(var(--neutral-400));
                flex-shrink: 0;
            }
            .cmdhub-cmd-icon .pcmc-icon-mask,
            .cmdhub-cmd-icon svg {
                width: 14px !important;
                height: 14px !important;
                max-width: 14px !important;
                max-height: 14px !important;
            }
            .cmdhub-cmd-icon img {
                width: 14px !important;
                height: 14px !important;
                object-fit: contain;
            }
            .cmdhub-cmd-name {
                flex-grow: 1;
                font-size: 12px;
                color: rgb(var(--neutral-200));
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                font-weight: 500;
            }
            .cmdhub-preset-badge {
                font-size: 9px;
                padding: 1px 5px;
                background: rgb(var(--accent-600) / 0.2);
                color: rgb(var(--accent-400));
                border-radius: 8px;
                font-weight: 600;
                flex-shrink: 0;
                line-height: 14px;
            }
            .cmdhub-cmd-exec {
                opacity: 0;
                transition: opacity 0.15s;
                background: none;
                border: none;
                padding: 3px;
                border-radius: 4px;
                cursor: pointer;
                color: rgb(var(--neutral-400));
                display: flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
            }
            .cmdhub-cmd-exec svg,
            .cmdhub-cmd-exec .pcmc-icon-mask {
                width: 12px;
                height: 12px;
            }
            .cmdhub-cmd-exec:hover { 
                color: rgb(var(--accent-400));
                background: rgb(var(--accent-600) / 0.2);
            }
            .cmdhub-cmd-row:hover .cmdhub-cmd-exec { opacity: 1; }

            /* ═══ FAVORITES BAR ═══ */
            .cmdhub-favs-bar {
                display: flex;
                flex-wrap: wrap;
                gap: 4px;
                padding: 0 14px 6px 14px;
                box-sizing: border-box;
                border-bottom: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.4));
                margin-bottom: 2px;
                flex-shrink: 0;
            }
            .cmdhub-fav-btn {
                width: 26px;
                height: 26px;
                min-width: 26px;
                padding: 0;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 1));
                border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
                border-radius: 4px;
                color: rgb(var(--neutral-300));
                cursor: pointer;
                transition: all 0.1s;
                box-sizing: border-box;
            }
            .cmdhub-fav-btn:hover {
                background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));
                border-color: rgb(var(--neutral-500) / var(--pcmc-neutral-500-opacity, 1));
                color: rgb(var(--neutral-50));
            }
            .cmdhub-fav-btn .pcmc-icon-mask,
            .cmdhub-fav-btn svg {
                width: 14px !important;
                height: 14px !important;
            }

            .cmdhub-fav-pin-btn {
                background: transparent !important;
                border: none !important;
                padding: 0 4px !important;
                height: 26px;
                min-width: 24px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                border-radius: 4px;
                color: rgb(var(--neutral-400));
                transition: all 0.15s;
                box-sizing: border-box;
            }
            .cmdhub-fav-pin-btn:hover {
                color: rgb(var(--neutral-100));
                background: rgb(var(--neutral-700) / 0.3) !important;
            }
            .cmdhub-fav-pin-btn.active {
                color: rgb(var(--accent-500)) !important;
            }
            .cmdhub-fav-pin-btn .pcmc-icon-mask,
            .cmdhub-fav-pin-btn svg {
                width: 15px !important;
                height: 15px !important;
            }

            /* ═══ MORE (3-DOTS) BUTTON ═══ */
            .cmdhub-cmd-more {
                opacity: 0;
                transition: opacity 0.15s;
                background: none;
                border: none;
                padding: 3px;
                border-radius: 4px;
                cursor: pointer;
                color: rgb(var(--neutral-400));
                display: flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
            }
            .cmdhub-cmd-more svg,
            .cmdhub-cmd-more .pcmc-icon-mask {
                width: 14px;
                height: 14px;
            }
            .cmdhub-cmd-more:hover {
                color: rgb(var(--neutral-100));
                background: rgb(var(--neutral-700) / 0.5);
            }
            .cmdhub-cmd-row:hover .cmdhub-cmd-more { opacity: 1; }

            /* ═══ CONTEXT MENU ═══ */
            .cmdhub-context-menu {
                position: fixed;
                z-index: 100050;
                min-width: 190px;
                background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 0.95));
                backdrop-filter: blur(var(--pcmc-neutral-800-blur, var(--pcmc-blur, 10px)));
                -webkit-backdrop-filter: blur(var(--pcmc-neutral-800-blur, var(--pcmc-blur, 10px)));
                border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
                border-radius: 6px;
                padding: 4px;
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
                display: flex;
                flex-direction: column;
                gap: 2px;
                user-select: none;
            }

            /* ═══ PRESET ROWS (in main window) ═══ */
            .cmdhub-preset-row {
                display: flex;
                align-items: center;
                height: 26px;
                padding: 0 6px 0 12px;
                margin-left: 18px;
                border-left: 1px solid rgb(var(--neutral-700) / 0.5);
                cursor: pointer;
                border-radius: 0 4px 4px 0;
                gap: 6px;
                transition: background 0.1s;
                box-sizing: border-box;
            }
            .cmdhub-preset-row:hover {
                background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3));
            }
            .cmdhub-preset-dot {
                width: 6px;
                height: 6px;
                border-radius: 50%;
                flex-shrink: 0;
            }
            .cmdhub-preset-name {
                flex-grow: 1;
                font-size: 11px;
                color: rgb(var(--neutral-300));
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                font-style: italic;
            }
            .cmdhub-preset-del {
                opacity: 0;
                background: none;
                border: none;
                padding: 2px;
                border-radius: 3px;
                cursor: pointer;
                color: rgb(var(--neutral-500));
                display: flex;
                align-items: center;
                transition: opacity 0.15s;
                flex-shrink: 0;
            }
            .cmdhub-preset-del:hover { color: #ef4444; }
            .cmdhub-preset-row:hover .cmdhub-preset-del { opacity: 1; }

            .cmdhub-no-results {
                padding: 30px 20px;
                text-align: center;
                color: rgb(var(--neutral-500));
                font-size: 13px;
            }

            /* ═══ BUTTON ON MODPANEL ═══ */
            #command-hub-button {
                position: absolute;
                right: 120px;
                bottom: 4px;
                z-index: 9995;
                background: rgb(var(--neutral-800) / var(--pcmc-bg-opacity, 1));
                border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
                border-radius: 4px;
                min-width: 32px !important;
                height: 32px !important;
                padding: 0 !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                color: rgb(var(--neutral-400));
                cursor: pointer;
                transition: all 0.2s;
            }
            #command-hub-button:hover {
                background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));
                color: rgb(var(--neutral-50));
                border-color: rgb(var(--neutral-500) / var(--pcmc-neutral-500-opacity, 1));
            }
            #command-hub-button .pcmc-icon-mask,
            #command-hub-button svg {
                width: 20px;
                height: 20px;
                display: block;
                flex-shrink: 0;
            }

            /* ═══ v1.1: classes replacing inline styles ═══ */
            .cmdhub-cat-title { display: flex; align-items: center; }
            .cmdhub-macro-badge {
                width: 16px; height: 16px; border-radius: 3px; display: flex; align-items: center; justify-content: center;
                font-size: 6px; font-weight: 700; line-height: 1; letter-spacing: 0.1px; text-align: center; overflow: hidden;
                color: rgba(255,255,255,0.9); text-shadow: 0 1px 2px rgba(0,0,0,0.8);
            }
            .cmdhub-letter-icon {
                width: 14px; height: 14px; display: flex; align-items: center; justify-content: center; border-radius: 3px;
                background: rgba(255,255,255,0.1); font-size: 9px; font-weight: bold; color: rgb(var(--neutral-300));
            }
            .cmdhub-fav-letters { font-size: 10px; font-weight: 700; }
            .cmdhub-kbd {
                min-width: 20px; height: 16px; display: inline-flex; flex-shrink: 0; justify-content: center; align-items: center;
                gap: 2px; border-radius: 4px; padding: 4px; vertical-align: baseline; font-size: 10px; line-height: 1;
            }
            .cmdhub-kbd-strong { font-weight: bold; }
            .cmdhub-kbd-conflict { background: var(--supporting, #db2777) !important; font-weight: bold; }
            .cmdhub-kbd-original {
                background: transparent; border: 1px solid rgb(var(--neutral-600) / 0.8); color: rgb(var(--neutral-500));
                text-decoration: line-through; opacity: 0.8; box-sizing: border-box;
            }
            .cmdhub-kbd-warning { background: rgb(245 158 11 / 0.25); color: #fbbf24; font-weight: bold; }
            .cmdhub-cmd-exec.cmdhub-preset-exec { opacity: 0.6; }
            .cmdhub-menu-item {
                display: flex; align-items: center; gap: 8px; height: 24px; padding: 4px; box-sizing: border-box;
                border-radius: 4px; cursor: pointer;
            }
            .cmdhub-menu-item:hover { background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.5)); }
            .cmdhub-menu-icon { width: 16px; height: 16px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: rgb(var(--neutral-400)); }
            .cmdhub-menu-label { font-size: 12px; font-weight: 500; color: rgb(var(--neutral-200)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .cmdhub-assign-backdrop { position: fixed; inset: 0; z-index: 100100; background: rgba(0,0,0,0.6); display: flex; align-items: center; justify-content: center; }
            .cmdhub-assign-modal { width: 320px; padding: 16px; border-radius: 8px; display: flex; flex-direction: column; gap: 12px; box-shadow: 0 20px 50px rgba(0,0,0,0.7); outline: none; }
            .cmdhub-assign-modal .pcmc-btn { align-self: flex-end; }
            .cmdhub-assign-title { font-size: 13px; font-weight: 700; color: rgb(var(--neutral-100)); display: flex; align-items: center; gap: 8px; }
            .cmdhub-assign-prompt {
                padding: 16px 12px; border: 2px dashed rgb(var(--accent-600)); border-radius: 6px; text-align: center;
                font-size: 13px; color: rgb(var(--neutral-200)); background: rgb(var(--neutral-800) / 0.5);
            }
            .cmdhub-assign-prompt.is-active .cmdhub-assign-main { font-weight: 700; font-size: 14px; color: rgb(var(--accent-400)); }
            .cmdhub-assign-prompt.is-warning { border-color: #f59e0b; }
            .cmdhub-assign-prompt.is-warning .cmdhub-assign-main { font-weight: 700; font-size: 14px; color: #f59e0b; }
            .cmdhub-assign-prompt.is-error { border-color: #ef4444; }
            .cmdhub-assign-hint { font-size: 10px; color: rgb(var(--neutral-400)); margin-top: 6px; }
            .cmdhub-plain-search { display: flex; flex-grow: 1; }
            #cmdhub-window .pcmc-icon-btn.active { color: rgb(var(--accent-400)); background: rgb(var(--accent-600) / 0.2); }
            .cmdhub-plain-search input { width: 100%; }
            .cmdhub-picker-overlay { position: fixed; inset: 0; background: transparent; z-index: 10000; pointer-events: auto; }
            .cmdhub-picker-window { position: fixed; display: flex; flex-direction: column; z-index: 10001; box-sizing: border-box; }
            .cmdhub-picker-body { display: flex; flex-direction: column; flex-grow: 1; min-height: 0; overflow: hidden; }
            .cmdhub-picker-search { padding: 10px 14px 6px 14px; flex-shrink: 0; cursor: move; user-select: none; display: flex; align-items: center; gap: 6px; }
            .cmdhub-picker-list { flex-grow: 1; min-height: 0; padding: 4px 6px; position: relative; overflow-y: auto; overflow-x: hidden; }
            .cmdhub-picker-list .cmdhub-cmd-row, .cmdhub-picker-list .cmdhub-preset-row { box-sizing: border-box; }
            .cmdhub-picker-list .is-selected { background-color: rgb(var(--accent-600) / 0.35) !important; }
            .cmdhub-picker-preset { margin-left: 10px; }
        `;

    function injectStyles() {
        if (document.getElementById('cmdhub-styles')) return;
        const style = el('style');
        style.id = 'cmdhub-styles';
        style.textContent = STYLES;
        document.head.appendChild(style);
    }




    // ══════════════════════════════════════════════════════════════
    // 10. EXECUTION
    // ══════════════════════════════════════════════════════════════
    /**
     * Runs a plain command (no preset).
     * @param {string} commandId
     * @returns {boolean} false when the command could not be dispatched.
     */
    function executeCommand(commandId) {
        // PCMC_Commands.execute falls back to the last active preset when no presetName is given.
        window.__pcmc_active_preset = null;
        return runCommand(commandId, undefined);
    }

    /**
     * Runs a command with one of its presets.
     * @param {string} commandId
     * @param {string} presetName
     * @returns {boolean}
     */
    function executePreset(commandId, presetName) {
        const ok = runCommand(commandId, { presetName });
        if (ok) toast(`${t('lbl_preset_applied')}: ${presetName}`, 'success');
        return ok;
    }

    function runCommand(commandId, args) {
        const core = commandsApi();
        if (!core || typeof core.execute !== 'function') return false;
        try {
            return core.execute(commandId, args) !== false;
        } catch (e) {
            console.error(`${LOG} Execute failed:`, commandId, e);
            toast(t('lbl_execute_failed', prettyName(commandId)), 'error');
            return false;
        }
    }

    // ══════════════════════════════════════════════════════════════
    // 11. STATE
    // ══════════════════════════════════════════════════════════════
    const state = {
        windowEl: null,
        searchValue: '',
        // 'category' | 'presets' | 'shortcuts'
        viewMode: 'category',
        isDirty: false,
        rows: [],
        rowOffsets: new Int32Array(0),
        totalHeight: 0,
        contextMenu: null,
        favsToolbar: null,
        // Set while a confirm dialog of ours is open, so clicking it does not close the main window.
        modalDepth: 0,
        favoritesPinned: readFavoritesPinned()
    };
    const openCategories = new Set(['macro', 'interface', 'pcmc-mod', 'with-presets', 'other', 'sc-conflict', 'sc-warning', 'sc-user', 'sc-default', 'sc-unset']);
    const expandedCmds = new Set();

    function readFavoritesPinned() {
        const stored = storageGet(STORAGE.favsPinned);
        if (stored !== null && stored !== undefined) return !!stored;
        return localStorage.getItem(STORAGE.favsPinned) === '1';
    }

    const isWindowOpen = () => !!state.windowEl && state.windowEl.style.display === 'flex';
    const getListEl = () => document.getElementById('cmdhub-list');

    // ══════════════════════════════════════════════════════════════
    // 12. MODPANEL BUTTON
    // ══════════════════════════════════════════════════════════════
    function createButton() {
        if (document.getElementById('command-hub-button')) return;
        const btn = el('button');
        btn.id = 'command-hub-button';
        btn.title = t('title');
        btn.innerHTML = ICONS.CommandHub;
        btn.addEventListener('click', () => toggleWindow());
        document.body.appendChild(btn);
    }

    // ══════════════════════════════════════════════════════════════
    // 13. FAVORITES (inline bar + pinned toolbar)
    // ══════════════════════════════════════════════════════════════
    function saveToolbarLayout() {
        const data = state.favsToolbar.getData();
        storageSet(STORAGE.favsLayout, {
            alignX: data.alignX, alignY: data.alignY, distX: data.distX, distY: data.distY,
            width: data.width, orientation: data.orientation, style: Object.assign({}, data.style)
        });
    }

    function createFavoritesToolbar() {
        const layout = storageGet(STORAGE.favsLayout) || {};
        const panel = window.PCMC_UI.Toolbars.createPanel({
            id: 'cmdhub-favorites-toolbar',
            owner: MOD_NAME,
            name: t('lbl_favs_toolbar_name'),
            persist: false,
            alignX: layout.alignX || 'center',
            alignY: layout.alignY || 'bottom',
            distX: layout.distX !== undefined ? layout.distX : 0,
            distY: layout.distY !== undefined ? layout.distY : 80,
            width: layout.width || 0,
            orientation: layout.orientation || 'horizontal',
            style: Object.assign({ mode: 'native-glass', btnSize: 32, iconSize: 20, gap: 4, padding: 4, btnRadius: 6, panelRadius: 6 }, layout.style || {}),
            behavior: { isLocked: false, isHidden: false, isEditing: false }
        });
        if (panel) {
            panel.on('geometry-change', saveToolbarLayout);
            panel.on('style-change', saveToolbarLayout);
        }
        return panel;
    }

    function getOrCreateFavoritesToolbar() {
        const toolbars = window.PCMC_UI && window.PCMC_UI.Toolbars;
        if (!toolbars) return null;
        if (state.favsToolbar && toolbars.getPanel('cmdhub-favorites-toolbar')) return state.favsToolbar;
        state.favsToolbar = createFavoritesToolbar();
        return state.favsToolbar;
    }

    function updateFavoritesToolbar() {
        if (!state.favoritesPinned) {
            if (state.favsToolbar) state.favsToolbar.hide();
            return;
        }
        const panel = getOrCreateFavoritesToolbar();
        if (!panel) return;
        const items = Keymap.getFavorites().map((cmdId, idx) => ({ id: `cmdhub-fav-${idx}-${cmdId}`, command: cmdId, label: prettyName(cmdId) }));
        panel.setItems(items);
        if (items.length > 0) panel.show();
        else panel.hide();
    }

    /**
     * Pins/unpins favorites as a floating toolbar.
     * @param {boolean} [force] Explicit state; toggles when omitted.
     * @returns {boolean} New pinned state.
     */
    function toggleFavoritesPinned(force) {
        state.favoritesPinned = force !== undefined ? !!force : !state.favoritesPinned;
        if (api.storage) storageSet(STORAGE.favsPinned, state.favoritesPinned);
        else localStorage.setItem(STORAGE.favsPinned, state.favoritesPinned ? '1' : '0');
        updateFavoritesToolbar();
        renderFavoritesBar();
        return state.favoritesPinned;
    }

    function createFavoriteButton(cmdId) {
        const info = Keymap.getBindingInfo(cmdId);
        const btn = el('button', 'cmdhub-fav-btn');
        btn.type = 'button';
        btn.title = prettyName(cmdId) + (info.formatted ? ` [${info.formatted}]` : '');
        const iconHtml = window.PCMC_IconManager ? window.PCMC_IconManager.getCommandIcon(cmdId, modDir) : null;
        if (iconHtml) btn.innerHTML = iconHtml;
        else btn.appendChild(el('span', 'cmdhub-fav-letters', (cmdId.split(':').pop() || 'CMD').substring(0, 2).toUpperCase()));
        btn.onclick = (e) => { e.stopPropagation(); executeCommand(cmdId); };
        btn.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); openCommandContextMenu(cmdId, btn); };
        return btn;
    }

    function createFavoritesPinButton() {
        const title = t(state.favoritesPinned ? 'lbl_unpin_favorites' : 'lbl_pin_favorites');
        const btn = createIconButton('cmdhub-fav-pin-btn', ICONS.pin, title, () => toggleFavoritesPinned());
        btn.classList.toggle('active', state.favoritesPinned);
        return btn;
    }

    function renderFavoritesBar() {
        const favsBar = state.windowEl && state.windowEl.querySelector('#cmdhub-favs-bar');
        if (!favsBar) return;
        const favs = Keymap.getFavorites();
        favsBar.style.display = favs.length ? 'flex' : 'none';
        favsBar.replaceChildren(...(favs.length ? favs.map(createFavoriteButton).concat(createFavoritesPinButton()) : []));
    }

    // ══════════════════════════════════════════════════════════════
    // 14. CONTEXT MENU
    // ══════════════════════════════════════════════════════════════
    function closeContextMenu() {
        if (!state.contextMenu) return;
        state.contextMenu.remove();
        state.contextMenu = null;
    }

    /** Declarative list of menu entries for a command, derived from its binding state. */
    function getContextMenuItems(commandId) {
        const info = Keymap.getBindingInfo(commandId);
        const items = [{ labelKey: 'lbl_doc', icon: ICONS.documentation, run: () => Keymap.openDocumentation(commandId) }];
        const change = { labelKey: 'lbl_change_shortcut', icon: ICONS.edit2, run: () => openAssignShortcutModal(commandId) };

        if (!info.hasUser && !info.hasDefault) {
            items.push({ labelKey: 'lbl_assign_shortcut', icon: ICONS.keyboard, run: () => openAssignShortcutModal(commandId) });
        } else if (info.hasUser) {
            items.push(change, { labelKey: 'lbl_remove_shortcut', icon: ICONS.trash, run: () => Keymap.removeUserShortcut(commandId) });
        } else if (!info.isUnset) {
            items.push(change, { labelKey: 'lbl_unset_default', icon: ICONS.undo, run: () => Keymap.unsetDefaultShortcut(commandId) });
        }
        if (info.isUnset || (info.hasUser && info.hasDefault)) {
            items.push({ labelKey: 'lbl_reset_default', icon: ICONS.undo, run: () => Keymap.restoreDefaultShortcut(commandId) });
        }
        const isFav = Keymap.isFavorite(commandId);
        items.push({ labelKey: isFav ? 'lbl_remove_favorite' : 'lbl_add_favorite', icon: ICONS.star, run: () => Keymap.setFavorite(commandId, !isFav) });
        return items;
    }

    function createContextMenuItem(item) {
        const row = el('div', 'cmdhub-menu-item hover:bg-black-50-alpha');
        const icon = el('div', 'cmdhub-menu-icon');
        icon.innerHTML = item.icon;
        row.append(icon, el('span', 'cmdhub-menu-label', t(item.labelKey)));
        row.onclick = (e) => {
            e.stopPropagation();
            closeContextMenu();
            item.run();
        };
        return row;
    }

    function positionNear(menu, anchor) {
        const rect = anchor.getBoundingClientRect();
        const left = rect.right + 214 > window.innerWidth ? Math.max(10, rect.left - 214) : rect.right + 4;
        const top = rect.top + 180 > window.innerHeight ? Math.max(10, window.innerHeight - 190) : rect.top;
        menu.style.left = Math.round(left) + 'px';
        menu.style.top = Math.round(top) + 'px';
    }

    function openCommandContextMenu(commandId, anchor) {
        closeContextMenu();
        const menu = el('div', 'cmdhub-context-menu');
        menu.id = 'cmdhub-active-menu';
        menu.append(...getContextMenuItems(commandId).map(createContextMenuItem));
        document.body.appendChild(menu);
        state.contextMenu = menu;
        positionNear(menu, anchor);
    }

    // ══════════════════════════════════════════════════════════════
    // 15. ASSIGN SHORTCUT MODAL
    // ══════════════════════════════════════════════════════════════
    const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta']);
    // Bare Tab/Enter are used for focus and dialog confirmation in Plasticity; binding them by accident breaks both.
    const IGNORED_BARE_KEYS = new Set(['Tab', 'Enter']);

    function pressedModifiers(e) {
        return [[e.ctrlKey, 'Ctrl'], [e.altKey, 'Alt'], [e.shiftKey, 'Shift'], [e.metaKey, 'Cmd']].filter(([on]) => on).map(([, name]) => name);
    }

    function keystrokeFromEvent(e) {
        const ed = getEditor();
        const km = ed && ed.keymaps;
        return km && typeof km.keystrokeForKeyboardEvent === 'function' ? km.keystrokeForKeyboardEvent(e) : null;
    }

    function setPrompt(promptBox, mainText, hintText, variant) {
        promptBox.className = 'cmdhub-assign-prompt' + (variant ? ` ${variant}` : '');
        promptBox.replaceChildren(el('div', 'cmdhub-assign-main', mainText), el('div', 'cmdhub-assign-hint', hintText));
    }

    function buildAssignModal(commandId) {
        const backdrop = el('div', 'cmdhub-assign-backdrop');
        backdrop.id = 'cmdhub-assign-modal';
        const modal = el('div', 'pcmc-window cmdhub-assign-modal');
        modal.tabIndex = -1;
        const title = el('div', 'cmdhub-assign-title');
        const icon = el('span');
        icon.innerHTML = ICONS.keyboard;
        title.append(icon, el('span', null, prettyName(commandId)));
        const promptBox = el('div');
        const cancelBtn = el('button', 'pcmc-btn', t('lbl_cancel'));
        cancelBtn.type = 'button';
        modal.append(title, promptBox, cancelBtn);
        backdrop.appendChild(modal);
        return { backdrop, modal, promptBox, cancelBtn };
    }

    /** Second press of the same keys confirms replacing a conflicting binding. */
    function createAssignKeyHandler(commandId, promptBox, close) {
        let pendingKeystroke = null;
        return (e) => {
            e.stopPropagation();
            e.preventDefault();
            if (e.key === 'Escape') return close();
            const modifiers = pressedModifiers(e);
            if (MODIFIER_KEYS.has(e.key)) {
                if (modifiers.length) setPrompt(promptBox, `${modifiers.join(' + ')} + ...`, t('lbl_esc_cancel'), 'is-active');
                return;
            }
            if (!modifiers.length && IGNORED_BARE_KEYS.has(e.key)) return;
            const keystroke = keystrokeFromEvent(e);
            if (!keystroke) return setPrompt(promptBox, t('lbl_shortcut_unsupported'), t('lbl_esc_cancel'), 'is-error');

            const conflicts = Keymap.getShortcutConflicts(commandId, keystroke);
            if (conflicts.length && pendingKeystroke !== keystroke) {
                pendingKeystroke = keystroke;
                const names = conflicts.map(prettyName).join(', ');
                return setPrompt(promptBox, Keymap.formatKeystrokes(keystroke), t('lbl_shortcut_taken', names), 'is-warning');
            }
            close();
            if (Keymap.assignShortcut(commandId, keystroke)) toast(`${prettyName(commandId)}: ${Keymap.formatKeystrokes(keystroke)}`, 'success');
        };
    }

    function openAssignShortcutModal(commandId) {
        const existing = document.getElementById('cmdhub-assign-modal');
        if (existing) existing.remove();
        const { backdrop, modal, promptBox, cancelBtn } = buildAssignModal(commandId);
        setPrompt(promptBox, t('lbl_press_keys'), t('lbl_esc_cancel'));

        let onKeyDown = null;
        const close = () => {
            window.removeEventListener('keydown', onKeyDown, true);
            backdrop.remove();
        };
        onKeyDown = createAssignKeyHandler(commandId, promptBox, close);
        window.addEventListener('keydown', onKeyDown, true);
        backdrop.addEventListener('pointerdown', (e) => { if (e.target === backdrop) close(); });
        cancelBtn.onclick = close;
        document.body.appendChild(backdrop);
        modal.focus();
    }

    function confirmDeletePreset(item) {
        const doDelete = () => {
            removePreset(item.parentKey, item.name);
            toast(t('lbl_preset_deleted'), 'info');
        };
        if (!window.PCMC_UI || !window.PCMC_UI.showDialog) return doDelete();
        state.modalDepth++;
        const release = (fn) => () => { state.modalDepth = Math.max(0, state.modalDepth - 1); if (fn) fn(); };
        window.PCMC_UI.showDialog(t('lbl_delete_preset'), item.name + '?', [
            { label: t('lbl_cancel'), action: release(null) },
            { label: t('lbl_delete'), danger: true, action: release(doDelete) }
        ]);
    }

    // ══════════════════════════════════════════════════════════════
    // 16. MAIN WINDOW
    // ══════════════════════════════════════════════════════════════
    const VIEW_MODES = [
        { mode: 'presets', icon: () => ICONS.sort, titleKey: 'lbl_sort_presets' },
        { mode: 'shortcuts', icon: () => ICONS.shortcutSort, titleKey: 'lbl_sort_shortcuts' }
    ];

    /** Mutually exclusive grouping toggles; clicking the active one returns to the category view. */
    function createViewModeButtons() {
        const sync = () => buttons.forEach((btn, i) => {
            const active = state.viewMode === VIEW_MODES[i].mode;
            btn.classList.toggle('active', active);
            btn.title = t(active ? 'lbl_sort_categories' : VIEW_MODES[i].titleKey);
        });
        const buttons = VIEW_MODES.map(def => createIconButton('pcmc-icon-btn', def.icon(), t(def.titleKey), () => {
            state.viewMode = state.viewMode === def.mode ? 'category' : def.mode;
            sync();
            renderCommandList();
        }));
        sync();
        return buttons;
    }

    function createWindowBody() {
        const body = el('div', 'cmdhub-body');
        body.id = 'cmdhub-main-body';
        const searchWrap = el('div', 'cmdhub-search-wrap');
        const searchField = createSearchField({
            onChange: (val) => { state.searchValue = (val || '').trim().toLowerCase(); renderCommandList(); },
            onEscape: closeWindow
        });
        searchWrap.append(searchField, ...createViewModeButtons());
        const favsBar = el('div', 'cmdhub-favs-bar');
        favsBar.id = 'cmdhub-favs-bar';
        const listEl = el('div', 'cmdhub-list pcmc-scroll-area');
        listEl.id = 'cmdhub-list';
        listEl.addEventListener('scroll', rafThrottle(renderVisible));
        body.append(searchWrap, favsBar, listEl, el('div', 'cmdhub-footer'));
        return { body, searchWrap };
    }

    function makeWindowInteractive(win, handle) {
        const ui = window.PCMC_UI;
        if (!ui) return;
        if (ui.makeDraggable) ui.makeDraggable(win, handle);
        if (ui.makeResizable) ui.makeResizable(win, { minWidth: 300, minHeight: 350, onResize: renderVisible, onResizeEnd: renderVisible });
    }

    function createWindow() {
        const existing = document.getElementById('cmdhub-window');
        if (existing) {
            state.windowEl = existing;
            return;
        }
        const win = el('div', 'pcmc-window');
        win.id = 'cmdhub-window';
        const { body, searchWrap } = createWindowBody();
        win.appendChild(body);
        document.body.appendChild(win);
        state.windowEl = win;
        win.style.left = Math.round((window.innerWidth - 480) / 2) + 'px';
        win.style.top = Math.round((window.innerHeight - 520) / 2) + 'px';
        makeWindowInteractive(win, searchWrap);
    }

    // 8px buffer around the window keeps resize-handle grabs from closing it.
    const OUTSIDE_CLICK_PAD = 8;

    function isClickOnHubChrome(e) {
        const win = state.windowEl;
        if (win.contains(e.target)) return true;
        if (state.contextMenu && state.contextMenu.contains(e.target)) return true;
        const assignModal = document.getElementById('cmdhub-assign-modal');
        if (assignModal && assignModal.contains(e.target)) return true;
        if (isPointInRect(e, win.getBoundingClientRect(), OUTSIDE_CLICK_PAD)) return true;
        const btn = document.getElementById('command-hub-button');
        return !!btn && isPointInRect(e, btn.getBoundingClientRect());
    }

    function onGlobalPointerDown(e) {
        if (state.contextMenu && !isPointInRect(e, state.contextMenu.getBoundingClientRect())) closeContextMenu();
        if (!isWindowOpen() || state.modalDepth > 0) return;
        if (!isClickOnHubChrome(e)) closeWindow();
    }

    function openWindow() {
        createWindow();
        if (!state.windowEl) return;
        state.windowEl.style.display = 'flex';
        renderFavoritesBar();
        if (state.isDirty || state.rows.length === 0) {
            state.isDirty = false;
            renderCommandList();
        } else {
            renderVisible();
        }
        if (window.PCMC_UI && window.PCMC_UI.bringWindowToFront) window.PCMC_UI.bringWindowToFront(state.windowEl);
    }

    function closeWindow() {
        closeContextMenu();
        if (state.windowEl) state.windowEl.style.display = 'none';
    }

    function toggleWindow() {
        if (isWindowOpen()) closeWindow();
        else openWindow();
    }

    // ══════════════════════════════════════════════════════════════
    // 17. VIRTUAL LIST MODEL
    // ══════════════════════════════════════════════════════════════
    function presetRowsFor(cmdId, key, presets) {
        return sortPresetEntries(presets).map(([name, data]) => ({ type: 'preset', parentId: cmdId, parentKey: key, name, data }));
    }

    function commandRows(cmdId, allPresets) {
        const key = commandToKey(cmdId);
        const presets = allPresets[key] || {};
        const count = presetCount(presets);
        const query = state.searchValue;
        const matchesPreset = !!query && Object.keys(presets).some(n => n.toLowerCase().includes(query));
        const row = { type: 'cmd', id: cmdId, key, name: prettyName(cmdId), presetCount: count };
        const expanded = count > 0 && (expandedCmds.has(cmdId) || matchesPreset);
        return expanded ? [row].concat(presetRowsFor(cmdId, key, presets)) : [row];
    }

    function flattenGroups(groups, allPresets) {
        return groups.flatMap(group => {
            const open = !!state.searchValue || openCategories.has(group.key);
            const header = { type: 'header', key: group.key, label: group.label, count: group.cmds.length, open };
            return open ? [header].concat(group.cmds.flatMap(cmd => commandRows(cmd, allPresets))) : [header];
        });
    }

    function computeOffsets(rows) {
        const offsets = new Int32Array(rows.length);
        let total = 0;
        rows.forEach((row, i) => { offsets[i] = total; total += ROW_HEIGHT[row.type]; });
        return { offsets, total };
    }

    function updateFooter(commandsCount, allPresets) {
        const footer = state.windowEl && state.windowEl.querySelector('.cmdhub-footer');
        if (!footer) return;
        const core = commandsApi();
        const license = core && typeof core.getLicenseType === 'function' ? core.getLicenseType() : 'indie';
        const presetTotal = Object.values(allPresets).reduce((sum, presets) => sum + presetCount(presets), 0);
        footer.textContent = `${commandsCount} ${t('lbl_commands')} · ${presetTotal} ${t('lbl_presets')} · ${license}`;
    }

    const GROUPERS = { category: groupByCategory, presets: groupPresetsFirst, shortcuts: (commands) => groupByShortcut(commands) };

    function buildModel() {
        const registry = getAllCommands();
        // Shortcut view also lists keymap-only commands so stale bindings can be found and removed.
        const commands = state.viewMode === 'shortcuts' ? withUserBoundCommands(registry) : registry;
        const allPresets = loadPresets();
        const visible = filterCommands(commands, state.searchValue, allPresets);
        const groups = GROUPERS[state.viewMode](visible, allPresets);
        state.rows = flattenGroups(groups, allPresets);
        const { offsets, total } = computeOffsets(state.rows);
        state.rowOffsets = offsets;
        state.totalHeight = total;
        updateFooter(commands.length, allPresets);
    }

    /** Rebuilds the model but keeps the scroll position (expand/collapse, live data changes). */
    function rebuildPreservingScroll() {
        const listEl = getListEl();
        const prevScroll = listEl ? listEl.scrollTop : 0;
        buildModel();
        renderVisible();
        if (listEl) listEl.scrollTop = prevScroll;
    }

    function toggleInSet(set, value) {
        if (set.has(value)) set.delete(value);
        else set.add(value);
    }

    // ══════════════════════════════════════════════════════════════
    // 18. ROW RENDERERS
    // ══════════════════════════════════════════════════════════════
    function createHeaderRow(item) {
        const header = el('div', 'cmdhub-cat-header' + (item.open ? ' open' : ''));
        const titleWrap = el('div', 'cmdhub-cat-title');
        titleWrap.append(el('span', null, item.label), el('span', 'cmdhub-cat-count', `(${item.count})`));
        header.append(titleWrap, el('div', 'cmdhub-cat-chevron'));
        header.onclick = () => {
            toggleInSet(openCategories, item.key);
            rebuildPreservingScroll();
        };
        return header;
    }

    const CONFLICT_MESSAGES = {
        ambiguous: 'lbl_conflict_ambiguous',
        shadowed: 'lbl_conflict_shadowed',
        overridden: 'lbl_conflict_overridden',
        overrides: 'lbl_conflict_overrides',
        prefix: 'lbl_conflict_prefix'
    };

    function shortcutBadgeClass(info) {
        if (info.conflictLevel === 'error') return 'cmdhub-kbd cmdhub-kbd-conflict text-white';
        if (info.conflictLevel === 'warning') return 'cmdhub-kbd cmdhub-kbd-warning';
        return info.source === '/user' ? 'cmdhub-kbd cmdhub-kbd-strong bg-accent-600 text-white' : 'cmdhub-kbd bg-black-100-alpha text-black-400';
    }

    function shortcutBadgeTitle(info) {
        const base = t(info.source === '/user' ? 'lbl_shortcut_user' : 'lbl_shortcut_default');
        if (!info.conflictKind) return base;
        const names = info.conflictCommands.map(prettyName).join(', ');
        return `${base}. ${t(CONFLICT_MESSAGES[info.conflictKind], names)}`;
    }

    function createShortcutBadge(commandId) {
        const info = Keymap.getBindingInfo(commandId);
        if (!info.formatted) return null;
        const badge = el('div', shortcutBadgeClass(info), info.formatted);
        badge.title = shortcutBadgeTitle(info);
        return badge;
    }

    /** Default shortcut that no longer fires: replaced by a user shortcut or disabled with unset!. */
    function hiddenDefaultShortcut(info) {
        if (!info.defaultKeystrokes || info.source === '/default') return null;
        if (info.keystrokes && Keymap.normalizeKeystroke(info.keystrokes) === Keymap.normalizeKeystroke(info.defaultKeystrokes)) return null;
        return info.defaultFormatted;
    }

    function createOriginalShortcutBadge(commandId) {
        const info = Keymap.getBindingInfo(commandId);
        const original = hiddenDefaultShortcut(info);
        if (!original) return null;
        const badge = el('div', 'cmdhub-kbd cmdhub-kbd-original', original);
        badge.title = t(info.isUnset && !info.hasUser ? 'lbl_shortcut_original_disabled' : 'lbl_shortcut_original', original);
        return badge;
    }

    function createPresetCountBadge(count) {
        if (count <= 0) return null;
        const badge = el('span', 'cmdhub-preset-badge', count);
        badge.title = `${count} ${t('lbl_presets')}`;
        return badge;
    }

    function bindCommandRowEvents(row, item, moreBtn) {
        row.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            openCommandContextMenu(item.id, moreBtn);
        });
        row.addEventListener('dblclick', (e) => {
            e.preventDefault();
            executeCommand(item.id);
        });
        row.addEventListener('click', () => {
            if (item.presetCount === 0) return;
            toggleInSet(expandedCmds, item.id);
            rebuildPreservingScroll();
        });
    }

    function createCommandRow(item) {
        const row = el('div', 'cmdhub-cmd-row');
        const moreBtn = createIconButton('cmdhub-cmd-more', ICONS.menu_horizontal, t('lbl_more_options'), () => openCommandContextMenu(item.id, moreBtn));
        const execBtn = createIconButton('cmdhub-cmd-exec', ICONS.execute, t('lbl_execute'), () => executeCommand(item.id));
        const parts = [
            createCommandIcon(item.id),
            el('span', 'cmdhub-cmd-name', item.name),
            createPresetCountBadge(item.presetCount),
            createOriginalShortcutBadge(item.id),
            createShortcutBadge(item.id),
            moreBtn,
            execBtn
        ];
        row.append(...parts.filter(Boolean));
        bindCommandRowEvents(row, item, moreBtn);
        return row;
    }

    function createPresetRow(item) {
        const row = el('div', 'cmdhub-preset-row');
        const run = () => executePreset(item.parentId, item.name);
        const execBtn = createIconButton('cmdhub-cmd-exec cmdhub-preset-exec', ICONS.execute, `${t('lbl_execute')}: ${item.name}`, run);
        const delBtn = createIconButton('cmdhub-preset-del', ICONS.trash, t('lbl_delete_preset'), () => confirmDeletePreset(item));
        row.append(createPresetDot(item.name), el('span', 'cmdhub-preset-name', item.name), execBtn, delBtn);
        row.addEventListener('dblclick', (e) => { e.preventDefault(); run(); });
        return row;
    }

    const ROW_RENDERERS = { header: createHeaderRow, cmd: createCommandRow, preset: createPresetRow };

    function ensureVirtualContainers(listEl) {
        let spacer = listEl.querySelector('.cmdhub-virtual-spacer');
        let content = listEl.querySelector('.cmdhub-virtual-content');
        if (spacer && content) return { spacer, content };
        spacer = el('div', 'cmdhub-virtual-spacer');
        content = el('div', 'cmdhub-virtual-content');
        listEl.replaceChildren(spacer, content);
        return { spacer, content };
    }

    function findStartIndex(offsets, scrollTop) {
        let low = 0;
        let high = offsets.length - 1;
        let start = 0;
        while (low <= high) {
            const mid = (low + high) >> 1;
            if (offsets[mid] <= scrollTop) { start = mid; low = mid + 1; }
            else high = mid - 1;
        }
        return Math.max(0, start - RENDER_BUFFER);
    }

    function findEndIndex(offsets, startIndex, viewBottom) {
        let end = startIndex;
        while (end < offsets.length && offsets[end] < viewBottom) end++;
        return Math.min(offsets.length, end + RENDER_BUFFER + 1);
    }

    function renderVisible() {
        const listEl = getListEl();
        if (!listEl) return;
        const { spacer, content } = ensureVirtualContainers(listEl);
        spacer.style.height = state.totalHeight + 'px';
        if (state.rows.length === 0) {
            content.style.transform = 'translateY(0px)';
            content.replaceChildren(...(state.searchValue ? [el('div', 'cmdhub-no-results', t('lbl_no_results'))] : []));
            return;
        }
        const scrollTop = listEl.scrollTop;
        const start = findStartIndex(state.rowOffsets, scrollTop);
        const end = findEndIndex(state.rowOffsets, start, scrollTop + (listEl.clientHeight || 400));
        content.style.transform = `translateY(${state.rowOffsets[start] || 0}px)`;
        content.replaceChildren(...state.rows.slice(start, end).map(item => ROW_RENDERERS[item.type](item)));
    }

    function renderCommandList() {
        buildModel();
        renderVisible();
    }

    function refreshUI() {
        renderFavoritesBar();
        renderVisible();
        updateFavoritesToolbar();
    }

    // ══════════════════════════════════════════════════════════════
    // 19. PICKER (used by Custom Toolbars and other mods)
    // ══════════════════════════════════════════════════════════════
    const PICKER_SIZE = { width: 440, height: 480 };

    function buildPickerItems(commands, mode, includePresets) {
        const allPresets = loadPresets();
        const presetItems = (mode === 'preset' || includePresets)
            ? commands.flatMap(cmdId => {
                const key = commandToKey(cmdId);
                const parentName = prettyName(cmdId);
                return sortPresetEntries(allPresets[key]).map(([name]) => ({
                    type: 'preset', commandId: cmdId, commandKey: key, presetName: name, name, parentName
                }));
            })
            : [];
        const commandItems = mode === 'preset'
            ? []
            : commands.map(cmdId => ({ type: 'cmd', commandId: cmdId, commandKey: commandToKey(cmdId), presetName: '', name: prettyName(cmdId) }));
        return presetItems.concat(commandItems);
    }

    function matchesPickerQuery(item, q) {
        return item.commandId.toLowerCase().includes(q)
            || item.name.toLowerCase().includes(q)
            || (!!item.parentName && item.parentName.toLowerCase().includes(q));
    }

    function createPickerRow(item) {
        const row = el('div', item.type === 'preset' ? 'cmdhub-preset-row cmdhub-picker-preset' : 'cmdhub-cmd-row');
        row.style.height = `${PICKER_ROW_HEIGHT}px`;
        if (item.type === 'preset') {
            row.append(createPresetDot(item.presetName), el('span', 'cmdhub-preset-name', `${item.parentName}: ${item.presetName}`));
        } else {
            row.append(createCommandIcon(item.commandId), el('span', 'cmdhub-cmd-name', item.name));
        }
        return row;
    }

    function createPickerShell() {
        const overlay = el('div', 'cmdhub-picker-overlay');
        overlay.id = 'cmdhub-picker-overlay';
        const win = el('div', 'pcmc-window cmdhub-picker-window');
        win.style.left = Math.max(10, Math.round((window.innerWidth - PICKER_SIZE.width) / 2)) + 'px';
        win.style.top = Math.max(10, Math.round((window.innerHeight - PICKER_SIZE.height) / 2)) + 'px';
        win.style.width = PICKER_SIZE.width + 'px';
        win.style.height = PICKER_SIZE.height + 'px';
        const body = el('div', 'cmdhub-picker-body');
        const searchWrap = el('div', 'cmdhub-picker-search');
        const listEl = el('div', 'pcmc-scroll-area cmdhub-picker-list');
        const spacer = el('div', 'cmdhub-virtual-spacer');
        const content = el('div', 'cmdhub-virtual-content');
        listEl.append(spacer, content);
        body.append(searchWrap, listEl);
        win.appendChild(body);
        overlay.appendChild(win);
        return { overlay, win, searchWrap, listEl, spacer, content };
    }

    /** Virtualized, keyboard-navigable list state for one picker instance. */
    function createPickerList(shell, onPick) {
        const list = { items: [], filtered: [], selected: -1 };

        function applySelection() {
            Array.from(shell.content.children).forEach(row => {
                row.classList.toggle('is-selected', Number(row.dataset.index) === list.selected);
            });
        }

        function render() {
            shell.spacer.style.height = `${list.filtered.length * PICKER_ROW_HEIGHT}px`;
            if (list.filtered.length === 0) {
                shell.content.style.transform = 'translateY(0px)';
                shell.content.replaceChildren(el('div', 'cmdhub-no-results', t('lbl_no_results')));
                return;
            }
            const { scrollTop, clientHeight } = shell.listEl;
            const start = Math.max(0, Math.floor(scrollTop / PICKER_ROW_HEIGHT) - RENDER_BUFFER);
            const end = Math.min(list.filtered.length, Math.floor((scrollTop + (clientHeight || 380)) / PICKER_ROW_HEIGHT) + RENDER_BUFFER + 1);
            shell.content.style.transform = `translateY(${start * PICKER_ROW_HEIGHT}px)`;
            shell.content.replaceChildren(...list.filtered.slice(start, end).map((item, offset) => {
                const row = createPickerRow(item);
                const index = start + offset;
                row.dataset.index = String(index);
                row.onmouseenter = () => { list.selected = index; applySelection(); };
                row.onclick = (e) => { e.stopPropagation(); onPick(item); };
                return row;
            }));
            applySelection();
        }

        function filter(query) {
            const q = (query || '').trim().toLowerCase();
            list.filtered = q ? list.items.filter(item => matchesPickerQuery(item, q)) : list.items.slice();
            list.selected = list.filtered.length > 0 ? 0 : -1;
            shell.listEl.scrollTop = 0;
            render();
        }

        function move(delta) {
            const next = list.selected + delta;
            if (next < 0 || next >= list.filtered.length) return;
            list.selected = next;
            const top = next * PICKER_ROW_HEIGHT;
            const { listEl } = shell;
            if (top < listEl.scrollTop) listEl.scrollTop = top;
            else if (top + PICKER_ROW_HEIGHT > listEl.scrollTop + listEl.clientHeight) listEl.scrollTop = top + PICKER_ROW_HEIGHT - listEl.clientHeight;
            render();
        }

        const current = () => list.filtered[list.selected] || null;
        shell.listEl.addEventListener('scroll', rafThrottle(render));
        return { list, filter, move, current };
    }

    function createPickerPinButton(onToggle) {
        let pinned = false;
        const btn = createIconButton('pcmc-icon-btn', ICONS.pin, t('lbl_pin_picker'), () => {
            pinned = !pinned;
            btn.classList.toggle('active', pinned);
            btn.title = t(pinned ? 'lbl_unpin_picker' : 'lbl_pin_picker');
            btn.setAttribute('aria-label', btn.title);
            btn.setAttribute('aria-pressed', String(pinned));
            onToggle(pinned);
        });
        btn.setAttribute('aria-pressed', 'false');
        btn.onmousedown = (e) => e.stopPropagation();
        return btn;
    }

    function pickerKeyHandler(pickerList, pick) {
        return (e) => {
            if (e.key === 'Enter') {
                const item = pickerList.current();
                if (item) pick(item);
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                pickerList.move(e.key === 'ArrowDown' ? 1 : -1);
            }
        };
    }

    /** Open/close lifecycle: outside-click handling and the onCancel contract. */
    function createPickerLifecycle(shell, onCancel) {
        let closed = false;
        const onOutsideClick = (e) => { if (!shell.win.contains(e.target)) close(true); };
        function close(isCanceled) {
            if (closed) return;
            closed = true;
            document.removeEventListener('pointerdown', onOutsideClick, true);
            shell.overlay.remove();
            if (isCanceled) onCancel();
        }
        // Delay arming so the click that opened the picker does not immediately close it.
        const arm = (focusEl) => setTimeout(() => {
            if (closed) return;
            document.addEventListener('pointerdown', onOutsideClick, true);
            focusEl.focus();
        }, 50);
        return { close, arm };
    }

    function pickerSource(options) {
        const commands = getAllCommands();
        const filtered = typeof options.filter === 'function' ? commands.filter(options.filter) : commands;
        return buildPickerItems(filtered, options.mode || 'command', options.includePresets);
    }

    /**
     * Command/preset picker for other mods (Custom Toolbars etc.).
     * @param {object} options
     * @param {'command'|'preset'} [options.mode='command']
     * @param {boolean} [options.includePresets=false] Show presets alongside commands.
     * @param {string} [options.title]
     * @param {function(string): boolean} [options.filter]
     * @param {function({commandId: string, presetName: string}): void} options.onSelect
     * @param {function(): void} [options.onCancel]
     */
    function openPicker(options = {}) {
        const onSelect = typeof options.onSelect === 'function' ? options.onSelect : () => {};
        const existing = document.getElementById('cmdhub-picker-overlay');
        if (existing) existing.remove();

        const shell = createPickerShell();
        shell.win.setAttribute('aria-label', options.title || t(options.mode === 'preset' ? 'lbl_select_preset' : 'lbl_select_command'));
        document.body.appendChild(shell.overlay);
        makePickerInteractive(shell);

        const lifecycle = createPickerLifecycle(shell, typeof options.onCancel === 'function' ? options.onCancel : () => {});
        let isPinned = false;
        const pick = (item) => {
            if (!isPinned) lifecycle.close(false);
            onSelect({ commandId: item.commandId, presetName: item.presetName || '' });
        };
        const pickerList = createPickerList(shell, pick);
        pickerList.list.items = pickerSource(options);

        const search = createSearchField({ onChange: pickerList.filter, onEscape: () => lifecycle.close(true), onKeyDown: pickerKeyHandler(pickerList, pick) });
        shell.searchWrap.append(search, createPickerPinButton((pinned) => { isPinned = pinned; }));
        lifecycle.arm(search.input);
        pickerList.filter('');
    }

    function makePickerInteractive(shell) {
        const ui = window.PCMC_UI;
        if (!ui) return;
        if (ui.makeDraggable) ui.makeDraggable(shell.win, shell.searchWrap);
        if (ui.makeResizable) ui.makeResizable(shell.win, { minWidth: 320, minHeight: 320 });
    }

    // ══════════════════════════════════════════════════════════════
    // 20. PUBLIC API
    // ══════════════════════════════════════════════════════════════
    /**
     * CommandHub public API (window.CommandHub), consumed by Custom Toolbars,
     * toolbars_engine and Persistent_settings_v2.
     */
    window.CommandHub = {
        version: VERSION,
        open: openWindow,
        close: closeWindow,
        toggle: toggleWindow,
        openPicker,
        getCommandsWithPresets() {
            const allPresets = loadPresets();
            return getAllCommands().map(cmd => {
                const key = commandToKey(cmd);
                return { id: cmd, key, name: prettyName(cmd), presets: allPresets[key] || {} };
            });
        },
        executeCommand,
        executePreset(commandId, presetName) {
            if (!getPresetsForCommand(commandToKey(commandId))[presetName]) return false;
            return executePreset(commandId, presetName);
        },
        getPresets: (commandId) => getPresetsForCommand(commandToKey(commandId)),
        addPreset: (commandId, name, controls) => addPreset(commandToKey(commandId), name, controls),
        removePreset: (commandId, name) => removePreset(commandToKey(commandId), name),
        commandToKey,
        getFavorites: () => Keymap.getFavorites(),
        getFavoritesToolbar: () => state.favsToolbar,
        toggleFavoritesPinned
    };

    // ══════════════════════════════════════════════════════════════
    // 21. INITIALIZATION
    // ══════════════════════════════════════════════════════════════
    function handleDataChange() {
        if (isWindowOpen()) rebuildPreservingScroll();
        else state.isDirty = true;
    }

    function handleKeymapChange() {
        if (typeof Keymap.invalidate === 'function') Keymap.invalidate();
        refreshUI();
    }

    function initialize() {
        if (window.__cmdhub_initialized) return;
        window.__cmdhub_initialized = true;

        injectStyles();
        createButton();

        window.addEventListener('pointerdown', onGlobalPointerDown, true);
        ['pcmc:commands-changed', 'cmdhub:presets-updated', 'pcmc:presets-updated'].forEach(type => window.addEventListener(type, handleDataChange));
        ['pcmc:keymap-updated', 'pcmc:favorites-updated'].forEach(type => window.addEventListener(type, handleKeymapChange));

        // Toolbars engine registers itself after DOM ready; give it a tick before restoring the pinned panel.
        if (state.favoritesPinned) setTimeout(updateFavoritesToolbar, 150);

        window.dispatchEvent(new CustomEvent('cmdhub:ready', { detail: { CommandHub: window.CommandHub } }));
        console.log(`%c[PCMC] %cCommand Hub ${VERSION} initialized.`, 'color: #8b5cf6; font-weight: bold;', 'color: white;');
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
    else initialize();
})();
