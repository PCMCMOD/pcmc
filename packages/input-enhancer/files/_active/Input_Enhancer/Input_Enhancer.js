/**
 * Enhancer Input (PCMC)
 *
 * Turns numeric inputs of command dialogs into enhanced fields (digit highlight, wheel and arrow steps,
 * math button, paste) and adds Auto-Copy, history, Smart Gap and Reset Position to the Selection panel.
 */
(function () {
    'use strict';

    const MOD_VERSION = '2.10.0';
    const GLOBAL_KEY = '__pcmcEnhancerInput';
    const LOG_PREFIX = '[PCMC][Input_Enhancer]';

    const api = window.__plasticity_mods_api;
    if (!api || !api.fs || !api.path || !api.env) return;

    // Hot reload: without this every global listener, the poller and the observer would run twice.
    if (window[GLOBAL_KEY] && typeof window[GLOBAL_KEY].dispose === 'function') {
        try { window[GLOBAL_KEY].dispose(); } catch (e) { console.warn(LOG_PREFIX, 'Previous instance dispose failed', e); }
    }

    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';

    const disposers = [];

    /** Adds an event listener that is removed again by dispose(). */
    function listen(target, type, handler, options) {
        target.addEventListener(type, handler, options);
        disposers.push(() => target.removeEventListener(type, handler, options));
    }

    const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    /** Polls `probe` until it returns a truthy value; resolves null after `maxMs`. */
    async function waitFor(probe, { stepMs = 50, maxMs = 750 } = {}) {
        for (let waited = 0; waited <= maxMs; waited += stepMs) {
            const result = probe();
            if (result) return result;
            await delay(stepMs);
        }
        return null;
    }

    /** React tracks the last value it set; the native setter makes it see our change and fire onChange. */
    function setInputValue(input, value) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const parseNumber = (value) => parseFloat(String(value).replace(',', '.'));

    // --- CONFIGURATION STORAGE ---
    const fs = api.fs;
    const path = api.path;
    const CONFIG_FILE = path.join(api.env.storage, 'enhancer_mod_config.json');
    const CONFIG_SAVE_DELAY_MS = 300;

    const DEFAULT_TAB_BLACKLIST = ['BRIDGEVERTEX', 'LOFT', 'XNURBS'];
    const AUTO_COPY_TYPES = ['Off', 'Length', 'Radius', 'Area', 'Volume', 'Position X', 'Position Y', 'Position Z'];
    const LEGACY_KEYS = {
        tabBlacklist: 'pcmc_enhancer_tab_blacklist',
        autoCopyType: 'pcmc_enhancer_autocopy_type',
        lockMode: 'pcmc_enhancer_lock_mode'
    };

    // lockMode: 0 Off, 1 Auto (unlock on paste), 2 Manual
    const DEFAULT_CONFIG = Object.freeze({ tabBlacklist: DEFAULT_TAB_BLACKLIST, autoCopyType: 'Length', lockMode: 1 });

    let CONFIG = { ...DEFAULT_CONFIG };
    let saveTimer = null;

    /** Replaces malformed fields with defaults so a hand-edited file cannot break the mod; unknown fields are kept. */
    function sanitizeConfig(raw) {
        const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
        const isStringList = Array.isArray(src.tabBlacklist) && src.tabBlacklist.every(s => typeof s === 'string');
        const lockMode = Number(src.lockMode);
        return {
            ...src,
            tabBlacklist: isStringList ? src.tabBlacklist : DEFAULT_TAB_BLACKLIST,
            autoCopyType: AUTO_COPY_TYPES.includes(src.autoCopyType) ? src.autoCopyType : DEFAULT_CONFIG.autoCopyType,
            lockMode: [0, 1, 2].includes(lockMode) ? lockMode : DEFAULT_CONFIG.lockMode
        };
    }

    function readLegacyConfig() {
        const legacy = {};
        const blacklist = localStorage.getItem(LEGACY_KEYS.tabBlacklist);
        if (blacklist) {
            try { legacy.tabBlacklist = JSON.parse(blacklist); } catch (e) { console.warn(LOG_PREFIX, 'Legacy blacklist is not valid JSON', e); }
        }
        const autoCopyType = localStorage.getItem(LEGACY_KEYS.autoCopyType);
        if (autoCopyType) legacy.autoCopyType = autoCopyType;
        const lockMode = localStorage.getItem(LEGACY_KEYS.lockMode);
        if (lockMode) legacy.lockMode = parseInt(lockMode, 10);
        return legacy;
    }

    /** Keeps the unreadable file next to the new one, otherwise the next save would silently overwrite it. */
    function backupBrokenConfig() {
        try {
            if (fs.existsSync(CONFIG_FILE)) fs.writeFileSync(CONFIG_FILE + '.broken.json', fs.readFileSync(CONFIG_FILE, 'utf-8'));
        } catch (e) { console.error(LOG_PREFIX, 'Could not back up broken config', e); }
    }

    function loadConfig() {
        try {
            if (fs.existsSync(CONFIG_FILE)) {
                CONFIG = sanitizeConfig({ ...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8')) });
                return;
            }
            CONFIG = sanitizeConfig({ ...DEFAULT_CONFIG, ...readLegacyConfig() });
            // Legacy keys are dropped only once the file exists, a failed write must not lose them.
            if (writeConfigNow()) Object.values(LEGACY_KEYS).forEach(key => localStorage.removeItem(key));
        } catch (e) {
            console.error(LOG_PREFIX, 'Config load error, defaults are used:', e);
            backupBrokenConfig();
            CONFIG = { ...DEFAULT_CONFIG };
        }
    }

    /** @returns {boolean} true when the file was written. */
    function writeConfigNow() {
        clearTimeout(saveTimer);
        saveTimer = null;
        try {
            fs.writeFileSync(CONFIG_FILE, JSON.stringify(CONFIG, null, 2));
            return true;
        } catch (e) {
            console.error(LOG_PREFIX, 'Config save error:', e);
            return false;
        }
    }

    /** Coalesces bursts of changes (auto-paste sets the type twice) into one synchronous disk write. */
    function saveConfig() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(writeConfigNow, CONFIG_SAVE_DELAY_MS);
    }

    function flushConfig() {
        if (saveTimer) writeConfigNow();
    }

    loadConfig();

    // --- I18N ---
    let langData = {
        "btn_paste_title": "Paste number from clipboard",
        "opt_no_copy": "No Copy",
        "title_autocopy": "Auto-Copy Parameter",
        "title_history": "History (Last 5)",
        "opt_empty": "(Empty)",
        "opt_history": "History",
        "msg_restored": "Restored: {val}",
        "title_lock": "Auto-Copy Lock (Prevents overwrite)",
        "msg_lock_off": "Lock: OFF",
        "msg_lock_auto": "Lock: Auto-Unlock",
        "msg_lock_manual": "Lock: Manual",
        "msg_switched": "Switched to {type}",
        "msg_copied": "{type} copied: {val} {unit}",
        "title_smart_gap": "Smart Gap: Click - capture distance / insert into focused field. Alt - next axis X>Y>Z, Shift+Alt - same negative, Ctrl+Shift+Alt - last axis. Starts Move if needed",
        "title_reset_pos": "Reset Position to (0,0,0) (starts Move if needed)",
        "msg_gap_captured": "Gap Captured: {val} {unit}",
        "msg_gap_applied": "Applied Gap: {val}",
        "msg_focus_axis": "Focus a Move axis to apply!",
        "msg_no_dist": "No distance detected",
        "msg_move_inactive": "Move could not be started (nothing selected?)",
        "msg_applied_axis": "Applied to {axis}: {val}",
        "msg_applied_last": "Applied to {axis} (Last): {val}",
        "msg_pos_reset": "Position Reset",
        "msg_auto_pasted": "Auto-Pasted: {val}",
        "msg_copy_hover": "Copied: {val}",
        "msg_axis_zero": "{axis}-Axis set to 0",
        "msg_axis_inverted": "{axis}-Axis inverted",
        "msg_rotate_90": "Rotated 90° along {axis}-Axis",
        "msg_rotate_45": "Rotated 45° along {axis}-Axis",
        "lbl_prm_length": "Length",
        "lbl_prm_radius": "Radius",
        "lbl_prm_area": "Area",
        "lbl_prm_volume": "Volume",
        "lbl_prm_pos_x": "Position X",
        "lbl_prm_pos_y": "Position Y",
        "lbl_prm_pos_z": "Position Z",
        "ctx_hint_click": "Click",
        "ctx_op_round": "Round",
        "lbl_general": "General",
        "title_limited_conic": "Caps Fillet / Chamfer distance at memorized Limit or field value",
        "lbl_edge_limit": "Limit",
        "msg_fillet_len_saved": "Limit L memorized: {val} {unit}",
        "msg_fillet_angle_saved": "Angle memorized: {deg}° -> Limit: {lim}",
        "msg_fillet_angle_only": "Angle memorized: {deg}° (Shift+click L to compute Limit)",
        "msg_fillet_mem_cleared": "Fillet limit memory cleared",
        "lbl_fillet_mem_limit": "Limit",
        "lbl_fillet_mem_length": "Length",
        "lbl_fillet_mem_angle": "Angle",
        "lbl_fillet_mem_right_angle": "Angle: 90° (Shift+click °)",
        "lbl_fillet_pick_len": "Shift+click Edge Length",
        "lbl_fillet_mem_status_auto": "Clears after Fillet",
        "lbl_fillet_mem_status_locked": "Kept after Fillet",
        "title_fillet_mem_clear": "Clear memorized Fillet limit",
        "title_fillet_mem_lock": "Auto-clear after Fillet (Click to enable Manual Lock)",
        "title_fillet_mem_unlock": "Manual Lock ON: Limit stays after Fillet (Click to unlock)",
        "title_fillet_pill_hint": "Memorized for Fillet Limit (Shift+Click another length for the second face)",
        "msg_fillet_len2_saved": "Second face L2 memorized: {val} {unit}",
        "msg_fillet_pair_restart": "New pair, L1 memorized: {val} {unit}",
        "title_fillet_chip_clear": "Reset this value",
        "title_fillet_limit_swap": "Swap Limit 1 and Limit 2",
        "title_fillet_limit_dual": "Limit 1 / Limit 2: Distance 1 and Distance 2 at which the fillet ends exactly on both face edges. Coupled at {deg}°: the allowed value of one side depends on the other, so the fillet never leaves a face.",
        "lbl_fillet_mem_dual": "D1 / D2"
    };

    const t = (k) => langData[k] || k;

    function loadTranslations() {
        if (!api) return;
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
        if (currentLang === 'en') return;

        const MOD_NAME = 'Input_Enhancer'; // имя JS-файла мода без расширения

        try {
            const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
            if (!baseDir) return;

            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            const candidates = [
                path.join(baseDir, fileName),                                    // 1. Папка мода (приоритет)
                path.join(path.dirname(baseDir), 'localization', fileName),      // 2. Общая папка (запасной)
            ];

            for (const p of candidates) {
                if (fs.existsSync(p)) {
                    Object.assign(langData, JSON.parse(fs.readFileSync(p, 'utf-8')));
                    break;
                }
            }
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] I18N Error:`, e);
        }
    }

    let lastKeyEvent = { ctrlKey: false, shiftKey: false, altKey: false };

    function toNonScientific(num) {
        const numStr = String(num);
        if (!numStr.toLowerCase().includes('e')) {
            return numStr;
        }
        let sign = "";
        if (num < 0) {
            sign = "-";
            num = -num;
        }
        const n_str = num.toString();
        if (n_str.indexOf("e") === -1) return sign + n_str;
    
        let [lead, mag] = n_str.split('e');
        let mag_int = parseInt(mag, 10);
        let [integer, decimal] = lead.split('.');
        decimal = decimal || "";
    
        if (mag_int > 0) {
            let decimal_part = decimal.substr(0, mag_int);
            let remaining_decimal = decimal.substr(mag_int);
            let zeros = "0".repeat(mag_int - decimal.length);
            return sign + integer + decimal_part + zeros + (remaining_decimal ? "." + remaining_decimal : "");
        } else {
            const zeros = "0".repeat(Math.max(0, -mag_int - 1));
            return sign + "0." + zeros + integer + decimal;
        }
    }

    const DIALOG_SUFFIX = '-DIALOG';
    const CONTENT_CONTAINER_SELECTOR = 'div.flex.flex-col.gap-2';
    const DIALOG_ATTACH_DELAY_MS = 150;

    const isDialogElement = (el) => !!el && el.nodeType === 1 && typeof el.tagName === 'string' && el.tagName.endsWith(DIALOG_SUFFIX);

    function getTabBlacklist() {
        return CONFIG.tabBlacklist || DEFAULT_TAB_BLACKLIST;
    }

    /** offsetParent is null for position:fixed dialogs (Plasticity beta), so being inside command-log also counts. */
    function isDialogVisible(el) {
        if (!el.isConnected) return false;
        return el.offsetParent !== null || el.getBoundingClientRect().height > 0 || el.closest('command-log') !== null;
    }

    const collectDialogs = (root) => Array.from(root.getElementsByTagName('*')).filter(isDialogElement);

    /**
     * Finds a visible command dialog. Dialogs normally live in command-log, so the full document
     * is walked only when none matches there.
     * @param {(dialog: Element) => boolean} predicate
     * @param {boolean} last - take the last match in DOM order (the most recently opened dialog).
     */
    function findCommandDialog(predicate = () => true, last = false) {
        const pick = (list) => (last ? list.slice().reverse() : list).find(el => isDialogVisible(el) && predicate(el)) || null;
        const inLogs = Array.from(document.querySelectorAll('command-log')).flatMap(collectDialogs);
        return pick(inLogs) || pick(collectDialogs(document));
    }

    const getActiveCommandDialog = () => findCommandDialog(undefined, true);
    const hasAxisInputs = (dialog) => dialog.querySelectorAll('input[type="text"]').length >= 3;
    // Scale and others also have three fields; writing a gap or a reset into Scale would be destructive.
    const isMoveDialog = (dialog) => dialog.tagName.includes('MOVE') && hasAxisInputs(dialog);

    /** Element.closest() cannot match a tag-name suffix, so the ancestors are walked manually. */
    function findOwningDialog(el) {
        for (let node = el; node; node = node.parentElement) {
            if (isDialogElement(node)) return node;
        }
        return null;
    }

    function isTabBlacklisted() {
        const dialog = getActiveCommandDialog();
        if (!dialog) return false;
        // Robust command name extraction (matches Persistent_settings.js logic)
        const commandName = dialog.tagName
            .replace(/-\d+/g, '')       // Remove numbers (e.g. -1)
            .replace(/-DIALOG$/i, '')   // Remove suffix
            .replace(/-/g, '')          // Remove remaining hyphens
            .toUpperCase();
        return getTabBlacklist().map(s => s.toUpperCase()).includes(commandName);
    }

    function addCustomStyles() {
        if (document.getElementById('enhancer-mod-styles')) return;
        const styles = `
        .mod-container {
            display: flex; flex-direction: column; align-items: center; width: inherit;
            position: relative; height: 100%;
        }

        .enhanced-input-wrapper {
            position: relative; display: flex; align-items: center;
            background-color: rgb(var(--neutral-50, 255 255 255) / 0.1);
            border-radius: 4px 4px 4px 0px;
            border: 1px solid transparent; width: 100%; height: 100%;
            font-family: sans-serif;
            transition: border-color 0.15s ease-in-out;
            box-sizing: border-box;
        }
        .enhanced-input-wrapper.disabled {
            pointer-events: none;
            opacity: 0.5;
            background-color: rgb(var(--neutral-50, 255 255 255) / 0.08);
        }
        .enhanced-input-wrapper:focus-within {
            border-color: rgb(var(--accent-500));
        }
        .enhanced-input-wrapper input {
            border: none !important; background-color: transparent !important;
            box-shadow: none !important; text-align: center;
            /* Zero basis: the field takes only what the buttons leave and never widens the wrapper. */
            flex: 1 1 0; min-width: 0; width: 0;
            color: transparent !important; /* Скрываем оригинал */
            -webkit-text-fill-color: transparent !important;
            text-shadow: none !important;
            caret-color: var(--dynamic-color, currentColor); /* Каретка берет вычисленный цвет */
        }

        /* ОВЕРЛЕЙ */
        .highlight-display {
            position: absolute; top: 0; left: 0; right: 0; bottom: 0;
            display: flex; align-items: center; justify-content: center;
            color: inherit; /* Наследуем цвет от wrapper */
            pointer-events: none; white-space: nowrap;
            font-family: inherit; font-size: inherit;
            transition: transform 0.15s cubic-bezier(0.2, 0.8, 0.2, 1);
            z-index: 20;
        }

        /* Opaque so field labels behind the raised value do not mix with the digits. */
        .enhanced-input-wrapper:hover .highlight-display {
            transform: translateY(-14px);
            background-color: rgb(var(--neutral-700, 33 33 33));
            border: 1px solid rgb(var(--neutral-50, 255 255 255) / 0.08);
            box-shadow: 0 2px 6px rgb(0 0 0 / 0.45);
            border-radius: 0.25rem;
            padding: 0 4px;
        }
        
        /* ПОДСВЕТКА (Акцент 500) */
        .highlight-digit {
            color: rgb(var(--accent-500)); font-weight: bold;
        }
        .highlight-digit-ctrl {
            color: rgb(var(--accent-500)); font-weight: bold; text-decoration: underline;
        }
            
        /* КНОПКИ (Стрелки, /2, Paste) */
        .input-arrow, .divide-button, .paste-button {
            background: transparent; border: none; cursor: pointer;
            user-select: none; opacity: 0; margin: 0 !important;
            /* Цвет кнопок чуть тусклее основного текста */
            color: var(--dynamic-color, rgb(150,150,150));
            transition: all 0.15s ease-in-out; pointer-events: none;
            flex-shrink: 0; box-sizing: content-box;
            border-radius: 0.25rem; /* Same as the native input */
        }
        .input-arrow { padding: 0 3px; font-size: 12px; height: 23px; line-height: 23px; display: flex; align-items: center; justify-content: center; }
        .input-arrow svg, .paste-button svg { display: block; pointer-events: none; flex-shrink: 0; }
        /* Explicit sizes: app-wide svg rules must not scale these pixel-sized glyphs. */
        .input-arrow svg { width: 3px !important; height: 10px !important; }
        .paste-button svg { width: 6px !important; height: 8px !important; }
        .divide-button { height: 23px; line-height: 23px; font-size: 10px; max-width: 0; padding: 0; overflow: hidden; white-space: nowrap; }
        .paste-button { 
            height: 23px; line-height: 23px; max-width: 0; padding: 0; 
            overflow: hidden; display: flex; align-items: center; justify-content: center;
            font-size: 10px;
        }

        .multiplier-indicator {
            color: var(--dynamic-color, rgb(150,150,150)); opacity: 0;
            background-color: rgb(var(--neutral-50, 255 255 255) / 0.04);
            padding: 0px 6px; border-radius: 0 0 4px 4px; font-size: 10px;
            font-style: italic; height: 14px; line-height: 14px; margin-top: 0px;
            user-select: none; transition: opacity 0.15s ease-in-out; right: 0px;
            position: absolute; bottom: -14px; z-index: 30;
        }

        /* HOVER STATES */
        .enhanced-input-wrapper:hover .input-arrow,
        .enhanced-input-wrapper:hover .divide-button,
        .enhanced-input-wrapper:hover .paste-button,
        .enhanced-input-wrapper:focus-within .input-arrow,
        .enhanced-input-wrapper:focus-within .divide-button,
        .enhanced-input-wrapper:focus-within .paste-button {
            opacity: 1; pointer-events: auto;
        }
        .mod-container:hover .multiplier-indicator,
        .mod-container:focus-within .multiplier-indicator {
            opacity: 1;
        }
        .enhanced-input-wrapper:hover .divide-button,
        .enhanced-input-wrapper:focus-within .divide-button {
            max-width: 30px; padding-left: 0; padding-right: 0;
        }
        .enhanced-input-wrapper:hover .paste-button,
        .enhanced-input-wrapper:focus-within .paste-button {
            max-width: 30px; padding-left: 0; padding-right: 1px;
        }
        
        /* Light hover and press feedback; the field background is already white/0.1, so a white tint stays subtle. */
        .input-arrow:hover, .divide-button:hover, .paste-button:hover {
            background: rgb(var(--neutral-50, 255 255 255) / 0.1);
            color: rgb(var(--neutral-50, 255 255 255)); opacity: 1;
        }
        .input-arrow:active, .divide-button:active, .paste-button:active {
            background: rgb(var(--neutral-50, 255 255 255) / 0.18);
        }


        /* SELECTION PANEL PILLS INTERACTION */
        .group.rounded-lg.bg-black-800-alpha.p-2.contain-style .bg-black-100-alpha {
            cursor: pointer !important;
            transition: all 0.1s ease-in-out;
        }
        .group.rounded-lg.bg-black-800-alpha.p-2.contain-style .bg-black-100-alpha:hover {
            background-color: rgb(var(--neutral-600)) !important;
            color: white !important;
        }
        .group.rounded-lg.bg-black-800-alpha.p-2.contain-style .bg-black-100-alpha:active {
            background-color: rgb(var(--accent-600)) !important;
        }

        .controls-container {
            display: flex; align-items: center; gap: 2px;
        }

        .autocopy-lock-btn.locked {
            color: rgb(var(--accent-comp-500-rgb, 239 68 68));
            background: rgb(var(--accent-comp-500-rgb, 239 68 68) / 0.15);
            border-color: rgb(var(--accent-comp-500-rgb, 239 68 68) / 0.3);
        }
        
        .gap-btn.active { color: rgb(var(--accent-500)); background: rgb(var(--accent-500) / 0.15); }
        .xyz-btn-container { display: flex; align-items: center; gap: 2px; margin-left: auto; }

        /* CONTEXT MENU */
        .enhancer-context-menu-item {
            padding: 4px 8px;
            cursor: pointer;
            font-size: 11px;
            color: rgb(var(--neutral-200));
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 12px;
            transition: background 0.1s;
        }
        .enhancer-context-menu-item:hover {
            background: rgb(var(--accent-600-rgb, var(--accent-600)) / var(--pcmc-accent-600-opacity, 1));
            backdrop-filter: blur(var(--pcmc-accent-600-blur, 0px));
            color: rgb(var(--accent-50, 255 255 255));
        }
        .enhancer-context-menu-shortcut {
            opacity: 0.5;
            font-size: 10px;
        }
        
        /* SMALL DROPDOWN */
        .enhancer-small-dropdown .pcmc-option {
            padding: 4px 8px !important;
            font-size: 11px !important;
            white-space: nowrap;
        }

        /* FILLET LIMIT CHECKBOX ROW */
        .pcmc-fillet-limit-col {
            display: flex;
            flex-direction: row;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            width: 100%;
            min-width: 0;
            margin-top: 2px;
        }
        .pcmc-fillet-limit-toggle {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            height: 24px;
            padding: 0 4px;
            border-radius: 4px;
            border: none;
            background: transparent;
            color: rgb(var(--neutral-400, 163 163 163));
            font-size: 11px;
            cursor: pointer;
            user-select: none;
            flex-shrink: 0;
            transition: color 0.12s ease, background 0.12s ease;
        }
        .pcmc-fillet-limit-toggle:hover {
            color: white;
            background: rgba(255, 255, 255, 0.06);
        }
        .pcmc-fillet-limit-toggle.active {
            color: rgb(229, 231, 235);
        }
        .pcmc-limit-checkbox-box {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 14px;
            height: 14px;
            border-radius: 3px;
            border: 1px solid rgba(255, 255, 255, 0.28);
            background: rgba(0, 0, 0, 0.25);
            color: transparent;
            flex-shrink: 0;
            transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease;
        }
        .pcmc-fillet-limit-toggle:hover .pcmc-limit-checkbox-box {
            border-color: rgba(255, 255, 255, 0.48);
        }
        .pcmc-fillet-limit-toggle.active .pcmc-limit-checkbox-box {
            background: rgba(16, 185, 129, 0.28);
            border-color: rgba(16, 185, 129, 0.78);
            color: rgb(110, 231, 183);
        }
        .pcmc-fillet-limit-field {
            flex: 1 1 0%;
            min-width: 0;
            transition: opacity 0.12s ease;
        }
        .pcmc-fillet-limit-col:not(.active) .pcmc-fillet-limit-field,
        .pcmc-fillet-limit-col:not(.active) .pcmc-fillet-limit-swap {
            opacity: 0.5;
        }
        .pcmc-fillet-limit-swap {
            display: none;
            align-items: center;
            justify-content: center;
            width: 16px;
            height: 24px;
            padding: 0;
            border: none;
            border-radius: 0.25rem;
            background: transparent;
            color: rgb(var(--neutral-400, 163 163 163));
            cursor: pointer;
            flex-shrink: 0;
            transition: color 0.12s ease, background 0.12s ease;
        }
        .pcmc-fillet-limit-swap:hover {
            color: white;
            background: rgba(255, 255, 255, 0.06);
        }
        .pcmc-fillet-limit-field.side2 {
            display: none;
        }
        .pcmc-fillet-limit-col.dual {
            gap: 3px;
        }
        /* Two enhanced fields share the row, so the checkbox drops its caption (the tooltip keeps it). */
        .pcmc-fillet-limit-col.dual .pcmc-fillet-limit-toggle .select-none {
            display: none;
        }
        .pcmc-fillet-limit-col.dual .pcmc-fillet-limit-swap {
            display: inline-flex;
        }
        .pcmc-fillet-limit-col.dual .pcmc-fillet-limit-field.side2 {
            display: block;
        }

        /* FILLET MEMORY PILLS & BAR */
        .group.rounded-lg.bg-black-800-alpha.p-2.contain-style .bg-black-100-alpha.pcmc-pill-memorized {
            background-color: rgba(16, 185, 129, 0.22) !important;
            color: rgb(167, 243, 208) !important;
            box-shadow: inset 0 0 0 1px rgba(16, 185, 129, 0.55);
            padding-right: 5px !important;
            max-width: none !important;
            overflow: visible !important;
        }
        .pcmc-pill-check {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            vertical-align: middle;
            margin-left: 3px;
            color: rgb(110, 231, 183);
            flex-shrink: 0;
            pointer-events: none;
        }
        .pcmc-pill-check svg {
            width: 10px;
            height: 10px;
            display: block;
        }
        .pcmc-fillet-mem-bar {
            display: flex;
            flex-direction: column;
            gap: 3px;
            margin-top: 4px;
            padding: 4px 6px;
            border-radius: 4px;
            background: rgba(16, 185, 129, 0.12);
            border: 1px solid rgba(16, 185, 129, 0.32);
            color: rgb(209, 250, 229);
            font-size: 10px;
            line-height: 1.25;
            transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
        }
        .pcmc-fillet-mem-bar.locked {
            background: rgb(var(--accent-comp-500-rgb, 239 68 68) / 0.14);
            border-color: rgb(var(--accent-comp-500-rgb, 239 68 68) / 0.42);
            color: rgb(254, 226, 226);
        }
        .pcmc-fillet-mem-header {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 6px;
            min-width: 0;
        }
        .pcmc-fillet-mem-main {
            display: flex;
            align-items: center;
            gap: 4px;
            min-width: 0;
            flex: 1;
        }
        .pcmc-fillet-mem-text {
            font-size: 10.5px;
            font-weight: 600;
            line-height: 1.25;
            white-space: normal;
            word-break: break-word;
            color: inherit;
        }
        .pcmc-fillet-mem-details {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 2px 6px;
            padding-top: 3px;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
            font-size: 9.5px;
            line-height: 1.25;
            color: rgba(209, 250, 229, 0.85);
        }
        .pcmc-fillet-mem-bar.locked .pcmc-fillet-mem-details {
            border-top-color: rgb(var(--accent-comp-500-rgb, 239 68 68) / 0.22);
            color: rgba(254, 226, 226, 0.88);
        }
        .pcmc-fillet-mem-chip {
            display: inline-flex;
            align-items: center;
            gap: 2px;
            white-space: nowrap;
        }
        .pcmc-fillet-mem-chip-clear {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 11px;
            height: 11px;
            padding: 0;
            border: none;
            border-radius: 0.25rem;
            background: transparent;
            color: inherit;
            opacity: 0.45;
            cursor: pointer;
            transition: opacity 0.12s ease, background 0.12s ease;
        }
        .pcmc-fillet-mem-chip-clear:hover {
            opacity: 1;
            background: rgba(255, 255, 255, 0.1);
        }
        .pcmc-fillet-mem-status {
            font-size: 9px;
            line-height: 1.2;
            opacity: 0.75;
        }
        .pcmc-fillet-mem-bar.locked .pcmc-fillet-mem-status {
            color: rgb(252, 165, 165);
            opacity: 0.95;
        }
        .pcmc-fillet-mem-icon {
            display: inline-flex;
            color: rgb(52, 211, 153);
            flex-shrink: 0;
        }
        .pcmc-fillet-mem-bar.locked .pcmc-fillet-mem-icon {
            color: rgb(var(--accent-comp-500-rgb, 239 68 68));
        }
        .pcmc-fillet-mem-actions {
            display: inline-flex;
            align-items: center;
            gap: 2px;
            flex-shrink: 0;
        }
        .pcmc-fillet-mem-lock,
        .pcmc-fillet-mem-clear {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 14px;
            height: 14px;
            border-radius: 3px;
            color: rgb(var(--neutral-400));
            background: transparent;
            border: 1px solid transparent;
            cursor: pointer;
            flex-shrink: 0;
            padding: 0;
        }
        .pcmc-fillet-mem-lock:hover,
        .pcmc-fillet-mem-clear:hover {
            color: white;
            background: rgba(255, 255, 255, 0.14);
        }
        .pcmc-fillet-mem-lock.locked {
            color: rgb(var(--accent-comp-500-rgb, 239 68 68));
            background: rgb(var(--accent-comp-500-rgb, 239 68 68) / 0.15);
            border-color: rgb(var(--accent-comp-500-rgb, 239 68 68) / 0.35);
        }
        .pcmc-fillet-mem-lock.locked:hover {
            color: white;
            background: rgb(var(--accent-comp-500-rgb, 239 68 68) / 0.35);
        }
    `;
        const styleSheet = document.createElement("style");
        styleSheet.id = 'enhancer-mod-styles';
        styleSheet.type = "text/css";
        styleSheet.textContent = styles;
        document.head.appendChild(styleSheet);
        disposers.push(() => styleSheet.remove());
    }

    /* ---------------------------------------------------------------
       Overlay rendering
       --------------------------------------------------------------- */

    const renderKeys = new WeakMap();

    /**
     * Renders text segments as spans. textContent keeps pasted markup inert (fields are user-editable and the
     * app has fs access); skipping identical renders avoids a mutation storm on every key repeat.
     * @param {HTMLElement} display
     * @param {Array<{text: string, cls?: string}>} segments
     */
    function renderSegments(display, segments) {
        const key = segments.map(s => `${s.cls || ''}\u0001${s.text}`).join('\u0002');
        if (renderKeys.get(display) === key) return;
        renderKeys.set(display, key);
        display.replaceChildren(...segments.map(({ text, cls }) => {
            const span = document.createElement('span');
            if (cls) span.className = cls;
            span.textContent = text;
            return span;
        }));
    }

    const renderPlain = (display, value) => renderSegments(display, [{ text: String(value) }]);

    function setOpacity(el, value) {
        if (el.style.opacity !== value) el.style.opacity = value;
    }

    function setTextIfChanged(el, text) {
        if (el.textContent !== text) el.textContent = text;
    }

    const isContainerActive = (container) => container.matches(':hover') || container.matches(':focus-within');

    /** Shows the digit highlight on the hovered or focused field and the plain value on the others. */
    function refreshContainer(container, mods) {
        const input = container.querySelector('input');
        const display = container.querySelector('.highlight-display');
        const indicator = container.querySelector('.multiplier-indicator');
        if (!input || !display || !indicator) return;
        if (isContainerActive(container)) {
            updateHighlight(input, display, indicator, mods);
            return;
        }
        renderPlain(display, input.value);
        setOpacity(indicator, '');
    }

    /** Creates a menu row with a label and a shortcut hint. */
    function createMenuItem(label, hint) {
        const el = document.createElement('div');
        el.className = 'enhancer-context-menu-item';
        const labelEl = document.createElement('span');
        labelEl.textContent = label;
        const hintEl = document.createElement('span');
        hintEl.className = 'enhancer-context-menu-shortcut';
        hintEl.textContent = hint;
        el.append(labelEl, hintEl);
        return el;
    }

    /* ---------------------------------------------------------------
       Clipboard
       --------------------------------------------------------------- */

    const CLIPBOARD_POLL = { stepMs: 25, maxMs: 300 };

    /** Extracts the first number from text such as "12,5 mm"; NaN when there is none. */
    function parseClipboardNumber(text) {
        const match = String(text || '').match(/-?[\d,.]+/);
        if (!match) return NaN;
        const valStr = match[0].replace(',', '.');
        return parseFloat(valStr.endsWith('.') ? valStr.slice(0, -1) : valStr);
    }

    async function readClipboardSafe() {
        try {
            return await navigator.clipboard.readText();
        } catch (e) {
            return null;
        }
    }

    /**
     * Clicks a Selection pill (Plasticity then copies the precise value) and reads it back.
     * Polls until the clipboard changes: a fixed 50 ms wait sometimes returned the previous value.
     * @returns {Promise<number>} NaN when the clipboard is unavailable.
     */
    async function copyPillValue(pill) {
        const before = await readClipboardSafe();
        pill.click();
        for (let waited = 0; waited < CLIPBOARD_POLL.maxMs; waited += CLIPBOARD_POLL.stepMs) {
            await delay(CLIPBOARD_POLL.stepMs);
            const text = await readClipboardSafe();
            if (text !== null && text !== before) return parseClipboardNumber(text);
        }
        // Copying the same value twice leaves the clipboard unchanged, which is still a valid result.
        return parseClipboardNumber(await readClipboardSafe());
    }

    /** Copies full precision from a Selection pill and normalizes radians to degrees when copying angle pills. */
    async function captureExactPillNumber(pill, parsedVal, isAngle) {
        const raw = await copyPillValue(pill);
        if (isNaN(raw)) return parsedVal;
        if (!isAngle || Math.abs(raw - parsedVal) <= 0.5) return raw;
        const rawDeg = (raw * 180) / Math.PI;
        return Math.abs(rawDeg - parsedVal) <= 0.5 ? rawDeg : raw;
    }

    function updateValue(input, event, manualDirection = 0) {
        const container = input.closest('.mod-container');
        
        let currentValue = parseFloat(input.value.replace(',', '.')) || 0;
        let direction = manualDirection;
        if (event.type === 'keydown') {
            if (event.key === 'ArrowUp') direction = 1;
            if (event.key === 'ArrowDown') direction = -1;
        } else if (event.type === 'wheel') {
            const delta = event.deltaY !== 0 ? event.deltaY : event.deltaX;
            direction = delta < 0 ? 1 : -1;
        }
        
        let newValue = currentValue;
        
        if (event.ctrlKey && event.shiftKey && !event.altKey) {
            const fixedStep = 45;
            newValue = currentValue + (fixedStep * direction);
        } else {
            let step = 0.1;
            if (event.ctrlKey && event.shiftKey && event.altKey) step = 0.0001;
            else if (event.shiftKey && event.altKey) step = 0.001;
            else if (event.ctrlKey && event.altKey) step = 5;
            else if (event.ctrlKey) step = 10;
            else if (event.shiftKey) step = 1;
            else if (event.altKey) step = 0.01;
            
            if (direction !== 0) newValue = currentValue + (step * direction);
        }

        if (newValue !== currentValue) {
            const rounded = parseFloat(newValue.toFixed(5));
            const finalValue = clampToFilletMax(input, rounded);
            if (finalValue === currentValue && isAtFilletMax(input, currentValue)) return;
            input.value = finalValue;
            input.dataset.lastPolledValue = String(finalValue);
            input.dispatchEvent(new Event('change', { bubbles: true }));
            
            if (container) {
                const display = container.querySelector('.highlight-display');
                const indicator = container.querySelector('.multiplier-indicator');
                if (display && indicator) {
                    forceUpdateHighlight(input, event);
                }
            }
        }
    }
	
    function showContextMenu(event, input, highlightDisplay, multiplierIndicator) {
        const existing = document.querySelector('.pcmc-window.enhancer-menu');
        if (existing) existing.remove();

        const menu = document.createElement('div');
        menu.className = 'pcmc-window enhancer-menu';
        menu.style.cssText = 'position: fixed; padding: 4px 0; z-index: 10000; min-width: 120px; display: flex; flex-direction: column;';
        
        let closeMenu;

        const applyOp = (opFn) => {
            const currentValue = parseFloat(input.value.replace(',', '.')) || 0;
            let newValue;
            
            if (opFn === 'round') {
                 const valStr = input.value.replace(',', '.');
                 const decimalIndex = valStr.indexOf('.');
                 const decimalPlaces = decimalIndex === -1 ? 0 : valStr.length - decimalIndex - 1;
                 newValue = parseFloat(currentValue.toFixed(Math.max(0, decimalPlaces - 1)));
            } else {
                newValue = opFn(currentValue);
            }
            
            if (opFn !== 'round') {
                 newValue = parseFloat(newValue.toFixed(5));
            }
            newValue = clampToFilletMax(input, newValue);
            if (newValue === currentValue && isAtFilletMax(input, currentValue)) {
                if (closeMenu) closeMenu(); else menu.remove();
                return;
            }

            input.value = newValue;
            input.dataset.lastPolledValue = String(newValue);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            
            updateHighlight(input, highlightDisplay, multiplierIndicator, { ctrlKey: false, shiftKey: false, altKey: false });
            if (closeMenu) closeMenu(); else menu.remove();
        };

        const items = [
            { label: '/ 2', hint: t('ctx_hint_click'), fn: v => v / 2 },
            { label: '* 2', hint: 'Shift', fn: v => v * 2 },
            { label: '* -1', hint: 'Alt', fn: v => v * -1 },
            { label: '* 0', hint: 'Ctrl', fn: v => 0 },
            { label: '= 1', hint: 'Ctrl+Shift', fn: v => 1 },
            { label: '* π', hint: 'Ctrl+Alt', fn: v => v * Math.PI },
            { label: t('ctx_op_round'), hint: 'Shift+Alt', fn: 'round' },
        ];

        items.forEach(item => {
            const el = createMenuItem(item.label, item.hint);
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                applyOp(item.fn);
            });
            menu.appendChild(el);
        });

        document.body.appendChild(menu);
        
        const rect = menu.getBoundingClientRect();
        let x = event.clientX;
        let y = event.clientY;
        
        if (x + rect.width > window.innerWidth) x = window.innerWidth - rect.width - 5;
        if (y + rect.height > window.innerHeight) y = window.innerHeight - rect.height - 5;
        
        menu.style.left = `${x}px`;
        menu.style.top = `${y}px`;

        const onPointerDown = (e) => {
            if (menu.contains(e.target) || e.target.closest('.divide-button')) return;
            closeMenu();
        };
        closeMenu = () => {
            menu.remove();
            window.removeEventListener('pointerdown', onPointerDown, true);
        };
        setTimeout(() => window.addEventListener('pointerdown', onPointerDown, true), 10);
    }

    function forceUpdateHighlight(input, event) {
        const container = input.closest('.mod-container');
        if (container) refreshContainer(container, event || lastKeyEvent);
    }	


    function addWheelHandler(input) {
        if (input.dataset.wheelEnhanced) {
            return;
        }

        input.addEventListener('wheel', (e) => {
            const value = input.value;
            if (value.trim() !== '' && isNaN(parseFloat(value.replace(',', '.')))) {
                return;
            }

            e.preventDefault();

            const wasFocused = document.activeElement === input;
            let selectionStart = null;
            let selectionEnd = null;
            if (wasFocused) {
                try {
                    selectionStart = input.selectionStart;
                    selectionEnd = input.selectionEnd;
                } catch (err) { }
            }

            updateValue(input, e);

            if (wasFocused) {
                setTimeout(() => {
                    if (document.body.contains(input)) {
                        input.focus();
                        if (selectionStart !== null) { try { input.setSelectionRange(selectionStart, selectionEnd); } catch (err) { /* ignore */ } }
                    }
                }, 0);
            }
        }, { passive: false });

        input.dataset.wheelEnhanced = 'true';
    }


    function addWheelListener(input) {
        if (input.readOnly || input.closest('.enhanced-input-wrapper')) {
            return;
        }

        if (input.type === 'text') {
            const placeholder = (input.placeholder || '').toLowerCase();
            const nonNumericPlaceholders = ['поиск', 'search', 'имя', 'name', 'файл', 'file', 'комментарий', 'comment', 'нажмите клавишу', 'press a key'];
            if (nonNumericPlaceholders.some(p => placeholder.includes(p))) {
                return;
            }
        }
        addWheelHandler(input);
    }


    function enhanceSpanInput(container) {
        if (container.dataset.spanEnhanced) {
            return;
        }

        const buttons = container.querySelectorAll('button');
        const minusButton = buttons[0];
        const plusButton = buttons[buttons.length - 1];

        if (!minusButton || !plusButton) {
            return;
        }

        container.addEventListener('wheel', (e) => {
            e.preventDefault();
            e.stopPropagation();

            const direction = e.deltaY < 0 ? 1 : -1; 
            
            let clicks = 1;
            if (e.ctrlKey) {
                clicks = 10;
            } else if (e.shiftKey) {
                clicks = 5;
            }

            const buttonToClick = direction > 0 ? plusButton : minusButton;

            for (let i = 0; i < clicks; i++) {
                buttonToClick.click();
            }
        }, { passive: false });

        container.dataset.spanEnhanced = 'true';
    }

    function enhanceCombScale(container) {
        if (container.dataset.combScaleEnhanced) return;
        
        const span = container.querySelector('span');
        if (!span || !span.textContent.toLowerCase().includes('comb scale')) return;
        
        const input = container.querySelector('input[type="text"]');
        if (!input) return;

        const btnContainer = document.createElement('div');
        btnContainer.style.cssText = 'display: flex; gap: 2px; margin-left: 4px;';

        const btn = document.createElement('button');
        btn.innerText = '/2';
        btn.className = 'comb-math-btn inline-flex shrink-0 items-center justify-center rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-black-50-alpha text-black-300';
        btn.style.cssText = 'width: 24px; height: 24px; font-size: 11px;';
        btn.title = '/2 (Shift: *2)';
        
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const multiplier = e.shiftKey ? 2 : 0.5;
            const currentValue = parseFloat(input.value.replace(',', '.')) || 0;
            const newValue = parseFloat((currentValue * multiplier).toFixed(5));
            const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
            if (nativeInputValueSetter) {
                nativeInputValueSetter.call(input, newValue);
            } else {
                input.value = newValue;
            }
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
        });

        btnContainer.appendChild(btn);
        container.appendChild(btnContainer);
        container.dataset.combScaleEnhanced = 'true';
    }

    // Inline on purpose: PCMC_IconManager wraps icons into a fixed-size mask span (its CSS sets the size, not the SVG)
    // and caches them until restart, which made these pixel-sized field glyphs too large and impossible to resize.
    const BUTTON_ICONS = {
        arrowLeft: '<svg width="3" height="10" viewBox="0 0 3 10" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"><polyline points="2.5 0.5 0.5 5 2.5 9.5"/></svg>',
        arrowRight: '<svg width="3" height="10" viewBox="0 0 3 10" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"><polyline points="0.5 0.5 2.5 5 0.5 9.5"/></svg>',
        paste: '<svg width="6" height="8" viewBox="3.5 1.3 17.5 22" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 4V2.5h6V4"/><line x1="9" y1="11" x2="15" y2="11"/><line x1="9" y1="15" x2="13" y2="15"/></svg>'
    };

    /** Static SVG markup of a field button icon. */
    const getIcon = (key) => BUTTON_ICONS[key];

    const isCompactLayout = () => document.body.classList.contains('pcmc-compact-layout-active');

    function setNativeTextColor(input, value) {
        input.style.setProperty('color', value, 'important');
        input.style.setProperty('-webkit-text-fill-color', value, 'important');
    }

    function clearNativeTextColor(input) {
        input.style.removeProperty('color');
        input.style.removeProperty('-webkit-text-fill-color');
    }

    /**
     * Focused fields show the native text so the caret edits what is visible; blurred fields show the overlay.
     * Compact Command Bar renders the native text itself, so the overlay stays hidden there.
     */
    function applyFocusStyle(input, display, focused) {
        if (isCompactLayout()) {
            display.style.visibility = 'hidden';
            clearNativeTextColor(input);
            return;
        }
        display.style.visibility = focused ? 'hidden' : 'visible';
        setNativeTextColor(input, focused ? 'var(--dynamic-color, inherit)' : 'transparent');
    }

    /**
     * Creates the DOM structure for the enhanced input.
     * @param {HTMLInputElement} input - The original input element.
     * @param {string} detectedColor - The computed color of the input.
     * @returns {Object} An object containing references to created DOM elements.
     */
    function createEnhancedInputDOM(input, detectedColor) {
        const modContainer = document.createElement('div');
        modContainer.className = 'mod-container';

        const wrapper = document.createElement('div');
        wrapper.className = 'enhanced-input-wrapper';

        if (detectedColor !== 'inherit') {
            wrapper.style.setProperty('--dynamic-color', detectedColor);
            if (input.disabled) wrapper.classList.add('disabled');
            input.dataset.lastDisabled = String(input.disabled);
        }

        const inputContainer = document.createElement('div');
        Object.assign(inputContainer.style, { position: 'relative', flexGrow: '1', display: 'flex' });

        const multiplierIndicator = document.createElement('span');
        multiplierIndicator.className = 'multiplier-indicator';

        const highlightDisplay = document.createElement('div');
        highlightDisplay.className = 'highlight-display';

        // Hide original input text but keep caret if not in compact mode
        if (!isCompactLayout()) setNativeTextColor(input, 'transparent');
        input.style.caretColor = '';

        input.parentNode.insertBefore(modContainer, input);
        modContainer.appendChild(wrapper);
        modContainer.appendChild(multiplierIndicator);

        const createBtn = (cls, title = '') => {
            const btn = document.createElement('button');
            btn.className = cls;
            if (title) btn.title = title;
            btn.setAttribute('tabindex', '-1');
            return btn;
        };
        const createIconBtn = (iconName, cls, title) => {
            const btn = createBtn(cls, title);
            btn.innerHTML = getIcon(iconName);
            return btn;
        };

        const leftArrow = createIconBtn('arrowLeft', 'input-arrow left-arrow');
        const pasteButton = createIconBtn('paste', 'paste-button', t('btn_paste_title'));
        const divideButton = createBtn('divide-button');
        divideButton.textContent = '/2';
        const rightArrow = createIconBtn('arrowRight', 'input-arrow right-arrow');

        wrapper.append(leftArrow, pasteButton, inputContainer, divideButton, rightArrow);
        inputContainer.append(input, highlightDisplay);

        return { modContainer, wrapper, leftArrow, pasteButton, divideButton, rightArrow, highlightDisplay, multiplierIndicator };
    }

    function applyButtonValue(input, ui, value, event) {
        const clamped = clampToFilletMax(input, value);
        input.value = clamped;
        input.dataset.lastPolledValue = String(clamped);
        input.dispatchEvent(new Event('change', { bubbles: true }));
        updateHighlight(input, ui.highlightDisplay, ui.multiplierIndicator, event);
    }

    /** Value of the math (/2) button for the pressed modifiers. */
    function computeDivideValue(input, e) {
        const currentValue = parseNumber(input.value) || 0;
        if (e.shiftKey && e.altKey) {
            const valStr = input.value.replace(',', '.');
            const decimalIndex = valStr.indexOf('.');
            const decimalPlaces = decimalIndex === -1 ? 0 : valStr.length - decimalIndex - 1;
            return parseFloat(currentValue.toFixed(Math.max(0, decimalPlaces - 1)));
        }
        let newValue = currentValue / 2;
        if (e.ctrlKey && e.altKey) newValue = currentValue * Math.PI;
        else if (e.ctrlKey && e.shiftKey) newValue = 1;
        else if (e.shiftKey) newValue = currentValue * 2;
        else if (e.altKey) newValue = currentValue * -1;
        else if (e.ctrlKey) newValue = 0;
        return parseFloat(newValue.toFixed(5));
    }

    function bindStepControls(input, ui) {
        input.addEventListener('keydown', (e) => {
            if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
            e.preventDefault();
            const { selectionStart, selectionEnd } = input;
            updateValue(input, e);
            setTimeout(() => {
                input.focus();
                input.setSelectionRange(selectionStart, selectionEnd);
            }, 0);
        });
        addWheelHandler(input);
        ui.leftArrow.addEventListener('click', (e) => updateValue(input, e, -1));
        ui.rightArrow.addEventListener('click', (e) => updateValue(input, e, 1));
    }

    function bindPasteButton(input, ui) {
        ui.pasteButton.addEventListener('click', async (e) => {
            let value = parseClipboardNumber(await readClipboardSafe());
            if (isNaN(value)) return;
            value = clampToFilletMax(input, value);
            input.value = value;
            input.dataset.lastPolledValue = String(value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            updateHighlight(input, ui.highlightDisplay, ui.multiplierIndicator, e);
        });
    }

    function bindDivideButton(input, ui) {
        ui.divideButton.addEventListener('click', (e) => applyButtonValue(input, ui, computeDivideValue(input, e), e));
        ui.divideButton.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            showContextMenu(e, input, ui.highlightDisplay, ui.multiplierIndicator);
        });
    }

    function bindValueTracking(input, ui) {
        const { highlightDisplay, multiplierIndicator } = ui;
        setTimeout(() => {
            if (!input.isConnected) return;
            updateHighlight(input, highlightDisplay, multiplierIndicator, lastKeyEvent);
            input.dataset.lastPolledValue = input.value;
        }, 100);

        let inputTimeout = null;
        input.addEventListener('input', () => {
            input.dataset.lastPolledValue = input.value;
            clearTimeout(inputTimeout);
            inputTimeout = setTimeout(() => {
                updateHighlight(input, highlightDisplay, multiplierIndicator, lastKeyEvent);
                trackSmartGapSign(input);
            }, 0);
        });
    }

    function bindFocusStyling(input, ui) {
        const display = ui.highlightDisplay;
        input.addEventListener('focus', () => {
            applyFocusStyle(input, display, true);
            trackSmartGapAxis(input);
            SelectionDebugger.consumeAutoPaste(input);
        });
        input.addEventListener('blur', () => {
            applyFocusStyle(input, display, false);
            if (!isCompactLayout()) updateHighlight(input, display, ui.multiplierIndicator, lastKeyEvent);
        });

        // The field may already be focused when it gets enhanced.
        const focused = document.activeElement === input;
        applyFocusStyle(input, display, focused);
        if (focused && !isCompactLayout()) trackSmartGapAxis(input);
    }

    /**
     * Binds event listeners to the enhanced input UI.
     * @param {HTMLInputElement} input - The original input.
     * @param {Object} ui - The UI elements object from createEnhancedInputDOM.
     */
    function bindEnhancedInputEvents(input, ui) {
        bindStepControls(input, ui);
        bindPasteButton(input, ui);
        bindDivideButton(input, ui);
        bindValueTracking(input, ui);
        bindFocusStyling(input, ui);
    }

    /** Index 0-2 of an X/Y/Z field in a Move dialog, or -1. Feeds the Ctrl+Shift+Alt Smart Gap "last axis" mode. */
    function getMoveAxisIndex(input) {
        const dialog = findOwningDialog(input);
        if (!dialog || !dialog.tagName.includes('MOVE')) return -1;
        const inputs = Array.from(dialog.querySelectorAll('input[type="text"]'));
        if (inputs.length < 3) return -1;
        const idx = inputs.indexOf(input);
        return idx >= 0 && idx <= 2 ? idx : -1;
    }

    function rememberAxisSign(input) {
        const val = parseNumber(input.value);
        if (!isNaN(val) && val !== 0) SelectionDebugger.lastAxisMultiplier = val < 0 ? -1 : 1;
    }

    function trackSmartGapSign(input) {
        if (getMoveAxisIndex(input) >= 0) rememberAxisSign(input);
    }

    function trackSmartGapAxis(input) {
        const idx = getMoveAxisIndex(input);
        if (idx < 0) return;
        SelectionDebugger.lastAxisIndex = idx;
        rememberAxisSign(input);
    }

    function enhanceInputField(input) {
        if (input.closest('.mod-container') || !input.isConnected) return;
        
        let detectedColor = window.getComputedStyle(input).color;
        if (!detectedColor || detectedColor === 'rgba(0, 0, 0, 0)' || detectedColor === 'transparent') {
             detectedColor = 'inherit';
        }

        // Refactored into two main steps: UI creation and Event binding
        const ui = createEnhancedInputDOM(input, detectedColor);
        bindEnhancedInputEvents(input, ui);
    }

    const NUMERIC_TEXT_INPUT = 'input[type="text"]:not([readonly])';
    const dialogObservers = new Map();

    function enhanceDialogInput(input) {
        if (!input.closest('#config-editor-panel')) enhanceInputField(input);
    }

    function disconnectDialogObserver(dialog) {
        const observer = dialogObservers.get(dialog);
        if (!observer) return;
        observer.disconnect();
        dialogObservers.delete(dialog);
    }

    const isFilletDialog = (dialog) => !!dialog && dialog.tagName.includes('FILLET');
    const FILLET_FACTORY_PROPS = ['distance', 'distance1', 'distance2', 'd1', 'd2'];
    const FILLET_DISTANCE_PATTERN = /^(distance(?:\s*[12])?|дистанция(?:\s*[12])?|расстояние(?:\s*[12])?)$/i;
    const UI_UNIT_TO_METERS = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048 };
    const CAD_METERS_SCALES = [1, 0.1, 0.01, 0.001, 0.0254, 0.3048];
    const NON_VIEWPORT_SELECTOR = 'command-log, #config-editor-panel, .pcmc-window, .mod-container';

    let isViewportPointerDown = false;
    // Only tracks that a drag is in progress, so the factory is re-clamped every frame; the drag itself is never touched.
    const filletDrag = {
        active: false,
        kind: '',
        dialog: null,
        rafId: 0
    };

    const filletLifecycle = {
        open: false,
        activeFilletSeen: false,
        activeCommand: null,
        closedAt: 0,
        escapedAt: 0,
        undoAt: 0,
        undoLenOnOpen: null,
        closeSeq: 0,
        historySignal: null,
        successSignal: null,
        endedSignal: null,
        selectionSignal: null,
        commandSignal: null
    };

    let currentFilletDialog = null;

    /** The Fillet dialog set up last, if still in the DOM; O(1) for hot paths such as factory setters. */
    function getCurrentFilletDialog() {
        return currentFilletDialog && currentFilletDialog.isConnected ? currentFilletDialog : null;
    }

    /** Formats a numeric limit without scientific notation for clean UI comparison and display. */
    const formatLimitValue = (limit) => toNonScientific(limit);

    /** Extracts the exact positive numeric limit from the Limited Conic input, or NaN if unset/non-positive. */
    function readFilletLimit(dialog) {
        if (!dialog || dialog.dataset.limitedConicActive !== 'true') return NaN;
        return readLimitField(dialog, 0);
    }

    /** Returns the active positive Fillet Limit for the specified or current open Fillet dialog. */
    function getActiveFilletLimit(dialog = findCommandDialog(isFilletDialog)) {
        return readFilletLimit(dialog);
    }

    /** Clamps a numeric value symmetrically into the [-limit, +limit] interval; a zero limit pins it to 0. */
    function clampSignedLimit(val, limit) {
        if (isNaN(val) || isNaN(limit) || limit < 0) return val;
        return val < 0 ? Math.max(-limit, val) : Math.min(limit, val);
    }

    const DISTANCE_INPUT_SELECTOR = 'input[data-pcmc-fillet-distance="true"]';
    const LIMIT_INPUT_SELECTOR = 'input[data-pcmc-fillet-limit="true"]';
    // Plasticity shows 3 decimals, so the other field may read up to half a last digit below its limit;
    // without this slack two coupled fields kept re-clamping each other at the corner.
    const DUAL_ROUNDING_SLACK = 0.0006;

    /** Distance inputs of a Fillet dialog in DOM order (Distance 1 first). */
    const getDistanceInputs = (dialog) => (dialog ? Array.from(dialog.querySelectorAll(DISTANCE_INPUT_SELECTOR)) : []);

    /** Limit 1 and Limit 2 inputs of a Fillet dialog (either may be null). */
    function getLimitInputs(dialog) {
        if (!dialog) return [null, null];
        return [
            dialog.querySelector(`${LIMIT_INPUT_SELECTOR}:not([data-pcmc-limit-side="1"])`),
            dialog.querySelector(`${LIMIT_INPUT_SELECTOR}[data-pcmc-limit-side="1"]`)
        ];
    }

    /** Reads Limit field `side` (0 or 1) as a positive number, or NaN. */
    function readLimitField(dialog, side) {
        const input = getLimitInputs(dialog)[side];
        const raw = input ? parseNumber(input.value) : NaN;
        return !isNaN(raw) && raw > 0 ? raw : NaN;
    }

    /**
     * True while Distance 1/2 are unlinked: Plasticity disables the second field while they are linked.
     * Needs real Distance sections, because the fallback binds the first two numeric fields of the dialog.
     */
    function isDualDistanceMode(dialog) {
        if (!dialog || dialog.dataset.pcmcDistanceBySection !== 'true') return false;
        const inputs = getDistanceInputs(dialog);
        return inputs.length === 2 && !inputs[0].disabled && !inputs[1].disabled;
    }

    /** cos/sin of the edge angle; a missing or out-of-range angle counts as 90°, as in the single Limit. */
    function edgeTrig(angleDeg) {
        const deg = typeof angleDeg === 'number' && angleDeg > 0 && angleDeg < 180 ? angleDeg : 90;
        const rad = (deg * Math.PI) / 180;
        return { deg, c: Math.cos(rad), s: Math.sin(rad) };
    }

    /** Edge angle that couples Limit 1 and Limit 2: the memorized angle, otherwise 90° (independent sides). */
    const currentEdgeAngle = () => edgeTrig(SelectionDebugger.filletMemory.angle).deg;

    /**
     * Active Limit of a dialog: null when off, {dual:false, limit} while Distance is linked,
     * {dual:true, lim1, lim2, k} while unlinked, where k = max(0, -cos θ) couples the sides.
     */
    function readLimitState(dialog) {
        const limit = readFilletLimit(dialog);
        if (isNaN(limit)) return null;
        if (!isDualDistanceMode(dialog)) return { dual: false, limit };
        const lim2 = readLimitField(dialog, 1);
        const k = Math.max(0, -edgeTrig(currentEdgeAngle()).c);
        return { dual: true, lim1: limit, lim2: isNaN(lim2) ? limit : lim2, k };
    }

    /**
     * Largest magnitude for one unlinked Distance while the other side holds `otherVal`.
     * Unlinked distances offset the faces, so at an obtuse edge a lower opposite side pushes the fillet further
     * across this side's limiting face: the allowance drops by |cos θ| per unit the other side is below its limit.
     * At θ <= 90° the sides are independent and the result is the side's own limit.
     * @param {0|1} side
     */
    function maxDualDistance(side, otherVal, state) {
        const own = side === 0 ? state.lim1 : state.lim2;
        const otherLim = side === 0 ? state.lim2 : state.lim1;
        const other = Number.isFinite(otherVal) ? otherVal : otherLim;
        const gap = Math.max(0, otherLim - other - DUAL_ROUNDING_SLACK);
        return Math.max(0, own - state.k * gap);
    }

    /** True when both magnitudes respect their coupled limits. */
    const isDualPairInside = (pair, state) =>
        pair[0] <= maxDualDistance(0, pair[1], state) + 1e-9 && pair[1] <= maxDualDistance(1, pair[0], state) + 1e-9;

    /** Scales a pair toward zero until every coupled constraint holds, keeping the D1:D2 ratio (fillet shape). */
    function scaleDualIntoLimits(pair, state) {
        const [a, b] = pair;
        const { lim1, lim2, k } = state;
        const ratio = (num, den) => (den > 1e-12 ? Math.max(0, num) / den : 1);
        const t = Math.min(1, ratio(lim1, a), ratio(lim2, b), ratio(lim1 - k * lim2, a - k * b), ratio(lim2 - k * lim1, b - k * a));
        return [a * t, b * t];
    }

    /**
     * Brings an unlinked distance pair (magnitudes) inside the coupled limits. The side the user moved is
     * capped first and the other side yields, so moving one field never freezes it.
     * @param {number} [movedSide] 0 or 1; unknown means Distance 1 first
     */
    function clampDualPair(pair, state, movedSide) {
        const first = movedSide === 1 ? 1 : 0;
        const out = pair.slice();
        out[first] = Math.min(out[first], maxDualDistance(first, out[1 - first], state));
        out[1 - first] = Math.min(out[1 - first], maxDualDistance(1 - first, out[first], state));
        return isDualPairInside(out, state) ? out : scaleDualIntoLimits(out, state);
    }

    /** Index of a Distance input (0/1) while unlinked, otherwise -1. */
    function distanceSide(input, dialog = findOwningDialog(input)) {
        if (!isDualDistanceMode(dialog)) return -1;
        const idx = getDistanceInputs(dialog).indexOf(input);
        return idx === 0 || idx === 1 ? idx : -1;
    }

    /** Current maximum magnitude of one Distance input: the Limit, or its coupled side limit while unlinked. */
    function resolveInputLimit(input, dialog = findOwningDialog(input)) {
        const state = readLimitState(dialog);
        if (!state) return NaN;
        if (!state.dual) return state.limit;
        const inputs = getDistanceInputs(dialog);
        const side = inputs.indexOf(input);
        if (side !== 0 && side !== 1) return NaN;
        return maxDualDistance(side, Math.abs(parseNumber(inputs[1 - side].value)), state);
    }

    /** Returns true when a Fillet Distance input has reached or exceeded its active exact Limit magnitude. */
    function isAtFilletMax(input, currentVal) {
        if (!input || input.dataset.pcmcFilletDistance !== 'true' || isNaN(currentVal)) return false;
        const limit = resolveInputLimit(input);
        return !isNaN(limit) && Math.abs(currentVal) >= limit;
    }

    /** Caps a candidate numeric value symmetrically to the input's Limit without losing decimal precision. */
    function clampToFilletMax(input, candidateValue) {
        if (!input || input.dataset.pcmcFilletDistance !== 'true' || isNaN(candidateValue)) return candidateValue;
        const limit = resolveInputLimit(input);
        return !isNaN(limit) && Math.abs(candidateValue) > limit ? clampSignedLimit(candidateValue, limit) : candidateValue;
    }

    /** Extracts a recognized length unit scale in meters per UI unit from a snippet of text. */
    function detectUnitFromText(text) {
        if (!text) return NaN;
        const match = String(text).match(/(?:\d\s*)(mm|cm|in|ft|m)\b/i);
        return match ? (UI_UNIT_TO_METERS[match[1].toLowerCase()] || NaN) : NaN;
    }

    /** Detects meters per UI display unit via Selection memory, Selection panel text, or Plasticity cm default. */
    function detectMetersPerUiUnit(dialog) {
        const memUnit = SelectionDebugger.filletMemory && SelectionDebugger.filletMemory.lengthUnit;
        if (memUnit && UI_UNIT_TO_METERS[memUnit.toLowerCase()]) {
            return UI_UNIT_TO_METERS[memUnit.toLowerCase()];
        }
        const panelScale = detectUnitFromText(SelectionDebugger.findPanel && SelectionDebugger.findPanel()?.textContent);
        if (!isNaN(panelScale)) return panelScale;
        const dialogScale = detectUnitFromText(dialog && dialog.textContent);
        return !isNaN(dialogScale) ? dialogScale : 0.01;
    }

    /** Reads the first non-zero numeric magnitude from bound Distance inputs in the Fillet dialog. */
    function readFirstDistanceUiValue(dialog) {
        if (!dialog) return NaN;
        const inputs = dialog.querySelectorAll('input[data-pcmc-fillet-distance="true"]');
        for (const inp of inputs) {
            const val = parseNumber(inp.value);
            if (!isNaN(val) && Math.abs(val) > 1e-6) return Math.abs(val);
        }
        return NaN;
    }

    /** Reads the first non-zero distance magnitude currently held by a FilletFactory. */
    function readAnyFactoryValue(factory) {
        for (const prop of FILLET_FACTORY_PROPS) {
            const val = factory[prop];
            if (typeof val === 'number' && !isNaN(val) && Math.abs(val) > 1e-9) return Math.abs(val);
        }
        return NaN;
    }

    /** Matches a factory/UI ratio against standard CAD unit scales when tightly aligned. */
    function findClosestCadScale(rawRatio) {
        for (const scale of CAD_METERS_SCALES) {
            const ratio = Math.max(rawRatio / scale, scale / rawRatio);
            if (ratio <= 1.08) return scale;
        }
        return NaN;
    }

    /** Converts the UI limit into the unit scale used by a specific FilletFactory instance. */
    function resolveFactoryLimit(factory, dialog, uiLimit) {
        if (isNaN(uiLimit) || uiLimit <= 0) return NaN;
        if (typeof factory.__pcmcUnitScale === 'number') return uiLimit * factory.__pcmcUnitScale;
        const uiVal = readFirstDistanceUiValue(dialog);
        const fVal = readAnyFactoryValue(factory);
        if (!isNaN(uiVal) && !isNaN(fVal)) {
            const calibrated = findClosestCadScale(fVal / uiVal);
            if (!isNaN(calibrated)) {
                Object.defineProperty(factory, '__pcmcUnitScale', { value: calibrated, configurable: true, writable: true });
                return uiLimit * calibrated;
            }
        }
        return uiLimit * detectMetersPerUiUnit(dialog);
    }

    /** Returns the live Plasticity editor instance from PCMC_Editor bridge or global fallback. */
    function getPlasticityEditor() {
        return (window.PCMC_Editor && window.PCMC_Editor._editor) || window.__editor || null;
    }

    /** Collects candidate active commands from editor, executor, and commandStarted lifecycle hook. */
    function getCandidateActiveCommands() {
        const editor = getPlasticityEditor();
        const exec = editor && editor.executor;
        const list = [
            editor && editor.activeCommand,
            exec && (exec.activeCommand || exec._activeCommand),
            filletLifecycle.activeCommand
        ];
        return list.filter(cmd => cmd && typeof cmd === 'object');
    }

    /**
     * Collects unique candidate FilletFactory objects from the active Plasticity command.
     * Empty without an open Fillet dialog: Extrude, Offset and others also have a `distance` field
     * and must not get the clamping wrappers.
     */
    function collectFilletFactories() {
        if (!getCurrentFilletDialog()) return [];
        const found = new Set();
        for (const cmd of getCandidateActiveCommands()) {
            if (cmd.factory && typeof cmd.factory === 'object') found.add(cmd.factory);
            if (cmd.fillet && typeof cmd.fillet === 'object') found.add(cmd.fillet);
            if (cmd.resources && typeof cmd.resources[Symbol.iterator] === 'function') {
                for (const res of cmd.resources) {
                    if (res && typeof res === 'object') found.add(res);
                }
            }
        }
        return Array.from(found).filter(obj => FILLET_FACTORY_PROPS.some(prop => prop in obj));
    }

    /** Clamps all numeric FilletFactory distance properties on one factory symmetrically, returning true if clamped. */
    function clampSingleFactory(factory, dialog, uiLimit) {
        const fLimit = resolveFactoryLimit(factory, dialog, uiLimit);
        if (isNaN(fLimit)) return false;
        let clamped = false;
        for (const prop of FILLET_FACTORY_PROPS) {
            const val = factory[prop];
            if (typeof val === 'number' && !isNaN(val) && Math.abs(val) > fLimit) {
                factory[prop] = clampSignedLimit(val, fLimit);
                clamped = true;
            }
        }
        return clamped;
    }

    const FACTORY_SIDE_PROPS = [['distance1', 'd1'], ['distance2', 'd2']];
    const factoryMovedSide = new WeakMap();
    // Last magnitudes Plasticity itself wrote per side (factory units). A side that yielded to keep the fillet
    // on its face returns toward this value when the other side moves back, so wiggling a drag does not ratchet
    // the pair down. Reset at every pointer down/up: what is shown on release is what gets committed.
    let factoryIntent = new WeakMap();

    /** Forgets the per-side values Plasticity wrote, so the current factory values become the baseline. */
    const resetFactoryIntent = () => { factoryIntent = new WeakMap(); };

    /** Remembers the unclamped magnitude Plasticity wrote into one side of a factory. */
    function rememberFactoryIntent(factory, side, nextVal) {
        const intent = factoryIntent.get(factory) || [NaN, NaN];
        intent[side] = Math.abs(nextVal);
        factoryIntent.set(factory, intent);
    }
    // Set while the mod itself writes factory distances: those writes are neither clamped nor taken as user moves.
    let factoryInternalWrite = false;

    /** Runs fn with factory writes bypassing the clamping setters. */
    function withInternalFactoryWrites(fn) {
        const prev = factoryInternalWrite;
        factoryInternalWrite = true;
        try {
            return fn();
        } finally {
            factoryInternalWrite = prev;
        }
    }

    /** Numeric distance props of one side of a factory; without distance1/d1 Distance 1 lives in `distance`. */
    function factorySideProps(factory, side) {
        const own = FACTORY_SIDE_PROPS[side].filter(prop => typeof factory[prop] === 'number');
        if (own.length || side === 1) return own;
        return typeof factory.distance === 'number' ? ['distance'] : [];
    }

    /** Side (0/1) a factory prop belongs to while unlinked, or -1 for props that are not per side. */
    function factoryPropSide(factory, prop) {
        if (factorySideProps(factory, 0).includes(prop)) return 0;
        return factorySideProps(factory, 1).includes(prop) ? 1 : -1;
    }

    /** Writes a magnitude into factory props, keeping each prop's sign. */
    function writeFactoryMagnitude(factory, props, magnitude) {
        withInternalFactoryWrites(() => props.forEach(prop => {
            factory[prop] = factory[prop] < 0 ? -magnitude : magnitude;
        }));
    }

    /** Factory distance magnitudes per side in UI units, or null when the factory has no two sides. */
    function readFactoryPairUi(factory, scale) {
        const props = [factorySideProps(factory, 0), factorySideProps(factory, 1)];
        if (!props[0].length || !props[1].length || !(scale > 0)) return null;
        return { props, pair: props.map(list => Math.abs(factory[list[0]]) / scale) };
    }

    /** Clamps an unlinked FilletFactory to the coupled side limits, returning true if a value changed. */
    function clampDualFactory(factory, dialog, state) {
        const scale = resolveFactoryLimit(factory, dialog, 1);
        const read = readFactoryPairUi(factory, scale);
        // A factory with one distance cannot follow two sides; the narrower side keeps it inside both faces.
        if (!read) return clampSingleFactory(factory, dialog, Math.min(state.lim1, state.lim2));
        // The first clamp after a reset snapshots both sides, before either has yielded.
        const intent = factoryIntent.get(factory) || [NaN, NaN];
        read.pair.forEach((val, side) => { if (!Number.isFinite(intent[side])) intent[side] = val * scale; });
        factoryIntent.set(factory, intent);
        const next = clampDualPair(intent.map(val => val / scale), state, factoryMovedSide.get(factory));
        let clamped = false;
        read.props.forEach((list, side) => {
            if (Math.abs(next[side] - read.pair[side]) <= 1e-12) return;
            writeFactoryMagnitude(factory, list, next[side] * scale);
            showDistanceValue(dialog, side, next[side]);
            clamped = true;
        });
        return clamped;
    }

    /** Mirrors a value the mod set on the factory into the matching Distance field, without change events. */
    function showDistanceValue(dialog, side, uiValue) {
        const input = getDistanceInputs(dialog)[side];
        if (!input || document.activeElement === input) return;
        const current = parseNumber(input.value);
        const text = formatLimitValue(!isNaN(current) && current < 0 ? -uiValue : uiValue);
        if (input.value === text) return;
        input.dataset.pcmcClamping = 'true';
        try {
            setRawInputText(input, text);
            forceUpdateHighlight(input, lastKeyEvent);
        } finally {
            input.dataset.pcmcClamping = 'false';
        }
    }

    /** Clamps one FilletFactory to the dialog's Limit state, returning true if a value changed. */
    const clampFactoryToState = (factory, dialog, state) =>
        (state.dual ? clampDualFactory(factory, dialog, state) : clampSingleFactory(factory, dialog, state.limit));

    /** Limit in factory units for a write into `prop`; NaN leaves the write untouched. */
    function resolveFactoryWriteLimit(factory, prop, dialog, state, nextVal) {
        if (!state.dual) return resolveFactoryLimit(factory, dialog, state.limit);
        const scale = resolveFactoryLimit(factory, dialog, 1);
        const read = readFactoryPairUi(factory, scale);
        if (!read) return resolveFactoryLimit(factory, dialog, Math.min(state.lim1, state.lim2));
        const side = factoryPropSide(factory, prop);
        if (side < 0) return NaN;
        factoryMovedSide.set(factory, side);
        rememberFactoryIntent(factory, side, nextVal);
        return maxDualDistance(side, read.pair[1 - side], state) * scale;
    }

    /** Clamps a value Plasticity writes into one FilletFactory distance prop to the active Limit. */
    function clampFactoryWrite(factory, prop, nextVal) {
        if (factoryInternalWrite || typeof nextVal !== 'number' || isNaN(nextVal)) return nextVal;
        const dialog = getCurrentFilletDialog();
        const state = readLimitState(dialog);
        if (!state) return nextVal;
        const fLimit = resolveFactoryWriteLimit(factory, prop, dialog, state, nextVal);
        return !isNaN(fLimit) && Math.abs(nextVal) > fLimit ? clampSignedLimit(nextVal, fLimit) : nextVal;
    }

    /** Walks prototype chain to locate the property descriptor for a factory field. */
    function findPropertyDescriptor(obj, prop) {
        let cur = obj;
        while (cur && cur !== Object.prototype) {
            const desc = Object.getOwnPropertyDescriptor(cur, prop);
            if (desc) return desc;
            cur = Object.getPrototypeOf(cur);
        }
        return null;
    }

    /** Installs a synchronous clamping setter on one FilletFactory property when configurable. */
    function wrapFactoryProp(factory, prop) {
        if (!(prop in factory)) return;
        const desc = findPropertyDescriptor(factory, prop);
        if (desc && desc.configurable === false) return;
        let backingValue = desc && 'value' in desc ? desc.value : factory[prop];
        Object.defineProperty(factory, prop, {
            configurable: true,
            enumerable: desc ? desc.enumerable : true,
            get() {
                return desc && desc.get ? desc.get.call(factory) : backingValue;
            },
            set(nextVal) {
                const finalVal = clampFactoryWrite(factory, prop, nextVal);
                if (desc && desc.set) desc.set.call(factory, finalVal);
                else backingValue = finalVal;
            }
        });
    }

    /** Wraps factory update/calculate methods to clamp distances right before geometry evaluation. */
    function wrapFactoryMethod(factory, methodName) {
        const orig = factory[methodName];
        if (typeof orig !== 'function') return;
        Object.defineProperty(factory, methodName, {
            configurable: true,
            writable: true,
            value: function (...args) {
                const dialog = getCurrentFilletDialog();
                const state = factoryInternalWrite ? null : readLimitState(dialog);
                if (state) clampFactoryToState(factory, dialog, state);
                return orig.apply(this, args);
            }
        });
    }

    /** Attaches synchronous Limit guards to a FilletFactory instance once. */
    function guardFilletFactory(factory) {
        if (!factory || factory.__pcmcFilletGuarded) return;
        try {
            Object.defineProperty(factory, '__pcmcFilletGuarded', { value: true, configurable: true });
            FILLET_FACTORY_PROPS.forEach(prop => wrapFactoryProp(factory, prop));
            wrapFactoryMethod(factory, 'update');
            wrapFactoryMethod(factory, 'calculate');
        } catch (_) {}
    }

    /** Guards all currently active FilletFactory instances when PCMC_Editor bridge is present. */
    function guardActiveFilletFactories() {
        attachCommandStartedSignal();
        collectFilletFactories().forEach(guardFilletFactory);
    }

    /** Caps all underlying FilletFactory distances to the current dialog's Limit state. */
    function clampActiveFilletFactory() {
        const dialog = getCurrentFilletDialog();
        const state = readLimitState(dialog);
        if (!state) return false;
        let anyClamped = false;
        for (const factory of collectFilletFactories()) {
            guardFilletFactory(factory);
            if (clampFactoryToState(factory, dialog, state)) anyClamped = true;
        }
        return anyClamped;
    }

    /** Clears drag tracking and cancels the pending frame. */
    function clearFilletDrag() {
        if (filletDrag.rafId) cancelAnimationFrame(filletDrag.rafId);
        filletDrag.active = false;
        filletDrag.kind = '';
        filletDrag.dialog = null;
        filletDrag.rafId = 0;
    }

    /**
     * Keeps the geometry inside Limit when a value goes past it. The drag is never interrupted: stopping it
     * (synthetic pointerup, swallowed moves) froze the gizmo and the fields as soon as Distance sat at Limit.
     */
    function onFilletOvershoot(dialog, limit) {
        if (!dialog || isNaN(limit)) return;
        clampActiveFilletFactory();
    }

    /** Re-clamps the active FilletFactory every frame of a drag, between Plasticity's own value writes. */
    function startFilletDragMonitor() {
        if (!filletDrag.active || filletDrag.rafId) return;
        const step = () => {
            filletDrag.rafId = 0;
            if (!filletDrag.active) return;
            const dialog = filletDrag.dialog && filletDrag.dialog.isConnected ? filletDrag.dialog : getCurrentFilletDialog();
            if (!dialog) {
                clearFilletDrag();
                return;
            }
            clampActiveFilletFactory();
            filletDrag.rafId = requestAnimationFrame(step);
        };
        filletDrag.rafId = requestAnimationFrame(step);
    }

    // UI that can sit over the viewport but never starts a gizmo drag.
    const NON_DRAG_CONTROL_SELECTOR = 'button, select, textarea, a, label, [role="button"], [role="checkbox"], input:not([data-pcmc-fillet-distance="true"])';

    /** Identifies whether a pointerdown target initiates a viewport gizmo or Distance input scrubber drag. */
    function getTrackedDragKind(target) {
        if (!target || typeof target.closest !== 'function') return '';
        if (target.closest('input[data-pcmc-fillet-distance="true"]')) return 'input-scrub';
        const wrapper = target.closest('.enhanced-input-wrapper');
        if (wrapper && wrapper.querySelector('input[data-pcmc-fillet-distance="true"]')) return 'input-scrub';
        if (target.closest(NON_VIEWPORT_SELECTOR) || target.closest(NON_DRAG_CONTROL_SELECTOR)) return '';
        const selectionPanel = SelectionDebugger.findPanel();
        return selectionPanel && selectionPanel.contains(target) ? '' : 'viewport';
    }

    /** Starts per-frame factory clamping on a trusted primary pointerdown while Fillet Limit is active. */
    function onFilletPointerDown(e) {
        if (!e.isTrusted || e.button !== 0) return;
        abortFilletDrag();
        resetFactoryIntent();
        const kind = getTrackedDragKind(e.target);
        if (!kind) return;
        if (kind === 'viewport') isViewportPointerDown = true;
        const dialog = getCurrentFilletDialog();
        // A viewport click is not yet an edit; the Distance guard marks interaction once a drag changes the value.
        if (dialog && kind === 'input-scrub') dialog.dataset.pcmcUserInteracted = 'true';
        if (!dialog || isNaN(readFilletLimit(dialog))) return;
        Object.assign(filletDrag, { active: true, kind, dialog });
        guardActiveFilletFactories();
        startFilletDragMonitor();
    }

    const SCRUB_LOCK_CHECK_MS = 60;

    /**
     * Releases a pointer lock that Plasticity's field scrubber left behind after the button was released.
     * Skipped when a new drag has already started, which may own the lock legitimately.
     */
    function releaseLeftoverScrubLock() {
        if (filletDrag.active || !document.pointerLockElement) return;
        try { document.exitPointerLock(); } catch (_) {}
    }

    /**
     * Ends drag tracking on release. The exact-Limit commit waits for Plasticity to handle the release first:
     * a change event fired inside this capture phase reached Plasticity before its own mouseup handler, so the
     * Distance scrubber kept the pointer lock and the cursor stayed hidden until Esc.
     */
    function finishDragOnUp(e) {
        if (!e.isTrusted) return;
        const wasScrub = filletDrag.kind === 'input-scrub';
        abortFilletDrag();
        resetFactoryIntent();
        setTimeout(() => {
            const dialog = getCurrentFilletDialog();
            if (dialog) enforceFilletLimit(dialog);
        }, 0);
        if (wasScrub) setTimeout(releaseLeftoverScrubLock, SCRUB_LOCK_CHECK_MS);
    }

    function abortFilletDrag() {
        isViewportPointerDown = false;
        clearFilletDrag();
    }

    /** Registers the capture-phase pointer handlers that track Fillet drags (observe only, never block). */
    function initFilletDragListeners() {
        listen(window, 'pointerdown', onFilletPointerDown, true);
        listen(window, 'pointerup', finishDragOnUp, true);
        listen(window, 'mouseup', finishDragOnUp, true);
        listen(window, 'pointercancel', abortFilletDrag, true);
        // Capture also sees every element blur; only the window losing focus means the drag is gone.
        listen(window, 'blur', (e) => { if (e.target === window) abortFilletDrag(); }, true);
        disposers.push(clearFilletDrag);
    }

    /** Sets the native input value without triggering Preact's change handler. */
    function setRawInputText(input, text) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        if (setter) setter.call(input, text);
        else input.value = text;
        input.dataset.lastPolledValue = input.value;
    }

    /** Detects Plasticity's 3-decimal rounded display format (e.g. "2,438 см") for an exact Limit. */
    function isPlasticityRoundedLimit(rawText, parsed, limit) {
        if (isNaN(parsed) || isNaN(limit) || limit <= 0) return false;
        const abs = Math.abs(parsed);
        if (abs >= limit || limit - abs > 0.00055) return false;
        return /[,\s]/.test(String(rawText || ''));
    }

    /** Sets one unlinked side of a factory to an exact magnitude in UI units. */
    function syncFactorySide(factory, dialog, uiLimit, side) {
        const scale = resolveFactoryLimit(factory, dialog, 1);
        const props = factorySideProps(factory, side);
        if (!(scale > 0) || !props.length) return;
        const target = uiLimit * scale;
        if (props.some(prop => Math.abs(Math.abs(factory[prop]) - target) > 1e-10)) writeFactoryMagnitude(factory, props, target);
    }

    /**
     * Sets FilletFactory distances directly to the exact Limit magnitude.
     * @param {number} [side] 0/1 to touch only one unlinked side; -1 sets every distance prop
     */
    function syncFactoryToExactLimit(dialog, uiLimit, side = -1) {
        if (!dialog || isNaN(uiLimit) || uiLimit < 0) return;
        for (const factory of collectFilletFactories()) {
            guardFilletFactory(factory);
            if (side >= 0) {
                syncFactorySide(factory, dialog, uiLimit, side);
                continue;
            }
            const fLimit = resolveFactoryLimit(factory, dialog, uiLimit);
            if (isNaN(fLimit) || fLimit <= 0) continue;
            for (const prop of FILLET_FACTORY_PROPS) {
                const val = factory[prop];
                if (typeof val === 'number' && !isNaN(val)) {
                    const target = val < 0 ? -fLimit : fLimit;
                    if (Math.abs(val - target) > 1e-10) factory[prop] = target;
                }
            }
        }
    }

    /**
     * Applies Limit rules to a value about to be written into a guarded Distance input.
     * @returns {boolean} true when the clamped value was written and the original write must be skipped.
     */
    function applyGuardedDistanceWrite(input, dialog, nextVal, protoSet) {
        const limit = resolveInputLimit(input, dialog);
        const isFocusedTyping = document.activeElement === input && !filletDrag.active && !isViewportPointerDown;
        if (isFocusedTyping || isNaN(limit) || input.dataset.pcmcClamping === 'true') return false;
        const rawText = String(nextVal);
        const parsed = parseNumber(rawText);
        const signedStr = formatLimitValue(!isNaN(parsed) && parsed < 0 ? -limit : limit);
        if (filletDrag.active && dialog) dialog.dataset.pcmcUserInteracted = 'true';
        const recentPreset = Date.now() - Number(input.dataset.pcmcPresetAt || 0) < 500;
        const holdsExactLimit = input.dataset.pcmcLockedAtLimit === signedStr || recentPreset;
        const roundedDown = holdsExactLimit && !filletDrag.active && !isViewportPointerDown && isPlasticityRoundedLimit(rawText, parsed, limit);
        if (roundedDown || (!isNaN(parsed) && Math.abs(parsed) > limit)) {
            if (!roundedDown) input.dataset.pcmcLockedAtLimit = '';
            input.dataset.pcmcClamping = 'true';
            try {
                protoSet.call(input, signedStr);
                input.dataset.lastPolledValue = signedStr;
            } finally {
                input.dataset.pcmcClamping = 'false';
            }
            if (!roundedDown) onFilletOvershoot(dialog, limit);
            return true;
        }
        if (!isNaN(parsed) && Math.abs(Math.abs(parsed) - limit) <= 1e-9 && !/[,\s]/.test(rawText)) {
            input.dataset.pcmcLockedAtLimit = signedStr;
        } else if (!isNaN(parsed) && Math.abs(parsed) < limit - 1e-4) {
            input.dataset.pcmcLockedAtLimit = '';
        }
        return false;
    }

    /** Wraps the Distance input's .value setter to clamp programmatic and Preact overshoot synchronously. */
    function guardDistanceInputValue(input, dialog) {
        if (!input || input.dataset.pcmcValueGuarded === 'true') return;
        const protoDesc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
        if (!protoDesc || !protoDesc.get || !protoDesc.set) return;
        input.dataset.pcmcValueGuarded = 'true';
        Object.defineProperty(input, 'value', {
            configurable: true,
            get() {
                return protoDesc.get.call(this);
            },
            set(nextVal) {
                if (applyGuardedDistanceWrite(this, dialog, nextVal, protoDesc.set)) return;
                protoDesc.set.call(this, nextVal);
            }
        });
    }

    /** Clamps an enabled or disabled Distance field symmetrically to [-Limit, +Limit] and commits safely once. */
    function clampFilletDistanceInput(input, limit) {
        if (!input || isNaN(limit) || input.dataset.pcmcClamping === 'true') return false;
        const val = parseNumber(input.value);
        if (isNaN(val)) return false;
        const limitStr = formatLimitValue(val < 0 ? -limit : limit);
        const alreadyLocked = input.dataset.pcmcLockedAtLimit === limitStr;
        const restoreRounded = !filletDrag.active && !isViewportPointerDown && document.activeElement !== input
            && alreadyLocked && isPlasticityRoundedLimit(input.value, val, limit);
        if ((Math.abs(val) < limit || val === 0) && !restoreRounded) {
            input.dataset.pcmcLockedAtLimit = '';
            return false;
        }
        const owningDialog = findOwningDialog(input);
        const side = distanceSide(input, owningDialog);
        if (restoreRounded) syncFactoryToExactLimit(owningDialog, limit, side);
        else clampActiveFilletFactory();
        input.dataset.pcmcClamping = 'true';
        try {
            if (input.value !== limitStr) setRawInputText(input, limitStr);
            if (!alreadyLocked && !input.disabled && !filletDrag.active && !isViewportPointerDown) {
                input.dataset.pcmcLockedAtLimit = limitStr;
                input.dataset.pcmcPresetAt = String(Date.now());
                input.dispatchEvent(new Event('change', { bubbles: true }));
                syncFactoryToExactLimit(owningDialog, limit, side);
            }
            forceUpdateHighlight(input, lastKeyEvent);
        } finally {
            input.dataset.pcmcClamping = 'false';
        }
        return true;
    }

    /**
     * Enforces Limit across all Distance inputs and active FilletFactory objects. Unlinked fields are clamped
     * in order against the other field's current value, so the side that went past its limit is the one capped.
     */
    function enforceFilletLimit(dialog) {
        if (!readLimitState(dialog)) return;
        clampActiveFilletFactory();
        getDistanceInputs(dialog).forEach(inp => {
            const limit = resolveInputLimit(inp, dialog);
            if (!isNaN(limit)) clampFilletDistanceInput(inp, limit);
        });
    }

    /** Sets a single Distance input to Limit synchronously without triggering self-clamping recursion. */
    function commitDistancePreset(inp, limitStr) {
        inp.dataset.pcmcLockedAtLimit = limitStr;
        inp.dataset.pcmcPresetAt = String(Date.now());
        inp.dataset.pcmcClamping = 'true';
        try {
            setInputValue(inp, limitStr);
            inp.dataset.lastPolledValue = inp.value;
            forceUpdateHighlight(inp, lastKeyEvent);
        } finally {
            inp.dataset.pcmcClamping = 'false';
        }
        const num = parseNumber(limitStr);
        const dialog = findOwningDialog(inp);
        if (!isNaN(num)) syncFactoryToExactLimit(dialog, Math.abs(num), distanceSide(inp, dialog));
    }

    /** Auto-apply targets per Distance field: the Limit twice, or each side's corner limit while unlinked. */
    const distanceTargets = (state) => (state.dual ? [state.lim1, state.lim2] : [state.limit, state.limit]);

    /**
     * Writes the exact Limit into enabled Distance inputs once when auto-activating Limit mode.
     * Factory clamping is bypassed meanwhile: unlinked sides are written one after another, and the first
     * side alone would be capped against the other side's old value.
     */
    function applyLimitToDistanceInputs(dialog) {
        const state = readLimitState(dialog);
        if (!state) return;
        const targets = distanceTargets(state);
        let applied = false;
        withInternalFactoryWrites(() => getDistanceInputs(dialog).forEach((inp, i) => {
            if (inp.disabled) return;
            const cur = parseNumber(inp.value);
            const lim = targets[Math.min(i, 1)];
            const limitStr = formatLimitValue(!isNaN(cur) && cur < 0 ? -lim : lim);
            if (isNaN(cur) || Math.abs(cur - parseNumber(limitStr)) > 1e-6 || inp.value !== limitStr) {
                commitDistancePreset(inp, limitStr);
            }
            applied = true;
        }));
        if (applied) dialog.dataset.pcmcAutoDistanceApplied = 'true';
    }

    /** Re-applies Limit to Distance if Persistent_settings overwrote it while the user has not interacted. */
    function syncAutoDistanceAfterPreset(dialog) {
        if (!dialog || dialog.dataset.pcmcUserInteracted === 'true') return;
        const state = readLimitState(dialog);
        if (!state) return;
        const targets = distanceTargets(state);
        const drifted = getDistanceInputs(dialog).some((inp, i) => {
            if (inp.disabled) return false;
            const val = parseNumber(inp.value);
            return isNaN(val) || Math.abs(Math.abs(val) - targets[Math.min(i, 1)]) > 1e-6;
        });
        if (drifted) applyLimitToDistanceInputs(dialog);
    }

    /** Finds all parameter blocks (.flex.flex-col) inside a dialog whose own heading matches pattern. */
    function findFilletSections(contentContainer, pattern) {
        return Array.from(contentContainer.querySelectorAll('div.flex.flex-col')).filter(col => {
            const heading = col.querySelector('.ps-v2-param-heading, span.h-6.text-black-300');
            return heading && heading.closest('div.flex.flex-col') === col && pattern.test(heading.textContent.trim());
        });
    }

    /** Finds the first parameter block inside a dialog whose own heading matches pattern. */
    const findFilletSection = (contentContainer, pattern) => findFilletSections(contentContainer, pattern)[0] || null;

    /**
     * Collects all Fillet Distance inputs including disabled or dual Distance 1/2 fields.
     * @returns {{inputs: HTMLInputElement[], bySection: boolean}} bySection is false for the first-two-fields fallback
     */
    function collectDistanceInputs(contentContainer) {
        const distSections = findFilletSections(contentContainer, FILLET_DISTANCE_PATTERN);
        const rawInputs = distSections.length > 0
            ? distSections.flatMap(sec => Array.from(sec.querySelectorAll(NUMERIC_TEXT_INPUT)))
            : Array.from(contentContainer.querySelectorAll(NUMERIC_TEXT_INPUT)).slice(0, 2);
        const inputs = Array.from(new Set(rawInputs)).filter(inp => inp.dataset.pcmcFilletLimit !== 'true');
        return { inputs, bySection: distSections.length > 0 };
    }

    /** Marks all Fillet Distance inputs and binds synchronous/commit Limit guards. */
    function bindFilletDistanceInputs(contentContainer, dialog) {
        const { inputs, bySection } = collectDistanceInputs(contentContainer);
        dialog.dataset.pcmcDistanceBySection = bySection ? 'true' : 'false';
        inputs.forEach(inp => {
            guardDistanceInputValue(inp, dialog);
            if (inp.dataset.pcmcFilletDistance === 'true') return;
            inp.dataset.pcmcFilletDistance = 'true';
            const clampNow = () => {
                if (inp.dataset.pcmcClamping === 'true') return;
                // An unlinked edit can shrink the other side's allowance, so both fields are re-checked.
                if (isDualDistanceMode(dialog)) {
                    enforceFilletLimit(dialog);
                    return;
                }
                const limit = readFilletLimit(dialog);
                if (!isNaN(limit)) clampFilletDistanceInput(inp, limit);
            };
            const markInteracted = (e) => {
                if (e.isTrusted) dialog.dataset.pcmcUserInteracted = 'true';
            };
            ['pointerdown', 'keydown', 'wheel', 'paste', 'input'].forEach(ev => {
                inp.addEventListener(ev, markInteracted, true);
            });
            inp.addEventListener('change', clampNow);
            inp.addEventListener('blur', clampNow);
            inp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') clampNow();
            }, true);
        });
    }

    const FILLET_SVG_CHECK = '<svg class="pcmc-check-svg" width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3.5 8.5 6.5 11.5 12.5 4.5"></polyline></svg>';

    /** Builds the Limit checkbox toggle button for the Fillet/Chamfer dialog. */
    function createFilletLimitToggle() {
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.tabIndex = -1;
        toggleBtn.dataset.pcmcCustomBtn = 'true';
        toggleBtn.setAttribute('role', 'checkbox');
        toggleBtn.setAttribute('aria-checked', 'false');
        toggleBtn.className = 'pcmc-fillet-limit-toggle pcmc-lim-conic-btn';
        toggleBtn.title = t('title_limited_conic');
        const box = document.createElement('span');
        box.className = 'pcmc-limit-checkbox-box';
        box.innerHTML = FILLET_SVG_CHECK;
        const label = document.createElement('span');
        label.className = 'select-none truncate';
        label.textContent = t('lbl_edge_limit');
        toggleBtn.append(box, label);
        return toggleBtn;
    }

    /** Creates a numeric Limit input (side 0 = Limit / Limit 1, side 1 = Limit 2) wrapped in a flex container. */
    function createFilletLimitInput(side = 0) {
        const fieldWrap = document.createElement('div');
        fieldWrap.className = side === 1 ? 'pcmc-fillet-limit-field side2' : 'pcmc-fillet-limit-field';
        const input = document.createElement('input');
        input.type = 'text';
        input.dataset.pcmcFilletLimit = 'true';
        input.dataset.pcmcLimitSide = String(side);
        input.placeholder = '0.0';
        input.className = 'hover:bg-black-100-alpha bg-black-50-alpha disabled:bg-black-50-alpha peer flex items-center px-1.75 py-1 text-center font-medium text-black-300 placeholder:font-normal placeholder:text-black-400 focus-visible:bg-black-800-alpha focus-visible:shadow-inner-hover focus-visible:outline-none disabled:text-black-600 disabled:placeholder:text-black-600 cursor-col-resize selection:bg-black-200-alpha selection:text-white w-full h-6 rounded';
        fieldWrap.appendChild(input);
        return { fieldWrap, input };
    }

    /** Updates visual active state on the Limit checkbox row and toggle button. */
    function syncFilletLimitRowUI(col, toggleBtn, isLimActive) {
        if (col) col.classList.toggle('active', !!isLimActive);
        if (!toggleBtn) return;
        toggleBtn.classList.toggle('active', !!isLimActive);
        toggleBtn.classList.toggle('bg-black-600', !!isLimActive);
        toggleBtn.setAttribute('aria-checked', isLimActive ? 'true' : 'false');
    }

    /** Marks hand edits and re-applies the Limit whenever a Limit field changes. */
    function bindLimitFieldEvents(fieldWrap, input, dialog, col, toggleBtn) {
        // Auto-Copy must not overwrite a limit the user typed or scrolled in by hand.
        const markManualEdit = (e) => {
            if (e.isTrusted) input.dataset.pcmcUserEdited = 'true';
        };
        ['keydown', 'wheel', 'paste', 'pointerdown'].forEach(ev => fieldWrap.addEventListener(ev, markManualEdit, true));
        const onLimitModified = () => {
            getDistanceInputs(dialog).forEach(d => { d.dataset.pcmcLockedAtLimit = ''; });
            if (readLimitField(dialog, 0) > 0 && dialog.dataset.limitedConicActive !== 'true') {
                dialog.dataset.limitedConicActive = 'true';
                syncFilletLimitRowUI(col, toggleBtn, true);
            }
            enforceFilletLimit(dialog);
        };
        input.addEventListener('input', onLimitModified);
        input.addEventListener('change', onLimitModified);
    }

    const FILLET_SVG_SWAP = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5.5h10"></path><path d="M10.5 3l2.5 2.5-2.5 2.5"></path><path d="M13 10.5H3"></path><path d="M5.5 8L3 10.5 5.5 13"></path></svg>';

    /** Builds the button that swaps Limit 1 and Limit 2 when the memorized faces landed on the wrong fields. */
    function createFilletLimitSwapButton(dialog) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.tabIndex = -1;
        btn.dataset.pcmcCustomBtn = 'true';
        btn.className = 'pcmc-fillet-limit-swap';
        btn.title = t('title_fillet_limit_swap');
        btn.innerHTML = FILLET_SVG_SWAP;
        btn.addEventListener('mousedown', e => e.preventDefault());
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            swapFilletLimitSides(dialog);
        });
        return btn;
    }

    /** Builds the Limit row: checkbox, Limit (Limit 1), and, while unlinked, the swap button and Limit 2. */
    function createFilletLimitColumn(dialog) {
        const col = document.createElement('div');
        col.className = 'pcmc-fillet-limit-col';
        const toggleBtn = createFilletLimitToggle();
        const first = createFilletLimitInput(0);
        const second = createFilletLimitInput(1);
        col.append(toggleBtn, first.fieldWrap, createFilletLimitSwapButton(dialog), second.fieldWrap);
        [first, second].forEach(({ fieldWrap, input }) => bindLimitFieldEvents(fieldWrap, input, dialog, col, toggleBtn));
        return { col, toggleBtn, input: first.input, input2: second.input };
    }

    /**
     * Writes a Limit field without input events; the caller re-applies the Limit once.
     * @returns {boolean} false when a hand-typed value was kept
     */
    function writeLimitInput(input, value, { explicit = false } = {}) {
        if (!input) return false;
        if (!explicit && input.dataset.pcmcUserEdited === 'true') return false;
        if (explicit) input.dataset.pcmcUserEdited = '';
        setRawInputText(input, String(value));
        forceUpdateHighlight(input, lastKeyEvent);
        return true;
    }

    /** Swaps Limit 1 and Limit 2 (with their hand-edit marks) and the memorized face lengths. */
    function swapFilletLimitSides(dialog) {
        const [first, second] = getLimitInputs(dialog);
        if (!first || !second) return;
        const a = { value: first.value, edited: first.dataset.pcmcUserEdited || '' };
        const b = { value: second.value, edited: second.dataset.pcmcUserEdited || '' };
        writeLimitInput(first, b.value, { explicit: true });
        writeLimitInput(second, a.value, { explicit: true });
        first.dataset.pcmcUserEdited = b.edited;
        second.dataset.pcmcUserEdited = a.edited;
        SelectionDebugger.swapFilletMemoryLengths();
        applyLimitChange(dialog);
    }

    /** Keeps the dual-row tooltip in step with the angle that couples the sides. */
    function updateLimitRowTitle(dialog) {
        const col = dialog && dialog.querySelector('.pcmc-fillet-limit-col');
        if (!col) return;
        col.title = col.classList.contains('dual')
            ? t('title_fillet_limit_dual').replace('{deg}', formatCompactLimit(currentEdgeAngle(), 3))
            : '';
    }

    /** Re-applies a changed Limit: stale exact-limit marks on Distance would otherwise skip the commit. */
    function applyLimitChange(dialog) {
        getDistanceInputs(dialog).forEach(d => { d.dataset.pcmcLockedAtLimit = ''; });
        updateLimitRowTitle(dialog);
        enforceFilletLimit(dialog);
    }

    /** Writes memorized limits into the Limit fields for the current Distance mode; false without memory. */
    function fillLimitFieldsFromMemory(dialog, { explicit = false } = {}) {
        const mem = SelectionDebugger.filletMemory;
        const [first, second] = getLimitInputs(dialog);
        if (isDualDistanceMode(dialog)) {
            const corners = computeFilletMemoryDualLimits(mem);
            if (!corners) return false;
            writeLimitInput(first, corners.lim1, { explicit });
            writeLimitInput(second, corners.lim2, { explicit });
            return true;
        }
        const single = computeFilletMemoryLimit(mem);
        if (single === null) return false;
        writeLimitInput(first, single, { explicit });
        return true;
    }

    /** Refills the Limit fields after a Distance mode flip; without memory the other mode's values carry over. */
    function refillLimitFields(dialog) {
        if (fillLimitFieldsFromMemory(dialog)) return;
        const [first, second] = getLimitInputs(dialog);
        const lim1 = readLimitField(dialog, 0);
        if (isDualDistanceMode(dialog)) {
            // Both sides start from the single Limit, i.e. two independent caps.
            if (!isNaN(lim1)) writeLimitInput(second, lim1);
            return;
        }
        const narrowest = Math.min(lim1, readLimitField(dialog, 1));
        if (!isNaN(narrowest)) writeLimitInput(first, narrowest);
    }

    /** Shows Limit 2 and the swap button while Distance 1/2 are unlinked; refills the fields when the mode flips. */
    function syncLimitRowMode(dialog) {
        const col = dialog && dialog.querySelector('.pcmc-fillet-limit-col');
        if (!col) return;
        const mode = isDualDistanceMode(dialog) ? 'dual' : 'single';
        if (col.dataset.mode === mode) return;
        const flipped = Boolean(col.dataset.mode);
        col.dataset.mode = mode;
        col.classList.toggle('dual', mode === 'dual');
        updateLimitRowTitle(dialog);
        if (!flipped || dialog.dataset.limitedConicActive !== 'true') return;
        refillLimitFields(dialog);
        applyLimitChange(dialog);
    }

    /** Places the Limit row right after the last Distance section, or appends it to the dialog container. */
    function placeFilletLimitRow(contentContainer, col) {
        const distSections = findFilletSections(contentContainer, FILLET_DISTANCE_PATTERN);
        const anchor = distSections[distSections.length - 1];
        if (anchor && anchor.parentNode) {
            if (anchor.nextSibling !== col) anchor.parentNode.insertBefore(col, anchor.nextSibling);
            return;
        }
        if (col.parentElement !== contentContainer) contentContainer.appendChild(col);
    }

    /** Ensures the Limit checkbox row is mounted in the Fillet dialog and returns its controls. */
    function mountFilletLimitRow(contentContainer, dialog) {
        const existingCol = contentContainer.querySelector('.pcmc-fillet-limit-col');
        const controls = existingCol
            ? {
                col: existingCol,
                toggleBtn: existingCol.querySelector('.pcmc-fillet-limit-toggle'),
                input: existingCol.querySelector(`${LIMIT_INPUT_SELECTOR}:not([data-pcmc-limit-side="1"])`),
                input2: existingCol.querySelector(`${LIMIT_INPUT_SELECTOR}[data-pcmc-limit-side="1"]`)
            }
            : createFilletLimitColumn(dialog);
        placeFilletLimitRow(contentContainer, controls.col);
        // enhanceInputField needs a connected input, and observers skip our own row, so enhance here.
        [controls.input, controls.input2].forEach(inp => { if (inp) enhanceInputField(inp); });
        syncLimitRowMode(dialog);
        return controls;
    }
    const FILLET_SVG_ANGLE = '<svg class="pcmc-angle-svg" width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 12H3L10 4"></path><path d="M7.5 12a4.5 4.5 0 0 0-1.6-3.4"></path></svg>';
    const FILLET_SVG_CLOSE_SMALL = '<svg width="7" height="7" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="4" y1="4" x2="12" y2="12"></line><line x1="12" y1="4" x2="4" y2="12"></line></svg>';
    // Two Shift+clicks closer than this are the same face (the precise capture can fall back to the shown value).
    const FILLET_SAME_LENGTH_TOL = 0.001;
    const FILLET_SVG_CLOSE = '<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="4" x2="12" y2="12"></line><line x1="12" y1="4" x2="4" y2="12"></line></svg>';
    const LOCK_SVG_CLOSED = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';
    const LOCK_SVG_OPEN = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 9.9-1"></path></svg>';
    const LOCK_SVG_SLASH = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path><line x1="4" y1="4" x2="20" y2="20"></line></svg>';

    /**
     * Lock icon markup for the Fillet memory card. Inline on purpose: PCMC_IconManager returns a mask span sized
     * by its own CSS and cached until restart, so the 12 px card icons would not follow this SVG (see 2.3.4).
     */
    const resolveLockIconHtml = (_iconName, svg) => svg;

    /** Memorized face lengths [L1, L2]; a single memorized face stands for both. Null without a valid L1. */
    function memoryFaceLengths(mem) {
        if (!mem || typeof mem.length !== 'number' || isNaN(mem.length) || mem.length <= 0) return null;
        const second = typeof mem.length2 === 'number' && mem.length2 > 0 ? mem.length2 : mem.length;
        return [mem.length, second];
    }

    /** Linked Distance limit: L * tan(angle / 2) on the narrower face, defaulting to L for right angles (90°). */
    function computeFilletMemoryLimit(mem) {
        const lengths = memoryFaceLengths(mem);
        if (!lengths) return null;
        const length = Math.min(lengths[0], lengths[1]);
        const deg = mem.angle;
        if (typeof deg !== 'number' || isNaN(deg) || deg <= 0 || deg >= 180) return length;
        const tanHalf = Math.tan((deg * Math.PI) / 360);
        if (!Number.isFinite(tanHalf) || tanHalf <= 1e-6) return null;
        return parseFloat((length * tanHalf).toFixed(8));
    }

    /**
     * Unlinked corner limits: Distance 1 and Distance 2 at which the fillet ends exactly on both face edges.
     * Unlinked distances offset the faces (face i by Distance i), so the setback on face 1 is
     * (D2 + D1 cos θ) / sin θ; solving both setbacks for L1 and L2 gives the corner.
     */
    function computeFilletMemoryDualLimits(mem) {
        const lengths = memoryFaceLengths(mem);
        if (!lengths) return null;
        const [l1, l2] = lengths;
        const { c, s } = edgeTrig(mem.angle);
        const round = (v) => parseFloat(Math.max(0, v).toFixed(8));
        return { lim1: round((l2 - l1 * c) / s), lim2: round((l1 - l2 * c) / s) };
    }

    /** Formats a numeric limit without trailing zeros for compact UI labels. */
    function formatCompactLimit(val, decimals = 4) {
        if (typeof val !== 'number' || isNaN(val)) return '';
        return String(parseFloat(val.toFixed(decimals)));
    }

    /** Resolves Fillet Limit: 1) memorized Shift+Click (L, angle) formula, 2) Auto-Copy / History / Clipboard. */
    async function resolveLatestLimitValue() {
        const memLimit = computeFilletMemoryLimit(SelectionDebugger.filletMemory);
        if (memLimit !== null && !isNaN(memLimit) && memLimit > 0) return memLimit;
        if (SelectionDebugger.lastCopiedValue !== null && !isNaN(SelectionDebugger.lastCopiedValue) && SelectionDebugger.lastCopiedValue > 0) {
            return SelectionDebugger.lastCopiedValue;
        }
        if (SelectionDebugger.history.length > 0 && !isNaN(SelectionDebugger.history[0].value) && SelectionDebugger.history[0].value > 0) {
            return SelectionDebugger.history[0].value;
        }
        const clipVal = parseClipboardNumber(await readClipboardSafe());
        return !isNaN(clipVal) && clipVal > 0 ? clipVal : null;
    }

    /**
     * Updates the Limit field of an open Fillet dialog when a memorized or copied limit changes.
     * @param {boolean} explicit - a deliberate user pick (Shift+Click memory, history item) that may replace a hand-typed limit.
     */
    function syncActiveFilletLimitInput(val, { explicit = false } = {}) {
        const num = Number(val);
        if (isNaN(num) || num <= 0) return;
        const dialog = getActiveLimitDialog();
        if (!dialog) return;
        // Limit 2 follows too: without memorized faces both unlinked sides share the copied value.
        const wrote = getLimitInputs(dialog).map(input => writeLimitInput(input, num, { explicit }));
        if (wrote.some(Boolean)) applyLimitChange(dialog);
    }

    /** The open Fillet dialog with Limit switched on, or null. */
    function getActiveLimitDialog() {
        const dialog = getCurrentFilletDialog() || findCommandDialog(isFilletDialog);
        return dialog && dialog.dataset.limitedConicActive === 'true' ? dialog : null;
    }

    /** Pushes memorized faces and angle into the open dialog's Limit fields for the current Distance mode. */
    function syncLimitFieldsFromMemory({ explicit = false } = {}) {
        const dialog = getActiveLimitDialog();
        if (dialog && fillLimitFieldsFromMemory(dialog, { explicit })) applyLimitChange(dialog);
    }

    /** Returns the current Plasticity Undo stack length when history is accessible. */
    function getEditorUndoLength() {
        const stack = getPlasticityEditor()?.history?._undoStack;
        return Array.isArray(stack) ? stack.length : null;
    }

    /** Returns true if Plasticity recorded a new Undo entry since baseLen. */
    function didUndoStackGrow(baseLen) {
        if (typeof baseLen !== 'number') return false;
        const cur = getEditorUndoLength();
        return typeof cur === 'number' && cur > baseLen;
    }

    /** Subscribes to a Plasticity signal once and registers cleanup in disposers. */
    function bindEditorSignal(signals, signalName, handler, cacheKey) {
        const sig = signals && signals[signalName];
        if (!sig || typeof sig.add !== 'function') return false;
        if (filletLifecycle[cacheKey] === sig) return true;
        try {
            sig.add(handler);
            filletLifecycle[cacheKey] = sig;
            disposers.push(() => {
                try { if (typeof sig.remove === 'function') sig.remove(handler); } catch (e) {}
                filletLifecycle[cacheKey] = null;
            });
            return true;
        } catch (e) {
            return false;
        }
    }

    /** Resets Fillet lifecycle state and clears memorized limit unless Manual Lock (mode 2) holds it. */
    function commitClearFilletMemory() {
        filletLifecycle.closeSeq++;
        filletLifecycle.open = false;
        filletLifecycle.activeFilletSeen = false;
        filletLifecycle.activeCommand = null;
        filletLifecycle.closedAt = 0;
        filletLifecycle.undoLenOnOpen = null;
        if (SelectionDebugger.lockMode !== 2) {
            SelectionDebugger.clearFilletMemory({ silent: true });
        }
    }

    /** Checks whether a completed command or signal payload belongs to an active/recent Fillet session. */
    function isFilletCommitContext(cmd) {
        const cmdName = cmd && cmd.constructor ? String(cmd.constructor.name || '') : '';
        if (/fillet/i.test(cmdName)) return true;
        if (cmdName && cmdName.length > 3) return false;
        const recentlyClosed = Date.now() - filletLifecycle.closedAt < 1000;
        return filletLifecycle.open || filletLifecycle.activeFilletSeen || recentlyClosed || !!findCommandDialog(isFilletDialog);
    }

    /** Hooks Plasticity selection signal once so Preact in-place text edits resync pill checkmarks. */
    function attachSelectionSignal() {
        const signals = getPlasticityEditor()?.signals;
        const sigKey = signals && (signals.selectionDelta ? 'selectionDelta' : (signals.selectionChanged ? 'selectionChanged' : ''));
        if (sigKey) return bindEditorSignal(signals, sigKey, scheduleSelectionLog, 'selectionSignal');
        const api = window.PCMC_Editor;
        if (!api || typeof api.onSelectionChanged !== 'function') return false;
        if (filletLifecycle.selectionSignal === api) return true;
        if (!api.onSelectionChanged(scheduleSelectionLog)) return false;
        filletLifecycle.selectionSignal = api;
        disposers.push(() => {
            try { if (typeof api.offSignal === 'function') api.offSignal('selectionChanged', scheduleSelectionLog); } catch (e) {}
            filletLifecycle.selectionSignal = null;
        });
        return true;
    }

    /** Hooks commandFinishedSuccessfully, commandEnded, and historyChanged to detect Fillet commits reliably. */
    function attachFilletCommitSignals() {
        attachSelectionSignal();
        const signals = getPlasticityEditor()?.signals;
        if (!signals) return false;
        const hasSuccess = bindEditorSignal(signals, 'commandFinishedSuccessfully', (cmd) => {
            if (isFilletCommitContext(cmd)) commitClearFilletMemory();
        }, 'successSignal');
        const hasEnded = bindEditorSignal(signals, 'commandEnded', (cmd) => {
            if (filletLifecycle.activeCommand === cmd) filletLifecycle.activeCommand = null;
            if (isFilletCommitContext(cmd) && didUndoStackGrow(filletLifecycle.undoLenOnOpen)) {
                commitClearFilletMemory();
            }
        }, 'endedSignal');
        const hasHistory = bindEditorSignal(signals, 'historyChanged', () => {
            if (Date.now() - filletLifecycle.undoAt < 350) return;
            if (isFilletCommitContext(null)) commitClearFilletMemory();
        }, 'historySignal');
        return hasSuccess || hasEnded || hasHistory;
    }

    /** Hooks Plasticity commandStarted signal to guard active FilletFactory instances early. */
    function attachCommandStartedSignal() {
        const handler = (cmd) => {
            if (cmd && typeof cmd === 'object') filletLifecycle.activeCommand = cmd;
            const cmdName = cmd && cmd.constructor ? String(cmd.constructor.name || '') : '';
            if (/fillet/i.test(cmdName) && !filletLifecycle.activeFilletSeen) {
                filletLifecycle.undoLenOnOpen = getEditorUndoLength();
                filletLifecycle.activeFilletSeen = true;
            }
            attachFilletCommitSignals();
            guardActiveFilletFactories();
            setTimeout(guardActiveFilletFactories, 60);
            setTimeout(guardActiveFilletFactories, 150);
        };
        const signals = getPlasticityEditor()?.signals;
        if (signals && signals.commandStarted) {
            return bindEditorSignal(signals, 'commandStarted', handler, 'commandSignal');
        }
        const bridge = window.PCMC_Editor;
        if (!bridge || typeof bridge.onCommandStarted !== 'function' || filletLifecycle.commandSignal) return false;
        if (!bridge.onCommandStarted(handler)) return false;
        filletLifecycle.commandSignal = handler;
        disposers.push(() => {
            if (bridge && typeof bridge.offSignal === 'function' && filletLifecycle.commandSignal) {
                bridge.offSignal('commandStarted', filletLifecycle.commandSignal);
            }
            filletLifecycle.commandSignal = null;
        });
        return true;
    }

    /** Lazily attaches missing editor signals once PCMC_Editor finishes its delayed startup init. */
    function ensureEditorHooks() {
        if (!filletLifecycle.selectionSignal) attachSelectionSignal();
        if (!filletLifecycle.successSignal || !filletLifecycle.endedSignal || !filletLifecycle.historySignal) {
            attachFilletCommitSignals();
        }
        if (!filletLifecycle.commandSignal) attachCommandStartedSignal();
    }

    /** Registers Escape/Ctrl+Z tracking and hooks Plasticity commit and command signals when available. */
    function initFilletCommitWatcher() {
        ensureEditorHooks();
        const retryTimer = setTimeout(ensureEditorHooks, 2000);
        disposers.push(() => clearTimeout(retryTimer));
        listen(window, 'keydown', (e) => {
            if (e.key === 'Escape') {
                filletLifecycle.escapedAt = Date.now();
                isViewportPointerDown = false;
                clearFilletDrag();
            }
            if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') filletLifecycle.undoAt = Date.now();
        }, true);
    }

    function markFilletDialogOpened() {
        filletLifecycle.closeSeq++;
        if (!filletLifecycle.open && filletLifecycle.undoLenOnOpen === null) {
            filletLifecycle.undoLenOnOpen = getEditorUndoLength();
        }
        filletLifecycle.open = true;
        filletLifecycle.activeFilletSeen = true;
        ensureEditorHooks();
    }

    function markFilletDialogClosed() {
        filletLifecycle.open = false;
        filletLifecycle.closedAt = Date.now();
        const closeToken = ++filletLifecycle.closeSeq;
        const savedUndoLen = filletLifecycle.undoLenOnOpen;
        ensureEditorHooks();
        setTimeout(() => {
            if (filletLifecycle.closeSeq !== closeToken || filletLifecycle.open) return;
            const hasCommitSignal = Boolean(filletLifecycle.successSignal || filletLifecycle.historySignal);
            const undoGrew = didUndoStackGrow(savedUndoLen);
            const notEscaped = Date.now() - filletLifecycle.escapedAt > 400;
            if (undoGrew || (!hasCommitSignal && notEscaped)) {
                commitClearFilletMemory();
            } else {
                filletLifecycle.activeFilletSeen = false;
                filletLifecycle.undoLenOnOpen = null;
            }
        }, 150);
    }

    /** Populates the Limit input from Selection memory or clipboard when empty or zero. */
    async function populateFilletLimitIfEmpty(dialog, input) {
        if (!input || (input.value.trim() && parseNumber(input.value) > 0)) return true;
        const candidate = await resolveLatestLimitValue();
        if (!dialog.isConnected || dialog.dataset.limitedConicActive !== 'true') return false;
        if (candidate !== null) {
            setInputValue(input, String(candidate));
            input.dataset.lastPolledValue = input.value;
            forceUpdateHighlight(input, lastKeyEvent);
        }
        return true;
    }

    /** Toggles the unified Fillet/Chamfer Limit checkbox state and enforces clamping when active. */
    async function setFilletLimitState(contentContainer, dialog, active, { applyToDistance = false } = {}) {
        dialog.dataset.limitedConicActive = active ? 'true' : 'false';
        const { col, toggleBtn, input } = mountFilletLimitRow(contentContainer, dialog);
        syncFilletLimitRowUI(col, toggleBtn, active);
        if (!active) return;
        if (!(await populateFilletLimitIfEmpty(dialog, input))) return;
        if (isDualDistanceMode(dialog)) refillLimitFields(dialog);
        if (applyToDistance && dialog.dataset.pcmcUserInteracted !== 'true') applyLimitToDistanceInputs(dialog);
        guardActiveFilletFactories();
        enforceFilletLimit(dialog);
    }

    /** Re-verifies auto-enabled Limit state after Persistent_settings presets settle at 160ms. */
    function scheduleFilletAutoLimitSync(contentContainer, dialog, toggleBtn) {
        setTimeout(() => {
            if (!dialog.isConnected || dialog.dataset.pcmcManualShape === 'true') return;
            if (computeFilletMemoryLimit(SelectionDebugger.filletMemory) <= 0) return;
            if (dialog.dataset.limitedConicActive !== 'true' || (toggleBtn && !toggleBtn.classList.contains('bg-black-600'))) {
                setFilletLimitState(contentContainer, dialog, true, {
                    applyToDistance: dialog.dataset.pcmcUserInteracted !== 'true'
                });
                return;
            }
            syncAutoDistanceAfterPreset(dialog);
        }, 160);
    }

    /** Mounts the standalone Limit checkbox + input row in the Fillet dialog and auto-activates on memory. */
    function setupFilletLimitedConic(contentContainer, dialog) {
        if (!isFilletDialog(dialog)) return;
        currentFilletDialog = dialog;
        markFilletDialogOpened();
        guardActiveFilletFactories();
        bindFilletDistanceInputs(contentContainer, dialog);
        const { col, toggleBtn } = mountFilletLimitRow(contentContainer, dialog);
        if (toggleBtn && toggleBtn.dataset.pcmcBound !== 'true') {
            toggleBtn.dataset.pcmcBound = 'true';
            toggleBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const nextActive = dialog.dataset.limitedConicActive !== 'true';
                dialog.dataset.pcmcManualShape = nextActive ? 'false' : 'true';
                setFilletLimitState(contentContainer, dialog, nextActive);
            });
        }
        syncFilletLimitRowUI(col, toggleBtn, dialog.dataset.limitedConicActive === 'true');
        if (computeFilletMemoryLimit(SelectionDebugger.filletMemory) > 0 && dialog.dataset.pcmcManualShape !== 'true') {
            setFilletLimitState(contentContainer, dialog, true, { applyToDistance: true });
            scheduleFilletAutoLimitSync(contentContainer, dialog, toggleBtn);
        }
    }

    /** Enhances current fields and those React adds later (e.g. toggled options) until the dialog is removed. */
    function enhanceInputsInDialog(contentContainer, dialog) {
        contentContainer.querySelectorAll(NUMERIC_TEXT_INPUT).forEach(enhanceDialogInput);
        setupFilletLimitedConic(contentContainer, dialog);
        const innerObserver = new MutationObserver((mutations) => {
            mutations.forEach(mutation => mutation.addedNodes.forEach(node => {
                if (node.nodeType !== 1 || node.closest(OWN_UI_SELECTOR)) return;
                forEachMatch(node, NUMERIC_TEXT_INPUT, enhanceDialogInput);
                if (isFilletDialog(dialog)) {
                    bindFilletDistanceInputs(contentContainer, dialog);
                    mountFilletLimitRow(contentContainer, dialog);
                    if (dialog.dataset.limitedConicActive === 'true') enforceFilletLimit(dialog);
                }
            }));
        });
        innerObserver.observe(contentContainer, { childList: true, subtree: true });
        disconnectDialogObserver(dialog);
        dialogObservers.set(dialog, innerObserver);
    }

    /** Calls fn for root itself (when it matches) and for every matching descendant. */
    function forEachMatch(root, selector, fn) {
        if (root.matches && root.matches(selector)) fn(root);
        root.querySelectorAll(selector).forEach(fn);
    }

    /**
     * MODULE: Selection Debugger
     * Parses the Selection panel to extract meaningful data.
     */
    const SelectionDebugger = {
        panel: null,
        observer: null,
        debounceTimer: null,
        toastTimer: null,
        
        PARAM_TYPE_MAP: {
            'Length': 'lbl_prm_length',
            'Radius': 'lbl_prm_radius',
            'Area': 'lbl_prm_area',
            'Volume': 'lbl_prm_volume',
            'Position X': 'lbl_prm_pos_x',
            'Position Y': 'lbl_prm_pos_y',
            'Position Z': 'lbl_prm_pos_z',
        },

        allowedTypes: ['Length', 'Radius', 'Area', 'Volume', 'Position X', 'Position Y', 'Position Z'],

        // Configuration for Auto-Copy
        get autoCopyType() { return CONFIG.autoCopyType; },
        set autoCopyType(val) { CONFIG.autoCopyType = val; saveConfig(); },
        
        get lockMode() { return CONFIG.lockMode; },
        set lockMode(val) { CONFIG.lockMode = val; saveConfig(); },

        isLocked: false,
        prevLockModeBeforeManual: null,
        lastCopiedValue: null,
        lastParsedValue: null,
        filletMemory: { length: null, length2: null, lengthUnit: '', angle: null },
        history: [],
        gapValue: null,
        gapDialog: null,
        _movePending: null,
        gapCycleIndex: 0,
        lastAxisIndex: 0,
        lastAxisMultiplier: 1,
        
        // Dictionary to map SVG path data (d attribute) to parameter types.
        // Fill this with substrings of 'd' attributes found in the console logs.
        iconSignatures: {
            "M8.75 3C8.75": "Area",
            "M4.03033 5.96967": "Length",
            "M4.81286 4C4.88521": "Volume",
            "M7.38683 8.23467": "Position X",
            "M8.60891 8.22891": "Position Y",
            "M7.99992 1.25": "Position Z",
            "M8 2.75C5.10051": "Radius"
        },

        findPanel: function() {
            const allPanels = document.querySelectorAll('.group.rounded-lg.bg-black-800-alpha.p-2.contain-style');
            for (const panel of allPanels) {
                // Check header for "Selection" or localized variants if needed, 
                // or simply assume the one with specific content structure is it.
                // Mass_Inspector uses a regex on the title.
                const titleEl = panel.querySelector('.select-none.text-overline.text-black-400');
                if (titleEl && /selection|выделение/i.test(titleEl.textContent || '')) {
                    return panel;
                }
                // Fallback: textContent instead of innerText, which forces a layout on every DOM change.
                const text = panel.textContent || '';
                if (text.includes('SELECTION') || text.includes('Selection')) {
                    return panel;
                }
            }
            return null;
        },
        
        identifyIcon: function(pathData) {
            if (!pathData) return null;
            for (const [signature, type] of Object.entries(this.iconSignatures)) {
                if (pathData.includes(signature)) return type;
            }
            return null;
        },

        parseData: function(panel) {
            const data = {
                rawText: panel.innerText.split('\n').filter(s => s.trim() !== ''),
                sections: []
            };

            // Try to find the container that divides sections (usually has divide-y class)
            const sectionsContainer = panel.querySelector('.divide-y');
            
            if (sectionsContainer) {
                // Iterate over direct children (sections)
                Array.from(sectionsContainer.children).forEach(sectionEl => {
                    const titleEl = sectionEl.querySelector('.text-base-emphasized');
                    const title = titleEl ? titleEl.textContent.trim() : t('lbl_general');
                    data.sections.push(this.parseSection(sectionEl, title));
                });
            } else {
                // Fallback: treat the whole panel as one section
                data.sections.push(this.parseSection(panel, t('lbl_general')));
            }

            return data;
        },

        parseNumeric: function(text) {
            const match = text.match(/[-−]?\s*[\d,.]+/);
            if (!match) return NaN;
            return parseFloat(match[0].replace(/\s/g, '').replace('−', '-').replace(',', '.'));
        },

        parseSection: function(element, title) {
            const section = {
                title: title,
                metrics: {},
                items: []
            };

            const pills = element.querySelectorAll('.bg-black-100-alpha');
            pills.forEach(pill => {
                const text = pill.innerText.trim();
                
                // Parse SVG Icon
                const svgPath = pill.querySelector('svg path');
                const pathData = svgPath ? svgPath.getAttribute('d') : null;
                const iconType = this.identifyIcon(pathData);

                const item = { type: 'pill', content: text, iconType: iconType, rawIconPath: pathData, element: pill };
                
                // Try to extract numeric value and unit
                // Matches numbers with commas or dots, followed by potential units
                const match = text.match(/([-−]?\s*[\d,.]+)\s*([^\d\s]+)/);
                if (match) {
                    const valStr = match[1].replace(/\s/g, '').replace('−', '-').replace(',', '.');
                    const value = parseFloat(valStr);
                    const unit = match[2];

                    if (!isNaN(value)) {
                        item.value = value;
                        item.unit = unit;

                        // Use detected icon type as key if available, otherwise full text
                        const key = iconType || text;
                        pill.dataset.paramType = key;
                        
                        // Avoid overwriting if multiple items have same key in one section
                        if (section.metrics[key] !== undefined) {
                            section.metrics[`${key}_${section.items.length}`] = value;
                        } else {
                            section.metrics[key] = value;
                        }
                    }
                }
                section.items.push(item);
            });
            return section;
        },
        
        attachClickListener: function(panel) {
            if (panel.dataset.clickListenerAttached) return;

            // Use mousedown + preventDefault to keep focus on the input field
            panel.addEventListener('mousedown', (e) => {
                const pill = e.target.closest('.bg-black-100-alpha');
                if (!pill) return;

                // Shift+Click captures Fillet Limit pills without touching Auto-Copy settings.
                if (e.isTrusted && e.shiftKey && this.classifyFilletPill(pill)) {
                    e.preventDefault();
                    e.stopPropagation();
                    return;
                }

                if (pill.dataset.paramType && this.allowedTypes.includes(pill.dataset.paramType)) {
                    e.preventDefault();
                    e.stopPropagation();

                    this.autoCopyType = pill.dataset.paramType;

                    this.lastParsedValue = null;
                    this.lastCopiedValue = null;
                    const select = panel.querySelector('.autocopy-switcher');
                    if (select) {
                        select.value = this.autoCopyType;
                        select.dispatchEvent(new Event('change', { bubbles: true }));
                    } else {
                        this.isLocked = false;
                        this.updateLockUI(panel);
                    }
                    this.log(); // Force re-evaluation
                    this.showToast(panel, t('msg_switched').replace('{type}', this.autoCopyType));
                }
            });

            // Intercept trusted Shift+Click in capture phase so synthetic pill.click() inside copyPillValue runs cleanly.
            panel.addEventListener('click', (e) => {
                if (!e.isTrusted || !e.shiftKey) return;
                const pill = e.target.closest('.bg-black-100-alpha');
                const info = this.classifyFilletPill(pill);
                if (!info) return;
                e.preventDefault();
                e.stopPropagation();
                this.captureFilletPill(pill, panel, info);
            }, true);

            panel.dataset.clickListenerAttached = 'true';
        },
        
        copyToClipboard: function(text) {
             const val = String(text);
             if (navigator.clipboard && navigator.clipboard.writeText) {
                 navigator.clipboard.writeText(val).catch(e => console.error(e));
             } else {
                 const el = document.createElement('textarea');
                 el.value = val;
                 document.body.appendChild(el);
                 el.select();
                 document.execCommand('copy');
                 document.body.removeChild(el);
             }
        },

        addToHistory: function(val, unit, type) {
            // Prevent duplicate at top
            if (this.history.length > 0 && 
                this.history[0].value === val && 
                this.history[0].type === type) return;

            this.history.unshift({ value: val, unit: unit, type: type });
            if (this.history.length > 5) this.history.pop();
            
            const menu = document.querySelector('.pcmc-window.history-menu');
            if (menu) this.renderHistoryItems(menu);
        },

        injectControls: function(panel) {
            // Find header actions container (usually where the icon button is)
            const headerActions = panel.querySelector('.flex.items-center.gap-1');
            if (!headerActions || headerActions.querySelector('.autocopy-switcher')) return;
            
            // Container for our controls to manage spacing (gap-2px)
            const controlsContainer = document.createElement('div');
            controlsContainer.className = 'controls-container';

            // 1. Dropdown
            const select = document.createElement('select');
            select.className = 'pcmc-select autocopy-switcher'; 
            select.title = t('title_autocopy');
            select.style.marginRight = '0'; // Reset margin
            
            ['Off', ...this.allowedTypes].forEach(type => {
                const opt = document.createElement('option');
                opt.value = type; 
                opt.text = type === 'Off' ? t('opt_no_copy') : t(this.PARAM_TYPE_MAP[type]);
                if (type === this.autoCopyType) opt.selected = true;
                select.appendChild(opt);
            });

            select.addEventListener('change', (e) => {
                this.autoCopyType = e.target.value;
                this.lastParsedValue = null;
                this.lastCopiedValue = null;
                this.isLocked = false;
                this.updateLockUI(panel);
            });
            
            // Stop propagation to prevent panel selection issues
            select.addEventListener('mousedown', e => e.stopPropagation());
            select.addEventListener('click', e => e.stopPropagation());

            // 2. History Button
            const historyBtn = document.createElement('button');
            historyBtn.className = 'pcmc-icon-btn history-btn'; 
            historyBtn.title = t('title_history');
            historyBtn.style.padding = '0';
            historyBtn.style.width = '14px';
            historyBtn.style.height = '14px';
            
            const historySvg = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>';
            historyBtn.innerHTML = window.PCMC_IconManager ? window.PCMC_IconManager.getIcon('history', modDir, historySvg) : historySvg;
            
            historyBtn.addEventListener('mousedown', e => e.stopPropagation());
            historyBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.showHistoryMenu(e, panel);
            });

            // 3. Lock Button
            const lockBtn = document.createElement('button');
            lockBtn.className = 'pcmc-icon-btn autocopy-lock-btn'; 
            lockBtn.title = t('title_lock');
            lockBtn.style.width = '14px';
            lockBtn.style.height = '14px';
            lockBtn.style.padding = '0';
            
            lockBtn.addEventListener('mousedown', e => e.stopPropagation());
            lockBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.prevLockModeBeforeManual = null;
                this.setLockModeWithNotice(panel, (this.lockMode + 1) % 3);
            });

            // Insert elements
            controlsContainer.appendChild(select);
            controlsContainer.appendChild(historyBtn);
            controlsContainer.appendChild(lockBtn);
            
            headerActions.prepend(controlsContainer);
            
            if (window.PCMC_UI) {
                const wrapper = window.PCMC_UI.convertSelect(select);
                if (wrapper) {
                    const display = wrapper.querySelector('.pcmc-custom-select-display');
                    if (display) {
                        display.style.background = 'transparent';
                        display.style.border = 'none';
                        display.style.padding = '0 4px';
                        display.style.fontSize = '10px';
                        display.style.maxWidth = 'none';
                        display.style.color = 'rgb(var(--neutral-400))';
                    }
                    
                    const textSpan = wrapper.querySelector('.pcmc-custom-select-text');
                    if (textSpan) {
                        const getAbbr = (v) => ({'Off': 'Off', 'Length': 'L', 'Radius': 'R', 'Area': 'A', 'Volume': 'V', 'Position X': 'X', 'Position Y': 'Y', 'Position Z': 'Z'})[v] || v;
                        const updateAbbr = () => { textSpan.textContent = getAbbr(select.value); };
                        updateAbbr();
                        select.addEventListener('change', () => setTimeout(updateAbbr, 10));
                    }
                    
                    const dropdowns = document.querySelectorAll('.pcmc-custom-select-dropdown');
                    const dropdown = dropdowns[dropdowns.length - 1];
                    if (dropdown) {
                        dropdown.style.minWidth = '100px';
                        dropdown.classList.add('enhancer-small-dropdown');
                    }
                }
            }
            
            // Sync initial state
            this.updateLockUI(panel);
        },

        updateLockUI: function(panel) {
            if (!panel) return;
            this.syncFilletMemoryLockUI(panel);
            const btn = panel.querySelector('.autocopy-lock-btn');
            if (!btn) return;

            let iconName, fallbackSvg;
            if (this.lockMode === 0) {
                iconName = 'lock-slash';
                fallbackSvg = LOCK_SVG_SLASH;
            } else if (this.lockMode === 2 || (this.lockMode === 1 && this.isLocked)) {
                iconName = 'lock';
                fallbackSvg = LOCK_SVG_CLOSED;
            } else {
                iconName = 'unlock';
                fallbackSvg = LOCK_SVG_OPEN;
            }

            btn.innerHTML = resolveLockIconHtml(iconName, fallbackSvg);

            // Reset base styles
            btn.classList.remove('locked');
            btn.style.backgroundColor = 'transparent';
            btn.style.borderColor = 'transparent';
            btn.style.color = 'rgb(var(--neutral-500))';

            if (this.lockMode === 0) { // OFF
                // Gray, Open (Default)
            } else if (this.lockMode === 1) { // AUTO
                // Blue
                if (this.isLocked) {
                    btn.style.color = 'rgb(var(--accent-500))';
                    btn.style.backgroundColor = 'rgb(var(--accent-500) / 0.15)';
                    btn.style.borderColor = 'rgb(var(--accent-500) / 0.3)';
                } else {
                    btn.style.color = 'rgb(var(--accent-500))';
                }
            } else if (this.lockMode === 2) { // MANUAL
                // Red
                btn.classList.add('locked'); // CSS applies color, background, and border
                btn.style.color = ''; 
                btn.style.backgroundColor = '';
                btn.style.borderColor = '';
            }
        },

        /** Applies an Auto-Copy lockMode change, updates all lock controls, and shows a status toast. */
        setLockModeWithNotice: function(panel, nextMode) {
            this.lockMode = nextMode;
            if (this.lockMode === 0) this.isLocked = false;
            this.updateLockUI(panel);
            const modes = [t('msg_lock_off'), t('msg_lock_auto'), t('msg_lock_manual')];
            this.showToast(panel, modes[this.lockMode]);
        },

        handleAutoCopy: async function(data, panel) {
            if (!this.autoCopyType || this.autoCopyType === 'Off') return;
            if (this.lockMode > 0 && this.isLocked) return;
            
            let foundValue = null;
            let foundUnit = '';
            let foundElement = null;

            for (const section of data.sections) {
                // Restriction: If copying Length, only allow Edges or Curves
                if (this.autoCopyType === 'Length') {
                    if (!/edge|curve|ребро|кривая/i.test(section.title || '')) continue;
                }

                const item = section.items.find(i => {
                    const key = i.iconType || i.content;
                    return key === this.autoCopyType;
                });

                if (item && item.value !== undefined) {
                    foundValue = item.value;
                    foundUnit = item.unit;
                    foundElement = item.element;
                    break;
                }
            }

            if (foundValue !== null && foundElement) {
                // Check against last PARSED value to detect UI changes (even if truncated)
                if (foundValue !== this.lastParsedValue) {
                    this.lastParsedValue = foundValue;
                    
                    const preciseValue = await copyPillValue(foundElement);
                    if (isNaN(preciseValue)) {
                        this.lastCopiedValue = foundValue;
                        if (computeFilletMemoryLimit(this.filletMemory) === null) syncActiveFilletLimitInput(foundValue);
                        return;
                    }
                    this.lastCopiedValue = preciseValue;
                    this.addToHistory(preciseValue, foundUnit, this.autoCopyType);
                    if (computeFilletMemoryLimit(this.filletMemory) === null) syncActiveFilletLimitInput(preciseValue);
                    this.showToast(panel, t('msg_copied').replace('{type}', this.autoCopyType).replace('{val}', preciseValue).replace('{unit}', foundUnit));
                    if (this.lockMode > 0) {
                        this.isLocked = true;
                        this.updateLockUI(panel);
                    }
                }
            } else {
                this.lastParsedValue = null;
            }
        },

        showToast: function(panel, message) {
            const existing = document.getElementById('enhancer-toast');
            if (existing) existing.remove();

            const toast = document.createElement('div');
            toast.id = 'enhancer-toast';
            toast.textContent = message;
            toast.style.cssText = `
                position: fixed;
                bottom: 20px;
                right: 20px;
                background: rgb(var(--neutral-800) / var(--pcmc-bg-opacity, 0.9));
                backdrop-filter: blur(var(--pcmc-blur, 10px));
                border: 1px solid rgb(var(--neutral-600));
                color: rgb(var(--neutral-200));
                padding: 6px 10px;
                border-radius: 4px;
                font-size: 11px;
                z-index: 100100;
                pointer-events: none;
                box-shadow: 0 4px 12px rgba(0,0,0,0.3);
                transform: translateY(10px);
                opacity: 0;
                transition: all 0.2s ease-out;
            `;
            document.body.appendChild(toast);

            requestAnimationFrame(() => {
                toast.style.transform = 'translateY(0)';
                toast.style.opacity = '1';
            });

            if (this.toastTimer) clearTimeout(this.toastTimer);
            this.toastTimer = setTimeout(() => {
                toast.style.opacity = '0';
                toast.style.transform = 'translateY(10px)';
                setTimeout(() => toast.remove(), 200);
            }, 2000);
        },

        renderHistoryItems: function(menu) {
            menu.innerHTML = '';
            const panel = this.findPanel();
            
            if (this.history.length === 0) {
                const el = document.createElement('div');
                el.className = 'enhancer-context-menu-item';
                el.style.opacity = '0.5';
                el.textContent = t('opt_empty');
                menu.appendChild(el);
            } else {
                this.history.forEach((item) => {
                    const el = createMenuItem(`${item.value} ${item.unit || ''}`, item.type);
                    el.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this.lastCopiedValue = item.value;
                        this.copyToClipboard(item.value);
                        if (computeFilletMemoryLimit(this.filletMemory) === null) syncActiveFilletLimitInput(item.value, { explicit: true });
                        if (panel) {
                            this.showToast(panel, t('msg_restored').replace('{val}', item.value));
                            if (this.lockMode > 0) {
                                this.isLocked = true;
                                this.updateLockUI(panel);
                            }
                        }
                        menu.remove();
                    });
                    menu.appendChild(el);
                });
            }
        },

        showHistoryMenu: function(event, panel) {
            const existing = document.querySelector('.pcmc-window.history-menu');
            if (existing) {
                existing.remove();
                return;
            }

            const menu = document.createElement('div');
            menu.className = 'pcmc-window history-menu pcmc-scroll-area';
            menu.style.cssText = 'position: fixed; padding: 4px 0; z-index: 10000; min-width: 120px; display: flex; flex-direction: column; max-height: 200px;';

            this.renderHistoryItems(menu);

            document.body.appendChild(menu);
            
            const rect = event.currentTarget.getBoundingClientRect();
            let x = rect.left;
            let y = rect.bottom + 5;
            
            if (x + menu.offsetWidth > window.innerWidth) x = window.innerWidth - menu.offsetWidth - 5;
            if (y + menu.offsetHeight > window.innerHeight) y = rect.top - menu.offsetHeight - 5;
            
            menu.style.left = `${x}px`;
            menu.style.top = `${y}px`;

            const onPointerDown = (e) => {
                if (menu.contains(e.target) || e.target.closest('.history-btn')) return;
                menu.remove();
                window.removeEventListener('pointerdown', onPointerDown, true);
            };
            setTimeout(() => window.addEventListener('pointerdown', onPointerDown, true), 10);
        },

        log: function() {
            const panel = this.findPanel();
            if (!panel) {
                this.isLocked = false; // Auto-unlock when selection is cleared
                return;
            }

            // Enable interaction
            this.attachClickListener(panel);
            this.injectControls(panel);
            this.renderFilletMemoryBar(panel);

            // Prevent spamming logs
            clearTimeout(this.debounceTimer);
            this.debounceTimer = setTimeout(() => {
                const parsed = this.parseData(panel);
                
                // Auto-Copy Logic
                this.handleAutoCopy(parsed, panel);
                this.refreshFilletUI(panel);
                this.injectXYZControls(panel);
            }, 300);
        },

        /** Synchronously classifies a Selection pill as 'length' or 'angle' so fast Shift+Clicks never wait for debounce. */
        classifyFilletPill: function(pill) {
            if (!pill) return null;
            const text = (pill.innerText || '').trim();
            const match = text.match(/([-−]?\s*[\d,.]+)\s*([^\d\s]+)/);
            if (!match) return null;
            const value = parseFloat(match[1].replace(/\s/g, '').replace('−', '-').replace(',', '.'));
            const unit = match[2];
            if (isNaN(value) || value <= 0) return null;
            const svgPath = pill.querySelector('svg:not(.pcmc-check-svg) path');
            const iconType = this.identifyIcon(svgPath ? svgPath.getAttribute('d') : null);
            if (unit === '°' || /°/.test(text)) return { kind: 'angle', value, unit: '°', iconType };
            const nonLengthTypes = ['Radius', 'Area', 'Volume', 'Position X', 'Position Y', 'Position Z'];
            if (iconType && nonLengthTypes.includes(iconType)) return null;
            const lengthUnits = ['mm', 'cm', 'm', 'in', 'ft', 'см', 'мм', 'м'];
            if (iconType === 'Length' || lengthUnits.includes(unit)) return { kind: 'length', value, unit, iconType };
            return null;
        },

        /** Formats toast message after Shift+Click capture of L1, L2 or angle. */
        showFilletCaptureToast: function(panel, isAngle, val, unit, limit, stage) {
            if (!panel) return;
            if (!isAngle) {
                const key = { l2: 'msg_fillet_len2_saved', restart: 'msg_fillet_pair_restart' }[stage] || 'msg_fillet_len_saved';
                this.showToast(panel, t(key).replace('{val}', val).replace('{unit}', unit || ''));
                return;
            }
            const msg = limit !== null
                ? t('msg_fillet_angle_saved').replace('{deg}', formatCompactLimit(val, 4)).replace('{lim}', limit)
                : t('msg_fillet_angle_only').replace('{deg}', formatCompactLimit(val, 4));
            this.showToast(panel, msg);
        },

        /** Captures exact Length or Angle precision on Shift+Click without affecting Auto-Copy. */
        captureFilletPill: async function(pill, panel, info) {
            const isAngle = info.kind === 'angle';
            const precise = await captureExactPillNumber(pill, info.value, isAngle);
            const val = !isNaN(precise) && precise > 0 ? precise : info.value;

            let stage = '';
            if (isAngle) {
                if (val <= 0 || val >= 180) return;
                this.filletMemory.angle = val;
                // Keep memorized L in clipboard so Ctrl+V later does not paste degrees.
                if (this.filletMemory.length !== null) this.copyToClipboard(this.filletMemory.length);
            } else {
                stage = this.memorizeFilletLength(val, info.unit);
            }

            const limit = computeFilletMemoryLimit(this.filletMemory);
            syncLimitFieldsFromMemory({ explicit: true });
            this.refreshFilletUI(panel);
            this.showFilletCaptureToast(panel, isAngle, val, info.unit, limit, stage);
        },

        /**
         * Stores a Shift+clicked length: the first face is L1, a different second face is L2, and a third
         * different length starts a new pair. Re-clicking a stored face only refreshes its precision.
         * @returns {'l1'|'l2'|'restart'}
         */
        memorizeFilletLength: function(val, unit) {
            const mem = this.filletMemory;
            const same = (stored) => typeof stored === 'number' && Math.abs(stored - val) <= FILLET_SAME_LENGTH_TOL;
            mem.lengthUnit = unit || mem.lengthUnit;
            if (mem.length === null || same(mem.length)) {
                mem.length = val;
                return 'l1';
            }
            if (mem.length2 === null || same(mem.length2)) {
                mem.length2 = val;
                return 'l2';
            }
            mem.length = val;
            mem.length2 = null;
            return 'restart';
        },

        /** Resets one memorized value; clearing L1 promotes L2 so the remaining face stays first. */
        clearFilletMemoryPart: function(part) {
            const mem = this.filletMemory;
            if (part === 'length') {
                mem.length = mem.length2;
                mem.length2 = null;
            } else {
                mem[part] = null;
            }
            const panel = this.findPanel();
            if (panel) this.refreshFilletUI(panel);
            syncLimitFieldsFromMemory({ explicit: true });
        },

        /** Swaps memorized L1 and L2 so they follow the swapped Limit fields. */
        swapFilletMemoryLengths: function() {
            const mem = this.filletMemory;
            if (typeof mem.length !== 'number' || typeof mem.length2 !== 'number') return;
            [mem.length, mem.length2] = [mem.length2, mem.length];
            const panel = this.findPanel();
            if (panel) this.refreshFilletUI(panel);
        },

        /** Clears memorized Fillet Length/Angle state and updates Selection UI. */
        clearFilletMemory: function({ silent = false } = {}) {
            const mem = this.filletMemory;
            const hadMem = mem.length !== null || mem.length2 !== null || mem.angle !== null;
            this.filletMemory = { length: null, length2: null, lengthUnit: '', angle: null };
            const panel = this.findPanel();
            if (panel) this.refreshFilletUI(panel);
            if (!silent && hadMem && panel) this.showToast(panel, t('msg_fillet_mem_cleared'));
        },

        /** Checks whether a rendered pill corresponds to the currently memorized Length or Angle. */
        doesPillMatchFilletMemory: function(pill) {
            const info = this.classifyFilletPill(pill);
            if (!info) return false;
            const mem = this.filletMemory;
            if (info.kind === 'angle') return typeof mem.angle === 'number' && Math.abs(info.value - mem.angle) <= 0.05;
            const matchesLength = [mem.length, mem.length2].some(len => typeof len === 'number' && Math.abs(info.value - len) <= 0.05);
            if (!matchesLength) return false;
            const sectionEl = pill.closest('.divide-y > *');
            const title = sectionEl ? (sectionEl.querySelector('.text-base-emphasized')?.textContent || '') : '';
            const isMultiEdge = /^\s*(?:[2-9]|\d{2,})\s*(edge|curve|реб|крив)/i.test(title);
            return !(info.iconType === 'Length' && isMultiEdge);
        },

        /** Applies or removes inline SVG checkmarks on Selection pills matching memorized Fillet limits. */
        syncFilletPillMarks: function(panel) {
            if (!panel) return;
            panel.querySelectorAll('.bg-black-100-alpha').forEach(pill => {
                const matched = this.doesPillMatchFilletMemory(pill);
                pill.classList.toggle('pcmc-pill-memorized', matched);
                const existingCheck = pill.querySelector('.pcmc-pill-check');
                if (matched && !existingCheck) {
                    const badge = document.createElement('span');
                    badge.className = 'pcmc-pill-check';
                    badge.title = t('title_fillet_pill_hint');
                    badge.innerHTML = FILLET_SVG_CHECK;
                    pill.appendChild(badge);
                } else if (!matched && existingCheck) {
                    existingCheck.remove();
                }
            });
        },

        /** Builds structured display data (headline, resettable detail chips, full-precision tooltip) for the Fillet card. */
        buildFilletMemoryModel: function(mem) {
            const hasL = typeof mem.length === 'number' && !isNaN(mem.length);
            const hasA = typeof mem.angle === 'number' && !isNaN(mem.angle);
            if (!hasL && !hasA) return null;
            const angleText = hasA ? `${t('lbl_fillet_mem_angle')}: ${formatCompactLimit(mem.angle, 3)}°` : '';
            if (!hasL) {
                return { kind: 'angle', iconHtml: FILLET_SVG_ANGLE, primaryText: angleText, chips: [{ text: t('lbl_fillet_pick_len') }], tooltip: `${t('lbl_fillet_mem_angle')}: ${mem.angle}°` };
            }
            const unitSuffix = mem.lengthUnit ? ' ' + mem.lengthUnit : '';
            const limit = computeFilletMemoryLimit(mem);
            const corners = typeof mem.length2 === 'number' ? computeFilletMemoryDualLimits(mem) : null;
            const chips = this.buildFilletLengthChips(mem, unitSuffix);
            chips.push(hasA ? { text: angleText, clear: 'angle' } : { text: t('lbl_fillet_mem_right_angle') });
            if (corners) chips.push({ text: `${t('lbl_fillet_mem_dual')}: ${formatCompactLimit(corners.lim1, 4)} / ${formatCompactLimit(corners.lim2, 4)}${unitSuffix}` });
            const primaryText = `${t('lbl_fillet_mem_limit')}: ${formatCompactLimit(limit, 4)}${unitSuffix}`;
            return { kind: 'limit', iconHtml: FILLET_SVG_CHECK, primaryText, chips, tooltip: this.buildFilletMemoryTooltip(mem, limit, corners, unitSuffix) };
        },

        /** Length chips: one "Length" chip for a single face, "L1"/"L2" chips for a face pair. */
        buildFilletLengthChips: function(mem, unitSuffix) {
            const fmt = (v) => `${formatCompactLimit(v, 4)}${unitSuffix}`;
            if (typeof mem.length2 !== 'number') return [{ text: `${t('lbl_fillet_mem_length')}: ${fmt(mem.length)}`, clear: 'length' }];
            return [{ text: `L1: ${fmt(mem.length)}`, clear: 'length' }, { text: `L2: ${fmt(mem.length2)}`, clear: 'length2' }];
        },

        /** Full-precision card tooltip, including the unlinked corner limits for a face pair. */
        buildFilletMemoryTooltip: function(mem, limit, corners, unitSuffix) {
            const lens = typeof mem.length2 === 'number'
                ? `L1: ${mem.length}${unitSuffix}, L2: ${mem.length2}${unitSuffix}`
                : `${t('lbl_fillet_mem_length')}: ${mem.length}${unitSuffix}`;
            const angle = typeof mem.angle === 'number' ? `, ${t('lbl_fillet_mem_angle')}: ${mem.angle}°` : '';
            const dual = corners ? `\n${t('lbl_fillet_mem_dual')}: ${corners.lim1} / ${corners.lim2}${unitSuffix}` : '';
            return `${t('lbl_fillet_mem_limit')}: ${limit}${unitSuffix} (${lens}${angle})${dual}`;
        },

        /** Toggles Manual Lock (mode 2) from the Fillet memory bar while preserving the previous mode. */
        toggleFilletManualLock: function(panel) {
            if (this.lockMode === 2) {
                const fallback = (this.prevLockModeBeforeManual === 0 || this.prevLockModeBeforeManual === 1)
                    ? this.prevLockModeBeforeManual
                    : DEFAULT_CONFIG.lockMode;
                this.prevLockModeBeforeManual = null;
                this.setLockModeWithNotice(panel, fallback);
                return;
            }
            this.prevLockModeBeforeManual = this.lockMode;
            this.setLockModeWithNotice(panel, 2);
        },

        /** Syncs the Fillet memory bar lock button, highlight, and status text with Auto-Copy Lock: Manual (mode 2). */
        syncFilletMemoryLockUI: function(panel) {
            if (!panel) return;
            const bar = panel.querySelector('.pcmc-fillet-mem-bar');
            if (!bar) return;
            const isManual = this.lockMode === 2;
            bar.classList.toggle('locked', isManual);
            const statusEl = bar.querySelector('.pcmc-fillet-mem-status');
            if (statusEl) statusEl.textContent = isManual ? t('lbl_fillet_mem_status_locked') : t('lbl_fillet_mem_status_auto');
            const lockBtn = bar.querySelector('.pcmc-fillet-mem-lock');
            if (!lockBtn) return;
            lockBtn.classList.toggle('locked', isManual);
            lockBtn.innerHTML = isManual ? resolveLockIconHtml('lock', LOCK_SVG_CLOSED) : resolveLockIconHtml('unlock', LOCK_SVG_OPEN);
            lockBtn.title = isManual ? t('title_fillet_mem_unlock') : t('title_fillet_mem_lock');
        },

        /** Creates a non-focus-stealing icon button inside the Fillet memory bar. */
        createFilletBarButton: function(className, title, iconHtml, onClick) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = className;
            if (title) btn.title = title;
            if (iconHtml) btn.innerHTML = iconHtml;
            btn.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); });
            btn.addEventListener('click', e => { e.stopPropagation(); onClick(e); });
            return btn;
        },

        /** Creates the top header row with icon, primary readout, lock toggle, and clear button. */
        createFilletBarHeader: function(bar) {
            const header = document.createElement('div');
            header.className = 'pcmc-fillet-mem-header';
            const main = document.createElement('span');
            main.className = 'pcmc-fillet-mem-main';
            const icon = document.createElement('span');
            icon.className = 'pcmc-fillet-mem-icon';
            const text = document.createElement('span');
            text.className = 'pcmc-fillet-mem-text';
            main.append(icon, text);
            const actions = document.createElement('span');
            actions.className = 'pcmc-fillet-mem-actions';
            const lockBtn = this.createFilletBarButton('pcmc-fillet-mem-lock', '', '', () => {
                const targetPanel = this.findPanel() || bar.parentElement;
                if (targetPanel) this.toggleFilletManualLock(targetPanel);
            });
            const clearBtn = this.createFilletBarButton('pcmc-fillet-mem-clear', t('title_fillet_mem_clear'), FILLET_SVG_CLOSE, () => this.clearFilletMemory());
            actions.append(lockBtn, clearBtn);
            header.append(main, actions);
            return header;
        },

        /** Creates the DOM node for the multi-line Selection panel Fillet memory card. */
        createFilletMemoryBar: function() {
            const bar = document.createElement('div');
            bar.className = 'pcmc-fillet-mem-bar';
            const header = this.createFilletBarHeader(bar);
            const details = document.createElement('div');
            details.className = 'pcmc-fillet-mem-details';
            const status = document.createElement('div');
            status.className = 'pcmc-fillet-mem-status';
            bar.append(header, details, status);
            return bar;
        },

        /** Populates wrapped detail chips; chips with `clear` get their own reset button. */
        renderFilletMemoryDetails: function(container, chips) {
            if (!container) return;
            const nodes = chips.map(({ text, clear }) => {
                const chip = document.createElement('span');
                chip.className = 'pcmc-fillet-mem-chip';
                chip.textContent = text;
                if (clear) {
                    chip.appendChild(this.createFilletBarButton('pcmc-fillet-mem-chip-clear', t('title_fillet_chip_clear'),
                        FILLET_SVG_CLOSE_SMALL, () => this.clearFilletMemoryPart(clear)));
                }
                return chip;
            });
            container.replaceChildren(...nodes);
        },

        /** Mounts, updates, or removes the structured Fillet memory card inside Selection panel. */
        renderFilletMemoryBar: function(panel) {
            if (!panel) return;
            const model = this.buildFilletMemoryModel(this.filletMemory);
            const existing = panel.querySelector('.pcmc-fillet-mem-bar');
            if (!model) {
                if (existing) existing.remove();
                return;
            }
            const bar = existing || this.createFilletMemoryBar();
            bar.title = model.tooltip;
            const iconEl = bar.querySelector('.pcmc-fillet-mem-icon');
            if (iconEl && iconEl.dataset.kind !== model.kind) {
                iconEl.dataset.kind = model.kind;
                iconEl.innerHTML = model.iconHtml;
            }
            const textEl = bar.querySelector('.pcmc-fillet-mem-text');
            if (textEl) textEl.textContent = model.primaryText;
            this.renderFilletMemoryDetails(bar.querySelector('.pcmc-fillet-mem-details'), model.chips);
            if (!bar.isConnected) {
                const sections = panel.querySelector('.divide-y');
                if (sections && sections.parentNode) sections.parentNode.insertBefore(bar, sections);
                else panel.appendChild(bar);
            }
            this.syncFilletMemoryLockUI(panel);
        },

        /** Syncs both Selection pill SVG checkmarks and the persistent Fillet memory bar. */
        refreshFilletUI: function(panel) {
            this.renderFilletMemoryBar(panel);
            this.syncFilletPillMarks(panel);
        },
        /**
         * Ensures the container for XYZ buttons exists.
         */
        getOrCreateXYZContainer: function(section, titleEl) {
            let btnContainer = section.querySelector('.xyz-btn-container');
            if (!btnContainer) {
                btnContainer = document.createElement('div');
                btnContainer.className = 'xyz-btn-container';
                
                if (titleEl) {
                    titleEl.classList.add('justify-between', 'w-full');
                    const oldReset = titleEl.querySelector('.reset-pos-btn');
                    if (oldReset) oldReset.remove();
                    titleEl.appendChild(btnContainer);
                } else {
                    const wrapper = document.createElement('div');
                    wrapper.className = 'flex justify-end mb-1';
                    section.insertBefore(wrapper, section.firstChild);
                    wrapper.appendChild(btnContainer);
                }
            }
            return btnContainer;
        },

        createIconButton: function(className, title, svgContent, onClick) {
            const btn = document.createElement('button');
            btn.className = className;
            btn.title = title;
            btn.innerHTML = svgContent;
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                onClick(e);
            });
            return btn;
        },

        injectXYZControls: function(panel) {
            const sections = panel.querySelectorAll('.divide-y > div');
            sections.forEach(section => {
                // Check title
                const titleEl = section.querySelector('.text-base-emphasized');
                const title = titleEl ? titleEl.textContent.trim() : "";
                
                // Check icons if title is not explicit
                const hasPosIcons = Array.from(section.querySelectorAll('svg path')).some(p => {
                    const d = p.getAttribute('d');
                    return d && (d.includes("M7.38683 8.23467") || d.includes("M8.60891 8.22891") || d.includes("M7.99992 1.25"));
                });

                if (title !== 'XYZ' && !hasPosIcons) return;
                
                const btnContainer = this.getOrCreateXYZContainer(section, titleEl);

                // 1. Gap Button
                if (!btnContainer.querySelector('.gap-btn')) {
                    const gapSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v14"/><path d="M8 13l4 4 4-4"/><path d="M4 21h16"/></svg>';
                    const gapIcon = window.PCMC_IconManager ? window.PCMC_IconManager.getIcon('smart-gap', modDir, gapSvg) : gapSvg;
                    const gapBtn = this.createIconButton(
                        'pcmc-icon-btn gap-btn', 
                        t('title_smart_gap'),
                        gapIcon,
                        (e) => this.handleGapAction(e.currentTarget, panel, e)
                    );
                    gapBtn.style.width = '20px';
                    gapBtn.style.height = '20px';
                    gapBtn.style.padding = '2px';
                    btnContainer.appendChild(gapBtn);
                }
                
                const gapBtn = btnContainer.querySelector('.gap-btn');
                gapBtn?.classList.toggle('active', this.gapValue !== null);

                // 2. Reset Button
                if (!btnContainer.querySelector('.reset-pos-btn')) {
                    const resetSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>';
                    const resetIcon = window.PCMC_IconManager ? window.PCMC_IconManager.getIcon('reset-pos', modDir, resetSvg) : resetSvg;
                    const btn = this.createIconButton(
                        'pcmc-icon-btn reset-pos-btn', 
                        t('title_reset_pos'),
                        resetIcon,
                        () => this.applyResetPosition(section)
                    );
                    btn.style.width = '20px';
                    btn.style.height = '20px';
                    btn.style.padding = '2px';
                    btnContainer.appendChild(btn);
                }
            });
        },
        
        /** First length pill that is not a standard parameter: Plasticity shows the distance between two picks this way. */
        findGapItem: function(panel) {
            const lengthUnits = ['mm', 'cm', 'm', 'in', 'ft', 'см', 'мм', 'м'];
            const standardParams = ['Radius', 'Length', 'Area', 'Volume', 'Position X', 'Position Y', 'Position Z'];
            const items = this.parseData(panel).sections.flatMap(section => section.items);
            return items.find(item => lengthUnits.includes(item.unit) && !standardParams.includes(item.iconType)) || null;
        },

        /** @returns {Promise<boolean>} true when a distance was captured. */
        captureGap: async function(btn, panel) {
            const item = this.findGapItem(panel);
            if (!item) return false;
            const preciseGap = await copyPillValue(item.element);
            if (isNaN(preciseGap)) console.warn(LOG_PREFIX, 'Smart Gap: clipboard unavailable, using the parsed value.');
            this.gapValue = isNaN(preciseGap) ? item.value : preciseGap;
            this.gapCycleIndex = 0;
            this.showToast(panel, t('msg_gap_captured').replace('{val}', this.gapValue).replace('{unit}', item.unit));
            btn.classList.add('active');
            return true;
        },

        /**
         * Smart Gap button.
         * - No modifiers: capture the distance shown in Selection; if there is none, insert the stored gap into the focused field.
         * - Alt (+Shift for negative) / Ctrl+Shift+Alt: put the gap into the next / last Move axis, starting Move when needed.
         *   Without a stored gap the distance is captured first, so one click is enough.
         * - Ctrl or Shift alone: insert the stored gap into the focused field.
         */
        handleGapAction: async function(btn, panel, e) {
            const mods = { ctrlKey: !!(e && e.ctrlKey), shiftKey: !!(e && e.shiftKey), altKey: !!(e && e.altKey) };
            const axisMode = mods.altKey;
            const hasModifiers = mods.ctrlKey || mods.shiftKey || mods.altKey;

            if (!hasModifiers && await this.captureGap(btn, panel)) return;
            if (axisMode && this.gapValue === null) await this.captureGap(btn, panel);
            if (this.gapValue === null) {
                this.showToast(panel, t('msg_no_dist'));
                return;
            }
            if (axisMode) {
                await this.applyGapToMove(panel, mods);
                return;
            }
            this.applyGapToFocusedInput(panel);
        },

        applyGapToFocusedInput: function(panel) {
            const target = document.activeElement;
            if (!target || target.tagName !== 'INPUT') {
                this.showToast(panel, t('msg_focus_axis'));
                return;
            }
            setInputValue(target, this.gapValue);
            this.showToast(panel, t('msg_gap_applied').replace('{val}', this.gapValue));
        },

        applyGapToMove: async function(panel, mods) {
            const dialog = await this.ensureMoveDialog();
            if (!dialog) {
                this.showToast(panel, t('msg_move_inactive'));
                return;
            }
            // A new Move session cycles from X again instead of continuing the previous one.
            if (dialog !== this.gapDialog) {
                this.gapDialog = dialog;
                this.gapCycleIndex = 0;
            }
            if (mods.ctrlKey && mods.shiftKey) this.applyGapToLastAxis(panel, dialog);
            else this.applyGapToNextAxis(panel, dialog, mods.shiftKey ? -1 : 1);
        },

        findMoveDialog: function() {
            return findCommandDialog(isMoveDialog);
        },

        /**
         * Returns the open Move dialog or starts Move and waits for its dialog.
         * Concurrent callers share one wait, so a double click does not start the tool twice.
         * @returns {Promise<Element|null>} null when Move did not open (e.g. nothing selected).
         */
        ensureMoveDialog: function() {
            const open = this.findMoveDialog();
            if (open) return Promise.resolve(open);
            if (this._movePending) return this._movePending;
            if (!this._startMoveCommand()) return Promise.resolve(null);
            this._movePending = waitFor(() => this.findMoveDialog()).finally(() => { this._movePending = null; });
            return this._movePending;
        },

        applyGapToNextAxis: function(panel, dialog, multiplier = 1) {
            const inputs = dialog.querySelectorAll('input[type="text"]');
            const axisNames = ['X', 'Y', 'Z'];

            // Cycling moves the gap to the next axis, so the previous one goes back to zero.
            if (this.gapCycleIndex > 0) {
                const prevInput = inputs[(this.gapCycleIndex - 1) % 3];
                if (prevInput) setInputValue(prevInput, 0);
            }

            const index = this.gapCycleIndex % 3;
            const targetInput = inputs[index];
            if (!targetInput) return;
            const val = this.gapValue * multiplier;
            setInputValue(targetInput, val);
            this.showToast(panel, t('msg_applied_axis').replace('{axis}', axisNames[index]).replace('{val}', val));
            this.lastAxisIndex = index;
            this.lastAxisMultiplier = multiplier;
            this.gapCycleIndex++;
        },

        applyGapToLastAxis: function(panel, dialog) {
            const inputs = dialog.querySelectorAll('input[type="text"]');
            const axisNames = ['X', 'Y', 'Z'];
            const targetInput = inputs[this.lastAxisIndex];
            if (!targetInput) return;
            const val = this.gapValue * this.lastAxisMultiplier;
            setInputValue(targetInput, val);
            this.showToast(panel, t('msg_applied_last').replace('{axis}', axisNames[this.lastAxisIndex]).replace('{val}', val));
        },

        /**
         * Extracts X, Y, Z coordinates from the DOM section.
         * @param {HTMLElement} section 
         * @returns {{x: number, y: number, z: number}}
         */
        _extractCoordinates: function(section) {
            let x = 0, y = 0, z = 0;
            const pills = section.querySelectorAll('.bg-black-100-alpha');
            
            pills.forEach(pill => {
                const path = pill.querySelector('svg path');
                const d = path ? path.getAttribute('d') : null;
                const text = pill.innerText.trim();
                const val = this.parseNumeric(text);
                
                if (isNaN(val)) return;
                
                if (d) {
                    if (d.includes("M7.38683 8.23467")) x = val;
                    else if (d.includes("M8.60891 8.22891")) y = val;
                    else if (d.includes("M7.99992 1.25")) z = val;
                }
            });
            
            // Fallback if icons not found but we have 3 pills (assuming XYZ order)
            if (x === 0 && y === 0 && z === 0 && pills.length === 3) {
                 const getVal = (p) => {
                     const v = this.parseNumeric(p.innerText.trim());
                     return isNaN(v) ? 0 : v;
                 };
                 x = getVal(pills[0]);
                 y = getVal(pills[1]);
                 z = getVal(pills[2]);
            }

            return { x, y, z };
        },

        /**
         * Applies the extracted coordinates to the active Move dialog inputs.
         * @param {HTMLElement} dialog 
         * @param {{x: number, y: number, z: number}} coords 
         */
        _applyToMoveDialog: function(dialog, coords) {
            const inputs = dialog.querySelectorAll('input[type="text"]');
            if (inputs.length < 3) return;

            setInputValue(inputs[0], -coords.x);
            setInputValue(inputs[1], -coords.y);
            setInputValue(inputs[2], -coords.z);

            this.showToast(this.findPanel(), t('msg_pos_reset'));
        },

        /**
         * Starts the Move tool through the PCMC command bridge.
         * @returns {boolean} false when the bridge is unavailable.
         */
        _startMoveCommand: function() {
            const commands = window.PCMC_Commands;
            if (!commands || typeof commands.execute !== 'function') return false;
            commands.execute('command:move');
            return true;
        },

        /**
         * Moves the selection back to (0, 0, 0): starts Move when needed and enters the negated position.
         * @param {HTMLElement} section
         */
        applyResetPosition: async function(section) {
            const coords = this._extractCoordinates(section);
            const dialog = await this.ensureMoveDialog();
            if (!dialog) {
                this.showToast(this.findPanel(), t('msg_move_inactive'));
                return;
            }
            this._applyToMoveDialog(dialog, coords);
        },

        consumeAutoPaste: function(input) {
            if (this.autoCopyType === 'Off' || this.lastCopiedValue === null) return;
            if (input.disabled || input.readOnly || input.dataset.pcmcFilletLimit === 'true') return;
            const memLimit = computeFilletMemoryLimit(this.filletMemory);
            if (memLimit !== null && memLimit > 0) {
                const owningDialog = findOwningDialog(input);
                if (input.dataset.pcmcFilletDistance === 'true' && owningDialog && owningDialog.dataset.limitedConicActive === 'true') {
                    return;
                }
            }

            // Paste value
            input.value = this.lastCopiedValue;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            input.select();
            
            this.showToast(this.findPanel(), t('msg_auto_pasted').replace('{val}', this.lastCopiedValue));

            // Reset AutoCopy to Off (Unless in Manual Lock Mode) without wiping lastCopiedValue
            if (this.lockMode !== 2) {
                const preservedValue = this.lastCopiedValue;
                this.autoCopyType = 'Off';
                
                // Update UI
                const panel = this.findPanel();
                if (panel) {
                    const select = panel.querySelector('.autocopy-switcher');
                    if (select) {
                        select.value = 'Off';
                        select.dispatchEvent(new Event('change', { bubbles: true }));
                        this.lastCopiedValue = preservedValue;
                    } else {
                        this.isLocked = false;
                        this.updateLockUI(panel);
                    }
                }
            }
        }
    };

    function processDialog(customDialogEl) {
        if (!customDialogEl.isConnected) return;
        const contentContainer = customDialogEl.querySelector(CONTENT_CONTAINER_SELECTOR);
        if (contentContainer) {
            enhanceInputsInDialog(contentContainer, customDialogEl);
            return;
        }
        const observer = new MutationObserver(() => {
            const delayedContent = customDialogEl.querySelector(CONTENT_CONTAINER_SELECTOR);
            if (!delayedContent) return;
            observer.disconnect();
            enhanceInputsInDialog(delayedContent, customDialogEl);
        });
        observer.observe(customDialogEl, { childList: true, subtree: true });
        setTimeout(() => observer.disconnect(), 3000);
    }

    const WHEEL_INPUT_SELECTOR = 'input[type="text"], input[type="number"]';
    // Our own overlays and Selection panel controls; reacting to them made every keypress re-scan the panel.
    const OWN_UI_SELECTOR = '.mod-container, .controls-container, .xyz-btn-container, #enhancer-toast, .enhancer-menu, .history-menu, .pcmc-fillet-limit-col, .pcmc-lim-conic-btn, .pcmc-pill-check, .pcmc-fillet-mem-bar';

    let selectionFrame = 0;

    /** Coalesces Selection panel passes: a batch of added nodes used to run findPanel() once per node. */
    function scheduleSelectionLog() {
        ensureEditorHooks();
        if (selectionFrame) return;
        selectionFrame = requestAnimationFrame(() => {
            selectionFrame = 0;
            SelectionDebugger.log();
        });
    }

    function maybeEnhanceSpanInput(container) {
        if (container.querySelector('span.peer') && container.querySelectorAll('button').length >= 2) enhanceSpanInput(container);
    }

    function enhanceStaticControls(root) {
        forEachMatch(root, WHEEL_INPUT_SELECTOR, addWheelListener);
        forEachMatch(root, 'div.flex.flex-row.items-center', maybeEnhanceSpanInput);
        forEachMatch(root, 'div.inline-flex.items-center', enhanceCombScale);
    }

    /** True for command-log or nodes inside it: the only place nested dialogs need a subtree walk. */
    const isCommandLogArea = (el) => !!el && el.nodeType === 1 && (el.tagName === 'COMMAND-LOG' || !!el.closest('command-log'));

    /** Dialogs carried by an added/removed node; subtree walks are limited to command-log (the walk is costly on body). */
    function dialogsInNode(node, parent) {
        if (isDialogElement(node)) return [node];
        return isCommandLogArea(node) || isCommandLogArea(parent) ? collectDialogs(node) : [];
    }

    function handleAddedNode(node) {
        if (node.nodeType !== 1 || node.closest(OWN_UI_SELECTOR)) return;
        if (isDialogElement(node)) {
            if (isFilletDialog(node)) markFilletDialogOpened();
            setTimeout(() => processDialog(node), DIALOG_ATTACH_DELAY_MS);
        } else if (dialogsInNode(node).some(isFilletDialog)) {
            markFilletDialogOpened();
        }
        scheduleSelectionLog();
        enhanceStaticControls(node);
    }

    function handleRemovedNode(node, parent) {
        if (node.nodeType !== 1) return;
        dialogsInNode(node, parent).forEach(dlg => {
            disconnectDialogObserver(dlg);
            if (isFilletDialog(dlg)) markFilletDialogClosed();
        });
    }

    function initModObserver() {
        const observer = new MutationObserver((mutations) => {
            mutations.forEach(mutation => {
                mutation.addedNodes.forEach(handleAddedNode);
                mutation.removedNodes.forEach(node => handleRemovedNode(node, mutation.target));
            });
        });
        observer.observe(document.body, { childList: true, subtree: true });
        disposers.push(() => {
            observer.disconnect();
            if (selectionFrame) cancelAnimationFrame(selectionFrame);
            selectionFrame = 0;
            dialogObservers.forEach(o => o.disconnect());
            dialogObservers.clear();
        });
        enhanceStaticControls(document.body);
        console.log(`%c[PCMC] %cInput_Enhancer v${MOD_VERSION} initialized.`, 'color: #00ccca; font-weight: bold;', 'color: white;');
    }

    // Order matters: the first matching profile wins (Ctrl+Shift is a fixed 45 degree step, not a digit).
    const MODIFIER_PROFILES = [
        { test: m => m.ctrlKey && m.shiftKey && !m.altKey, indicator: '45°', highlight: null },
        { test: m => m.ctrlKey && m.shiftKey && m.altKey, indicator: '×.0001', highlight: { part: 'decimal', index: 3, cls: 'highlight-digit' } },
        { test: m => m.shiftKey && m.altKey, indicator: '×.001', highlight: { part: 'decimal', index: 2, cls: 'highlight-digit' } },
        { test: m => m.ctrlKey && m.altKey, indicator: '5°', highlight: null },
        { test: m => m.ctrlKey, indicator: '×10', highlight: { part: 'integer', index: 1, cls: 'highlight-digit-ctrl' } },
        { test: m => m.shiftKey, indicator: '×1', highlight: { part: 'integer', index: 0, cls: 'highlight-digit' } },
        { test: m => m.altKey, indicator: '×.01', highlight: { part: 'decimal', index: 1, cls: 'highlight-digit' } },
        { test: () => true, indicator: '×0.1', highlight: { part: 'decimal', index: 0, cls: 'highlight-digit' } }
    ];

    function normalizeDisplayValue(value) {
        const str = String(value);
        const asNumber = parseNumber(str);
        return !isNaN(asNumber) && str.toLowerCase().includes('e') ? toNonScientific(asNumber) : str;
    }

    function isNonNumericValue(numericPart, suffixPart) {
        const parsable = numericPart.replace(',', '.');
        const trimmed = parsable.trim();
        return (isNaN(parseFloat(parsable)) && trimmed !== '' && trimmed !== '-') || (numericPart.trim() === '' && suffixPart.trim() !== '');
    }

    function buildIntegerSegments(integerPart, decimalPart, separator, hasSeparator, { index, cls }) {
        const absLength = integerPart.startsWith('-') ? integerPart.length - 1 : integerPart.length;
        if (absLength <= index) return null;
        const start = integerPart.length - 1 - index;
        const segments = [
            { text: integerPart.substring(0, start) },
            { text: integerPart.substring(start, start + 1), cls },
            { text: integerPart.substring(start + 1) }
        ];
        if (hasSeparator) segments.push({ text: separator + decimalPart });
        return { segments, highlighted: true };
    }

    function buildDecimalSegments(integerPart, decimalPart, separator, { index, cls }) {
        if (decimalPart.length <= index) return null;
        return {
            highlighted: true,
            segments: [
                { text: integerPart + separator },
                { text: decimalPart.substring(0, index) },
                { text: decimalPart.substring(index, index + 1), cls },
                { text: decimalPart.substring(index + 1) }
            ]
        };
    }

    /** @returns {{segments: Array<{text: string, cls?: string}>, highlighted: boolean}} */
    function buildNumericSegments(numericPart, highlight) {
        const plain = { segments: [{ text: numericPart }], highlighted: false };
        if (!highlight) return plain;
        const separator = numericPart.includes(',') ? ',' : '.';
        const [integerPart, decimalPart = ''] = numericPart.split(separator);
        const built = highlight.part === 'integer'
            ? buildIntegerSegments(integerPart, decimalPart, separator, numericPart.includes(separator), highlight)
            : buildDecimalSegments(integerPart, decimalPart, separator, highlight);
        return built || plain;
    }

    /**
     * Renders the overlay of one field: the digit that the wheel or arrows will change is highlighted,
     * otherwise the step is shown in the indicator below the field.
     */
    function updateHighlight(input, display, indicator, mods) {
        const value = normalizeDisplayValue(input.value);
        const match = value.match(/^(-?[\d,.]*)(.*)/s);
        const numericPart = match ? match[1] : value;
        const suffixPart = match ? match[2] : '';

        if (input.disabled || isNonNumericValue(numericPart, suffixPart)) {
            renderPlain(display, value);
            setOpacity(indicator, '0');
            return;
        }

        const profile = MODIFIER_PROFILES.find(p => p.test(mods));
        const { segments, highlighted } = buildNumericSegments(numericPart, profile.highlight);
        const suffix = suffixPart.trim();
        renderSegments(display, suffix ? [...segments, { text: '\u00a0' + suffix }] : segments);
        setTextIfChanged(indicator, profile.indicator);
        setOpacity(indicator, highlighted ? '0' : '');
    }

    const DIVIDE_LABELS = [
        [m => m.shiftKey && m.altKey, '.00'],
        [m => m.ctrlKey && m.altKey, 'π'],
        [m => m.ctrlKey && m.shiftKey, '=1'],
        [m => m.shiftKey, '*2'],
        [m => m.altKey, '-1'],
        [m => m.ctrlKey, '*0']
    ];

    const divideLabelFor = (mods) => (DIVIDE_LABELS.find(([test]) => test(mods)) || [null, '/2'])[1];

    /** Key repeats while a modifier is held keep the hovered field in sync; unchanged nodes are not touched. */
    function initGlobalKeyListeners() {
        const updateEnhancedInputs = (e) => {
            lastKeyEvent = { ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey };
            const label = divideLabelFor(lastKeyEvent);
            document.querySelectorAll('.divide-button').forEach(btn => setTextIfChanged(btn, label));
            document.querySelectorAll('.comb-math-btn').forEach(btn => setTextIfChanged(btn, e.shiftKey ? '*2' : '/2'));
            document.querySelectorAll('.mod-container').forEach(container => refreshContainer(container, lastKeyEvent));
        };
        listen(window, 'keydown', updateEnhancedInputs);
        listen(window, 'keyup', updateEnhancedInputs);
    }

    function initHoverCopyListener() {
        listen(window, 'keydown', async (e) => {
            if ((e.ctrlKey || e.metaKey) && e.code === 'KeyC' && !e.shiftKey && !e.altKey) {
                const hoverEl = document.querySelector('.enhanced-input-wrapper:hover input, input:hover');
                // Only act if the hovered element is NOT the active element (standard copy handles active)
                if (hoverEl && hoverEl !== document.activeElement && (hoverEl.tagName === 'INPUT' || hoverEl.tagName === 'TEXTAREA')) {
                    const val = hoverEl.value;
                    if (val) {
                        try {
                            await navigator.clipboard.writeText(val);
                            const panel = SelectionDebugger.findPanel(); 
                            if (panel) SelectionDebugger.showToast(panel, t('msg_copy_hover').replace('{val}', val));
                        } catch (err) { console.error(err); }
                    }
                }
            }
        }, true);
    }

        /**
         * Checks if the active element is an input field.
         * @returns {boolean} True if an input field is focused.
         */
        function isInputFocused() {
            const active = document.activeElement;
            return active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);
        }

        /**
         * Updates the value of the input, dispatches events to update the 3D viewport live,
         * and focuses/selects the input field to prevent mouse hover from overwriting it.
         * Keeps the tool/dialog active and open.
         * @param {HTMLElement} input The input element.
         * @param {string} value The value to apply.
         */
        function updateInputValueAndFocus(input, value) {
            input.value = value;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            
            try {
                input.focus();
                input.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
                input.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
                input.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
                input.select();
            } catch(e) {}
        }

        /**
         * Forces a value into the input and commits the state by firing Enter, blurring,
         * and clicking the center of the viewport to exit the interactive scaling/move tool state.
         * @param {HTMLElement} input The input element.
         * @param {string} value The value to apply.
         */
        function forceCommitInputValue(input, value) {
            input.value = value;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.dispatchEvent(new Event('change', { bubbles: true }));
            
            const enterEvent = { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true, cancelable: true };
            input.dispatchEvent(new KeyboardEvent('keydown', enterEvent));
            input.dispatchEvent(new KeyboardEvent('keyup', enterEvent));
            window.dispatchEvent(new KeyboardEvent('keydown', enterEvent));

            if (document.activeElement) document.activeElement.blur();
            
            try {
                const cx = window.innerWidth / 2;
                const cy = window.innerHeight / 2;
                const centerEl = document.elementFromPoint(cx, cy) || document.body;
                centerEl.dispatchEvent(new MouseEvent('click', { view: window, bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
            } catch (err) {}
        }

        function invertInputValue(input) {
            const val = input.value.trim();
            if (!val) return null;
            const match = val.match(/^([+-]?\d+(?:[\.,]\d+)?)(.*)$/);
            if (match) {
                const originalNumStr = match[1];
                const rest = match[2];
                const hasComma = originalNumStr.includes(',');
                const num = parseFloat(originalNumStr.replace(',', '.'));
                if (isNaN(num)) return null;
                const invertedNum = num * -1;
                let newNumStr = (invertedNum === 0) ? '0' : String(invertedNum);
                if (hasComma) {
                    newNumStr = newNumStr.replace('.', ',');
                }
                return newNumStr + rest;
            }
            return null;
        }

        function handleDoubleTapAxis(axisCode, shiftKey, dialogOverride) {
            const dialog = dialogOverride || getActiveCommandDialog();
            if (!dialog) return false;

            const isScale = dialog.tagName.includes('SCALE');
            const isMove = dialog.tagName.includes('MOVE');
            const isRotate = dialog.tagName.includes('ROTATE');
            
            if (!isScale && !isMove && !isRotate) return false;

            const inputs = Array.from(dialog.querySelectorAll('input[type="text"]:not([disabled]), input[type="number"]:not([disabled])'));
            if (inputs.length < 3) return false;

            const axisMap = { 'KeyX': 0, 'KeyY': 1, 'KeyZ': 2 };

            if (isRotate) {
                if (inputs.length < 4) return false;
                const angleInput = inputs[0];
                const vectorInputs = [inputs[1], inputs[2], inputs[3]];
                
                const targetVectorIdx = axisMap[axisCode];
                
                // If vector fields are empty or all 0, populate with default unit vector
                const isVectorEmpty = vectorInputs.every(inp => {
                    const val = inp.value.trim();
                    if (!val) return true;
                    const num = parseFloat(val.replace(',', '.'));
                    return isNaN(num) || num === 0;
                });
                
                if (isVectorEmpty && targetVectorIdx !== undefined) {
                    vectorInputs.forEach((inp, idx) => {
                        const targetVal = (idx === targetVectorIdx) ? '1' : '0';
                        inp.value = targetVal;
                        inp.dispatchEvent(new Event('input', { bubbles: true }));
                        inp.dispatchEvent(new Event('change', { bubbles: true }));
                    });
                }

                const targetAngle = shiftKey ? '45' : '90';
                if (shiftKey) {
                    updateInputValueAndFocus(angleInput, targetAngle);
                } else {
                    forceCommitInputValue(angleInput, targetAngle);
                }

                if (typeof SelectionDebugger !== 'undefined') {
                    const panel = SelectionDebugger.findPanel() || dialog;
                    const msgKey = shiftKey ? 'msg_rotate_45' : 'msg_rotate_90';
                    SelectionDebugger.showToast(panel, t(msgKey).replace('{axis}', axisCode.replace('Key', '')));
                }
                return true;
            }

            const targetInput = inputs[axisMap[axisCode]];
            if (!targetInput) return false;

            if (shiftKey) {
                const invertedVal = invertInputValue(targetInput);
                if (invertedVal === null) return false;
                
                updateInputValueAndFocus(targetInput, invertedVal);
                
                if (typeof SelectionDebugger !== 'undefined') {
                    const panel = SelectionDebugger.findPanel() || dialog;
                    SelectionDebugger.showToast(panel, t('msg_axis_inverted').replace('{axis}', axisCode.replace('Key', '')));
                }
                return true;
            } else {
                if (!isScale) return false;
                
                forceCommitInputValue(targetInput, '0');
                
                if (typeof SelectionDebugger !== 'undefined') {
                    const panel = SelectionDebugger.findPanel() || dialog;
                    SelectionDebugger.showToast(panel, t('msg_axis_zero').replace('{axis}', axisCode.replace('Key', '')));
                }
                return true;
            }
        }

        function initScaleZeroListener() {
            let lastKey = '';
            let lastTime = 0;
            let clearTimer = null;
            let savedDialog = null;
            let savedInput = null;
            let savedInputValue = null;
            const TIMEOUT = 300;

            const RELEVANT_DIALOGS = ['SCALE', 'MOVE', 'ROTATE'];

            const isRelevantDialog = (dialog) =>
                dialog && RELEVANT_DIALOGS.some(d => dialog.tagName.includes(d));

            const resetState = () => {
                lastKey = '';
                savedDialog = null;
                savedInput = null;
                savedInputValue = null;
                clearTimeout(clearTimer);
            };

            listen(window, 'keydown', (e) => {
                if (!e.isTrusted || e.repeat) return;

                if (!['KeyX', 'KeyY', 'KeyZ'].includes(e.code)) {
                    resetState();
                    return;
                }

                const now = Date.now();
                const isDoubleTap = (e.code === lastKey && (now - lastTime < TIMEOUT));

                if (isDoubleTap) {
                    const dialog = savedDialog || getActiveCommandDialog();
                    if (!isRelevantDialog(dialog)) {
                        resetState();
                        return;
                    }

                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();

                    // Restore input value if a character was typed on first press
                    if (savedInput && savedInputValue !== null && savedInput.isConnected) {
                        savedInput.value = savedInputValue;
                        savedInput.dispatchEvent(new Event('input', { bubbles: true }));
                    }

                    // Delay for DOM stabilization after first keypress
                    requestAnimationFrame(() => {
                        handleDoubleTapAxis(e.code, e.shiftKey, dialog);
                    });

                    resetState();
                    return;
                }

                // First press — save context for potential double-tap
                const dialog = getActiveCommandDialog();
                savedDialog = isRelevantDialog(dialog) ? dialog : null;

                // Save focused input to restore value if double-tap occurs
                const active = document.activeElement;
                if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
                    savedInput = active;
                    savedInputValue = active.value;
                } else {
                    savedInput = null;
                    savedInputValue = null;
                }

                lastKey = e.code;
                lastTime = now;
                clearTimeout(clearTimer);
                clearTimer = setTimeout(resetState, TIMEOUT);
            }, true);
        }

    /** Tab focuses the first dialog field. Tied to Auto-Copy on purpose: with "No Copy" native Tab is kept. */
    function restoreTabFocus() {
        listen(window, 'keydown', (e) => {
            if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
                if (SelectionDebugger.autoCopyType === 'Off') return;

                if (isTabBlacklisted()) return;

                const active = document.activeElement;
                const isInput = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);

                if (!isInput) {
                    const activeDialog = getActiveCommandDialog();
                    if (activeDialog) {
                        const firstInput = activeDialog.querySelector('input[type="text"]:not([disabled]), input[type="number"]:not([disabled])');
                        if (firstInput) {
                            e.preventDefault();
                            e.stopPropagation();
                            firstInput.focus();
                            firstInput.select();
                        }
                    }
                }
            }
        }, true);
    }

    const POLL_INTERVAL_MS = 50;

    function applyDisabledState(input, wrapper, disabledChanged) {
        wrapper.classList.toggle('disabled', input.disabled);
        if (!disabledChanged) return;
        // Disabled inputs use another native color; read it with the transparent override removed.
        clearNativeTextColor(input);
        const color = window.getComputedStyle(input).color;
        if (!isCompactLayout()) setNativeTextColor(input, 'transparent');
        if (color && color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') wrapper.style.setProperty('--dynamic-color', color);
    }

    /** React can change value or disabled as a property without a DOM mutation, so the fields are polled. */
    function pollInput(input) {
        if (!input.isConnected) return;
        const disabledChanged = (input.dataset.lastDisabled === 'true') !== input.disabled;
        const container = input.closest('.mod-container');
        if (disabledChanged) {
            input.dataset.lastDisabled = String(input.disabled);
            const wrapper = container && container.querySelector('.enhanced-input-wrapper');
            if (wrapper) applyDisabledState(input, wrapper, true);
        }
        if (input.dataset.pcmcFilletDistance === 'true') {
            if (disabledChanged) syncLimitRowMode(findOwningDialog(input));
            const limit = resolveInputLimit(input);
            const isFocusedTyping = document.activeElement === input && !filletDrag.active && !isViewportPointerDown;
            if (!isFocusedTyping && !isNaN(limit) && clampFilletDistanceInput(input, limit)) {
                if (container && disabledChanged) refreshContainer(container, lastKeyEvent);
                return;
            }
        }
        const valueChanged = input.value !== (input.dataset.lastPolledValue || '');
        if (!valueChanged && !disabledChanged) return;
        input.dataset.lastPolledValue = input.value;
        input.dataset.lastDisabled = String(input.disabled);

        if (!container) return;
        const wrapper = container.querySelector('.enhanced-input-wrapper');
        if (wrapper) applyDisabledState(input, wrapper, disabledChanged);
        refreshContainer(container, lastKeyEvent);
    }

    function initPollingUpdater() {
        const timer = setInterval(() => {
            document.querySelectorAll('.mod-container input[data-wheel-enhanced="true"]').forEach(pollInput);
        }, POLL_INTERVAL_MS);
        disposers.push(() => clearInterval(timer));
    }

    function closeCustomSelectsOnOutsideClick(e) {
        if (e.target.closest('.pcmc-custom-select-dropdown') || e.target.closest('.pcmc-custom-select-wrapper')) return;
        document.querySelectorAll('.pcmc-select').forEach(s => {
            if (s._pcmc_dropdown_close) s._pcmc_dropdown_close();
        });
    }

    function start() {
        loadTranslations();
        addCustomStyles();
        initGlobalKeyListeners();
        initHoverCopyListener();
        initScaleZeroListener();
        initFilletCommitWatcher();
        initFilletDragListeners();
        restoreTabFocus();
        initPollingUpdater();
        initModObserver();
        listen(window, 'pointerdown', closeCustomSelectsOnOutsideClick, true);
        listen(window, 'beforeunload', flushConfig);
    }

    /**
     * Removes the Fillet Limit row, the memory card and pill marks, and restores native Distance value setters.
     * Wrapped factories become inert once no Limit input exists (readFilletLimit returns NaN).
     */
    function removeFilletUi() {
        document.querySelectorAll('.pcmc-fillet-limit-col, .pcmc-fillet-mem-bar, .pcmc-pill-check').forEach(el => el.remove());
        document.querySelectorAll('.pcmc-pill-memorized').forEach(el => el.classList.remove('pcmc-pill-memorized'));
        document.querySelectorAll('input[data-pcmc-value-guarded="true"]').forEach(inp => {
            delete inp.value;
            delete inp.dataset.pcmcValueGuarded;
        });
        document.querySelectorAll('[data-limited-conic-active]').forEach(el => { delete el.dataset.limitedConicActive; });
        currentFilletDialog = null;
    }

    /**
     * Stops every global listener, the poller and the observers; used by hot reload.
     * Fields that are already enhanced keep their own listeners and are skipped by the next instance.
     */
    function dispose() {
        flushConfig();
        removeFilletUi();
        disposers.splice(0).reverse().forEach(fn => {
            try { fn(); } catch (e) { console.warn(LOG_PREFIX, 'Dispose step failed', e); }
        });
        if (window[GLOBAL_KEY] && window[GLOBAL_KEY].dispose === dispose) delete window[GLOBAL_KEY];
    }

    window[GLOBAL_KEY] = { version: MOD_VERSION, dispose };

    if (document.readyState === 'loading') listen(document, 'DOMContentLoaded', start, { once: true });
    else start();
})();