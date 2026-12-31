/**
 * Compact Command Bar (PCMC)
 *
 * Collapses Plasticity's command dialog (command-log) into a single compact row
 * that spawns near the cursor, can follow it while Alt is held and can be pinned.
 */
(function () {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    const MOD_VERSION = '1.2.0';
    const GLOBAL_KEY = '__pcmcCompactCommandBar';
    const LOG_PREFIX = '[PCMC][CompactCommandBar]';

    const log = (...args) => console.log(LOG_PREFIX, ...args);
    const warn = (...args) => console.warn(LOG_PREFIX, ...args);
    const logError = (...args) => console.error(LOG_PREFIX, ...args);

    // Hot reload: without this the old observer and global listeners keep running
    // next to the new ones and every dialog gets two controllers.
    if (window[GLOBAL_KEY] && typeof window[GLOBAL_KEY].dispose === 'function') {
        try { window[GLOBAL_KEY].dispose(); } catch (e) { warn('Previous instance dispose failed', e); }
    }

    /* ═══════════════════════════════════════════════════════════════
       Constants
       ═══════════════════════════════════════════════════════════════ */

    const ICONS = {
        dragDots: '<svg width="10" height="16" viewBox="0 0 10 16" fill="none"><circle cx="2" cy="2" r="1.5" fill="currentColor"/><circle cx="2" cy="6" r="1.5" fill="currentColor"/><circle cx="2" cy="10" r="1.5" fill="currentColor"/><circle cx="2" cy="14" r="1.5" fill="currentColor"/><circle cx="8" cy="2" r="1.5" fill="currentColor"/><circle cx="8" cy="6" r="1.5" fill="currentColor"/><circle cx="8" cy="10" r="1.5" fill="currentColor"/><circle cx="8" cy="14" r="1.5" fill="currentColor"/></svg>',
        lock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M16 12H17.4C17.7314 12 18 12.2686 18 12.6V19.4C18 19.7314 17.7314 20 17.4 20H6.6C6.26863 20 6 19.7314 6 19.4V12.6C6 12.2686 6.26863 12 6.6 12H8M16 12V8C16 6.66667 15.2 4 12 4C8.8 4 8 6.66667 8 8V12M16 12H8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        chevronDown: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="6 9 12 15 18 9"></polyline></svg>',
        compactToggle: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>',
        selectArrow: '<svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="6 9 12 15 18 9"></polyline></svg>',
        spoiler: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="transition: transform 150ms ease;"><polyline points="9 18 15 12 9 6"></polyline></svg>',
        pointer: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>'
    };

    const KEYS = {
        pinned: 'pcmc_compact_is_pinned',
        pinnedX: 'pcmc_compact_pinned_x',
        pinnedY: 'pcmc_compact_pinned_y',
        prefPrefix: 'pcmc_compact_pref_',
        legacyPrefixes: ['pcmc_compact_pref_', 'pcmc_compact_pos_']
    };

    const LAYOUT = {
        estWidth: 350,
        estHeight: 34,
        padding: 10,
        cursorOffset: 100,
        bottomZone: 130,
        attachDelayMs: 150,
        followTempMs: 300,
        inputPollMs: 500
    };

    const INPUT_WIDTH = { narrow: 56, wide: 84, wideAfterChars: 4 };
    const SELECT_WIDTH = { short: 70, long: 84, longAfterChars: 8 };

    const CLS = {
        active: 'pcmc-compact-log-active',
        bodyActive: 'pcmc-compact-layout-active',
        spoilerOpen: 'pcmc-spoiler-open',
        dialogRoot: 'pcmc-command-dialog-root',
        replaced: 'pcmc-dropdown-replaced',
        selectWrapper: 'pcmc-custom-select-wrapper',
        selectValue: 'pcmc-custom-select-value',
        dropdown: 'pcmc-compact-select-dropdown',
        spoilerBtn: 'pcmc-spoiler-btn',
        promptIndicator: 'pcmc-compact-prompt-indicator',
        wrapTwoWords: 'pcmc-wrap-two-words'
    };

    const ATTR = {
        ownTitle: 'data-pcmc-title',
        forcedOpen: 'data-pcmc-forced-open',
        fixedWidth: 'data-pcmc-width'
    };

    const SEL = {
        innerPanel: '.group.rounded-lg',
        header: '.flex.h-4.items-center.justify-between',
        actionButtons: '.flex.gap-1.justify-between.items-center',
        buttonGroup: '.flex.bg-black-50-alpha',
        textInputs: 'input[type="text"], input[type="number"]',
        inputContainer: '.relative.flex.flex-row',
        headerSpan: 'span.h-6.text-black-300'
    };

    const ACTIVE_BUTTON_CLASSES = ['bg-black-600', 'bg-neutral-600', 'bg-gray-600'];
    const ACTIVE_BUTTON_STATES = ['active', 'on'];

    const COMMAND_KEY_OVERRIDES = {
        'TWOPOINTSPHERE': 'SPHERE', 'CENTERCIRCLE': 'CIRCLE',
        'TWOPOINTCIRCLE': 'CIRCLE', 'THREEPOINTCIRCLE': 'CIRCLE',
        'CENTERRECTANGLE': 'RECTANGLE', 'CORNERRECTANGLE': 'RECTANGLE',
        'THREEPOINTRECTANGLE': 'RECTANGLE'
    };

    /**
     * Dialogs that always stay in Plasticity's native layout. MATERIAL hosts Reference_Manager's
     * panel (file picker, sections, sequence player), which does not fit a single compact row.
     * Keys are command names as produced by getCommandNameFromTag (MATERIAL-80-DIALOG -> MATERIAL).
     */
    const COMPACT_BLACKLIST = new Set(['MATERIAL']);

    /* ═══════════════════════════════════════════════════════════════
       Lifecycle helpers
       ═══════════════════════════════════════════════════════════════ */

    /**
     * Collects event listener registrations so they can be removed in one call.
     * @returns {{add: Function, removeAll: Function}}
     */
    function createListenerBag() {
        const entries = [];
        return {
            add(target, type, fn, options) {
                target.addEventListener(type, fn, options);
                entries.push(() => target.removeEventListener(type, fn, options));
            },
            removeAll() {
                entries.splice(0).forEach(remove => remove());
            }
        };
    }

    const moduleListeners = createListenerBag();

    /* ═══════════════════════════════════════════════════════════════
       CompactConfig: file-backed settings
       ═══════════════════════════════════════════════════════════════ */

    function resolveStorageDir(path) {
        if (api.env && api.env.data) return path.join(api.env.data, 'Storage');
        if (typeof __dirname !== 'undefined' && __dirname) return path.join(__dirname, '../../../Mods_data/Storage');
        return null;
    }

    function readJsonObject(fs, filePath) {
        if (!fs.existsSync(filePath)) return {};
        try {
            const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch (e) {
            // Keep the broken file: the next save would otherwise silently overwrite user settings.
            const brokenCopy = filePath + '.broken.json';
            try { fs.copyFileSync(filePath, brokenCopy); } catch (copyErr) { logError('Failed to back up broken config', copyErr); }
            warn('Config is not valid JSON, starting with defaults. Copy saved to', brokenCopy, e);
            return {};
        }
    }

    /** File-backed key/value store for the mod settings. */
    const CompactConfig = {
        data: {},
        filePath: null,
        initialized: false,

        /** Resolves the storage file and loads it once; failures are not retried so a broken file is not re-read on every get(). */
        init() {
            if (this.initialized) return;
            this.initialized = true;
            try {
                const fs = api.require('fs');
                const path = api.require('path');
                const dir = resolveStorageDir(path);
                if (!dir) return;
                if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
                this.filePath = path.join(dir, 'compact_command_bar_config.json');
                this.data = readJsonObject(fs, this.filePath);
            } catch (e) {
                logError('Failed to init storage', e);
            }
        },

        /** @returns {boolean} true when settings can be written to disk. */
        isPersistent() {
            this.init();
            return this.filePath !== null;
        },

        /** Returns a stored value or the default. */
        get(key, defaultVal) {
            this.init();
            return Object.prototype.hasOwnProperty.call(this.data, key) ? this.data[key] : defaultVal;
        },

        /** Returns a stored finite number or the default. */
        getNumber(key, defaultVal) {
            const value = Number(this.get(key, defaultVal));
            return Number.isFinite(value) ? value : defaultVal;
        },

        /** Stores a single value. */
        set(key, val) {
            return this.setMany({ [key]: val });
        },

        /**
         * Stores several values with a single disk write.
         * @returns {boolean} true when nothing changed or the write succeeded.
         */
        setMany(entries) {
            this.init();
            const changed = Object.entries(entries).filter(([k, v]) => this.data[k] !== v);
            if (changed.length === 0) return true;
            changed.forEach(([k, v]) => { this.data[k] = v; });
            return this.save();
        },

        /** Writes the settings file. @returns {boolean} success. */
        save() {
            if (!this.filePath) return false;
            try {
                api.require('fs').writeFileSync(this.filePath, JSON.stringify(this.data, null, 2));
                return true;
            } catch (e) {
                logError('Failed to write config', e);
                return false;
            }
        }
    };

    function collectLegacyEntries() {
        const entries = [];
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && KEYS.legacyPrefixes.some(prefix => key.startsWith(prefix))) {
                entries.push([key, localStorage.getItem(key)]);
            }
        }
        return entries;
    }

    /** Moves legacy localStorage keys into the file config; keys are dropped only after a successful write. */
    function migrateLegacyLocalStorage() {
        let legacy;
        try {
            legacy = collectLegacyEntries();
        } catch (e) {
            warn('localStorage unavailable, migration skipped', e);
            return;
        }
        if (legacy.length === 0) return;
        if (!CompactConfig.isPersistent()) {
            warn('File storage unavailable, legacy localStorage settings kept');
            return;
        }
        const values = Object.fromEntries(legacy.filter(([, v]) => v));
        if (!CompactConfig.setMany(values)) {
            warn('Legacy settings not written, localStorage left untouched');
            return;
        }
        legacy.forEach(([key]) => localStorage.removeItem(key));
        log('Migrated', legacy.length, 'legacy localStorage keys');
    }

    const isPinned = () => Boolean(CompactConfig.get(KEYS.pinned, false));
    const readModePref = (commandName) => CompactConfig.get(KEYS.prefPrefix + commandName, 'compact');
    const writeModePref = (commandName, compact) => CompactConfig.set(KEYS.prefPrefix + commandName, compact ? 'compact' : 'expanded');

    /* ═══════════════════════════════════════════════════════════════
       Global mouse tracker
       ═══════════════════════════════════════════════════════════════ */

    const latestMouse = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

    moduleListeners.add(window, 'mousemove', (e) => {
        latestMouse.x = e.clientX;
        latestMouse.y = e.clientY;
    }, { passive: true });

    /* ═══════════════════════════════════════════════════════════════
       CSS (injected via JS: ModManager does NOT inject .css files)
       ═══════════════════════════════════════════════════════════════ */

    const STYLE_ID = 'pcmc-compact-bar-styles';

    const STYLES = `
/* ─── 0. Micro-interactions ─── */

command-log.pcmc-compact-log-active button:active,
.pcmc-compact-option:active {
    transform: scale(0.97) !important;
}

command-log.pcmc-compact-log-active span,
command-log.pcmc-compact-log-active input,
command-log.pcmc-compact-log-active button {
    letter-spacing: 0.02em !important;
}

command-log.pcmc-compact-log-active input[type="text"]:focus,
command-log.pcmc-compact-log-active input[type="number"]:focus,
command-log.pcmc-compact-log-active .pcmc-compact-select-wrapper:focus {
    box-shadow: 0 0 12px var(--theme-accent-200-alpha, rgba(94, 106, 210, 0.2)) !important;
    border-color: var(--theme-accent-400-alpha, rgba(94, 106, 210, 0.4)) !important;
}

/* Make checked checkboxes glow */
command-log.pcmc-compact-log-active span.flex.flex-1.gap-1.items-center.h-6.text-black-300:has(> label > input[type="checkbox"]:checked) {
    box-shadow: 0 0 8px var(--theme-accent-300-alpha, rgba(94, 106, 210, 0.3)) !important;
}

.pcmc-compact-log-active {
    max-width: none !important;
    width: auto !important;
    left: 0 !important;
    top: 0 !important;
    bottom: auto !important;
    right: auto !important;
    max-height: none !important;
    overflow: visible !important;
    will-change: transform !important;
    transition: none !important; /* Override native Tailwind transition-all class */
}

command-log.pcmc-compact-log-active > div {
    max-width: none !important;
    width: auto !important;
    transition: none !important;
    transform: none !important;
    max-height: none !important;
    overflow: visible !important;
}

command-log.pcmc-compact-log-active * {
    transition: none !important;
    animation: none !important;
}

command-log.pcmc-compact-log-active .group.rounded-lg {
    padding: 3px 6px !important;
    flex-direction: row !important;
    flex-wrap: nowrap !important;
    align-items: center !important;
    gap: 4px !important;
    min-height: 30px !important; /* fits 24px controls plus 3px top/bottom padding */
    width: auto !important;
    max-width: 95vw !important;
    transition: none !important;
    transform: none !important;
    background-color: rgba(10, 10, 12, 0.45) !important;
    backdrop-filter: blur(20px) !important;
    border: 1px solid rgba(255, 255, 255, 0.08) !important;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 8px 32px rgba(0, 0, 0, 0.4) !important;
}

/* ─── 2. DOM Flattening (including nested button group wrappers & accordions) ─── */

command-log.pcmc-compact-log-active .group.rounded-lg > .flex.min-h-0,
command-log.pcmc-compact-log-active .group.rounded-lg .pt-2,
command-log.pcmc-compact-log-active .group.rounded-lg .overflow-y-scroll,
command-log.pcmc-compact-log-active .group.rounded-lg .overflow-y-scroll > *,
command-log.pcmc-compact-log-active .pcmc-command-dialog-root,
command-log.pcmc-compact-log-active .pcmc-command-dialog-root > .flex.flex-col,
command-log.pcmc-compact-log-active .pcmc-command-dialog-root .flex.flex-col.flex-1,
command-log.pcmc-compact-log-active .pcmc-command-dialog-root .flex.flex-col.gap-1,
command-log.pcmc-compact-log-active .flex.flex-row.gap-1:not(.relative),
command-log.pcmc-compact-log-active .switch-input,
command-log.pcmc-compact-log-active .flex.bg-black-50-alpha > div:not(.pcmc-custom-select-wrapper),
command-log.pcmc-compact-log-active .flex.bg-black-50-alpha div[class*="flex-1"],
command-log.pcmc-compact-log-active .flex.bg-black-50-alpha .group\\/wrapper,
command-log.pcmc-compact-log-active .detail-accordion,
command-log.pcmc-compact-log-active .detail-accordion > .grid,
command-log.pcmc-compact-log-active .detail-accordion > .grid > .overflow-hidden,
command-log.pcmc-compact-log-active .detail-accordion-content,
command-log.pcmc-compact-log-active .detail-accordion-content > div,
command-log.pcmc-compact-log-active .detail-accordion-content .flex.flex-col,
command-log.pcmc-compact-log-active div:has(> .text-overline),
command-log.pcmc-compact-log-active div:has(> .text-overline) > .grid,
command-log.pcmc-compact-log-active div:has(> .text-overline) .overflow-hidden,
command-log.pcmc-compact-log-active div:has(> .text-overline) .mt-2,
command-log.pcmc-compact-log-active div:has(> .text-overline) .flex.flex-col,
/* Stable builds may render the Advanced section as native details/Radix-style collapsibles. */
command-log.pcmc-compact-log-active details,
command-log.pcmc-compact-log-active details > div,
command-log.pcmc-compact-log-active details > div > div,
command-log.pcmc-compact-log-active details [class*="grid-rows-"],
command-log.pcmc-compact-log-active details [class*="overflow-hidden"],
command-log.pcmc-compact-log-active details [class*="flex-col"],
command-log.pcmc-compact-log-active [data-radix-collapsible-content],
command-log.pcmc-compact-log-active [data-radix-collapsible-content] > div,
command-log.pcmc-compact-log-active [data-radix-collapsible-content] [class*="grid-rows-"],
command-log.pcmc-compact-log-active [data-radix-collapsible-content] [class*="overflow-hidden"],
command-log.pcmc-compact-log-active [data-radix-collapsible-content] [class*="flex-col"],
command-log.pcmc-compact-log-active .pcmc-command-dialog-root .flex.flex-col:has(button[data-state]),
command-log.pcmc-compact-log-active .pcmc-command-dialog-root .flex.flex-col:has(input[type="checkbox"]),
command-log.pcmc-compact-log-active .pcmc-command-dialog-root .flex.flex-col:has(.switch-input) {
    display: contents !important;
}

/* ─── 3. Hidden Elements & Header Flattening ─── */

command-log.pcmc-compact-log-active .flex.h-4.items-center.justify-between,
command-log.pcmc-compact-log-active .h-px,
command-log.pcmc-compact-log-active .detail-accordion > .flex.justify-between,
command-log.pcmc-compact-log-active .detail-accordion > .flex.items-center.justify-between,
command-log.pcmc-compact-log-active .detail-accordion > button,
command-log.pcmc-compact-log-active .text-overline,
command-log.pcmc-compact-log-active details > summary,
command-log.pcmc-compact-log-active details > button,
command-log.pcmc-compact-log-active [data-radix-collapsible-trigger],
command-log.pcmc-compact-log-active button[aria-controls][aria-expanded]:has(svg):not(:has(input)),
command-log.pcmc-compact-log-active [role="button"][aria-controls][aria-expanded]:has(svg):not(:has(input)),
command-log.pcmc-compact-log-active plasticity-prompt .bg-accent-600 {
    display: none !important;
}

command-log.pcmc-compact-log-active .mod-injected-container.ps-settings-open {
    position: fixed !important;
    z-index: 100000 !important;
    display: flex !important;
    flex-direction: column !important;
    align-items: stretch !important;
    gap: 8px !important;
    top: var(--ps-popover-top) !important;
    left: var(--ps-popover-left) !important;
    width: 280px !important;
    max-width: calc(100vw - 16px) !important;
    max-height: min(420px, calc(100vh - var(--ps-popover-top) - 8px)) !important;
    overflow-y: auto !important;
    box-sizing: border-box !important;
    padding: 10px !important;
    border: 1px solid rgba(255, 255, 255, 0.12) !important;
    border-radius: 8px !important;
    background: rgba(28, 29, 32, 0.98) !important;
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.48) !important;
}

command-log.pcmc-compact-log-active .mod-injected-container.ps-settings-open details {
    display: block !important;
    width: 100% !important;
}

command-log.pcmc-compact-log-active .mod-injected-container.ps-settings-open details > summary {
    display: flex !important;
}

command-log.pcmc-compact-log-active .mod-injected-container.ps-settings-open details > div,
command-log.pcmc-compact-log-active .mod-injected-container.ps-settings-open .ps-visibility-settings {
    display: flex !important;
    flex-direction: column !important;
    align-items: stretch !important;
}

command-log.pcmc-compact-log-active .mod-injected-container:not(.ps-settings-open),
command-log.pcmc-compact-log-active .cmdhub-dialog-bar[hidden],
command-log.pcmc-compact-log-active .ps-visible-sections[hidden],
command-log.pcmc-compact-log-active .ps-remember-section[hidden] {
    display: none !important;
}

command-log.pcmc-compact-log-active .flex.gap-1.justify-between.items-center {
    display: inline-flex !important;
    flex-direction: row !important;
    align-items: center !important;
    gap: 4px !important;
    border-left: 1px solid rgba(255, 255, 255, 0.15) !important;
    padding-left: 6px !important;
    margin-left: 2px !important;
    flex-shrink: 0 !important;
}

command-log.pcmc-compact-log-active .pcmc-command-dialog-root .flex.items-center:has(button[data-state]),
command-log.pcmc-compact-log-active .pcmc-command-dialog-root .flex.items-center:has(input[type="checkbox"]) {
    display: inline-flex !important;
    flex-direction: row !important;
    align-items: center !important;
    gap: 4px !important;
    width: auto !important;
    min-width: 0 !important;
    height: 24px !important;
    flex-shrink: 0 !important;
}

command-log.pcmc-compact-log-active .flex.gap-1.justify-between.items-center button {
    height: 24px !important;
    width: 24px !important;
    min-width: 24px !important;
    padding: 0 !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    background-color: rgba(255, 255, 255, 0.08) !important;
    border: 1px solid rgba(255, 255, 255, 0.1) !important;
    border-radius: 4px !important;
    margin: 0 !important;
    cursor: pointer !important;
    transition: all 150ms cubic-bezier(0.16, 1, 0.3, 1) !important;
}

command-log.pcmc-compact-log-active .flex.gap-1.justify-between.items-center button:hover {
    background-color: rgba(255, 255, 255, 0.15) !important;
}

command-log.pcmc-compact-log-active .flex.gap-1.justify-between.items-center button > span {
    display: none !important;
}

/* Cancel button (First child) - displays styled native Esc text */
command-log.pcmc-compact-log-active .flex.gap-1.justify-between.items-center button:first-child .bg-black-100-alpha {
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    background: transparent !important;
    border: none !important;
    padding: 0 !important;
    font-size: 10px !important;
    font-weight: 600 !important;
    color: rgba(255, 255, 255, 0.7) !important;
    transition: color 150ms cubic-bezier(0.16, 1, 0.3, 1) !important;
}

command-log.pcmc-compact-log-active .flex.gap-1.justify-between.items-center button:first-child:hover .bg-black-100-alpha {
    color: #ffffff !important;
}

/* OK button (Last child) - gray background with accent-colored Enter icon */
command-log.pcmc-compact-log-active .flex.gap-1.justify-between.items-center button:last-child {
    color: rgb(var(--accent-600)) !important;
}

command-log.pcmc-compact-log-active .flex.gap-1.justify-between.items-center button:last-child:hover {
    color: rgb(var(--accent-400)) !important;
}

command-log.pcmc-compact-log-active .flex.gap-1.justify-between.items-center button:last-child .bg-black-100-alpha {
    display: contents !important;
}

command-log.pcmc-compact-log-active .flex.gap-1.justify-between.items-center button:last-child .bg-black-100-alpha svg {
    width: 14px !important;
    height: 14px !important;
}

/* Make headers display:contents so nested checkboxes are not hidden */
command-log.pcmc-compact-log-active span.h-6.text-black-300,
command-log.pcmc-compact-log-active .flex:has(> span.h-6) {
    display: contents !important;
}

/* Hide plain text label spans inside headers, EXCEPT when the header contains a checkbox label */
command-log.pcmc-compact-log-active span.h-6.text-black-300:not(:has(label)) > span:not(:has(*)),
command-log.pcmc-compact-log-active .flex:has(> span.h-6):not(:has(label)) > span:not(:has(*)) {
    display: none !important;
}

/* Style the preserved header text next to a checkbox (like a boolean) */
command-log.pcmc-compact-log-active span.h-6.text-black-300:has(label) > span:not(:has(svg)) {
    font-size: 8px !important;
    line-height: 10px !important;
    max-width: 80px !important;
    white-space: normal !important;
    display: -webkit-box !important;
    -webkit-line-clamp: 2 !important;
    -webkit-box-orient: vertical !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    text-align: right !important;
}

/* Hide info icon SVG spans that cause layout issues */
command-log.pcmc-compact-log-active span.flex.items-center.text-black-300:has(svg) {
    display: none !important;
}

/* ─── Spoiler Logic & Styling ─── */
/* Hide Presets and Esc/Enter container when spoiler is closed */
command-log.pcmc-compact-log-active:not(.pcmc-spoiler-open) .flex.gap-1.justify-between.items-center,
command-log.pcmc-compact-log-active:not(.pcmc-spoiler-open) .cmdhub-dialog-bar {
    display: none !important;
}

command-log.pcmc-compact-log-active .pcmc-spoiler-btn {
    height: 24px !important;
    width: 14px !important;
    min-width: 14px !important;
    padding: 0 !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    background-color: transparent !important;
    border: none !important;
    border-radius: 4px !important;
    color: rgba(255, 255, 255, 0.4) !important;
    margin: 0 4px 0 0 !important;
    cursor: pointer !important;
    transition: all 150ms cubic-bezier(0.16, 1, 0.3, 1) !important;
}

command-log.pcmc-compact-log-active .pcmc-spoiler-btn:hover {
    color: #fff !important;
}

command-log.pcmc-compact-log-active.pcmc-spoiler-open .pcmc-spoiler-btn {
    color: rgb(var(--accent-600)) !important;
}

command-log.pcmc-compact-log-active.pcmc-spoiler-open .pcmc-spoiler-btn svg {
    transform: rotate(180deg) !important;
    transition: transform 150ms ease !important;
}


/* ─── 4. Prompt → Compact Indicator (24px square, text at 12px, no border) ─── */

command-log.pcmc-compact-log-active plasticity-prompt {
    display: none !important;
}

.pcmc-compact-prompt-indicator {
    display: none;
    width: 24px;
    height: 24px;
    min-width: 24px;
    border-radius: 4px;
    background-color: rgb(var(--accent-900)) !important;
    border: none !important;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: bold;
    color: white;
    flex-shrink: 0;
    cursor: pointer;
    user-select: none;
    position: relative;
    overflow: hidden;
    box-sizing: border-box;
}

.pcmc-compact-prompt-indicator::before {
    content: '';
    position: absolute;
    left: 0; top: 4px; bottom: 4px;
    width: 2px;
    border-radius: 0 1px 1px 0;
    background: rgb(var(--accent-600));
}

command-log.pcmc-compact-log-active .pcmc-compact-prompt-indicator {
    display: flex !important;
}

/* ─── 5. Input Fields (56px wide default, 24px tall, themed background, no border, text at 12px) ─── */

command-log.pcmc-compact-log-active .relative.flex.flex-row:not(.gap-1) {
    position: relative !important;
    display: flex !important;
    width: 56px !important; /* Default width (twice the height of 24px) */
    min-width: 56px !important;
    max-width: 56px !important;
    height: 24px !important;
    border-radius: 4px !important;
    border: none !important;
    background-color: rgb(var(--neutral-50, 255 255 255) / 0.1) !important; /* INPUTS BG (10% opacity) */
    overflow: hidden !important;
    box-sizing: border-box !important;
    flex-shrink: 0 !important;
}

command-log.pcmc-compact-log-active .relative.flex.flex-row:has(input[hidden]) {
    display: none !important;
}

command-log.pcmc-compact-log-active .mod-container {
    width: 100% !important;
    height: 100% !important;
    display: flex !important;
    align-items: stretch !important;
}

command-log.pcmc-compact-log-active .enhanced-input-wrapper {
    border: none !important;
    background: transparent !important;
    padding: 0 !important;
    gap: 0 !important;
    box-shadow: none !important;
    width: 100% !important;
    height: 100% !important;
    display: flex !important;
    align-items: stretch !important;
}

/* Target inner input container wrapper div */
command-log.pcmc-compact-log-active .enhanced-input-wrapper > div {
    width: 100% !important;
    height: 100% !important;
    flex-grow: 1 !important;
    position: relative !important;
    display: flex !important;
}

/* Forcefully and completely hide all arrow, paste, divide, and other buttons inside the enhanced input wrapper */
command-log.pcmc-compact-log-active .enhanced-input-wrapper button,
command-log.pcmc-compact-log-active .input-arrow,
command-log.pcmc-compact-log-active .paste-button,
command-log.pcmc-compact-log-active .divide-button,
command-log.pcmc-compact-log-active .multiplier-indicator,
command-log.pcmc-compact-log-active .smart-gap-btn,
command-log.pcmc-compact-log-active .pcmc-reset-pos-btn,
command-log.pcmc-compact-log-active .history-btn,
command-log.pcmc-compact-log-active .lock-btn {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
    min-width: 0 !important;
    max-width: 0 !important;
    min-height: 0 !important;
    max-height: 0 !important;
    padding: 0 !important;
    margin: 0 !important;
    opacity: 0 !important;
    pointer-events: none !important;
}

/* Rule specifically targeting the native input color and font styling under compact mode */
command-log.pcmc-compact-log-active input[type="text"],
command-log.pcmc-compact-log-active input[type="number"],
command-log.pcmc-compact-log-active .enhanced-input-wrapper input {
    display: block !important;
    width: 100% !important;
    max-width: 100% !important; /* Force constraint */
    min-width: 0 !important;    /* Overrides any default min-width of 120px */
    height: 100% !important;
    font-size: 12px !important; /* TEXT REDUCED TO 12px */
    line-height: 24px !important; /* Centered vertically */
    padding: 0 !important; /* Reset padding completely */
    text-align: center !important; /* Centered horizontally */
    border: none !important;
    background: transparent !important;
    box-shadow: none !important;
    color: rgba(255, 255, 255, 0.85) !important; /* Visible light grey color */
    -webkit-text-fill-color: rgba(255, 255, 255, 0.85) !important; /* Required on webkit browsers */
    box-sizing: border-box !important;
}

/* Hide highlight overlay in compact mode (relying on native text rendering) */
command-log.pcmc-compact-log-active .highlight-display {
    display: none !important;
}

/* ─── 6. Button Groups (24px tall, themed background, no border, text at 12px) ─── */

command-log.pcmc-compact-log-active .flex.bg-black-50-alpha {
    display: inline-flex !important;
    gap: 0 !important;
    border-radius: 4px !important;
    border: none !important;
    background-color: rgb(var(--neutral-50, 255 255 255) / 0.04) !important; /* BUTTONS INACTIVE BG (4% opacity) */
    padding: 0 !important;
    width: auto !important;
    height: 24px !important;
    align-items: center !important;
    box-sizing: border-box !important;
    flex-shrink: 0 !important;
    overflow: hidden !important;
}

command-log.pcmc-compact-log-active .flex.bg-black-50-alpha .group\\/wrapper {
    width: auto !important;
    min-width: 0 !important;
}

command-log.pcmc-compact-log-active .flex.bg-black-50-alpha button {
    height: 24px !important; /* fits the full container height */
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    border-radius: 0 !important;
    width: auto !important;
    min-width: 24px !important;
    max-width: none !important;
    padding: 0 8px !important;
    box-sizing: border-box !important;
}

/* If button has no text span or has svg, make it square */
command-log.pcmc-compact-log-active .flex.bg-black-50-alpha button:not(:has(span)),
command-log.pcmc-compact-log-active .flex.bg-black-50-alpha button:has(svg) {
    width: 24px !important;
    min-width: 24px !important;
    max-width: 24px !important;
    padding: 0 !important;
}

command-log.pcmc-compact-log-active .flex.bg-black-50-alpha button span {
    display: inline-block !important;
    font-size: 12px !important; /* TEXT REDUCED TO 12px */
    white-space: nowrap !important;
    max-width: 80px !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
}

/* If the span is wrapping an SVG, make it flex-center the icon */
command-log.pcmc-compact-log-active .flex.bg-black-50-alpha button:has(svg) span {
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    width: 100% !important;
    height: 100% !important;
}

command-log.pcmc-compact-log-active .flex.bg-black-50-alpha button svg {
    width: 14px !important;
    height: 14px !important;
}

/* ─── 7. Standalone Buttons (24px tall, themed background, no border, text at 12px) ─── */

command-log.pcmc-compact-log-active button.size-6,
command-log.pcmc-compact-log-active button[data-state] {
    height: 24px !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    border-radius: 4px !important;
    border: none !important;
    background-color: rgb(var(--neutral-50, 255 255 255) / 0.04) !important; /* BUTTONS INACTIVE BG (4% opacity) */
    box-sizing: border-box !important;
    flex-shrink: 0 !important;
    width: auto !important;
    min-width: 24px !important;
    max-width: none !important;
    padding: 0 8px !important;
}

/* Make standalone buttons square if they have no text span or have svg */
command-log.pcmc-compact-log-active button.size-6:not(:has(span)),
command-log.pcmc-compact-log-active button[data-state]:not(:has(span)),
command-log.pcmc-compact-log-active button.size-6:has(svg),
command-log.pcmc-compact-log-active button[data-state]:has(svg) {
    width: 24px !important;
    min-width: 24px !important;
    max-width: 24px !important;
    padding: 0 !important;
}

command-log.pcmc-compact-log-active button.size-6 span,
command-log.pcmc-compact-log-active button[data-state] span {
    display: inline-block !important;
    font-size: 12px !important; /* TEXT REDUCED TO 12px */
    white-space: nowrap !important;
    max-width: 80px !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
}

command-log.pcmc-compact-log-active button.size-6 svg,
command-log.pcmc-compact-log-active button[data-state] svg {
    width: 14px !important;
    height: 14px !important;
}

/* ─── 7b. Active / Pressed button styles ─── */

command-log.pcmc-compact-log-active .bg-neutral-600,
command-log.pcmc-compact-log-active .bg-gray-600,
command-log.pcmc-compact-log-active .bg-black-600,
command-log.pcmc-compact-log-active button[data-state="active"],
command-log.pcmc-compact-log-active button[data-state="on"] {
    background-color: rgb(var(--neutral-600-rgb, var(--neutral-600, 75 85 99)) / var(--pcmc-neutral-600-opacity, 1)) !important;
}

/* ─── 8. Checkboxes (24px tall, text at 12px) ─── */

command-log.pcmc-compact-log-active label {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    width: auto !important;
    height: 24px !important;
    min-width: 0 !important;
    margin: 0 !important;
    padding: 0 4px !important;
    box-sizing: border-box !important;
    flex-shrink: 0 !important;
    gap: 5px !important;
}

/* Hide help/info icon SVGs (which have class size-3) */
command-log.pcmc-compact-log-active svg.size-3 {
    display: none !important;
}

/* ─── Checkboxes as Boolean Button Blocks ─── */
/* Make the header span look like our custom boolean button blocks */
command-log.pcmc-compact-log-active span.flex.flex-1.gap-1.items-center.h-6.text-black-300:has(> label > input[type="checkbox"]) {
    background-color: var(--theme-black-50-alpha) !important;
    border-radius: 4px !important;
    padding: 0 4px !important;
    height: 24px !important;
    display: inline-flex !important;
    flex-direction: row-reverse !important;
    align-items: center !important;
    justify-content: center !important;
    position: relative !important;
    cursor: pointer !important;
    box-sizing: border-box !important;
}

/* Active state for the button block */
command-log.pcmc-compact-log-active span.flex.flex-1.gap-1.items-center.h-6.text-black-300:has(> label > input[type="checkbox"]:checked) {
    background-color: var(--theme-accent-600) !important;
}

/* Make the label capture clicks for the entire block without hiding its contents */
command-log.pcmc-compact-log-active span.flex.flex-1.gap-1.items-center.h-6.text-black-300 > label:has(input[type="checkbox"]) {
    margin: 0 !important;
    padding: 0 !important;
    height: 100% !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    position: static !important;
    opacity: 1 !important;
    width: auto !important;
}

/* Pseudo-element to expand clickable area over the parent span */
command-log.pcmc-compact-log-active span.flex.flex-1.gap-1.items-center.h-6.text-black-300 > label:has(input[type="checkbox"])::after {
    content: '' !important;
    position: absolute !important;
    inset: 0 !important;
    z-index: 10 !important;
    cursor: pointer !important;
}

/* Make sure the native square checkbox is visible and doesn't have weird margins after row-reverse */
command-log.pcmc-compact-log-active span.flex.flex-1.gap-1.items-center.h-6.text-black-300 label > span.size-4 {
    display: flex !important;
    margin: 0 !important;
}

/* Change text color when checked (matching booleans) */
command-log.pcmc-compact-log-active span.flex.flex-1.gap-1.items-center.h-6.text-black-300:has(> label > input[type="checkbox"]:checked) > span:not(:has(svg)) {
    color: white !important;
}

command-log.pcmc-compact-log-active label span.text-body,
command-log.pcmc-compact-log-active label span.text-black-300 {
    font-size: 8px !important;
    line-height: 10px !important;
    max-width: 80px !important;
    white-space: normal !important;
    display: -webkit-box !important;
    -webkit-line-clamp: 2 !important;
    -webkit-box-orient: vertical !important;
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    text-align: right !important;
}

/* ─── 9. Presets (24px tall) ─── */

command-log.pcmc-compact-log-active .cmdhub-dialog-bar {
    display: flex !important;
    flex-direction: row !important;
    align-items: center !important;
    gap: 4px !important;
    border-left: 1px solid rgba(255, 255, 255, 0.15) !important;
    padding-left: 6px !important;
    margin-left: 2px !important;
    background: transparent !important;
    padding-top: 0 !important;
    padding-bottom: 0 !important;
    flex-shrink: 0 !important;
}

command-log.pcmc-compact-log-active .cmdhub-dbtn {
    height: 24px !important;
    width: 24px !important;
    min-width: 24px !important;
    max-width: 24px !important;
    font-size: 8px !important; /* TEXT REDUCED TO 8px */
    padding: 0 !important;
    border-radius: 4px !important;
    box-sizing: border-box !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    flex-shrink: 0 !important;
}

/* ─── 10. Drag Handle & Expand (24px tall) ─── */

.pcmc-compact-drag-handle {
    cursor: move;
    display: none;
    align-items: center;
    justify-content: center;
    color: rgba(255, 255, 255, 0.25);
    padding: 0 4px;
    user-select: none;
    height: 24px;
    flex-shrink: 0;
}
.pcmc-compact-drag-handle:hover { color: rgba(255, 255, 255, 0.6); }

.pcmc-compact-expand-btn {
    cursor: pointer;
    display: none;
    align-items: center;
    justify-content: center;
    color: rgba(255, 255, 255, 0.4);
    padding: 4px;
    border-radius: 4px;
    border: none;
    background: transparent;
    transition: all 150ms cubic-bezier(0.16, 1, 0.3, 1);
    height: 24px;
    width: 24px;
    flex-shrink: 0;
}
.pcmc-compact-expand-btn:hover { color: white; background: rgba(255, 255, 255, 0.1); }
.pcmc-compact-expand-btn svg { transform: rotate(180deg); }

command-log.pcmc-compact-log-active .pcmc-compact-drag-handle { display: flex !important; }
/* Higher specificity than the blanket "* { transition: none }" rule, otherwise the hover fade is lost. */
command-log.pcmc-compact-log-active .pcmc-compact-expand-btn {
    display: flex !important;
    transition: all 150ms cubic-bezier(0.16, 1, 0.3, 1) !important;
}

/* Hide native warning/error banner in compact mode — ErrorCatcher already
   displays a standalone translated toast. transform on command-log breaks
   position:fixed for children, so hiding is the cleanest approach. */
command-log.pcmc-compact-log-active .pcmc-native-error-banner {
    display: none !important;
}

/* Custom Select replaced dropdown styles */
command-log.pcmc-compact-log-active .flex.bg-black-50-alpha.pcmc-dropdown-replaced {
    width: auto !important;
    display: inline-flex !important;
}

command-log.pcmc-compact-log-active .flex.bg-black-50-alpha.pcmc-dropdown-replaced > div:not(.pcmc-custom-select-wrapper),
command-log.pcmc-compact-log-active .flex.bg-black-50-alpha.pcmc-dropdown-replaced > div:not(.pcmc-custom-select-wrapper) button,
command-log.pcmc-compact-log-active .flex.bg-black-50-alpha.pcmc-dropdown-replaced > div:not(.pcmc-custom-select-wrapper) span {
    display: none !important;
}

command-log.pcmc-compact-log-active .pcmc-custom-select-wrapper {
    position: relative !important;
    display: inline-flex !important;
    align-items: center !important;
    height: 24px !important;
    border-radius: 4px !important;
    background-color: rgba(255, 255, 255, 0.05) !important;
    border: 1px solid rgba(255, 255, 255, 0.15) !important;
    padding-right: 14px !important;
    padding-left: 6px !important;
    box-sizing: border-box !important;
    cursor: pointer !important;
    font-size: 11px !important;
    color: rgba(255, 255, 255, 0.85) !important;
    overflow: hidden !important;
    flex-shrink: 0 !important;
}

command-log.pcmc-compact-log-active .pcmc-custom-select-wrapper:hover {
    background-color: rgba(255, 255, 255, 0.1) !important;
    border-color: rgba(255, 255, 255, 0.25) !important;
}

command-log.pcmc-compact-log-active .pcmc-custom-select-value {
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    white-space: nowrap !important;
    width: 100% !important;
    padding-right: 4px !important;
    user-select: none !important;
    pointer-events: none !important;
}

command-log.pcmc-compact-log-active .pcmc-custom-select-arrow {
    position: absolute !important;
    right: 4px !important;
    top: 50% !important;
    transform: translateY(-50%) !important;
    pointer-events: none !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    color: rgba(255, 255, 255, 0.4) !important;
}

/* Custom Dropdown elements appended directly to document.body */
.pcmc-compact-select-dropdown {
    display: flex !important;
    position: fixed !important;
    max-height: 200px !important;
    padding: 4px !important;
    box-sizing: border-box !important;
    z-index: 100100 !important;
    flex-direction: column !important;
    background-color: rgba(20, 20, 20, 0.95) !important;
    border: none !important;
    border-radius: 6px !important;
    box-shadow: rgba(0, 0, 0, 0.5) 0px 10px 30px !important;
    visibility: visible !important;
}

.pcmc-compact-option {
    display: flex !important;
    align-items: center !important;
    gap: 8px !important;
    padding: 4px 8px !important;
    height: 24px !important;
    font-size: 11px !important;
    color: rgba(255, 255, 255, 0.75) !important;
    cursor: pointer !important;
    border-radius: 4px !important;
    user-select: none !important;
    box-sizing: border-box !important;
}

.pcmc-compact-option:hover {
    background-color: rgba(255, 255, 255, 0.08) !important;
    color: rgba(255, 255, 255, 0.95) !important;
}

.pcmc-compact-option.selected {
    background-color: rgb(var(--accent-600, 59 130 246)) !important;
    color: #ffffff !important;
}

.pcmc-compact-option-label {
    overflow: hidden !important;
    text-overflow: ellipsis !important;
    white-space: nowrap !important;
    width: 100% !important;
}

/* Two-word labels break onto two lines without touching React-owned text nodes. */
command-log.pcmc-compact-log-active .pcmc-wrap-two-words {
    width: min-content !important;
}

`; // end STYLES

    function injectStyles() {
        const previous = document.getElementById(STYLE_ID);
        if (previous) previous.remove();
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = STYLES;
        document.head.appendChild(style);
        return style;
    }

    /* ═══════════════════════════════════════════════════════════════
       Generic DOM helpers
       ═══════════════════════════════════════════════════════════════ */

    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    function isTextInputFocused() {
        const el = document.activeElement;
        if (!el) return false;
        return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
    }

    function isActiveButton(btn) {
        return ACTIVE_BUTTON_CLASSES.some(cls => btn.classList.contains(cls)) ||
            ACTIVE_BUTTON_STATES.includes(btn.getAttribute('data-state'));
    }

    const findActiveIndex = (buttons) => buttons.findIndex(isActiveButton);

    function createElement(tag, className, html) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (html) el.innerHTML = html;
        return el;
    }

    function stopEvent(e) {
        e.stopPropagation();
        e.preventDefault();
    }

    /** Sets a tooltip only if the element has none and marks it as ours so exit never strips native titles. */
    function setOwnTitle(el, text) {
        if (!text || el.hasAttribute('title')) return;
        el.setAttribute('title', text);
        el.setAttribute(ATTR.ownTitle, '');
    }

    function removeOwnTitles(root) {
        root.querySelectorAll(`[${ATTR.ownTitle}]`).forEach(el => {
            el.removeAttribute('title');
            el.removeAttribute(ATTR.ownTitle);
        });
    }

    function setFixedWidth(el, px) {
        if (el.getAttribute(ATTR.fixedWidth) === String(px)) return;
        ['width', 'min-width', 'max-width'].forEach(prop => el.style.setProperty(prop, px + 'px', 'important'));
        el.setAttribute(ATTR.fixedWidth, String(px));
    }

    function clearFixedWidth(el) {
        ['width', 'min-width', 'max-width'].forEach(prop => el.style.removeProperty(prop));
        el.removeAttribute(ATTR.fixedWidth);
    }

    /** Input_Enhancer listens to plain focus/blur events to toggle its highlight overlay. */
    function dispatchFocusSync(root) {
        root.querySelectorAll(SEL.textInputs).forEach(input => {
            input.dispatchEvent(new Event(document.activeElement === input ? 'focus' : 'blur'));
        });
    }

    function getCommandNameFromTag(tagName) {
        if (!tagName || !tagName.endsWith('-DIALOG')) return null;
        const base = tagName.replace(/-\d+/g, '').replace(/-DIALOG$/i, '').replace(/-/g, '').toUpperCase();
        return COMMAND_KEY_OVERRIDES[base] || base;
    }

    const isDialogElement = (node) => node.nodeType === 1 && typeof node.tagName === 'string' && node.tagName.endsWith('-DIALOG');

    /* ═══════════════════════════════════════════════════════════════
       Positioning
       ═══════════════════════════════════════════════════════════════ */

    function getParentOrigin(commandLog) {
        const parent = commandLog.parentElement;
        if (!parent) return { left: 0, top: 0 };
        const rect = parent.getBoundingClientRect();
        return { left: rect.left || 0, top: rect.top || 0 };
    }

    function measureBar(commandLog) {
        const rect = commandLog.getBoundingClientRect();
        return { w: rect.width || LAYOUT.estWidth, h: rect.height || LAYOUT.estHeight };
    }

    /** Keeps a translation (relative to the bar's parent) inside the window. */
    function clampToViewport(pos, size, origin) {
        const { padding } = LAYOUT;
        return {
            x: clamp(pos.x, -origin.left + padding, window.innerWidth - size.w - padding - origin.left),
            y: clamp(pos.y, -origin.top + padding, window.innerHeight - size.h - padding - origin.top)
        };
    }

    /** Places the bar centered under the cursor, or above it near the bottom edge. */
    function computeFollowPosition(commandLog, cursor, size) {
        const origin = getParentOrigin(commandLog);
        const showBelow = cursor.y < window.innerHeight - size.h - LAYOUT.bottomZone;
        const pos = {
            x: cursor.x - size.w / 2 - origin.left,
            y: showBelow ? cursor.y + LAYOUT.cursorOffset - origin.top : cursor.y - size.h - LAYOUT.cursorOffset - origin.top
        };
        return clampToViewport(pos, size, origin);
    }

    function applyTranslate(el, pos) {
        el.style.setProperty('transform', `translate3d(${pos.x}px, ${pos.y}px, 0)`, 'important');
    }

    /* ═══════════════════════════════════════════════════════════════
       Compact layout on the shared command-log node
       ═══════════════════════════════════════════════════════════════ */

    function activateCompactLayout(commandLog) {
        commandLog.classList.add(CLS.active);
        document.body.classList.add(CLS.bodyActive);
        Object.assign(commandLog.style, { left: '0', top: '0', bottom: 'auto', right: 'auto', opacity: '', pointerEvents: '' });
    }

    /** Fully resets inline state: Plasticity reuses the same command-log node for the next dialog. */
    function deactivateCompactLayout(commandLog) {
        Object.assign(commandLog.style, { left: '', top: '', bottom: '', right: '', opacity: '', pointerEvents: '' });
        commandLog.style.removeProperty('transform');
        commandLog.classList.remove(CLS.active, CLS.spoilerOpen);
        document.body.classList.remove(CLS.bodyActive);
    }

    function hideUntilAttached(commandLog) {
        commandLog.style.opacity = '0';
        commandLog.style.pointerEvents = 'none';
    }

    /* ═══════════════════════════════════════════════════════════════
       Dropdown (single instance, appended to body)
       ═══════════════════════════════════════════════════════════════ */

    function buildDropdownElement(options, activeIdx, onPick) {
        const dropdown = createElement('div', `pcmc-window pcmc-scroll-area ${CLS.dropdown}`);
        options.forEach((label, idx) => {
            const optionEl = createElement('div', 'pcmc-compact-option' + (idx === activeIdx ? ' selected' : ''));
            const labelEl = createElement('span', 'pcmc-compact-option-label');
            labelEl.textContent = label;
            optionEl.appendChild(labelEl);
            optionEl.addEventListener('click', () => onPick(idx));
            dropdown.appendChild(optionEl);
        });
        return dropdown;
    }

    function positionDropdown(dropdown, anchorRect, optionCount) {
        dropdown.style.left = anchorRect.left + 'px';
        dropdown.style.width = anchorRect.width + 'px';
        const height = dropdown.offsetHeight || (optionCount * 24 + 8);
        const opensUp = anchorRect.bottom + height > window.innerHeight;
        dropdown.style.top = opensUp ? 'auto' : (anchorRect.bottom + 2) + 'px';
        dropdown.style.bottom = opensUp ? (window.innerHeight - anchorRect.top + 2) + 'px' : 'auto';
    }

    /** Only one dropdown is open at a time; closing always detaches its listeners. */
    const Dropdown = {
        el: null,
        listeners: createListenerBag(),

        open(anchor, options, activeIdx, onPick) {
            this.close();
            this.el = buildDropdownElement(options, activeIdx, (idx) => { onPick(idx); this.close(); });
            document.body.appendChild(this.el);
            positionDropdown(this.el, anchor.getBoundingClientRect(), options.length);
            this._bindCloseTriggers(anchor);
        },

        _bindCloseTriggers(anchor) {
            const el = this.el;
            const onOutside = (e) => {
                if (!el.contains(e.target) && !anchor.contains(e.target)) this.close();
            };
            const onKey = (e) => { if (e.key === 'Escape') { stopEvent(e); this.close(); } };
            // Deferred so the click that opened the dropdown does not close it immediately.
            setTimeout(() => { if (this.el === el) this.listeners.add(document, 'mousedown', onOutside, true); }, 0);
            this.listeners.add(window, 'keydown', onKey, true);
            this.listeners.add(window, 'resize', () => this.close());
            this.listeners.add(window, 'blur', () => this.close());
        },

        close() {
            this.listeners.removeAll();
            if (this.el) this.el.remove();
            this.el = null;
        }
    };

    /* ═══════════════════════════════════════════════════════════════
       Button groups -> custom select
       ═══════════════════════════════════════════════════════════════ */

    // The wrapper contains no buttons, so this always returns the native ones (re-queried: React may recreate them).
    const getGroupButtons = (group) => Array.from(group.querySelectorAll('button'));
    const getButtonLabels = (buttons) => buttons.map(b => b.textContent.trim());

    function shouldConvertGroup(labels) {
        if (labels.length < 2) return false;
        const maxLen = Math.max(...labels.map(l => l.length));
        // Continuity pickers (G0/G1/G2, "free") stay as buttons: the user scans them visually.
        const isContinuity = labels.some(l => /^G\d+$/i.test(l) || /^"?free"?$/i.test(l));
        return maxLen > 2 && (labels.length > 2 || maxLen > SELECT_WIDTH.longAfterChars) && !isContinuity;
    }

    function syncGroupSelect(group, preferredIdx) {
        const valueEl = group.querySelector('.' + CLS.selectValue);
        if (!valueEl) return;
        const buttons = getGroupButtons(group);
        const idx = preferredIdx !== undefined ? preferredIdx : findActiveIndex(buttons);
        if (idx < 0 || !buttons[idx]) return;
        const text = buttons[idx].textContent.trim();
        if (valueEl.textContent !== text) valueEl.textContent = text;
    }

    function pickGroupOption(group, idx) {
        const button = getGroupButtons(group)[idx];
        if (!button) return;
        button.click();
        syncGroupSelect(group, idx);
    }

    function cycleGroupOption(group, deltaY) {
        if (deltaY === 0) return;
        const buttons = getGroupButtons(group);
        const current = Math.max(findActiveIndex(buttons), 0);
        const step = deltaY > 0 ? 1 : -1;
        pickGroupOption(group, (current + step + buttons.length) % buttons.length);
    }

    function openGroupDropdown(group, wrapper) {
        const buttons = getGroupButtons(group);
        Dropdown.open(wrapper, getButtonLabels(buttons), findActiveIndex(buttons), (idx) => pickGroupOption(group, idx));
    }

    function createSelectWrapper(group, labels) {
        const wrapper = createElement('div', CLS.selectWrapper);
        const maxLen = Math.max(...labels.map(l => l.length));
        const width = maxLen > SELECT_WIDTH.longAfterChars ? SELECT_WIDTH.long : SELECT_WIDTH.short;
        wrapper.style.setProperty('width', width + 'px', 'important');

        const valueEl = createElement('span', CLS.selectValue);
        valueEl.textContent = labels[Math.max(findActiveIndex(getGroupButtons(group)), 0)];
        wrapper.append(valueEl, createElement('div', 'pcmc-custom-select-arrow', ICONS.selectArrow));

        wrapper.addEventListener('click', (e) => { stopEvent(e); openGroupDropdown(group, wrapper); });
        wrapper.addEventListener('wheel', (e) => { stopEvent(e); cycleGroupOption(group, e.deltaY); }, { passive: false });
        return wrapper;
    }

    function convertButtonGroups(root) {
        root.querySelectorAll(`${SEL.buttonGroup}:not(.${CLS.replaced})`).forEach(group => {
            const labels = getButtonLabels(getGroupButtons(group));
            if (!shouldConvertGroup(labels)) return;
            group.classList.add(CLS.replaced);
            group.appendChild(createSelectWrapper(group, labels));
        });
    }

    const syncAllSelects = (root) => root.querySelectorAll('.' + CLS.replaced).forEach(group => syncGroupSelect(group));

    function removeSelectReplacements(root) {
        root.querySelectorAll('.' + CLS.selectWrapper).forEach(el => el.remove());
        root.querySelectorAll('.' + CLS.replaced).forEach(el => el.classList.remove(CLS.replaced));
    }

    /* ═══════════════════════════════════════════════════════════════
       Inputs
       ═══════════════════════════════════════════════════════════════ */

    function countValueChars(value) {
        return (value || '').trim().replace(/[^\d.,-]/g, '').replace('-', '').length;
    }

    function syncInputWidths(root) {
        root.querySelectorAll(SEL.textInputs).forEach(input => {
            const container = input.closest(SEL.inputContainer) || input;
            const wide = countValueChars(input.value) > INPUT_WIDTH.wideAfterChars;
            setFixedWidth(container, wide ? INPUT_WIDTH.wide : INPUT_WIDTH.narrow);
        });
    }

    function clearInputWidths(root) {
        root.querySelectorAll(SEL.textInputs).forEach(input => clearFixedWidth(input.closest(SEL.inputContainer) || input));
    }

    /* ═══════════════════════════════════════════════════════════════
       Tooltips, word wrap, accordions
       ═══════════════════════════════════════════════════════════════ */

    function findHeaderLabel(headerSpan) {
        const textNode = Array.from(headerSpan.childNodes).find(n => n.nodeType === 3 && n.textContent.trim());
        const textSpan = Array.from(headerSpan.querySelectorAll('span')).find(s => !s.querySelector('svg') && s.textContent.trim());
        const candidate = textNode || textSpan;
        return candidate ? candidate.textContent.trim() : '';
    }

    function applyInputTitles(root) {
        root.querySelectorAll(SEL.textInputs).forEach(input => {
            const parentCol = input.closest('.flex.flex-col');
            const headerSpan = parentCol ? parentCol.querySelector(SEL.headerSpan) : null;
            if (headerSpan) setOwnTitle(input.closest(SEL.inputContainer) || input, findHeaderLabel(headerSpan));
        });
    }

    function findCheckboxLabelText(label) {
        const textSpan = label.querySelector('span.text-body') ||
            Array.from(label.querySelectorAll('span')).find(s => !s.querySelector('svg') && s.textContent.trim());
        const headerText = label.closest('span.h-6') ? label.closest('span.h-6').querySelector('span:not(:has(*))') : null;
        const source = textSpan || headerText;
        return source ? source.textContent.trim() : '';
    }

    /** Two-word labels wrap via a CSS class: rewriting innerHTML would detach React's text nodes. */
    function markTwoWordWrap(span) {
        if (!span) return;
        const isTwoWords = span.textContent.trim().split(/\s+/).length === 2;
        span.classList.toggle(CLS.wrapTwoWords, isTwoWords);
    }

    function applyCheckboxDecorations(root) {
        root.querySelectorAll('input[type="checkbox"]').forEach(cb => {
            if (cb.name === 'rememberSettings') return;
            const label = cb.closest('label');
            if (!label) return;
            setOwnTitle(label, findCheckboxLabelText(label));
            markTwoWordWrap(label.querySelector('span.text-body'));
            const headerSpan = label.closest(SEL.headerSpan);
            if (headerSpan) markTwoWordWrap(Array.from(headerSpan.children).find(c => c.tagName === 'SPAN' && !c.firstElementChild));
        });
    }

    function applyButtonTitles(root) {
        root.querySelectorAll(`${SEL.buttonGroup} button`).forEach(btn => {
            const span = btn.querySelector('span');
            if (span) setOwnTitle(btn, span.textContent.trim());
        });
        root.querySelectorAll('button[data-state]').forEach(btn => {
            if (btn.closest(SEL.buttonGroup)) return;
            const parentCol = btn.closest('.flex.flex-col');
            const labelEl = parentCol ? parentCol.querySelector('span > span') : null;
            if (labelEl) setOwnTitle(btn, labelEl.textContent.trim());
        });
    }

    /** Accordion headers are hidden in compact mode, so their content must stay open to be flattened into the row. */
    function forceOpenDetails(root) {
        root.querySelectorAll('details:not([open])').forEach(details => {
            details.setAttribute(ATTR.forcedOpen, '');
            details.open = true;
        });
    }

    function restoreDetails(root) {
        root.querySelectorAll(`details[${ATTR.forcedOpen}]`).forEach(details => {
            details.removeAttribute(ATTR.forcedOpen);
            details.open = false;
        });
    }

    function applyDecorations(root) {
        forceOpenDetails(root);
        applyInputTitles(root);
        applyCheckboxDecorations(root);
        applyButtonTitles(root);
    }

    function removeDecorations(root) {
        removeOwnTitles(root);
        root.querySelectorAll('.' + CLS.wrapTwoWords).forEach(el => el.classList.remove(CLS.wrapTwoWords));
        restoreDetails(root);
    }

    /* ═══════════════════════════════════════════════════════════════
       Spoiler (Esc / Enter / presets)
       ═══════════════════════════════════════════════════════════════ */

    function createSpoiler(commandLog) {
        const spoiler = createElement('button', CLS.spoilerBtn, ICONS.spoiler);
        spoiler.addEventListener('click', (e) => { stopEvent(e); commandLog.classList.toggle(CLS.spoilerOpen); });
        return spoiler;
    }

    /**
     * Keeps exactly one spoiler right before the Esc/Enter group.
     * Persistent Settings v2 injects its containers before that group after its own 150 ms delay,
     * which can land between the spoiler and the group; re-anchoring avoids adding a second button.
     */
    function ensureSpoiler(commandLog) {
        const btnGroup = commandLog.querySelector(SEL.actionButtons);
        if (!btnGroup) return;
        const [existing, ...duplicates] = commandLog.querySelectorAll('.' + CLS.spoilerBtn);
        duplicates.forEach(el => el.remove());
        const spoiler = existing || createSpoiler(commandLog);
        if (btnGroup.previousElementSibling === spoiler) return;
        btnGroup.parentNode.insertBefore(spoiler, btnGroup);
    }

    const removeSpoilers = (commandLog) => commandLog.querySelectorAll('.' + CLS.spoilerBtn).forEach(el => el.remove());

    /* ═══════════════════════════════════════════════════════════════
       Prompt indicators
       ═══════════════════════════════════════════════════════════════ */

    function setIndicatorAccent(indicator, accentClass) {
        const current = Array.from(indicator.classList).filter(c => /^bg-accent-\d+$/.test(c));
        if (current.length === 1 && current[0] === accentClass) return;
        Array.from(indicator.classList).filter(c => /^bg-accent-\d+$/.test(c)).forEach(c => indicator.classList.remove(c));
        indicator.classList.add(accentClass);
    }

    function findPromptAccent(prompt) {
        const bar = prompt.querySelector('.rounded-full[class*="bg-accent-"]');
        const match = bar ? bar.className.match(/(bg-accent-\d+)/) : null;
        return match ? match[1] : 'bg-accent-900';
    }

    function updatePromptIndicator(prompt, indicator) {
        const allText = prompt.textContent.trim();
        const count = allText.match(/(\d+)/);
        indicator.title = allText.replace(/\s+/g, ' ');
        if (count) {
            setIndicatorAccent(indicator, 'bg-accent-900');
            delete indicator.dataset.mode;
            if (indicator.textContent !== count[1]) indicator.textContent = count[1];
            return;
        }
        setIndicatorAccent(indicator, findPromptAccent(prompt));
        if (indicator.dataset.mode !== 'pointer') indicator.innerHTML = ICONS.pointer;
        indicator.dataset.mode = 'pointer';
    }

    /** Mirrors a native prompt (selection counter) as a small clickable square. @returns {{el: Element, observer: MutationObserver}} */
    function createPromptIndicator(prompt) {
        const el = createElement('div', `${CLS.promptIndicator} bg-accent-900`);
        prompt.parentNode.insertBefore(el, prompt);
        el.addEventListener('click', (e) => {
            stopEvent(e);
            (prompt.querySelector('.cursor-pointer') || prompt).click();
        });
        updatePromptIndicator(prompt, el);
        const observer = new MutationObserver(() => updatePromptIndicator(prompt, el));
        observer.observe(prompt, { childList: true, subtree: true, characterData: true });
        return { el, observer };
    }

    /* ═══════════════════════════════════════════════════════════════
       Bar chrome (drag handle, expand button, header toggle)
       ═══════════════════════════════════════════════════════════════ */

    function createDragHandle() {
        const handle = createElement('div', 'pcmc-compact-drag-handle', isPinned() ? ICONS.lock : ICONS.dragDots);
        handle.title = 'Перетащите для закрепления или зажмите Alt для следования за курсором';
        return handle;
    }

    function createExpandButton(onClick) {
        const btn = createElement('button', 'pcmc-compact-expand-btn', ICONS.chevronDown);
        btn.title = 'Развернуть панель';
        btn.addEventListener('click', (e) => { stopEvent(e); onClick(); });
        return btn;
    }

    function createHeaderToggle(commandLog, onClick) {
        const header = commandLog.querySelector(SEL.header);
        const chevronBtn = header ? header.querySelector('button') : null;
        if (!chevronBtn) return null;
        const btn = createElement('button',
            'inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 h-6 w-auto pcmc-compact-toggle-btn',
            ICONS.compactToggle);
        btn.title = 'Компактный режим';
        btn.addEventListener('click', (e) => { stopEvent(e); onClick(); });
        chevronBtn.parentNode.insertBefore(btn, chevronBtn);
        return btn;
    }

    /* ═══════════════════════════════════════════════════════════════
       Controller
       ═══════════════════════════════════════════════════════════════ */

    /** Owns the compact presentation of one command dialog inside the shared command-log node. */
    class CompactBarController {
        /**
         * @param {{dialogNode: Element, commandLog: Element, innerPanel: Element, commandName: string}} ctx
         */
        constructor(ctx) {
            Object.assign(this, ctx);
            this.isCompact = false;
            this.isHovered = false;
            this.isDragging = false;
            this.isFollowingAlt = false;
            this.isFollowingTemp = false;
            this.pos = { x: 0, y: 0 };
            this.drag = null;
            this.prompts = [];
            this.listeners = createListenerBag();
            this.dragListeners = createListenerBag();
            this.observer = null;
            this.inputPoll = null;
            this.syncFrame = 0;
            this.followTimeout = null;

            this.dialogNode.classList.add(CLS.dialogRoot);
            this._bindListeners();
            this._buildChrome();
            this._setMode(readModePref(this.commandName) === 'compact', true);
        }

        /** Toggles compact mode and remembers the choice per command. */
        toggle() {
            this._setMode(!this.isCompact);
            writeModePref(this.commandName, this.isCompact);
        }

        /** Removes everything the controller added and restores the native dialog. */
        destroy() {
            this.listeners.removeAll();
            this._endDrag();
            if (this.isCompact) this._exitCompact();
            [this.dragHandle, this.expandBtn, this.toggleBtn].forEach(el => el && el.remove());
            this.dialogNode.classList.remove(CLS.dialogRoot);
        }

        /* ── Mode ── */

        _setMode(compact, force = false) {
            if (!force && this.isCompact === compact) return;
            this.isCompact = compact;
            if (compact) this._enterCompact();
            else this._exitCompact();
        }

        _enterCompact() {
            activateCompactLayout(this.commandLog);
            this._updateHandleIcon();
            this._placeOnEnter();
            this._syncDynamic();
            this._mountPrompts();
            dispatchFocusSync(this.dialogNode);
            this._startObserving();
        }

        _exitCompact() {
            this._stopObserving();
            this._resetFollow();
            this.pos = { x: 0, y: 0 };
            Dropdown.close();
            deactivateCompactLayout(this.commandLog);
            removeSpoilers(this.commandLog);
            this._unmountPrompts();
            removeDecorations(this.dialogNode);
            removeSelectReplacements(this.dialogNode);
            clearInputWidths(this.dialogNode);
            dispatchFocusSync(this.dialogNode);
        }

        _syncDynamic() {
            if (!this.isCompact) return;
            convertButtonGroups(this.dialogNode);
            syncAllSelects(this.dialogNode);
            syncInputWidths(this.dialogNode);
            applyDecorations(this.dialogNode);
            ensureSpoiler(this.commandLog);
        }

        /* ── Observation (replaces the former 100 ms polling) ── */

        _scheduleSync() {
            if (this.syncFrame) return;
            this.syncFrame = requestAnimationFrame(() => {
                this.syncFrame = 0;
                this._syncDynamic();
            });
        }

        _startObserving() {
            this._stopObserving();
            this.observer = new MutationObserver(() => this._scheduleSync());
            this.observer.observe(this.commandLog, {
                childList: true, subtree: true, attributes: true,
                attributeFilter: ['class', 'data-state', 'value', 'hidden']
            });
            this.listeners.add(this.dialogNode, 'input', () => this._scheduleSync(), true);
            // React can set input.value as a property (e.g. while dragging a gizmo) without any DOM mutation.
            this.inputPoll = setInterval(() => syncInputWidths(this.dialogNode), LAYOUT.inputPollMs);
        }

        _stopObserving() {
            if (this.observer) this.observer.disconnect();
            this.observer = null;
            if (this.inputPoll) clearInterval(this.inputPoll);
            this.inputPoll = null;
            if (this.syncFrame) cancelAnimationFrame(this.syncFrame);
            this.syncFrame = 0;
        }

        /* ── Prompts ── */

        _mountPrompts() {
            this._unmountPrompts();
            this.prompts = Array.from(this.dialogNode.querySelectorAll('plasticity-prompt')).map(createPromptIndicator);
        }

        _unmountPrompts() {
            this.prompts.forEach(({ el, observer }) => { observer.disconnect(); el.remove(); });
            this.prompts = [];
        }

        /* ── Chrome & listeners ── */

        _buildChrome() {
            this.dragHandle = createDragHandle();
            this.dragHandle.addEventListener('mousedown', (e) => this._onDragStart(e));
            this.dragHandle.addEventListener('dblclick', (e) => this._onTogglePin(e));
            this.innerPanel.insertBefore(this.dragHandle, this.innerPanel.firstChild);
            this.expandBtn = createExpandButton(() => this.toggle());
            this.innerPanel.appendChild(this.expandBtn);
            this.toggleBtn = createHeaderToggle(this.commandLog, () => this.toggle());
        }

        _bindListeners() {
            const L = this.listeners;
            L.add(this.commandLog, 'mouseenter', () => { this.isHovered = true; });
            L.add(this.commandLog, 'mouseleave', () => { this.isHovered = false; });
            L.add(document, 'mousemove', (e) => this._onFollowMove(e));
            L.add(window, 'keydown', (e) => this._onKeyDown(e), true);
            L.add(window, 'keyup', (e) => this._onKeyUp(e), true);
            // keyup for Alt never arrives after Alt+Tab, so follow mode would stick on.
            L.add(window, 'blur', () => this._resetAltFollow());
            L.add(document, 'visibilitychange', () => this._resetAltFollow());
        }

        /** Self-cleans if Plasticity dropped the dialog without a removal record reaching the observer. */
        _isAlive() {
            if (this.dialogNode.isConnected) return true;
            disposeController(this.dialogNode);
            return false;
        }

        /* ── Follow ── */

        _canFollow() {
            return this.isCompact && !isTextInputFocused() && !this.isHovered && !this.isDragging;
        }

        _followTo(cursor) {
            if (!this.isCompact) return;
            this.pos = computeFollowPosition(this.commandLog, cursor, measureBar(this.commandLog));
            applyTranslate(this.commandLog, this.pos);
        }

        _onFollowMove(e) {
            if (!this._isAlive()) return;
            if (this._canFollow() && (this.isFollowingTemp || this.isFollowingAlt)) {
                this._followTo({ x: e.clientX, y: e.clientY });
            }
        }

        _onKeyDown(e) {
            if (e.key !== 'Alt' || !this._isAlive()) return;
            if (!this._canFollow() || isPinned()) return;
            e.preventDefault();
            this.isFollowingAlt = true;
            this._followTo(latestMouse);
        }

        _onKeyUp(e) {
            if (e.key !== 'Alt' || !this._isAlive()) return;
            // Swallow Alt release so Electron does not focus the app menu bar.
            if (this.isCompact && !isTextInputFocused() && !this.isHovered) e.preventDefault();
            this.isFollowingAlt = false;
        }

        _resetAltFollow() {
            this.isFollowingAlt = false;
        }

        _resetFollow() {
            this.isFollowingAlt = false;
            this.isFollowingTemp = false;
            this.isHovered = false;
            if (this.followTimeout) clearTimeout(this.followTimeout);
            this.followTimeout = null;
        }

        _placeOnEnter() {
            if (isPinned()) {
                this._resetFollow();
                this._placePinned();
                return;
            }
            this.isFollowingTemp = true;
            this._followTo(latestMouse);
            if (this.followTimeout) clearTimeout(this.followTimeout);
            // Short follow window: the real bar width is known only after React finishes rendering the controls.
            this.followTimeout = setTimeout(() => { this.isFollowingTemp = false; }, LAYOUT.followTempMs);
        }

        _placePinned() {
            const saved = { x: CompactConfig.getNumber(KEYS.pinnedX, 0), y: CompactConfig.getNumber(KEYS.pinnedY, 0) };
            this.pos = clampToViewport(saved, measureBar(this.commandLog), getParentOrigin(this.commandLog));
            applyTranslate(this.commandLog, this.pos);
        }

        /* ── Drag & pin ── */

        _updateHandleIcon() {
            if (this.dragHandle) this.dragHandle.innerHTML = isPinned() ? ICONS.lock : ICONS.dragDots;
        }

        _onTogglePin(e) {
            stopEvent(e);
            const pinned = !isPinned();
            const entries = pinned
                ? { [KEYS.pinned]: true, [KEYS.pinnedX]: this.pos.x, [KEYS.pinnedY]: this.pos.y }
                : { [KEYS.pinned]: false };
            CompactConfig.setMany(entries);
            this._resetFollow();
            this._updateHandleIcon();
        }

        _onDragStart(e) {
            if (isPinned()) return;
            e.preventDefault();
            Dropdown.close();
            this.isDragging = true;
            this.drag = { startX: e.clientX, startY: e.clientY, originX: this.pos.x, originY: this.pos.y };
            this.dragListeners.add(document, 'mousemove', (ev) => this._onDragMove(ev));
            this.dragListeners.add(document, 'mouseup', () => this._endDrag());
            this.dragListeners.add(window, 'blur', () => this._endDrag());
        }

        _onDragMove(e) {
            if (!this.drag) return;
            this.pos = {
                x: this.drag.originX + e.clientX - this.drag.startX,
                y: this.drag.originY + e.clientY - this.drag.startY
            };
            applyTranslate(this.commandLog, this.pos);
        }

        _endDrag() {
            this.dragListeners.removeAll();
            this.isDragging = false;
            this.drag = null;
        }
    }

    /* ═══════════════════════════════════════════════════════════════
       Registry & dialog observer
       ═══════════════════════════════════════════════════════════════ */

    const controllers = new Map();
    const pendingAttach = new Map();
    // command-log is shared between dialogs: only the dialog that hid it may un-hide it.
    const preApplyOwner = new WeakMap();

    function disposeController(dialogNode) {
        const controller = controllers.get(dialogNode);
        if (!controller) return;
        controllers.delete(dialogNode);
        controller.destroy();
    }

    function disposeOtherControllers(keepNode) {
        Array.from(controllers.keys()).filter(node => node !== keepNode).forEach(disposeController);
    }

    function resolveDialogContext(dialogNode) {
        const commandLog = dialogNode.closest('command-log');
        const commandName = getCommandNameFromTag(dialogNode.tagName);
        const innerPanel = commandLog ? commandLog.querySelector(SEL.innerPanel) : null;
        if (!commandLog || !commandName || !innerPanel) return null;
        return { dialogNode, commandLog, innerPanel, commandName };
    }

    /** Applies compact classes and a cursor-based position synchronously so the expanded layout never flashes. */
    function preApplyCompact(dialogNode, commandLog) {
        if (readModePref(getCommandNameFromTag(dialogNode.tagName)) !== 'compact') return;
        activateCompactLayout(commandLog);
        hideUntilAttached(commandLog);
        preApplyOwner.set(commandLog, dialogNode);
        const size = { w: LAYOUT.estWidth, h: LAYOUT.estHeight };
        applyTranslate(commandLog, computeFollowPosition(commandLog, latestMouse, size));
    }

    function revertPreApply(dialogNode, commandLog) {
        if (!commandLog || preApplyOwner.get(commandLog) !== dialogNode) return;
        preApplyOwner.delete(commandLog);
        deactivateCompactLayout(commandLog);
    }

    function attachController(dialogNode, commandLog) {
        pendingAttach.delete(dialogNode);
        const ctx = dialogNode.isConnected ? resolveDialogContext(dialogNode) : null;
        if (!ctx) {
            if (dialogNode.isConnected) warn('Dialog layout not recognized, compact mode skipped for', dialogNode.tagName);
            revertPreApply(dialogNode, commandLog);
            return;
        }
        if (preApplyOwner.get(ctx.commandLog) === dialogNode) preApplyOwner.delete(ctx.commandLog);
        controllers.set(dialogNode, new CompactBarController(ctx));
    }

    function cancelPendingAttach(dialogNode) {
        const pending = pendingAttach.get(dialogNode);
        if (!pending) return;
        clearTimeout(pending.timer);
        pendingAttach.delete(dialogNode);
        revertPreApply(dialogNode, pending.commandLog);
    }

    function handleDialogAdded(dialogNode) {
        if (controllers.has(dialogNode) || pendingAttach.has(dialogNode)) return;
        disposeOtherControllers(dialogNode);
        // Blacklisted dialogs get no controller; disposing the others above restores the shared command-log.
        if (COMPACT_BLACKLIST.has(getCommandNameFromTag(dialogNode.tagName))) return;
        const commandLog = dialogNode.closest('command-log');
        if (commandLog) preApplyCompact(dialogNode, commandLog);
        // Delay lets React finish rendering the dialog contents before they are restyled.
        const timer = setTimeout(() => attachController(dialogNode, commandLog), LAYOUT.attachDelayMs);
        pendingAttach.set(dialogNode, { timer, commandLog });
    }

    function handleDialogRemoved(dialogNode) {
        cancelPendingAttach(dialogNode);
        disposeController(dialogNode);
    }

    function handleMutations(mutations) {
        for (const m of mutations) {
            m.addedNodes.forEach(n => { if (isDialogElement(n)) handleDialogAdded(n); });
            m.removedNodes.forEach(n => { if (isDialogElement(n)) handleDialogRemoved(n); });
        }
    }

    /* ═══════════════════════════════════════════════════════════════
       Boot & dispose
       ═══════════════════════════════════════════════════════════════ */

    let rootObserver = null;
    let styleEl = null;

    function boot() {
        migrateLegacyLocalStorage();
        styleEl = injectStyles();
        rootObserver = new MutationObserver(handleMutations);
        rootObserver.observe(document.body, { childList: true, subtree: true });
        log(`v${MOD_VERSION} initialized`);
    }

    /** Stops observing and restores every touched dialog; used by hot reload. */
    function dispose() {
        if (rootObserver) rootObserver.disconnect();
        rootObserver = null;
        Array.from(pendingAttach.keys()).forEach(cancelPendingAttach);
        Array.from(controllers.keys()).forEach(disposeController);
        Dropdown.close();
        moduleListeners.removeAll();
        if (styleEl) styleEl.remove();
        styleEl = null;
        if (window[GLOBAL_KEY] && window[GLOBAL_KEY].dispose === dispose) delete window[GLOBAL_KEY];
    }

    window[GLOBAL_KEY] = { version: MOD_VERSION, dispose };

    if (document.readyState === 'loading') moduleListeners.add(document, 'DOMContentLoaded', boot, { once: true });
    else boot();
})();
