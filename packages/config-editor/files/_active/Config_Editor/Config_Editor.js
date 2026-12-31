(function () {
    "use strict";

    /**
     * Config Editor: GUI editor for Plasticity's settings.json and keymap.json.
     * Self-contained on purpose: it must keep working when other PCMC mods (e.g. CommandHub) are disabled.
 */
    const VERSION = '1.3.2';
    const MOD_NAME = 'Config_Editor';
    const DOC = document;

    const api = window.__plasticity_mods_api;
    if (!api) return;

    const fs = api.fs;
    const path = api.path;
    const os = api.require('os');
    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';

    const LOG_STYLES = ['color: #3ded7d; font-weight: bold;', 'color: white;'];
    const log = (level, message, ...details) => console[level](`%c[PCMC] %c[ConfigEditor] ${message}`, ...LOG_STYLES, ...details);

    // ══════════════════════════════════════════════════════════════
    // 1. ICONS
    // ══════════════════════════════════════════════════════════════
    const FALLBACK_ICONS = {
        config_editor: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>',
        close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
        restart: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M23 4v6h-6"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
        plus: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
        trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
        lightning: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
        edit: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
        block: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><line x1="5.6" y1="5.6" x2="18.4" y2="18.4"/></svg>',
        chevron: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="9 6 15 12 9 18"/></svg>'
    };
    /** Local icon key -> PCMC_IconManager icon name. */
    const ICON_MANAGER_NAMES = {
        config_editor: 'config_editor', close: 'cross', restart: 'restart', plus: 'plus',
        trash: 'trash', lightning: 'lightning', chevron: 'chevron-right', edit: 'edit', block: 'block'
    };
    const ICONS = Object.fromEntries(Object.entries(FALLBACK_ICONS).map(([key, fallback]) => {
        const manager = window.PCMC_IconManager;
        return [key, manager ? manager.getIcon(ICON_MANAGER_NAMES[key], modDir, fallback) : fallback];
    }));

    // ══════════════════════════════════════════════════════════════
    // 2. I18N
    // ══════════════════════════════════════════════════════════════
    const langData = {
        "title": "Config Editor",
        "btn_save": "Save & Backup",
        "btn_add_group": "+ Add Group",
        "btn_add_key": "Add Key",
        "btn_add_item": "+ Add item",
        "btn_cancel": "Cancel",
        "btn_ok": "OK",
        "tip_restart": "Requires Restart to apply",
        "tip_select_event": "Select Event from list",
        "tip_delete": "Delete",
        "msg_saved": "Saved successfully. Restart Plasticity.",
        "msg_error": "Error saving file",
        "msg_file_not_found": "File not found:",
        "msg_unreadable": "File cannot be parsed and will not be overwritten:",
        "msg_save_blocked": "The file was not read correctly, saving is disabled to protect it.",
        "msg_invalid_number": "Not a number, previous value restored.",
        "msg_array_readonly": "List of complex values, shown read-only.",
        "confirm_del": "Delete hotkey for command",
        "confirm_overwrite": "The file was changed on disk after it was opened (by Plasticity or another mod). Overwrite it?",
        "confirm_discard": "There are unsaved changes. Discard them?",
        "confirm_merge_context": "This context already exists, its hotkeys will be merged:",
        "warn_dropped_rows": "Rows without a context or hotkey will not be saved:",
        "warn_duplicate_hotkeys": "Duplicate hotkeys in one context, only the last one will be saved:",
        "ctx_command": "During command:",
        "ctx_gizmo": "Gizmo:",
        "ctx_idle": "Normal mode (no active gizmo)",
        "ctx_orbit": "Camera navigation",
        "tip_edit_selector": "Edit selector",
        "act_command": "Run command",
        "dir_unset": "Remove default",
        "dir_unset_tip": "unset!: removes the binding only in this context. Bindings of parent contexts (e.g. normal mode) still fire.",
        "dir_abort": "Block key",
        "dir_abort_tip": "abort!: the key does nothing in this context, bindings of parent contexts do not fire either.",
        "dir_native": "Pass to system",
        "dir_native_tip": "native!: Plasticity ignores the key and lets the system handle it (e.g. text input).",
        "btn_block_keys": "Block keys...",
        "wiz_title": "Block keys during a command",
        "wiz_commands": "Commands",
        "wiz_search": "Filter commands...",
        "wiz_custom": "Other command id, e.g. fillet",
        "wiz_keys": "Keys",
        "wiz_record": "Click here and press a key",
        "wiz_recording": "Press keys... (Esc to stop)",
        "wiz_selected": "selected:",
        "wiz_mode": "Action",
        "wiz_apply": "Apply",
        "wiz_err_commands": "Select at least one command.",
        "wiz_err_keys": "Add at least one key.",
        "wiz_applied": "Keys added, press Save to write the file.",
        "wiz_err_custom": "Invalid command id:",
        "modal_title": "Select Event",
        "modal_search": "Search event..."
    };

    function loadTranslations() {
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
        if (currentLang === 'en') return;
        try {
            const baseDir = modDir || (api.env && api.env.mods);
            if (!baseDir) return;
            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            // Mod folder wins over the shared localization folder so a mod can ship its own translation.
            const candidates = [path.join(baseDir, fileName), path.join(path.dirname(baseDir), 'localization', fileName)];
            const found = candidates.find(p => fs.existsSync(p));
            if (found) Object.assign(langData, JSON.parse(fs.readFileSync(found, 'utf-8')));
        } catch (e) {
            log('error', 'I18N error:', e);
        }
    }
    const t = (k) => langData[k] || k;

    // ══════════════════════════════════════════════════════════════
    // 3. KNOWN EVENTS
    // ══════════════════════════════════════════════════════════════
    const PLASTICITY_EVENTS = [
        "app:new-window", "app:quit", "command:abort", "command:align",
        "command:alternative-duplicate", "command:boolean", "command:bridge", "command:bridge-curve",
        "command:bridge-edge", "command:bridge-surface", "command:bridge-vertex", "command:center-box",
        "command:center-circle", "command:center-point-arc", "command:center-rectangle", "command:check",
        "command:complete-edge", "command:constrained-surface", "command:control-point-curve",
        "command:convert-vertex", "command:copy-with-placement", "command:corner-box",
        "command:corner-rectangle", "command:create-instance", "command:create-outline",
        "command:create-solid-from-faces", "command:create-viewspace-construction-plane",
        "command:create-viewspace-construction-plane-at-origin", "command:curve", "command:curve-array",
        "command:cut", "command:cut-curve", "command:cylinder", "command:deform", "command:delete",
        "command:delete-redundant-topology", "command:deselect-all", "command:dimension",
        "command:dissolve", "command:draft-face", "command:duplicate", "command:duplicate-curve-and-project",
        "command:duplicate-edge-and-project", "command:ellipse", "command:export-iges", "command:export-obj", "command:export-parasolid", "command:export-sat",
        "command:export-step", "command:export-stl", "command:export-svg", "command:extend",
        "command:extend-curve", "command:extend-sheet", "command:extrude", "command:fillet",
        "command:fillet-curve", "command:fillet-shell", "command:fillet-vertex",
        "command:find-boundary-edges", "command:finish", "command:fork-material",
        "command:freestyle-mirror", "command:freestyle-move", "command:freestyle-offset-planar-curve",
        "command:freestyle-rotate", "command:freestyle-scale", "command:group-selected",
        "command:hide-selected", "command:hide-unselected", "command:hollow", "command:hollow-solid",
        "command:imprint", "command:imprint-body-body", "command:imprint-curve-body", "command:insert-knot",
        "command:invert-hidden", "command:invert-selection", "command:isolate", "command:isoparam",
        "command:join", "command:join-curves", "command:join-sheets", "command:line",
        "command:lock-selected", "command:loft", "command:loft-guide", "command:manage-my-shared-documents",
        "command:match-face", "command:measure-continuity", "command:measure-distance",
        "command:measure-radius", "command:mirror", "command:move", "command:move-control-point",
        "command:move-face", "command:move-item", "command:offset-curve", "command:offset-edge",
        "command:offset-face", "command:offset-face-loop", "command:offset-planar-curve",
        "command:offset-region", "command:offset-vertex", "command:paste-with-placement", "command:patch",
        "command:pipe", "command:place", "command:polygon", "command:project", "command:project-body-body",
        "command:project-curve-body", "command:project-curve-curve", "command:project-outline",
        "command:publish-to-plasticity-share", "command:push-face", "command:radial-array",
        "command:raise-degree", "command:realize-instances", "command:rebuild", "command:rebuild-curve",
        "command:rebuild-face", "command:rectangular-array", "command:refillet-face",
        "command:remove-fillets-from-shell", "command:remove-material", "command:remove-nominal-surface",
        "command:reverse", "command:revolve", "command:rotate", "command:rotate-control-point",
        "command:rotate-face", "command:rotate-item", "command:scale", "command:scale-control-point",
        "command:scale-face", "command:scale-item", "command:section-analysis", "command:select-adjacent",
        "command:select-all", "command:select-all-curves", "command:select-all-measurements",
        "command:select-all-sheets", "command:select-all-solids", "command:select-next-entity-collection",
        "command:select-previous-entity-collection", "command:set-material", "command:slide",
        "command:smart-command", "command:sphere", "command:spiral", "command:split-segment",
        "command:square", "command:subdivide", "command:sweep", "command:sweep-tool", "command:tangent-arc",
        "command:tangent-circle", "command:text", "command:thicken", "command:thicken-face",
        "command:thicken-sheet", "command:three-point-arc", "command:three-point-box",
        "command:three-point-circle", "command:three-point-rectangle", "command:toggle-curvature",
        "command:toggle-points", "command:trim", "command:two-point-circle", "command:undo",
        "command:ungroup-selected", "command:unhide-all", "command:unisolate", "command:unjoin",
        "command:unjoin-curves", "command:unjoin-faces", "command:unjoin-shells", "command:unlock-all",
        "command:untrim", "command:unwrap-face", "command:xnurbs", "edit:copy", "edit:copy-with-placement",
        "edit:paste", "edit:paste-with-placement", "edit:redo", "edit:repeat-last-command", "edit:undo",
        "file:export", "file:import", "file:new", "file:open", "file:save", "file:save-as",
        "file:save-as-startup", "file:save-version", "noop",
        "orbit:dolly:in", "orbit:dolly:out", "orbit:pan:down", "orbit:pan:left", "orbit:pan:right",
        "orbit:pan:up", "orbit:rotate:down", "orbit:rotate:left", "orbit:rotate:right", "orbit:rotate:up",
        "outliner:delete-empty-groups", "outliner:focus", "outliner:group:add:selection",
        "outliner:group:collapse:recursive", "outliner:group:delete", "outliner:group:dissolve",
        "outliner:group:expand:recursive", "outliner:group:new-subgroup",
        "outliner:group:select:children:recursive", "outliner:isolate", "outliner:item:fork-material",
        "outliner:item:move:root", "outliner:item:new-group:here", "outliner:item:new-group:root",
        "outliner:item:remove-material", "outliner:item:set-active-construction-plane",
        "outliner:item:set-active-construction-plane-and-orient-camera", "outliner:item:set-material",
        "outliner:rename", "outliner:root:collapse:recursive", "outliner:root:expand:recursive",
        "selection:convert:control-point", "selection:convert:edge", "selection:convert:face",
        "selection:convert:group-children", "selection:convert:solid", "selection:mode:set:all",
        "selection:mode:set:control-point", "selection:mode:set:default", "selection:mode:set:edge",
        "selection:mode:set:face", "selection:mode:set:solid", "selection:mode:toggle:control-point",
        "selection:mode:toggle:edge", "selection:mode:toggle:face", "selection:mode:toggle:solid",
        "snaps:temporarily-disable", "snaps:temporarily-enable", "snaps:toggle-grid", "snaps:toggle-snaps",
        "view:context-menu:suggested", "view:modal:cancel", "view:modal:command-palette",
        "view:modal:preferences", "view:radial:2nd-my-menu", "view:radial:cancel",
        "view:radial:selection:mode", "view:radial:user:default-menu", "view:radial:viewport:settings",
        "view:sidebar:toggle-left", "view:sidebar:toggle-right", "view:window:license",
        "viewport:cplane:reset", "viewport:cplane:selection", "viewport:focus", "viewport:grid:decr",
        "viewport:grid:incr", "viewport:navigate:back", "viewport:navigate:bottom",
        "viewport:navigate:front", "viewport:navigate:left", "viewport:navigate:right",
        "viewport:navigate:selection", "viewport:navigate:top", "viewport:set-and-center-focus-point",
        "viewport:toggle-continuity-labels", "viewport:toggle-curves", "viewport:toggle-edges",
        "viewport:toggle-faces", "viewport:toggle-orthographic", "viewport:toggle-overlays",
        "viewport:toggle-render-mode", "viewport:toggle-x-ray"
    ].sort();

    // ══════════════════════════════════════════════════════════════
    // 4. JSON5 (Plasticity stores configs as JSON5: unquoted keys, single quotes, trailing commas)
    // ══════════════════════════════════════════════════════════════
    const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
    const isPrimitive = (v) => ['string', 'number', 'boolean'].includes(typeof v);
    const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

    const JSON5_ESCAPES = { b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', 0: '\0' };
    const JSON5_LITERALS = [['true', true], ['false', false], ['null', null]];
    const JSON5_NUMBER_RE = /[+-]?(?:Infinity|NaN|0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/y;
    const JSON5_IDENT_RE = /[A-Za-z_$][\w$]*/y;

    /**
     * Creates a JSON5 reader over `text`. Never evaluates code, so a config file cannot execute anything.
     * @param {string} text
     * @returns {function(): any} parses the whole text, throws SyntaxError on invalid input.
     */
    function createJson5Reader(text) {
        let pos = 0;
        const fail = (message) => { throw new SyntaxError(`${message} at position ${pos}`); };
        const peek = () => text[pos];

        function skipComment() {
            const isLine = text.startsWith('//', pos);
            const end = isLine ? text.indexOf('\n', pos) : text.indexOf('*/', pos + 2);
            if (end < 0 && !isLine) fail('unterminated comment');
            pos = end < 0 ? text.length : end + (isLine ? 1 : 2);
        }

        function skipSpace() {
            while (pos < text.length) {
                if (/\s|﻿/.test(text[pos])) { pos++; continue; }
                if (!text.startsWith('//', pos) && !text.startsWith('/*', pos)) return;
                skipComment();
            }
        }

        function readHexEscape(length) {
            const hex = text.substr(pos, length);
            if (hex.length !== length || !/^[0-9a-fA-F]+$/.test(hex)) fail('bad escape');
            pos += length;
            return String.fromCharCode(parseInt(hex, 16));
        }

        function readEscape() {
            const ch = text[pos++];
            if (ch === undefined) fail('unterminated string');
            if (ch === 'u') return readHexEscape(4);
            if (ch === 'x') return readHexEscape(2);
            if (ch === '\r') { if (text[pos] === '\n') pos++; return ''; }
            if (ch === '\n' || ch === ' ' || ch === ' ') return '';
            return hasOwn(JSON5_ESCAPES, ch) ? JSON5_ESCAPES[ch] : ch;
        }

        function readString() {
            const quote = text[pos++];
            let out = '';
            while (pos < text.length) {
                const ch = text[pos++];
                if (ch === quote) return out;
                if (ch === '\n') fail('newline in string');
                out += ch === '\\' ? readEscape() : ch;
            }
            return fail('unterminated string');
        }

        function readNumber() {
            JSON5_NUMBER_RE.lastIndex = pos;
            const match = JSON5_NUMBER_RE.exec(text);
            if (!match) fail(`unexpected token '${peek()}'`);
            pos += match[0].length;
            const sign = match[0][0] === '-' ? -1 : 1;
            const body = match[0].replace(/^[+-]/, '');
            if (body === 'Infinity') return sign * Infinity;
            if (body === 'NaN') return NaN;
            return sign * (/^0x/i.test(body) ? parseInt(body, 16) : parseFloat(body));
        }

        function readKey() {
            skipSpace();
            if (peek() === '"' || peek() === "'") return readString();
            JSON5_IDENT_RE.lastIndex = pos;
            const match = JSON5_IDENT_RE.exec(text);
            if (!match) fail('expected key');
            pos += match[0].length;
            return match[0];
        }

        /** Reads a comma separated list up to `close`; a trailing comma is allowed. */
        function readList(close, readItem) {
            pos++;
            for (;;) {
                skipSpace();
                if (peek() === close) { pos++; return; }
                readItem();
                skipSpace();
                if (peek() === ',') { pos++; continue; }
                if (peek() === close) { pos++; return; }
                fail(`expected ',' or '${close}'`);
            }
        }

        function readObject() {
            const obj = {};
            readList('}', () => {
                const key = readKey();
                skipSpace();
                if (text[pos++] !== ':') fail("expected ':'");
                const value = readValue();
                // Assigning "__proto__" would swap the object's prototype instead of creating a key.
                if (key !== '__proto__') obj[key] = value;
            });
            return obj;
        }

        function readArray() {
            const arr = [];
            readList(']', () => arr.push(readValue()));
            return arr;
        }

        function readValue() {
            skipSpace();
            const ch = peek();
            if (ch === '{') return readObject();
            if (ch === '[') return readArray();
            if (ch === '"' || ch === "'") return readString();
            const literal = JSON5_LITERALS.find(([word]) => text.startsWith(word, pos));
            if (literal) { pos += literal[0].length; return literal[1]; }
            return readNumber();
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
     * Serializes in Plasticity's own config style (unquoted keys, single quotes, trailing commas, 4 spaces),
     * so saved files stay readable by Plasticity and diff cleanly against its own writes.
     * @param {any} value
     * @param {string} [indent]
     * @returns {string}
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

    // ══════════════════════════════════════════════════════════════
    // 5. CONFIG FILES (read, backup, atomic write)
    // ══════════════════════════════════════════════════════════════
    const CONFIG_FILES = ['settings.json', 'keymap.json'];
    const KEYMAP_FILE = 'keymap.json';
    const CONFIG_DIR = path.join(os.homedir(), '.plasticity', 'config', 'v2');
    // Same folder and limit as CommandHub, so both mods share one bounded backup history.
    const BACKUP_DIR = path.join(CONFIG_DIR, 'pcmc-backups');
    const MAX_BACKUPS_PER_FILE = 10;

    function fileMtime(filePath) {
        try { return fs.existsSync(filePath) ? fs.statSync(filePath).mtimeMs : -1; } catch (e) { return -1; }
    }

    /**
     * Reads and parses one config file.
     * @param {string} filename
     * @returns {{filename: string, filePath: string, exists: boolean, ok: boolean, data: object|null, mtime: number, error: Error|null}}
     *          `ok: false` means the file exists but must not be overwritten.
     */
    function readConfigFile(filename) {
        const filePath = path.join(CONFIG_DIR, filename);
        const base = { filename, filePath, exists: false, ok: false, data: null, mtime: fileMtime(filePath), error: null };
        try {
            if (!fs.existsSync(filePath)) return { ...base, ok: true, data: {} };
            const parsed = parseConfigText(fs.readFileSync(filePath, 'utf-8'));
            if (parsed.ok && isPlainObject(parsed.value)) return { ...base, exists: true, ok: true, data: parsed.value };
            return { ...base, exists: true, error: parsed.error || new Error('root is not an object') };
        } catch (e) {
            return { ...base, exists: true, error: e };
        }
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
            // The legacy one-time .bak is kept as the oldest known-good copy.
            const legacyBak = filePath + '.bak';
            if (!fs.existsSync(legacyBak)) fs.copyFileSync(filePath, legacyBak);
            if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
            const baseName = path.basename(filePath);
            const stamp = new Date().toISOString().replace(/[:.]/g, '-');
            fs.copyFileSync(filePath, path.join(BACKUP_DIR, `${baseName}.${stamp}.bak`));
            pruneBackups(baseName);
            return true;
        } catch (e) {
            log('error', 'Backup failed, write aborted:', filePath, e);
            return false;
        }
    }

    /** Writes via temp file + rename so a crash never leaves a half-written config. */
    function writeConfigAtomic(filePath, data) {
        const tmpPath = filePath + '.pcmc-tmp';
        try {
            if (!backupConfig(filePath)) return false;
            fs.writeFileSync(tmpPath, stringifyJson5(data) + '\n', 'utf-8');
            fs.renameSync(tmpPath, filePath);
            return true;
        } catch (e) {
            log('error', 'Config write failed:', filePath, e);
            try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch (err) { /* nothing left to clean */ }
            return false;
        }
    }

    // ══════════════════════════════════════════════════════════════
    // 6. KEYMAP MODEL (nested file <-> flat rows)
    // ══════════════════════════════════════════════════════════════
    /**
     * Flattens `{context: {hotkey: command}}` into editable rows.
     * @param {object} data
     * @returns {{context: string, hotkey: string, command: string}[]}
     */
    function flattenKeymap(data) {
        return Object.entries(data)
            .filter(([, hotkeys]) => isPlainObject(hotkeys))
            .flatMap(([context, hotkeys]) => Object.entries(hotkeys).map(([hotkey, command]) => ({ context, hotkey, command })));
    }

    const hasContent = (row) => Boolean((row.command || '').trim() || (row.hotkey || '').trim());

    /**
     * Rebuilds the nested keymap from rows and reports rows that cannot be stored.
     * @param {object[]} rows
     * @param {object} original loaded file, its non-context entries are preserved as is.
     * @returns {{data: object, dropped: string[], duplicates: string[]}}
     */
    function collapseKeymap(rows, original) {
        const data = Object.fromEntries(Object.entries(original).filter(([, v]) => !isPlainObject(v)));
        const dropped = [];
        const duplicates = [];
        rows.forEach(row => {
            const context = (row.context || '').trim();
            const hotkey = (row.hotkey || '').trim();
            if (!context || !hotkey) {
                if (hasContent(row)) dropped.push(row.command || row.hotkey);
                return;
            }
            if (!isPlainObject(data[context])) data[context] = {};
            if (hasOwn(data[context], hotkey)) duplicates.push(`${context}: ${hotkey}`);
            data[context][hotkey] = row.command;
        });
        return { data, dropped, duplicates };
    }

    const DIRECTIVE_VALUES = ['unset!', 'abort!', 'native!'];
    const isDirective = (command) => DIRECTIVE_VALUES.includes(command);
    const COMMAND_NAME_RE = /^[\w-]+$/;
    const SELECTOR_PATTERNS = [
        { kind: 'command', re: /^\[command='([\w-]+)'\](?: plasticity-viewport)?$/ },
        { kind: 'gizmo', re: /^body\[gizmo='([\w-]+)'\](?: plasticity-viewport)?$/ },
        { kind: 'idle', re: /^body:not\(\[gizmo\]\)(?: plasticity-viewport)?$/ },
        { kind: 'orbit', re: /^orbit-controls$/ }
    ];
    // Seen in Plasticity's own keymap; used when the installed default keymap cannot be read.
    const FALLBACK_COMMAND_NAMES = ['move', 'move-item', 'move-empty', 'duplicate', 'move-control-point', 'move-edge', 'move-face',
        'rotate', 'rotate-item', 'rotate-empty', 'rotate-control-point', 'rotate-face'];

    const splitSelector = (selector) => String(selector || '').split(',').map(part => part.trim()).filter(Boolean);
    const selectorKey = (selector) => splitSelector(selector).sort().join(', ');

    /** Builds the context selector Plasticity uses for gizmo keys of the given commands. */
    const commandSelector = (names) => names.map(name => `[command='${name}'] plasticity-viewport`).join(', ');

    /**
     * Classifies one comma-separated part of a context selector.
     * @param {string} part
     * @returns {{kind: 'command'|'gizmo'|'idle'|'orbit'|'raw', value: string}}
     */
    function describeSelectorPart(part) {
        const pattern = SELECTOR_PATTERNS.find(p => p.re.test(part));
        if (!pattern) return { kind: 'raw', value: part };
        return { kind: pattern.kind, value: part.match(pattern.re)[1] || '' };
    }

    /**
     * Writes `directive` for every key into the context of `names`, reusing a context with the same set of selectors.
     * Existing rows for the same key in that context are overwritten instead of duplicated.
     * @returns {string} the context the keys were written to.
     */
    function applyBlockRule(rows, names, keys, directive) {
        const target = commandSelector(names);
        const existing = rows.find(r => selectorKey(r.context) === selectorKey(target));
        const context = existing ? existing.context : target;
        keys.forEach(hotkey => {
            const row = rows.find(r => r.context === context && r.hotkey === hotkey);
            if (row) row.command = directive;
            else rows.push({ context, hotkey, command: directive });
        });
        return context;
    }

    /** Command names that appear in `[command='...']` selectors of the given keymaps. */
    function extractCommandNames(selectors) {
        return selectors.flatMap(splitSelector).map(describeSelectorPart)
            .filter(p => p.kind === 'command').map(p => p.value);
    }

    const KEY_NAMES = {
        ' ': 'space', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Escape: 'escape',
        Enter: 'enter', Tab: 'tab', Backspace: 'backspace', Delete: 'delete', Home: 'home', End: 'end',
        PageUp: 'pageup', PageDown: 'pagedown', Insert: 'insert'
    };
    const MODIFIER_KEYS = ['Control', 'Shift', 'Alt', 'Meta'];

    /**
     * Converts a keydown into Plasticity's keystroke notation ("ctrl-shift-x").
     * Letters and digits come from `code`, so Shift does not turn "1" into "!" or "x" into "X".
     * @param {{key: string, code?: string, ctrlKey: boolean, altKey: boolean, shiftKey: boolean, metaKey: boolean}} e
     * @returns {string|null} null for a bare modifier press.
     */
    function keystrokeFromEvent(e) {
        if (!e.key || MODIFIER_KEYS.includes(e.key)) return null;
        const code = e.code || '';
        let key = KEY_NAMES[e.key] || e.key.toLowerCase();
        if (/^Key[A-Z]$/.test(code)) key = code.slice(3).toLowerCase();
        else if (/^Digit\d$/.test(code)) key = code.slice(5);
        const mods = [['ctrl', e.ctrlKey], ['alt', e.altKey], ['shift', e.shiftKey], ['cmd', e.metaKey]]
            .filter(([, on]) => on).map(([mod]) => mod);
        return mods.concat(key).join('-');
    }

    let defaultKeymapCache = null;

    function readDefaultKeymap() {
        try {
            if (!api.process || !api.process.execPath) return {};
            const filePath = path.join(path.dirname(api.process.execPath), 'resources', 'app', '.webpack', 'main', 'config', 'keymap.json');
            if (!fs.existsSync(filePath)) return {};
            const parsed = parseConfigText(fs.readFileSync(filePath, 'utf-8'));
            return parsed.ok && isPlainObject(parsed.value) ? parsed.value : {};
        } catch (e) {
            log('warn', 'Default keymap is not readable:', e);
            return {};
        }
    }

    /** Keymap of the installed Plasticity build; read once because the file only changes on update. */
    function getDefaultKeymap() {
        if (!defaultKeymapCache) defaultKeymapCache = readDefaultKeymap();
        return defaultKeymapCache;
    }

    function getDefaultKeymapCommands() {
        return Object.values(getDefaultKeymap()).filter(isPlainObject).flatMap(Object.values)
            .filter(cmd => typeof cmd === 'string' && !cmd.endsWith('!'));
    }

    function getKnownCommands(rows) {
        const all = rows.map(r => r.command).concat(getDefaultKeymapCommands(), PLASTICITY_EVENTS);
        return Array.from(new Set(all.filter(cmd => typeof cmd === 'string' && cmd && !cmd.endsWith('!')))).sort();
    }

    /** Commands that can own context keys, from both keymaps; falls back to the known gizmo commands. */
    const COMMAND_PREFIX = 'command:';

    /**
     * Every command that can own context keys: names from `[command='...']` selectors of both keymaps,
     * the known gizmo commands and every known `command:*` id.
     */
    function getContextCommandNames(rows) {
        const fromSelectors = extractCommandNames(Object.keys(getDefaultKeymap()).concat(rows.map(r => r.context)));
        // A running command exposes its id without the "command:" prefix in the [command] attribute.
        const fromIds = getKnownCommands(rows)
            .filter(id => id.startsWith(COMMAND_PREFIX))
            .map(id => id.slice(COMMAND_PREFIX.length))
            .filter(name => COMMAND_NAME_RE.test(name));
        return Array.from(new Set(fromSelectors.concat(FALLBACK_COMMAND_NAMES, fromIds))).sort();
    }

    // ══════════════════════════════════════════════════════════════
    // 7. UI HELPERS
    // ══════════════════════════════════════════════════════════════
    const DANGER_COLOR = 'rgb(var(--red-500, 239 68 68))';
    const GROUP_BG = 'rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.3))';
    const GROUP_BG_HOVER = 'rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 0.4))';
    const GROUP_HEADER_CSS = `display:flex; align-items:center; gap:6px; padding:6px 8px; border-radius:4px; cursor:pointer; background:${GROUP_BG}; transition:0.2s; margin-bottom:4px;`;
    const GROUP_BODY_CSS = 'margin-left:10px; padding-left:10px; border-left:1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 0.5)); padding-top:4px; padding-bottom:4px;';
    const GROUP_TITLE_CSS = 'text-transform:capitalize; font-size:13px; font-weight:bold; color:rgb(var(--neutral-200));';
    const COUNT_CSS = 'font-size:11px; color:rgb(var(--neutral-500)); margin-left:auto;';
    const ROW_CSS = 'display:flex; gap:8px; padding:4px 0; align-items:center;';
    const MUTED_CSS = 'font-size:12px; color:rgb(var(--neutral-500)); font-family:monospace;';
    const ERROR_CSS = 'color:rgb(var(--red-400, 248 113 113)); text-align:center; padding:20px; white-space:pre-wrap;';
    const DATALIST_ID = 'config-editor-commands';

    /** Creates an element with inline styles and properties. */
    function el(tag, cssText = '', props = {}) {
        const node = Object.assign(DOC.createElement(tag), props);
        if (cssText) node.style.cssText = cssText;
        return node;
    }

    /** Icon button; clicks never reach a parent group header, so buttons do not toggle it. */
    function iconButton(icon, title, onClick, color) {
        const btn = el('button', color ? `color:${color};` : '', { className: 'pcmc-icon-btn', title, innerHTML: icon });
        btn.onclick = (e) => { e.stopPropagation(); onClick(e); };
        return btn;
    }

    function toast(message, type = 'info') {
        const ui = window.PCMC_UI;
        if (ui && typeof ui.showToast === 'function') return ui.showToast(message, type);
        log(type === 'error' ? 'error' : 'log', message);
    }

    /**
     * Asks an OK/Cancel question through PCMC_UI.
     * @param {string} message
     * @param {{danger?: boolean}} [options]
     * @returns {Promise<boolean>} true when confirmed.
     */
    function confirmAsync(message, { danger = false } = {}) {
        const ui = window.PCMC_UI;
        if (!ui || typeof ui.showDialog !== 'function') return Promise.resolve(window.confirm(message));
        return new Promise(resolve => ui.showDialog(t('title'), message, [
            { label: t('btn_cancel'), action: () => resolve(false) },
            { label: t('btn_ok'), primary: true, danger, action: () => resolve(true) }
        ]));
    }

    /**
     * Collapsible group shared by the settings and keymap editors.
     * @param {Node[]} headerNodes placed after the chevron.
     * @param {boolean} expanded initial state.
     * @returns {{root: HTMLElement, body: HTMLElement}}
     */
    function createGroup(headerNodes, expanded) {
        const root = el('div', 'margin-bottom:6px;');
        const header = el('div', GROUP_HEADER_CSS);
        header.onmouseenter = () => { header.style.background = GROUP_BG_HOVER; };
        header.onmouseleave = () => { header.style.background = GROUP_BG; };
        const chevron = el('span', 'width:14px; display:flex; flex-shrink:0; color:rgb(var(--neutral-400)); transition:transform 0.2s;', { innerHTML: ICONS.chevron });
        const body = el('div', GROUP_BODY_CSS);
        const setExpanded = (on) => {
            body.style.display = on ? 'block' : 'none';
            chevron.style.transform = on ? 'rotate(90deg)' : 'none';
        };
        header.onclick = () => setExpanded(body.style.display === 'none');
        header.append(chevron, ...headerNodes);
        setExpanded(expanded);
        root.append(header, body);
        return { root, body };
    }

    function showBodyMessage(container, text) {
        container.replaceChildren(el('div', ERROR_CSS, { textContent: text }));
    }

    const humanize = (key) => key.replace(/_/g, ' ');

    /** Shows or hides a node; `important` beats theme rules such as `.pcmc-input { display: ... !important }`. */
    function setShown(node, shown) {
        if (shown) node.style.removeProperty('display');
        else node.style.setProperty('display', 'none', 'important');
    }

    // ══════════════════════════════════════════════════════════════
    // 8. EVENT PICKER MODAL
    // ══════════════════════════════════════════════════════════════
    const EVENT_ITEM_CSS = 'padding:8px 12px; cursor:pointer; border-bottom:1px solid rgb(var(--neutral-800)); font-size:13px; color:rgb(var(--neutral-300));';
    const PICKER_STEPS = { ArrowDown: 1, ArrowUp: -1 };
    let eventModal = null;
    let eventItems = [];
    let activeEventIndex = -1;
    let lastPointer = null;

    function hideEventModal() {
        if (eventModal) eventModal.style.display = 'none';
    }

    /** Highlights one item; scrolling only follows the keyboard, so hovering never moves the list. */
    function setActiveEvent(index, scroll) {
        eventItems.forEach((li, i) => {
            li.style.background = i === index ? 'rgb(var(--accent-600))' : 'transparent';
            li.style.color = i === index ? 'white' : 'rgb(var(--neutral-300))';
        });
        activeEventIndex = index;
        if (scroll && eventItems[index]) eventItems[index].scrollIntoView({ block: 'nearest' });
    }

    function pickEvent(eventName) {
        const target = eventModal.targetInput;
        if (target) {
            target.value = eventName;
            target.dispatchEvent(new Event('change', { bubbles: true }));
        }
        hideEventModal();
    }

    /**
     * True only for a real pointer move. Chrome fires synthetic mouse events when the list re-renders
     * under a resting cursor; reacting to them would steal the keyboard selection.
     */
    function isRealPointerMove(e) {
        const moved = lastPointer !== null && (lastPointer.x !== e.screenX || lastPointer.y !== e.screenY);
        lastPointer = { x: e.screenX, y: e.screenY };
        return moved;
    }

    function createEventItem(eventName, index) {
        const li = el('li', EVENT_ITEM_CSS, { textContent: eventName });
        li.onmousemove = (e) => { if (isRealPointerMove(e)) setActiveEvent(index, false); };
        li.onclick = () => pickEvent(eventName);
        return li;
    }

    function populateEventList(list, filter) {
        const needle = filter.toLowerCase();
        const commands = getKnownCommands(Array.isArray(currentConfig) ? currentConfig : []);
        eventItems = commands.filter(e => e.toLowerCase().includes(needle)).map(createEventItem);
        list.replaceChildren(...eventItems);
        setActiveEvent(eventItems.length ? 0 : -1, true);
    }

    function handlePickerKey(e) {
        const step = PICKER_STEPS[e.key];
        if (step) {
            e.preventDefault();
            return setActiveEvent(Math.max(0, Math.min(eventItems.length - 1, activeEventIndex + step)), true);
        }
        if (e.key === 'Enter' && eventItems[activeEventIndex]) {
            e.preventDefault();
            return pickEvent(eventItems[activeEventIndex].textContent);
        }
        if (e.key === 'Escape') hideEventModal();
    }

    const LIST_CSS = 'list-style:none; padding:0; margin:0; flex:1; border:1px solid rgb(var(--neutral-700)); border-radius:4px; background:rgb(var(--neutral-900));';

    /**
     * Shared modal shell: overlay, window, heading and footer with a Cancel button.
     * Keys never reach Plasticity while the modal is focused, because it listens to keys globally.
     * @param {string} id
     * @param {string} title
     * @param {function(KeyboardEvent): void} [onKeyDown]
     * @returns {{overlay: HTMLElement, content: HTMLElement, footer: HTMLElement, hide: function(): void}}
     */
    function createModalShell(id, title, onKeyDown) {
        const overlay = el('div', 'position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.7); z-index:10007; display:none; align-items:center; justify-content:center;', { id });
        const win = el('div', 'width:500px; max-height:75vh; display:flex; flex-direction:column; padding:20px; box-shadow:0 20px 50px rgba(0,0,0,0.5);', { className: 'pcmc-window' });
        const content = el('div', 'display:flex; flex-direction:column; flex:1; min-height:0; gap:10px;');
        const footer = el('div', 'margin-top:15px; padding:0; border:none; justify-content:flex-end; gap:8px;', { className: 'pcmc-window-footer' });
        const hide = () => { overlay.style.display = 'none'; };
        footer.appendChild(el('button', '', { className: 'pcmc-btn', textContent: t('btn_cancel'), onclick: hide }));
        win.append(el('h4', 'margin:0 0 15px; font-size:16px;', { textContent: title }), content, footer);
        overlay.appendChild(win);
        DOC.body.appendChild(overlay);
        ['keydown', 'keyup', 'keypress'].forEach(name => overlay.addEventListener(name, (e) => {
            e.stopPropagation();
            if (name === 'keydown' && onKeyDown) onKeyDown(e);
        }));
        overlay.addEventListener('click', (e) => { if (e.target === overlay) hide(); });
        return { overlay, content, footer, hide };
    }

    function createEventSelectorModal() {
        if (eventModal) return;
        const shell = createModalShell('config-editor-event-modal', t('modal_title'), handlePickerKey);
        eventModal = shell.overlay;
        eventModal.addEventListener('mousemove', isRealPointerMove);
        const search = el('input', 'width:100%;', { type: 'search', className: 'pcmc-input', placeholder: t('modal_search') });
        const list = el('ul', LIST_CSS, { className: 'pcmc-scroll-area' });
        shell.content.append(search, list);
        search.addEventListener('input', () => populateEventList(list, search.value));
    }

    /**
     * Opens the command picker (keymap, default keymap and known events); arrows + Enter pick from the keyboard.
     * The chosen name is written into `targetInput` with a change event.
     */
    function openEventPicker(targetInput) {
        createEventSelectorModal();
        const search = eventModal.querySelector('input[type="search"]');
        search.value = '';
        // Rebuilt on every open because the keymap rows may have gained new commands.
        populateEventList(eventModal.querySelector('ul'), '');
        eventModal.targetInput = targetInput;
        lastPointer = null;
        eventModal.style.display = 'flex';
        setTimeout(() => search.focus(), 50);
    }

    // ══════════════════════════════════════════════════════════════
    // 9. STATE, LOAD & SAVE
    // ══════════════════════════════════════════════════════════════
    let activeConfigFile = CONFIG_FILES[0];
    let loadedFile = null;
    let currentConfig = {};
    let panel = null;
    let panelBody = null;
    let saveButton = null;
    let addGroupButton = null;
    let blockKeysButton = null;
    let triggerButton = null;
    let baselineText = null;

    /** Key-order independent text, so regrouping rows by context does not count as an edit. */
    function canonicalText(value) {
        if (Array.isArray(value)) return `[${value.map(canonicalText).join(',')}]`;
        if (isPlainObject(value)) return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonicalText(value[k])}`).join(',')}}`;
        return typeof value === 'number' ? stringifyNumber(value) : String(JSON.stringify(value));
    }

    /** Keymap is compared by rows, not by the collapsed file: rows without a hotkey are dropped there but are still edits. */
    function snapshotText() {
        if (loadedFile.filename !== KEYMAP_FILE) return canonicalText(currentConfig);
        return canonicalText(currentConfig.filter(hasContent).map(r => canonicalText([r.context, r.hotkey, r.command])).sort());
    }

    function resetBaseline() {
        baselineText = loadedFile && loadedFile.ok ? snapshotText() : null;
    }

    function isDirty() {
        return baselineText !== null && snapshotText() !== baselineText;
    }

    /** Resolves true when there is nothing to lose or the user agreed to discard the edits. */
    function confirmLeave() {
        return isDirty() ? confirmAsync(t('confirm_discard'), { danger: true }) : Promise.resolve(true);
    }

    function setFileControls(isKeymap, writable) {
        const keymapDisplay = isKeymap && writable ? 'inline-block' : 'none';
        if (addGroupButton) addGroupButton.style.display = keymapDisplay;
        if (blockKeysButton) blockKeysButton.style.display = keymapDisplay;
        if (saveButton) saveButton.disabled = !writable;
    }

    /** Loads a config file into the editor; an unreadable file is shown as an error and locked against saving. */
    function switchToTab(filename) {
        activeConfigFile = filename;
        panel.querySelectorAll('.pcmc-tab-btn').forEach(tab => tab.classList.toggle('active', tab.dataset.filename === filename));
        const isKeymap = filename === KEYMAP_FILE;
        // The wizard edits the rows of the current file; they are replaced on reload.
        closeBlockKeysWizard();
        baselineText = null;
        loadedFile = readConfigFile(filename);
        if (loadedFile.ok && !loadedFile.exists && !isKeymap) loadedFile = { ...loadedFile, ok: false };
        setFileControls(isKeymap, loadedFile.ok);

        if (!loadedFile.exists && !isKeymap) return showBodyMessage(panelBody, `${t('msg_file_not_found')} ${filename}`);
        if (!loadedFile.ok) {
            log('error', `Unreadable ${filename}, left untouched:`, loadedFile.error);
            return showBodyMessage(panelBody, `${t('msg_unreadable')} ${filename}\n${loadedFile.error ? loadedFile.error.message : ''}`);
        }
        if (isKeymap) {
            currentConfig = flattenKeymap(loadedFile.data);
            buildKeymapEditor(currentConfig, panelBody);
        } else {
            currentConfig = loadedFile.data;
            buildSettingsEditor(currentConfig, panelBody);
        }
        resetBaseline();
    }

    /** Tab click: reloading a file would drop edits, so unsaved changes are confirmed first. */
    async function openTab(filename) {
        if (!(await confirmLeave())) return;
        switchToTab(filename);
    }

    function collectSaveData(file) {
        if (file.filename !== KEYMAP_FILE) return { data: currentConfig, warnings: [] };
        const { data, dropped, duplicates } = collapseKeymap(currentConfig, file.data);
        const warnings = [];
        if (dropped.length) warnings.push(`${t('warn_dropped_rows')} ${dropped.join(', ')}`);
        if (duplicates.length) warnings.push(`${t('warn_duplicate_hotkeys')} ${duplicates.join(', ')}`);
        return { data, warnings };
    }

    async function confirmAll(messages) {
        for (const message of messages) {
            if (!(await confirmAsync(message))) return false;
        }
        return true;
    }

    /** Saves the active file after warnings and an external-change check; never writes an unreadable file. */
    async function saveConfigFile() {
        const file = loadedFile;
        if (!file || !file.ok) return toast(t('msg_save_blocked'), 'error');
        const { data, warnings } = collectSaveData(file);
        if (!(await confirmAll(warnings))) return;
        // Plasticity and CommandHub write these files too; a stale snapshot would silently erase their changes.
        const changedOnDisk = fileMtime(file.filePath) !== file.mtime;
        if (changedOnDisk && !(await confirmAsync(t('confirm_overwrite'), { danger: true }))) return;
        if (!writeConfigAtomic(file.filePath, data)) return toast(t('msg_error'), 'error');
        file.mtime = fileMtime(file.filePath);
        file.data = data;
        if (file === loadedFile) resetBaseline();
        toast(t('msg_saved'), 'success');
    }

    // ══════════════════════════════════════════════════════════════
    // 10. KEYMAP EDITOR
    // ══════════════════════════════════════════════════════════════
    const CTX_INPUT_CSS = 'flex:1; background:transparent; border:none; color:rgb(var(--neutral-200)); font-weight:bold; font-family:monospace; font-size:12px; outline:none; margin-right:10px;';
    const CTX_LABEL_CSS = 'flex:1; font-size:12px; font-weight:bold; color:rgb(var(--neutral-200)); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-right:10px;';
    const HOTKEY_CSS = 'width:140px; text-align:center; font-family:monospace; color:rgb(var(--accent-400)); background:rgb(var(--accent-900-rgb, var(--accent-900)) / 0.2);';

    function buildCommandDatalist(rows) {
        const list = el('datalist', '', { id: DATALIST_ID });
        list.append(...getKnownCommands(rows).map(cmd => el('option', '', { value: cmd })));
        return list;
    }

    /** Directive -> UI label, tooltip and badge color. */
    const DIRECTIVES = {
        'unset!': { label: 'dir_unset', tip: 'dir_unset_tip', color: 'var(--yellow-400, 250 204 21)' },
        'abort!': { label: 'dir_abort', tip: 'dir_abort_tip', color: 'var(--red-400, 248 113 113)' },
        'native!': { label: 'dir_native', tip: 'dir_native_tip', color: 'var(--blue-400, 96 165 250)' }
    };
    const ACTION_COMMAND = 'command';
    const BADGE_CSS = (color) => `flex:1; padding:3px 8px; border-radius:4px; font-size:12px; cursor:help; color:rgb(${color}); background:rgb(${color} / 0.12); border:1px solid rgb(${color} / 0.4);`;

    function buildActionSelect(row, onChange) {
        const select = el('select', 'width:150px; flex-shrink:0;', { className: 'pcmc-input config-editor-action' });
        const options = [[ACTION_COMMAND, t('act_command')]].concat(DIRECTIVE_VALUES.map(d => [d, t(DIRECTIVES[d].label)]));
        select.append(...options.map(([value, label]) => el('option', '', { value, textContent: label })));
        select.value = isDirective(row.command) ? row.command : ACTION_COMMAND;
        select.onchange = () => onChange(select.value);
        return select;
    }

    function buildDirectiveBadge(directive) {
        const info = DIRECTIVES[directive];
        return el('span', BADGE_CSS(info.color), { className: 'config-editor-directive', textContent: directive, title: t(info.tip) });
    }

    function buildCommandField(row) {
        const cmdInp = el('input', 'flex:1;', { className: 'pcmc-input', value: row.command == null ? '' : String(row.command) });
        cmdInp.setAttribute('list', DATALIST_ID);
        cmdInp.onchange = () => { row.command = cmdInp.value; };
        return [cmdInp, iconButton(ICONS.lightning, t('tip_select_event'), () => openEventPicker(cmdInp))];
    }

    function switchRowAction(row, action) {
        if (action !== ACTION_COMMAND) {
            // Remembered so switching back to "Run command" restores what was typed.
            if (!isDirective(row.command)) row.lastCommand = row.command;
            row.command = action;
            return;
        }
        row.command = row.lastCommand || '';
    }

    function buildKeymapRow(row, rows, rerender) {
        const line = el('div', ROW_CSS, { className: 'config-editor-row' });
        const select = buildActionSelect(row, (action) => {
            switchRowAction(row, action);
            line.replaceWith(buildKeymapRow(row, rows, rerender));
        });
        const middle = isDirective(row.command) ? [buildDirectiveBadge(row.command)] : buildCommandField(row);
        const hkInp = el('input', HOTKEY_CSS, { className: 'pcmc-input', value: row.hotkey || '' });
        hkInp.onchange = () => { row.hotkey = hkInp.value.trim(); };
        const delBtn = iconButton(ICONS.trash, t('tip_delete'), async () => {
            if (!(await confirmAsync(`${t('confirm_del')} "${row.command || ''}"?`, { danger: true }))) return;
            const idx = rows.indexOf(row);
            if (idx > -1) rows.splice(idx, 1);
            rerender();
        }, DANGER_COLOR);
        line.append(select, ...middle, hkInp, delBtn);
        return line;
    }

    const humanizeId = (id) => id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, ' ');

    /**
     * Human-readable context name, e.g. "During command: Move, Duplicate".
     * @returns {string|null} null when the selector has parts the editor does not understand.
     */
    function describeContext(selector) {
        const parts = splitSelector(selector).map(describeSelectorPart);
        if (!parts.length || parts.some(p => p.kind === 'raw')) return null;
        const valuesOf = (kind) => parts.filter(p => p.kind === kind).map(p => humanizeId(p.value));
        const labels = [];
        if (valuesOf('command').length) labels.push(`${t('ctx_command')} ${valuesOf('command').join(', ')}`);
        if (valuesOf('gizmo').length) labels.push(`${t('ctx_gizmo')} ${valuesOf('gizmo').join(', ')}`);
        if (parts.some(p => p.kind === 'idle')) labels.push(t('ctx_idle'));
        if (parts.some(p => p.kind === 'orbit')) labels.push(t('ctx_orbit'));
        return labels.join(' / ');
    }

    /** Renames a context; merging into an existing one is confirmed. Resolves false when cancelled. */
    async function renameContext(rows, from, to) {
        if (to === from) return false;
        if (rows.some(r => r.context === to) && !(await confirmAsync(`${t('confirm_merge_context')} "${to}"`))) return false;
        rows.filter(r => r.context === from).forEach(r => { r.context = to; });
        return true;
    }

    /** Readable label plus the raw selector, which stays hidden behind the edit button unless it is not understood. */
    function buildContextTitle(context, rows, rerender) {
        const description = describeContext(context);
        const ctxInput = el('input', CTX_INPUT_CSS, { className: 'pcmc-input config-editor-context', value: context });
        ctxInput.onclick = (e) => e.stopPropagation();
        ctxInput.onchange = async () => {
            if (await renameContext(rows, context, ctxInput.value.trim())) return rerender();
            ctxInput.value = context;
        };
        if (!description) return [ctxInput];
        const label = el('span', `${CTX_LABEL_CSS}`, { className: 'config-editor-context-label', textContent: description, title: context });
        let editing = false;
        setShown(ctxInput, false);
        const editBtn = iconButton(ICONS.edit, t('tip_edit_selector'), () => {
            editing = !editing;
            setShown(ctxInput, editing);
            setShown(label, !editing);
            if (editing) ctxInput.focus();
        });
        return [label, ctxInput, editBtn];
    }

    function buildKeymapGroup(context, rows, rerender) {
        const addBtn = iconButton(ICONS.plus, t('btn_add_key'), () => {
            rows.push({ context, hotkey: '', command: '' });
            rerender();
        });
        const group = createGroup([...buildContextTitle(context, rows, rerender), addBtn], true);
        rows.filter(r => r.context === context).forEach(row => group.body.appendChild(buildKeymapRow(row, rows, rerender)));
        return group.root;
    }

    /**
     * Renders keymap rows grouped by context. Rows are mutated in place and collapsed back on save.
     * @param {object[]} rows
     * @param {HTMLElement} container
     */
    function buildKeymapEditor(rows, container) {
        // Stable sort keeps the file order inside each context.
        rows.sort((a, b) => (a.context || '').localeCompare(b.context || ''));
        const rerender = () => buildKeymapEditor(rows, container);
        const contexts = Array.from(new Set(rows.map(r => r.context)));
        container.replaceChildren(buildCommandDatalist(rows), ...contexts.map(ctx => buildKeymapGroup(ctx, rows, rerender)));
    }

    function uniqueContextName(rows) {
        const existing = new Set(rows.map(r => r.context));
        let name = 'new-context';
        for (let i = 1; existing.has(name); i++) name = `new-context-${i}`;
        return name;
    }

    function addKeymapGroup() {
        if (activeConfigFile !== KEYMAP_FILE || !Array.isArray(currentConfig)) return;
        currentConfig.push({ command: '', hotkey: '', context: uniqueContextName(currentConfig) });
        buildKeymapEditor(currentConfig, panelBody);
    }

    // ══════════════════════════════════════════════════════════════
    // 10b. BLOCK KEYS WIZARD
    // ══════════════════════════════════════════════════════════════
    const SECTION_CSS = 'font-size:11px; font-weight:bold; color:rgb(var(--neutral-400)); text-transform:uppercase; margin-top:6px; display:flex; gap:8px;';
    const CHIP_CSS = 'display:inline-flex; align-items:center; gap:4px; padding:2px 4px 2px 8px; border-radius:4px; font-family:monospace; font-size:12px; color:rgb(var(--accent-400)); background:rgb(var(--neutral-800)); border:1px solid rgb(var(--neutral-600));';
        const WIZARD_MODES = ['abort!', 'unset!'];
    const SIDE_WINDOW_WIDTH = 420;
    const SIDE_WINDOW_GAP = 8;
    // Bare Tab moves focus and bare Enter confirms dialogs in Plasticity; recording them by accident breaks both.
    const IGNORED_BARE_KEYS = ['Tab', 'Enter'];
    let wizardWindow = null;

    function sectionTitle(key, extra) {
        const title = el('div', SECTION_CSS, { textContent: t(key) });
        if (extra) title.appendChild(extra);
        return title;
    }

    /** Places a window next to the editor panel: right if it fits, else left, else on the side with more room. */
    function positionBeside(win, width) {
        const rect = panel.getBoundingClientRect();
        const roomRight = window.innerWidth - rect.right - SIDE_WINDOW_GAP;
        const roomLeft = rect.left - SIDE_WINDOW_GAP;
        const useRight = roomRight >= width || (roomLeft < width && roomRight >= roomLeft);
        const left = useRight
            ? Math.min(rect.right + SIDE_WINDOW_GAP, window.innerWidth - width)
            : Math.max(0, rect.left - SIDE_WINDOW_GAP - width);
        Object.assign(win.style, { left: `${Math.max(0, left)}px`, top: `${Math.max(0, rect.top)}px`, height: `${rect.height}px` });
    }

    /**
     * Non-modal window docked beside the editor; it closes only through its own buttons or Escape,
     * so clicks in the editor or the viewport never dismiss it.
     * @returns {{win: HTMLElement, content: HTMLElement, footer: HTMLElement, close: function(): void, onClose: function(function): void}}
     */
    function createSideWindow(id, title) {
        const win = el('div', `position:fixed; width:${SIDE_WINDOW_WIDTH}px; display:flex; flex-direction:column; overflow:hidden;`, { id, className: 'pcmc-window' });
        const cleanups = [];
        const close = () => {
            cleanups.splice(0).forEach(fn => fn());
            win.remove();
        };
        const head = el('div', 'padding:10px 15px; align-items:center;', { className: 'pcmc-window-header' });
        head.append(el('span', 'font-weight:bold; font-size:14px; flex:1; color:rgb(var(--neutral-200));', { textContent: title }), iconButton(ICONS.close, t('btn_cancel'), close));
        const content = el('div', 'padding:15px; flex:1; display:flex; flex-direction:column; gap:8px; min-height:0; overflow:auto;');
        const footer = el('div', 'justify-content:flex-end; gap:8px;', { className: 'pcmc-window-footer' });
        footer.appendChild(el('button', '', { className: 'pcmc-btn', textContent: t('btn_cancel'), onclick: close }));
        win.append(head, content, footer);
        ['keydown', 'keyup', 'keypress'].forEach(name => win.addEventListener(name, (e) => {
            e.stopPropagation();
            if (name === 'keydown' && e.key === 'Escape') close();
        }));
        DOC.body.appendChild(win);
        if (window.PCMC_UI && window.PCMC_UI.makeDraggable) window.PCMC_UI.makeDraggable(win, head);
        if (window.PCMC_UI && window.PCMC_UI.bringWindowToFront) window.PCMC_UI.bringWindowToFront(win);
        positionBeside(win, SIDE_WINDOW_WIDTH);
        return { win, content, footer, close, onClose: (fn) => cleanups.push(fn) };
    }

    function buildCommandCheckbox(name, selected, onToggle) {
        const label = el('label', 'display:flex; gap:8px; align-items:center; padding:3px 0; cursor:pointer; font-size:13px;');
        const box = el('input', '', { type: 'checkbox', checked: selected.has(name), value: name });
        box.onchange = () => {
            if (box.checked) selected.add(name); else selected.delete(name);
            onToggle();
        };
        label.append(box, el('span', '', { textContent: humanizeId(name) }), el('span', MUTED_CSS, { textContent: name }));
        return label;
    }

    function buildCommandChecklist(names, selected) {
        const counter = el('span', 'font-weight:normal; text-transform:none; color:rgb(var(--accent-400));');
        const updateCounter = () => { counter.textContent = `${t('wiz_selected')} ${selected.size} / ${names.length}`; };
        const search = el('input', 'width:100%; flex-shrink:0;', { type: 'search', className: 'pcmc-input', placeholder: t('wiz_search') });
        const list = el('div', `${LIST_CSS} flex:1 1 auto; min-height:160px; overflow:auto; padding:4px 8px;`, { className: 'pcmc-scroll-area config-editor-wizard-commands' });
        const render = () => {
            const needle = search.value.toLowerCase();
            const visible = names.filter(name => name.includes(needle) || humanizeId(name).toLowerCase().includes(needle));
            list.replaceChildren(...visible.map(name => buildCommandCheckbox(name, selected, updateCounter)));
        };
        search.addEventListener('input', render);
        render();
        updateCounter();
        return [sectionTitle('wiz_commands', counter), search, list];
    }

    function buildKeyChip(key, onRemove) {
        const chip = el('span', CHIP_CSS, { className: 'config-editor-key-chip', textContent: key });
        chip.appendChild(iconButton(ICONS.close, t('tip_delete'), onRemove));
        return chip;
    }

    /**
     * Keydown handler for the recorder. It runs on window in the capture phase, before Plasticity's keymap,
     * which otherwise consumes every key that is already bound and the recorder never sees it.
     */
    function createRecorderKeyHandler(keys, stop, renderChips) {
        return (e) => {
            const bare = !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey;
            e.preventDefault();
            e.stopImmediatePropagation();
            if (e.key === 'Escape') return stop();
            if (bare && IGNORED_BARE_KEYS.includes(e.key)) return;
            const stroke = keystrokeFromEvent(e);
            if (stroke && !keys.includes(stroke)) { keys.push(stroke); renderChips(); }
        };
    }

    /** Swallows keyup/keypress while recording, so Plasticity does not react to the second half of a press. */
    function swallowKey(e) {
        e.preventDefault();
        e.stopImmediatePropagation();
    }

    /**
     * Key recorder that does not depend on focus: Plasticity moves focus back to the viewport,
     * which used to detach a focus-based listener before the first key arrived.
     * A click on the field starts recording; Escape, a click elsewhere or closing the wizard stops it.
     * @returns {{nodes: HTMLElement[], stop: function(): void}}
     */
    function buildKeyRecorder(keys) {
        const chips = el('div', 'display:flex; flex-wrap:wrap; gap:6px; flex-shrink:0;');
        const renderChips = () => chips.replaceChildren(...keys.map((key, i) => buildKeyChip(key, () => { keys.splice(i, 1); renderChips(); })));
        const capture = el('div', `${HOTKEY_CSS} width:100%; flex-shrink:0; cursor:pointer; padding:6px; box-sizing:border-box; user-select:none;`, { className: 'pcmc-input config-editor-key-capture', textContent: t('wiz_record') });
        let recording = false;
        const onOutsidePointer = (e) => { if (!capture.contains(e.target)) stop(); };
        const onKey = createRecorderKeyHandler(keys, () => stop(), renderChips);
        const setListeners = (method) => {
            window[method]('keydown', onKey, true);
            window[method]('keyup', swallowKey, true);
            window[method]('keypress', swallowKey, true);
            window[method]('pointerdown', onOutsidePointer, true);
        };
        function start() {
            if (recording) return;
            recording = true;
            setListeners('addEventListener');
            capture.textContent = t('wiz_recording');
            capture.style.outline = '2px solid rgb(var(--accent-500, 59 130 246))';
            log('log', 'Key recorder started');
        }
        function stop() {
            if (!recording) return;
            recording = false;
            setListeners('removeEventListener');
            capture.textContent = t('wiz_record');
            capture.style.outline = 'none';
        }
        capture.addEventListener('click', start);
        return { nodes: [capture, chips], stop };
    }

    function buildModeChoice(state) {
        const wrap = el('div', 'display:flex; flex-direction:column; gap:4px; flex-shrink:0;');
        WIZARD_MODES.forEach(directive => {
            const label = el('label', 'display:grid; grid-template-columns:auto 1fr; column-gap:8px; align-items:center; cursor:pointer; font-size:13px;');
            const radio = el('input', '', { type: 'radio', name: 'config-editor-wizard-mode', value: directive, checked: state.mode === directive });
            radio.onchange = () => { state.mode = directive; };
            const hint = el('span', 'grid-column:2; font-size:11px; color:rgb(var(--neutral-500));', { textContent: t(DIRECTIVES[directive].tip) });
            label.append(radio, el('span', '', { textContent: `${t(DIRECTIVES[directive].label)} (${directive})` }), hint);
            wrap.appendChild(label);
        });
        return wrap;
    }

    const parseCustomCommands = (text) => text.split(/[\s,]+/).map(part => part.trim()).filter(Boolean);

    function applyWizard(state, customText, close) {
        const custom = parseCustomCommands(customText);
        const invalid = custom.filter(name => !COMMAND_NAME_RE.test(name));
        // Command ids end up inside a CSS selector; anything but [\w-] could break or widen it.
        if (invalid.length) return toast(`${t('wiz_err_custom')} ${invalid.join(', ')}`, 'error');
        const names = Array.from(new Set([...state.selected, ...custom])).sort();
        if (!names.length) return toast(t('wiz_err_commands'), 'error');
        if (!state.keys.length) return toast(t('wiz_err_keys'), 'error');
        applyBlockRule(currentConfig, names, state.keys, state.mode);
        buildKeymapEditor(currentConfig, panelBody);
        close();
        toast(t('wiz_applied'), 'success');
    }

    function closeBlockKeysWizard() {
        if (wizardWindow) wizardWindow.close();
        wizardWindow = null;
    }

    /** Side window that writes unset!/abort! for chosen keys into the context of chosen commands; built fresh on every open. */
    function openBlockKeysWizard() {
        if (activeConfigFile !== KEYMAP_FILE || !Array.isArray(currentConfig)) return;
        closeBlockKeysWizard();
        const state = { selected: new Set(), keys: [], mode: WIZARD_MODES[0] };
        const side = createSideWindow('config-editor-block-wizard', t('wiz_title'));
        const recorder = buildKeyRecorder(state.keys);
        side.onClose(recorder.stop);
        const custom = el('input', 'width:100%; flex-shrink:0;', { className: 'pcmc-input config-editor-wizard-custom', placeholder: t('wiz_custom') });
        side.content.append(
            ...buildCommandChecklist(getContextCommandNames(currentConfig), state.selected), custom,
            sectionTitle('wiz_keys'), ...recorder.nodes,
            sectionTitle('wiz_mode'), buildModeChoice(state));
        const apply = el('button', '', { className: 'pcmc-btn pcmc-btn-primary', textContent: t('wiz_apply') });
        apply.onclick = () => applyWizard(state, custom.value, closeBlockKeysWizard);
        side.footer.appendChild(apply);
        wizardWindow = side;
    }

    // ══════════════════════════════════════════════════════════════
    // 11. SETTINGS EDITOR
    // ══════════════════════════════════════════════════════════════
    const LABEL_CSS = 'text-transform:capitalize; font-size:13px; color:rgb(var(--neutral-300)); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;';
    const CONTROL_ROW_CSS = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; padding:4px 0; border-bottom:1px solid rgba(255,255,255,0.05);';
    const COMMAND_ID_RE = /^[\w-]+:\S/;

    function createSwitch(value, commit) {
        const wrapper = el('label', '', { className: 'pcmc-switch pcmc-switch-sm' });
        const inp = el('input', '', { type: 'checkbox', checked: value });
        inp.onchange = () => commit(inp.checked);
        wrapper.append(inp, el('span', '', { className: 'pcmc-switch-slider' }));
        return wrapper;
    }

    function createNumberInput(value, commit, width) {
        const inp = el('input', `width:${width || '80px'};`, { type: 'number', className: 'pcmc-input', value: String(value) });
        inp.step = Number.isInteger(value) ? '1' : 'any';
        let last = value;
        inp.onchange = () => {
            const next = parseFloat(inp.value);
            // An empty or invalid field would otherwise be saved as NaN and break Plasticity's setting.
            if (!Number.isFinite(next)) {
                inp.value = String(last);
                return toast(t('msg_invalid_number'), 'error');
            }
            last = next;
            commit(next);
        };
        return inp;
    }

    function createTextInput(value, commit, width) {
        const inp = el('input', `width:${width || '160px'};`, { type: 'text', className: 'pcmc-input', value });
        inp.onchange = () => commit(inp.value);
        return inp;
    }

    /**
     * Editor control for a primitive value.
     * @returns {HTMLElement|null} null for values without an editor (null, undefined).
     */
    function createValueInput(value, commit, width) {
        if (typeof value === 'boolean') return createSwitch(value, commit);
        if (typeof value === 'number') return createNumberInput(value, commit, width);
        if (typeof value === 'string') return createTextInput(value, commit, width);
        return null;
    }

    function createInputControl(owner, key) {
        const row = el('div', CONTROL_ROW_CSS);
        const label = el('div', 'display:flex; align-items:center; gap:6px; margin-right:10px; overflow:hidden;');
        const restartIcon = el('span', 'color:rgb(var(--neutral-600)); cursor:help; display:flex; flex-shrink:0;', { innerHTML: ICONS.restart, title: t('tip_restart') });
        label.append(el('span', LABEL_CSS, { textContent: humanize(key) }), restartIcon);
        const control = createValueInput(owner[key], (v) => { owner[key] = v; })
            || el('span', MUTED_CSS, { textContent: String(owner[key]) });
        row.append(label, control);
        return row;
    }

    function createArrayItemRow(items, index, withPicker, rerender) {
        const line = el('div', ROW_CSS);
        const input = createValueInput(items[index], (v) => { items[index] = v; }, '100%');
        const holder = el('div', 'flex:1; min-width:0;');
        holder.appendChild(input);
        line.appendChild(holder);
        if (withPicker) line.appendChild(iconButton(ICONS.lightning, t('tip_select_event'), () => openEventPicker(input)));
        line.appendChild(iconButton(ICONS.trash, t('tip_delete'), () => { items.splice(index, 1); rerender(); }, DANGER_COLOR));
        return line;
    }

    function defaultItemFor(items) {
        const sample = items.find(isPrimitive);
        if (typeof sample === 'number') return 0;
        if (typeof sample === 'boolean') return false;
        return '';
    }

    function renderArrayItems(items, body, countLabel, withPicker) {
        const rerender = () => renderArrayItems(items, body, countLabel, withPicker);
        const rows = items.map((_, index) => createArrayItemRow(items, index, withPicker, rerender));
        const addBtn = el('button', 'margin-top:4px;', { className: 'pcmc-btn', textContent: t('btn_add_item') });
        addBtn.onclick = () => { items.push(defaultItemFor(items)); rerender(); };
        body.replaceChildren(...rows, addBtn);
        countLabel.textContent = String(items.length);
    }

    /** Arrays of primitives are editable item by item; nested arrays and objects are shown read-only. */
    function createArrayGroup(owner, key) {
        const items = owner[key];
        const countLabel = el('span', COUNT_CSS, { textContent: String(items.length) });
        const group = createGroup([el('span', GROUP_TITLE_CSS, { textContent: humanize(key) }), countLabel], false);
        if (!items.every(isPrimitive)) {
            group.body.append(el('div', MUTED_CSS, { textContent: t('msg_array_readonly') }),
                el('pre', `${MUTED_CSS} white-space:pre-wrap; word-break:break-all;`, { textContent: JSON.stringify(items, null, 2) }));
            return group.root;
        }
        // Command lists (e.g. CommandPalette.favorites) get the event picker next to each item.
        const withPicker = items.length > 0 && items.every(v => typeof v === 'string' && COMMAND_ID_RE.test(v));
        renderArrayItems(items, group.body, countLabel, withPicker);
        return group.root;
    }

    function createObjectGroup(key, value) {
        const group = createGroup([el('span', GROUP_TITLE_CSS, { textContent: humanize(key) })], false);
        appendSettingsEntries(value, group.body);
        return group.root;
    }

    function createSettingNode(owner, key) {
        const value = owner[key];
        if (isPlainObject(value)) return createObjectGroup(key, value);
        if (Array.isArray(value)) return createArrayGroup(owner, key);
        return createInputControl(owner, key);
    }

    function appendSettingsEntries(obj, container) {
        container.append(...Object.keys(obj).map(key => createSettingNode(obj, key)));
    }

    /**
     * Renders settings.json as collapsible groups; edits mutate `data` in place.
     * @param {object} data
     * @param {HTMLElement} container
     */
    function buildSettingsEditor(data, container) {
        container.replaceChildren();
        appendSettingsEntries(data, container);
    }

    // ══════════════════════════════════════════════════════════════
    // 12. PANEL
    // ══════════════════════════════════════════════════════════════
    const MAX_PANEL_HEIGHT = 800;
    const DEFAULT_PANEL_SIZE = { width: 600, height: 600 };

    function closeOpenDropdowns() {
        panel.querySelectorAll('.pcmc-select').forEach(sel => { if (sel._pcmc_dropdown_close) sel._pcmc_dropdown_close(); });
    }

    function rememberPanelSize() {
        const rect = panel.getBoundingClientRect();
        if (rect.width > 50 && rect.height > 50) {
            api.storage.set('config_editor_size', { width: rect.width, height: Math.min(rect.height, MAX_PANEL_HEIGHT) });
        }
    }

    function showPanel() {
        panel.style.display = 'flex';
        if (window.PCMC_UI && window.PCMC_UI.bringWindowToFront) window.PCMC_UI.bringWindowToFront(panel);
        switchToTab(activeConfigFile);
    }

    function hidePanel() {
        closeBlockKeysWizard();
        closeOpenDropdowns();
        rememberPanelSize();
        panel.style.display = 'none';
    }

    /** Opens or closes the editor; closing with unsaved edits asks first because reopening reloads from disk. */
    async function togglePanel() {
        if (!panel) createPanel();
        if (panel.style.display === 'none') return showPanel();
        if (await confirmLeave()) hidePanel();
    }

    function getInitialPanelRect() {
        const saved = api.storage.get('config_editor_size');
        const valid = saved && typeof saved.width === 'number' && typeof saved.height === 'number';
        const size = valid ? saved : DEFAULT_PANEL_SIZE;
        const height = Math.min(size.height, MAX_PANEL_HEIGHT);
        return {
            width: size.width,
            height,
            left: Math.max(0, Math.round((window.innerWidth - size.width) / 2)),
            top: Math.max(0, Math.round((window.innerHeight - height) / 2))
        };
    }

    function buildTabs() {
        const tabs = el('div', 'margin-bottom:0; border-bottom:none; background:transparent;', { className: 'config-editor-tabs pcmc-tabs-header' });
        CONFIG_FILES.forEach(filename => {
            const tab = el('button', '', { className: 'pcmc-tab-btn', textContent: filename.replace('.json', '') });
            tab.dataset.filename = filename;
            tab.classList.toggle('active', filename === activeConfigFile);
            tab.addEventListener('click', () => openTab(filename));
            tabs.appendChild(tab);
        });
        return tabs;
    }

    function buildPanelHeader() {
        const head = el('div', 'padding:10px 15px 0 15px; align-items:flex-end;', { className: 'pcmc-window-header' });
        const tabsSlot = el('div', 'flex-grow:1; margin-bottom:0; display:flex; align-items:flex-end;');
        const title = el('span', 'font-weight:bold; font-size:14px; margin-left:auto; margin-right:15px; margin-bottom:8px; color:rgb(var(--neutral-200));', { textContent: t('title'), title: `v${VERSION}` });
        tabsSlot.append(buildTabs(), title);
        const closeBtn = el('button', 'background:none; border:none; color:rgb(var(--neutral-400)); cursor:pointer; padding:4px; display:flex; align-items:center; margin-bottom:6px; z-index:1;', { innerHTML: ICONS.close, onclick: togglePanel });
        closeBtn.onmouseenter = () => { closeBtn.style.color = 'rgb(var(--neutral-50))'; };
        closeBtn.onmouseleave = () => { closeBtn.style.color = 'rgb(var(--neutral-400))'; };
        head.append(tabsSlot, closeBtn);
        return head;
    }

    function buildPanelFooter() {
        const footer = el('div', 'justify-content:space-between;', { className: 'pcmc-window-footer' });
        addGroupButton = el('button', 'display:none;', { className: 'pcmc-btn', textContent: t('btn_add_group'), title: t('btn_add_group'), onclick: addKeymapGroup });
        blockKeysButton = el('button', 'display:none;', { className: 'pcmc-btn config-editor-block-keys', textContent: t('btn_block_keys'), title: t('wiz_title'), onclick: openBlockKeysWizard });
        saveButton = el('button', '', { className: 'pcmc-btn pcmc-btn-primary', textContent: t('btn_save'), onclick: saveConfigFile });
        const left = el('div', 'display:flex; gap:8px;');
        left.append(addGroupButton, blockKeysButton);
        footer.append(left, saveButton);
        return footer;
    }

    function createPanel() {
        if (panel) return;
        const rect = getInitialPanelRect();
        panel = el('div', `width:${rect.width}px; height:${rect.height}px; max-height:${MAX_PANEL_HEIGHT}px; top:${rect.top}px; left:${rect.left}px; display:none; resize:both; overflow:hidden;`, { id: 'config-editor-panel', className: 'pcmc-window' });
        // Plasticity listens to keys globally; typing in the editor must not trigger its shortcuts.
        ['keydown', 'keyup', 'keypress'].forEach(name => panel.addEventListener(name, (e) => e.stopPropagation()));

        const head = buildPanelHeader();
        if (window.PCMC_UI && window.PCMC_UI.makeDraggable) window.PCMC_UI.makeDraggable(panel, head);
        panelBody = el('div', 'padding:15px; flex-grow:1;', { className: 'theme-editor-body pcmc-scroll-area' });
        panel.append(head, panelBody, buildPanelFooter());
        DOC.body.appendChild(panel);
    }

    function createTriggerButton() {
        if (triggerButton) return;
        const idle = { background: 'rgb(var(--neutral-800))', color: 'rgb(var(--neutral-400))' };
        const hover = { background: 'rgb(var(--neutral-700))', color: 'rgb(var(--neutral-100))' };
        triggerButton = el('button', `
            position:fixed; bottom:20px; right:100px;
            width:40px; height:40px; border-radius:50%;
            background:${idle.background}; border:1px solid rgb(var(--neutral-600));
            color:${idle.color}; cursor:pointer; display:flex; align-items:center; justify-content:center;
        `, { id: 'config-editor-button', title: t('title'), innerHTML: ICONS.config_editor });
        triggerButton.onmouseenter = () => Object.assign(triggerButton.style, hover);
        triggerButton.onmouseleave = () => Object.assign(triggerButton.style, idle);
        triggerButton.addEventListener('click', togglePanel);
        DOC.body.appendChild(triggerButton);
    }

    function boot() {
        loadTranslations();
        createTriggerButton();
        log('log', `v${VERSION} initialized.`);
    }

    if (DOC.readyState === 'loading') {
        DOC.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

})();
