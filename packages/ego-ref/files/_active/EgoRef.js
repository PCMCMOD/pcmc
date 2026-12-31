/**
 * @fileoverview EgoRef.js — screen-space reference image board for Plasticity.
 *   Pins reference images over the viewport (behind or above UI) for tracing
 *   in orthographic views or saved Camera Bookmarks.
 *
 *   Capabilities:
 *   - Import via file picker, Ctrl+V (only while EgoRef window is open), or drag-and-drop.
 *   - Drag, corner resize, mouse-wheel scale (Shift for fine step), H/V flip, +-90 deg rotation.
 *   - Opacity slider, click-through lock, Behind UI / On Top depth layer toggle.
 *   - Hide/show all hotkey (default F2), cycle view slot hotkey (default F3).
 *   - Per-project isolation via TimeTracker/Project_id.js (with unsaved -> saved migration).
 *   - Disk caching of binary images in Mods_data/Cache/EgoRef/ (no deduplication, stored as-is).
 *   - Auto-sync with orthographic DOM view indicator and PCMC_CameraBookmarks events.
 *   - Full EN/RU localization via pls_boot_lang, ModPanel dock integration (data-pcmc-panel-btn),
 *     Ghost Mode compliance, and inline SVG icons.
 *
 * @version 1.2.6
 * @author  PCMC
 * @license MIT
 *
 * @public-api window.PCMC_EgoRef
 *   Exposed for future cross-mod integrations (e.g., DualViewportMod 1-click import):
 *   - version {string}                     Current mod version ('1.2.6').
 *   - createRef(opts) {void}               Adds and persists a reference ({ id, name, src, drop?, opacity?, rotation?, flipH?, flipV?, locked?, view?, excludeFromAll?, depth? }).
 *   - addFromFile(file, dropXY?) {void}    Reads a File/Blob image and passes it to createRef.
 *   - openWindow() {void}                  Opens the EgoRef management window.
 *   - closeWindow() {void}                 Closes the EgoRef management window and saves bounds.
 *   - selectRef(id) {void}                 Selects a reference and opens its floating toolbar.
 *   - removeRef(id) {void}                 Deletes a reference from DOM, cache, and metadata.
 *   - toggleHideAll(force?) {void}         Toggles or sets global visibility of all references.
 *   - setActiveView(view) {void}           Switches active view slot ('all'|'front'|'back'|'left'|'right'|'top'|'bottom').
 *   - cleanup() {void}                     Removes listeners, timers, observers, and DOM nodes.
 *   - REFS {Map<string, {rec, el, img}>}   Live reference entries for the active project.
 *   - G {object}                           Mutable runtime state (hiddenAll, lockedAll, activeView, etc.).
 *
 * @data-map
 * - Cache: Mods_data/Cache/EgoRef/<id>.<ext> (raw binary images, stored as-is)
 * - Storage: None
 * - Logs: None
 * - LocalStorage:
 *   - 'egoref_metadata_v2' (PERSONAL: reference metadata, projectId bindings, file:/// links)
 *   - 'egoref_migrated_v2' (runtime flag: legacy IndexedDB migration completed)
 *   - 'er_hotkey', 'er_cycleKey', 'er_drop', 'er_activeView', 'er_syncWithCamera', 'er_winPos' (UI settings)
 */

