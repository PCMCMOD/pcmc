/**
 * PCMC C4D Sync Mod
 * Synchronizes Plasticity camera with Cinema 4D camera in real-time over a local HTTP bridge.
 *
 * @version 1.3.0
 * @data-map
 * - api.storage['pcmc_c4d_sync'] -> Mods_data/Storage/pcmc_c4d_sync.json
 *   Fields: { windowPos: { top, left, width, height }, ip, port, forceC4DMaster, lanEnabled, scale, autoScale }
 * - localStorage['pls_boot_lang'] (read-only) -> UI language ('en' | 'ru')
 * - localStorage['pcmc_ghost_mode'] (read-only) -> Ghost Mode guard ('1' skips UI injection)
 */
;(function () {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    // Ghost Mode hides all visual mod UI and skips background loops.
    try {
        if (window.localStorage && localStorage.getItem('pcmc_ghost_mode') === '1') return;
    } catch (e) {}

    // Dispose any prior hot-reloaded instance before attaching new timers or DOM.
    if (typeof window.__pcmc_c4d_sync_dispose === 'function') {
        try { window.__pcmc_c4d_sync_dispose(); } catch (e) {}
    }

    const MOD_ID = 'pcmc_c4d_sync';
    const MOD_VERSION = '1.3.0';
    const DEFAULT_IP = '127.0.0.1';
    const DEFAULT_PORT = 8985;
    const LEGACY_PORT = 8981;
    const MIN_SCALE = 1e-6;
    const MAX_SCALE = 1e6;
    const MIN_WIN_WIDTH = 195;
    const MIN_WIN_HEIGHT = 275;
    const POLL_INTERVAL_MS = 16;
    const GET_TIMEOUT_MS = 150;
    const POST_TIMEOUT_MS = 1000;
    const ERROR_RETRY_MS = 1000;
    const POST_COOLDOWN_MS = 500;
    const ERROR_LOG_COOLDOWN_MS = 10000;
    const LERP_FACTOR = 0.35;
    const POS_EPS = 1e-4;
    const QUAT_EPS = 1e-5;
    const FOV_EPS = 1e-3;
    const INIT_INTERVAL_MS = 500;
    const MAX_INIT_ATTEMPTS = 60;

    const FALLBACK_SVG = '<svg width="20" height="20" stroke-width="2" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M21.1679 8C19.6247 4.46819 16.1006 2 11.9999 2C6.81459 2 2.55104 5.94668 2.04932 11" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path><path d="M17 8H21.4C21.7314 8 22 7.73137 22 7.4V3" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path><path d="M2.88146 16C4.42458 19.5318 7.94874 22 12.0494 22C17.2347 22 21.4983 18.0533 22 13" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path><path d="M7.04932 16H2.64932C2.31795 16 2.04932 16.2686 2.04932 16.6V21" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
    const PIN_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1z"/></svg>';
    const CROSS_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

    const I18N = {
        en: {
            title: 'C4D Camera Sync',
            startSync: 'Start Sync',
            stopSync: 'Stop Sync',
            scaleDown: '/10 Scale',
            scaleUp: 'x10 Scale',
            scaleLabel: 'Scale Factor',
            autoScale: 'Auto Scale (C4D units)',
            autoScaleTip: 'Automatically match scale using Cinema 4D document units (mm, cm, m, in, ft)',
            autoTag: 'auto',
            forceMaster: 'Force C4D Master',
            forceMasterTip: 'Lock Cinema 4D as camera master even when Plasticity is focused',
            lanMode: 'LAN',
            lanModeTip: 'Allow private LAN IP addresses (10.x, 172.16-31.x, 192.168.x, .local). Off = loopback only',
            pinTip: 'Pin window',
            closeTip: 'Close window',
            coreRequired: 'PCMC_UI Core is required to open C4D Camera Sync.',
            hostBlocked: 'Non-local host blocked; reverted to 127.0.0.1',
            lanHint: 'Enable LAN to use a private network IP',
            invalidPort: 'Port must be between 1 and 65535'
        },
        ru: {
            title: 'Синхронизация камеры C4D',
            startSync: 'Старт синхронизации',
            stopSync: 'Стоп синхронизации',
            scaleDown: '/10 Масштаб',
            scaleUp: 'x10 Масштаб',
            scaleLabel: 'Масштаб',
            autoScale: 'Авто-масштаб (единицы C4D)',
            autoScaleTip: 'Автоматически подставлять масштаб из единиц документа Cinema 4D (mm, cm, m, in, ft)',
            autoTag: 'авто',
            forceMaster: 'C4D всегда главный',
            forceMasterTip: 'Фиксировать камеру Cinema 4D как главную даже при фокусе в Plasticity',
            lanMode: 'LAN',
            lanModeTip: 'Разрешить приватные адреса LAN (10.x, 172.16-31.x, 192.168.x, .local). Выкл = только loopback',
            pinTip: 'Закрепить окно',
            closeTip: 'Закрыть окно',
            coreRequired: 'Для окна C4D Camera Sync требуется _PCMC_Core (PCMC_UI).',
            hostBlocked: 'Внешний адрес отклонен; возвращено 127.0.0.1',
            lanHint: 'Включите LAN для приватного IP сети',
            invalidPort: 'Порт должен быть в диапазоне 1-65535'
        }
    };

    /** Returns the localized string table based on `pls_boot_lang` or browser locale. */
    function getLocale() {
        let lang = 'en';
        try {
            const raw = (window.localStorage && localStorage.getItem('pls_boot_lang')) || navigator.language || 'en';
            if (String(raw).toLowerCase().startsWith('ru')) lang = 'ru';
        } catch (e) {}
        return I18N[lang];
    }

    const t = getLocale();

    const DEFAULT_STATE = {
        windowPos: { top: 150, left: 150, width: 235, height: 290 },
        ip: DEFAULT_IP,
        port: DEFAULT_PORT,
        forceC4DMaster: false,
        lanEnabled: false,
        scale: 1.0,
        autoScale: true
    };

    /** Checks whether a host string is strictly a local loopback address. */
    function isLoopbackHost(host) {
        const lower = String(host || '').trim().toLowerCase();
        return lower === '127.0.0.1' || lower === 'localhost' || lower === '::1' || lower === '[::1]';
    }

    /** Checks whether a host string is an RFC1918 private LAN IPv4 or `.local` hostname. */
    function isPrivateLanHost(host) {
        const lower = String(host || '').trim().toLowerCase();
        if (lower.endsWith('.local') && /^[a-z0-9.-]+$/.test(lower)) return true;
        const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
        if (!m) return false;
        const octets = m.slice(1).map(Number);
        if (octets.some((n) => n < 0 || n > 255)) return false;
        if (octets[0] === 10) return true;
        if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) return true;
        if (octets[0] === 192 && octets[1] === 168) return true;
        return false;
    }

    /** Validates host against the current LAN setting and normalizes invalid entries to loopback. */
    function sanitizeHost(rawHost, lanEnabled) {
        const cleaned = String(rawHost || '').trim();
        if (!cleaned || isLoopbackHost(cleaned)) {
            return { host: cleaned || DEFAULT_IP, rejected: false };
        }
        if (lanEnabled && isPrivateLanHost(cleaned)) {
            return { host: cleaned, rejected: false };
        }
        return { host: DEFAULT_IP, rejected: true };
    }

    /** Formats IPv6 loopback properly for HTTP URL construction. */
    function formatHostForUrl(host) {
        if (host === '::1') return '[::1]';
        return host;
    }

    /** Validates a TCP port number and migrates the legacy conflicting 8981 port to 8985. */
    function sanitizePort(rawPort) {
        const parsed = parseInt(rawPort, 10);
        if (!Number.isFinite(parsed) || parsed === LEGACY_PORT || parsed < 1 || parsed > 65535) {
            return { port: DEFAULT_PORT, valid: parsed === LEGACY_PORT || rawPort === undefined || rawPort === null || rawPort === '' };
        }
        return { port: parsed, valid: true };
    }

    /** Clamps a numeric scale multiplier into safe finite bounds. */
    function clampScale(rawScale) {
        const num = Number(rawScale);
        if (!Number.isFinite(num) || num <= 0) return 1.0;
        return Math.min(MAX_SCALE, Math.max(MIN_SCALE, num));
    }

    /** Clamps persisted window geometry into current viewport bounds to prevent off-screen windows. */
    function sanitizeWindowPos(rawPos) {
        const src = rawPos && typeof rawPos === 'object' ? rawPos : DEFAULT_STATE.windowPos;
        const width = Number.isFinite(Number(src.width)) ? Math.max(MIN_WIN_WIDTH, Number(src.width)) : DEFAULT_STATE.windowPos.width;
        const height = Number.isFinite(Number(src.height)) ? Math.max(MIN_WIN_HEIGHT, Number(src.height)) : DEFAULT_STATE.windowPos.height;
        const maxLeft = Math.max(0, window.innerWidth - 60);
        const maxTop = Math.max(0, window.innerHeight - 40);
        const left = Number.isFinite(Number(src.left)) ? Math.min(maxLeft, Math.max(0, Number(src.left))) : DEFAULT_STATE.windowPos.left;
        const top = Number.isFinite(Number(src.top)) ? Math.min(maxTop, Math.max(0, Number(src.top))) : DEFAULT_STATE.windowPos.top;
        return { top, left, width, height };
    }

    /** Loads and validates persisted state from `api.storage`, tolerating missing or corrupt data. */
    function loadState() {
        let raw = null;
        try {
            raw = api.storage ? api.storage.get(MOD_ID) : null;
        } catch (e) {
            raw = null;
        }
        const src = raw && typeof raw === 'object' ? raw : {};
        const lanEnabled = Boolean(src.lanEnabled);
        const hostCheck = sanitizeHost(src.ip, lanEnabled);
        const portCheck = sanitizePort(src.port);
        return {
            windowPos: sanitizeWindowPos(src.windowPos),
            ip: hostCheck.host,
            port: portCheck.port,
            forceC4DMaster: Boolean(src.forceC4DMaster),
            lanEnabled,
            scale: clampScale(src.scale),
            autoScale: src.autoScale === undefined ? true : Boolean(src.autoScale)
        };
    }

    const state = loadState();

    function saveState() {
        try {
            if (api.storage) api.storage.set(MOD_ID, state);
        } catch (e) {}
    }

    // Runtime sync state
    let syncEnabled = false;
    let syncIntervalId = null;
    let smoothFrameId = null;
    let retryTimeoutId = null;
    let initIntervalId = null;
    let isFetching = false;
    let isPosting = false;
    let lastPostTime = 0;
    let lastErrorLogTime = 0;
    let lastErrorMsg = '';
    let lastCameraPosition = null;
    let lastCameraQuaternion = null;
    let currentGetController = null;
    let currentPostController = null;
    let targetPos = null;
    let targetQuat = null;
    let targetFov = null;
    let detectedUnitScale = null;
    let detectedUnitLabel = '';

    // UI references
    let mainWindowRef = null;
    let bigSyncBtnRef = null;
    let noticeElRef = null;
    let scaleStatusRef = null;
    let autoScaleCheckboxRef = null;

    /** Formats and renders the active scale multiplier and auto-detected unit label. */
    function updateScaleStatus() {
        if (autoScaleCheckboxRef) autoScaleCheckboxRef.checked = Boolean(state.autoScale);
        if (!scaleStatusRef) return;
        const formatted = state.scale.toFixed(6).replace(/\.?0+$/, '') || '1';
        if (state.autoScale) {
            const suffix = detectedUnitLabel ? `${t.autoTag}: ${detectedUnitLabel}` : t.autoTag;
            scaleStatusRef.textContent = `${t.scaleLabel}: ${formatted}x (${suffix})`;
            return;
        }
        scaleStatusRef.textContent = `${t.scaleLabel}: ${formatted}x`;
    }

    /** Throttles repeated identical network error logs to avoid flooding DevTools. */
    function logNetworkError(prefix, message) {
        const now = Date.now();
        if (message === lastErrorMsg && now - lastErrorLogTime < ERROR_LOG_COOLDOWN_MS) return;
        lastErrorMsg = message;
        lastErrorLogTime = now;
        console.log(`[PCMC C4D Sync] ${prefix}:`, message);
    }

    /** Shows a brief inline notice inside the mod window when input validation fails. */
    function showNotice(text) {
        if (!noticeElRef) return;
        noticeElRef.textContent = text || '';
        noticeElRef.style.display = text ? 'block' : 'none';
    }

    /** Returns an icon SVG from `PCMC_IconManager` with an inline SVG fallback. */
    function getIconSvg(name, fallbackSvg, dir) {
        if (window.PCMC_IconManager && typeof window.PCMC_IconManager.getIcon === 'function') {
            try {
                const svg = dir
                    ? window.PCMC_IconManager.getIcon(name, dir, fallbackSvg)
                    : window.PCMC_IconManager.getIcon(name);
                if (svg) return svg;
            } catch (e) {}
        }
        return fallbackSvg;
    }

    /** Creates and registers the ModPanel launcher button with `data-pcmc-panel-btn`. */
    function injectToggleButton() {
        if (document.getElementById('pcmc-c4d-sync-btn')) return;

        const btn = document.createElement('button');
        btn.id = 'pcmc-c4d-sync-btn';
        btn.className = 'pcmc-icon-btn';
        btn.setAttribute('data-pcmc-panel-btn', 'true');
        btn.setAttribute('data-pcmc-title', t.title);
        btn.innerHTML = getIconSvg('PCMC_C4DSync_icon.svg', FALLBACK_SVG, typeof __dirname !== 'undefined' ? __dirname : '');

        btn.onclick = (e) => {
            e.stopPropagation();
            toggleMainWindow();
        };

        document.body.appendChild(btn);
        updateSyncButtonUI();

        try {
            if (window.PCMC_Commands && typeof window.PCMC_Commands.registerCommand === 'function') {
                window.PCMC_Commands.registerCommand('c4d_camera_sync', t.title, toggleMainWindow);
            }
        } catch (e) {}
    }

    /** Updates active styling and label on both the toolbar icon button and window button. */
    function updateSyncButtonUI() {
        const tb = document.getElementById('pcmc-c4d-sync-btn');
        if (tb) {
            tb.style.background = syncEnabled ? 'rgba(237, 157, 61, 0.4)' : '';
            tb.style.borderColor = syncEnabled ? 'rgba(237, 157, 61, 0.8)' : '';
            tb.style.color = syncEnabled ? 'rgb(237, 157, 61)' : '';
        }
        if (bigSyncBtnRef) {
            bigSyncBtnRef.textContent = syncEnabled ? t.stopSync : t.startSync;
            bigSyncBtnRef.style.background = syncEnabled ? 'rgba(237, 157, 61, 0.4)' : '';
            bigSyncBtnRef.style.borderColor = syncEnabled ? 'rgba(237, 157, 61, 0.8)' : '';
            bigSyncBtnRef.style.color = syncEnabled ? 'rgb(237, 157, 61)' : '';
        }
    }

    function toggleMainWindow() {
        if (mainWindowRef && document.body.contains(mainWindowRef)) {
            closeMainWindow();
            return;
        }
        openMainWindow();
    }

    function closeMainWindow() {
        if (!mainWindowRef) return;
        const rect = mainWindowRef.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            state.windowPos = sanitizeWindowPos({
                top: rect.top,
                left: rect.left,
                width: rect.width,
                height: rect.height
            });
            saveState();
        }
        mainWindowRef.remove();
        mainWindowRef = null;
        bigSyncBtnRef = null;
        noticeElRef = null;
        scaleStatusRef = null;
        autoScaleCheckboxRef = null;
    }

    /** Builds the draggable window header with pin and close icon buttons. */
    function createHeader(win) {
        const header = document.createElement('div');
        header.className = 'pcmc-window-header';
        header.style.cssText = 'padding: 6px 10px; display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid rgba(255,255,255,0.05);';

        const title = document.createElement('div');
        title.style.cssText = 'font-weight: bold; font-size: 11px; user-select: none; color: rgb(var(--neutral-400));';
        title.textContent = t.title;

        const controls = document.createElement('div');
        controls.style.cssText = 'display: flex; align-items: center; gap: 5px;';

        const pinBtn = document.createElement('button');
        pinBtn.className = 'pcmc-icon-btn';
        pinBtn.setAttribute('data-pcmc-title', t.pinTip);
        pinBtn.innerHTML = getIconSvg('pin', PIN_SVG);
        pinBtn.onclick = () => {
            win.classList.toggle('pcmc-pinned');
            pinBtn.classList.toggle('active');
        };

        const closeBtn = document.createElement('button');
        closeBtn.className = 'pcmc-icon-btn';
        closeBtn.setAttribute('data-pcmc-title', t.closeTip);
        closeBtn.innerHTML = getIconSvg('cross', CROSS_SVG);
        closeBtn.onclick = closeMainWindow;

        controls.append(pinBtn, closeBtn);
        header.append(title, controls);
        return header;
    }

    /** Builds a labeled checkbox row using a native `<label>` for single-handler toggling. */
    function createToggleRow(labelText, tipText, checked, onChange) {
        const row = document.createElement('label');
        row.style.cssText = 'display: flex; align-items: center; justify-content: space-between; width: 100%; user-select: none; cursor: pointer; margin-top: 2px;';
        if (tipText) row.setAttribute('data-pcmc-title', tipText);

        const text = document.createElement('span');
        text.style.cssText = 'font-size: 11px; color: rgb(var(--neutral-300, 200 200 200));';
        text.textContent = labelText;

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = Boolean(checked);
        checkbox.style.cssText = 'cursor: pointer; accent-color: rgb(237, 157, 61);';
        checkbox.onchange = (e) => onChange(e.target.checked);

        row.append(text, checkbox);
        return row;
    }

    /** Builds the IP and port input row with host/LAN and port range validation. */
    function createEndpointRow() {
        const row = document.createElement('div');
        row.style.cssText = 'display: flex; gap: 8px; width: 100%; align-items: center; margin-bottom: 2px;';

        const inputCss = 'font-size: 11px; padding: 4px 6px; background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.1); color: #fff; border-radius: 3px; outline: none; min-width: 0;';

        const ipInput = document.createElement('input');
        ipInput.style.cssText = `flex: 2; ${inputCss}`;
        ipInput.value = state.ip;
        ipInput.placeholder = DEFAULT_IP;
        ipInput.onchange = (e) => {
            const res = sanitizeHost(e.target.value, state.lanEnabled);
            state.ip = res.host;
            ipInput.value = res.host;
            if (res.rejected) {
                showNotice(state.lanEnabled ? t.hostBlocked : t.lanHint);
            } else {
                showNotice('');
            }
            saveState();
        };

        const portInput = document.createElement('input');
        portInput.type = 'number';
        portInput.min = '1';
        portInput.max = '65535';
        portInput.style.cssText = `flex: 1; ${inputCss}`;
        portInput.value = String(state.port);
        portInput.placeholder = String(DEFAULT_PORT);
        portInput.onchange = (e) => {
            const res = sanitizePort(e.target.value);
            state.port = res.port;
            portInput.value = String(res.port);
            showNotice(res.valid ? '' : t.invalidPort);
            saveState();
        };

        row.append(ipInput, portInput);
        return { row, ipInput };
    }

    /** Builds the Auto Scale toggle, manual /10 and x10 buttons, and live unit readout. */
    function createScaleSection() {
        const autoRow = createToggleRow(t.autoScale, t.autoScaleTip, state.autoScale, (checked) => {
            state.autoScale = checked;
            if (checked && Number.isFinite(detectedUnitScale) && detectedUnitScale > 0) {
                state.scale = clampScale(detectedUnitScale);
            }
            showNotice('');
            updateScaleStatus();
            saveState();
        });
        autoScaleCheckboxRef = autoRow.querySelector('input');

        const scaleRow = document.createElement('div');
        scaleRow.style.cssText = 'display: flex; gap: 8px; width: 100%;';

        const statusLabel = document.createElement('div');
        statusLabel.style.cssText = 'font-size: 10px; color: rgb(var(--neutral-400)); text-align: center; width: 100%; margin-top: 2px; user-select: none; opacity: 0.85;';
        scaleStatusRef = statusLabel;
        updateScaleStatus();

        const btnDown = document.createElement('button');
        btnDown.className = 'pcmc-btn';
        btnDown.style.cssText = 'flex: 1; font-size: 11px;';
        btnDown.textContent = t.scaleDown;
        btnDown.onclick = () => {
            state.autoScale = false;
            state.scale = clampScale(state.scale / 10);
            showNotice('');
            updateScaleStatus();
            saveState();
        };

        const btnUp = document.createElement('button');
        btnUp.className = 'pcmc-btn';
        btnUp.style.cssText = 'flex: 1; font-size: 11px;';
        btnUp.textContent = t.scaleUp;
        btnUp.onclick = () => {
            state.autoScale = false;
            state.scale = clampScale(state.scale * 10);
            showNotice('');
            updateScaleStatus();
            saveState();
        };

        scaleRow.append(btnDown, btnUp);
        return { autoRow, scaleRow, statusLabel };
    }

    /** Opens the floating C4D Camera Sync control window. */
    function openMainWindow() {
        if (!window.PCMC_UI) {
            console.error(`[PCMC C4D Sync] ${t.coreRequired}`);
            return;
        }

        const pos = sanitizeWindowPos(state.windowPos);
        state.windowPos = pos;

        const win = document.createElement('div');
        win.id = 'pcmc-c4d-sync-window';
        win.className = 'pcmc-window';
        win.setAttribute('data-pcmc-version', MOD_VERSION);
        win.style.cssText = `top: ${pos.top}px; left: ${pos.left}px; width: ${pos.width}px; height: ${pos.height}px; display: flex; flex-direction: column;`;
        mainWindowRef = win;

        const header = createHeader(win);
        const contentWrap = document.createElement('div');
        contentWrap.style.cssText = 'display: flex; flex-direction: column; flex-grow: 1; padding: 10px; gap: 7px; align-items: center; justify-content: center;';

        const { row: settingsRow, ipInput } = createEndpointRow();

        const lanRow = createToggleRow(t.lanMode, t.lanModeTip, state.lanEnabled, (checked) => {
            state.lanEnabled = checked;
            const res = sanitizeHost(ipInput.value, checked);
            state.ip = res.host;
            ipInput.value = res.host;
            showNotice(res.rejected ? t.hostBlocked : '');
            saveState();
        });

        const masterRow = createToggleRow(t.forceMaster, t.forceMasterTip, state.forceC4DMaster, (checked) => {
            state.forceC4DMaster = checked;
            saveState();
        });

        const bigSyncBtn = document.createElement('button');
        bigSyncBtnRef = bigSyncBtn;
        bigSyncBtn.className = 'pcmc-btn pcmc-btn-primary';
        bigSyncBtn.style.cssText = 'width: 100%; height: 40px; font-weight: bold; font-size: 13px; transition: all 0.2s;';
        bigSyncBtn.onclick = toggleSync;

        const noticeEl = document.createElement('div');
        noticeElRef = noticeEl;
        noticeEl.style.cssText = 'display: none; font-size: 10px; color: rgb(237, 157, 61); text-align: center; width: 100%; line-height: 1.25;';

        const { autoRow, scaleRow, statusLabel } = createScaleSection();

        contentWrap.append(settingsRow, lanRow, masterRow, bigSyncBtn, noticeEl, autoRow, scaleRow, statusLabel);
        win.append(header, contentWrap);
        document.body.appendChild(win);

        updateSyncButtonUI();

        window.PCMC_UI.makeDraggable(win, header);
        window.PCMC_UI.makeResizable(win, {
            minWidth: MIN_WIN_WIDTH,
            minHeight: MIN_WIN_HEIGHT,
            handles: 'right, bottom, bottom-right',
            onResizeEnd: () => {
                state.windowPos = sanitizeWindowPos({
                    top: win.offsetTop,
                    left: win.offsetLeft,
                    width: win.offsetWidth,
                    height: win.offsetHeight
                });
                saveState();
            }
        });
        window.PCMC_UI.bringWindowToFront(win);
    }

    /** Cancels all active timers, animation frames, and in-flight HTTP requests. */
    function stopSyncLoops() {
        if (syncIntervalId) {
            clearInterval(syncIntervalId);
            syncIntervalId = null;
        }
        if (smoothFrameId) {
            cancelAnimationFrame(smoothFrameId);
            smoothFrameId = null;
        }
        if (retryTimeoutId) {
            clearTimeout(retryTimeoutId);
            retryTimeoutId = null;
        }
        if (currentGetController) {
            try { currentGetController.abort(); } catch (e) {}
            currentGetController = null;
        }
        if (currentPostController) {
            try { currentPostController.abort(); } catch (e) {}
            currentPostController = null;
        }
        isFetching = false;
        isPosting = false;
    }

    function toggleSync() {
        syncEnabled = !syncEnabled;
        console.log(`[PCMC C4D Sync] Toggled: ${syncEnabled}`);

        if (syncEnabled) {
            lastCameraPosition = null;
            lastCameraQuaternion = null;
            targetPos = null;
            targetQuat = null;
            targetFov = null;
            lastErrorMsg = '';
            stopSyncLoops();
            syncIntervalId = setInterval(fetchC4DDataLoop, POLL_INTERVAL_MS);
            smoothFrameId = requestAnimationFrame(renderSmoothLoop);
        } else {
            stopSyncLoops();
        }
        updateSyncButtonUI();
    }

    function getViewport() {
        if (window.PCMC_Editor && typeof window.PCMC_Editor.getViewport === 'function') {
            return window.PCMC_Editor.getViewport();
        }
        const editor = (window.PCMC_Editor && window.PCMC_Editor.editor) || window.__editor;
        if (editor && editor.viewports) {
            try { return [...editor.viewports][0]; } catch (e) {}
        }
        return null;
    }

    /** Validates that a value is a 3-element array of finite numbers. */
    function isVec3(value) {
        return Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === 'number' && Number.isFinite(n));
    }

    /** Validates incoming camera JSON payload from the Cinema 4D bridge. */
    function isValidCameraPayload(data) {
        if (!data || typeof data !== 'object') return false;
        if (!isVec3(data.pos) || !isVec3(data.v1) || !isVec3(data.v2) || !isVec3(data.v3)) return false;
        if (data.fov !== undefined && (typeof data.fov !== 'number' || !Number.isFinite(data.fov) || data.fov <= 0 || data.fov >= Math.PI)) {
            return false;
        }
        return true;
    }

    /** Synchronizes Plasticity's OrbitControls internal state to match the camera transform. */
    function syncOrbitControls(camera, ctrl) {
        if (!ctrl) return;
        const Vector3 = camera.position.constructor;
        const forward = new Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const targetDist = Number.isFinite(ctrl.radius) ? ctrl.radius : 10;

        if (ctrl.target && typeof ctrl.target.copy === 'function') {
            ctrl.target.copy(camera.position).add(forward.multiplyScalar(targetDist));
            if (ctrl.targetEnd) ctrl.targetEnd.copy(ctrl.target);
        }
        if (ctrl.quaternion && typeof ctrl.quaternion.copy === 'function') {
            ctrl.quaternion.copy(camera.quaternion);
            if (ctrl.quaternionEnd) ctrl.quaternionEnd.copy(ctrl.quaternion);
        }
        if (ctrl.snaplessQuaternion && typeof ctrl.snaplessQuaternion.copy === 'function') {
            ctrl.snaplessQuaternion.copy(camera.quaternion);
        }
        if (ctrl.snappedQuaternion && typeof ctrl.snappedQuaternion.copy === 'function') {
            ctrl.snappedQuaternion.copy(camera.quaternion);
        }
        if (ctrl.panOffset) ctrl.panOffset.set(0, 0, 0);
        if (ctrl.panOffsetEnd) ctrl.panOffsetEnd.set(0, 0, 0);
        if (ctrl.focalOffset) ctrl.focalOffset.set(0, 0, 0);
        if (ctrl.focalOffsetEnd) ctrl.focalOffsetEnd.set(0, 0, 0);

        if (typeof ctrl.update === 'function') {
            try { ctrl.update(); } catch (e) {}
        }
    }

    /**
     * Continuous display-aligned interpolation loop for smooth camera motion.
     * Skips camera mutations and `needsRender` when already converged within epsilon.
     */
    function renderSmoothLoop() {
        if (!syncEnabled) return;

        if (targetPos && targetQuat) {
            const isPlasticityActive = document.hasFocus() && !state.forceC4DMaster;
            if (!isPlasticityActive) {
                const vp = getViewport();
                if (vp && vp.camera) {
                    const posDist = vp.camera.position.distanceTo(targetPos);
                    const dot = Math.min(1, Math.abs(vp.camera.quaternion.dot(targetQuat)));
                    const quatDiff = 1 - dot;
                    const fovDiff = targetFov !== null ? Math.abs(vp.camera.fov - targetFov) : 0;

                    if (posDist > POS_EPS || quatDiff > QUAT_EPS || fovDiff > FOV_EPS) {
                        if (posDist <= POS_EPS * 2 && quatDiff <= QUAT_EPS * 2 && fovDiff <= FOV_EPS * 2) {
                            vp.camera.position.copy(targetPos);
                            vp.camera.quaternion.copy(targetQuat);
                            if (targetFov !== null) vp.camera.fov = targetFov;
                        } else {
                            vp.camera.position.lerp(targetPos, LERP_FACTOR);
                            vp.camera.quaternion.slerp(targetQuat, LERP_FACTOR);
                            if (targetFov !== null) {
                                vp.camera.fov += (targetFov - vp.camera.fov) * LERP_FACTOR;
                            }
                        }
                        vp.camera.updateProjectionMatrix();
                        vp.camera.updateMatrixWorld(true);
                        syncOrbitControls(vp.camera, vp.orbitControls || vp.controls);
                        vp.needsRender = true;
                    }
                }
            }
        }

        smoothFrameId = requestAnimationFrame(renderSmoothLoop);
    }

    function getCameraUrl() {
        return `http://${formatHostForUrl(state.ip)}:${state.port}/camera`;
    }

    /** Sends the Plasticity camera matrix and FOV to the Cinema 4D bridge server. */
    async function pushToC4D(camera) {
        if (isPosting || !syncEnabled) return;
        const scale = clampScale(state.scale);
        isPosting = true;
        lastPostTime = Date.now();

        const controller = new AbortController();
        currentPostController = controller;
        const timeoutId = setTimeout(() => controller.abort(), POST_TIMEOUT_MS);

        try {
            const m = camera.matrixWorld.elements;
            const X_p = [m[0], m[1], m[2]];
            const Y_p = [m[4], m[5], m[6]];
            const Z_p = [m[8], m[9], m[10]];
            const pos_p = [m[12], m[13], m[14]];

            const v1_c = [X_p[0], X_p[2], X_p[1]];
            const v2_c = [Y_p[0], Y_p[2], Y_p[1]];
            const v3_c = [-Z_p[0], -Z_p[2], -Z_p[1]];
            const pos_c = [pos_p[0] / scale, pos_p[2] / scale, pos_p[1] / scale];

            const aspect = Number.isFinite(camera.aspect) && camera.aspect > 0 ? camera.aspect : 16 / 9;
            const vFovRad = (Number.isFinite(camera.fov) && camera.fov > 0 ? camera.fov : 20) * (Math.PI / 180);
            const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * aspect);
            const isOrtho = camera.mode === 'orthographic' || Boolean(camera.isOrthographicCamera);

            const payload = {
                v1: v1_c, v2: v2_c, v3: v3_c, pos: pos_c,
                fov: hFovRad, projection: isOrtho ? 1 : 0
            };

            const res = await fetch(getCameraUrl(), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: controller.signal
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
        } catch (e) {
            if (e && e.name !== 'AbortError') {
                logNetworkError('POST error', e.message || String(e));
            }
        } finally {
            clearTimeout(timeoutId);
            if (currentPostController === controller) currentPostController = null;
            isPosting = false;
        }
    }

    /** Polls the Cinema 4D bridge for camera updates when Plasticity is in Slave mode. */
    function triggerFetch() {
        if (isFetching || !syncEnabled) return;
        // Skip polling briefly after pushing so C4D does not echo our own update back.
        if (Date.now() - lastPostTime < POST_COOLDOWN_MS) return;

        isFetching = true;
        const controller = new AbortController();
        currentGetController = controller;
        const timeoutId = setTimeout(() => controller.abort(), GET_TIMEOUT_MS);

        fetch(getCameraUrl(), {
            method: 'GET',
            cache: 'no-store',
            signal: controller.signal
        }).then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        }).then((data) => {
            if (!syncEnabled) return;
            applyC4DCamera(data);
        }).catch((e) => {
            if (!syncEnabled || !e || e.name === 'AbortError') return;
            logNetworkError('Fetch error', e.message || String(e));
            if (retryTimeoutId) clearTimeout(retryTimeoutId);
            retryTimeoutId = setTimeout(() => {
                retryTimeoutId = null;
                isFetching = false;
            }, ERROR_RETRY_MS);
            return;
        }).finally(() => {
            clearTimeout(timeoutId);
            if (currentGetController === controller) currentGetController = null;
            if (!retryTimeoutId) isFetching = false;
        });
    }

    function fetchC4DDataLoop() {
        if (!syncEnabled) return;
        const vp = getViewport();
        if (!vp || !vp.camera) return;

        const isPlasticityActive = document.hasFocus() && !state.forceC4DMaster;
        if (isPlasticityActive) {
            if (currentGetController) {
                try { currentGetController.abort(); } catch (e) {}
                currentGetController = null;
                isFetching = false;
            }
            if (!lastCameraPosition) {
                lastCameraPosition = vp.camera.position.clone();
                lastCameraQuaternion = vp.camera.quaternion.clone();
                return;
            }
            if (!vp.camera.position.equals(lastCameraPosition) ||
                !vp.camera.quaternion.equals(lastCameraQuaternion)) {
                pushToC4D(vp.camera);
                lastCameraPosition.copy(vp.camera.position);
                lastCameraQuaternion.copy(vp.camera.quaternion);
            }
            return;
        }

        lastCameraPosition = null;
        lastCameraQuaternion = null;
        triggerFetch();
    }

    /** Safely computes viewport aspect ratio avoiding divide-by-zero and NaN values. */
    function getSafeAspect(vp) {
        if (Number.isFinite(vp.camera.aspect) && vp.camera.aspect > 0) return vp.camera.aspect;
        if (Number.isFinite(vp.width) && Number.isFinite(vp.height) && vp.width > 0 && vp.height > 0) {
            return vp.width / vp.height;
        }
        return 16 / 9;
    }

    /** Updates detected C4D document unit metadata and applies Auto Scale when enabled. */
    function applyAutoUnitScale(data) {
        const rawScale = Number(data.unitScaleToMeters);
        if (!Number.isFinite(rawScale) || rawScale <= 0) return;
        const unitScale = clampScale(rawScale);
        const unitLabel = typeof data.unitLabel === 'string' ? data.unitLabel.slice(0, 8) : '';
        const unitChanged = unitScale !== detectedUnitScale || unitLabel !== detectedUnitLabel;
        detectedUnitScale = unitScale;
        detectedUnitLabel = unitLabel;

        if (state.autoScale && Math.abs(state.scale - unitScale) > 1e-9) {
            state.scale = unitScale;
            saveState();
            updateScaleStatus();
            return;
        }
        if (unitChanged) updateScaleStatus();
    }

    /** Applies a validated Cinema 4D camera payload to the interpolation targets. */
    function applyC4DCamera(data) {
        if (!isValidCameraPayload(data)) return;

        applyAutoUnitScale(data);

        const vp = getViewport();
        if (!vp || !vp.camera) return;

        const Vector3 = vp.camera.position.constructor;
        const Quaternion = vp.camera.quaternion.constructor;
        const Matrix4 = vp.camera.matrixWorld ? vp.camera.matrixWorld.constructor : null;
        if (!Vector3 || !Quaternion || !Matrix4) return;

        const scale = clampScale(state.scale);
        const { v1, v2, v3 } = data;
        const pos = [data.pos[0] * scale, data.pos[1] * scale, data.pos[2] * scale];

        const m = new Matrix4();
        m.set(
            v1[0], v2[0], -v3[0], pos[0],
            v1[2], v2[2], -v3[2], pos[2],
            v1[1], v2[1], -v3[1], pos[1],
            0, 0, 0, 1
        );

        const newPos = new Vector3().setFromMatrixPosition(m);
        const newQuat = new Quaternion().setFromRotationMatrix(m);

        let newFov = vp.camera.fov;
        if (data.fov !== undefined) {
            const aspect = getSafeAspect(vp);
            const vFovRad = 2 * Math.atan(Math.tan(data.fov / 2) / aspect);
            const deg = vFovRad * (180 / Math.PI);
            if (Number.isFinite(deg) && deg > 0.1 && deg < 179) newFov = deg;
        }

        if (!targetPos || !targetQuat) {
            targetPos = newPos.clone();
            targetQuat = newQuat.clone();
            targetFov = newFov;
            vp.camera.position.copy(targetPos);
            vp.camera.quaternion.copy(targetQuat);
            vp.camera.fov = targetFov;
            vp.camera.updateProjectionMatrix();
            vp.camera.updateMatrixWorld(true);
            syncOrbitControls(vp.camera, vp.orbitControls || vp.controls);
            vp.needsRender = true;
        } else {
            targetPos.copy(newPos);
            targetQuat.copy(newQuat);
            targetFov = newFov;
        }

        const c4dIsOrtho = data.projection === 1;
        const currentIsOrtho = vp.camera.mode === 'orthographic' || Boolean(vp.camera.isOrthographicCamera);
        if (c4dIsOrtho !== currentIsOrtho) {
            if (typeof vp.togglePerspective === 'function') {
                vp.togglePerspective();
            } else if (window.PCMC_Editor && typeof window.PCMC_Editor.togglePerspective === 'function') {
                window.PCMC_Editor.togglePerspective();
            }
        }
    }

    /** Stops all listeners, timers, requests, and removes injected DOM nodes (for hot reload). */
    function dispose() {
        syncEnabled = false;
        stopSyncLoops();
        if (initIntervalId) {
            clearInterval(initIntervalId);
            initIntervalId = null;
        }
        window.removeEventListener('beforeunload', stopSyncLoops);
        closeMainWindow();
        const btn = document.getElementById('pcmc-c4d-sync-btn');
        if (btn) btn.remove();
    }

    window.__pcmc_c4d_sync_dispose = dispose;
    window.addEventListener('beforeunload', stopSyncLoops);

    let initAttempts = 0;
    initIntervalId = setInterval(() => {
        initAttempts += 1;
        if (document.body && (document.querySelector('.pcmc-window-header') || document.querySelector('.top-standard') || getViewport())) {
            injectToggleButton();
            clearInterval(initIntervalId);
            initIntervalId = null;
            return;
        }
        if (initAttempts >= MAX_INIT_ATTEMPTS) {
            clearInterval(initIntervalId);
            initIntervalId = null;
        }
    }, INIT_INTERVAL_MS);
})();
