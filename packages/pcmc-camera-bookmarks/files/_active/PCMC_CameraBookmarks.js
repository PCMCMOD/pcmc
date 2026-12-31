/**
 * PCMC Camera Bookmarks Mod
 * @version 1.1.1
 * Viewport camera bookmarks, YXZ Euler coordinate editor, and Auto Orbit mode for Plasticity.
 * @data-map
 * - LocalStorage (Personal/Sensitive): 'pcmc_camera_bookmarks' (per-project camera bookmarks, window state, and optional mod language override — isolated from Mods_data/Storage/ so project names never leak)
 * - LocalStorage (UI preference): 'pcmc_camera_coords_expanded' (Camera Coordinates sidebar section state)
 * - LocalStorage (UI preference): 'pcmc_camera_presets_expanded' (Saved Views sidebar section state)
 */
;(function () {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    const CLEANUP_KEY = '__pcmc_camera_bookmarks_cleanup';
    if (typeof window[CLEANUP_KEY] === 'function') {
        try { window[CLEANUP_KEY](); } catch (e) {}
    }

    const MOD_NAME = 'PCMC_CameraBookmarks';
    const MOD_ID = 'pcmc_camera_bookmarks';
    const MOD_VERSION = '1.1.1';
    const MOD_ATTR = 'data-pcmc-mod';
    const MOD_ATTR_VAL = 'camera-bookmarks';
    const TOGGLE_BTN_ID = 'pcmc-camera-bookmarks-btn';
    const STYLE_EL_ID = 'pcmc-camera-bookmarks-styles';
    const STORAGE_KEY_COORDS_EXPANDED = 'pcmc_camera_coords_expanded';
    const STORAGE_KEY_PRESETS_EXPANDED = 'pcmc_camera_presets_expanded';
    const INLINE_LIST_ID = 'pcmc-inline-bookmarks-list';
    const INLINE_SPEED_INPUT_ID = 'pcmc-inline-speed-input';
    const DEFAULT_TRANSITION_MS = 800;
    const POLL_INTERVAL_MS = 250;
    const INIT_INTERVAL_MS = 300;
    const MAX_INIT_ATTEMPTS = 50;
    const ORBIT_START_DELAY_MS = 50;
    const INDICATOR_FADE_MS = 150;
    const EDIT_GUARD_MS = 1500;
    const MIN_LOOKAT_DIST_SQ = 1e-12;
    const DEFAULT_RADIUS = 10;
    const DEG_TO_RAD = Math.PI / 180;
    const RAD_TO_DEG = 180 / Math.PI;
    const LANG_CODE_RE = /^[a-z]{2}(-[a-z]{2})?$/i;
    const LANG_OVERRIDE_MODES = ['auto', 'en', 'ru'];
    const DEBUG = false;

    const CAMERA_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M23 19C23 19.5304 22.7893 20.0391 22.4142 20.4142C22.0391 20.7893 21.5304 21 21 21H3C2.46957 21 1.96086 20.7893 1.58579 20.4142C1.21071 20.0391 1 19.5304 1 19V8C1 7.46957 1.21071 6.96086 1.58579 6.58579C1.96086 6.21071 2.46957 6 3 6H7L9 3H15L17 6H21C21.5304 6 22.0391 6.21071 22.4142 6.58579C22.7893 6.96086 23 7.46957 23 8V19Z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13.5" r="4.5" stroke="currentColor" stroke-width="2"/></svg>';
    const DELETE_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>';
    const EDIT_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>';
    const UPDATE_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 4v6h-6"></path><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>';
    const COLLAPSE_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>';
    const PIN_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>';
    const CROSS_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    const PLUS_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>';
    const CHEVRON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="transition: transform 0.15s ease-out;"><polyline points="6 9 12 15 18 9"></polyline></svg>';
    const PLAY_SVG = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
    const PAUSE_SVG = '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';
    const INDICATOR_SVG = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" clip-rule="evenodd" d="M7.47645 1.46298C7.76773 1.17901 8.23228 1.17901 8.52355 1.46298L10.0236 2.92535C10.3201 3.2145 10.3262 3.68933 10.037 3.98592C9.74788 4.28251 9.27304 4.28854 8.97645 3.99939L8.75 3.77863V8.18214L12.8786 11.2138C12.8407 10.8359 13.0942 10.4831 13.4743 10.4051C13.88 10.3219 14.2765 10.5833 14.3597 10.9891L14.7347 12.817C14.7749 13.0131 14.7351 13.2172 14.6241 13.3837C14.513 13.5503 14.34 13.6656 14.1435 13.7039L12.2685 14.0695C11.862 14.1488 11.4681 13.8834 11.3889 13.4769C11.3096 13.0703 11.5749 12.6765 11.9815 12.5972L12.1765 12.5592L8 9.49238L3.82355 12.5592L4.01854 12.5972C4.4251 12.6765 4.69041 13.0703 4.61114 13.4769C4.53187 13.8834 4.13802 14.1488 3.73147 14.0695L1.85647 13.7039C1.65998 13.6656 1.48697 13.5503 1.37594 13.3837C1.26491 13.2172 1.22507 13.0131 1.2653 12.817L1.6403 10.9891C1.72355 10.5833 2.11996 10.3219 2.52573 10.4051C2.90586 10.4831 3.15933 10.8359 3.1214 11.2138L7.25 8.18214V3.77863L7.02355 3.99939C6.72696 4.28854 6.25213 4.28251 5.96298 3.98592C5.67383 3.68933 5.67986 3.2145 5.97645 2.92535L7.47645 1.46298Z" fill="currentColor"></path></svg>';

    const LANG_DEFAULTS = {
        mod_title: 'Camera Bookmarks',
        toggle_tooltip: 'Camera Bookmarks',
        expand_tooltip: 'Expand Camera Bookmarks',
        collapse_tooltip: 'Collapse to compact bar',
        pin_tooltip: 'Pin window',
        close_tooltip: 'Close',
        load_bookmark_tooltip: 'Load: {name}',
        restore_item_tooltip: 'Click to restore camera view',
        update_bookmark_tooltip: 'Update with current view',
        rename_bookmark_tooltip: 'Rename',
        delete_bookmark_tooltip: 'Delete',
        manage_bookmarks_tooltip: 'Manage Camera Bookmarks',
        save_current_view_tooltip: 'Save Current View',
        placeholder_name: 'Bookmark name...',
        btn_save: 'Save',
        btn_cancel: 'Cancel',
        btn_ok: 'OK',
        empty_bookmarks: 'No bookmarks saved yet.',
        section_saved_views: 'Saved Views',
        section_camera_coords: 'Camera Coordinates',
        lbl_pos_x: 'Pos X',
        lbl_pos_y: 'Pos Y',
        lbl_pos_z: 'Pos Z',
        lbl_zoom: 'Zoom',
        lbl_target_x: 'Target X',
        lbl_target_y: 'Target Y',
        lbl_target_z: 'Target Z',
        lbl_heading: 'Heading',
        lbl_pitch: 'Pitch',
        lbl_bank: 'Bank',
        lbl_auto_orbit: 'Auto Orbit',
        lbl_speed_ms: 'Speed (ms)',
        orbit_toggle_tooltip: 'Start/Stop Auto Orbit',
        orbit_speed_tooltip: 'Rotation Speed',
        lbl_ortho_suffix: 'Ortho',
        prompt_rename: 'Enter new bookmark name:',
        msg_saved: 'Saved: {name}',
        msg_loaded: 'Loaded: {name}',
        msg_updated: 'Updated: {name}',
        msg_deleted: 'Bookmark deleted',
        msg_renamed: 'Renamed: {name}',
        warn_orbit_ortho: 'Auto Orbit disabled in Orthographic view',
        err_no_viewport: 'No active viewport found',
        err_capture_failed: 'Failed to capture camera state',
        err_corrupted_camera: 'Camera data corrupted (NaN). Save aborted.',
        err_save_failed: 'Error saving camera state',
        err_restore_failed: 'Failed to restore camera state',
        err_update_failed: 'Error updating camera state',
        err_bookmark_not_found: 'Bookmark not found',
        lang_toggle_tooltip: 'Mod language: {mode} (click to switch)',
        lang_mode_auto: 'Auto',
        lang_mode_en: 'EN',
        lang_mode_ru: 'RU'
    };

    const langData = Object.assign({}, LANG_DEFAULTS);

    const STYLES_CSS = `
        .pcmc-camera-bookmarks-list {
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .pcmc-camera-bookmark-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            background: rgba(255, 255, 255, 0.03);
            border: 1px solid rgba(255, 255, 255, 0.05);
            border-radius: 6px;
            padding: 8px 10px;
            transition: background 0.2s, border-color 0.2s;
            cursor: pointer;
        }
        .pcmc-camera-bookmark-item:hover {
            background: rgba(255, 255, 255, 0.07);
            border-color: rgba(237, 157, 61, 0.3);
        }
        .pcmc-camera-bookmark-name {
            flex-grow: 1;
            font-size: 12px;
            font-weight: 500;
            color: rgb(var(--neutral-100));
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            margin-right: 8px;
            pointer-events: none;
        }
        .pcmc-camera-rename-input {
            flex-grow: 1;
            min-width: 0;
            margin-right: 8px;
            background: rgba(0, 0, 0, 0.35);
            border: 1px solid rgba(237, 157, 61, 0.5);
            border-radius: 4px;
            padding: 2px 6px;
            color: #fff;
            font-size: 12px;
            outline: none;
        }
        .pcmc-camera-bookmark-actions {
            display: flex;
            gap: 4px;
            align-items: center;
            flex-shrink: 0;
        }
        .pcmc-camera-bookmark-actions .pcmc-icon-btn {
            opacity: 0.6;
            transition: opacity 0.2s, color 0.2s;
            cursor: pointer;
            padding: 4px;
            border-radius: 4px;
        }
        .pcmc-camera-bookmark-actions .pcmc-icon-btn:hover {
            opacity: 1;
            background: rgba(255, 255, 255, 0.05);
        }
        .pcmc-camera-collapsed {
            display: flex;
            align-items: center;
            gap: 2px;
            padding: 3px;
        }
        .pcmc-camera-collapsed-btn {
            display: flex;
            align-items: center;
            justify-content: center;
            height: 26px;
            min-width: 26px;
            padding: 0 8px;
            border: none;
            border-radius: 5px;
            background: transparent;
            color: rgb(var(--neutral-300, 180 180 180));
            font-size: 11px;
            font-weight: 500;
            white-space: nowrap;
            cursor: pointer;
            transition: background 0.15s, color 0.15s;
        }
        .pcmc-camera-collapsed-btn:hover {
            background: rgba(255, 255, 255, 0.08);
            color: rgb(var(--neutral-100, 240 240 240));
        }
        .pcmc-camera-collapsed-btn.pcmc-collapsed-icon {
            padding: 0;
            width: 26px;
        }
        .pcmc-camera-collapsed-btn.pcmc-collapsed-icon svg {
            width: 14px;
            height: 14px;
        }
        .pcmc-camera-collapsed-sep {
            width: 1px;
            height: 18px;
            background: rgba(255, 255, 255, 0.1);
            margin: 0 2px;
            flex-shrink: 0;
        }
        .pcmc-camera-lang-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            height: 20px;
            min-width: 34px;
            padding: 0 5px;
            border: 1px solid rgba(255, 255, 255, 0.14);
            border-radius: 4px;
            background: rgba(255, 255, 255, 0.04);
            color: rgb(var(--neutral-200, 210 210 210));
            font-size: 10px;
            font-weight: 600;
            letter-spacing: 0.03em;
            line-height: 1;
            cursor: pointer;
            transition: background 0.15s, border-color 0.15s, color 0.15s;
        }
        .pcmc-camera-lang-btn:hover {
            background: rgba(255, 255, 255, 0.1);
            border-color: rgba(237, 157, 61, 0.45);
            color: rgb(var(--neutral-100, 240 240 240));
        }
    `;

    // Closure-scoped runtime state (cleared in cleanup for safe hot reload).
    let mainWindowRef = null;
    let customIndicatorEl = null;
    let cameraCheckFrameId = null;
    let indicatorStartTimer = null;
    let indicatorRemoveTimer = null;
    let transitionFrameId = null;
    let autoOrbitFrameId = null;
    let autoOrbitStartTimer = null;
    let mainIntervalId = null;
    let initCheckIntervalId = null;
    let isInitialized = false;
    let isAutoOrbiting = false;
    let autoOrbitSpeed = 1.0;
    let lastExpectedPos = null;
    let lastExpectedTarget = null;
    let activeBookmarkId = null;
    let lastCamQuatSig = '';
    let cameraInputs = null;
    let cachedInputList = [];
    let cachedPanel = null;
    let cachedPosZLabel = null;
    let cachedPlayBtn = null;
    let cachedSpeedInput = null;
    let cachedNativeLabel = null;
    const registeredListeners = [];

    /**
     * Writes diagnostic logs only when DEBUG is enabled.
     * @param {...any} args
     * @returns {void}
     */
    function debugLog(...args) {
        if (DEBUG) console.log('[CameraBookmarks]', ...args);
    }

    /**
     * Safely checks whether a value is a plain non-array object.
     * @param {unknown} value
     * @returns {boolean}
     */
    function isPlainObject(value) {
        return !!value && typeof value === 'object' && !Array.isArray(value);
    }

    /**
     * Checks whether a value is a finite number.
     * @param {unknown} value
     * @returns {boolean}
     */
    function isFiniteNumber(value) {
        return typeof value === 'number' && Number.isFinite(value);
    }

    /**
     * Validates that an array exists, matches length, and contains only finite numbers.
     * @param {unknown} arr
     * @param {number} length
     * @returns {boolean}
     */
    function validateArray(arr, length) {
        return Array.isArray(arr) && arr.length === length && arr.every(isFiniteNumber);
    }

    /**
     * Safely reads a string key from localStorage.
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
     * Safely writes a string key to localStorage and returns success status.
     * @param {string} key
     * @param {string} value
     * @returns {boolean}
     */
    function writeLocalStorage(key, value) {
        try {
            window.localStorage.setItem(key, value);
            return window.localStorage.getItem(key) === value;
        } catch (e) {
            return false;
        }
    }

    /**
     * Displays a toast via PCMC_UI when available, falling back to console.
     * @param {string} message
     * @param {'info'|'success'|'warning'|'error'} [type='info']
     * @returns {void}
     */
    function notify(message, type = 'info') {
        if (window.PCMC_UI && typeof window.PCMC_UI.showToast === 'function') {
            window.PCMC_UI.showToast(message, type);
            return;
        }
        if (type === 'error') {
            console.error(`[CameraBookmarks] ${message}`);
        } else if (type === 'warning') {
            console.warn(`[CameraBookmarks] ${message}`);
        } else {
            debugLog(message);
        }
    }

    /**
     * Returns a localized string with simple `{key}` placeholder substitution.
     * @param {string} key
     * @param {Record<string, string|number>} [params]
     * @returns {string}
     */
    function t(key, params) {
        let text = Object.prototype.hasOwnProperty.call(langData, key) ? langData[key] : key;
        if (!params) return text;
        for (const paramKey of Object.keys(params)) {
            text = text.split(`{${paramKey}}`).join(String(params[paramKey]));
        }
        return text;
    }

    /**
     * Normalizes and validates a language tag before constructing file paths.
     * @param {unknown} raw
     * @returns {string}
     */
    function normalizeLangCode(raw) {
        if (typeof raw !== 'string') return 'en';
        const trimmed = raw.trim().toLowerCase();
        return LANG_CODE_RE.test(trimmed) ? trimmed : 'en';
    }

    /**
     * Detects active UI language from injector storage, localStorage, or navigator.
     * @returns {string}
     */
    function detectLanguage() {
        const storageLang = api.storage ? api.storage.get('language') : null;
        let raw = null;
        if (typeof storageLang === 'string') {
            raw = storageLang;
        } else if (isPlainObject(storageLang)) {
            raw = storageLang.language || storageLang.value || storageLang.lang || null;
        }
        if (!raw) {
            raw = readLocalStorage('pls_boot_lang') || (navigator.language || 'en').split('-')[0];
        }
        return normalizeLangCode(raw);
    }

    /**
     * Builds candidate paths for a validated localization JSON file.
     * @param {string} langCode
     * @returns {string[]}
     */
    function getTranslationCandidates(langCode) {
        if (!api.fs || !api.path || langCode === 'en') return [];
        const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
        if (!baseDir) return [];

        const shortCode = langCode.split('-')[0];
        const fileNames = langCode === shortCode
            ? [`${MOD_NAME}_lang_${langCode}.json`]
            : [`${MOD_NAME}_lang_${langCode}.json`, `${MOD_NAME}_lang_${shortCode}.json`];

        const modsRoot = api.path.dirname(baseDir);
        let versionDirs = [];
        try {
            if (api.fs.existsSync(modsRoot)) {
                versionDirs = api.fs.readdirSync(modsRoot, { withFileTypes: true })
                    .filter((d) => d.isDirectory() && /^Mods_\d/i.test(d.name))
                    .map((d) => d.name)
                    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
            }
        } catch (e) {}

        const candidates = [];
        fileNames.forEach((fileName) => {
            candidates.push(api.path.join(baseDir, fileName));
            candidates.push(api.path.join(modsRoot, 'localization', fileName));
            versionDirs.forEach((dir) => candidates.push(api.path.join(modsRoot, dir, 'localization', fileName)));
        });
        return candidates;
    }

    /**
     * Validates the user-selected language override mode.
     * @param {unknown} raw
     * @returns {'auto'|'en'|'ru'}
     */
    function sanitizeLangOverride(raw) {
        if (typeof raw !== 'string') return 'auto';
        const mode = raw.trim().toLowerCase();
        return LANG_OVERRIDE_MODES.includes(mode) ? mode : 'auto';
    }

    /**
     * Resets translations to English defaults and loads the active or forced language file.
     * @param {'auto'|'en'|'ru'} [overrideMode='auto']
     * @returns {void}
     */
    function loadLanguage(overrideMode = 'auto') {
        Object.assign(langData, LANG_DEFAULTS);
        const mode = sanitizeLangOverride(overrideMode);
        const langCode = mode === 'auto' ? detectLanguage() : mode;
        const candidates = getTranslationCandidates(langCode);
        for (const filePath of candidates) {
            try {
                if (!api.fs.existsSync(filePath)) continue;
                const parsed = JSON.parse(api.fs.readFileSync(filePath, 'utf8'));
                if (!isPlainObject(parsed)) continue;
                for (const key of Object.keys(LANG_DEFAULTS)) {
                    if (Object.prototype.hasOwnProperty.call(parsed, key) && typeof parsed[key] === 'string') {
                        langData[key] = parsed[key];
                    }
                }
                return;
            } catch (e) {
                console.warn(`[CameraBookmarks] Failed to load translation file:`, e);
            }
        }
    }

    /**
     * Registers a tracked event listener so hot-reload cleanup removes it cleanly.
     * @param {EventTarget} target
     * @param {string} type
     * @param {EventListenerOrEventListenerObject} handler
     * @param {boolean|AddEventListenerOptions} [options]
     * @returns {void}
     */
    function addTrackedListener(target, type, handler, options) {
        target.addEventListener(type, handler, options);
        registeredListeners.push({ target, type, handler, options });
    }

    /**
     * Prevents Plasticity hotkeys from reacting to typing inside our inputs.
     * @param {HTMLElement} el
     * @returns {void}
     */
    function bindStopKeyPropagation(el) {
        const stopProp = (e) => e.stopPropagation();
        el.addEventListener('keydown', stopProp);
        el.addEventListener('keyup', stopProp);
        el.addEventListener('keypress', stopProp);
    }

    /**
     * Prevents click/pointerdown inside injected sidebar sections from bubbling
     * while leaving pointerup/mouseup free so window drag-and-drop terminates cleanly.
     * @param {HTMLElement} el
     * @returns {void}
     */
    function bindStopSidebarPointer(el) {
        const stopProp = (e) => e.stopPropagation();
        el.addEventListener('pointerdown', stopProp);
        el.addEventListener('mousedown', stopProp);
        el.addEventListener('click', stopProp);
    }

    /**
     * Marks a root container as belonging strictly to Camera Bookmarks.
     * @param {HTMLElement} el
     * @returns {void}
     */
    function markModRoot(el) {
        el.setAttribute(MOD_ATTR, MOD_ATTR_VAL);
    }

    /**
     * Checks whether a DOM element belongs strictly to this mod (never other PCMC mods).
     * @param {EventTarget|null} target
     * @returns {boolean}
     */
    function isModElement(target) {
        if (!target || typeof target.closest !== 'function') return false;
        return !!target.closest(`[${MOD_ATTR}="${MOD_ATTR_VAL}"]`);
    }

    /**
     * Generates a collision-resistant bookmark ID.
     * @returns {string}
     */
    function createBookmarkId() {
        return `cam_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    }

    /**
     * Creates a default state object with fresh nested references.
     * @returns {object}
     */
    function createDefaultState() {
        return {
            windowPos: { top: 150, left: 150, width: 320, height: 400 },
            windowCollapsed: false,
            windowVisible: true,
            transitionDurationMs: DEFAULT_TRANSITION_MS,
            langOverride: 'auto',
            projectBookmarks: {},
            bookmarks: []
        };
    }

    /**
     * Validates and sanitizes a saved transition duration in milliseconds.
     * @param {unknown} raw
     * @returns {number}
     */
    function sanitizeDuration(raw) {
        return (isFiniteNumber(raw) && raw >= 0) ? Math.round(raw) : DEFAULT_TRANSITION_MS;
    }

    /**
     * Validates a serialized window position object.
     * @param {unknown} raw
     * @returns {{top:number, left:number, width:number, height:number}}
     */
    function sanitizeWindowPos(raw) {
        const def = createDefaultState().windowPos;
        if (!isPlainObject(raw)) return def;
        return {
            top: isFiniteNumber(raw.top) ? raw.top : def.top,
            left: isFiniteNumber(raw.left) ? raw.left : def.left,
            width: isFiniteNumber(raw.width) && raw.width >= 260 ? raw.width : def.width,
            height: isFiniteNumber(raw.height) && raw.height >= 200 ? raw.height : def.height
        };
    }

    /**
     * Sanitizes optional cameraData object, returning null if coordinates are invalid.
     * @param {unknown} raw
     * @returns {object|null}
     */
    function sanitizeCameraData(raw) {
        if (!isPlainObject(raw)) return null;
        if (!validateArray(raw.position, 3) || !validateArray(raw.quaternion, 4)) return null;
        return {
            position: raw.position.slice(0, 3),
            quaternion: raw.quaternion.slice(0, 4),
            fov: (isFiniteNumber(raw.fov) && raw.fov > 0) ? raw.fov : undefined,
            zoom: (isFiniteNumber(raw.zoom) && raw.zoom > 0) ? raw.zoom : undefined
        };
    }

    /**
     * Sanitizes a bookmark record, returning null if required controlsData is invalid.
     * @param {unknown} raw
     * @returns {object|null}
     */
    function sanitizeBookmark(raw) {
        if (!isPlainObject(raw)) return null;
        const cd = raw.controlsData;
        if (!isPlainObject(cd) || !validateArray(cd.target, 3) || !validateArray(cd.quaternion, 4)) {
            return null;
        }
        const safeControls = {
            target: cd.target.slice(0, 3),
            quaternion: cd.quaternion.slice(0, 4),
            radius: (isFiniteNumber(cd.radius) && cd.radius > 0) ? cd.radius : DEFAULT_RADIUS,
            zoom: (isFiniteNumber(cd.zoom) && cd.zoom > 0) ? cd.zoom : 1,
            focalOffset: validateArray(cd.focalOffset, 3) ? cd.focalOffset.slice(0, 3) : null
        };
        const id = (typeof raw.id === 'string' && raw.id.trim()) ? raw.id : createBookmarkId();
        const name = (typeof raw.name === 'string' && raw.name.trim()) ? raw.name.trim() : id;
        const legacyOrtho = !!(raw.memento && raw.memento.camera && raw.memento.camera.mode === 'orthographic');
        const fovOrtho = raw.fov === 0 || (isPlainObject(raw.cameraData) && raw.cameraData.fov === 0);
        const isOrtho = raw.isOrthographic !== undefined ? !!raw.isOrthographic : (legacyOrtho || fovOrtho);

        return {
            id,
            name,
            memento: null,
            controlsData: safeControls,
            cameraData: sanitizeCameraData(raw.cameraData),
            fov: (isFiniteNumber(raw.fov) && raw.fov > 0) ? raw.fov : undefined,
            isOrthographic: isOrtho
        };
    }

    /**
     * Normalizes raw state JSON, merges `#` session keys, and removes corrupted entries.
     * @param {unknown} raw
     * @returns {{state: object, dirty: boolean}}
     */
    function normalizeState(raw) {
        const def = createDefaultState();
        if (!isPlainObject(raw)) {
            return { state: def, dirty: false };
        }
        let dirty = false;
        const normalizedProjects = {};
        const rawProjects = isPlainObject(raw.projectBookmarks) ? raw.projectBookmarks : {};

        for (const key of Object.keys(rawProjects)) {
            const list = rawProjects[key];
            if (!Array.isArray(list)) {
                dirty = true;
                continue;
            }
            const cleaned = [];
            for (const item of list) {
                const safe = sanitizeBookmark(item);
                if (safe) cleaned.push(safe);
                else dirty = true;
            }
            const cleanKey = key.includes('#') ? key.split('#')[0] : key;
            if (cleanKey !== key) dirty = true;

            if (!Array.isArray(normalizedProjects[cleanKey])) {
                normalizedProjects[cleanKey] = [];
            }
            const existingIds = new Set(normalizedProjects[cleanKey].map((b) => b.id));
            cleaned.forEach((b) => {
                if (!existingIds.has(b.id)) {
                    normalizedProjects[cleanKey].push(b);
                    existingIds.add(b.id);
                }
            });
        }

        const legacyBookmarks = [];
        if (Array.isArray(raw.bookmarks)) {
            raw.bookmarks.forEach((item) => {
                const safe = sanitizeBookmark(item);
                if (safe) legacyBookmarks.push(safe);
                else dirty = true;
            });
        }

        return {
            state: {
                windowPos: sanitizeWindowPos(raw.windowPos),
                windowCollapsed: raw.windowCollapsed !== undefined ? !!raw.windowCollapsed : def.windowCollapsed,
                windowVisible: raw.windowVisible !== undefined ? !!raw.windowVisible : def.windowVisible,
                transitionDurationMs: sanitizeDuration(raw.transitionDurationMs),
                langOverride: sanitizeLangOverride(raw.langOverride),
                legacyMigrated: !!raw.legacyMigrated,
                projectBookmarks: normalizedProjects,
                bookmarks: legacyBookmarks
            },
            dirty
        };
    }

    /**
     * Performs safe, non-destructive migration from legacy Mods_data/Storage JSON
     * to localStorage without deleting the legacy file automatically.
     * @returns {object|null}
     */
    function tryMigrateLegacyStorage() {
        const diskState = api.storage ? api.storage.get(MOD_ID) : null;
        if (!isPlainObject(diskState) || Object.keys(diskState).length === 0) return null;

        const { state: migrated } = normalizeState(diskState);
        migrated.legacyMigrated = true;
        const ok = writeLocalStorage(MOD_ID, JSON.stringify(migrated));
        if (!ok) {
            console.warn('[CameraBookmarks] Legacy migration failed: localStorage write could not be verified. Legacy file left untouched.');
            return migrated;
        }

        try {
            if (api.env && api.env.storage && api.fs && api.path) {
                const legacyFile = api.path.join(api.env.storage, `${MOD_ID}.json`);
                if (api.fs.existsSync(legacyFile)) {
                    console.warn('[CameraBookmarks] Legacy storage migrated to localStorage. Please review and remove the old file manually:', `${MOD_ID}.json`);
                }
            }
        } catch (e) {}

        return migrated;
    }

    /**
     * Loads and validates persistent state strictly from localStorage.
     * @returns {object}
     */
    function loadInitialState() {
        const rawLs = readLocalStorage(MOD_ID);
        if (rawLs) {
            try {
                const parsed = JSON.parse(rawLs);
                const result = normalizeState(parsed);
                if (result.dirty) writeLocalStorage(MOD_ID, JSON.stringify(result.state));
                return result.state;
            } catch (e) {
                console.warn('[CameraBookmarks] Failed to parse saved state; falling back to defaults.');
            }
        }
        const migrated = tryMigrateLegacyStorage();
        if (migrated) return migrated;
        return createDefaultState();
    }

    const state = loadInitialState();

    /**
     * Persists current mod state into localStorage.
     * @returns {boolean}
     */
    function saveState() {
        try {
            return writeLocalStorage(MOD_ID, JSON.stringify(state));
        } catch (e) {
            return false;
        }
    }

    /**
     * Returns a normalized project key without Plasticity session `#` suffixes.
     * @returns {string}
     */
    function getActiveProjectKey() {
        const rawId = String(window.__PL_PROJECT__ID || 'unsaved');
        return rawId.split('#')[0] || 'unsaved';
    }

    /**
     * Returns the bookmark array for the active project, lazily migrating legacy global entries.
     * @returns {object[]}
     */
    function getProjectBookmarks() {
        const key = getActiveProjectKey();
        if (!Array.isArray(state.projectBookmarks[key])) {
            state.projectBookmarks[key] = [];
        }
        if (Array.isArray(state.bookmarks) && state.bookmarks.length > 0) {
            state.projectBookmarks[key] = [...state.projectBookmarks[key], ...state.bookmarks];
            state.bookmarks = [];
            saveState();
        }
        return state.projectBookmarks[key];
    }

    /**
     * Constructs a validated bookmark payload using a single shared schema.
     * @param {string} name
     * @param {object} controlsData
     * @param {object|null} cameraData
     * @param {number|undefined} fov
     * @param {boolean} isOrtho
     * @param {string} [existingId]
     * @returns {object}
     */
    function buildBookmarkObject(name, controlsData, cameraData, fov, isOrtho, existingId) {
        return {
            id: existingId || createBookmarkId(),
            name,
            memento: null,
            controlsData,
            cameraData: cameraData || null,
            fov: (isFiniteNumber(fov) && fov > 0) ? fov : undefined,
            isOrthographic: !!isOrtho
        };
    }

    /**
     * Resolves the active Plasticity viewport via PCMC_Editor or global editor fallback.
     * @returns {object|null}
     */
    function getViewport() {
        if (window.PCMC_Editor && typeof window.PCMC_Editor.getViewport === 'function') {
            const vp = window.PCMC_Editor.getViewport();
            if (vp) return vp;
        }
        const editor = (window.PCMC_Editor && window.PCMC_Editor.editor) || window.__editor;
        if (editor && editor.viewports) {
            try { return [...editor.viewports][0] || null; } catch (e) {}
        }
        return null;
    }

    /**
     * Detects whether the active viewport is in orthographic projection mode.
     * @returns {boolean}
     */
    function isCurrentlyOrthographic() {
        const vp = getViewport();
        if (vp && vp.camera) {
            if (vp.camera.mode === 'orthographic' || !!vp.camera.isOrthographicCamera) {
                return true;
            }
            if (vp.camera.mode === 'perspective' || !!vp.camera.isPerspectiveCamera) {
                return false;
            }
        }
        if (cachedNativeLabel && !cachedNativeLabel.isConnected) cachedNativeLabel = null;
        if (!cachedNativeLabel) cachedNativeLabel = document.querySelector('.top-standard');
        if (!cachedNativeLabel) return false;
        const txt = (cachedNativeLabel.textContent || '').trim().toLowerCase();
        return ['top', 'bottom', 'front', 'back', 'left', 'right'].some((label) => txt.includes(label));
    }

    /**
     * Synchronizes all OrbitControls quaternion fields to prevent snap-back damping.
     * @param {object} ctrl
     * @param {object} q
     * @returns {void}
     */
    function syncControlsQuaternion(ctrl, q) {
        if (!ctrl || !q) return;
        const fields = ['quaternion', 'quaternionEnd', 'snaplessQuaternion', 'snappedQuaternion'];
        for (const field of fields) {
            if (ctrl[field] && typeof ctrl[field].copy === 'function') {
                ctrl[field].copy(q);
            }
        }
    }

    /**
     * Zeros OrbitControls pan/focal offset vectors.
     * @param {object} ctrl
     * @param {boolean} includeFocal
     * @returns {void}
     */
    function zeroControlsOffsets(ctrl, includeFocal) {
        if (!ctrl) return;
        const keys = includeFocal
            ? ['panOffset', 'panOffsetEnd', 'focalOffset', 'focalOffsetEnd']
            : ['panOffset', 'panOffsetEnd'];
        for (const key of keys) {
            if (ctrl[key] && typeof ctrl[key].set === 'function') {
                ctrl[key].set(0, 0, 0);
            }
        }
    }

    /**
     * Commits OrbitControls updates and marks the viewport for rendering.
     * @param {object} vp
     * @param {object} ctrl
     * @returns {void}
     */
    function commitControlsUpdate(vp, ctrl) {
        if (ctrl && typeof ctrl.update === 'function') {
            try { ctrl.update(); } catch (e) {}
        }
        if (ctrl && typeof ctrl.setNeedsUpdate === 'function') {
            try { ctrl.setNeedsUpdate(); } catch (e) {}
        }
        if (vp) vp.needsRender = true;
    }

    /**
     * Cancels all pending HUD indicator timers and removes the DOM element.
     * @returns {void}
     */
    function clearCustomViewIndicator() {
        if (indicatorStartTimer) {
            clearTimeout(indicatorStartTimer);
            indicatorStartTimer = null;
        }
        if (indicatorRemoveTimer) {
            clearTimeout(indicatorRemoveTimer);
            indicatorRemoveTimer = null;
        }
        if (cameraCheckFrameId) {
            cancelAnimationFrame(cameraCheckFrameId);
            cameraCheckFrameId = null;
        }
        if (customIndicatorEl) {
            customIndicatorEl.remove();
            customIndicatorEl = null;
        }
    }

    /**
     * Starts monitoring camera drift to hide the HUD view indicator on manual navigation.
     * @param {HTMLElement} indicatorEl
     * @returns {void}
     */
    function startIndicatorDriftWatch(indicatorEl) {
        const vp = getViewport();
        if (!vp || !vp.camera) return;

        let initialPos = null;
        let initialQuat = null;

        const checkCameraMoved = () => {
            if (customIndicatorEl !== indicatorEl) return;

            if (cachedNativeLabel && !cachedNativeLabel.isConnected) cachedNativeLabel = null;
            if (!cachedNativeLabel) cachedNativeLabel = document.querySelector('.top-standard');
            const isNativeVisible = cachedNativeLabel
                && cachedNativeLabel.closest('.left-1\\/2')
                && window.getComputedStyle(cachedNativeLabel).opacity !== '0';
            indicatorEl.style.top = isNativeVisible ? '74px' : '48px';

            const pos = vp.camera.position;
            const quat = vp.camera.quaternion;
            if (!pos || !quat) {
                cameraCheckFrameId = requestAnimationFrame(checkCameraMoved);
                return;
            }
            if (!initialPos || !initialQuat) {
                initialPos = { x: pos.x, y: pos.y, z: pos.z };
                initialQuat = { x: quat.x, y: quat.y, z: quat.z, w: quat.w };
                cameraCheckFrameId = requestAnimationFrame(checkCameraMoved);
                return;
            }

            const dx = pos.x - initialPos.x;
            const dy = pos.y - initialPos.y;
            const dz = pos.z - initialPos.z;
            const posDistSq = dx * dx + dy * dy + dz * dz;
            const quatDiff = Math.abs(quat.x - initialQuat.x)
                + Math.abs(quat.y - initialQuat.y)
                + Math.abs(quat.z - initialQuat.z)
                + Math.abs(quat.w - initialQuat.w);

            if (posDistSq > 1e-6 || quatDiff > 1e-3) {
                cameraCheckFrameId = null;
                indicatorEl.style.opacity = '0';
                activeBookmarkId = null;
                indicatorRemoveTimer = setTimeout(() => {
                    indicatorRemoveTimer = null;
                    if (customIndicatorEl === indicatorEl) {
                        indicatorEl.remove();
                        customIndicatorEl = null;
                    }
                }, INDICATOR_FADE_MS);
                window.dispatchEvent(new CustomEvent('pcmc-camera-bookmark-unloaded'));
                return;
            }
            cameraCheckFrameId = requestAnimationFrame(checkCameraMoved);
        };

        const waitTime = Math.max(sanitizeDuration(state.transitionDurationMs) + 100, 100);
        indicatorStartTimer = setTimeout(() => {
            indicatorStartTimer = null;
            if (customIndicatorEl === indicatorEl) {
                cameraCheckFrameId = requestAnimationFrame(checkCameraMoved);
            }
        }, waitTime);
    }

    /**
     * Renders the HUD label for an active camera bookmark safely without HTML injection.
     * @param {string} name
     * @param {boolean} isOrtho
     * @returns {void}
     */
    function showCustomViewIndicator(name, isOrtho) {
        clearCustomViewIndicator();

        const wrapper = document.createElement('div');
        wrapper.className = 'flex -translate-x-1/2 items-center gap-0.5 transition-all duration-75 ease-out absolute left-1/2';
        wrapper.style.cssText = 'top: 48px; z-index: 8990; pointer-events: none; opacity: 1;';

        const pill = document.createElement('div');
        pill.className = 'p-1 rounded-lg bg-black-800-alpha flex gap-0.5';

        const inner = document.createElement('div');
        inner.className = 'flex gap-2 justify-center items-center px-2 py-1 bg-transparent rounded text-black-300';

        const iconWrap = document.createElement('span');
        iconWrap.style.cssText = 'display:inline-flex; align-items:center;';
        iconWrap.innerHTML = INDICATOR_SVG;

        const label = document.createElement('span');
        label.textContent = isOrtho ? `${name} (${t('lbl_ortho_suffix')})` : name;

        inner.append(iconWrap, label);
        pill.appendChild(inner);
        wrapper.appendChild(pill);
        document.body.appendChild(wrapper);
        customIndicatorEl = wrapper;

        startIndicatorDriftWatch(wrapper);
    }

    /**
     * Clamps saved window coordinates so the window stays reachable on screen.
     * @param {boolean} collapsed
     * @returns {{top:number, left:number, width:number, height:number}}
     */
    function getClampedWindowPos(collapsed) {
        const pos = sanitizeWindowPos(state.windowPos);
        const maxLeft = Math.max(0, window.innerWidth - (collapsed ? 120 : Math.min(pos.width, window.innerWidth)));
        const maxTop = Math.max(0, window.innerHeight - 60);
        return {
            top: Math.min(Math.max(0, pos.top), maxTop),
            left: Math.min(Math.max(0, pos.left), maxLeft),
            width: pos.width,
            height: pos.height
        };
    }

    /**
     * Injects stylesheet once for this mod.
     * @returns {void}
     */
    function injectStyles() {
        const existing = document.getElementById(STYLE_EL_ID);
        if (existing) existing.remove();
        const styleEl = document.createElement('style');
        styleEl.id = STYLE_EL_ID;
        styleEl.textContent = STYLES_CSS;
        document.head.appendChild(styleEl);
    }

    /**
     * Injects the ModPanel toggle button with the data-pcmc-panel-btn dock flag.
     * @returns {void}
     */
    function injectToggleButton() {
        const existing = document.getElementById(TOGGLE_BTN_ID);
        if (existing) existing.remove();

        const btn = document.createElement('button');
        btn.id = TOGGLE_BTN_ID;
        btn.className = 'pcmc-icon-btn';
        btn.setAttribute('data-pcmc-panel-btn', 'true');
        markModRoot(btn);
        btn.setAttribute('data-pcmc-title', t('toggle_tooltip'));
        btn.innerHTML = CAMERA_SVG;
        btn.onclick = (e) => {
            e.stopPropagation();
            toggleMainWindow();
        };
        document.body.appendChild(btn);
    }

    /**
     * Saves the current floating window bounds into state.
     * @returns {void}
     */
    function saveWindowPosition() {
        if (!mainWindowRef) return;
        const rect = mainWindowRef.getBoundingClientRect();
        state.windowPos.top = rect.top;
        state.windowPos.left = rect.left;
        if (!state.windowCollapsed) {
            state.windowPos.width = rect.width;
            state.windowPos.height = rect.height;
        }
        saveState();
    }

    /**
     * Toggles main window visibility.
     * @returns {void}
     */
    function toggleMainWindow() {
        if (mainWindowRef && document.body.contains(mainWindowRef)) {
            closeMainWindow();
        } else {
            openMainWindow();
        }
    }

    /**
     * Closes and removes the main floating window.
     * @returns {void}
     */
    function closeMainWindow() {
        if (!mainWindowRef) return;
        saveWindowPosition();
        state.windowVisible = false;
        saveState();
        mainWindowRef.remove();
        mainWindowRef = null;
    }

    /**
     * Destroys and re-opens the floating window in its current collapsed/expanded mode.
     * @returns {void}
     */
    function rebuildMainWindow() {
        if (!mainWindowRef || !document.body.contains(mainWindowRef)) return;
        saveWindowPosition();
        mainWindowRef.remove();
        mainWindowRef = null;
        openMainWindow();
    }

    /**
     * Switches the window to compact collapsed bar mode.
     * @returns {void}
     */
    function collapseWindow() {
        saveWindowPosition();
        state.windowCollapsed = true;
        saveState();
        if (mainWindowRef) {
            mainWindowRef.remove();
            mainWindowRef = null;
        }
        openMainWindow();
    }

    /**
     * Switches the window to full expanded mode.
     * @returns {void}
     */
    function expandWindow() {
        saveWindowPosition();
        state.windowCollapsed = false;
        saveState();
        if (mainWindowRef) {
            mainWindowRef.remove();
            mainWindowRef = null;
        }
        openMainWindow();
    }

    /**
     * Opens the floating bookmark window if PCMC_UI is present.
     * @returns {void}
     */
    function openMainWindow() {
        if (!window.PCMC_UI) {
            console.error('[CameraBookmarks] PCMC_UI Core is required.');
            return;
        }
        state.windowVisible = true;
        saveState();
        if (mainWindowRef && document.body.contains(mainWindowRef)) return;
        if (state.windowCollapsed) openCollapsedWindow();
        else openExpandedWindow();
    }

    /**
     * Opens the compact horizontal bookmark bar.
     * @returns {void}
     */
    function openCollapsedWindow() {
        const pos = getClampedWindowPos(true);
        const win = document.createElement('div');
        mainWindowRef = win;
        win.className = 'pcmc-window';
        markModRoot(win);
        win.style.cssText = `top:${pos.top}px; left:${pos.left}px; display:flex; flex-direction:row; width:auto; height:auto; min-width:unset; min-height:unset; overflow:visible;`;

        const bar = document.createElement('div');
        bar.className = 'pcmc-camera-collapsed';

        const expandBtn = document.createElement('button');
        expandBtn.className = 'pcmc-camera-collapsed-btn pcmc-collapsed-icon';
        expandBtn.title = t('expand_tooltip');
        expandBtn.innerHTML = CAMERA_SVG;
        expandBtn.onclick = (e) => {
            e.stopPropagation();
            expandWindow();
        };
        bar.appendChild(expandBtn);

        const pBookmarks = getProjectBookmarks();
        if (pBookmarks.length > 0) {
            const sep = document.createElement('div');
            sep.className = 'pcmc-camera-collapsed-sep';
            bar.appendChild(sep);

            pBookmarks.forEach((bookmark) => {
                const btn = document.createElement('button');
                btn.className = 'pcmc-camera-collapsed-btn';
                btn.textContent = bookmark.name;
                btn.title = t('load_bookmark_tooltip', { name: bookmark.name });
                btn.onclick = (e) => {
                    e.stopPropagation();
                    restoreBookmark(bookmark);
                };
                bar.appendChild(btn);
            });
        }

        win.appendChild(bar);
        document.body.appendChild(win);
        window.PCMC_UI.makeDraggable(win, bar);
        window.PCMC_UI.bringWindowToFront(win);
    }

    /**
     * Re-applies active translations across toggle button, floating window, and sidebar sections.
     * @returns {void}
     */
    function refreshLocalizedUI() {
        const toggleBtn = document.getElementById(TOGGLE_BTN_ID);
        if (toggleBtn) toggleBtn.setAttribute('data-pcmc-title', t('toggle_tooltip'));

        document.querySelectorAll('.pcmc-camera-coords-group, .pcmc-camera-presets-group').forEach((el) => el.remove());
        cameraInputs = null;
        cachedInputList = [];
        cachedPosZLabel = null;
        cachedPlayBtn = null;
        cachedSpeedInput = null;
        lastCamQuatSig = '';
        runSidebarTick();
        rebuildMainWindow();
    }

    /**
     * Cycles mod language override between Auto, EN, and RU without restarting Plasticity.
     * @returns {void}
     */
    function cycleLanguageOverride() {
        const current = sanitizeLangOverride(state.langOverride);
        const nextIdx = (LANG_OVERRIDE_MODES.indexOf(current) + 1) % LANG_OVERRIDE_MODES.length;
        state.langOverride = LANG_OVERRIDE_MODES[nextIdx];
        saveState();
        loadLanguage(state.langOverride);
        refreshLocalizedUI();
    }

    /**
     * Builds the header row for the expanded window.
     * @param {HTMLElement} win
     * @returns {HTMLElement}
     */
    function createExpandedHeader(win) {
        const header = document.createElement('div');
        header.className = 'pcmc-window-header';
        header.style.cssText = 'padding:10px 15px 0 15px; display:flex; align-items:center; justify-content:space-between; flex-shrink:0;';

        const titleEl = document.createElement('div');
        titleEl.textContent = t('mod_title');
        titleEl.style.cssText = 'font-weight:bold; color:rgb(var(--neutral-100)); font-size:13px; margin-bottom:6px; flex-grow:1;';

        const controls = document.createElement('div');
        controls.style.cssText = 'display:flex; align-items:center; gap:5px; margin-bottom:6px;';

        const langMode = sanitizeLangOverride(state.langOverride);
        const langModeLabel = t(`lang_mode_${langMode}`);
        const langBtn = document.createElement('button');
        langBtn.className = 'pcmc-camera-lang-btn';
        langBtn.textContent = langModeLabel;
        langBtn.title = t('lang_toggle_tooltip', { mode: langModeLabel });
        langBtn.onclick = (e) => {
            e.stopPropagation();
            cycleLanguageOverride();
        };

        const collapseBtn = document.createElement('button');
        collapseBtn.className = 'pcmc-icon-btn';
        collapseBtn.title = t('collapse_tooltip');
        collapseBtn.innerHTML = COLLAPSE_SVG;
        collapseBtn.onclick = collapseWindow;

        const pinBtn = document.createElement('button');
        pinBtn.className = 'pcmc-icon-btn';
        pinBtn.title = t('pin_tooltip');
        pinBtn.innerHTML = window.PCMC_IconManager ? window.PCMC_IconManager.getIcon('pin') : PIN_SVG;
        pinBtn.onclick = () => {
            win.classList.toggle('pcmc-pinned');
            pinBtn.classList.toggle('active');
        };

        const closeBtn = document.createElement('button');
        closeBtn.className = 'pcmc-icon-btn';
        closeBtn.title = t('close_tooltip');
        closeBtn.innerHTML = window.PCMC_IconManager ? window.PCMC_IconManager.getIcon('cross') : CROSS_SVG;
        closeBtn.onclick = closeMainWindow;

        controls.append(langBtn, collapseBtn, pinBtn, closeBtn);
        header.append(titleEl, controls);
        return header;
    }

    /**
     * Opens the full bookmark management window.
     * @returns {void}
     */
    function openExpandedWindow() {
        const pos = getClampedWindowPos(false);
        const win = document.createElement('div');
        mainWindowRef = win;
        win.className = 'pcmc-window';
        markModRoot(win);
        win.style.cssText = `top:${pos.top}px; left:${pos.left}px; width:${pos.width}px; height:${pos.height}px; display:flex; flex-direction:column;`;

        const header = createExpandedHeader(win);
        const contentWrap = document.createElement('div');
        contentWrap.style.cssText = 'display:flex; flex-direction:column; flex-grow:1; min-height:0; padding:10px;';

        const inputGroup = document.createElement('div');
        inputGroup.style.cssText = 'display:flex; gap:6px; margin-bottom:12px; flex-shrink:0;';

        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.placeholder = t('placeholder_name');
        nameInput.className = 'pcmc-input';
        nameInput.style.cssText = 'flex-grow:1; background:rgba(0,0,0,0.2); border:1px solid rgba(255,255,255,0.1); border-radius:4px; padding:4px 8px; color:#fff; font-size:12px; outline:none;';
        bindStopKeyPropagation(nameInput);

        const saveBtn = document.createElement('button');
        saveBtn.className = 'pcmc-btn pcmc-btn-primary';
        saveBtn.textContent = t('btn_save');
        saveBtn.style.cssText = 'padding:4px 12px; font-size:12px;';
        saveBtn.onclick = () => {
            saveBookmark(nameInput.value.trim());
            nameInput.value = '';
        };
        nameInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') saveBtn.click();
        });

        inputGroup.append(nameInput, saveBtn);
        contentWrap.appendChild(inputGroup);

        const scrollArea = document.createElement('div');
        scrollArea.className = 'pcmc-scroll-area pcmc-camera-bookmarks-list';
        scrollArea.style.cssText = 'display:flex; flex-direction:column; gap:6px; flex-grow:1; min-height:0; overflow-y:auto;';
        contentWrap.appendChild(scrollArea);

        win.append(header, contentWrap);
        document.body.appendChild(win);

        window.PCMC_UI.makeDraggable(win, header);
        window.PCMC_UI.makeResizable(win, {
            minWidth: 260,
            minHeight: 200,
            handles: 'right, bottom, bottom-right',
            onResizeEnd: () => {
                state.windowPos.width = win.offsetWidth;
                state.windowPos.height = win.offsetHeight;
                saveState();
            }
        });
        window.PCMC_UI.bringWindowToFront(win);
        renderList();
    }

    /**
     * Captures OrbitControls and camera transforms without deprecated memento blobs.
     * @param {object} vp
     * @returns {{controlsData: object|null, cameraData: object|null}}
     */
    function captureCameraState(vp) {
        let controlsData = null;
        let cameraData = null;

        const ctrl = vp.orbitControls || vp.controls;
        if (ctrl && ctrl.target && ctrl.quaternion) {
            const candidate = {
                target: [ctrl.target.x, ctrl.target.y, ctrl.target.z],
                quaternion: [ctrl.quaternion.x, ctrl.quaternion.y, ctrl.quaternion.z, ctrl.quaternion.w],
                radius: isFiniteNumber(ctrl.radius) ? ctrl.radius : DEFAULT_RADIUS,
                zoom: isFiniteNumber(ctrl.zoom) ? ctrl.zoom : 1,
                focalOffset: ctrl.focalOffset
                    ? [ctrl.focalOffset.x, ctrl.focalOffset.y, ctrl.focalOffset.z]
                    : null
            };
            if (validateArray(candidate.target, 3) && validateArray(candidate.quaternion, 4)) {
                if (candidate.focalOffset && !validateArray(candidate.focalOffset, 3)) {
                    candidate.focalOffset = null;
                }
                controlsData = candidate;
            }
        }

        if (vp.camera && vp.camera.position && vp.camera.quaternion) {
            cameraData = sanitizeCameraData({
                position: [vp.camera.position.x, vp.camera.position.y, vp.camera.position.z],
                quaternion: [vp.camera.quaternion.x, vp.camera.quaternion.y, vp.camera.quaternion.z, vp.camera.quaternion.w],
                fov: vp.camera.fov,
                zoom: vp.camera.zoom
            });
        }

        return { controlsData, cameraData };
    }

    /**
     * Determines whether a saved bookmark represents an orthographic view.
     * @param {object} bookmark
     * @returns {boolean}
     */
    function resolveTargetIsOrtho(bookmark) {
        if (bookmark.isOrthographic !== undefined) return !!bookmark.isOrthographic;
        if (bookmark.memento && bookmark.memento.camera) {
            return bookmark.memento.camera.mode === 'orthographic';
        }
        return bookmark.fov === 0 || !!(bookmark.cameraData && bookmark.cameraData.fov === 0);
    }

    /**
     * Switches viewport projection mode if it differs from the bookmark target.
     * @param {object} vp
     * @param {boolean} targetIsOrtho
     * @returns {void}
     */
    function ensureProjectionMode(vp, targetIsOrtho) {
        if (!vp.camera || isCurrentlyOrthographic() === targetIsOrtho) return;
        debugLog('Toggling perspective/orthographic mode...');
        if (typeof vp.togglePerspective === 'function') {
            vp.togglePerspective();
        } else if (window.PCMC_Editor && typeof window.PCMC_Editor.togglePerspective === 'function') {
            window.PCMC_Editor.togglePerspective();
        }
    }

    /**
     * Cancels any active bookmark transition animation frame.
     * @returns {void}
     */
    function cancelTransitionAnimation() {
        if (transitionFrameId) {
            cancelAnimationFrame(transitionFrameId);
            transitionFrameId = null;
        }
    }

    /**
     * Applies bookmark controls state immediately (used for ortho views and 0ms transitions).
     * @param {object} ctrl
     * @param {object} cd
     * @returns {void}
     */
    function snapCameraControls(ctrl, cd) {
        cancelTransitionAnimation();
        zeroControlsOffsets(ctrl, false);

        if (ctrl.target && typeof ctrl.target.set === 'function') {
            ctrl.target.set(cd.target[0], cd.target[1], cd.target[2]);
        }
        if (ctrl.targetEnd && typeof ctrl.targetEnd.set === 'function') {
            ctrl.targetEnd.set(cd.target[0], cd.target[1], cd.target[2]);
        }
        if (ctrl.quaternion && typeof ctrl.quaternion.set === 'function') {
            ctrl.quaternion.set(cd.quaternion[0], cd.quaternion[1], cd.quaternion[2], cd.quaternion[3]);
            syncControlsQuaternion(ctrl, ctrl.quaternion);
        }
        if (isFiniteNumber(cd.radius)) {
            ctrl.radius = cd.radius;
            if (isFiniteNumber(ctrl.radiusEnd)) ctrl.radiusEnd = cd.radius;
        }
        if (isFiniteNumber(cd.zoom) && cd.zoom > 0) {
            ctrl.zoom = cd.zoom;
            if (isFiniteNumber(ctrl.zoomEnd)) ctrl.zoomEnd = cd.zoom;
        }
        const fx = validateArray(cd.focalOffset, 3) ? cd.focalOffset : [0, 0, 0];
        if (ctrl.focalOffset && typeof ctrl.focalOffset.set === 'function') {
            ctrl.focalOffset.set(fx[0], fx[1], fx[2]);
        }
        if (ctrl.focalOffsetEnd && typeof ctrl.focalOffsetEnd.set === 'function') {
            ctrl.focalOffsetEnd.set(fx[0], fx[1], fx[2]);
        }
    }

    /**
     * Runs a smooth Cubic Ease-In-Out camera transition animation.
     * @param {object} vp
     * @param {object} ctrl
     * @param {object} bookmark
     * @param {object} cd
     * @param {object|null} safeCam
     * @param {boolean} targetIsOrtho
     * @returns {boolean} True when animation started successfully.
     */
    function animateCameraTransition(vp, ctrl, bookmark, cd, safeCam, targetIsOrtho) {
        const Vector3 = vp.camera && vp.camera.position && vp.camera.position.constructor;
        const Quaternion = vp.camera && vp.camera.quaternion && vp.camera.quaternion.constructor;
        if (!Vector3 || !Quaternion) return false;

        cancelTransitionAnimation();

        const startTarget = new Vector3(ctrl.target.x, ctrl.target.y, ctrl.target.z);
        const startQuat = new Quaternion(ctrl.quaternion.x, ctrl.quaternion.y, ctrl.quaternion.z, ctrl.quaternion.w);
        const startRadius = isFiniteNumber(ctrl.radius) ? ctrl.radius : DEFAULT_RADIUS;
        const startZoom = isFiniteNumber(ctrl.zoom) ? ctrl.zoom : (vp.camera.zoom || 1);
        const startFocal = validateArray(ctrl.focalOffset ? [ctrl.focalOffset.x, ctrl.focalOffset.y, ctrl.focalOffset.z] : null, 3)
            ? new Vector3(ctrl.focalOffset.x, ctrl.focalOffset.y, ctrl.focalOffset.z)
            : null;
        const startCamPos = new Vector3(vp.camera.position.x, vp.camera.position.y, vp.camera.position.z);
        const startCamQuat = new Quaternion(vp.camera.quaternion.x, vp.camera.quaternion.y, vp.camera.quaternion.z, vp.camera.quaternion.w);
        const startFov = isFiniteNumber(vp.camera.fov) ? vp.camera.fov : (vp.fov || 20);

        const endTarget = new Vector3(cd.target[0], cd.target[1], cd.target[2]);
        const endQuat = new Quaternion(cd.quaternion[0], cd.quaternion[1], cd.quaternion[2], cd.quaternion[3]);
        const endRadius = isFiniteNumber(cd.radius) ? cd.radius : startRadius;
        const endZoom = (isFiniteNumber(cd.zoom) && cd.zoom > 0) ? cd.zoom : startZoom;
        const endFocal = validateArray(cd.focalOffset, 3)
            ? new Vector3(cd.focalOffset[0], cd.focalOffset[1], cd.focalOffset[2])
            : null;
        const endCamPos = safeCam ? new Vector3(safeCam.position[0], safeCam.position[1], safeCam.position[2]) : null;
        const endCamQuat = safeCam ? new Quaternion(safeCam.quaternion[0], safeCam.quaternion[1], safeCam.quaternion[2], safeCam.quaternion[3]) : null;
        const endFov = (!targetIsOrtho && isFiniteNumber(bookmark.fov) && bookmark.fov > 0) ? bookmark.fov : startFov;

        const durationMs = sanitizeDuration(state.transitionDurationMs);
        const startTime = performance.now();
        const easeInOutCubic = (tVal) => (tVal < 0.5 ? 4 * tVal * tVal * tVal : 1 - Math.pow(-2 * tVal + 2, 3) / 2);

        const finish = () => {
            transitionFrameId = null;
            snapCameraControls(ctrl, cd);
            if (startFov !== endFov && endFov > 0) {
                vp.camera.fov = endFov;
                vp.fov = endFov;
            }
            vp.camera.zoom = endZoom;
            vp.camera.updateProjectionMatrix();
            zeroControlsOffsets(ctrl, false);
            commitControlsUpdate(vp, ctrl);
        };

        const tick = () => {
            const elapsed = performance.now() - startTime;
            const progress = Math.min(elapsed / durationMs, 1);
            const easeT = easeInOutCubic(progress);

            if (typeof ctrl.target.copy === 'function') ctrl.target.copy(startTarget).lerp(endTarget, easeT);
            if (typeof ctrl.quaternion.copy === 'function') ctrl.quaternion.copy(startQuat).slerp(endQuat, easeT);
            ctrl.radius = startRadius + (endRadius - startRadius) * easeT;
            ctrl.zoom = startZoom + (endZoom - startZoom) * easeT;
            if (ctrl.focalOffset && startFocal && endFocal) {
                ctrl.focalOffset.copy(startFocal).lerp(endFocal, easeT);
            }

            if (ctrl.targetEnd) ctrl.targetEnd.copy(ctrl.target);
            syncControlsQuaternion(ctrl, ctrl.quaternion);
            ctrl.radiusEnd = ctrl.radius;
            ctrl.zoomEnd = ctrl.zoom;
            if (ctrl.focalOffsetEnd && ctrl.focalOffset) ctrl.focalOffsetEnd.copy(ctrl.focalOffset);

            if (endCamPos && endCamQuat) {
                vp.camera.position.copy(startCamPos).lerp(endCamPos, easeT);
                vp.camera.quaternion.copy(startCamQuat).slerp(endCamQuat, easeT);
            }
            if (startFov !== endFov) vp.camera.fov = startFov + (endFov - startFov) * easeT;
            vp.camera.zoom = ctrl.zoom;
            vp.camera.updateProjectionMatrix();
            commitControlsUpdate(vp, ctrl);

            if (progress < 1) {
                transitionFrameId = requestAnimationFrame(tick);
            } else {
                finish();
            }
        };

        transitionFrameId = requestAnimationFrame(tick);
        return true;
    }

    /**
     * Applies cameraData directly when not animating or in orthographic mode.
     * @param {object} vp
     * @param {object|null} safeCam
     * @param {boolean} targetIsOrtho
     * @param {boolean} isAnimating
     * @returns {boolean} True when cameraData was applied.
     */
    function applyCameraDataImmediate(vp, safeCam, targetIsOrtho, isAnimating) {
        const cam = vp.camera;
        if (!safeCam || !cam) return false;

        if (targetIsOrtho) {
            cam.position.set(safeCam.position[0], safeCam.position[1], safeCam.position[2]);
            cam.quaternion.set(safeCam.quaternion[0], safeCam.quaternion[1], safeCam.quaternion[2], safeCam.quaternion[3]);
        }
        if (!isAnimating && !targetIsOrtho && isFiniteNumber(safeCam.fov) && safeCam.fov > 0) {
            cam.fov = safeCam.fov;
        }
        if (!isAnimating && isFiniteNumber(safeCam.zoom) && safeCam.zoom > 0) {
            cam.zoom = safeCam.zoom;
        }
        if (typeof cam.updateProjectionMatrix === 'function') {
            cam.updateProjectionMatrix();
        }
        return true;
    }

    /**
     * Applies a saved bookmark to the active viewport with validation and HUD feedback.
     * @param {object} vp
     * @param {object} bookmark
     * @returns {boolean}
     */
    function applyCameraState(vp, bookmark) {
        if (!vp || !isPlainObject(bookmark)) return false;

        const ctrl = vp.orbitControls || vp.controls;
        const targetIsOrtho = resolveTargetIsOrtho(bookmark);
        const safeCam = sanitizeCameraData(bookmark.cameraData);
        const durationMs = sanitizeDuration(state.transitionDurationMs);
        let applied = false;
        let isAnimating = false;

        ensureProjectionMode(vp, targetIsOrtho);
        debugLog(`Restoring "${bookmark.name}" (targetOrtho=${targetIsOrtho})`);

        const cd = bookmark.controlsData;
        if (ctrl && isPlainObject(cd) && validateArray(cd.target, 3) && validateArray(cd.quaternion, 4)) {
            const shouldAnimate = !targetIsOrtho && durationMs > 0;
            if (shouldAnimate) {
                isAnimating = animateCameraTransition(vp, ctrl, bookmark, cd, safeCam, targetIsOrtho);
                if (!isAnimating) snapCameraControls(ctrl, cd);
            } else {
                snapCameraControls(ctrl, cd);
            }
            applied = true;
        }

        if (applyCameraDataImmediate(vp, safeCam, targetIsOrtho, isAnimating)) {
            applied = true;
        }
        if (!applied) return false;

        commitControlsUpdate(vp, ctrl);
        if (!isAnimating && !targetIsOrtho && isFiniteNumber(bookmark.fov) && bookmark.fov > 0) {
            vp.fov = bookmark.fov;
        }

        activeBookmarkId = bookmark.id;
        showCustomViewIndicator(bookmark.name, targetIsOrtho);
        window.dispatchEvent(new CustomEvent('pcmc-camera-bookmark-loaded', {
            detail: { bookmarkId: bookmark.id, name: bookmark.name }
        }));
        return true;
    }

    /**
     * Captures and saves a new camera bookmark for the active project.
     * @param {string} name
     * @returns {void}
     */
    function saveBookmark(name) {
        const pBookmarks = getProjectBookmarks();
        const isOrtho = isCurrentlyOrthographic();
        const finalName = name || `Cam_${pBookmarks.length + 1}${isOrtho ? '_Ortho' : ''}`;
        try {
            const vp = getViewport();
            if (!vp) {
                notify(t('err_no_viewport'), 'error');
                return;
            }
            const details = captureCameraState(vp);
            if (!details.controlsData && !details.cameraData) {
                notify(t('err_corrupted_camera'), 'error');
                return;
            }
            const entry = buildBookmarkObject(
                finalName,
                details.controlsData,
                details.cameraData,
                vp.fov,
                isOrtho
            );
            pBookmarks.push(entry);
            saveState();
            renderList();
            notify(t('msg_saved', { name: finalName }), 'success');
        } catch (e) {
            console.error('[CameraBookmarks] Save error:', e);
            notify(t('err_save_failed'), 'error');
        }
    }

    /**
     * Restores a saved bookmark by object reference.
     * @param {object} bookmark
     * @param {boolean} [silent=false]
     * @returns {void}
     */
    function restoreBookmark(bookmark, silent = false) {
        if (isAutoOrbiting) stopAutoOrbit();
        try {
            const vp = getViewport();
            if (!vp) {
                if (!silent) notify(t('err_no_viewport'), 'error');
                return;
            }
            const success = applyCameraState(vp, bookmark);
            if (success) {
                if (!silent) notify(t('msg_loaded', { name: bookmark.name }), 'info');
            } else if (!silent) {
                notify(t('err_restore_failed'), 'error');
            }
        } catch (e) {
            console.error('[CameraBookmarks] Restore error:', e);
            if (!silent) notify(t('err_restore_failed'), 'error');
        }
    }

    /**
     * Overwrites an existing bookmark with the current validated camera pose.
     * @param {string} id
     * @returns {void}
     */
    function updateBookmark(id) {
        const pBookmarks = getProjectBookmarks();
        const idx = pBookmarks.findIndex((b) => b.id === id);
        if (idx === -1) {
            notify(t('err_bookmark_not_found'), 'warning');
            return;
        }
        try {
            const vp = getViewport();
            if (!vp) {
                notify(t('err_no_viewport'), 'error');
                return;
            }
            const details = captureCameraState(vp);
            if (!details.controlsData && !details.cameraData) {
                notify(t('err_corrupted_camera'), 'error');
                return;
            }
            const existing = pBookmarks[idx];
            pBookmarks[idx] = buildBookmarkObject(
                existing.name,
                details.controlsData,
                details.cameraData,
                vp.fov,
                isCurrentlyOrthographic(),
                existing.id
            );
            saveState();
            notify(t('msg_updated', { name: pBookmarks[idx].name }), 'success');
        } catch (e) {
            console.error('[CameraBookmarks] Update error:', e);
            notify(t('err_update_failed'), 'error');
        }
    }

    /**
     * Commits a renamed bookmark if the trimmed name is non-empty.
     * @param {string} id
     * @param {string|null} rawName
     * @returns {void}
     */
    function commitBookmarkRename(id, rawName) {
        if (typeof rawName !== 'string') return;
        const trimmed = rawName.trim();
        if (!trimmed) return;
        const pBookmarks = getProjectBookmarks();
        const item = pBookmarks.find((b) => b.id === id);
        if (!item) return;
        item.name = trimmed;
        saveState();
        renderList();
        notify(t('msg_renamed', { name: trimmed }), 'success');
    }

    /**
     * Opens an inline input inside a bookmark row when PCMC_UI.showPrompt is unavailable.
     * @param {string} id
     * @param {HTMLElement} rowEl
     * @param {string} currentName
     * @returns {void}
     */
    function startInlineRename(id, rowEl, currentName) {
        const nameSpan = rowEl.querySelector('.pcmc-camera-bookmark-name');
        if (!nameSpan) return;

        const input = document.createElement('input');
        input.type = 'text';
        input.value = currentName;
        input.className = 'pcmc-camera-rename-input';
        bindStopKeyPropagation(input);
        input.addEventListener('click', (e) => e.stopPropagation());

        let finished = false;
        const finish = (apply) => {
            if (finished) return;
            finished = true;
            if (apply) {
                commitBookmarkRename(id, input.value);
            } else {
                renderList();
            }
        };

        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') finish(true);
            if (e.key === 'Escape') finish(false);
        });
        input.addEventListener('blur', () => finish(true));

        nameSpan.replaceWith(input);
        input.focus();
        input.select();
    }

    /**
     * Renames a bookmark using PCMC_UI.showPrompt (no native browser prompt).
     * @param {string} id
     * @param {HTMLElement} [rowEl]
     * @returns {void}
     */
    function renameBookmark(id, rowEl) {
        const pBookmarks = getProjectBookmarks();
        const item = pBookmarks.find((b) => b.id === id);
        if (!item) return;

        if (window.PCMC_UI && typeof window.PCMC_UI.showPrompt === 'function') {
            window.PCMC_UI.showPrompt(t('prompt_rename'), item.name, (newName) => {
                commitBookmarkRename(id, newName);
            });
            return;
        }
        if (rowEl) startInlineRename(id, rowEl, item.name);
    }

    /**
     * Deletes a bookmark by ID and clears active HUD state if it was active.
     * @param {string} id
     * @returns {void}
     */
    function deleteBookmark(id) {
        const key = getActiveProjectKey();
        const list = state.projectBookmarks[key];
        if (!Array.isArray(list)) return;

        const next = list.filter((b) => b.id !== id);
        if (next.length === list.length) {
            notify(t('err_bookmark_not_found'), 'warning');
            return;
        }
        state.projectBookmarks[key] = next;
        saveState();

        if (activeBookmarkId === id) {
            activeBookmarkId = null;
            clearCustomViewIndicator();
            window.dispatchEvent(new CustomEvent('pcmc-camera-bookmark-unloaded'));
        }
        renderList();
        notify(t('msg_deleted'), 'info');
    }

    /**
     * Builds a single bookmark list item row.
     * @param {object} bookmark
     * @returns {HTMLElement}
     */
    function createBookmarkRow(bookmark) {
        const item = document.createElement('div');
        item.className = 'pcmc-camera-bookmark-item';
        item.title = t('restore_item_tooltip');
        item.onclick = (e) => {
            if (e.target.closest('.pcmc-camera-bookmark-actions')) return;
            if (e.target.closest('.pcmc-camera-rename-input')) return;
            restoreBookmark(bookmark);
        };

        const nameSpan = document.createElement('span');
        nameSpan.className = 'pcmc-camera-bookmark-name';
        nameSpan.textContent = bookmark.name;

        const actions = document.createElement('div');
        actions.className = 'pcmc-camera-bookmark-actions';

        const updateBtn = document.createElement('button');
        updateBtn.className = 'pcmc-icon-btn';
        updateBtn.title = t('update_bookmark_tooltip');
        updateBtn.innerHTML = UPDATE_SVG;
        updateBtn.onclick = (e) => {
            e.stopPropagation();
            updateBookmark(bookmark.id);
        };

        const renameBtn = document.createElement('button');
        renameBtn.className = 'pcmc-icon-btn';
        renameBtn.title = t('rename_bookmark_tooltip');
        renameBtn.innerHTML = EDIT_SVG;
        renameBtn.onclick = (e) => {
            e.stopPropagation();
            renameBookmark(bookmark.id, item);
        };

        const deleteBtn = document.createElement('button');
        deleteBtn.className = 'pcmc-icon-btn';
        deleteBtn.style.color = 'rgb(var(--supporting, 219 39 119))';
        deleteBtn.title = t('delete_bookmark_tooltip');
        deleteBtn.innerHTML = DELETE_SVG;
        deleteBtn.onclick = (e) => {
            e.stopPropagation();
            deleteBookmark(bookmark.id);
        };

        actions.append(updateBtn, renameBtn, deleteBtn);
        item.append(nameSpan, actions);
        return item;
    }

    /**
     * Re-renders expanded list, inline sidebar buttons, and collapsed bar if open.
     * @returns {void}
     */
    function renderList() {
        renderInlineBookmarks();
        const listContainer = mainWindowRef ? mainWindowRef.querySelector('.pcmc-camera-bookmarks-list') : null;
        if (listContainer) {
            listContainer.innerHTML = '';
            const pBookmarks = getProjectBookmarks();
            if (pBookmarks.length === 0) {
                const emptyMsg = document.createElement('div');
                emptyMsg.style.cssText = 'text-align:center; color:rgba(255,255,255,0.3); font-size:12px; padding:20px;';
                emptyMsg.textContent = t('empty_bookmarks');
                listContainer.appendChild(emptyMsg);
            } else {
                pBookmarks.forEach((b) => listContainer.appendChild(createBookmarkRow(b)));
            }
        }
        if (state.windowCollapsed && mainWindowRef && document.body.contains(mainWindowRef)) {
            rebuildMainWindow();
        }
    }

    /**
     * Updates the Auto Orbit play/pause button styling and SVG icon.
     * @param {HTMLElement|null} btn
     * @returns {void}
     */
    function updateOrbitButtonUI(btn) {
        if (!btn) return;
        btn.innerHTML = isAutoOrbiting ? PAUSE_SVG : PLAY_SVG;
        btn.style.color = isAutoOrbiting ? 'rgb(var(--accent-500, 237 157 61))' : '';
        btn.style.background = isAutoOrbiting ? 'rgba(237, 157, 61, 0.1)' : 'rgba(255, 255, 255, 0.05)';
    }

    /**
     * Stops Auto Orbit and hard-syncs OrbitControls state to prevent snap-back jumps.
     * @returns {void}
     */
    function stopAutoOrbit() {
        isAutoOrbiting = false;
        if (autoOrbitStartTimer) {
            clearTimeout(autoOrbitStartTimer);
            autoOrbitStartTimer = null;
        }
        if (autoOrbitFrameId) {
            cancelAnimationFrame(autoOrbitFrameId);
            autoOrbitFrameId = null;
        }
        lastExpectedPos = null;
        lastExpectedTarget = null;

        const vp = getViewport();
        const ctrl = vp ? (vp.orbitControls || vp.controls) : null;
        if (vp && vp.camera && ctrl) {
            const Vector3 = vp.camera.position.constructor;
            if (Vector3) {
                const forward = new Vector3(0, 0, -1).applyQuaternion(vp.camera.quaternion);
                const targetDist = isFiniteNumber(ctrl.radius) ? ctrl.radius : DEFAULT_RADIUS;
                if (ctrl.target && typeof ctrl.target.copy === 'function') {
                    ctrl.target.copy(vp.camera.position).add(forward.multiplyScalar(targetDist));
                    if (ctrl.targetEnd) ctrl.targetEnd.copy(ctrl.target);
                }
                syncControlsQuaternion(ctrl, vp.camera.quaternion);
                zeroControlsOffsets(ctrl, true);
                commitControlsUpdate(vp, ctrl);
            }
        }
        updateOrbitButtonUI(getCachedPlayBtn());
    }

    /**
     * Starts Auto Orbit around the current target; returns false if blocked in ortho mode.
     * @returns {boolean}
     */
    function startAutoOrbit() {
        if (isAutoOrbiting) return true;
        if (isCurrentlyOrthographic()) {
            notify(t('warn_orbit_ortho'), 'warning');
            return false;
        }
        if (window.PCMC_Commands && typeof window.PCMC_Commands.execute === 'function') {
            try {
                window.PCMC_Commands.execute('viewport:focus');
            } catch (e) {
                console.warn('[CameraBookmarks] Focus command failed:', e);
            }
        }

        isAutoOrbiting = true;
        lastExpectedPos = null;
        lastExpectedTarget = null;
        updateOrbitButtonUI(getCachedPlayBtn());

        const tick = () => {
            if (!isAutoOrbiting) return;
            const vp = getViewport();
            const ctrl = vp ? (vp.orbitControls || vp.controls) : null;
            if (!vp || !vp.camera || !ctrl || isCurrentlyOrthographic()) {
                stopAutoOrbit();
                return;
            }
            const Vector3 = vp.camera.position.constructor;
            const Quaternion = vp.camera.quaternion.constructor;
            const Matrix4 = vp.camera.matrix.constructor;
            if (!Vector3 || !Quaternion || !Matrix4) {
                stopAutoOrbit();
                return;
            }

            if (lastExpectedPos && lastExpectedTarget) {
                const posDistSq = vp.camera.position.distanceToSquared(lastExpectedPos);
                const curTarget = ctrl.target ? new Vector3(ctrl.target.x, ctrl.target.y, ctrl.target.z) : new Vector3(0, 0, 0);
                if (posDistSq > 1e-4 || curTarget.distanceToSquared(lastExpectedTarget) > 1e-4) {
                    stopAutoOrbit();
                    return;
                }
            }

            const target = ctrl.target || { x: 0, y: 0, z: 0 };
            const pos = vp.camera.position;
            const up = vp.camera.up || new Vector3(0, 1, 0);
            const dir = new Vector3(pos.x - target.x, pos.y - target.y, pos.z - target.z);
            dir.applyAxisAngle(up, autoOrbitSpeed * 0.005);

            const eye = new Vector3(dir.x + target.x, dir.y + target.y, dir.z + target.z);
            const targetVec = new Vector3(target.x, target.y, target.z);
            vp.camera.position.copy(eye);

            const mat = new Matrix4();
            mat.lookAt(eye, targetVec, up);
            const q = new Quaternion().setFromRotationMatrix(mat);

            if (ctrl.target && typeof ctrl.target.copy === 'function') ctrl.target.copy(targetVec);
            if (ctrl.targetEnd && typeof ctrl.targetEnd.copy === 'function') ctrl.targetEnd.copy(targetVec);
            syncControlsQuaternion(ctrl, q);
            zeroControlsOffsets(ctrl, true);

            const radius = eye.distanceTo(targetVec);
            ctrl.radius = radius;
            if (isFiniteNumber(ctrl.radiusEnd)) ctrl.radiusEnd = radius;
            vp.camera.quaternion.copy(q);
            commitControlsUpdate(vp, ctrl);

            lastExpectedPos = eye.clone();
            lastExpectedTarget = targetVec.clone();
            updateCoordsFromCamera();
            autoOrbitFrameId = requestAnimationFrame(tick);
        };

        autoOrbitStartTimer = setTimeout(() => {
            autoOrbitStartTimer = null;
            if (isAutoOrbiting) autoOrbitFrameId = requestAnimationFrame(tick);
        }, ORBIT_START_DELAY_MS);
        return true;
    }

    /**
     * Returns the cached Auto Orbit play button, re-querying only if detached.
     * @returns {HTMLElement|null}
     */
    function getCachedPlayBtn() {
        if (cachedPlayBtn && !cachedPlayBtn.isConnected) cachedPlayBtn = null;
        if (!cachedPlayBtn && cachedPanel && cachedPanel.isConnected) {
            cachedPlayBtn = cachedPanel.querySelector('.pcmc-orbit-play-btn');
        }
        return cachedPlayBtn;
    }

    /**
     * Returns the cached Auto Orbit speed input, re-querying only if detached.
     * @returns {HTMLElement|null}
     */
    function getCachedSpeedInput() {
        if (cachedSpeedInput && !cachedSpeedInput.isConnected) cachedSpeedInput = null;
        if (!cachedSpeedInput && cachedPanel && cachedPanel.isConnected) {
            cachedSpeedInput = cachedPanel.querySelector('.pcmc-orbit-speed-input');
        }
        return cachedSpeedInput;
    }

    /**
     * Resolves and caches Plasticity's native Camera sidebar panel group.
     * @returns {HTMLElement|null}
     */
    function findCameraPanel() {
        if (cachedPanel && cachedPanel.isConnected) return cachedPanel;
        cachedPanel = null;
        const spans = document.querySelectorAll('span');
        for (const span of spans) {
            const matchesClass = span.classList.contains('text-overline') || span.classList.contains('text-black-400');
            if (matchesClass && span.textContent.trim() === 'Camera') {
                cachedPanel = span.closest('.group');
                return cachedPanel;
            }
        }
        return null;
    }

    /**
     * Applies orthographic zoom edit mapped from Pos Z input.
     * @param {object} vp
     * @param {object} ctrl
     * @param {number} value
     * @returns {void}
     */
    function applyOrthoZoom(vp, ctrl, value) {
        const zoomVal = Math.max(0.001, value);
        if (isFiniteNumber(ctrl.zoom)) ctrl.zoom = zoomVal;
        if (isFiniteNumber(ctrl.zoomEnd)) ctrl.zoomEnd = zoomVal;
        vp.camera.zoom = zoomVal;
        vp.camera.updateProjectionMatrix();
        commitControlsUpdate(vp, ctrl);
    }

    /**
     * Reads current position and target coordinates from inputs with camera fallbacks.
     * @param {object} vp
     * @param {object} ctrl
     * @returns {{posX:number, posY:number, posZ:number, tarX:number, tarY:number, tarZ:number}}
     */
    function readPositionAndTarget(vp, ctrl) {
        const numOr = (el, fallback) => {
            const val = el ? parseFloat(el.value) : NaN;
            return isFiniteNumber(val) ? val : fallback;
        };
        const tVec = ctrl.target || { x: 0, y: 0, z: 0 };
        return {
            posX: numOr(cameraInputs && cameraInputs.pos_x, vp.camera.position.x),
            posY: numOr(cameraInputs && cameraInputs.pos_y, vp.camera.position.y),
            posZ: numOr(cameraInputs && cameraInputs.pos_z, vp.camera.position.z),
            tarX: numOr(cameraInputs && cameraInputs.target_x, tVec.x),
            tarY: numOr(cameraInputs && cameraInputs.target_y, tVec.y),
            tarZ: numOr(cameraInputs && cameraInputs.target_z, tVec.z)
        };
    }

    /**
     * Applies Heading/Pitch/Bank change around the fixed OrbitControls target.
     * @param {object} vp
     * @param {object} ctrl
     * @param {string} prop
     * @param {number} valueDeg
     * @param {object} ctors
     * @returns {void}
     */
    function applyRotationEdit(vp, ctrl, prop, valueDeg, ctors) {
        // Read ground-truth angles from quaternion so stale input fields never cause jumps.
        const euler = new ctors.Euler().setFromQuaternion(vp.camera.quaternion, 'YXZ');
        let hRad = euler.y;
        let pRad = euler.x;
        let bRad = euler.z;
        if (prop === 'heading') hRad = valueDeg * DEG_TO_RAD;
        if (prop === 'pitch') pRad = valueDeg * DEG_TO_RAD;
        if (prop === 'bank') bRad = valueDeg * DEG_TO_RAD;

        const q = new ctors.Quaternion().setFromEuler(new ctors.Euler(pRad, hRad, bRad, 'YXZ'));
        vp.camera.quaternion.copy(q);
        syncControlsQuaternion(ctrl, q);

        const targetVec = ctrl.target ? ctrl.target.clone() : new ctors.Vector3(0, 0, 0);
        const forward = new ctors.Vector3(0, 0, -1).applyQuaternion(q);
        const radius = isFiniteNumber(ctrl.radius) ? Math.max(ctrl.radius, 0) : DEFAULT_RADIUS;
        vp.camera.position.copy(targetVec).sub(forward.multiplyScalar(radius));
    }

    /**
     * Applies a camera position edit and updates lookAt orientation unless eye matches target.
     * @param {object} vp
     * @param {object} ctrl
     * @param {object} coords
     * @param {object} ctors
     * @returns {void}
     */
    function applyPositionEdit(vp, ctrl, coords, ctors) {
        const eye = new ctors.Vector3(coords.posX, coords.posY, coords.posZ);
        const target = new ctors.Vector3(coords.tarX, coords.tarY, coords.tarZ);
        const up = vp.camera.up || new ctors.Vector3(0, 1, 0);

        vp.camera.position.copy(eye);
        const radius = eye.distanceTo(target);
        ctrl.radius = radius;
        if (isFiniteNumber(ctrl.radiusEnd)) ctrl.radiusEnd = radius;
        if (eye.distanceToSquared(target) < MIN_LOOKAT_DIST_SQ) return;

        const q = new ctors.Quaternion().setFromRotationMatrix(new ctors.Matrix4().lookAt(eye, target, up));
        syncControlsQuaternion(ctrl, q);
        vp.camera.quaternion.copy(q);
    }

    /**
     * Applies a camera target edit and re-orients camera unless target matches eye.
     * @param {object} vp
     * @param {object} ctrl
     * @param {object} coords
     * @param {object} ctors
     * @returns {void}
     */
    function applyTargetEdit(vp, ctrl, coords, ctors) {
        if (ctrl.target && typeof ctrl.target.set === 'function') {
            ctrl.target.set(coords.tarX, coords.tarY, coords.tarZ);
        }
        if (ctrl.targetEnd && typeof ctrl.targetEnd.set === 'function') {
            ctrl.targetEnd.set(coords.tarX, coords.tarY, coords.tarZ);
        }
        const eye = vp.camera.position;
        const target = new ctors.Vector3(coords.tarX, coords.tarY, coords.tarZ);
        if (eye.distanceToSquared(target) < MIN_LOOKAT_DIST_SQ) return;

        const up = vp.camera.up || new ctors.Vector3(0, 1, 0);
        const q = new ctors.Quaternion().setFromRotationMatrix(new ctors.Matrix4().lookAt(eye, target, up));
        syncControlsQuaternion(ctrl, q);
        vp.camera.quaternion.copy(q);
    }

    /**
     * Routes a coordinate input edit to the appropriate camera/controls updater.
     * @param {'pos'|'target'|'rot'} type
     * @param {string} prop
     * @param {number} value
     * @returns {void}
     */
    function applyCoordinateChange(type, prop, value) {
        if (!isFiniteNumber(value)) return;
        const vp = getViewport();
        const ctrl = vp ? (vp.orbitControls || vp.controls) : null;
        if (!vp || !vp.camera || !ctrl) return;

        if (isCurrentlyOrthographic() && type === 'pos' && prop === 'z') {
            applyOrthoZoom(vp, ctrl, value);
            return;
        }
        const ctors = {
            Vector3: vp.camera.position && vp.camera.position.constructor,
            Quaternion: vp.camera.quaternion && vp.camera.quaternion.constructor,
            Matrix4: vp.camera.matrix && vp.camera.matrix.constructor,
            Euler: vp.camera.rotation && vp.camera.rotation.constructor
        };
        if (!ctors.Vector3 || !ctors.Quaternion || !ctors.Matrix4 || !ctors.Euler) return;

        const coords = readPositionAndTarget(vp, ctrl);
        if (type === 'pos') coords[`pos${prop.toUpperCase()}`] = value;
        if (type === 'target') coords[`tar${prop.toUpperCase()}`] = value;

        if (type === 'rot') applyRotationEdit(vp, ctrl, prop, value, ctors);
        else if (type === 'pos') applyPositionEdit(vp, ctrl, coords, ctors);
        else if (type === 'target') applyTargetEdit(vp, ctrl, coords, ctors);

        commitControlsUpdate(vp, ctrl);
    }

    /**
     * Updates textContent only when changed to avoid redundant MutationObserver churn.
     * @param {HTMLElement|null} el
     * @param {string} value
     * @returns {void}
     */
    function setTextIfChanged(el, value) {
        if (el && el.textContent !== value) el.textContent = value;
    }

    /**
     * Updates an inline style property only when changed.
     * @param {HTMLElement|null} el
     * @param {string} prop
     * @param {string} value
     * @returns {void}
     */
    function setStyleIfChanged(el, prop, value) {
        if (el && el.style[prop] !== value) el.style[prop] = value;
    }

    /**
     * Updates an input value only when changed.
     * @param {HTMLInputElement|null} el
     * @param {string} value
     * @returns {void}
     */
    function setInputValueIfChanged(el, value) {
        if (el && el.value !== value) el.value = value;
    }

    /**
     * Toggles disabled state and opacity only when changed.
     * @param {HTMLElement|null} el
     * @param {boolean} isDisabled
     * @param {string} [cursorValue]
     * @returns {void}
     */
    function setControlDisabled(el, isDisabled, cursorValue) {
        if (!el) return;
        if (el.disabled !== isDisabled) el.disabled = isDisabled;
        setStyleIfChanged(el, 'opacity', isDisabled ? '0.3' : '1');
        if (cursorValue !== undefined) setStyleIfChanged(el, 'cursor', cursorValue);
    }

    /**
     * Refreshes sidebar coordinate fields from active viewport camera state.
     * @returns {void}
     */
    function updateCoordsFromCamera() {
        if (!cameraInputs || !cachedInputList.length || !cameraInputs.pos_x.isConnected) return;
        const vp = getViewport();
        if (!vp || !vp.camera) return;

        const ctrl = vp.orbitControls || vp.controls;
        const isOrtho = isCurrentlyOrthographic();

        if (isOrtho && isAutoOrbiting) {
            stopAutoOrbit();
            notify(t('warn_orbit_ortho'), 'warning');
        }

        setControlDisabled(getCachedPlayBtn(), isOrtho, isOrtho ? 'not-allowed' : 'pointer');
        setControlDisabled(getCachedSpeedInput(), isOrtho);
        setControlDisabled(cameraInputs.rot_heading, isOrtho);
        setControlDisabled(cameraInputs.rot_pitch, isOrtho);
        setControlDisabled(cameraInputs.rot_bank, isOrtho);
        setTextIfChanged(cachedPosZLabel, isOrtho ? t('lbl_zoom') : t('lbl_pos_z'));
        setControlDisabled(cameraInputs.pos_x, isOrtho);
        setControlDisabled(cameraInputs.pos_y, isOrtho);
        setControlDisabled(cameraInputs.target_z, isOrtho);

        const activeEl = document.activeElement;
        if (activeEl && activeEl.tagName === 'INPUT' && cachedInputList.includes(activeEl)) return;

        const now = Date.now();
        for (const input of cachedInputList) {
            const lastEdited = parseInt(input.dataset.lastEdited || '0', 10);
            if (now - lastEdited < EDIT_GUARD_MS || input.matches(':hover')) return;
        }

        const pos = vp.camera.position;
        if (pos) {
            setInputValueIfChanged(cameraInputs.pos_x, pos.x.toFixed(3));
            setInputValueIfChanged(cameraInputs.pos_y, pos.y.toFixed(3));
            const zVal = isOrtho ? (vp.camera.zoom || (ctrl && ctrl.zoom) || 1).toFixed(3) : pos.z.toFixed(3);
            setInputValueIfChanged(cameraInputs.pos_z, zVal);
        }
        const target = ctrl ? ctrl.target : null;
        if (target) {
            setInputValueIfChanged(cameraInputs.target_x, target.x.toFixed(3));
            setInputValueIfChanged(cameraInputs.target_y, target.y.toFixed(3));
            setInputValueIfChanged(cameraInputs.target_z, target.z.toFixed(3));
        }

        const q = vp.camera.quaternion;
        const Euler = vp.camera.rotation && vp.camera.rotation.constructor;
        if (Euler && q) {
            const qSig = `${q.x.toFixed(5)},${q.y.toFixed(5)},${q.z.toFixed(5)},${q.w.toFixed(5)}`;
            if (qSig !== lastCamQuatSig) {
                lastCamQuatSig = qSig;
                const euler = new Euler().setFromQuaternion(q, 'YXZ');
                setInputValueIfChanged(cameraInputs.rot_heading, (euler.y * RAD_TO_DEG).toFixed(3));
                setInputValueIfChanged(cameraInputs.rot_pitch, (euler.x * RAD_TO_DEG).toFixed(3));
                setInputValueIfChanged(cameraInputs.rot_bank, (euler.z * RAD_TO_DEG).toFixed(3));
            }
        }
    }

    /**
     * Builds a reusable collapsible sidebar section matching Plasticity styling.
     * @param {string} titleKey
     * @param {string} storageKey
     * @param {string} groupClass
     * @returns {{group:HTMLElement, content:HTMLElement}}
     */
    function createCollapsibleSection(titleKey, storageKey, groupClass) {
        const group = document.createElement('div');
        group.className = `${groupClass} flex flex-col border-t border-black-700 pt-2`;
        group.style.cssText = 'border-top:1px solid rgba(255,255,255,0.08); padding-top:8px;';
        markModRoot(group);
        bindStopSidebarPointer(group);

        const titleWrap = document.createElement('div');
        titleWrap.className = 'select-none flex items-center justify-between w-full cursor-pointer text-black-400 transition-colors';

        const titleText = document.createElement('div');
        titleText.className = 'text-overline line-clamp-1';
        titleText.textContent = t(titleKey);

        const chevron = document.createElement('div');
        chevron.style.cssText = 'display:flex; align-items:center; opacity:0.5;';
        chevron.innerHTML = CHEVRON_SVG;

        titleWrap.addEventListener('mouseenter', () => {
            titleWrap.style.color = 'rgb(200,200,200)';
            chevron.style.opacity = '1';
        });
        titleWrap.addEventListener('mouseleave', () => {
            titleWrap.style.color = '';
            chevron.style.opacity = '0.5';
        });

        const content = document.createElement('div');
        content.style.marginTop = '4px';

        let isExpanded = readLocalStorage(storageKey) !== 'false';
        const syncVisibility = () => {
            content.style.display = isExpanded ? 'flex' : 'none';
            const svg = chevron.querySelector('svg');
            if (svg) svg.style.transform = isExpanded ? 'rotate(0deg)' : 'rotate(-90deg)';
        };
        syncVisibility();

        titleWrap.onclick = () => {
            isExpanded = !isExpanded;
            syncVisibility();
            writeLocalStorage(storageKey, String(isExpanded));
        };

        titleWrap.append(titleText, chevron);
        group.append(titleWrap, content);
        return { group, content };
    }

    /**
     * Creates a single styled coordinate row inside the sidebar Camera Coordinates section.
     * @param {{labelKey:string, prop:string, type:string}} field
     * @returns {{row:HTMLElement, input:HTMLInputElement, labelSpan:HTMLSpanElement}}
     */
    function createCoordFieldRow(field) {
        const row = document.createElement('div');
        row.className = 'inline-flex items-center min-w-40';

        const labelSpan = document.createElement('span');
        labelSpan.className = 'text-black-300 text-body mr-auto line-clamp-1';
        labelSpan.textContent = t(field.labelKey);

        const inputWrap = document.createElement('div');
        inputWrap.className = 'relative flex flex-row justify-between w-[96px]';

        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'hover:bg-black-100-alpha bg-black-50-alpha peer flex h-6 items-center rounded px-1.75 py-1 text-center font-medium text-black-300 focus-visible:bg-black-800-alpha focus-visible:outline-none w-full pcmc-input-field';
        input.style.cssText = 'font-family:monospace; font-size:11px; border:none; background:rgba(0,0,0,0.2); border-radius:4px; color:#ccc;';
        bindStopKeyPropagation(input);

        input.addEventListener('change', () => {
            input.dataset.lastEdited = String(Date.now());
            const val = parseFloat(input.value);
            if (isFiniteNumber(val)) applyCoordinateChange(field.type, field.prop, val);
            updateCoordsFromCamera();
        });
        input.addEventListener('input', () => {
            input.dataset.lastEdited = String(Date.now());
        });

        inputWrap.appendChild(input);
        row.append(labelSpan, inputWrap);
        return { row, input, labelSpan };
    }

    /**
     * Builds the Auto Orbit control row for the sidebar Camera Coordinates section.
     * @returns {HTMLElement}
     */
    function createAutoOrbitRow() {
        const orbitRow = document.createElement('div');
        orbitRow.className = 'inline-flex items-center min-w-40 border-t border-black-700 pt-2 mt-1';
        orbitRow.style.cssText = 'border-top:1px solid rgba(255,255,255,0.08); padding-top:6px; margin-top:4px;';

        const orbitLabel = document.createElement('span');
        orbitLabel.className = 'text-black-300 text-body mr-auto line-clamp-1';
        orbitLabel.textContent = t('lbl_auto_orbit');

        const controlsWrap = document.createElement('div');
        controlsWrap.className = 'flex items-center gap-1.5';

        const playBtn = document.createElement('button');
        playBtn.className = 'pcmc-orbit-play-btn hover:bg-black-100-alpha bg-black-50-alpha flex size-6 shrink-0 items-center justify-center rounded p-1 font-medium text-black-300';
        playBtn.style.cssText = 'border:none; cursor:pointer;';
        playBtn.title = t('orbit_toggle_tooltip');
        updateOrbitButtonUI(playBtn);
        playBtn.onclick = (e) => {
            e.stopPropagation();
            if (isAutoOrbiting) stopAutoOrbit();
            else startAutoOrbit();
        };

        const speedInput = document.createElement('input');
        speedInput.className = 'pcmc-orbit-speed-input hover:bg-black-100-alpha bg-black-50-alpha peer flex h-6 items-center rounded px-1 text-center font-medium text-black-300 focus-visible:bg-black-800-alpha focus-visible:outline-none pcmc-input-field';
        speedInput.type = 'text';
        speedInput.style.cssText = 'font-family:monospace; font-size:11px; border:none; background:rgba(0,0,0,0.2); border-radius:4px; color:#ccc; width:65px;';
        speedInput.value = autoOrbitSpeed.toFixed(1);
        speedInput.title = t('orbit_speed_tooltip');
        bindStopKeyPropagation(speedInput);
        speedInput.addEventListener('change', () => {
            const val = parseFloat(speedInput.value);
            if (isFiniteNumber(val)) autoOrbitSpeed = val;
            speedInput.value = autoOrbitSpeed.toFixed(1);
        });

        cachedPlayBtn = playBtn;
        cachedSpeedInput = speedInput;
        controlsWrap.append(playBtn, speedInput);
        orbitRow.append(orbitLabel, controlsWrap);
        return orbitRow;
    }

    /**
     * Injects the Camera Coordinates section into Plasticity's native Camera sidebar panel.
     * @param {HTMLElement} panel
     * @returns {void}
     */
    function injectCoordinateInputs(panel) {
        if (panel.querySelector('.pcmc-camera-coords-group')) return;
        const parentContainer = panel.querySelector('.flex.flex-col.gap-2') || panel.querySelector('.pt-2');
        if (!parentContainer) return;

        const { group, content } = createCollapsibleSection(
            'section_camera_coords',
            STORAGE_KEY_COORDS_EXPANDED,
            'pcmc-camera-coords-group'
        );
        content.className = 'flex flex-col gap-2';

        const fields = [
            { labelKey: 'lbl_pos_x', prop: 'x', type: 'pos' },
            { labelKey: 'lbl_pos_y', prop: 'y', type: 'pos' },
            { labelKey: 'lbl_pos_z', prop: 'z', type: 'pos' },
            { labelKey: 'lbl_target_x', prop: 'x', type: 'target' },
            { labelKey: 'lbl_target_y', prop: 'y', type: 'target' },
            { labelKey: 'lbl_target_z', prop: 'z', type: 'target' },
            { labelKey: 'lbl_heading', prop: 'heading', type: 'rot' },
            { labelKey: 'lbl_pitch', prop: 'pitch', type: 'rot' },
            { labelKey: 'lbl_bank', prop: 'bank', type: 'rot' }
        ];

        const inputElements = {};
        fields.forEach((f) => {
            const { row, input, labelSpan } = createCoordFieldRow(f);
            content.appendChild(row);
            inputElements[`${f.type}_${f.prop}`] = input;
            if (f.type === 'pos' && f.prop === 'z') cachedPosZLabel = labelSpan;
        });

        content.appendChild(createAutoOrbitRow());
        parentContainer.appendChild(group);

        cameraInputs = inputElements;
        cachedInputList = Object.values(inputElements);
        lastCamQuatSig = '';
        updateCoordsFromCamera();
    }

    /**
     * Re-renders only the bookmark buttons inside the inline sidebar panel,
     * preserving the persistent Speed (ms) input and its focus state.
     * @returns {void}
     */
    function renderInlineBookmarks() {
        const listEl = document.getElementById(INLINE_LIST_ID);
        if (!listEl) return;
        listEl.innerHTML = '';

        const camBtn = document.createElement('button');
        camBtn.className = 'pcmc-camera-collapsed-btn pcmc-collapsed-icon hover:bg-black-100-alpha bg-black-50-alpha rounded text-black-300';
        camBtn.style.cssText = 'border:none; cursor:pointer; display:flex; align-items:center; justify-content:center; height:24px; width:24px; padding:0; background:rgba(0,0,0,0.2);';
        camBtn.title = t('manage_bookmarks_tooltip');
        camBtn.innerHTML = CAMERA_SVG;
        const svg = camBtn.querySelector('svg');
        if (svg) {
            svg.style.width = '14px';
            svg.style.height = '14px';
        }
        camBtn.onclick = (e) => {
            e.stopPropagation();
            toggleMainWindow();
        };
        listEl.appendChild(camBtn);

        const sep = document.createElement('div');
        sep.style.cssText = 'width:1px; height:16px; background:rgba(255,255,255,0.1); margin:0 2px;';
        listEl.appendChild(sep);

        getProjectBookmarks().forEach((bookmark) => {
            const btn = document.createElement('button');
            btn.className = 'pcmc-camera-collapsed-btn hover:bg-black-100-alpha bg-black-50-alpha rounded text-black-300';
            btn.style.cssText = 'border:none; cursor:pointer; display:flex; align-items:center; justify-content:center; height:24px; padding:0 8px; font-size:11px; font-weight:500; background:rgba(0,0,0,0.2); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:120px;';
            btn.textContent = bookmark.name;
            btn.title = t('load_bookmark_tooltip', { name: bookmark.name });
            btn.onclick = (e) => {
                e.stopPropagation();
                restoreBookmark(bookmark);
            };
            listEl.appendChild(btn);
        });

        const addBtn = document.createElement('button');
        addBtn.className = 'pcmc-camera-collapsed-btn hover:bg-black-100-alpha rounded text-black-300';
        addBtn.style.cssText = 'border:1px dashed rgba(255,255,255,0.3); cursor:pointer; display:flex; align-items:center; justify-content:center; height:24px; width:24px; padding:0; background:transparent;';
        addBtn.title = t('save_current_view_tooltip');
        addBtn.innerHTML = PLUS_SVG;
        addBtn.onclick = (e) => {
            e.stopPropagation();
            saveBookmark('');
        };
        listEl.appendChild(addBtn);

        const speedEl = document.getElementById(INLINE_SPEED_INPUT_ID);
        if (speedEl && document.activeElement !== speedEl) {
            setInputValueIfChanged(speedEl, String(state.transitionDurationMs));
        }
    }

    /**
     * Builds the persistent transition speed row kept outside the re-rendered bookmark buttons list.
     * @returns {HTMLElement}
     */
    function createTransitionSpeedRow() {
        const transGroup = document.createElement('div');
        transGroup.className = 'w-full flex items-center mt-0.5 border-t border-black-700 pt-1.5';
        transGroup.style.borderColor = 'rgba(255,255,255,0.08)';

        const transLabel = document.createElement('span');
        transLabel.className = 'text-black-400 text-body mr-auto';
        transLabel.textContent = t('lbl_speed_ms');

        const inputWrap = document.createElement('div');
        inputWrap.className = 'relative flex flex-row justify-between w-[96px]';

        const transInput = document.createElement('input');
        transInput.id = INLINE_SPEED_INPUT_ID;
        transInput.type = 'text';
        transInput.className = 'hover:bg-black-100-alpha bg-black-50-alpha peer flex h-6 items-center rounded px-1 text-center font-medium text-black-300 focus-visible:bg-black-800-alpha focus-visible:outline-none w-full pcmc-input-field';
        transInput.style.cssText = 'font-family:monospace; font-size:11px; border:none; background:rgba(0,0,0,0.2); color:#ccc;';
        transInput.value = String(state.transitionDurationMs);
        bindStopKeyPropagation(transInput);

        transInput.addEventListener('change', () => {
            const val = parseInt(transInput.value, 10);
            if (isFiniteNumber(val) && val >= 0) {
                state.transitionDurationMs = Math.round(val);
                saveState();
            } else {
                transInput.value = String(state.transitionDurationMs);
            }
        });

        inputWrap.appendChild(transInput);
        transGroup.append(transLabel, inputWrap);
        return transGroup;
    }

    /**
     * Injects the Saved Views section above Camera Coordinates in the sidebar panel.
     * @param {HTMLElement} panel
     * @returns {void}
     */
    function injectBookmarksInlinePanel(panel) {
        if (panel.querySelector('.pcmc-camera-presets-group')) return;
        const parentContainer = panel.querySelector('.flex.flex-col.gap-2') || panel.querySelector('.pt-2');
        if (!parentContainer) return;

        const { group, content } = createCollapsibleSection(
            'section_saved_views',
            STORAGE_KEY_PRESETS_EXPANDED,
            'pcmc-camera-presets-group'
        );
        content.className = 'flex flex-col gap-1.5';

        const listEl = document.createElement('div');
        listEl.id = INLINE_LIST_ID;
        listEl.className = 'flex flex-wrap gap-1.5 items-center';
        content.append(listEl, createTransitionSpeedRow());

        const coordsGroup = parentContainer.querySelector('.pcmc-camera-coords-group');
        if (coordsGroup) parentContainer.insertBefore(group, coordsGroup);
        else parentContainer.appendChild(group);

        renderInlineBookmarks();
    }

    /**
     * Single polling tick: resolves Camera panel once per cycle and refreshes coordinates.
     * @returns {void}
     */
    function runSidebarTick() {
        const panel = findCameraPanel();
        if (panel) {
            injectCoordinateInputs(panel);
            injectBookmarksInlinePanel(panel);
        }
        updateCoordsFromCamera();
    }

    /**
     * Captures keyboard input only inside Camera Bookmarks fields so Plasticity hotkeys stay off.
     * @param {KeyboardEvent} e
     * @returns {void}
     */
    function handleCaptureKeyEvent(e) {
        const el = document.activeElement;
        if (!el) return;
        const isInputField = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
        if (!isInputField || !isModElement(el)) return;
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    }

    /**
     * Handles viewport pointerdown to interrupt transitions and Auto Orbit on navigation gestures.
     * @param {PointerEvent} e
     * @returns {void}
     */
    function handleGlobalPointerDown(e) {
        if (transitionFrameId && !isModElement(e.target)) {
            cancelTransitionAnimation();
            const vp = getViewport();
            if (vp) {
                const ctrl = vp.orbitControls || vp.controls;
                if (ctrl) {
                    zeroControlsOffsets(ctrl, false);
                    commitControlsUpdate(vp, ctrl);
                } else {
                    vp.needsRender = true;
                }
            }
            debugLog('Transition interrupted by user interaction.');
        }

        if (!isAutoOrbiting || isModElement(e.target)) return;
        const isCameraNavigation = e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey);
        if (isCameraNavigation) stopAutoOrbit();
    }

    /**
     * Stops Auto Orbit when user scrolls outside mod UI.
     * @param {WheelEvent} e
     * @returns {void}
     */
    function handleGlobalWheel(e) {
        if (!isAutoOrbiting || isModElement(e.target)) return;
        stopAutoOrbit();
    }

    /**
     * Updates bookmark UI when Plasticity switches projects.
     * @param {CustomEvent} e
     * @returns {void}
     */
    function handleProjectChanged(e) {
        const prevId = String(e.detail && e.detail.prev && e.detail.prev.id || '').split('#')[0];
        const currId = String(e.detail && e.detail.current && e.detail.current.id || '').split('#')[0];
        if (prevId === currId) return;

        debugLog('Project changed:', currId);
        activeBookmarkId = null;
        clearCustomViewIndicator();
        renderInlineBookmarks();
        rebuildMainWindow();
    }

    /**
     * Registers global event listeners and sidebar polling.
     * @returns {void}
     */
    function registerRuntimeHooks() {
        addTrackedListener(window, 'keydown', handleCaptureKeyEvent, true);
        addTrackedListener(window, 'keyup', handleCaptureKeyEvent, true);
        addTrackedListener(window, 'keypress', handleCaptureKeyEvent, true);
        addTrackedListener(window, 'pointerdown', handleGlobalPointerDown, { capture: true, passive: true });
        addTrackedListener(window, 'wheel', handleGlobalWheel, { capture: true, passive: true });
        addTrackedListener(window, 'pl-project-changed', handleProjectChanged);
        mainIntervalId = setInterval(runSidebarTick, POLL_INTERVAL_MS);
    }

    /**
     * Removes listeners, timers, styles, and DOM nodes injected by this mod instance.
     * @returns {void}
     */
    function cleanup() {
        cancelTransitionAnimation();
        stopAutoOrbit();
        clearCustomViewIndicator();
        if (mainIntervalId) {
            clearInterval(mainIntervalId);
            mainIntervalId = null;
        }
        if (initCheckIntervalId) {
            clearInterval(initCheckIntervalId);
            initCheckIntervalId = null;
        }
        registeredListeners.forEach(({ target, type, handler, options }) => {
            target.removeEventListener(type, handler, options);
        });
        registeredListeners.length = 0;

        if (mainWindowRef) {
            mainWindowRef.remove();
            mainWindowRef = null;
        }
        const toggleBtn = document.getElementById(TOGGLE_BTN_ID);
        if (toggleBtn) toggleBtn.remove();
        const styleEl = document.getElementById(STYLE_EL_ID);
        if (styleEl) styleEl.remove();
        document.querySelectorAll('.pcmc-camera-coords-group, .pcmc-camera-presets-group').forEach((el) => el.remove());

        cameraInputs = null;
        cachedInputList = [];
        cachedPanel = null;
        cachedPosZLabel = null;
        cachedPlayBtn = null;
        cachedSpeedInput = null;
        cachedNativeLabel = null;
    }

    /**
     * Adds or updates a bookmark programmatically with strict coordinate validation.
     * @param {object} data
     * @returns {string|null} Bookmark ID on success, null when input is invalid.
     */
    function apiAddBookmark(data) {
        if (!isPlainObject(data)) return null;
        if (!validateArray(data.position, 3) || !validateArray(data.quaternion, 4)) return null;

        const target = validateArray(data.target, 3) ? data.target.slice(0, 3) : [0, 0, 0];
        const radius = (isFiniteNumber(data.radius) && data.radius > 0) ? data.radius : DEFAULT_RADIUS;
        const fov = (isFiniteNumber(data.fov) && data.fov > 0) ? data.fov : 50;
        const isOrtho = !!data.isOrthographic;
        const pBookmarks = getProjectBookmarks();
        const name = (typeof data.name === 'string' && data.name.trim())
            ? data.name.trim()
            : `Cam_SfM_${pBookmarks.length + 1}`;

        const controlsData = {
            target,
            quaternion: data.quaternion.slice(0, 4),
            radius,
            zoom: 1,
            focalOffset: null
        };
        const cameraData = {
            position: data.position.slice(0, 3),
            quaternion: data.quaternion.slice(0, 4),
            fov,
            zoom: 1
        };

        const existingIdx = pBookmarks.findIndex((b) => b.name === name);
        let resultId;
        if (existingIdx !== -1) {
            pBookmarks[existingIdx] = buildBookmarkObject(name, controlsData, cameraData, fov, isOrtho, pBookmarks[existingIdx].id);
            resultId = pBookmarks[existingIdx].id;
        } else {
            const created = buildBookmarkObject(name, controlsData, cameraData, fov, isOrtho);
            pBookmarks.push(created);
            resultId = created.id;
        }
        saveState();
        renderList();
        return resultId;
    }

    /**
     * Waits for PCMC_UI and Editor readiness with a bounded retry timeout.
     * @returns {void}
     */
    function initialize() {
        if (isInitialized) return;
        let attempts = 0;

        initCheckIntervalId = setInterval(() => {
            attempts += 1;
            const editorReady = (window.PCMC_Editor && window.PCMC_Editor.editor) || window.__editor;
            if (editorReady && window.PCMC_UI) {
                clearInterval(initCheckIntervalId);
                initCheckIntervalId = null;
                injectToggleButton();
                if (state.windowVisible) openMainWindow();
                isInitialized = true;
                debugLog(`Initialized v${MOD_VERSION}`);
                return;
            }
            if (attempts >= MAX_INIT_ATTEMPTS) {
                clearInterval(initCheckIntervalId);
                initCheckIntervalId = null;
                console.warn('[CameraBookmarks] Initialization timed out: _PCMC_Core (PCMC_UI) or _PCMC_Editor is missing.');
            }
        }, INIT_INTERVAL_MS);
    }

    loadLanguage(state.langOverride);
    injectStyles();
    registerRuntimeHooks();

    // Public API consumed by EgoRef and automation scripts.
    window.PCMC_CameraBookmarks = {
        version: MOD_VERSION,
        getBookmarks: getProjectBookmarks,
        addBookmark: apiAddBookmark,
        restoreBookmark,
        applyBookmark: (bookmark, silent = true) => restoreBookmark(bookmark, silent)
    };
    window[CLEANUP_KEY] = cleanup;

    if (document.readyState === 'loading') {
        addTrackedListener(document, 'DOMContentLoaded', initialize);
    } else {
        initialize();
    }
})();