(function () {
    'use strict';

    const MOD_VERSION = '1.2.6';
    const CLEANUP_KEY = '__PCMC_EGOREF_CLEANUP__';
    const STYLE_ID = 'egoref-styles';
    const MOD_ATTR_VAL = 'egoref';

    const LOG = (...args) =>
        console.log('%c[PCMC] %cEgoRef', 'color:#00FFFF;font-weight:bold', 'color:#fff', ...args);
    const WARN = (...args) =>
        console.warn('[PCMC EgoRef]', ...args);

    /**
     * Checks whether Ghost Mode is active so visual mods stay completely hidden.
     * @returns {boolean}
     */
    function isGhostModeActive() {
        try {
            const api = window.__plasticity_mods_api;
            if (api && api.isGhostMode) return true;
            const flag = localStorage.getItem('pcmc_ghost_mode');
            return flag === '1' || flag === 'true';
        } catch (_) {
            return false;
        }
    }

    if (isGhostModeActive()) return;
    if (window.egoRefLoaded) return;
    window.egoRefLoaded = true;

    // =================================================================================
    // CONSTANTS & LOCALIZATION (EN / RU)
    // =================================================================================
    const VIEWS = ['all', 'front', 'back', 'left', 'right', 'top', 'bottom'];
    const DB_NAME = 'EgoRefDB';
    const STORE = 'refs';
    const LS_META_KEY = 'egoref_metadata_v2';
    const LS_MIGRATED_KEY = 'egoref_migrated_v2';
    const ALLOWED_IMAGE_EXTS = new Set(['png', 'jpg', 'webp', 'bmp', 'gif']);
    const MAX_CLIPBOARD_FILE_BYTES = 50 * 1024 * 1024;
    const VIEW_WATCHDOG_MS = 2000;
    const PASTE_DEBOUNCE_MS = 350;
    const TOOLBAR_MARGIN_PX = 8;
    const IGNORED_HOTKEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'CapsLock', 'Dead', 'Unidentified']);

    const I18N = {
        en: {
            window_title: 'EgoRef — References',
            toggle_tooltip: 'EgoRef — Reference Images',
            close: 'Close',
            add_image: 'Add image',
            hint_prefix: 'Also: ',
            hint_hotkey: 'Ctrl+V',
            hint_text: ' to paste from clipboard (while this window is open), or drag an image onto the viewport. Locked references pass clicks through.',
            hide_all: 'Hide all',
            show_all: 'Show all',
            lock_all: 'Lock all',
            unlock_all: 'Unlock all',
            active_view: 'Active view',
            lbl_hotkey: 'Hide/show hotkey',
            lbl_cycle_key: 'Cycle view hotkey',
            lbl_sync_cam: 'Sync with camera (auto-view)',
            empty_list: 'No references yet',
            camera_bookmarks_group: 'Camera bookmarks',
            missing_bookmark: 'Deleted bookmark',
            view_all: 'All',
            view_front: 'Front',
            view_back: 'Back',
            view_left: 'Left',
            view_right: 'Right',
            view_top: 'Top',
            view_bottom: 'Bottom',
            lock_on: 'Unlock (currently click-through)',
            lock_off: 'Lock (click-through)',
            depth_front: 'Depth: On top of UI (click to send behind)',
            depth_back: 'Depth: Behind UI (click to bring on top)',
            toast_depth_front: 'Layer: On top of UI',
            toast_depth_back: 'Layer: Behind UI',
            flip_h: 'Flip horizontal',
            flip_v: 'Flip vertical',
            rot_l: 'Rotate -90 deg',
            rot_r: 'Rotate +90 deg',
            opacity: 'Opacity',
            sync_all: 'Sync transform and settings to all references',
            reset_transform: 'Reset size and rotation',
            delete_ref: 'Delete',
            bind_view: 'Bind to view',
            strict_view: 'Show strictly in selected view only',
            strict_badge: 'Only',
            toggle_vis: 'Visibility',
            err_cache_write: 'Failed to save image to cache; kept in current session only.',
            err_storage_quota: 'Failed to save reference metadata (localStorage limit reached).',
            err_img_load: 'Failed to load image (corrupted or unsupported format).',
            err_file_too_large: 'Image file exceeds the 50 MB clipboard import limit.',
            err_project_id_missing: 'Project_id.js not found; references share the unsaved bucket.',
            row_settings: 'Reference controls',
            row_settings_hide: 'Hide controls'
        },
        ru: {
            window_title: 'EgoRef — референсы',
            toggle_tooltip: 'EgoRef — референс-изображения',
            close: 'Закрыть',
            add_image: 'Добавить изображение',
            hint_prefix: 'Также: ',
            hint_hotkey: 'Ctrl+V',
            hint_text: ' — вставить из буфера (при открытом окне), либо перетащите картинку на вьюпорт. Заблокированный референс пропускает клики.',
            hide_all: 'Скрыть все',
            show_all: 'Показать все',
            lock_all: 'Заблок. все',
            unlock_all: 'Разблок. все',
            active_view: 'Активный вид',
            lbl_hotkey: 'Клавиша скрыть/показать',
            lbl_cycle_key: 'Клавиша цикла видов',
            lbl_sync_cam: 'Синхронизация с камерой (авто-вид)',
            empty_list: 'Пока нет референсов',
            camera_bookmarks_group: 'Закладки камеры',
            missing_bookmark: 'Удалённая закладка',
            view_all: 'Все',
            view_front: 'Спереди',
            view_back: 'Сзади',
            view_left: 'Слева',
            view_right: 'Справа',
            view_top: 'Сверху',
            view_bottom: 'Снизу',
            lock_on: 'Разблокировать (сейчас клики проходят сквозь)',
            lock_off: 'Блокировать (клики проходят сквозь)',
            depth_front: 'Глубина: поверх интерфейса (клик — за интерфейс)',
            depth_back: 'Глубина: за интерфейсом (клик — поверх интерфейса)',
            toast_depth_front: 'Слой: поверх интерфейса',
            toast_depth_back: 'Слой: за интерфейсом (в фоне)',
            flip_h: 'Отразить по горизонтали',
            flip_v: 'Отразить по вертикали',
            rot_l: 'Повернуть -90 град.',
            rot_r: 'Повернуть +90 град.',
            opacity: 'Прозрачность',
            sync_all: 'Синхронизировать настройки со всеми референсами',
            reset_transform: 'Сбросить размер и поворот',
            delete_ref: 'Удалить',
            bind_view: 'Привязать к виду',
            strict_view: 'Показывать строго в выбранном виде',
            strict_badge: 'Строго',
            toggle_vis: 'Видимость',
            err_cache_write: 'Не удалось сохранить изображение в кэш; доступно только в текущей сессии.',
            err_storage_quota: 'Не удалось сохранить метаданные референсов (превышен лимит localStorage).',
            err_img_load: 'Не удалось загрузить изображение (битый или неподдерживаемый формат).',
            err_file_too_large: 'Файл изображения превышает лимит 50 МБ для вставки из буфера.',
            err_project_id_missing: 'Project_id.js не найден; референсы будут привязаны к unsaved.',
            row_settings: 'Настройки референса',
            row_settings_hide: 'Скрыть настройки'
        }
    };

    const LANG = detectLang();

    /**
     * Resolves UI language from pls_boot_lang or browser locale.
     * @returns {'en'|'ru'}
     */
    function detectLang() {
        try {
            const raw = String(localStorage.getItem('pls_boot_lang') || navigator.language || 'en').trim().toLowerCase();
            if (raw.startsWith('ru')) return 'ru';
        } catch (_) {}
        return 'en';
    }

    /**
     * Returns localized text for the given key.
     * @param {string} key
     * @returns {string}
     */
    function t(key) {
        const dict = I18N[LANG] || I18N.en;
        return dict[key] !== undefined ? dict[key] : (I18N.en[key] || key);
    }

    /**
     * Returns localized label for a view slot id.
     * @param {string} view
     * @returns {string}
     */
    function viewLabel(view) {
        return t('view_' + view);
    }

    const svgIcon = (body, size = 14) =>
        `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

    const ICONS = {
        app: svgIcon('<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.75" fill="currentColor" stroke="none"/><path d="M3 16.5L8 11.5L13.5 17L17 13.5L21 17.5"/>', 16),
        close: svgIcon('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>', 14),
        add: svgIcon('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>', 14),
        lock: svgIcon('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', 14),
        unlock: svgIcon('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/>', 14),
        depthBack: svgIcon('<polygon points="12 3 21 8 12 13 3 8 12 3"/><polyline points="3 13 12 18 21 13" opacity="0.45"/>', 14),
        depthFront: svgIcon('<polygon points="12 2 21 7 12 12 3 7 12 2" fill="currentColor" fill-opacity="0.25"/><polyline points="3 12 12 17 21 12"/><polyline points="3 17 12 22 21 17"/>', 14),
        flipH: svgIcon('<path d="M12 3v18"/><polygon points="8 7 3 12 8 17 8 7"/><polygon points="16 7 21 12 16 17 16 7"/>', 14),
        flipV: svgIcon('<path d="M3 12h18"/><polygon points="7 8 12 3 17 8 7 8"/><polygon points="7 16 12 21 17 16 7 16"/>', 14),
        rotL: svgIcon('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/>', 14),
        rotR: svgIcon('<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><polyline points="21 3 21 8 16 8"/>', 14),
        sync: svgIcon('<path d="M21 12a9 9 0 0 0-15.5-6.2L3 8"/><polyline points="3 3 3 8 8 8"/><path d="M3 12a9 9 0 0 0 15.5 6.2L21 16"/><polyline points="21 21 21 16 16 16"/>', 14),
        reset: svgIcon('<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>', 14),
        del: svgIcon('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>', 14),
        eye: svgIcon('<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/>', 14),
        eyeOff: svgIcon('<path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.8 21.8 0 0 1 5.06-5.94"/><path d="M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 7 11 7a21.75 21.75 0 0 1-3.16 4.19"/><line x1="1" y1="1" x2="23" y2="23"/>', 14),
        sliders: svgIcon('<line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="17" x2="20" y2="17"/><circle cx="9" cy="7" r="2.2"/><circle cx="15" cy="17" r="2.2"/>', 14)
    };

    // =================================================================================
    // STATE & LIFECYCLE TRACKING
    // =================================================================================
    const G = {
        hiddenAll: false,
        lockedAll: false,
        hotkey: readStorageStr('er_hotkey', 'F2'),
        cycleKey: readStorageStr('er_cycleKey', 'F3'),
        acceptDrop: readStorageStr('er_drop', '1') !== '0',
        activeView: normalizeView(readStorageStr('er_activeView', 'all')),
        syncWithCamera: readStorageStr('er_syncWithCamera', '0') === '1',
        activeCameraBookmarkId: null,
        activeCameraBookmarkName: null,
        zTop: 9100
    };

    /** @type {Map<string, {rec:object, el:HTMLElement, img:HTMLImageElement}>} */
    const REFS = new Map();
    const expandedRowIds = new Set();
    const trackedListeners = [];
    const checkViewTimers = new Set();
    let selectedId = null;
    let currentLoadedProjectId = null;
    let isRestoring = false;
    let pendingRestorePrevId = null;
    let viewWatchdogId = null;
    let viewportResizeObserver = null;
    let activeDragCleanup = null;
    let lastPasteTimestamp = 0;

    let LAYER_BACK = null;
    let LAYER_FRONT = null;
    let TOOLBAR = null;
    let LIST_EL = null;
    let win = null;
    let launcherBtn = null;
    let fileInput = null;

    function readStorageStr(key, fallback) {
        try {
            const val = localStorage.getItem(key);
            return val !== null ? val : fallback;
        } catch (_) {
            return fallback;
        }
    }

    function writeStorageStr(key, value) {
        try {
            localStorage.setItem(key, value);
            return true;
        } catch (e) {
            WARN('localStorage write failed:', key, e);
            return false;
        }
    }

    function normalizeView(view) {
        return VIEWS.includes(view) ? view : 'all';
    }

    function notify(msg, type = 'info') {
        if (window.PCMC_UI && typeof window.PCMC_UI.showToast === 'function') {
            window.PCMC_UI.showToast(msg, type);
        } else if (type === 'error' || type === 'warning') {
            WARN(msg);
        } else {
            LOG(msg);
        }
    }

    function addTrackedListener(target, type, handler, options) {
        if (!target || typeof target.addEventListener !== 'function') return;
        target.addEventListener(type, handler, options);
        trackedListeners.push({ target, type, handler, options });
    }

    function markModNode(el) {
        if (el && el.setAttribute) el.setAttribute('data-pcmc-mod-ui', MOD_ATTR_VAL);
    }

    // =================================================================================
    // PROJECT ID INTEGRATION
    // =================================================================================
    function resolveProjectIdScriptUrl() {
        const api = window.__plasticity_mods_api;
        const pathMod = api && api.path;
        if (typeof __dirname !== 'undefined' && pathMod) {
            return 'file:///' + pathMod.join(__dirname, 'TimeTracker', 'Project_id.js').replace(/\\/g, '/');
        }
        if (api && api.env && api.env.mods && pathMod) {
            // api.env.mods points to Mods/, whereas EgoRef and TimeTracker live inside Mods/Mods_2_2_3/.
            return 'file:///' + pathMod.join(api.env.mods, 'Mods_2_2_3', 'TimeTracker', 'Project_id.js').replace(/\\/g, '/');
        }
        if (document.currentScript && document.currentScript.src) {
            return document.currentScript.src.replace(/[^\\/]*$/, 'TimeTracker/Project_id.js');
        }
        return '';
    }

    function ensureProjectIdLoader() {
        if (window.__PL_PROJECT__ID || document.getElementById('project-id-mod-loader')) return;
        const srcUrl = resolveProjectIdScriptUrl();
        if (!srcUrl) {
            WARN(t('err_project_id_missing'));
            return;
        }
        const script = document.createElement('script');
        script.id = 'project-id-mod-loader';
        script.src = srcUrl;
        script.onload = () => {
            LOG('Project_id.js loaded dynamically. Re-running restore.');
            restore();
        };
        script.onerror = () => {
            WARN(t('err_project_id_missing'));
        };
        (document.head || document.documentElement).appendChild(script);
    }

    function getProjectId() {
        const id = window.__PL_PROJECT__ID || 'unsaved';
        return String(id).split('#')[0] || 'unsaved';
    }

    // =================================================================================
    // SAFE CACHE & STORAGE (NO BASE64 OVERFLOW, NO PATH TRAVERSAL)
    // =================================================================================
    function newId() {
        return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    /**
     * Restricts reference identifiers to safe filename characters.
     * @param {string} id
     * @returns {string}
     */
    function sanitizeId(id) {
        const clean = String(id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
        return clean || newId();
    }

    function getSafeNodeModule(name) {
        try {
            const api = window.__plasticity_mods_api;
            if (api && api[name]) return api[name];
            if (api && typeof api.require === 'function') return api.require(name);
            if (typeof require === 'function') return require(name);
        } catch (_) {}
        return null;
    }

    function resolveFallbackCacheBase(pathMod) {
        const osMod = getSafeNodeModule('os');
        const api = window.__plasticity_mods_api;
        const procEnv = (api && api.process && api.process.env) || (typeof process !== 'undefined' && process.env) || {};
        const platform = (typeof process !== 'undefined' && process.platform) || 'win32';
        const home = osMod && typeof osMod.homedir === 'function' ? osMod.homedir() : '';
        const appData = platform === 'darwin'
            ? (home ? pathMod.join(home, 'Library', 'Application Support') : '')
            : (procEnv.LOCALAPPDATA || (home ? pathMod.join(home, 'AppData', 'Local') : ''));
        if (!appData) return '';
        return pathMod.join(appData, 'Plasticity_mods', 'Community_mods_collection', 'Mods_data', 'Cache');
    }

    /**
     * Resolves and creates Mods_data/Cache/EgoRef when filesystem access is available.
     * @returns {{fs: object, path: object, dir: string}|null}
     */
    function getCacheEnv() {
        try {
            const api = window.__plasticity_mods_api;
            const fs = getSafeNodeModule('fs');
            const path = getSafeNodeModule('path');
            if (!fs || !path) return null;
            const baseCache = (api && api.env && api.env.cache) || resolveFallbackCacheBase(path);
            if (!baseCache) return null;
            const dir = path.join(baseCache, 'EgoRef');
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            return { fs, path, dir };
        } catch (_) {
            return null;
        }
    }

    function fileUrlToLocalPath(fileUrl, pathMod) {
        if (typeof fileUrl !== 'string' || !/^file:\/\/\//i.test(fileUrl)) return null;
        try {
            let decoded = decodeURIComponent(fileUrl.replace(/^file:\/\//i, ''));
            // Strip leading slash before Windows drive letters: /C:/... -> C:/...
            if (/^\/[a-zA-Z]:/.test(decoded)) decoded = decoded.slice(1);
            return pathMod.resolve(decoded);
        } catch (_) {
            return null;
        }
    }

    /**
     * Verifies that a file:/// URL points strictly inside Mods_data/Cache/EgoRef/.
     * @param {string} src
     * @param {{path: object, dir: string}} env
     * @returns {string|null}
     */
    function resolveCacheFilePath(src, env) {
        if (!env || !src) return null;
        const target = fileUrlToLocalPath(src, env.path);
        if (!target) return null;
        const root = env.path.resolve(env.dir);
        const prefix = root.endsWith(env.path.sep) ? root : root + env.path.sep;
        const isWin = env.path.sep === '\\';
        const cmpTarget = isWin ? target.toLowerCase() : target;
        const cmpPrefix = isWin ? prefix.toLowerCase() : prefix;
        return cmpTarget.startsWith(cmpPrefix) ? target : null;
    }

    function toFileUrl(filePath) {
        const normalized = filePath.replace(/\\/g, '/');
        return normalized.startsWith('/') ? 'file://' + normalized : 'file:///' + normalized;
    }

    function isValidDataImageUri(src) {
        return typeof src === 'string' && /^data:image\/(png|jpeg|jpg|webp|bmp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(src);
    }

    function isAllowedDisplaySrc(src) {
        if (typeof src !== 'string' || !src) return false;
        if (isValidDataImageUri(src)) return true;
        const env = getCacheEnv();
        if (env && resolveCacheFilePath(src, env)) return true;
        return false;
    }

    /**
     * Writes a Base64 image data URI to Mods_data/Cache/EgoRef/<id>.<ext> as-is.
     * @param {string} id
     * @param {string} src
     * @returns {{url: string|null, ok: boolean}}
     */
    function saveImageToCache(id, src) {
        if (typeof src !== 'string' || !src.startsWith('data:image/')) {
            const env = getCacheEnv();
            return (env && resolveCacheFilePath(src, env)) ? { url: src, ok: true } : { url: null, ok: false };
        }
        const match = src.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/i);
        if (!match) return { url: null, ok: false };
        const rawExt = match[1].toLowerCase().replace('jpeg', 'jpg').split('+')[0];
        if (!ALLOWED_IMAGE_EXTS.has(rawExt)) return { url: null, ok: false };

        const env = getCacheEnv();
        if (!env) return { url: null, ok: false };
        try {
            const safeId = sanitizeId(id);
            const filePath = env.path.resolve(env.dir, `${safeId}.${rawExt}`);
            if (!resolveCacheFilePath(toFileUrl(filePath), env)) return { url: null, ok: false };
            env.fs.writeFileSync(filePath, Buffer.from(match[2], 'base64'));
            return { url: toFileUrl(filePath), ok: true };
        } catch (e) {
            WARN('Failed to write image to Cache/EgoRef:', e);
            return { url: null, ok: false };
        }
    }

    function deleteImageFromCache(rec) {
        const env = getCacheEnv();
        if (!env || !rec) return;
        try {
            const safePath = resolveCacheFilePath(rec.src, env);
            if (safePath && env.fs.existsSync(safePath)) {
                env.fs.unlinkSync(safePath);
                return;
            }
            const safeId = sanitizeId(rec.id);
            env.fs.readdirSync(env.dir).forEach((name) => {
                if (name.startsWith(safeId + '.')) {
                    const candidate = env.path.resolve(env.dir, name);
                    if (resolveCacheFilePath(toFileUrl(candidate), env)) {
                        try { env.fs.unlinkSync(candidate); } catch (_) {}
                    }
                }
            });
        } catch (_) {}
    }

    function readMetaList() {
        try {
            const raw = localStorage.getItem(LS_META_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }

    function writeMetaList(list) {
        try {
            localStorage.setItem(LS_META_KEY, JSON.stringify(list));
            return true;
        } catch (e) {
            WARN('Failed to save metadata to localStorage:', e);
            notify(t('err_storage_quota'), 'error');
            return false;
        }
    }

    function readLegacyIndexedDbRecords() {
        return new Promise((resolve) => {
            const req = indexedDB.open(DB_NAME, 1);
            req.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
            };
            req.onsuccess = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(STORE)) { db.close(); resolve([]); return; }
                const tx = db.transaction(STORE, 'readonly');
                const getReq = tx.objectStore(STORE).getAll();
                getReq.onsuccess = () => { db.close(); resolve(getReq.result || []); };
                getReq.onerror = () => { db.close(); resolve([]); };
            };
            req.onerror = () => resolve([]);
        });
    }

    /**
     * One-time migration from legacy IndexedDB ('EgoRefDB') and purge of deprecated 'EasyRefDB'.
     */
    async function migrateFromIndexedDBOnce() {
        try {
            if (typeof indexedDB !== 'undefined' && typeof indexedDB.deleteDatabase === 'function') {
                indexedDB.deleteDatabase('EasyRefDB');
            }
            if (readStorageStr(LS_MIGRATED_KEY, '0') === '1') return;
            if (typeof indexedDB === 'undefined') {
                writeStorageStr(LS_MIGRATED_KEY, '1');
                return;
            }
            const legacyRecords = await readLegacyIndexedDbRecords();
            if (legacyRecords.length > 0) {
                const byId = new Map(readMetaList().map((r) => [r.id, r]));
                legacyRecords.forEach((rec) => {
                    if (!rec || !rec.id) return;
                    const saved = saveImageToCache(rec.id, rec.src);
                    if (!saved.ok || !saved.url) return;
                    byId.set(rec.id, { ...rec, id: sanitizeId(rec.id), src: saved.url });
                });
                writeMetaList([...byId.values()]);
                LOG(`Migrated ${legacyRecords.length} references from IndexedDB to Cache/EgoRef.`);
            }
            writeStorageStr(LS_MIGRATED_KEY, '1');
            try { indexedDB.deleteDatabase(DB_NAME); } catch (_) {}
        } catch (e) {
            WARN('IndexedDB migration warning:', e);
            writeStorageStr(LS_MIGRATED_KEY, '1');
        }
    }

    async function dbAll() {
        await migrateFromIndexedDBOnce();
        const env = getCacheEnv();
        return readMetaList().filter((rec) => {
            if (!rec || !rec.id || !rec.src) return false;
            if (!/^file:\/\/\//i.test(rec.src)) return false;
            if (!env) return false;
            const safePath = resolveCacheFilePath(rec.src, env);
            if (!safePath) return false;
            try {
                return env.fs.existsSync(safePath);
            } catch (_) {
                return false;
            }
        });
    }

    function dbPut(rec) {
        if (!rec || !rec.id) return false;
        const safeId = sanitizeId(rec.id);
        let storedSrc = rec.src;
        if (typeof storedSrc === 'string' && storedSrc.startsWith('data:image/')) {
            const saved = saveImageToCache(safeId, storedSrc);
            if (!saved.ok || !saved.url) {
                notify(t('err_cache_write'), 'warning');
                return false;
            }
            storedSrc = saved.url;
            rec.src = storedSrc;
        } else {
            const env = getCacheEnv();
            if (!env || !resolveCacheFilePath(storedSrc, env)) {
                notify(t('err_cache_write'), 'warning');
                return false;
            }
        }
        const metaRec = { ...rec, id: safeId, src: storedSrc };
        const list = readMetaList();
        const idx = list.findIndex((r) => r.id === safeId);
        if (idx >= 0) list[idx] = metaRec;
        else list.push(metaRec);
        return writeMetaList(list);
    }

    function dbDel(id) {
        const list = readMetaList();
        const target = list.find((r) => r.id === id);
        if (target) deleteImageFromCache(target);
        writeMetaList(list.filter((r) => r.id !== id));
    }

    function persist(id) {
        const entry = REFS.get(id);
        if (entry) dbPut(entry.rec);
    }

    // =================================================================================
    // STYLES (PCMC DESIGN SYSTEM + STANDALONE FALLBACK)
    // =================================================================================
    function buildStylesCss() {
        return `
        .egoref-layer {
            position: absolute; inset: 0;
            pointer-events: none; overflow: visible;
        }
        #egoref-layer-back { z-index: 5; }
        #egoref-layer-front { position: fixed; inset: 0; z-index: 9000; }
        .er-item {
            position: absolute; box-sizing: border-box;
            pointer-events: auto; cursor: move; user-select: none;
            outline: 1px solid transparent; touch-action: none;
            transition: opacity 0.18s ease-in-out, visibility 0.18s ease-in-out;
        }
        .er-item.selected { outline: 1.5px dashed rgb(var(--accent-500, 56 189 248)); }
        .er-item.locked { pointer-events: none; cursor: default; }
        .er-item img {
            position: absolute; left: 50%; top: 50%;
            max-width: none; max-height: none; display: block;
            pointer-events: none; -webkit-user-drag: none;
            transform-origin: center center;
        }
        .er-handle {
            position: absolute; right: -6px; bottom: -6px;
            width: 14px; height: 14px; border-radius: 3px;
            background: rgb(var(--accent-500, 56 189 248));
            border: 2px solid rgb(var(--neutral-900, 17 24 39));
            cursor: nwse-resize; pointer-events: auto; display: none;
        }
        .er-item.selected:not(.locked) .er-handle { display: block; }

        #egoref-toolbar {
            position: fixed; z-index: 10001; display: none; gap: 4px;
            padding: 4px 6px;
            background: rgb(var(--neutral-800-rgb, var(--neutral-800, 31 41 55)) / var(--pcmc-bg-opacity, 0.95));
            border: 1px solid rgb(var(--neutral-600, 75 85 99) / var(--pcmc-neutral-600-opacity, 1));
            border-radius: 8px; box-shadow: 0 8px 24px rgba(0,0,0,0.55);
            align-items: center; font-family: inherit;
            backdrop-filter: blur(var(--pcmc-blur, 10px));
            -webkit-backdrop-filter: blur(var(--pcmc-blur, 10px));
            cursor: move; user-select: none; box-sizing: border-box;
            white-space: nowrap; flex-wrap: nowrap; max-width: calc(100vw - 16px);
        }
        #egoref-toolbar.open { display: flex; }
        #egoref-toolbar button {
            background: rgb(var(--neutral-700-rgb, var(--neutral-700, 55 65 81)) / var(--pcmc-neutral-700-opacity, 1));
            border: none; border-radius: 4px;
            color: rgb(var(--neutral-200, 229 231 235));
            width: 26px; height: 26px; cursor: pointer; flex-shrink: 0;
            display: inline-flex; align-items: center; justify-content: center; transition: background 0.15s, color 0.15s;
        }
        #egoref-toolbar button:hover {
            background: rgb(var(--neutral-600-rgb, var(--neutral-600, 75 85 99)) / var(--pcmc-neutral-600-opacity, 1));
            color: rgb(var(--neutral-50, 255 255 255));
        }
        #egoref-toolbar button.on { background: rgb(var(--accent-600, 2 132 199) / 0.85); color: rgb(var(--neutral-50, 255 255 255)); }
        #egoref-toolbar input[type=range] { width: 65px; accent-color: rgb(var(--accent-500, 56 189 248)); cursor: pointer; flex-shrink: 0; }
        #egoref-toolbar .er-tb-op { color: rgb(var(--neutral-400, 156 163 175)); font-size: 10px; min-width: 28px; text-align: center; flex-shrink: 0; }

        #egoref-button.dim { opacity: 0.45; }

        /* Do not override .pcmc-window / .pcmc-window-header so Theme_Engine controls the window theme. */
        #egoref-window {
            font-family: inherit;
            box-sizing: border-box;
        }
        #egoref-window.er-standalone {
            background: rgb(var(--neutral-800, 31 41 55) / 0.96);
            color: rgb(var(--neutral-100, 243 244 246));
            border: 1px solid rgb(var(--neutral-600, 75 85 99));
            border-radius: 10px;
            box-shadow: 0 20px 50px rgba(0,0,0,0.7);
        }
        #egoref-window.er-standalone .er-header {
            display: flex; align-items: center; justify-content: space-between;
            padding: 8px 12px; border-bottom: 1px solid rgb(var(--neutral-700, 55 65 81));
        }
        .er-title { font-weight: bold; color: rgb(var(--neutral-50, 255 255 255)); }
        .er-content {
            display: flex; flex-direction: column; gap: 10px;
            flex: 1; min-height: 0; overflow-y: auto; padding: 10px 14px;
        }
        .er-add {
            display: flex; align-items: center; justify-content: center; gap: 6px;
            border: 1.5px dashed rgb(var(--neutral-600, 75 85 99) / var(--pcmc-neutral-600-opacity, 1));
            border-radius: 6px; padding: 10px; color: rgb(var(--neutral-300, 209 213 219));
            cursor: pointer; font-size: 13px; transition: border-color 0.15s, color 0.15s, background 0.15s;
            background: rgb(var(--neutral-900, 17 24 39) / 0.25);
        }
        .er-add:hover { border-color: rgb(var(--accent-500, 56 189 248)); color: rgb(var(--accent-400, 56 189 248)); background: rgb(var(--neutral-900, 17 24 39) / 0.45); }
        .er-hint { font-size: 11px; color: rgb(var(--neutral-400, 156 163 175)); line-height: 1.45; }
        .er-globals { display: flex; gap: 8px; }
        .er-globals button { flex: 1; }
        .er-section-title { font-size: 11px; color: rgb(var(--neutral-400, 156 163 175)); text-transform: uppercase; letter-spacing: 0.5px; margin-top: 2px; }
        .er-viewbar { display: flex; flex-wrap: wrap; gap: 6px; }
        .er-viewbar button {
            flex: 1 1 28%; min-width: 64px; padding: 6px 4px;
            border: 1px solid rgb(var(--neutral-700, 55 65 81) / var(--pcmc-neutral-700-opacity, 1));
            border-radius: 6px;
            background: rgb(var(--neutral-900, 17 24 39) / 0.45);
            color: rgb(var(--neutral-300, 209 213 219));
            cursor: pointer; font-size: 12px; transition: background 0.15s, color 0.15s, border-color 0.15s;
        }
        .er-viewbar button:hover { background: rgb(var(--neutral-700, 55 65 81) / 0.65); color: rgb(var(--neutral-100, 243 244 246)); }
        .er-viewbar button.on { background: rgb(var(--accent-600, 2 132 199) / 0.85); color: rgb(var(--neutral-50, 255 255 255)); border-color: rgb(var(--accent-500, 56 189 248)); }
        .er-opt { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: rgb(var(--neutral-200, 229 231 235)); margin-bottom: 6px; }
        .er-opt input[type=text] { width: 84px; text-align: center; background: rgb(var(--neutral-900, 17 24 39) / 0.55); border: 1px solid rgb(var(--neutral-700, 55 65 81)); border-radius: 4px; color: inherit; padding: 3px 6px; }
        .er-list { display: flex; flex-direction: column; gap: 8px; margin-top: 4px; }
        .er-row {
            display: flex; flex-direction: column; gap: 6px;
            background: rgb(var(--neutral-900, 17 24 39) / 0.28);
            border: 1px solid rgb(var(--neutral-700, 55 65 81) / var(--pcmc-neutral-700-opacity, 1));
            border-radius: 6px; padding: 6px 8px;
            transition: border-color 0.15s;
        }
        .er-row.sel { border-color: rgb(var(--accent-500, 56 189 248)); }
        .er-row-main { display: flex; align-items: center; gap: 8px; min-width: 0; }
        .er-thumb { width: 38px; height: 38px; border-radius: 4px; object-fit: cover; background: rgba(0,0,0,0.45); flex-shrink: 0; cursor: pointer; }
        .er-thumb.hidden-ref { opacity: 0.4; }
        .er-row .nm { flex: 1; min-width: 0; font-size: 12px; color: rgb(var(--neutral-200, 229 231 235)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .er-row-details {
            display: flex; flex-direction: column; gap: 6px;
            padding-top: 6px;
            border-top: 1px solid rgb(var(--neutral-700, 55 65 81) / 0.55);
        }
        .er-row-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
        .er-row-actions { display: flex; align-items: center; gap: 4px; width: 100%; }
        .er-row-actions button { flex: 1; min-width: 0; }
        .er-row button {
            background: rgb(var(--neutral-700-rgb, var(--neutral-700, 55 65 81)) / var(--pcmc-neutral-700-opacity, 1));
            border: none; border-radius: 4px;
            color: rgb(var(--neutral-200, 229 231 235)); height: 26px;
            cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: background 0.15s, color 0.15s;
        }
        .er-row-toggle { width: 26px; flex-shrink: 0; }
        .er-row button:hover {
            background: rgb(var(--neutral-600-rgb, var(--neutral-600, 75 85 99)) / var(--pcmc-neutral-600-opacity, 1));
            color: rgb(var(--neutral-50, 255 255 255));
        }
        .er-row button.on { background: rgb(var(--accent-600, 2 132 199) / 0.85); color: rgb(var(--neutral-50, 255 255 255)); }
        .er-viewsel { flex: 1; min-width: 110px; font-size: 11px; padding: 3px 6px; cursor: pointer; }
        .er-excl-wrap { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: rgb(var(--neutral-300, 209 213 219)); cursor: pointer; flex-shrink: 0; }
        .er-excl-chk { cursor: pointer; width: 13px; height: 13px; accent-color: rgb(var(--accent-500, 56 189 248)); margin: 0; }
        .er-empty { text-align: center; color: rgb(var(--neutral-400, 156 163 175)); font-size: 12px; padding: 8px; }
        `;
    }

    function injectStyles() {
        let styleEl = document.getElementById(STYLE_ID);
        if (!styleEl) {
            styleEl = document.createElement('style');
            styleEl.id = STYLE_ID;
            (document.head || document.documentElement).appendChild(styleEl);
        }
        styleEl.textContent = buildStylesCss();
    }

    // =================================================================================
    // LAYERS & GEOMETRY HELPERS
    // =================================================================================
    function viewportRect() {
        const vp = document.querySelector('plasticity-viewport');
        return (vp || document.body).getBoundingClientRect();
    }

    function syncFrontLayerBounds() {
        if (!LAYER_FRONT) return;
        const target = (LAYER_BACK && LAYER_BACK.offsetParent)
            || document.querySelector('plasticity-viewport')
            || document.querySelector('canvas');
        LAYER_FRONT.style.position = 'fixed';
        if (!target) {
            LAYER_FRONT.style.left = '0px';
            LAYER_FRONT.style.top = '0px';
            LAYER_FRONT.style.width = '100vw';
            LAYER_FRONT.style.height = '100vh';
            return;
        }
        const r = target.getBoundingClientRect();
        LAYER_FRONT.style.left = Math.round(r.left) + 'px';
        LAYER_FRONT.style.top = Math.round(r.top) + 'px';
        LAYER_FRONT.style.width = Math.round(r.width) + 'px';
        LAYER_FRONT.style.height = Math.round(r.height) + 'px';
    }

    function observeViewportResize() {
        if (typeof ResizeObserver === 'undefined') return;
        const vp = document.querySelector('plasticity-viewport');
        if (!vp) return;
        if (viewportResizeObserver) viewportResizeObserver.disconnect();
        viewportResizeObserver = new ResizeObserver(() => syncFrontLayerBounds());
        viewportResizeObserver.observe(vp);
    }

    function mountBackLayer(vp) {
        if (!LAYER_BACK) {
            LAYER_BACK = document.createElement('div');
            LAYER_BACK.id = 'egoref-layer-back';
            LAYER_BACK.className = 'egoref-layer';
            markModNode(LAYER_BACK);
        }
        if (vp && !vp.contains(LAYER_BACK)) {
            const canvas = vp.querySelector('canvas');
            if (canvas && canvas.parentNode) {
                canvas.parentNode.insertBefore(LAYER_BACK, canvas.nextSibling || null);
            } else {
                vp.appendChild(LAYER_BACK);
            }
            observeViewportResize();
        } else if (!vp && !document.body.contains(LAYER_BACK)) {
            document.body.insertBefore(LAYER_BACK, document.body.firstChild || null);
        }
    }

    function ensureLayers() {
        const vp = document.querySelector('plasticity-viewport');
        const created = !LAYER_BACK || !LAYER_FRONT || (vp && !vp.contains(LAYER_BACK));
        mountBackLayer(vp);
        if (!LAYER_FRONT || !document.body.contains(LAYER_FRONT)) {
            if (!LAYER_FRONT) {
                LAYER_FRONT = document.createElement('div');
                LAYER_FRONT.id = 'egoref-layer-front';
                LAYER_FRONT.className = 'egoref-layer';
                markModNode(LAYER_FRONT);
            }
            document.body.appendChild(LAYER_FRONT);
        }
        if (created) syncFrontLayerBounds();
        return { back: LAYER_BACK, front: LAYER_FRONT };
    }

    function clampWindowPos(pos) {
        const minW = 320;
        const minH = 300;
        const maxW = Math.max(minW, window.innerWidth - 16);
        const maxH = Math.max(minH, window.innerHeight - 16);
        const width = Math.min(maxW, Math.max(minW, Number(pos.width) || 360));
        const height = Math.min(maxH, Math.max(minH, Number(pos.height) || 520));
        const left = Math.max(0, Math.min(window.innerWidth - Math.min(width, 120), Number(pos.left) || 0));
        const top = Math.max(0, Math.min(window.innerHeight - 40, Number(pos.top) || 0));
        return { top: Math.round(top), left: Math.round(left), width: Math.round(width), height: Math.round(height) };
    }

    function saveWindowGeometry() {
        if (!win) return;
        const r = win.getBoundingClientRect();
        if (r.width <= 50 || r.height <= 50) return;
        writeStorageStr('er_winPos', JSON.stringify(clampWindowPos(r)));
    }

    function loadWindowGeometry() {
        const defaults = {
            top: Math.round(window.innerHeight * 0.15),
            left: Math.round(window.innerWidth * 0.15),
            width: 360,
            height: 540
        };
        try {
            const parsed = JSON.parse(readStorageStr('er_winPos', 'null'));
            if (parsed && parsed.width > 50 && parsed.height > 50) return clampWindowPos(parsed);
        } catch (_) {}
        return clampWindowPos(defaults);
    }

    // =================================================================================
    // WINDOW, TOOLBAR & MODPANEL LAUNCHER
    // =================================================================================
    function createEl(tag, className, text) {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (text !== undefined) el.textContent = text;
        return el;
    }

    function createToolbarButton(action, title, iconHtml) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.a = action;
        btn.title = title;
        btn.innerHTML = iconHtml;
        return btn;
    }

    function bindToolbarDrag(toolbarEl) {
        toolbarEl.addEventListener('mousedown', (e) => {
            if (e.target && e.target.closest && (e.target.closest('button') || e.target.closest('input'))) return;
            const startX = e.clientX;
            const startY = e.clientY;
            const orig = toolbarEl.getBoundingClientRect();
            const onMove = (ev) => {
                const tw = toolbarEl.offsetWidth || 350;
                const th = toolbarEl.offsetHeight || 36;
                const nx = Math.max(TOOLBAR_MARGIN_PX, Math.min(window.innerWidth - tw - TOOLBAR_MARGIN_PX, orig.left + ev.clientX - startX));
                const ny = Math.max(TOOLBAR_MARGIN_PX, Math.min(window.innerHeight - th - TOOLBAR_MARGIN_PX, orig.top + ev.clientY - startY));
                toolbarEl.style.left = Math.round(nx) + 'px';
                toolbarEl.style.top = Math.round(ny) + 'px';
            };
            const onUp = () => {
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
            };
            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
        });
    }

    function createToolbar() {
        TOOLBAR = createEl('div');
        TOOLBAR.id = 'egoref-toolbar';
        markModNode(TOOLBAR);
        TOOLBAR.append(
            createToolbarButton('lock', t('lock_off'), ICONS.lock),
            createToolbarButton('depth', t('depth_back'), ICONS.depthBack),
            createToolbarButton('flipH', t('flip_h'), ICONS.flipH),
            createToolbarButton('flipV', t('flip_v'), ICONS.flipV),
            createToolbarButton('rotL', t('rot_l'), ICONS.rotL),
            createToolbarButton('rotR', t('rot_r'), ICONS.rotR)
        );
        const range = document.createElement('input');
        range.type = 'range';
        range.dataset.a = 'op';
        range.min = '5';
        range.max = '100';
        range.step = '1';
        range.title = t('opacity');
        const opLabel = createEl('span', 'er-tb-op', '100%');
        TOOLBAR.append(
            range,
            opLabel,
            createToolbarButton('sync', t('sync_all'), ICONS.sync),
            createToolbarButton('reset', t('reset_transform'), ICONS.reset),
            createToolbarButton('del', t('delete_ref'), ICONS.del)
        );
        document.body.appendChild(TOOLBAR);

        TOOLBAR.addEventListener('mousedown', (e) => e.stopPropagation());
        TOOLBAR.addEventListener('click', onToolbarClick);
        range.addEventListener('input', (e) => {
            if (!selectedId) return;
            const entry = REFS.get(selectedId);
            if (!entry) return;
            entry.rec.opacity = clampOpacity(parseInt(e.target.value, 10) / 100);
            applyTransform(entry);
            opLabel.textContent = Math.round(entry.rec.opacity * 100) + '%';
            persist(selectedId);
        });
        bindToolbarDrag(TOOLBAR);
    }

    function captureKey(input, apply) {
        input.addEventListener('keydown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (IGNORED_HOTKEYS.has(e.key)) return;
            const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
            input.value = key;
            apply(key);
        });
    }

    function appendHotkeyRow(container, id, label, value, onApply) {
        if (window.PCMC_UI && typeof window.PCMC_UI.createInputRow === 'function') {
            const row = window.PCMC_UI.createInputRow({ label, type: 'text', value });
            row.input.id = id;
            row.input.maxLength = 16;
            row.input.readOnly = true;
            container.appendChild(row.wrapper);
            captureKey(row.input, onApply);
            return;
        }
        const wrap = createEl('div', 'er-opt');
        const lbl = createEl('span', '', label);
        const input = document.createElement('input');
        input.type = 'text';
        input.id = id;
        input.maxLength = 16;
        input.readOnly = true;
        input.value = value;
        wrap.append(lbl, input);
        container.appendChild(wrap);
        captureKey(input, onApply);
    }

    function appendSyncSwitchRow(container) {
        const onChange = (val) => {
            G.syncWithCamera = Boolean(val);
            writeStorageStr('er_syncWithCamera', G.syncWithCamera ? '1' : '0');
            if (G.syncWithCamera) checkView();
        };
        if (window.PCMC_UI && typeof window.PCMC_UI.createSwitchRow === 'function') {
            const row = window.PCMC_UI.createSwitchRow({
                label: t('lbl_sync_cam'),
                checked: G.syncWithCamera,
                size: 'sm',
                onChange
            });
            row.input.id = 'er-synccamera';
            container.appendChild(row.wrapper);
            return;
        }
        const wrap = createEl('div', 'er-opt');
        const lbl = createEl('span', '', t('lbl_sync_cam'));
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.id = 'er-synccamera';
        chk.checked = G.syncWithCamera;
        chk.style.cursor = 'pointer';
        chk.addEventListener('change', (e) => onChange(e.target.checked));
        wrap.append(lbl, chk);
        container.appendChild(wrap);
    }

    function createMainWindow() {
        win = createEl('div', window.PCMC_UI ? 'pcmc-window' : 'pcmc-window er-standalone');
        win.id = 'egoref-window';
        markModNode(win);
        const pos = loadWindowGeometry();
        win.style.cssText = `position:fixed;top:${pos.top}px;left:${pos.left}px;width:${pos.width}px;height:${pos.height}px;display:none;flex-direction:column;z-index:10000;`;

        const header = createEl('div', 'pcmc-window-header er-header');
        header.appendChild(createEl('div', 'er-title', t('window_title')));
        const closeBtn = createEl('button', 'pcmc-icon-btn er-close');
        closeBtn.type = 'button';
        closeBtn.title = t('close');
        closeBtn.innerHTML = ICONS.close;
        closeBtn.addEventListener('click', closeWindow);
        header.appendChild(closeBtn);

        const content = createEl('div', 'er-content pcmc-scroll-area');
        const addBtn = createEl('div', 'er-add');
        addBtn.id = 'er-add';
        addBtn.innerHTML = ICONS.add;
        addBtn.appendChild(document.createTextNode(' ' + t('add_image')));
        addBtn.addEventListener('click', () => fileInput && fileInput.click());

        const hint = createEl('div', 'er-hint');
        hint.append(
            document.createTextNode(t('hint_prefix')),
            createEl('b', '', t('hint_hotkey')),
            document.createTextNode(t('hint_text'))
        );

        const globals = createEl('div', 'er-globals');
        const hideBtn = createEl('button', 'pcmc-btn', t('hide_all'));
        hideBtn.id = 'er-hideall';
        hideBtn.type = 'button';
        hideBtn.addEventListener('click', () => toggleHideAll());
        const lockBtn = createEl('button', 'pcmc-btn', t('lock_all'));
        lockBtn.id = 'er-lockall';
        lockBtn.type = 'button';
        lockBtn.addEventListener('click', () => toggleLockAll());
        globals.append(hideBtn, lockBtn);

        const viewTitle = createEl('div', 'er-section-title', t('active_view'));
        const viewbar = createEl('div', 'er-viewbar');
        viewbar.id = 'er-viewbar';
        VIEWS.forEach((v) => {
            const b = createEl('button', '', viewLabel(v));
            b.type = 'button';
            b.dataset.view = v;
            b.addEventListener('click', () => setActiveView(v));
            viewbar.appendChild(b);
        });

        const settings = createEl('div');
        settings.id = 'er-settings-container';
        appendHotkeyRow(settings, 'er-hotkey', t('lbl_hotkey'), G.hotkey, (k) => {
            G.hotkey = k;
            writeStorageStr('er_hotkey', k);
        });
        appendHotkeyRow(settings, 'er-cyclekey', t('lbl_cycle_key'), G.cycleKey, (k) => {
            G.cycleKey = k;
            writeStorageStr('er_cycleKey', k);
        });
        appendSyncSwitchRow(settings);

        LIST_EL = createEl('div', 'er-list');
        LIST_EL.id = 'er-list';

        content.append(addBtn, hint, globals, viewTitle, viewbar, settings, LIST_EL);
        win.append(header, content);
        document.body.appendChild(win);

        fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'image/png,image/jpeg,image/webp,image/bmp,image/gif';
        fileInput.multiple = true;
        fileInput.style.display = 'none';
        document.body.appendChild(fileInput);
        fileInput.addEventListener('change', (e) => {
            [...(e.target.files || [])].forEach((f) => addFromFile(f));
            fileInput.value = '';
        });

        updateViewButtons();
        if (window.PCMC_UI) {
            if (typeof window.PCMC_UI.makeDraggable === 'function') window.PCMC_UI.makeDraggable(win, header);
            if (typeof window.PCMC_UI.makeResizable === 'function') {
                window.PCMC_UI.makeResizable(win, {
                    minWidth: 320,
                    minHeight: 300,
                    handles: 'right, bottom, bottom-right',
                    onResizeEnd: saveWindowGeometry
                });
            }
        }
    }

    function createLauncherButton() {
        const existing = document.getElementById('egoref-button');
        if (existing) existing.remove();
        launcherBtn = createEl('button', 'pcmc-icon-btn');
        launcherBtn.id = 'egoref-button';
        launcherBtn.type = 'button';
        launcherBtn.setAttribute('data-pcmc-panel-btn', 'true');
        launcherBtn.setAttribute('data-pcmc-title', t('toggle_tooltip'));
        markModNode(launcherBtn);
        launcherBtn.innerHTML = ICONS.app;
        launcherBtn.addEventListener('click', () => {
            if (win && win.style.display === 'flex') closeWindow();
            else openWindow();
        });
        document.body.appendChild(launcherBtn);
    }

    function createDOM() {
        ensureLayers();
        createToolbar();
        createMainWindow();
        createLauncherButton();
    }

    /**
     * Opens the EgoRef window and brings it to front.
     */
    function openWindow() {
        if (!win) return;
        win.style.display = 'flex';
        if (window.PCMC_UI && typeof window.PCMC_UI.bringWindowToFront === 'function') {
            window.PCMC_UI.bringWindowToFront(win);
        }
        refreshList();
    }

    /**
     * Closes the EgoRef window and persists its clamped geometry.
     */
    function closeWindow() {
        if (!win) return;
        saveWindowGeometry();
        win.style.display = 'none';
    }

    // =================================================================================
    // REFERENCE CREATION, TRANSFORMS & POINTER INTERACTIONS
    // =================================================================================
    function clampOpacity(val) {
        if (!Number.isFinite(val)) return 1;
        return Math.max(0.05, Math.min(1, val));
    }

    function normalizeRotation(deg) {
        const num = Number.isFinite(deg) ? deg : 0;
        return ((num % 360) + 360) % 360;
    }

    function formatPasteName() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        return `pasted_${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`;
    }

    /**
     * Reads an image File/Blob and inserts it as a reference.
     * @param {File|Blob} file
     * @param {{x:number, y:number}} [dropXY]
     */
    function addFromFile(file, dropXY) {
        if (!file || !/^image\/(png|jpeg|jpg|webp|bmp|gif)$/i.test(file.type || '')) return;
        const reader = new FileReader();
        reader.onload = () => createRef({
            id: newId(),
            name: file.name || formatPasteName(),
            src: reader.result,
            drop: dropXY
        });
        reader.readAsDataURL(file);
    }

    /**
     * Creates, mounts, and caches a new reference image.
     * @param {object} opts
     */
    function createRef(opts) {
        if (!opts || !isAllowedDisplaySrc(opts.src)) {
            notify(t('err_img_load'), 'warning');
            return;
        }
        const safeId = sanitizeId(opts.id);
        const img = new Image();
        img.onerror = () => notify(t('err_img_load'), 'warning');
        img.onload = () => {
            const natW = img.naturalWidth || 0;
            const natH = img.naturalHeight || 0;
            if (natW <= 0 || natH <= 0) {
                notify(t('err_img_load'), 'warning');
                return;
            }
            const vr = viewportRect();
            const k = Math.min((vr.width * 0.4) / natW, (vr.height * 0.4) / natH, 1);
            const w = Math.max(20, Math.round(natW * k));
            const h = Math.max(20, Math.round(natH * k));
            const x = opts.drop ? opts.drop.x - vr.left - w / 2 : (vr.width - w) / 2;
            const y = opts.drop ? opts.drop.y - vr.top - h / 2 : (vr.height - h) / 2;

            const rec = {
                id: safeId,
                name: String(opts.name || formatPasteName()),
                src: opts.src,
                x: Math.round(x),
                y: Math.round(y),
                w,
                h,
                opacity: clampOpacity(opts.opacity ?? 1),
                rotation: normalizeRotation(opts.rotation ?? 0),
                flipH: Boolean(opts.flipH),
                flipV: Boolean(opts.flipV),
                locked: Boolean(opts.locked),
                view: opts.view || G.activeView || 'all',
                excludeFromAll: Boolean(opts.excludeFromAll),
                depth: opts.depth === 'front' ? 'front' : 'back',
                z: ++G.zTop,
                projectId: getProjectId()
            };
            // Save to cache before mounting so rec.src becomes the file:/// URL.
            dbPut(rec);
            mountRef(rec, img);
            refreshLayerZOrder();
            selectRef(rec.id);
            refreshList();
        };
        img.src = opts.src;
    }

    function startPointerSession(onMove, onEnd) {
        if (activeDragCleanup) activeDragCleanup();
        const finish = (ev) => {
            if (ev) ev.stopPropagation();
            window.removeEventListener('pointermove', onMove, true);
            window.removeEventListener('pointerup', finish, true);
            window.removeEventListener('pointercancel', finish, true);
            window.removeEventListener('blur', finish);
            activeDragCleanup = null;
            if (typeof onEnd === 'function') onEnd();
        };
        activeDragCleanup = finish;
        window.addEventListener('pointermove', onMove, { capture: true, passive: false });
        window.addEventListener('pointerup', finish, { capture: true, passive: false });
        window.addEventListener('pointercancel', finish, { capture: true, passive: false });
        window.addEventListener('blur', finish);
    }

    function bindRefInteractions(entry, el, handle) {
        const { rec } = entry;
        el.addEventListener('pointerdown', (e) => {
            if (rec.locked || e.target === handle || (e.button !== undefined && e.button !== 0)) return;
            e.stopPropagation();
            e.preventDefault();
            selectRef(rec.id);
            bringToFront(rec.id);
            const sx = e.clientX;
            const sy = e.clientY;
            const ox = rec.x;
            const oy = rec.y;
            startPointerSession(
                (ev) => {
                    ev.stopPropagation();
                    ev.preventDefault();
                    rec.x = ox + (ev.clientX - sx);
                    rec.y = oy + (ev.clientY - sy);
                    applyTransform(entry);
                    positionToolbar();
                },
                () => persist(rec.id)
            );
        });

        el.addEventListener('click', (e) => {
            if (rec.locked) return;
            e.stopPropagation();
            selectRef(rec.id);
        });

        el.addEventListener('dblclick', (e) => {
            if (rec.locked) return;
            e.stopPropagation();
            e.preventDefault();
            openWindow();
            selectRef(rec.id);
        });

        el.addEventListener('wheel', (e) => {
            if (rec.locked) return;
            e.stopPropagation();
            e.preventDefault();
            selectRef(rec.id);
            const step = e.shiftKey ? 0.015 : 0.06;
            const factor = e.deltaY < 0 ? (1 + step) : (1 - step);
            const cx = rec.x + rec.w / 2;
            const cy = rec.y + rec.h / 2;
            rec.w = Math.max(20, rec.w * factor);
            rec.h = Math.max(20, rec.h * factor);
            rec.x = cx - rec.w / 2;
            rec.y = cy - rec.h / 2;
            applyTransform(entry);
            positionToolbar();
            persist(rec.id);
        }, { passive: false });

        handle.addEventListener('pointerdown', (e) => {
            if (rec.locked || (e.button !== undefined && e.button !== 0)) return;
            e.stopPropagation();
            e.preventDefault();
            selectRef(rec.id);
            const sx = e.clientX;
            const startBounds = getVisualBounds(rec);
            const origBoxW = Math.max(20, startBounds.width);
            const origBoxH = Math.max(20, startBounds.height);
            const visualAr = origBoxW / origBoxH;
            startPointerSession(
                (ev) => {
                    ev.stopPropagation();
                    ev.preventDefault();
                    const newBoxW = Math.max(20, origBoxW + (ev.clientX - sx));
                    const newBoxH = Math.max(20, newBoxW / visualAr);
                    const newCx = startBounds.left + newBoxW / 2;
                    const newCy = startBounds.top + newBoxH / 2;
                    if (startBounds.quarter) {
                        rec.w = newBoxH;
                        rec.h = newBoxW;
                    } else {
                        rec.w = newBoxW;
                        rec.h = newBoxH;
                    }
                    rec.x = newCx - rec.w / 2;
                    rec.y = newCy - rec.h / 2;
                    applyTransform(entry);
                    positionToolbar();
                },
                () => persist(rec.id)
            );
        });
    }

    function isQuarterTurn(deg) {
        return Math.abs(normalizeRotation(deg) % 180) === 90;
    }

    /**
     * Computes the axis-aligned visual box matching the rotated image around its center.
     * @param {object} rec
     * @returns {{left:number, top:number, width:number, height:number, quarter:boolean}}
     */
    function getVisualBounds(rec) {
        const w = Math.max(20, rec.w || 20);
        const h = Math.max(20, rec.h || 20);
        const cx = (rec.x || 0) + w / 2;
        const cy = (rec.y || 0) + h / 2;
        const quarter = isQuarterTurn(rec.rotation);
        const width = quarter ? h : w;
        const height = quarter ? w : h;
        return { left: cx - width / 2, top: cy - height / 2, width, height, quarter };
    }

    function mountRef(rec, imgEl) {
        const el = createEl('div', 'er-item' + (rec.locked ? ' locked' : ''));
        el.dataset.id = rec.id;
        const im = imgEl || new Image();
        if (!imgEl) im.src = rec.src;
        const handle = createEl('div', 'er-handle');
        el.append(im, handle);

        const entry = { rec, el, img: im };
        REFS.set(rec.id, entry);
        applyTransform(entry);
        bindRefInteractions(entry, el, handle);
    }

    function isRefInActiveView(rec) {
        const view = rec.view || 'all';
        if (view.startsWith('cam:')) {
            const targetCam = view.slice(4);
            if (!targetCam) return false;
            return G.activeCameraBookmarkId === targetCam || G.activeCameraBookmarkName === targetCam;
        }
        if (rec.excludeFromAll) return G.activeView === view;
        return view === 'all' || G.activeView === 'all' || G.activeView === view;
    }

    function applyTransform(entry) {
        const { rec, el, img } = entry;
        const { back, front } = ensureLayers();
        const isFront = rec.depth === 'front';
        const targetParent = isFront ? front : back;
        if (el.parentElement !== targetParent) {
            targetParent.appendChild(el);
            syncFrontLayerBounds();
        }
        const opacity = clampOpacity(rec.opacity);
        const hide = G.hiddenAll || rec.hiddenSelf || !isRefInActiveView(rec);
        const box = getVisualBounds(rec);
        el.style.left = box.left + 'px';
        el.style.top = box.top + 'px';
        el.style.width = box.width + 'px';
        el.style.height = box.height + 'px';
        el.style.opacity = hide ? '0' : String(opacity);
        el.style.visibility = hide ? 'hidden' : 'visible';
        el.style.pointerEvents = (hide || rec.locked || G.lockedAll) ? 'none' : 'auto';
        el.classList.toggle('locked', Boolean(rec.locked || G.lockedAll));
        img.style.width = Math.max(20, rec.w || 20) + 'px';
        img.style.height = Math.max(20, rec.h || 20) + 'px';
        img.style.transform = `translate(-50%, -50%) rotate(${normalizeRotation(rec.rotation)}deg) scale(${rec.flipH ? -1 : 1},${rec.flipV ? -1 : 1})`;
    }

    /**
     * Assigns monotonic non-wrapping z-index values for both back (2..49) and front (9100+) layers.
     */
    function refreshLayerZOrder() {
        const sorted = [...REFS.values()].sort((a, b) => (a.rec.z || 0) - (b.rec.z || 0));
        let backIdx = 2;
        let frontIdx = 9100;
        sorted.forEach((entry) => {
            if (entry.rec.depth === 'front') entry.el.style.zIndex = String(frontIdx++);
            else entry.el.style.zIndex = String(Math.min(49, backIdx++));
        });
    }

    function bringToFront(id) {
        const entry = REFS.get(id);
        if (!entry) return;
        entry.rec.z = ++G.zTop;
        refreshLayerZOrder();
        persist(id);
    }

    // =================================================================================
    // SELECTION, TOOLBAR & SHARED ACTIONS
    // =================================================================================
    function updateToolbarControls(entry) {
        if (!TOOLBAR || !entry) return;
        const pct = Math.round(clampOpacity(entry.rec.opacity) * 100);
        const opInput = TOOLBAR.querySelector('[data-a="op"]');
        if (opInput) opInput.value = String(pct);
        const opText = TOOLBAR.querySelector('.er-tb-op');
        if (opText) opText.textContent = pct + '%';
        const lockBtn = TOOLBAR.querySelector('[data-a="lock"]');
        if (lockBtn) {
            lockBtn.classList.toggle('on', Boolean(entry.rec.locked));
            lockBtn.title = t(entry.rec.locked ? 'lock_on' : 'lock_off');
            lockBtn.innerHTML = entry.rec.locked ? ICONS.lock : ICONS.unlock;
        }
        const flipHBtn = TOOLBAR.querySelector('[data-a="flipH"]');
        if (flipHBtn) flipHBtn.classList.toggle('on', Boolean(entry.rec.flipH));
        const flipVBtn = TOOLBAR.querySelector('[data-a="flipV"]');
        if (flipVBtn) flipVBtn.classList.toggle('on', Boolean(entry.rec.flipV));
        const depthBtn = TOOLBAR.querySelector('[data-a="depth"]');
        if (depthBtn) {
            const isFront = entry.rec.depth === 'front';
            depthBtn.classList.toggle('on', isFront);
            depthBtn.title = t(isFront ? 'depth_front' : 'depth_back');
            depthBtn.innerHTML = isFront ? ICONS.depthFront : ICONS.depthBack;
        }
    }

    /**
     * Selects a reference and shows its floating mini-toolbar.
     * @param {string} id
     */
    function selectRef(id) {
        selectedId = id;
        REFS.forEach((entry) => entry.el.classList.toggle('selected', entry.rec.id === id));
        refreshListSelection();
        const entry = REFS.get(id);
        if (!entry || entry.rec.locked || G.lockedAll || G.hiddenAll || !TOOLBAR) {
            if (TOOLBAR) TOOLBAR.classList.remove('open');
            return;
        }
        updateToolbarControls(entry);
        TOOLBAR.classList.add('open');
        positionToolbar();
    }

    function deselect() {
        selectedId = null;
        REFS.forEach((entry) => entry.el.classList.remove('selected'));
        refreshListSelection();
        if (TOOLBAR) TOOLBAR.classList.remove('open');
    }

    function positionToolbar() {
        const entry = REFS.get(selectedId);
        if (!entry || !TOOLBAR) return;
        const r = entry.el.getBoundingClientRect();
        const tw = TOOLBAR.offsetWidth || 350;
        const th = TOOLBAR.offsetHeight || 36;
        let top = r.top - th - 6;
        if (top < TOOLBAR_MARGIN_PX) top = r.bottom + 6;
        top = Math.max(TOOLBAR_MARGIN_PX, Math.min(window.innerHeight - th - TOOLBAR_MARGIN_PX, top));
        const left = Math.max(TOOLBAR_MARGIN_PX, Math.min(window.innerWidth - tw - TOOLBAR_MARGIN_PX, r.left));
        TOOLBAR.style.top = Math.round(top) + 'px';
        TOOLBAR.style.left = Math.round(left) + 'px';
    }

    function syncSettingsToAll(sourceId) {
        const sourceEntry = REFS.get(sourceId);
        if (!sourceEntry) return;
        const src = sourceEntry.rec;
        REFS.forEach((entry) => {
            if (entry.rec.id === sourceId) return;
            Object.assign(entry.rec, {
                x: src.x, y: src.y, w: src.w, h: src.h,
                opacity: src.opacity, rotation: src.rotation,
                flipH: src.flipH, flipV: src.flipV,
                locked: src.locked, depth: src.depth
            });
            applyTransform(entry);
            persist(entry.rec.id);
        });
        refreshLayerZOrder();
        if (selectedId && REFS.has(selectedId)) updateToolbarControls(REFS.get(selectedId));
    }

    function resetRefTransform(entry) {
        const vr = viewportRect();
        const w0 = entry.img.naturalWidth || entry.img.width || 300;
        const h0 = entry.img.naturalHeight || entry.img.height || 300;
        const k = Math.min((vr.width * 0.4) / w0, (vr.height * 0.4) / h0, 1);
        entry.rec.w = Math.max(20, Math.round(w0 * k));
        entry.rec.h = Math.max(20, Math.round(h0 * k));
        entry.rec.rotation = 0;
        entry.rec.flipH = false;
        entry.rec.flipV = false;
        applyTransform(entry);
    }

    function runRefAction(id, action) {
        const entry = REFS.get(id);
        if (!entry) return;
        const { rec } = entry;
        if (action === 'del') { removeRef(id); return; }
        if (action === 'lock') { rec.locked = !rec.locked; applyTransform(entry); }
        else if (action === 'eye') { rec.hiddenSelf = !rec.hiddenSelf; applyTransform(entry); }
        else if (action === 'depth') {
            rec.depth = rec.depth === 'front' ? 'back' : 'front';
            applyTransform(entry);
            refreshLayerZOrder();
            notify(t(rec.depth === 'front' ? 'toast_depth_front' : 'toast_depth_back'), 'info');
        } else if (action === 'flipH') { rec.flipH = !rec.flipH; applyTransform(entry); }
        else if (action === 'flipV') { rec.flipV = !rec.flipV; applyTransform(entry); }
        else if (action === 'rotL') { rec.rotation = normalizeRotation(rec.rotation - 90); applyTransform(entry); }
        else if (action === 'rotR') { rec.rotation = normalizeRotation(rec.rotation + 90); applyTransform(entry); }
        else if (action === 'sync') { syncSettingsToAll(id); }
        else if (action === 'reset') { resetRefTransform(entry); }
        persist(id);
        if (selectedId === id) selectRef(id);
        refreshList();
    }

    function onToolbarClick(e) {
        const btn = e.target && e.target.closest && e.target.closest('button');
        if (!btn || !selectedId) return;
        runRefAction(selectedId, btn.dataset.a);
    }

    /**
     * Removes a reference from DOM, metadata storage, and Cache/EgoRef/.
     * @param {string} id
     */
    function removeRef(id) {
        const entry = REFS.get(id);
        if (entry) entry.el.remove();
        REFS.delete(id);
        expandedRowIds.delete(id);
        dbDel(id);
        if (selectedId === id) deselect();
        refreshLayerZOrder();
        refreshList();
    }

    // =================================================================================
    // GLOBAL TOGGLES & VIEWS
    // =================================================================================
    /**
     * Toggles or sets global visibility for all references.
     * @param {boolean} [force]
     */
    function toggleHideAll(force) {
        G.hiddenAll = force !== undefined ? Boolean(force) : !G.hiddenAll;
        REFS.forEach(applyTransform);
        if (G.hiddenAll && TOOLBAR) TOOLBAR.classList.remove('open');
        else if (!G.hiddenAll && selectedId) selectRef(selectedId);
        if (launcherBtn) launcherBtn.classList.toggle('dim', G.hiddenAll);
        const btn = win && win.querySelector('#er-hideall');
        if (btn) {
            btn.classList.toggle('pcmc-btn-primary', G.hiddenAll);
            btn.textContent = t(G.hiddenAll ? 'show_all' : 'hide_all');
        }
    }

    function toggleLockAll() {
        G.lockedAll = !G.lockedAll;
        REFS.forEach(applyTransform);
        if (G.lockedAll && TOOLBAR) TOOLBAR.classList.remove('open');
        const btn = win && win.querySelector('#er-lockall');
        if (btn) {
            btn.classList.toggle('pcmc-btn-primary', G.lockedAll);
            btn.textContent = t(G.lockedAll ? 'unlock_all' : 'lock_all');
        }
    }

    /**
     * Switches the active orthographic view slot and clears any active Camera Bookmark override.
     * @param {string} view
     */
    function setActiveView(view) {
        G.activeView = normalizeView(view);
        G.activeCameraBookmarkId = null;
        G.activeCameraBookmarkName = null;
        writeStorageStr('er_activeView', G.activeView);
        REFS.forEach(applyTransform);
        updateViewButtons();
        if (!selectedId) return;
        const entry = REFS.get(selectedId);
        if (entry && entry.el.style.visibility === 'hidden') deselect();
        else selectRef(selectedId);
    }

    function cycleView() {
        const idx = VIEWS.indexOf(G.activeView);
        setActiveView(VIEWS[(idx + 1) % VIEWS.length]);
    }

    function updateViewButtons() {
        if (!win) return;
        const vb = win.querySelector('#er-viewbar');
        if (!vb) return;
        vb.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.view === G.activeView));
    }

    // =================================================================================
    // REFERENCE LIST (SAFE DOM API, NO innerHTML WITH DATA)
    // =================================================================================
    function buildViewSelect(rec) {
        const select = createEl('select', 'pcmc-select er-viewsel');
        select.title = t('bind_view');
        const currentView = rec.view || 'all';
        let foundCurrent = false;

        VIEWS.forEach((v) => {
            const opt = document.createElement('option');
            opt.value = v;
            opt.textContent = viewLabel(v);
            if (currentView === v) { opt.selected = true; foundCurrent = true; }
            select.appendChild(opt);
        });

        const bookmarks = (window.PCMC_CameraBookmarks && typeof window.PCMC_CameraBookmarks.getBookmarks === 'function')
            ? window.PCMC_CameraBookmarks.getBookmarks()
            : [];
        if (Array.isArray(bookmarks) && bookmarks.length > 0) {
            const group = document.createElement('optgroup');
            group.label = t('camera_bookmarks_group');
            bookmarks.forEach((b) => {
                if (!b || !b.id) return;
                const val = 'cam:' + b.id;
                const opt = document.createElement('option');
                opt.value = val;
                opt.textContent = String(b.name || b.id);
                if (currentView === val) { opt.selected = true; foundCurrent = true; }
                group.appendChild(opt);
            });
            select.appendChild(group);
        }

        if (!foundCurrent && currentView.startsWith('cam:')) {
            const missingOpt = document.createElement('option');
            missingOpt.value = currentView;
            missingOpt.textContent = t('missing_bookmark');
            missingOpt.selected = true;
            select.appendChild(missingOpt);
        }

        select.addEventListener('change', (e) => {
            e.stopPropagation();
            rec.view = e.target.value;
            const entry = REFS.get(rec.id);
            if (entry) applyTransform(entry);
            persist(rec.id);
        });
        return select;
    }

    function createRowActionButton(id, action, title, iconHtml, isActive) {
        const btn = createEl('button', isActive ? 'on' : '');
        btn.type = 'button';
        btn.dataset.a = action;
        btn.title = title;
        btn.innerHTML = iconHtml;
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            runRefAction(id, action);
        });
        return btn;
    }

    function buildRefRowDetails(rec) {
        const details = createEl('div', 'er-row-details');
        const metaRow = createEl('div', 'er-row-meta');

        const exclLabel = createEl('label', 'er-excl-wrap');
        exclLabel.title = t('strict_view');
        const exclChk = createEl('input', 'er-excl-chk');
        exclChk.type = 'checkbox';
        exclChk.checked = Boolean(rec.excludeFromAll);
        exclChk.setAttribute('aria-label', t('strict_view'));
        exclChk.addEventListener('change', (e) => {
            e.stopPropagation();
            rec.excludeFromAll = e.target.checked;
            const entry = REFS.get(rec.id);
            if (entry) applyTransform(entry);
            persist(rec.id);
        });
        exclLabel.append(exclChk, document.createTextNode(t('strict_badge')));
        metaRow.append(buildViewSelect(rec), exclLabel);

        const isFront = rec.depth === 'front';
        const actionsRow = createEl('div', 'er-row-actions');
        actionsRow.append(
            createRowActionButton(rec.id, 'depth', t(isFront ? 'depth_front' : 'depth_back'), isFront ? ICONS.depthFront : ICONS.depthBack, isFront),
            createRowActionButton(rec.id, 'sync', t('sync_all'), ICONS.sync, false),
            createRowActionButton(rec.id, 'eye', t('toggle_vis'), rec.hiddenSelf ? ICONS.eyeOff : ICONS.eye, !rec.hiddenSelf),
            createRowActionButton(rec.id, 'lock', t(rec.locked ? 'lock_on' : 'lock_off'), rec.locked ? ICONS.lock : ICONS.unlock, Boolean(rec.locked)),
            createRowActionButton(rec.id, 'del', t('delete_ref'), ICONS.del, false)
        );
        details.append(metaRow, actionsRow);
        return details;
    }

    function createRefRow(rec) {
        const isExpanded = expandedRowIds.has(rec.id);
        const row = createEl('div', 'er-row' + (rec.id === selectedId ? ' sel' : ''));
        row.dataset.id = rec.id;

        const main = createEl('div', 'er-row-main');
        const thumb = createEl('img', 'er-thumb' + (rec.hiddenSelf ? ' hidden-ref' : ''));
        if (isAllowedDisplaySrc(rec.src)) thumb.src = rec.src;
        thumb.alt = '';
        thumb.addEventListener('click', () => { selectRef(rec.id); bringToFront(rec.id); });

        const nameEl = createEl('span', 'nm', String(rec.name || rec.id));
        nameEl.title = String(rec.name || rec.id);
        nameEl.style.cursor = 'pointer';
        nameEl.addEventListener('click', () => { selectRef(rec.id); bringToFront(rec.id); });

        const toggleBtn = createEl('button', 'er-row-toggle' + (isExpanded ? ' on' : ''));
        toggleBtn.type = 'button';
        toggleBtn.title = t(isExpanded ? 'row_settings_hide' : 'row_settings');
        toggleBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
        toggleBtn.innerHTML = ICONS.sliders;

        const details = buildRefRowDetails(rec);
        details.style.display = isExpanded ? 'flex' : 'none';

        const toggleSpoiler = () => {
            const next = !expandedRowIds.has(rec.id);
            if (next) expandedRowIds.add(rec.id);
            else expandedRowIds.delete(rec.id);
            details.style.display = next ? 'flex' : 'none';
            toggleBtn.classList.toggle('on', next);
            toggleBtn.title = t(next ? 'row_settings_hide' : 'row_settings');
            toggleBtn.setAttribute('aria-expanded', next ? 'true' : 'false');
        };

        toggleBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleSpoiler();
        });

        main.addEventListener('dblclick', (e) => {
            if (e.target && e.target.closest && e.target.closest('.er-row-toggle')) return;
            e.stopPropagation();
            toggleSpoiler();
        });

        main.append(thumb, nameEl, toggleBtn);
        row.append(main, details);
        return row;
    }

    function refreshList() {
        if (!LIST_EL) return;
        LIST_EL.textContent = '';
        if (REFS.size === 0) {
            LIST_EL.appendChild(createEl('div', 'er-empty', t('empty_list')));
            return;
        }
        const sorted = [...REFS.values()].sort((a, b) => (b.rec.z || 0) - (a.rec.z || 0));
        sorted.forEach(({ rec }) => LIST_EL.appendChild(createRefRow(rec)));
    }

    function refreshListSelection() {
        if (!LIST_EL) return;
        LIST_EL.querySelectorAll('.er-row').forEach((row) => {
            row.classList.toggle('sel', row.dataset.id === selectedId);
        });
    }

    // =================================================================================
    // CLIPBOARD, DRAG&DROP & HOTKEYS
    // =================================================================================
    function isTyping(target) {
        if (!target) return false;
        const tag = (target.tagName || '').toLowerCase();
        return tag === 'input' || tag === 'textarea' || Boolean(target.isContentEditable);
    }

    function getElectronClipboard() {
        try {
            const electron = getSafeNodeModule('electron');
            return electron ? electron.clipboard : null;
        } catch (_) {
            return null;
        }
    }

    async function tryWebClipboardPaste() {
        if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') return false;
        try {
            const items = await navigator.clipboard.read();
            for (const item of items) {
                const imgType = item.types.find((type) => /^image\/(png|jpeg|jpg|webp|bmp|gif)$/i.test(type));
                if (!imgType) continue;
                const blob = await item.getType(imgType);
                addFromFile(blob);
                return true;
            }
        } catch (_) {}
        return false;
    }

    function tryElectronImagePaste(clipboard) {
        try {
            const ni = clipboard.readImage();
            if (ni && !ni.isEmpty()) {
                createRef({ id: newId(), name: formatPasteName(), src: ni.toDataURL() });
                return true;
            }
        } catch (_) {}
        return false;
    }

    function tryElectronFilePaste(clipboard) {
        const fs = getSafeNodeModule('fs');
        const pathMod = getSafeNodeModule('path');
        if (!fs || !pathMod) return false;
        try {
            const isWin = pathMod.sep === '\\';
            if (!isWin) return false;
            const buf = clipboard.readBuffer('FileNameW');
            if (!buf || buf.length === 0) return false;
            const rawPath = buf.toString('ucs2').replace(/\0/g, '').trim();
            if (!rawPath) return false;
            const cleanPath = rawPath.replace(/^file:\/\/\//i, '').replace(/\//g, pathMod.sep);
            const ext = pathMod.extname(cleanPath).slice(1).toLowerCase().replace('jpeg', 'jpg');
            if (!ALLOWED_IMAGE_EXTS.has(ext) || !fs.existsSync(cleanPath)) return false;
            const stat = fs.statSync(cleanPath);
            if (!stat.isFile() || stat.size > MAX_CLIPBOARD_FILE_BYTES) {
                notify(t('err_file_too_large'), 'warning');
                return true;
            }
            const mime = 'image/' + (ext === 'jpg' ? 'jpeg' : ext);
            const b64 = fs.readFileSync(cleanPath).toString('base64');
            createRef({ id: newId(), name: pathMod.basename(cleanPath), src: `data:${mime};base64,${b64}` });
            return true;
        } catch (_) {
            return false;
        }
    }

    function tryElectronDataUriPaste(clipboard) {
        try {
            const text = String(clipboard.readText() || '').trim();
            if (isValidDataImageUri(text)) {
                createRef({ id: newId(), name: formatPasteName(), src: text });
                return true;
            }
        } catch (_) {}
        return false;
    }

    async function pasteFromClipboard() {
        if (await tryWebClipboardPaste()) return;
        const clipboard = getElectronClipboard();
        if (!clipboard) return;
        if (tryElectronImagePaste(clipboard)) return;
        if (tryElectronFilePaste(clipboard)) return;
        tryElectronDataUriPaste(clipboard);
    }

    function dataTransferHasImage(dt) {
        if (!dt) return false;
        if ([...(dt.items || [])].some((i) => i.kind === 'file' && /^image\/(png|jpeg|jpg|webp|bmp|gif)$/i.test(i.type || ''))) {
            return true;
        }
        return [...(dt.files || [])].some((f) => {
            const ext = String(f.name || '').split('.').pop().toLowerCase().replace('jpeg', 'jpg');
            return ALLOWED_IMAGE_EXTS.has(ext);
        });
    }

    function bindInput() {
        const isWindowOpen = () => Boolean(win && win.style.display !== 'none');
        const triggerPaste = () => {
            const now = Date.now();
            if (now - lastPasteTimestamp < PASTE_DEBOUNCE_MS) return;
            lastPasteTimestamp = now;
            pasteFromClipboard();
        };

        addTrackedListener(document, 'paste', (e) => {
            if (isTyping(e.target) || !isWindowOpen()) return;
            e.preventDefault();
            e.stopPropagation();
            triggerPaste();
        });

        addTrackedListener(document, 'dragover', (e) => {
            if (!e.isTrusted || !G.acceptDrop || !isWindowOpen()) return;
            if (!dataTransferHasImage(e.dataTransfer)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
        });

        addTrackedListener(document, 'drop', (e) => {
            if (!e.isTrusted || !G.acceptDrop || !isWindowOpen()) return;
            if (!dataTransferHasImage(e.dataTransfer)) return;
            e.preventDefault();
            const at = { x: e.clientX, y: e.clientY };
            [...(e.dataTransfer.files || [])].forEach((f) => addFromFile(f, at));
        });

        addTrackedListener(document, 'keydown', (e) => {
            if (isTyping(e.target)) return;
            const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
            const noMods = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;

            if (noMods && key === G.hotkey) { e.preventDefault(); toggleHideAll(); }
            else if (noMods && key === G.cycleKey) { e.preventDefault(); cycleView(); }
            else if (noMods && e.key === 'Escape' && selectedId) deselect();
            else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'V' && isWindowOpen()) {
                e.preventDefault();
                e.stopPropagation();
                triggerPaste();
            }
        }, true);

        const onOutsidePointer = (e) => {
            if (!selectedId || !e.target || typeof e.target.closest !== 'function') return;
            const inside = e.target.closest('.er-item, #egoref-toolbar, #egoref-window, #egoref-button') || e.target.type === 'file';
            if (!inside) deselect();
        };
        // Capture on window before Three.js OrbitControls handles canvas pointerdown.
        addTrackedListener(window, 'pointerdown', onOutsidePointer, true);
        addTrackedListener(window, 'mousedown', onOutsidePointer, true);

        addTrackedListener(window, 'resize', () => {
            syncFrontLayerBounds();
            if (selectedId) positionToolbar();
        }, { passive: true });
    }

    // =================================================================================
    // CAMERA VIEW SYNC & PROJECT RESTORATION
    // =================================================================================
    function detectActiveViewFromDOM() {
        const indicators = document.querySelectorAll('.top-standard');
        for (const ind of indicators) {
            if (!ind.classList.contains('left-1/2') && !String(ind.className || '').includes('left-1/2')) continue;
            const txt = String(ind.textContent || '').toLowerCase();
            for (const v of VIEWS) {
                if (v !== 'all' && txt.includes(v)) return v;
            }
        }
        return 'all';
    }

    function checkView() {
        const curProj = getProjectId();
        if (currentLoadedProjectId && currentLoadedProjectId !== curProj) {
            restore(currentLoadedProjectId);
        }
        if (!G.syncWithCamera) return;
        const detected = detectActiveViewFromDOM();
        if (detected !== G.activeView) setActiveView(detected);
    }

    function clearScheduledViewChecks() {
        checkViewTimers.forEach((id) => clearTimeout(id));
        checkViewTimers.clear();
    }

    function triggerCheckView() {
        clearScheduledViewChecks();
        checkView();
        [100, 250, 500].forEach((delay) => {
            const tid = setTimeout(() => {
                checkViewTimers.delete(tid);
                checkView();
            }, delay);
            checkViewTimers.add(tid);
        });
    }

    function clearMountedRefs() {
        deselect();
        document.querySelectorAll('.er-item').forEach((el) => el.remove());
        if (LAYER_BACK) LAYER_BACK.textContent = '';
        if (LAYER_FRONT) LAYER_FRONT.textContent = '';
        REFS.clear();
        expandedRowIds.clear();
    }

    function isUnsavedProjectId(id) {
        return id === 'unsaved' || (typeof id === 'string' && id.startsWith('unsaved#'));
    }

    async function migrateUnsavedRefs(oldProjId, newProjId) {
        if (!oldProjId || !newProjId || oldProjId === newProjId) return;
        if (!isUnsavedProjectId(oldProjId) || isUnsavedProjectId(newProjId)) return;

        await migrateFromIndexedDBOnce();
        const list = readMetaList();
        let migratedCount = 0;
        const updated = list.map((rec) => {
            if (rec.projectId === oldProjId || isUnsavedProjectId(rec.projectId)) {
                migratedCount++;
                return { ...rec, projectId: newProjId };
            }
            return rec;
        });
        if (migratedCount === 0) return;
        writeMetaList(updated);
        REFS.forEach((entry) => {
            if (entry.rec && (entry.rec.projectId === oldProjId || isUnsavedProjectId(entry.rec.projectId))) {
                entry.rec.projectId = newProjId;
            }
        });
        LOG(`Migrated ${migratedCount} references from ${oldProjId} to ${newProjId}`);
    }

    async function restore(forcedPrevId) {
        if (isRestoring) {
            pendingRestorePrevId = forcedPrevId || currentLoadedProjectId;
            return;
        }
        isRestoring = true;
        try {
            const currentProjId = getProjectId();
            const prevId = forcedPrevId || currentLoadedProjectId;
            if (prevId && prevId !== currentProjId) await migrateUnsavedRefs(prevId, currentProjId);
            if (currentLoadedProjectId === currentProjId && !forcedPrevId) return;
            currentLoadedProjectId = currentProjId;

            clearMountedRefs();
            const saved = await dbAll();
            let touchedLegacy = false;
            const projectRefs = saved.filter((rec) => {
                if (!rec.projectId) {
                    rec.projectId = currentProjId;
                    touchedLegacy = true;
                    return true;
                }
                return rec.projectId === currentProjId;
            });
            if (touchedLegacy) {
                const byId = new Map(readMetaList().map((r) => [r.id, r]));
                projectRefs.forEach((r) => byId.set(r.id, r));
                writeMetaList([...byId.values()]);
            }
            projectRefs.sort((a, b) => (a.z || 0) - (b.z || 0));
            projectRefs.forEach((rec) => {
                G.zTop = Math.max(G.zTop, rec.z || 9100);
                mountRef(rec, null);
            });
            refreshLayerZOrder();
            refreshList();
            LOG(`Restored ${projectRefs.length} references for project ${currentProjId}`);
        } finally {
            isRestoring = false;
            if (pendingRestorePrevId !== null) {
                const nextPrev = pendingRestorePrevId;
                pendingRestorePrevId = null;
                if (getProjectId() !== currentLoadedProjectId) restore(nextPrev);
            }
        }
    }

    // =================================================================================
    // INIT & CLEANUP
    // =================================================================================
    /**
     * Detaches all listeners, timers, observers, and DOM nodes for clean teardown / hot reload.
     */
    function cleanup() {
        if (activeDragCleanup) activeDragCleanup();
        if (viewWatchdogId !== null) { clearInterval(viewWatchdogId); viewWatchdogId = null; }
        clearScheduledViewChecks();
        if (viewportResizeObserver) { viewportResizeObserver.disconnect(); viewportResizeObserver = null; }
        trackedListeners.forEach(({ target, type, handler, options }) => {
            try { target.removeEventListener(type, handler, options); } catch (_) {}
        });
        trackedListeners.length = 0;
        clearMountedRefs();
        [LAYER_BACK, LAYER_FRONT, TOOLBAR, win, launcherBtn, fileInput, document.getElementById(STYLE_ID)]
            .forEach((node) => { if (node && node.remove) node.remove(); });
        window.egoRefLoaded = false;
    }

    function bindSystemEvents() {
        addTrackedListener(document, 'mouseup', triggerCheckView, { passive: true });
        addTrackedListener(document, 'keyup', triggerCheckView, { passive: true });
        addTrackedListener(window, 'focus', triggerCheckView, { passive: true });

        addTrackedListener(window, 'pl-project-changed', (e) => {
            const prevId = (e.detail && e.detail.prev && e.detail.prev.id) || currentLoadedProjectId;
            restore(prevId);
        });

        addTrackedListener(window, 'pcmc-camera-bookmark-loaded', (e) => {
            G.activeCameraBookmarkId = e.detail ? (e.detail.bookmarkId || e.detail.id || null) : null;
            G.activeCameraBookmarkName = e.detail ? (e.detail.bookmarkName || e.detail.name || null) : null;
            REFS.forEach(applyTransform);
        });

        addTrackedListener(window, 'pcmc-camera-bookmark-unloaded', () => {
            G.activeCameraBookmarkId = null;
            G.activeCameraBookmarkName = null;
            REFS.forEach(applyTransform);
        });
    }

    function exposePublicApi() {
        window.PCMC_EgoRef = {
            version: MOD_VERSION,
            createRef,
            addFromFile,
            openWindow,
            closeWindow,
            selectRef,
            removeRef,
            toggleHideAll,
            setActiveView,
            cleanup,
            REFS,
            G
        };
        window[CLEANUP_KEY] = cleanup;
    }

    function initialize() {
        if (!document.body) return;
        ensureProjectIdLoader();
        injectStyles();
        createDOM();
        bindInput();
        bindSystemEvents();
        restore();
        viewWatchdogId = setInterval(checkView, VIEW_WATCHDOG_MS);
        checkView();
        exposePublicApi();
        LOG(`Initialized v${MOD_VERSION}. ModPanel button: #egoref-button. Hotkey: ${G.hotkey}`);
    }

    if (document.readyState === 'loading') {
        addTrackedListener(document, 'DOMContentLoaded', initialize);
    } else {
        initialize();
    }
})();
