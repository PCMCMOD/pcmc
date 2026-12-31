/**
 * PCMC Edges Selector Mod
 * Allows selection of edges by length thresholds, exact lengths, shortest length, or split points.
 *
 * @version 1.0.2
 * @data-map
 * - localStorage['pcmc_edges_selector_unit']: Active display unit ('mm' | 'cm' | 'm' | 'in').
 * - localStorage['pcmc_edges_selector_auto_delete']: Boolean flag ('true' | 'false') for auto-dissolve on Apply.
 *   Automatically migrates legacy key localStorage['pcmc_auto_delete_selection'] when present.
 */
;(function () {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    const fs = api.fs;
    const path = api.path;

    const MOD_NAME = 'PCMC_EdgesSelector';
    const MOD_VERSION = '1.0.2';
    const COMMAND_ID = 'command:pcmc-mod:edges-selector';
    const CLEANUP_KEY = '__pcmc_edges_selector_cleanup';
    const OVERLAY_CHANNEL = 'pcmc_split_points';

    const STORAGE_KEY_UNIT = 'pcmc_edges_selector_unit';
    const STORAGE_KEY_AUTO_DELETE = 'pcmc_edges_selector_auto_delete';
    const LEGACY_KEY_AUTO_DELETE = 'pcmc_auto_delete_selection';

    const LANG_CODE_RE = /^[a-z]{2}(-[a-z]{2})?$/i;
    const MASS_BATCH_SIZE = 16;

    const UNIT_FACTORS = {
        mm: 0.001,
        cm: 0.01,
        m: 1.0,
        in: 0.0254
    };

    const UNIT_INPUT_SELECTORS = [
        '.pcmc-threshold-input',
        '.pcmc-target-input',
        '.pcmc-tolerance-input'
    ];

    const ACTIVE_UNIT_CLASSES = ['border-none', 'text-black-300-alpha', 'bg-black-600', 'group-hover/wrapper:bg-black-600'];
    const INACTIVE_UNIT_CLASSES = ['bg-transparent', 'text-black-400-alpha', 'group-hover/wrapper:bg-black-50-alpha'];

    const TEMPLATE_KEYS = [
        'lbl_title', 'btn_cancel', 'btn_ok', 'lbl_by_threshold',
        'btn_select_threshold', 'lbl_by_target', 'btn_select_target_len',
        'lbl_quick_tools', 'btn_select_shortest', 'btn_select_splits',
        'lbl_auto_delete', 'title_target_length', 'title_tolerance'
    ];

    const ACTION_BUTTON_SELECTORS = [
        '.pcmc-select-threshold-btn',
        '.pcmc-select-target-btn',
        '.pcmc-select-shortest-btn',
        '.pcmc-select-splits-btn'
    ];

    const langData = {
        mod_title: 'Edges Selector',
        lbl_title: 'Edges Selector',
        btn_cancel: 'Cancel',
        btn_ok: 'Apply',
        lbl_by_threshold: 'BY LENGTH THRESHOLD (≤)',
        lbl_threshold_unit: 'Threshold ({unit}):',
        btn_select_threshold: 'Select edges ≤ threshold',
        lbl_by_target: 'BY TARGET LENGTH (EXACT)',
        lbl_length_tolerance_unit: 'Length / Tolerance ({unit}):',
        btn_select_target_len: 'Select target length',
        lbl_quick_tools: 'QUICK TOOLS',
        btn_select_shortest: 'Shortest',
        btn_select_splits: 'Split points & edges',
        title_target_length: 'Target length',
        title_tolerance: 'Tolerance',
        err_editor_missing: 'PCMC Editor module is required!',
        err_splits_unsupported: 'findSplitPoints method not supported!',
        err_invalid_number: 'Enter a valid non-negative number!',
        msg_busy: 'Wait for the current calculation to finish',
        err_select_body_edges: 'Select a body or its edges first!',
        err_no_edges: 'The body has no edges!',
        msg_calculating: 'Calculating edge lengths...',
        err_no_edges_threshold: 'No edges ≤ {val} {unit} found!',
        msg_selected_edges: 'Selected edges: {val}',
        err_kernel: 'Kernel error!',
        err_no_edges_target: 'No edges with length {val} ± {tolerance} {unit} found!',
        err_select_solid_sheet: 'Select a Solid/Sheet body or edge!',
        msg_finding_shortest: 'Finding shortest edge...',
        msg_found_shortest: 'Found: ID {id} ({len} {unit})',
        err_calc: 'Calculation error!',
        err_select_body_elements: 'Select a body or its elements!',
        err_splits_not_found: 'No split points found!',
        msg_splits_found: 'Found split points: {val}. Selecting split edges: {count}',
        lbl_auto_delete: 'Auto-Delete selection'
    };

    const DEFAULT_ICON_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">
  <path d="M 7 17 L 7 7 L 17 7" stroke-width="1" stroke-dasharray="2 2" opacity="0.5" />
  <path d="M 17 7 L 17 17 L 7 17" stroke-width="1" stroke-dasharray="2 2" opacity="0.5" />
  <path d="M 4 14 L 7 17" stroke-width="1" stroke-dasharray="2 2" opacity="0.5" />
  <line x1="4" y1="4" x2="14" y2="4" stroke-width="3.5" />
  <line x1="4" y1="4" x2="4" y2="14" stroke-width="1.5" />
  <line x1="14" y1="4" x2="14" y2="14" stroke-width="3.5" />
  <line x1="4" y1="14" x2="14" y2="14" stroke-width="1.5" />
  <path d="M 4 4 L 7 7" stroke-width="1.5" />
  <path d="M 14 4 L 17 7" stroke-width="1.5" />
  <path d="M 14 14 L 17 17" stroke-width="1.5" />
  <circle cx="4" cy="4" r="1.5" fill="currentColor" stroke="none" />
  <circle cx="14" cy="4" r="1.5" fill="currentColor" stroke="none" />
  <circle cx="14" cy="14" r="1.5" fill="currentColor" stroke="none" />
</svg>`;

    const WINDOW_TEMPLATE = `
        <div class="max-h-[70vh] flex flex-col overflow-hidden">
            <div class="group rounded-lg bg-black-800-alpha p-2 contain-style transition-all w-command-dialog flex flex-col min-h-0">
                <div class="flex h-4 items-center justify-between rounded-lg bg-transparent text-black-500">
                    <span class="select-none text-overline text-black-400 line-clamp-1">
                        <div class="flex items-center">{{lbl_title}}</div>
                    </span>
                    <span class="flex items-center gap-1">
                        <button tabindex="-1" class="pcmc-collapse-btn inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 disabled:bg-transparent disabled:text-black-600 h-6 w-auto">
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" style="transition: transform 75ms ease-in-out;">
                                <path d="M8 11.0508C7.75977 11.0508 7.56055 10.957 7.36719 10.7695L2.96094 6.25781C2.81445 6.10547 2.73242 5.92383 2.73242 5.70703C2.73242 5.26758 3.08398 4.91016 3.51758 4.91016C3.74023 4.91016 3.93945 5.00391 4.09766 5.16211L8.00586 9.16992L11.9023 5.16211C12.0605 5.00391 12.2656 4.91016 12.4766 4.91016C12.916 4.91016 13.2676 5.26758 13.2676 5.70703C13.2676 5.92383 13.1914 6.10547 13.0391 6.25781L8.63281 10.7637C8.44531 10.957 8.24023 11.0508 8 11.0508Z" fill="currentColor"></path>
                            </svg>
                        </button>
                    </span>
                </div>
                <div class="pcmc-content-wrap flex min-h-0 flex-col transition-[max-height] ease-in-out max-h-[100vh] overflow-visible" style="transition-duration: 75ms;">
                    <div class="pt-2 text-black-400 flex flex-col min-h-0">
                        <div class="overflow-y-scroll overscroll-none -mr-[4px] custom-scrollbar">
                            <pcmc-edges-selector-dialog>
                                <div class="flex flex-col gap-2">
                                    <div class="flex bg-black-50-alpha rounded p-0 gap-0 w-full px-0 pcmc-unit-control mb-1">
                                        <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0">
                                            <button tabindex="-1" class="pcmc-unit-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] group-active/wrapper:bg-black-600 h-6 py-0.5 group !rounded-none px-0.5 !rounded-l text-black-400-alpha" value="mm"><span>mm</span></button>
                                        </div>
                                        <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0">
                                            <button tabindex="-1" class="pcmc-unit-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] group-active/wrapper:bg-black-600 h-6 py-0.5 group !rounded-none px-0.5 text-black-400-alpha" value="cm"><span>cm</span></button>
                                        </div>
                                        <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0">
                                            <button tabindex="-1" class="pcmc-unit-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] group-active/wrapper:bg-black-600 h-6 py-0.5 group !rounded-none px-0.5 text-black-400-alpha" value="m"><span>m</span></button>
                                        </div>
                                        <div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0">
                                            <button tabindex="-1" class="pcmc-unit-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] group-active/wrapper:bg-black-600 h-6 py-0.5 group !rounded-none px-0.5 !rounded-r text-black-400-alpha" value="in"><span>in</span></button>
                                        </div>
                                    </div>

                                    <div class="flex justify-between items-center text-black-500 text-overline pb-1"><span class="text-black-400 line-clamp-1">{{lbl_by_threshold}}</span></div>
                                    <div class="flex flex-col">
                                        <div class="flex"><span class="flex flex-1 gap-1 items-center h-6 text-black-300"><span class="pcmc-threshold-label-text">{{lbl_threshold_unit}}</span></span></div>
                                        <div class="flex flex-row gap-1 items-center w-full mt-0.5">
                                            <div class="relative flex flex-row justify-between w-20 h-6 rounded shrink-0">
                                                <input type="text" class="pcmc-threshold-input hover:bg-black-100-alpha bg-black-50-alpha disabled:bg-black-50-alpha peer flex items-center px-1.75 py-1 text-center font-medium text-black-300 placeholder:font-normal placeholder:text-black-400 focus-visible:bg-black-800-alpha focus-visible:shadow-inner-hover focus-visible:outline-none disabled:text-black-600 disabled:placeholder:text-black-600 cursor-col-resize w-full h-6 rounded" value="10.0">
                                            </div>
                                            <button tabindex="-1" class="pcmc-select-threshold-btn flex-1 justify-center inline-flex shrink-0 items-center gap-2 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha disabled:opacity-50 h-6 text-xs px-1 py-0.5 font-bold">{{btn_select_threshold}}</button>
                                        </div>
                                    </div>

                                    <div class="h-px w-full bg-black-100-alpha"></div>

                                    <div class="flex justify-between items-center text-black-500 text-overline pb-1"><span class="text-black-400 line-clamp-1">{{lbl_by_target}}</span></div>
                                    <div class="flex flex-col">
                                        <div class="flex"><span class="flex flex-1 gap-1 items-center h-6 text-black-300"><span class="pcmc-target-label-text">{{lbl_length_tolerance_unit}}</span></span></div>
                                        <div class="flex flex-row gap-1 items-center w-full mt-0.5">
                                            <div class="relative flex flex-row justify-between w-16 h-6 rounded shrink-0">
                                                <input type="text" class="pcmc-target-input hover:bg-black-100-alpha bg-black-50-alpha disabled:bg-black-50-alpha peer flex items-center px-1.75 py-1 text-center font-medium text-black-300 placeholder:font-normal placeholder:text-black-400 focus-visible:bg-black-800-alpha focus-visible:shadow-inner-hover focus-visible:outline-none disabled:text-black-600 disabled:placeholder:text-black-600 cursor-col-resize w-full h-6 rounded" value="10.0" title="{{title_target_length}}">
                                            </div>
                                            <div class="relative flex flex-row justify-between w-12 h-6 rounded shrink-0">
                                                <input type="text" class="pcmc-tolerance-input hover:bg-black-100-alpha bg-black-50-alpha disabled:bg-black-50-alpha peer flex items-center px-1.75 py-1 text-center font-medium text-black-300 placeholder:font-normal placeholder:text-black-400 focus-visible:bg-black-800-alpha focus-visible:shadow-inner-hover focus-visible:outline-none disabled:text-black-600 disabled:placeholder:text-black-600 cursor-col-resize w-full h-6 rounded" value="0.05" title="{{title_tolerance}}">
                                            </div>
                                            <button tabindex="-1" class="pcmc-select-target-btn flex-1 justify-center inline-flex shrink-0 items-center gap-2 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha disabled:opacity-50 h-6 text-xs px-1 py-0.5 font-bold">{{btn_select_target_len}}</button>
                                        </div>
                                    </div>

                                    <div class="h-px w-full bg-black-100-alpha"></div>

                                    <div class="flex justify-between items-center text-black-500 text-overline pb-1"><span class="text-black-400 line-clamp-1">{{lbl_quick_tools}}</span></div>
                                    <div class="flex flex-row gap-1 w-full mt-0.5">
                                        <button tabindex="-1" class="pcmc-select-shortest-btn flex-1 justify-center inline-flex shrink-0 items-center gap-2 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha disabled:opacity-50 h-6 text-xs px-1 py-0.5 font-bold">{{btn_select_shortest}}</button>
                                        <button tabindex="-1" class="pcmc-select-splits-btn flex-1 justify-center inline-flex shrink-0 items-center gap-2 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha disabled:opacity-50 h-6 text-xs px-1 py-0.5 font-bold">{{btn_select_splits}}</button>
                                    </div>
                                    <div class="flex items-center gap-1.5 mt-2 pb-0.5 px-0.5 w-full">
                                        <label class="inline-flex items-center w-full cursor-pointer justify-between">
                                            <span class="text-xs text-black-400 select-none font-medium">{{lbl_auto_delete}}</span>
                                            <input type="checkbox" id="pcmc-auto-delete-checkbox" class="pcmc-auto-delete-checkbox sr-only peer" tabindex="-1">
                                            <div class="relative w-8 h-4 rounded-full bg-black-100-alpha peer min-w-8 after:absolute after:start-[2px] after:top-[2px] after:h-3 after:w-3 after:rounded-full after:bg-white after:transition-transform after:content-[''] peer-checked:bg-accent-600 peer-checked:after:translate-x-4 peer-checked:after:border-white"></div>
                                        </label>
                                    </div>
                                </div>
                            </pcmc-edges-selector-dialog>
                        </div>

                        <div class="h-px w-full bg-black-100-alpha my-2"></div>
                        <div class="flex gap-1 justify-between items-center">
                            <button tabindex="-1" class="pcmc-cancel-button inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 disabled:bg-transparent disabled:text-black-600 h-6 w-auto">
                                <div class="bg-black-100-alpha min-w-5 inline-flex h-4 shrink-0 justify-center items-center gap-0.5 rounded p-1 text-black-400 align-baseline">Esc</div>
                                <span>{{btn_cancel}}</span>
                            </button>
                            <button tabindex="-1" class="pcmc-ok-button inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 disabled:bg-transparent disabled:text-black-600 h-6 w-auto">
                                <span>{{btn_ok}}</span>
                                <div class="bg-black-100-alpha min-w-5 inline-flex h-4 shrink-0 justify-center items-center gap-0.5 rounded p-1 text-black-400 align-baseline">
                                    <svg width="10" height="16" viewBox="0 0 10 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                                        <path d="M3.26615 12.1217C3.1108 12.1217 2.94543 12.0566 2.82517 11.9313L0.680401 9.81661C0.565145 9.70636 0.5 9.53097 0.5 9.3656C0.5 9.20024 0.565145 9.02986 0.680401 8.9146L2.82517 6.7999C2.94543 6.67963 3.1108 6.60948 3.26615 6.60948C3.62194 6.60948 3.85746 6.86004 3.85746 7.19578C3.85746 7.3862 3.77728 7.51649 3.66704 7.63175L2.93541 8.33832L2.36915 8.79433L3.25111 8.75424H7.81125C8.16203 8.75424 8.30234 8.61393 8.30234 8.26315V6.09333C8.30234 5.73754 8.16203 5.60224 7.81125 5.60224H5.78174C5.42595 5.60224 5.16036 5.32663 5.16036 4.98587C5.16036 4.65012 5.42595 4.37451 5.78174 4.37451H7.86637C9.00891 4.37451 9.5 4.87061 9.5 6.01315V8.34333C9.5 9.48587 9.00891 9.97696 7.86637 9.97696H3.25111L2.36915 9.93687L2.93541 10.3929L3.66704 11.1045C3.77728 11.2147 3.85746 11.35 3.85746 11.5404C3.85746 11.8762 3.62194 12.1217 3.26615 12.1217Z" fill="currentColor"></path>
                                    </svg>
                                </div>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    let mainWindowRef = null;
    let overlapObserver = null;
    let observedTarget = null;
    let overlapRafId = 0;
    let currentUnit = 'mm';
    let activeSplitState = null;
    let originalSelectionModes = null;
    let isBusy = false;

    /**
     * Safely reads a string value from window.localStorage.
     * @param {string} key
     * @returns {string|null}
     */
    function readLocalStorage(key) {
        try {
            return window.localStorage.getItem(key);
        } catch (e) {
            return null;
        }
    }

    /**
     * Safely writes a string value to window.localStorage.
     * @param {string} key
     * @param {string} value
     * @returns {void}
     */
    function writeLocalStorage(key, value) {
        try {
            window.localStorage.setItem(key, String(value));
        } catch (e) {
            // Storage may be unavailable or full in restricted environments.
        }
    }

    /**
     * Safely removes a key from window.localStorage.
     * @param {string} key
     * @returns {void}
     */
    function removeLocalStorage(key) {
        try {
            window.localStorage.removeItem(key);
        } catch (e) {
            // Ignore removal failures in restricted environments.
        }
    }

    /**
     * Loads and validates persisted display unit.
     * @returns {string}
     */
    function readStoredUnit() {
        const saved = readLocalStorage(STORAGE_KEY_UNIT);
        return (saved && Object.prototype.hasOwnProperty.call(UNIT_FACTORS, saved)) ? saved : 'mm';
    }

    /**
     * Reads auto-delete setting and migrates the legacy key once.
     * @returns {boolean}
     */
    function readAutoDeleteState() {
        const current = readLocalStorage(STORAGE_KEY_AUTO_DELETE);
        if (current !== null) return current === 'true';

        const legacy = readLocalStorage(LEGACY_KEY_AUTO_DELETE);
        if (legacy === null) return false;

        writeLocalStorage(STORAGE_KEY_AUTO_DELETE, legacy);
        removeLocalStorage(LEGACY_KEY_AUTO_DELETE);
        return legacy === 'true';
    }

    /**
     * Normalizes and validates a language tag to guard file lookup paths.
     * @param {unknown} raw
     * @returns {string}
     */
    function normalizeLangCode(raw) {
        if (typeof raw !== 'string') return 'en';
        const trimmed = raw.trim().toLowerCase();
        if (!LANG_CODE_RE.test(trimmed)) return 'en';
        return trimmed;
    }

    /**
     * Resolves active application language from storage or navigator.
     * @returns {string}
     */
    function detectLanguage() {
        const sysLang = (navigator.language || 'en').split('-')[0];
        const storageLang = api.storage && api.storage.get('language');
        let raw = null;

        if (typeof storageLang === 'string') {
            raw = storageLang;
        } else if (storageLang && typeof storageLang === 'object') {
            raw = storageLang.language || storageLang.value || storageLang.lang || null;
        }

        if (!raw) raw = readLocalStorage('pls_boot_lang') || sysLang;
        return normalizeLangCode(raw);
    }

    /**
     * Builds candidate paths for a validated localization file name.
     * @param {string} langCode
     * @returns {string[]}
     */
    function resolveTranslationCandidates(langCode) {
        const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
        if (!baseDir) return [];

        const shortCode = langCode.split('-')[0];
        const names = langCode === shortCode
            ? [`${MOD_NAME}_lang_${langCode}.json`]
            : [`${MOD_NAME}_lang_${langCode}.json`, `${MOD_NAME}_lang_${shortCode}.json`];

        const modsRoot = path.dirname(baseDir);
        const versionDirs = fs.existsSync(modsRoot)
            ? fs.readdirSync(modsRoot, { withFileTypes: true })
                .filter((d) => d.isDirectory() && /^Mods_\d/i.test(d.name))
                .map((d) => d.name)
                .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
            : [];

        const candidates = [];
        names.forEach((fileName) => {
            candidates.push(path.join(baseDir, fileName));
            candidates.push(path.join(modsRoot, 'localization', fileName));
            versionDirs.forEach((dir) => candidates.push(path.join(modsRoot, dir, 'localization', fileName)));
        });
        return candidates;
    }

    /**
     * Copies validated translation entries from the first readable candidate file.
     * @param {string[]} candidates
     * @returns {void}
     */
    function applyTranslationFile(candidates) {
        for (const filePath of candidates) {
            if (!fs.existsSync(filePath)) continue;
            const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;

            Object.keys(parsed).forEach((key) => {
                if (Object.prototype.hasOwnProperty.call(langData, key) && typeof parsed[key] === 'string') {
                    langData[key] = parsed[key];
                }
            });
            return;
        }
    }

    /**
     * Loads persisted unit and translations for the current application language.
     * @returns {void}
     */
    function loadTranslations() {
        currentUnit = readStoredUnit();
        if (!fs || !path) return;

        const currentLang = detectLanguage();
        if (currentLang === 'en') return;

        try {
            applyTranslationFile(resolveTranslationCandidates(currentLang));
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] I18N Error:`, e);
        }
    }

    /**
     * Escapes text before interpolating into HTML templates.
     * @param {unknown} value
     * @returns {string}
     */
    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /**
     * Translates a key using langData.
     * @param {string} key
     * @returns {string}
     */
    function t(key) {
        return langData[key] || key;
    }

    /**
     * Translates a key and replaces all occurrences of named placeholders.
     * @param {string} key
     * @param {Object} params
     * @returns {string}
     */
    function tFormat(key, params = {}) {
        let str = t(key);
        Object.keys(params).forEach((param) => {
            str = str.split(`{${param}}`).join(String(params[param]));
        });
        return str;
    }

    /**
     * Displays a toast notification using PCMC UI or console fallback.
     * @param {string} msg
     * @param {string} type
     * @returns {void}
     */
    function showToast(msg, type = 'info') {
        if (window.PCMC_UI && typeof window.PCMC_UI.showToast === 'function') {
            window.PCMC_UI.showToast(msg, type);
            return;
        }
        console.log(`[Edges Selector] [Toast: ${type}] ${msg}`);
    }

    /**
     * Returns PCMC_Editor bridge or notifies the user if unavailable.
     * @param {boolean} silent
     * @returns {Object|null}
     */
    function getEditorBridge(silent = false) {
        if (window.PCMC_Editor) return window.PCMC_Editor;
        if (!silent) showToast(t('err_editor_missing'), 'warning');
        return null;
    }

    /**
     * Formats numeric value with unit-appropriate decimal precision.
     * @param {number} val
     * @param {string} unit
     * @returns {string}
     */
    function formatUnitValue(val, unit) {
        if (!Number.isFinite(val)) return '0';
        const decimals = unit === 'm' ? 5 : (unit === 'in' ? 4 : 3);
        return parseFloat(val.toFixed(decimals)).toString();
    }

    /**
     * Parses a non-negative float supporting dot and comma decimal separators.
     * @param {string} raw
     * @returns {number|null}
     */
    function parseNonNegativeFloat(raw) {
        if (typeof raw !== 'string') return null;
        const clean = raw.replace(',', '.').trim();
        if (!clean) return null;
        const parsed = Number(clean);
        if (!Number.isFinite(parsed) || parsed < 0) return null;
        return parsed;
    }

    /**
     * Resets tracked split-edge selection state.
     * @returns {void}
     */
    function resetActiveSplits() {
        activeSplitState = null;
    }

    /**
     * Builds a format-independent signature of the current selection.
     * @param {Object} Bridge
     * @returns {string}
     */
    function getSelectionSignature(Bridge) {
        const selected = Bridge && typeof Bridge.getSelected === 'function' ? Bridge.getSelected() : null;
        if (!selected || !selected.ids) return '';
        return Array.from(selected.ids).map(String).sort().join('|');
    }

    /**
     * Safely clears active overlay channel used for split vertices.
     * @returns {void}
     */
    function clearSplitOverlay() {
        const Bridge = getEditorBridge(true);
        if (!Bridge || !Bridge.overlay || typeof Bridge.overlay.clearChannel !== 'function') return;
        try {
            Bridge.overlay.clearChannel(OVERLAY_CHANNEL);
        } catch (e) {
            console.error('[PCMC] Failed to clear overlay channel:', e);
        }
    }

    /**
     * Saves active selection modes before switching to edge mode.
     * @returns {void}
     */
    function saveSelectionModes() {
        try {
            const modeSet = window.PCMC_Editor && window.PCMC_Editor._editor && window.PCMC_Editor._editor.selection
                ? window.PCMC_Editor._editor.selection.mode
                : null;
            originalSelectionModes = modeSet ? Array.from(modeSet) : null;
        } catch (e) {
            originalSelectionModes = null;
        }
    }

    /**
     * Safely dispatches a Plasticity signal if present.
     * @param {Object} signals
     * @param {string} name
     * @param {...*} args
     * @returns {void}
     */
    function safeDispatch(signals, name, ...args) {
        if (!signals || !signals[name]) return;
        try {
            signals[name].dispatch(...args);
        } catch (e) {
            // Keep restoring remaining signals even if one listener throws.
        }
    }

    /**
     * Restores original selection modes captured on window open.
     * @returns {void}
     */
    function restoreSelectionModes() {
        if (!originalSelectionModes || originalSelectionModes.length === 0) return;
        try {
            const Bridge = getEditorBridge(true);
            const modeSet = Bridge && Bridge._editor && Bridge._editor.selection
                ? Bridge._editor.selection.mode
                : null;
            if (!modeSet) return;

            modeSet.clear();
            originalSelectionModes.forEach((m) => modeSet.add(m));

            const signals = Bridge._editor.signals;
            safeDispatch(signals, 'selectionChanged');
            safeDispatch(signals, 'selectionDelta');
            // Plasticity selectionModeChanged listeners call .has() / .is() on the modeSet argument.
            safeDispatch(signals, 'selectionModeChanged', modeSet);
        } catch (e) {
            console.error('[PCMC] Failed to restore selection modes:', e);
        } finally {
            originalSelectionModes = null;
        }
    }

    /**
     * Safely clears current Plasticity selection without assuming global editor shape.
     * @param {Object} Bridge
     * @returns {void}
     */
    function clearSelection(Bridge) {
        const selected = (Bridge && Bridge._editor && Bridge._editor.selection && Bridge._editor.selection.selected)
            || (window.__editor && window.__editor.selection && window.__editor.selection.selected);
        if (selected && typeof selected.removeAll === 'function') {
            selected.removeAll();
        }
        if (Bridge && Bridge.selectedViaInspector && typeof Bridge.selectedViaInspector.clear === 'function') {
            Bridge.selectedViaInspector.clear();
        }
    }

    /**
     * Checks whether a native command dialog is currently visible.
     * @returns {boolean}
     */
    function hasVisibleNativeDialog() {
        const nativeLog = document.querySelector('command-log');
        if (!nativeLog || nativeLog.offsetParent === null) return false;
        const elements = nativeLog.querySelectorAll('*');
        for (let i = 0; i < elements.length; i++) {
            if (elements[i].tagName.endsWith('-DIALOG')) return true;
        }
        return false;
    }

    /**
     * Detaches the overlap MutationObserver and cancels pending animation frames.
     * @returns {void}
     */
    function cleanupOverlapObserver() {
        if (overlapRafId) {
            cancelAnimationFrame(overlapRafId);
            overlapRafId = 0;
        }
        if (overlapObserver) {
            overlapObserver.disconnect();
            overlapObserver = null;
        }
        observedTarget = null;
    }

    /**
     * Schedules a single overlap check per animation frame.
     * @returns {void}
     */
    function scheduleOverlapCheck() {
        if (overlapRafId) return;
        overlapRafId = requestAnimationFrame(() => {
            overlapRafId = 0;
            if (!mainWindowRef) return;
            const nativeLog = document.querySelector('command-log');
            // Re-scope observer directly onto command-log once it exists in DOM.
            if (nativeLog && observedTarget !== nativeLog) {
                attachOverlapObserver(nativeLog);
            }
            if (hasVisibleNativeDialog()) closeWindow();
        });
    }

    /**
     * Attaches the overlap observer to command-log (preferred) or body shallowly.
     * @param {HTMLElement|null} nativeLog
     * @returns {void}
     */
    function attachOverlapObserver(nativeLog) {
        if (overlapObserver) overlapObserver.disconnect();
        overlapObserver = new MutationObserver(scheduleOverlapCheck);
        if (nativeLog) {
            observedTarget = nativeLog;
            overlapObserver.observe(nativeLog, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['style', 'class']
            });
            return;
        }
        observedTarget = document.body;
        overlapObserver.observe(document.body, { childList: true, subtree: false });
    }

    /**
     * Monitors native command-log visibility to auto-close this panel on overlap.
     * @returns {void}
     */
    function setupOverlapObserver() {
        attachOverlapObserver(document.querySelector('command-log'));
    }

    /**
     * Handles Escape key while the window is open.
     * @param {KeyboardEvent} e
     * @returns {void}
     */
    function handleGlobalKeyDown(e) {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        closeWindow();
    }

    /**
     * Closes the main window and releases listeners, observers, and overlay state.
     * @returns {void}
     */
    function closeWindow() {
        if (!mainWindowRef) return;
        mainWindowRef.remove();
        mainWindowRef = null;
        isBusy = false;
        resetActiveSplits();
        window.removeEventListener('keydown', handleGlobalKeyDown, true);
        cleanupOverlapObserver();
        clearSplitOverlay();
        restoreSelectionModes();
    }

    /**
     * Adds version IDs from a mesh collection into target set.
     * @param {Iterable|null} items
     * @param {Set<number>} ids
     * @returns {void}
     */
    function collectMeshVersionIds(items, ids) {
        if (!items) return;
        for (const item of items) {
            if (item && item.userData && item.userData.versionId !== undefined) {
                ids.add(item.userData.versionId);
            }
        }
    }

    /**
     * Extracts unique version IDs from current Plasticity selection.
     * @param {Object} selected
     * @returns {number[]}
     */
    function getVersionIdsFromSelection(selected) {
        const ids = new Set();
        if (!selected) return [];
        collectMeshVersionIds(selected.solids, ids);
        collectMeshVersionIds(selected.sheets, ids);
        if (!selected.ids) return Array.from(ids);

        for (const id of selected.ids) {
            if (id.startsWith('4:') || id.startsWith('5:')) continue;
            const parts = id.split(':');
            if (parts.length < 2) continue;
            const match = parts[1].match(/^(\d+)/);
            if (match) ids.add(parseInt(match[1], 10));
        }
        return Array.from(ids);
    }

    /**
     * Resolves active body version ID and its edges from current selection.
     * @param {Object} Bridge
     * @param {string} emptySelectionKey
     * @returns {{ versionId: number, edges: Object[] }|null}
     */
    function getActiveBodyEdges(Bridge, emptySelectionKey) {
        const selected = Bridge.getSelected();
        const ids = getVersionIdsFromSelection(selected);
        if (ids.length === 0) {
            showToast(t(emptySelectionKey), 'warning');
            return null;
        }
        const versionId = ids[0];
        const item = Bridge.lookupItem(versionId);
        if (!item || !item.model) return null;

        const edges = Bridge.safeGetEdges(item.model);
        if (!edges || edges.length === 0) {
            showToast(t('err_no_edges'), 'warning');
            return null;
        }
        return { versionId, edges };
    }

    /**
     * Temporarily suspends PCMC Editor panel listener during bulk selection updates.
     * @param {Object} Bridge
     * @param {Function} callback
     * @returns {Promise<void>}
     */
    async function suspendSelectionListener(Bridge, callback) {
        const listener = window.__pcmc_panel_listener;
        if (listener && Bridge && typeof Bridge.offSignal === 'function') {
            try { Bridge.offSignal('selectionChanged', listener); } catch (e) {}
        }
        try {
            await callback();
        } finally {
            if (listener && Bridge && typeof Bridge.onSelectionChanged === 'function') {
                try { Bridge.onSelectionChanged(listener); } catch (e) {}
                try { listener(); } catch (e) {}
            }
        }
    }

    /**
     * Measures edge lengths in bounded parallel batches to avoid stalling on large bodies.
     * @param {Object} Bridge
     * @param {Object[]} edges
     * @returns {Promise<Array<{ id: number, length: number }>>}
     */
    async function measureEdgeLengths(Bridge, edges) {
        const results = [];
        for (let i = 0; i < edges.length; i += MASS_BATCH_SIZE) {
            const slice = edges.slice(i, i + MASS_BATCH_SIZE);
            const batch = await Promise.all(slice.map(async (edge) => {
                const edgeId = edge.Id();
                const mass = await Bridge.evalMass([edgeId]);
                return { id: edgeId, length: mass.amountSum };
            }));
            for (let j = 0; j < batch.length; j++) results.push(batch[j]);
        }
        return results;
    }

    /**
     * Selects the specified edges using batch API when available.
     * @param {Object} Bridge
     * @param {number} versionId
     * @param {number[]} edgeIds
     * @returns {Promise<void>}
     */
    async function applyEdgeSelection(Bridge, versionId, edgeIds) {
        if (!Bridge || edgeIds.length === 0) return;
        Bridge.setSelectionMode('selection:mode:set:edge');

        if (typeof Bridge.selectSubGeometryBatch === 'function') {
            const targets = edgeIds.map((entityId) => ({
                type: 'edge',
                bodyVersionId: versionId,
                entityId
            }));
            await Bridge.selectSubGeometryBatch(targets, false);
            return;
        }

        clearSelection(Bridge);
        for (let j = 0; j < edgeIds.length; j++) {
            await Bridge.selectSubGeometry('edge', versionId, edgeIds[j], j > 0);
        }
    }

    /**
     * Toggles disabled state on action buttons during async calculations.
     * @param {HTMLElement} logEl
     * @param {boolean} disabled
     * @returns {void}
     */
    function setActionButtonsDisabled(logEl, disabled) {
        if (!logEl) return;
        ACTION_BUTTON_SELECTORS.forEach((selector) => {
            const btn = logEl.querySelector(selector);
            if (btn) btn.disabled = disabled;
        });
    }

    /**
     * Runs an async action exclusively so overlapping clicks cannot race over selection.
     * @param {HTMLElement} logEl
     * @param {Function} fn
     * @returns {Promise<void>}
     */
    async function runExclusive(logEl, fn) {
        if (isBusy) {
            showToast(t('msg_busy'), 'info');
            return;
        }
        isBusy = true;
        setActionButtonsDisabled(logEl, true);
        try {
            await fn();
        } finally {
            isBusy = false;
            setActionButtonsDisabled(logEl, false);
        }
    }

    /**
     * Selects all edges whose length is less than or equal to the threshold.
     * @param {HTMLElement} logEl
     * @returns {Promise<void>}
     */
    async function handleSelectThreshold(logEl) {
        resetActiveSplits();
        clearSplitOverlay();
        const Bridge = getEditorBridge();
        if (!Bridge) return;

        const thresholdInput = logEl.querySelector('.pcmc-threshold-input');
        const threshold = thresholdInput ? parseNonNegativeFloat(thresholdInput.value) : null;
        if (threshold === null) return showToast(t('err_invalid_number'), 'warning');

        const active = getActiveBodyEdges(Bridge, 'err_select_body_edges');
        if (!active) return;

        const factor = UNIT_FACTORS[currentUnit] || 0.001;
        const maxLenM = threshold * factor + 1e-6;
        showToast(t('msg_calculating'), 'info');

        try {
            const edgeLengths = await measureEdgeLengths(Bridge, active.edges);
            const matchingIds = edgeLengths.filter((el) => el.length <= maxLenM).map((el) => el.id);
            if (matchingIds.length === 0) {
                return showToast(tFormat('err_no_edges_threshold', { val: threshold, unit: currentUnit }), 'warning');
            }

            await suspendSelectionListener(Bridge, async () => {
                showToast(tFormat('msg_selected_edges', { val: matchingIds.length }), 'success');
                await applyEdgeSelection(Bridge, active.versionId, matchingIds);
            });
        } catch (err) {
            console.error(err);
            showToast(t('err_kernel'), 'danger');
        }
    }

    /**
     * Selects all edges matching target length within tolerance.
     * @param {HTMLElement} logEl
     * @returns {Promise<void>}
     */
    async function handleSelectTarget(logEl) {
        resetActiveSplits();
        clearSplitOverlay();
        const Bridge = getEditorBridge();
        if (!Bridge) return;

        const targetInput = logEl.querySelector('.pcmc-target-input');
        const toleranceInput = logEl.querySelector('.pcmc-tolerance-input');
        const target = targetInput ? parseNonNegativeFloat(targetInput.value) : null;
        const tolerance = toleranceInput ? parseNonNegativeFloat(toleranceInput.value) : null;
        if (target === null || tolerance === null) return showToast(t('err_invalid_number'), 'warning');

        const active = getActiveBodyEdges(Bridge, 'err_select_body_edges');
        if (!active) return;

        const factor = UNIT_FACTORS[currentUnit] || 0.001;
        const targetM = target * factor;
        const epsilon = Math.max(1e-9, Math.min(1e-6, targetM * 1e-6 || 1e-6));
        const maxDiffM = tolerance * factor + epsilon;
        showToast(t('msg_calculating'), 'info');

        try {
            const edgeLengths = await measureEdgeLengths(Bridge, active.edges);
            const matchingIds = edgeLengths.filter((el) => Math.abs(el.length - targetM) <= maxDiffM).map((el) => el.id);
            if (matchingIds.length === 0) {
                return showToast(tFormat('err_no_edges_target', { val: target, tolerance, unit: currentUnit }), 'warning');
            }

            await suspendSelectionListener(Bridge, async () => {
                showToast(tFormat('msg_selected_edges', { val: matchingIds.length }), 'success');
                await applyEdgeSelection(Bridge, active.versionId, matchingIds);
            });
        } catch (err) {
            console.error(err);
            showToast(t('err_kernel'), 'danger');
        }
    }

    /**
     * Finds and selects the shortest edge on the active body.
     * @param {HTMLElement} logEl
     * @returns {Promise<void>}
     */
    async function handleSelectShortest(logEl) {
        resetActiveSplits();
        clearSplitOverlay();
        const Bridge = getEditorBridge();
        if (!Bridge) return;

        const active = getActiveBodyEdges(Bridge, 'err_select_solid_sheet');
        if (!active) return;

        showToast(t('msg_finding_shortest'), 'info');
        try {
            const edgeLengths = await measureEdgeLengths(Bridge, active.edges);
            edgeLengths.sort((a, b) => a.length - b.length);
            const shortest = edgeLengths[0];

            const factor = UNIT_FACTORS[currentUnit] || 0.001;
            const shortestLenVal = formatUnitValue(shortest.length / factor, currentUnit);
            const thresholdInput = logEl.querySelector('.pcmc-threshold-input');
            if (thresholdInput) thresholdInput.value = shortestLenVal;

            showToast(tFormat('msg_found_shortest', { id: shortest.id, len: shortestLenVal, unit: currentUnit }), 'success');
            await suspendSelectionListener(Bridge, async () => {
                await applyEdgeSelection(Bridge, active.versionId, [shortest.id]);
            });
        } catch (err) {
            console.error(err);
            showToast(t('err_calc'), 'danger');
        }
    }

    /**
     * Collects unique edge IDs and overlay vertex positions from split results.
     * @param {Object[]} splits
     * @returns {{ edgeIds: number[], paths: Float32Array[] }}
     */
    function extractSplitData(splits) {
        const edgeIdSet = new Set();
        const paths = [];
        splits.forEach((sp) => {
            if (sp && sp.edges) {
                if (sp.edges[0]) edgeIdSet.add(sp.edges[0].Id());
                if (sp.edges[1]) edgeIdSet.add(sp.edges[1].Id());
            }
            if (sp && sp.vertex && typeof sp.vertex.GetPoint === 'function') {
                const pt = sp.vertex.GetPoint();
                paths.push(new Float32Array([pt.x, pt.y, pt.z]));
            }
        });
        return { edgeIds: Array.from(edgeIdSet), paths };
    }

    /**
     * Finds split points, highlights them via overlay, and selects adjacent split edges.
     * @returns {Promise<void>}
     */
    async function handleSelectSplits() {
        resetActiveSplits();
        const Bridge = getEditorBridge();
        if (!Bridge) return;

        const ids = getVersionIdsFromSelection(Bridge.getSelected());
        if (ids.length === 0) {
            clearSplitOverlay();
            return showToast(t('err_select_body_elements'), 'warning');
        }
        if (typeof Bridge.findSplitPoints !== 'function') {
            clearSplitOverlay();
            return showToast(t('err_splits_unsupported'), 'danger');
        }

        const versionId = ids[0];
        try {
            const splits = Bridge.findSplitPoints(versionId);
            if (!Array.isArray(splits) || splits.length === 0) {
                clearSplitOverlay();
                return showToast(t('err_splits_not_found'), 'info');
            }

            const { edgeIds, paths } = extractSplitData(splits);
            if (Bridge.overlay && typeof Bridge.overlay.setChannel === 'function') {
                Bridge.overlay.setChannel(OVERLAY_CHANNEL, {
                    typeKey: 'vertex',
                    paths,
                    isDimmer: false,
                    pointSize: 6.0
                });
            }

            showToast(tFormat('msg_splits_found', { val: splits.length, count: edgeIds.length }), 'info');
            await suspendSelectionListener(Bridge, async () => {
                await applyEdgeSelection(Bridge, versionId, edgeIds);
            });

            if (edgeIds.length > 0) {
                activeSplitState = {
                    versionId,
                    edgeIds: new Set(edgeIds),
                    selectionSig: getSelectionSignature(Bridge)
                };
            }
        } catch (err) {
            clearSplitOverlay();
            console.error(err);
            showToast(t('err_calc'), 'danger');
        }
    }

    /**
     * Prevents Plasticity global hotkeys from firing while typing inside numeric inputs.
     * @param {HTMLElement} inputEl
     * @returns {void}
     */
    function bindInputHelper(inputEl) {
        if (window.PCMC_UI && typeof window.PCMC_UI.preventGlobalHotkeys === 'function') {
            window.PCMC_UI.preventGlobalHotkeys(inputEl);
        }
    }

    /**
     * Converts a single numeric input value between unit scales.
     * @param {HTMLInputElement|null} inputEl
     * @param {number} oldFactor
     * @param {number} newFactor
     * @param {string} newUnit
     * @returns {void}
     */
    function convertInputValue(inputEl, oldFactor, newFactor, newUnit) {
        if (!inputEl) return;
        const val = parseNonNegativeFloat(inputEl.value);
        if (val === null || val === 0) return;
        inputEl.value = formatUnitValue((val * oldFactor) / newFactor, newUnit);
    }

    /**
     * Updates active unit, converts input values, and refreshes labels and buttons.
     * @param {HTMLElement} logEl
     * @param {string} newUnit
     * @returns {void}
     */
    function updateUnit(logEl, newUnit) {
        if (!Object.prototype.hasOwnProperty.call(UNIT_FACTORS, newUnit) || newUnit === currentUnit) return;
        const oldFactor = UNIT_FACTORS[currentUnit];
        const newFactor = UNIT_FACTORS[newUnit];

        UNIT_INPUT_SELECTORS.forEach((selector) => {
            convertInputValue(logEl.querySelector(selector), oldFactor, newFactor, newUnit);
        });

        currentUnit = newUnit;
        writeLocalStorage(STORAGE_KEY_UNIT, newUnit);
        updateLabels(logEl);
        updateUnitButtonsUI(logEl);
    }

    /**
     * Updates dynamic unit labels in the dialog.
     * @param {HTMLElement} logEl
     * @returns {void}
     */
    function updateLabels(logEl) {
        const thresholdLbl = logEl.querySelector('.pcmc-threshold-label-text');
        if (thresholdLbl) thresholdLbl.textContent = tFormat('lbl_threshold_unit', { unit: currentUnit });
        const targetLbl = logEl.querySelector('.pcmc-target-label-text');
        if (targetLbl) targetLbl.textContent = tFormat('lbl_length_tolerance_unit', { unit: currentUnit });
    }

    /**
     * Toggles active visual state on unit selector buttons.
     * @param {HTMLElement} logEl
     * @returns {void}
     */
    function updateUnitButtonsUI(logEl) {
        logEl.querySelectorAll('.pcmc-unit-btn').forEach((btn) => {
            const isActive = btn.getAttribute('value') === currentUnit;
            btn.classList.remove(...(isActive ? INACTIVE_UNIT_CLASSES : ACTIVE_UNIT_CLASSES));
            btn.classList.add(...(isActive ? ACTIVE_UNIT_CLASSES : INACTIVE_UNIT_CLASSES));
        });
    }

    /**
     * Verifies whether auto-dissolve is safe to run on the current selection.
     * @param {HTMLInputElement|null} autoDeleteCheckbox
     * @returns {Object|null}
     */
    function getAutoDissolveBridge(autoDeleteCheckbox) {
        if (!autoDeleteCheckbox || !autoDeleteCheckbox.checked) return null;
        if (!activeSplitState || activeSplitState.edgeIds.size === 0) return null;

        const Bridge = getEditorBridge(true);
        if (!Bridge || typeof Bridge.execCommand !== 'function') return null;

        // Avoid dissolving edges if the user manually changed selection after split detection.
        if (getSelectionSignature(Bridge) !== activeSplitState.selectionSig) return null;
        return Bridge;
    }

    /**
     * Handles Apply button click with optional guarded auto-dissolve.
     * @param {HTMLInputElement|null} autoDeleteCheckbox
     * @returns {void}
     */
    function handleApply(autoDeleteCheckbox) {
        const Bridge = getAutoDissolveBridge(autoDeleteCheckbox);
        if (Bridge) {
            try {
                Bridge.execCommand('command:dissolve');
            } catch (err) {
                console.error('[PCMC] Auto-dissolve failed:', err);
            }
        }
        closeWindow();
    }

    /**
     * Binds collapse toggle and unit selector interactions.
     * @param {HTMLElement} logEl
     * @returns {void}
     */
    function bindHeaderAndUnitControls(logEl) {
        const collapseBtn = logEl.querySelector('.pcmc-collapse-btn');
        const contentWrap = logEl.querySelector('.pcmc-content-wrap');
        if (collapseBtn && contentWrap) {
            collapseBtn.onclick = (e) => {
                e.stopPropagation();
                const isCollapsed = contentWrap.classList.toggle('hidden');
                const svg = collapseBtn.querySelector('svg');
                if (svg) svg.style.transform = isCollapsed ? 'rotate(180deg)' : 'rotate(0deg)';
            };
        }

        logEl.querySelectorAll('.pcmc-unit-btn').forEach((btn) => {
            btn.onclick = (e) => {
                e.stopPropagation();
                updateUnit(logEl, btn.getAttribute('value'));
            };
        });
    }

    /**
     * Binds all dialog controls and action handlers.
     * @param {HTMLElement} logEl
     * @returns {void}
     */
    function bindListeners(logEl) {
        const cancelBtn = logEl.querySelector('.pcmc-cancel-button');
        const okBtn = logEl.querySelector('.pcmc-ok-button');
        const autoDeleteCheckbox = logEl.querySelector('.pcmc-auto-delete-checkbox');

        if (autoDeleteCheckbox) {
            autoDeleteCheckbox.checked = readAutoDeleteState();
            autoDeleteCheckbox.onchange = () => {
                writeLocalStorage(STORAGE_KEY_AUTO_DELETE, autoDeleteCheckbox.checked);
            };
        }

        if (cancelBtn) cancelBtn.onclick = () => closeWindow();
        if (okBtn) okBtn.onclick = () => handleApply(autoDeleteCheckbox);

        bindHeaderAndUnitControls(logEl);
        logEl.querySelectorAll('input[type="text"]').forEach(bindInputHelper);

        const bindings = [
            ['.pcmc-select-threshold-btn', () => handleSelectThreshold(logEl)],
            ['.pcmc-select-target-btn', () => handleSelectTarget(logEl)],
            ['.pcmc-select-shortest-btn', () => handleSelectShortest(logEl)],
            ['.pcmc-select-splits-btn', () => handleSelectSplits()]
        ];
        bindings.forEach(([selector, handler]) => {
            const btn = logEl.querySelector(selector);
            if (btn) btn.onclick = () => runExclusive(logEl, handler);
        });
    }

    /**
     * Generates escaped dialog HTML with localized strings.
     * @returns {string}
     */
    function getWindowHtml() {
        let html = WINDOW_TEMPLATE;
        TEMPLATE_KEYS.forEach((key) => {
            html = html.split(`{{${key}}}`).join(escapeHtml(t(key)));
        });
        html = html.split('{{lbl_threshold_unit}}').join(escapeHtml(tFormat('lbl_threshold_unit', { unit: currentUnit })));
        html = html.split('{{lbl_length_tolerance_unit}}').join(escapeHtml(tFormat('lbl_length_tolerance_unit', { unit: currentUnit })));
        return html;
    }

    /**
     * Opens the main dialog window and runs initial split-edge detection.
     * @returns {void}
     */
    function openWindow() {
        if (mainWindowRef) return;
        if (!getEditorBridge()) return;

        saveSelectionModes();

        const logEl = document.createElement('pcmc-edges-selector-log');
        logEl.id = 'pcmc-edges-selector-window';
        logEl.className = 'transition-all max-w-96 absolute bottom-standard left-[calc(theme(spacing.8)+2*theme(spacing.standard))] z-viewport-overlay';
        logEl.innerHTML = getWindowHtml();

        document.body.appendChild(logEl);
        mainWindowRef = logEl;

        bindListeners(logEl);
        updateLabels(logEl);
        updateUnitButtonsUI(logEl);

        window.addEventListener('keydown', handleGlobalKeyDown, true);
        setupOverlapObserver();
        runExclusive(logEl, () => handleSelectSplits());
    }

    /**
     * Toggles the main dialog window.
     * @returns {void}
     */
    function toggleWindow() {
        if (mainWindowRef) {
            closeWindow();
            return;
        }
        openWindow();
    }

    /**
     * Creates and registers the toolbar launcher button for ModPanel integration.
     * @returns {void}
     */
    function createToolbarButton() {
        if (document.getElementById('edges-selector-button')) return;

        const btn = document.createElement('button');
        btn.id = 'edges-selector-button';
        btn.setAttribute('data-pcmc-panel-btn', 'true');
        btn.title = t('mod_title');
        btn.innerHTML = (window.PCMC_IconManager && typeof window.PCMC_IconManager.getIcon === 'function')
            ? window.PCMC_IconManager.getIcon('edges-selector')
            : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2"/><line x1="4" y1="4" x2="20" y2="4" stroke-width="3.5"/></svg>`;

        btn.onclick = (e) => {
            if (e) {
                e.stopPropagation();
                e.preventDefault();
            }
            toggleWindow();
        };

        btn.style.display = 'none';
        document.body.appendChild(btn);
    }

    /**
     * Registers fallback icon and custom command if core services are present.
     * @returns {void}
     */
    function registerIntegrations() {
        if (window.PCMC_IconManager && window.PCMC_IconManager.defaultFallbacks) {
            window.PCMC_IconManager.defaultFallbacks['edges-selector'] = DEFAULT_ICON_SVG;
        }
        if (window.PCMC_Commands && typeof window.PCMC_Commands.registerCustomCommand === 'function') {
            window.PCMC_Commands.registerCustomCommand(COMMAND_ID, toggleWindow);
        }
    }

    /**
     * Cleans up any previous instance state on hot-reload.
     * @returns {void}
     */
    function cleanupPreviousInstance() {
        if (typeof window[CLEANUP_KEY] === 'function') {
            try { window[CLEANUP_KEY](); } catch (e) {}
        }
        const staleWindow = document.getElementById('pcmc-edges-selector-window');
        if (staleWindow) staleWindow.remove();
    }

    /**
     * Initializes the mod, loads translations, and exposes cleanup hook.
     * @returns {void}
     */
    function initialize() {
        cleanupPreviousInstance();
        loadTranslations();
        registerIntegrations();
        createToolbarButton();
        window[CLEANUP_KEY] = closeWindow;
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initialize);
    } else {
        initialize();
    }
})();
