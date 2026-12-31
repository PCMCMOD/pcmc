/**
 * @version 1.4.0
 * @data-map PCMC_LassoSelection Storage Architecture
 * - Logs: Mods_data/Mods_logs/PCMC_LassoSelection_debug.log (debug telemetry log)
 * - localStorage['pcmc_lasso_settings_v1']: Per-tool settings JSON ({ lasso, brush, polypen, circle })
 */

;(function () {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    if (typeof window.__PCMC_LassoSelectionCleanup === 'function') {
        try { window.__PCMC_LassoSelectionCleanup(); } catch (e) {}
    }

    const MOD_VERSION = '1.4.0';
    const fs = api.fs || null;
    const path = api.path || null;

    const COMMAND_IDS = {
        lasso: 'command:pcmc-mod:lasso-selection',
        brush: 'command:pcmc-mod:brush-selection',
        polypen: 'command:pcmc-mod:polypen-selection',
        circle: 'command:pcmc-mod:circle-selection'
    };

    const BUTTON_IDS = {
        lasso: 'pcmc-lasso-selection-button',
        brush: 'pcmc-brush-selection-button',
        polypen: 'pcmc-polypen-selection-button',
        circle: 'pcmc-circle-selection-button'
    };

    const CANVAS_ID = 'pcmc-lasso-canvas';
    const WINDOW_ID = 'pcmc-lasso-tool-window';
    const STORAGE_KEY_SETTINGS = 'pcmc_lasso_settings_v1';
    const MAX_LOG_BYTES = 262144;
    const REGISTER_RETRY_MS = 500;
    const REGISTER_MAX_ATTEMPTS = 20;
    const LOGGER_RETRY_MS = 500;
    const LOGGER_MAX_ATTEMPTS = 20;
    const REALTIME_THROTTLE_MS = 25;
    const POLYPEN_THROTTLE_MS = 35;
    const MIN_CIRCLE_RADIUS = 5;
    const BACKFACE_DOT_EPSILON = -0.05;
    const MAX_BODY_POINTS = 1024;
    const DEBUG_LOGGING = false;

    const LOG_DIR = (path && (api.env?.logs || (api.env?.data ? path.join(api.env.data, 'Mods_logs') : null)))
        || (typeof __dirname !== 'undefined' ? __dirname : '');
    const LOG_FILE_PATH = (path && LOG_DIR) ? path.join(LOG_DIR, 'PCMC_LassoSelection_debug.log') : '';

    const TOOL_COLORS = {
        lasso:   { accent: '#db2777', fill: 'rgba(219, 39, 119, 0.15)' },
        brush:   { accent: '#f97316', fill: 'rgba(249, 115, 22, 0.18)' },
        polypen: { accent: '#8b5cf6', fill: 'rgba(139, 92, 246, 0.15)' },
        circle:  { accent: '#06b6d4', fill: 'rgba(6, 182, 212, 0.15)' }
    };

    const BRUSH_DEFAULTS = {
        minRadius: 10,
        maxRadius: 300,
        radiusStep: 8,
        defaultRadius: 40,
        hitThrottleMs: 25
    };

    const DEFAULT_TOOL_SETTINGS = {
        lasso:   { defaultMode: 'auto',     realtimePreview: true, keepOpen: false, ignoreBackfaces: false, simplifyTolerance: 1.5, directionThreshold: 4 },
        brush:   { defaultMode: 'crossing', realtimePreview: true, keepOpen: false, ignoreBackfaces: false, brushRadius: BRUSH_DEFAULTS.defaultRadius },
        polypen: { defaultMode: 'auto',     realtimePreview: true, keepOpen: false, ignoreBackfaces: false, simplifyTolerance: 1.5, directionThreshold: 4 },
        circle:  { defaultMode: 'auto',     realtimePreview: true, keepOpen: false, ignoreBackfaces: false, directionThreshold: 4 }
    };

    const STYLES = {
        intersects: { stroke: '#db2777', fill: 'rgba(219, 39, 119, 0.15)' },
        contains:   { stroke: '#8a8de5', fill: 'rgba(138, 141, 229, 0.15)' },
        dash: [4, 4],
        lineWidth: 1.5,
        minDistanceSq: 1,
        directionLockThreshold: 4
    };

    const TOOL_ICONS = {
        lasso: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="M7 21c-2 0-4-1.5-4-3.5 0-2.5 2.5-3.5 5-3.5 3.5 0 6 2 8 4.5 1 1.2 2 1.5 3 1"/>
  <path d="M8 14C6 11 5.5 7 9 4.5 12.5 2 17 3.5 19 7c2 3.5 1 7.5-3.5 9-3 1-5.5.5-7.5-2z" stroke-dasharray="3.5 2"/>
  <circle cx="8" cy="14" r="1.5" fill="currentColor"/>
</svg>`,
        brush: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <path d="m9 12 8.5-8.5a2.12 2.12 0 1 1 3 3L12 15l-4 1 1-4Z"/>
  <path d="M4 21c1-4 4.5-5 7.5-5"/>
  <circle cx="4" cy="21" r="1.5" fill="currentColor"/>
  <path d="M14.5 17.5a4 4 0 0 0 4-4" stroke-dasharray="2 2"/>
</svg>`,
        polypen: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <polygon points="4 5, 15 3, 20 11, 14 20, 5 16"/>
  <circle cx="4" cy="5" r="1.8" fill="currentColor"/>
  <circle cx="15" cy="3" r="1.8" fill="currentColor"/>
  <circle cx="20" cy="11" r="1.8" fill="currentColor"/>
  <circle cx="14" cy="20" r="1.8" fill="currentColor"/>
  <circle cx="5" cy="16" r="1.8" fill="currentColor"/>
</svg>`,
        circle: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  <circle cx="12" cy="12" r="9"/>
  <circle cx="12" cy="12" r="2" fill="currentColor"/>
  <line x1="12" y1="12" x2="18.5" y2="6.5" stroke-dasharray="2.5 2"/>
  <circle cx="18.5" cy="6.5" r="1.5" fill="currentColor"/>
</svg>`
    };

    /* ── Localization ── */

    const langData = {
        en: {
            btn_lasso: 'Lasso Selection',
            btn_brush: 'Brush Selection',
            btn_polypen: 'Polypen Selection',
            btn_circle: 'Circle Selection',
            mode_contains: 'Contains',
            mode_crossing: 'Crossing',
            mode_auto: 'Auto',
            err_no_editor: 'PCMC_Editor is required for Lasso Selection tools.',
            lbl_hints: 'Controls',
            lbl_settings: 'Settings',
            lbl_default_mode: 'Selection mode',
            lbl_realtime: 'Realtime preview',
            lbl_ignore_backfaces: 'Ignore backfaces',
            lbl_keep_open: 'Do not close automatically',
            lbl_brush_radius: 'Brush radius (px)',
            lbl_simplify: 'Contour simplify (px)',
            lbl_dir_threshold: 'Direction threshold (px)',
            btn_cancel: 'Close',
            btn_apply: 'Apply',
            btn_done: 'Done',
            key_lmb: 'LMB',
            key_wheel: 'Wheel',
            key_dbl: '2× LMB',
            pill_hold: 'Hold',
            leg_window_desc: 'Full enclosure',
            leg_crossing_desc: 'Touch / intersect',
            act_alt_invert: 'Invert mode',
            act_alt_contains: 'Contains mode',
            act_shift_add: 'Add to selection',
            act_ctrl_sub: 'Subtract from selection',
            act_brush_paint: 'Paint to select (Crossing)',
            act_brush_radius: 'Adjust brush radius',
            act_poly_vertex: 'Add polygon vertex',
            act_poly_apply: 'Apply polygon',
            act_circle_drag: 'Drag from center for radius',
            note_lasso_combo: 'Combo mode: Window on selected bodies drills down to subgeometry.'
        },
        ru: {
            btn_lasso: 'Выделение Лассо',
            btn_brush: 'Выделение Кистью',
            btn_polypen: 'Выделение Полипеном',
            btn_circle: 'Выделение Окружностью',
            mode_contains: 'Внутри',
            mode_crossing: 'Касание',
            mode_auto: 'Авто',
            err_no_editor: 'Для инструментов выделения Лассо требуется PCMC_Editor.',
            lbl_hints: 'Управление',
            lbl_settings: 'Настройки',
            lbl_default_mode: 'Режим выбора',
            lbl_realtime: 'Подсветка на лету',
            lbl_ignore_backfaces: 'Отсекать невидимые грани',
            lbl_keep_open: 'Не закрывать автоматически',
            lbl_brush_radius: 'Радиус кисти (px)',
            lbl_simplify: 'Упрощение контура (px)',
            lbl_dir_threshold: 'Порог направления (px)',
            btn_cancel: 'Закрыть',
            btn_apply: 'Применить',
            btn_done: 'Готово',
            key_lmb: 'ЛКМ',
            key_wheel: 'Колесо',
            key_dbl: '2× ЛКМ',
            pill_hold: 'Удерживать',
            leg_window_desc: 'Полное покрытие',
            leg_crossing_desc: 'Касание контура',
            act_alt_invert: 'Инвертировать режим',
            act_alt_contains: 'Режим Contains',
            act_shift_add: 'Добавить к выделению',
            act_ctrl_sub: 'Вычесть из выделения',
            act_brush_paint: 'Вести для выделения (Crossing)',
            act_brush_radius: 'Изменить радиус кисти',
            act_poly_vertex: 'Добавить вершину полигона',
            act_poly_apply: 'Применить полигон',
            act_circle_drag: 'Тянуть от центра для радиуса',
            note_lasso_combo: 'Комбо-режим: Window по выбранным телам углубляется внутрь.'
        }
    };

    let toolSettings = loadAllToolSettings();

    function clampNumber(value, min, max, fallback) {
        const num = Number(value);
        if (!Number.isFinite(num)) return fallback;
        return Math.max(min, Math.min(max, num));
    }

    function normalizeModeForTool(mode, value) {
        const allowed = mode === 'brush' ? ['crossing', 'contains'] : ['auto', 'contains', 'crossing'];
        return allowed.includes(value) ? value : DEFAULT_TOOL_SETTINGS[mode].defaultMode;
    }

    function normalizeToolSettings(mode, raw) {
        const def = DEFAULT_TOOL_SETTINGS[mode];
        const src = (raw && typeof raw === 'object') ? raw : {};
        const out = {
            defaultMode: normalizeModeForTool(mode, src.defaultMode),
            realtimePreview: typeof src.realtimePreview === 'boolean' ? src.realtimePreview : def.realtimePreview,
            keepOpen: typeof src.keepOpen === 'boolean' ? src.keepOpen : def.keepOpen,
            ignoreBackfaces: typeof src.ignoreBackfaces === 'boolean' ? src.ignoreBackfaces : def.ignoreBackfaces
        };
        if (mode === 'brush') {
            out.brushRadius = clampNumber(src.brushRadius, BRUSH_DEFAULTS.minRadius, BRUSH_DEFAULTS.maxRadius, def.brushRadius);
        }
        if (mode === 'lasso' || mode === 'polypen') {
            out.simplifyTolerance = clampNumber(src.simplifyTolerance, 0.5, 8.0, def.simplifyTolerance);
        }
        if (mode === 'lasso' || mode === 'polypen' || mode === 'circle') {
            out.directionThreshold = clampNumber(src.directionThreshold, 2, 20, def.directionThreshold);
        }
        return out;
    }

    function loadAllToolSettings() {
        let parsed = {};
        try {
            const raw = localStorage.getItem(STORAGE_KEY_SETTINGS);
            if (raw) parsed = JSON.parse(raw) || {};
        } catch (e) {
            parsed = {};
        }
        const result = {};
        for (const mode of Object.keys(DEFAULT_TOOL_SETTINGS)) {
            result[mode] = normalizeToolSettings(mode, parsed[mode]);
        }
        return result;
    }

    function saveAllToolSettings() {
        try {
            localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(toolSettings));
        } catch (e) {}
    }

    function getToolSettings(mode = state.toolMode) {
        return toolSettings[mode] || toolSettings.lasso;
    }

    function updateToolSetting(mode, key, value) {
        const current = getToolSettings(mode);
        toolSettings[mode] = normalizeToolSettings(mode, { ...current, [key]: value });
        saveAllToolSettings();
        return toolSettings[mode];
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    const LANG_RE = /^[a-z]{2}(-[a-z]{2})?$/i;
    let currentLang = 'en';

    /** Loads and validates UI language from boot settings or navigator. */
    function loadTranslations() {
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        let bootLang = null;
        try {
            const raw = localStorage.getItem('pls_boot_lang');
            if (typeof raw === 'string' && LANG_RE.test(raw)) {
                bootLang = raw.split('-')[0].toLowerCase();
            }
        } catch (e) {}
        const candidate = bootLang || sysLang;
        currentLang = langData[candidate] ? candidate : 'en';
    }

    /** Translates a localization key with optional {param} interpolation. */
    function t(key, params = null) {
        let str = langData[currentLang]?.[key] || langData.en[key] || key;
        if (!params) return str;
        for (const [k, v] of Object.entries(params)) {
            str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
        }
        return str;
    }

    /** Shows a user-facing notification via PCMC_UI when available, otherwise warns in console. */
    function notifyUser(message, type = 'warning') {
        if (window.PCMC_UI && typeof window.PCMC_UI.showToast === 'function') {
            window.PCMC_UI.showToast(message, type);
            return;
        }
        console.warn(`[PCMC] [LassoSelection] ${message}`);
    }

    /* ── Logging Subsystem ── */

    function safeStringify(payload) {
        if (payload === null || payload === undefined) return '';
        try {
            return ' ' + JSON.stringify(payload);
        } catch (e) {
            return ' [Unserializable payload]';
        }
    }

    function ensureLogDir() {
        if (!fs || !LOG_DIR) return false;
        try {
            if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });
            return true;
        } catch (e) {
            return false;
        }
    }

    function canAppendLog() {
        if (!fs || !LOG_FILE_PATH || !ensureLogDir()) return false;
        try {
            if (!fs.existsSync(LOG_FILE_PATH)) return true;
            return fs.statSync(LOG_FILE_PATH).size < MAX_LOG_BYTES;
        } catch (e) {
            return false;
        }
    }

    function initLogFile() {
        if (!DEBUG_LOGGING || !fs || !LOG_FILE_PATH || !ensureLogDir()) return;
        try {
            const header = `=== PCMC Lasso Selection v${MOD_VERSION} Debug Log [Started ${new Date().toISOString()}] ===\n`;
            fs.writeFileSync(LOG_FILE_PATH, header, 'utf-8');
        } catch (e) {
            console.error('[LassoSelection] Failed to initialize log file:', e);
        }
    }

    function logDebug(level, event, payload = null) {
        if (!DEBUG_LOGGING && level !== 'ERROR') return;
        const timestamp = new Date().toISOString().slice(11, 23);
        const line = `[${timestamp}] [${level}] [${event}]${safeStringify(payload)}\n`;

        if (canAppendLog()) {
            try { fs.appendFileSync(LOG_FILE_PATH, line, 'utf-8'); } catch (e) {}
        }

        if (level === 'ERROR') {
            console.error(`[PCMC] [LassoSelection] [${event}]`, payload || '');
        } else if (level === 'WARN') {
            console.warn(`[PCMC] [LassoSelection] [${event}]`, payload || '');
        } else {
            console.log(`[PCMC] [LassoSelection] [${event}]`, payload || '');
        }
    }

    /* ── Vector Parsing & Visibility ── */

    function readNumericMember(obj, fnNames, propNames) {
        for (const fn of fnNames) {
            if (typeof obj[fn] !== 'function') continue;
            try {
                const res = obj[fn]();
                if (typeof res === 'number' && !Number.isNaN(res)) return res;
            } catch (e) {}
        }
        for (const prop of propNames) {
            if (typeof obj[prop] === 'number' && !Number.isNaN(obj[prop])) return obj[prop];
        }
        return null;
    }

    function parseVector3(v) {
        if (!v) return null;
        if (Array.isArray(v) && v.length >= 3) {
            const x = Number(v[0]), y = Number(v[1]), z = Number(v[2]);
            return (!Number.isNaN(x) && !Number.isNaN(y) && !Number.isNaN(z)) ? { x, y, z } : null;
        }
        if (typeof v !== 'object') return null;
        const x = readNumericMember(v, ['x', 'X', 'GetX', 'getX'], ['x', 'X', '0']);
        const y = readNumericMember(v, ['y', 'Y', 'GetY', 'getY'], ['y', 'Y', '1']);
        const z = readNumericMember(v, ['z', 'Z', 'GetZ', 'getZ'], ['z', 'Z', '2']);
        return (x !== null && y !== null && z !== null) ? { x, y, z } : null;
    }

    function isNodeHiddenByBridge(nodes, view) {
        if (!nodes) return false;
        const key = typeof nodes.item2key === 'function' ? nodes.item2key(view) : null;
        const target = (key !== null && key !== undefined) ? key : view;

        if (typeof nodes.isHidden === 'function' && nodes.isHidden(target)) return true;
        if (typeof nodes.isVisible === 'function' && !nodes.isVisible(target)) return true;
        if (nodes.allHidden) {
            const hidden = nodes.allHidden.has?.(target)
                || nodes.allHidden.includes?.(target)
                || (key && nodes.allHidden.has?.(key));
            if (hidden) return true;
        }
        if (nodes.isolationLevel > 0 && typeof nodes.isIsolated === 'function' && !nodes.isIsolated(target)) {
            return true;
        }
        return false;
    }

    function isItemVisible(Bridge, vId) {
        if (!Bridge || vId === undefined || vId === null) return true;
        try {
            const item = Bridge.lookupItem ? Bridge.lookupItem(vId) : null;
            if (!item) return true;
            const view = item.view || item;
            if (isNodeHiddenByBridge(Bridge.nodes, view)) return false;

            if (view.visible === false) return false;
            let parent = view.parent;
            while (parent) {
                if (parent.visible === false) return false;
                parent = parent.parent;
            }
        } catch (e) {}
        return true;
    }

    /* ── State Management ── */

    const state = {
        isArmed: false,
        isDrawing: false,
        toolMode: 'lasso',
        points: [],
        isContainsMode: false,
        isDirectionLocked: false,
        baseContainsMode: false,
        startPoint: null,
        isAltInverted: false,
        isShiftPressed: false,
        isCtrlPressed: false,
        canvas: null,
        ctx: null,
        isNativeSelectionMuted: false,
        debugVisual: false,
        initialSelectionSnapshot: null,
        lastRealtimeHitTime: 0,
        realtimeToken: 0,
        strokeBodyPtsCache: new Map(),
        strokeBodyDataCache: new Map(),
        strokeEdgePtsCache: new Map(),
        strokeFaceCache: new Map(),
        strokeCoarseBboxCache: new Map(),
        strokeBodyProjCache: new Map(),
        strokeEdgeProjCache: new Map(),
        strokeFaceProjCache: new Map(),
        strokeVersionIds: null,
        strokeProjKey: '',
        brushRadius: BRUSH_DEFAULTS.defaultRadius,
        brushSelectedSet: null,
        brushLastHitTime: 0,
        brushLastSamplePt: null,
        brushCursor: null,
        brushPath: [],
        circleCenter: null,
        circleRadius: 0,
        polypenRubberPt: null,
        nativeCommitTimer: null,
        registerCommandsTimer: null,
        nativeLoggerTimer: null,
        loggerSignal: null,
        loggerHandler: null
    };

    /* ── Editor & Selection Helpers ── */

    function getEditor(Bridge) {
        return window.__editor || Bridge?._editor || null;
    }

    function getSelectedObject(Bridge) {
        if (Bridge && typeof Bridge.getSelected === 'function') {
            const sel = Bridge.getSelected();
            if (sel) return sel;
        }
        return getEditor(Bridge)?.selection?.selected || null;
    }

    function getItemBundle(Bridge, vId) {
        const dbItem = Bridge?.lookupItem ? Bridge.lookupItem(vId) : null;
        const gmEntry = Bridge?.geo?.read?.geometryModel?.get?.(vId);
        const model = dbItem?.model || (Bridge?.getModel ? Bridge.getModel(vId) : null) || gmEntry?.model || null;
        const view = dbItem?.view || (Bridge?.getView ? Bridge.getView(vId) : null) || gmEntry?.view || null;
        return { item: dbItem || { view, model }, model, view };
    }

    function getModelClassName(model) {
        try {
            return String(model?.constructor?.name || (typeof model?.Class === 'function' ? model.Class() : '')).toLowerCase();
        } catch (e) {
            return '';
        }
    }

    function isCurveModel(model) {
        const name = getModelClassName(model);
        return name.includes('wire') || name.includes('curve');
    }

    function isSheetModel(model) {
        const name = getModelClassName(model);
        return name.includes('sheet') || name.includes('shell');
    }

    function getSubgeoLetter(type) {
        if (type === 'curveCV' || type === 'shellCV') return 'c';
        if (type === 'face') return 'f';
        if (type === 'edge') return 'e';
        return 'v';
    }

    function getActiveViewport() {
        const Bridge = window.PCMC_Editor;
        if (Bridge && typeof Bridge.getViewport === 'function') {
            const vp = Bridge.getViewport();
            if (vp) return vp;
        }
        const editor = getEditor(Bridge);
        if (editor?.viewports) {
            try { return [...editor.viewports][0]; } catch (e) {}
        }
        return null;
    }

    function notifySelectionUpdated(editor, Bridge) {
        const ed = editor || getEditor(Bridge);
        ed?.signals?.selectionChanged?.dispatch?.();
        ed?.signals?.selectionDelta?.dispatch?.();
        const vp = getActiveViewport();
        if (vp) vp.needsRender = true;
    }

    function cloneSet(src) {
        if (!src) return new Set();
        try { return new Set(src); } catch (e) { return new Set(); }
    }

    function pickAdder(target, fn, ctx) {
        if (typeof fn === 'function') return fn.bind(ctx || target);
        return null;
    }

    function parseBodyVersionId(rawId) {
        const str = String(rawId);
        const parts = str.split(':');
        const parsed = parts.length > 1 ? parseInt(parts[1], 10) : parseInt(str, 10);
        return Number.isNaN(parsed) ? null : parsed;
    }

    function collectVersionIdsFromSet(idSet, outSet) {
        if (!idSet) return;
        for (const rawId of idSet) {
            const vId = parseBodyVersionId(rawId);
            if (vId !== null) outSet.add(vId);
        }
    }

    /* ── Canvas Overlay & HiDPI ── */

    function getOrCreateCanvas() {
        let canvas = document.getElementById(CANVAS_ID);
        if (canvas) return canvas;
        canvas = document.createElement('canvas');
        canvas.id = CANVAS_ID;
        canvas.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:999998;pointer-events:none;display:none;';
        document.body.appendChild(canvas);
        return canvas;
    }

    function resizeCanvas(canvas) {
        const dpr = window.devicePixelRatio || 1;
        const width = window.innerWidth;
        const height = window.innerHeight;
        const targetW = Math.round(width * dpr);
        const targetH = Math.round(height * dpr);

        if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
        }
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;

        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.scale(dpr, dpr);
        }
        return { width, height, dpr };
    }

    function clearCanvas() {
        if (!state.canvas || !state.ctx) return;
        state.ctx.save();
        state.ctx.setTransform(1, 0, 0, 1, 0, 0);
        state.ctx.clearRect(0, 0, state.canvas.width, state.canvas.height);
        state.ctx.restore();
    }

    function handleResize() {
        if (state.canvas) resizeCanvas(state.canvas);
    }

    /* ── Overlay Drawing ── */

    function drawLasso() {
        if (!state.ctx || state.points.length < 2) {
            clearCanvas();
            return;
        }
        clearCanvas();
        const ctx = state.ctx;
        const pts = state.points;
        const style = state.isContainsMode ? STYLES.contains : STYLES.intersects;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.closePath();
        ctx.fillStyle = style.fill;
        ctx.fill();
        ctx.setLineDash(STYLES.dash);
        ctx.strokeStyle = style.stroke;
        ctx.lineWidth = STYLES.lineWidth;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, 3, 0, Math.PI * 2);
        ctx.fillStyle = style.stroke;
        ctx.fill();
        ctx.restore();
    }

    function drawBrushTrail(ctx, pathPts, radius, isContains, colors) {
        if (pathPts.length <= 1) return;
        ctx.beginPath();
        ctx.moveTo(pathPts[0].x, pathPts[0].y);
        for (let i = 1; i < pathPts.length; i++) ctx.lineTo(pathPts[i].x, pathPts[i].y);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = radius * 2;
        ctx.strokeStyle = colors.fill;
        ctx.stroke();

        ctx.lineWidth = 1.5;
        ctx.strokeStyle = isContains ? 'rgba(138, 141, 229, 0.4)' : 'rgba(249, 115, 22, 0.4)';
        ctx.setLineDash([5, 5]);
        ctx.stroke();
        ctx.setLineDash([]);
    }

    function getEffectiveBrushContains() {
        const baseContains = getToolSettings('brush').defaultMode === 'contains';
        return state.isAltInverted ? !baseContains : baseContains;
    }

    function drawBrush(cx, cy) {
        if (!state.ctx) return;
        clearCanvas();
        const ctx = state.ctx;
        const r = state.brushRadius;
        const isContains = getEffectiveBrushContains();
        const colors = isContains ? STYLES.contains : TOOL_COLORS.brush;
        const stroke = colors.accent || colors.stroke;

        ctx.save();
        drawBrushTrail(ctx, state.brushPath || [], r, isContains, colors);

        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = colors.fill;
        ctx.fill();
        ctx.setLineDash(STYLES.dash);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = STYLES.lineWidth;
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(cx - 6, cy); ctx.lineTo(cx + 6, cy);
        ctx.moveTo(cx, cy - 6); ctx.lineTo(cx, cy + 6);
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = stroke;
        const modeLabel = isContains ? ` [${t('mode_contains')}]` : '';
        ctx.fillText(`r: ${r}px${modeLabel}`, cx + r + 6, cy - 4);
        ctx.restore();
    }

    function drawPolypenNodes(ctx, pts, accent) {
        for (let i = 0; i < pts.length; i++) {
            ctx.beginPath();
            ctx.arc(pts[i].x, pts[i].y, i === 0 ? 5 : 3.5, 0, Math.PI * 2);
            ctx.fillStyle = i === 0 ? '#ffffff' : accent;
            ctx.fill();
            ctx.strokeStyle = accent;
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }
    }

    function drawPolypen() {
        if (!state.ctx) return;
        clearCanvas();
        const pts = state.points;
        if (pts.length === 0) return;

        const ctx = state.ctx;
        const style = state.isContainsMode ? STYLES.contains : STYLES.intersects;

        ctx.save();
        if (pts.length >= 2) {
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
            if (state.polypenRubberPt) ctx.lineTo(state.polypenRubberPt.x, state.polypenRubberPt.y);
            ctx.closePath();
            ctx.fillStyle = style.fill;
            ctx.fill();
        }

        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.setLineDash([]);
        ctx.strokeStyle = style.stroke;
        ctx.lineWidth = 2;
        ctx.stroke();

        if (state.polypenRubberPt) {
            const last = pts[pts.length - 1];
            ctx.beginPath();
            ctx.moveTo(last.x, last.y);
            ctx.lineTo(state.polypenRubberPt.x, state.polypenRubberPt.y);
            ctx.setLineDash([5, 5]);
            ctx.strokeStyle = 'rgba(139, 92, 246, 0.6)';
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }

        drawPolypenNodes(ctx, pts, TOOL_COLORS.polypen.accent);
        ctx.restore();
    }

    function drawSelectionCircle() {
        if (!state.ctx || !state.circleCenter) return;
        clearCanvas();
        const ctx = state.ctx;
        const c = state.circleCenter;
        const r = state.circleRadius;
        const isContains = state.isContainsMode;
        const style = isContains ? STYLES.contains : STYLES.intersects;

        ctx.save();
        ctx.beginPath();
        ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
        ctx.fillStyle = style.fill;
        ctx.fill();
        ctx.setLineDash(STYLES.dash);
        ctx.strokeStyle = style.stroke;
        ctx.lineWidth = STYLES.lineWidth;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(c.x, c.y, 3, 0, Math.PI * 2);
        ctx.fillStyle = style.stroke;
        ctx.setLineDash([]);
        ctx.fill();

        ctx.font = '11px system-ui, sans-serif';
        ctx.fillStyle = style.stroke;
        const modeText = isContains ? t('mode_contains') : t('mode_crossing');
        ctx.fillText(`r: ${Math.round(r)}px (${modeText})`, c.x + r + 6, c.y - 4);
        ctx.restore();
    }

    function redrawActiveTool() {
        if (state.toolMode === 'polypen') return drawPolypen();
        if (state.toolMode === 'circle') return drawSelectionCircle();
        if (state.toolMode === 'brush' && state.brushCursor) {
            return drawBrush(state.brushCursor.x, state.brushCursor.y);
        }
        drawLasso();
    }

    /* ── 2D Geometry Helpers ── */

    function ccw(a, b, c) {
        return (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
    }

    function doLineSegmentsIntersect(p1, p2, p3, p4) {
        return (ccw(p1, p3, p4) !== ccw(p2, p3, p4)) && (ccw(p1, p2, p3) !== ccw(p1, p2, p4));
    }

    function doesPolylineIntersectPolygon(polylinePts, polygon) {
        if (!polylinePts || polylinePts.length < 2 || !polygon || polygon.length < 3) return false;
        for (let i = 0; i < polylinePts.length - 1; i++) {
            const a1 = polylinePts[i];
            const a2 = polylinePts[i + 1];
            for (let j = 0, k = polygon.length - 1; j < polygon.length; k = j++) {
                if (doLineSegmentsIntersect(a1, a2, polygon[k], polygon[j])) return true;
            }
        }
        return false;
    }

    function computePolygonBoundingBox(pts) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
        }
        return { minX, minY, maxX, maxY };
    }

    function pointToSegmentDistSq(pt, a, b) {
        const abx = b.x - a.x;
        const aby = b.y - a.y;
        const abLenSq = abx * abx + aby * aby;
        if (abLenSq < 1e-12) {
            const dx = pt.x - a.x, dy = pt.y - a.y;
            return dx * dx + dy * dy;
        }
        const t = Math.max(0, Math.min(1, ((pt.x - a.x) * abx + (pt.y - a.y) * aby) / abLenSq));
        const px = a.x + t * abx;
        const py = a.y + t * aby;
        const dx = pt.x - px, dy = pt.y - py;
        return dx * dx + dy * dy;
    }

    function doesPolylineIntersectCircle(polylinePts, center, radiusSq) {
        if (!polylinePts || polylinePts.length < 2) return false;
        for (let i = 0; i < polylinePts.length - 1; i++) {
            if (pointToSegmentDistSq(center, polylinePts[i], polylinePts[i + 1]) <= radiusSq) return true;
        }
        return false;
    }

    /** Iterative Ramer-Douglas-Peucker simplification preserves sharp corners and narrow lasso loops. */
    function simplifyPolygon(pts, tolerance = 1.5) {
        if (!pts || pts.length <= 4 || tolerance <= 0) return pts || [];
        const tolSq = tolerance * tolerance;
        const keep = new Uint8Array(pts.length);
        keep[0] = 1;
        keep[pts.length - 1] = 1;
        const stack = [[0, pts.length - 1]];

        while (stack.length > 0) {
            const [start, end] = stack.pop();
            let maxDistSq = -1;
            let splitIdx = -1;
            const a = pts[start];
            const b = pts[end];
            for (let i = start + 1; i < end; i++) {
                const d = pointToSegmentDistSq(pts[i], a, b);
                if (d > maxDistSq) {
                    maxDistSq = d;
                    splitIdx = i;
                }
            }
            if (splitIdx !== -1 && maxDistSq > tolSq) {
                keep[splitIdx] = 1;
                stack.push([start, splitIdx], [splitIdx, end]);
            }
        }

        const out = [];
        for (let i = 0; i < pts.length; i++) {
            if (keep[i]) out.push(pts[i]);
        }
        return out.length >= 3 ? out : pts;
    }

    function isPointInPolygon(pt, polygon, bbox) {
        if (!pt || !polygon || polygon.length < 3) return false;
        if (bbox && (pt.x < bbox.minX || pt.x > bbox.maxX || pt.y < bbox.minY || pt.y > bbox.maxY)) return false;

        let inside = false;
        const px = pt.x, py = pt.y;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
            const xi = polygon[i].x, yi = polygon[i].y;
            const xj = polygon[j].x, yj = polygon[j].y;
            const intersect = ((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / (yj - yi) + xi);
            if (intersect) inside = !inside;
        }
        return inside;
    }

    function chainEdgePolylinesToLoop(polylines) {
        if (!polylines || polylines.length === 0) return [];
        if (polylines.length === 1) return polylines[0].length >= 3 ? polylines[0] : [];
        const remaining = polylines.filter(pl => pl && pl.length >= 2).map(pl => pl.slice());
        if (remaining.length === 0) return [];

        const distSq = (a, b) => {
            const dx = a.x - b.x, dy = a.y - b.y;
            return dx * dx + dy * dy;
        };

        const loop = remaining.shift();
        while (remaining.length > 0) {
            const tail = loop[loop.length - 1];
            let bestIdx = 0;
            let reverse = false;
            let bestDist = Infinity;
            for (let i = 0; i < remaining.length; i++) {
                const seg = remaining[i];
                const dStart = distSq(tail, seg[0]);
                if (dStart < bestDist) { bestDist = dStart; bestIdx = i; reverse = false; }
                const dEnd = distSq(tail, seg[seg.length - 1]);
                if (dEnd < bestDist) { bestDist = dEnd; bestIdx = i; reverse = true; }
            }
            const next = remaining.splice(bestIdx, 1)[0];
            if (reverse) next.reverse();
            for (let k = 1; k < next.length; k++) loop.push(next[k]);
        }
        return loop.length >= 3 ? loop : [];
    }

    /* ── Camera Projection ── */

    function getViewportCanvas(vp) {
        return vp?.renderer?.domElement
            || vp?.domElement
            || vp?.canvas
            || document.querySelector('#viewport-canvas')
            || document.querySelector(`canvas:not(#${CANVAS_ID})`);
    }

    function getViewportDimensions() {
        const vpCanvas = getViewportCanvas(getActiveViewport());
        if (vpCanvas && typeof vpCanvas.getBoundingClientRect === 'function') {
            const rect = vpCanvas.getBoundingClientRect();
            if (rect.width > 0 && rect.height > 0) {
                return {
                    left: Math.round(rect.left),
                    top: Math.round(rect.top),
                    width: Math.round(rect.width),
                    height: Math.round(rect.height)
                };
            }
        }
        return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    }

    function computeCameraProjViewMatrix(camera) {
        if (!camera?.projectionMatrix?.elements) return null;
        try {
            camera.updateMatrixWorld?.(true);
            if (camera.matrixWorld && camera.matrixWorldInverse?.copy) {
                if (typeof camera.matrixWorldInverse.invert === 'function') {
                    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
                } else if (typeof camera.matrixWorldInverse.getInverse === 'function') {
                    camera.matrixWorldInverse.getInverse(camera.matrixWorld);
                }
            }
        } catch (e) {}

        const Matrix4 = camera.projectionMatrix.constructor;
        if (!Matrix4) return null;
        const m = new Matrix4();
        m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        return m.elements;
    }

    function worldToScreen(rawPt, projViewElements, dims) {
        if (!rawPt || !projViewElements || !dims || dims.width <= 0 || dims.height <= 0) return null;
        const pt = (typeof rawPt.x === 'number' && typeof rawPt.y === 'number' && typeof rawPt.z === 'number')
            ? rawPt
            : parseVector3(rawPt);
        if (!pt) return null;

        const e = projViewElements;
        const x = pt.x, y = pt.y, z = pt.z;
        const w = x * e[3] + y * e[7] + z * e[11] + e[15];
        if (Math.abs(w) < 1e-9) return null;
        const d = 1.0 / w;

        const projX = (x * e[0] + y * e[4] + z * e[8] + e[12]) * d;
        const projY = (x * e[1] + y * e[5] + z * e[9] + e[13]) * d;
        const projZ = (x * e[2] + y * e[6] + z * e[10] + e[14]) * d;

        return {
            x: (dims.left || 0) + (projX * 0.5 + 0.5) * dims.width,
            y: (dims.top || 0) + (-projY * 0.5 + 0.5) * dims.height,
            z: projZ,
            isVisible: projZ <= 1.0 && projZ >= -1.0
        };
    }

    function doBboxesOverlap(a, b, pad = 0) {
        if (!a || !b) return true;
        return a.maxX + pad >= b.minX && a.minX - pad <= b.maxX
            && a.maxY + pad >= b.minY && a.minY - pad <= b.maxY;
    }

    function isBboxInsideBbox(inner, outer, pad = 0) {
        if (!inner || !outer) return true;
        return inner.minX >= outer.minX - pad && inner.maxX <= outer.maxX + pad
            && inner.minY >= outer.minY - pad && inner.maxY <= outer.maxY + pad;
    }

    function computeScreenBbox(pts, polylines = null) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        let hasAny = false;
        const extend = (p) => {
            if (p.x < minX) minX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.x > maxX) maxX = p.x;
            if (p.y > maxY) maxY = p.y;
            hasAny = true;
        };
        if (pts) {
            for (let i = 0; i < pts.length; i++) extend(pts[i]);
        }
        if (polylines) {
            for (let i = 0; i < polylines.length; i++) {
                const pl = polylines[i];
                for (let k = 0; k < pl.length; k++) extend(pl[k]);
            }
        }
        return hasAny ? { minX, minY, maxX, maxY } : null;
    }

    function buildProjCacheKey(projView, dims) {
        let key = `${dims.left}|${dims.top}|${dims.width}|${dims.height}`;
        for (let i = 0; i < 16; i++) key += `|${projView[i].toFixed(4)}`;
        return key;
    }

    function ensureProjCacheMatches(projView, dims) {
        const key = buildProjCacheKey(projView, dims);
        if (state.strokeProjKey === key) return;
        state.strokeProjKey = key;
        state.strokeCoarseBboxCache.clear();
        state.strokeBodyProjCache.clear();
        state.strokeEdgeProjCache.clear();
        state.strokeFaceProjCache.clear();
    }

    function readBoxMinMax(box) {
        if (!box) return null;
        if (Array.isArray(box) && box.length >= 6 && typeof box[0] === 'number') {
            return {
                p1: { x: Number(box[0]), y: Number(box[1]), z: Number(box[2]) },
                p2: { x: Number(box[3]), y: Number(box[4]), z: Number(box[5]) }
            };
        }
        const p1 = parseVector3(box.min || box.lower || box.minPoint || box[0]);
        const p2 = parseVector3(box.max || box.upper || box.maxPoint || box[1]);
        return (p1 && p2) ? { p1, p2 } : null;
    }

    /** Returns null when GetBox is unavailable or any corner crosses near/far plane (conservative: do not reject). */
    function getCoarseScreenBbox(vId, item, model, projView, dims) {
        if (state.strokeCoarseBboxCache.has(vId)) return state.strokeCoarseBboxCache.get(vId);
        let bbox = null;
        try {
            const box = (typeof model?.GetBox === 'function') ? model.GetBox()
                : (typeof item?.GetBox === 'function' ? item.GetBox() : null);
            const mm = readBoxMinMax(box);
            if (mm) {
                const { p1, p2 } = mm;
                const xs = [p1.x, p2.x], ys = [p1.y, p2.y], zs = [p1.z, p2.z];
                let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                let allVisible = true;
                for (let ix = 0; ix < 2 && allVisible; ix++) {
                    for (let iy = 0; iy < 2 && allVisible; iy++) {
                        for (let iz = 0; iz < 2 && allVisible; iz++) {
                            const sc = worldToScreen({ x: xs[ix], y: ys[iy], z: zs[iz] }, projView, dims);
                            if (!sc || !sc.isVisible) { allVisible = false; break; }
                            if (sc.x < minX) minX = sc.x;
                            if (sc.y < minY) minY = sc.y;
                            if (sc.x > maxX) maxX = sc.x;
                            if (sc.y > maxY) maxY = sc.y;
                        }
                    }
                }
                if (allVisible && Number.isFinite(minX)) {
                    bbox = { minX, minY, maxX, maxY };
                }
            }
        } catch (e) {}
        state.strokeCoarseBboxCache.set(vId, bbox);
        return bbox;
    }

    function isBboxEligibleForContour(objBbox, contourBbox, requireAllInside) {
        if (!objBbox || !contourBbox) return true;
        if (requireAllInside) return isBboxInsideBbox(objBbox, contourBbox, 2);
        return doBboxesOverlap(objBbox, contourBbox, 2);
    }

    /* ── Geometry Sampling ── */

    function toJSArray(collection) {
        if (!collection) return [];
        if (Array.isArray(collection)) return collection;
        const arr = [];
        try {
            const size = typeof collection.Size === 'function' ? collection.Size() : (collection.length || 0);
            for (let i = 0; i < size; i++) {
                if (typeof collection.Get === 'function') arr.push(collection.Get(i));
                else if (collection[i] !== undefined) arr.push(collection[i]);
            }
        } catch (e) {}
        return arr;
    }

    function safeGetTopology(model, Bridge, bridgeMethod, modelMethod) {
        if (!model) return [];
        if (typeof Bridge?.[bridgeMethod] === 'function') return Bridge[bridgeMethod](model);
        try {
            const raw = typeof model[modelMethod] === 'function' ? model[modelMethod]() : null;
            return toJSArray((raw && typeof raw[modelMethod] === 'function') ? raw[modelMethod]() : raw);
        } catch (e) {
            return [];
        }
    }

    const safeGetFaces = (model, Bridge) => safeGetTopology(model, Bridge, 'safeGetFaces', 'GetFaces');
    const safeGetEdges = (model, Bridge) => safeGetTopology(model, Bridge, 'safeGetEdges', 'GetEdges');
    const safeGetVertices = (model, Bridge) => safeGetTopology(model, Bridge, 'safeGetVertices', 'GetVertices');

    function sampleVertexPoints(vertex) {
        if (!vertex) return [];
        try {
            if (typeof vertex.GetPoint === 'function') {
                const pt = parseVector3(vertex.GetPoint());
                if (pt) return [pt];
            }
            if (typeof vertex.Point === 'function') {
                const pt = parseVector3(vertex.Point());
                if (pt) return [pt];
            }
            if (typeof vertex.GetBox === 'function') {
                const b = vertex.GetBox();
                const pt = parseVector3(b?.min || b?.lower || b?.[0]);
                if (pt) return [pt];
            }
            if (vertex.position && typeof vertex.position === 'object') {
                const pt = parseVector3(vertex.position);
                if (pt) return [pt];
            }
            const direct = parseVector3(vertex);
            if (direct) return [direct];
        } catch (e) {}
        return [];
    }

    function readRawCVCollection(cvsCol) {
        const results = [];
        const rawPoints = typeof cvsCol.GetPoints === 'function' ? cvsCol.GetPoints() : null;
        if (!rawPoints) return results;
        const rawIds = typeof cvsCol.GetIds === 'function' ? cvsCol.GetIds() : null;
        const numPts = typeof rawPoints.Size === 'function' ? rawPoints.Size() : (rawPoints.length || 0);
        const numIds = rawIds ? (typeof rawIds.Size === 'function' ? rawIds.Size() : (rawIds.length || 0)) : 0;
        const count = Math.max(numPts, numIds, typeof cvsCol.Size === 'function' ? cvsCol.Size() : (cvsCol.length || 0));

        for (let i = 0; i < count; i++) {
            const rawPt = typeof rawPoints.Get === 'function' ? rawPoints.Get(i) : rawPoints[i];
            const pt = parseVector3(rawPt);
            const id = rawIds ? (typeof rawIds.Get === 'function' ? rawIds.Get(i) : rawIds[i]) : i;
            if (pt) results.push({ id, pt });
        }
        return results;
    }

    function sampleCVPointsAndIds(item, Bridge) {
        if (!item) return [];
        const view = item.view || item;
        let lod = null;
        if (view?._lods) {
            const lodsArr = Bridge?.getGroupItems ? Bridge.getGroupItems(view._lods) : [...view._lods];
            lod = lodsArr.find(l => l.visible) || lodsArr[0];
        }
        const cvsCol = item.cvs || view?.cvs || view?._cvs || lod?.cvs;
        if (!cvsCol) return [];

        try {
            const raw = readRawCVCollection(cvsCol);
            if (raw.length > 0) return raw;

            const groupItems = Bridge?.getGroupItems
                ? Bridge.getGroupItems(cvsCol)
                : (Array.isArray(cvsCol) ? cvsCol : (cvsCol.children || []));
            const results = [];
            for (let i = 0; i < groupItems.length; i++) {
                const cvObj = groupItems[i];
                const id = cvObj.entityId !== undefined ? cvObj.entityId : (cvObj.id !== undefined ? cvObj.id : i);
                const pt = parseVector3(cvObj.position || (typeof cvObj.GetPoint === 'function' && cvObj.GetPoint()));
                if (pt) results.push({ id, pt });
            }
            return results;
        } catch (e) {
            return [];
        }
    }

    function parseEdgeInterval(edge) {
        if (!edge || typeof edge.GetInterval !== 'function') return null;
        try {
            const iv = edge.GetInterval();
            if (!iv) return null;
            if (Array.isArray(iv) && iv.length >= 2) {
                const a = Number(iv[0]), b = Number(iv[1]);
                return (Number.isFinite(a) && Number.isFinite(b) && b > a) ? [a, b] : null;
            }
            const a = readNumericMember(iv, ['tmin', 'min', 'low', 'lower', 'start', 'GetMin'], ['tmin', 'min', 'low', 'lower', 'start', '0']);
            const b = readNumericMember(iv, ['tmax', 'max', 'high', 'upper', 'end', 'GetMax'], ['tmax', 'max', 'high', 'upper', 'end', '1']);
            return (a !== null && b !== null && b > a) ? [a, b] : null;
        } catch (e) {
            return null;
        }
    }

    function getAdaptiveEdgeSteps(edge) {
        try {
            if (typeof edge.IsLine === 'function' && edge.IsLine()) return 1;
            if (typeof edge.IsCircle === 'function' && edge.IsCircle()) return 16;
            if (typeof edge.FindLength === 'function') {
                const len = Number(edge.FindLength());
                if (Number.isFinite(len) && len > 0) {
                    return Math.max(8, Math.min(24, Math.round(len * 40)));
                }
            }
        } catch (e) {}
        return 12;
    }

    function sampleEdgePoints(edge, vId = null) {
        if (!edge) return [];
        const edgeId = typeof edge.Id === 'function' ? edge.Id() : null;
        const cacheKey = (vId !== null && edgeId !== null) ? `${vId}_${edgeId}` : null;
        if (cacheKey && state.strokeEdgePtsCache.has(cacheKey)) return state.strokeEdgePtsCache.get(cacheKey);

        const pts = [];
        try {
            const hasGetPoint = typeof edge.GetPoint === 'function';
            const hasEvalPoint = typeof edge.EvalPoint === 'function';
            const canDenorm = typeof edge.Denormalize === 'function';
            const interval = (!canDenorm && hasGetPoint) ? parseEdgeInterval(edge) : null;
            const steps = getAdaptiveEdgeSteps(edge);

            if (hasGetPoint || hasEvalPoint) {
                for (let step = 0; step <= steps; step++) {
                    const u = step / steps;
                    let param = u;
                    if (hasGetPoint) {
                        if (canDenorm) {
                            try { param = edge.Denormalize(u); } catch (e) { param = u; }
                        } else if (interval) {
                            param = interval[0] + u * (interval[1] - interval[0]);
                        }
                    }
                    try {
                        const raw = hasGetPoint ? edge.GetPoint(param) : edge.EvalPoint(u);
                        const p = parseVector3(raw);
                        if (p) pts.push(p);
                    } catch (e) {}
                }
            }

            if (pts.length < 2 && typeof edge.GetVertices === 'function') {
                for (const v of safeGetVertices(edge, null)) {
                    const vp = sampleVertexPoints(v);
                    if (vp.length > 0) pts.push(vp[0]);
                }
            }
            if (pts.length < 2 && typeof edge.GetBox === 'function') {
                appendBoxSamples(edge.GetBox(), pts, false);
            }
        } catch (e) {}

        if (cacheKey) state.strokeEdgePtsCache.set(cacheKey, pts);
        return pts;
    }

    function readFaceGridPoints(face, uSteps = 8, vSteps = 8) {
        if (!face || typeof face.EvalGrid !== 'function') return [];
        const pts = [];
        try {
            const grid = face.EvalGrid(uSteps, vSteps);
            if (!grid) return pts;
            // Plasticity 27.1.0-beta6 returns a flat Float64Array [x0, y0, z0, x1, y1, z1, ...].
            if (ArrayBuffer.isView(grid)) {
                for (let i = 0; i + 2 < grid.length; i += 3) {
                    const x = grid[i], y = grid[i + 1], z = grid[i + 2];
                    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
                        pts.push({ x, y, z });
                    }
                }
                return pts;
            }
            const arr = toJSArray(grid);
            for (let i = 0; i < arr.length; i++) {
                const p = parseVector3(arr[i]?.position || arr[i]);
                if (p) pts.push(p);
            }
        } catch (e) {}
        return pts;
    }

    function readFaceOuterLoopPolylines(face, vId, allEdges, allPolylines) {
        if (typeof face.GetOuterLoop === 'function') {
            try {
                const outer = face.GetOuterLoop();
                const outerEdges = outer ? safeGetEdges(outer, null) : [];
                if (outerEdges.length > 0) {
                    const outerPolylines = [];
                    for (let i = 0; i < outerEdges.length; i++) {
                        const ePts = sampleEdgePoints(outerEdges[i], vId);
                        if (ePts.length >= 2) outerPolylines.push(ePts);
                    }
                    if (outerPolylines.length > 0) return outerPolylines;
                }
            } catch (e) {}
        }
        return allEdges.length > 0 ? allPolylines : [];
    }

    function sampleFaceMidpoint(face) {
        try {
            if (typeof face.FindPolygonalMidpoint === 'function') {
                const raw = face.FindPolygonalMidpoint();
                const mid = parseVector3(raw?.position || raw);
                if (mid) return mid;
            }
            if (typeof face.FindMidpoint === 'function') {
                const raw = face.FindMidpoint();
                const mid = parseVector3(raw?.position || raw);
                if (mid) return mid;
            }
        } catch (e) {}
        return null;
    }

    function sampleFaceData(face, vId = null, Bridge = null) {
        if (!face) return { pts: [], polylines: [], outerPolylines: [], isPlanar: true };
        const faceId = typeof face.Id === 'function' ? face.Id() : null;
        const cacheKey = (vId !== null && faceId !== null) ? `${vId}_${faceId}` : null;
        if (cacheKey && state.strokeFaceCache.has(cacheKey)) return state.strokeFaceCache.get(cacheKey);

        let isPlanar = false;
        try { isPlanar = typeof face.IsPlanar === 'function' ? !!face.IsPlanar() : false; } catch (e) {}

        const edges = safeGetEdges(face, Bridge);
        const polylines = [];
        const pts = [];
        for (let i = 0; i < edges.length; i++) {
            const ePts = sampleEdgePoints(edges[i], vId);
            if (ePts.length >= 2) polylines.push(ePts);
            for (let k = 0; k < ePts.length; k++) pts.push(ePts[k]);
        }

        const outerPolylines = readFaceOuterLoopPolylines(face, vId, edges, polylines);
        const mid = sampleFaceMidpoint(face);
        if (mid) pts.push(mid);

        // Curved faces need interior samples so small contours crossing the bulge are caught accurately.
        if (!isPlanar || pts.length < 3) {
            const gridPts = readFaceGridPoints(face);
            for (let i = 0; i < gridPts.length; i++) pts.push(gridPts[i]);
        }

        if (pts.length === 0 && typeof face.GetBox === 'function') {
            appendBoxSamples(face.GetBox(), pts, false);
        }

        const data = { pts, polylines, outerPolylines, isPlanar };
        if (cacheKey) state.strokeFaceCache.set(cacheKey, data);
        return data;
    }

    function sampleFacePoints(face, vId = null, Bridge = null) {
        return sampleFaceData(face, vId, Bridge).pts;
    }

    function appendBoxSamples(box, outPts, includeCorners) {
        if (!box) return;
        let p1 = null, p2 = null;
        if (Array.isArray(box) && box.length >= 6 && typeof box[0] === 'number') {
            p1 = { x: Number(box[0]), y: Number(box[1]), z: Number(box[2]) };
            p2 = { x: Number(box[3]), y: Number(box[4]), z: Number(box[5]) };
        } else {
            p1 = parseVector3(box.min || box.lower || box.minPoint || box[0]);
            p2 = parseVector3(box.max || box.upper || box.maxPoint || box[1]);
        }
        if (!p1 || !p2) return;

        outPts.push({ x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5, z: (p1.z + p2.z) * 0.5 });
        outPts.push(p1, p2);
        if (!includeCorners) return;
        outPts.push(
            { x: p1.x, y: p2.y, z: p1.z },
            { x: p2.x, y: p1.y, z: p2.z },
            { x: p1.x, y: p1.y, z: p2.z },
            { x: p2.x, y: p2.y, z: p1.z },
            { x: p1.x, y: p2.y, z: p2.z },
            { x: p2.x, y: p1.y, z: p1.z }
        );
    }

    function collectMeshSamples(view, outPts) {
        if (!view || typeof view.traverse !== 'function') return;
        try {
            view.updateMatrixWorld?.(true);
            view.traverse((child) => {
                const posAttr = child.geometry?.attributes?.position;
                if (!posAttr || posAttr.count <= 0) return;
                const el = child.matrixWorld?.elements;
                const step = Math.max(1, Math.floor(posAttr.count / 64));
                for (let i = 0; i < posAttr.count && outPts.length < MAX_BODY_POINTS; i += step) {
                    const lx = posAttr.getX(i), ly = posAttr.getY(i), lz = posAttr.getZ(i);
                    outPts.push(el ? {
                        x: lx * el[0] + ly * el[4] + lz * el[8] + el[12],
                        y: lx * el[1] + ly * el[5] + lz * el[9] + el[13],
                        z: lx * el[2] + ly * el[6] + lz * el[10] + el[14]
                    } : { x: lx, y: ly, z: lz });
                }
            });
        } catch (e) {}
    }

    function sampleBodyFaces(m, Bridge, outPts) {
        const faces = safeGetFaces(m, Bridge);
        const faceStep = faces.length > 64 ? Math.ceil(faces.length / 64) : 1;
        const gridN = faces.length <= 16 ? 8 : (faces.length <= 48 ? 4 : 2);
        for (let i = 0; i < faces.length && outPts.length < MAX_BODY_POINTS; i += faceStep) {
            const face = faces[i];
            const mid = sampleFaceMidpoint(face);
            if (mid) outPts.push(mid);

            // Tubes, pipes, and cylinders have no silhouette edges; sample curved surfaces directly.
            let isPlanar = true;
            try { if (typeof face.IsPlanar === 'function') isPlanar = !!face.IsPlanar(); } catch (e) {}
            if (!isPlanar && outPts.length < MAX_BODY_POINTS) {
                const gridPts = readFaceGridPoints(face, gridN, gridN);
                for (let g = 0; g < gridPts.length && outPts.length < MAX_BODY_POINTS; g++) {
                    outPts.push(gridPts[g]);
                }
            }
        }
    }

    function sampleBodyData(vId, item, model, Bridge) {
        if (state.strokeBodyDataCache.has(vId)) return state.strokeBodyDataCache.get(vId);

        const pts = [];
        const polylines = [];
        const m = model || item?.model;
        const view = item?.view || item;

        if (m) {
            try {
                const verts = safeGetVertices(m, Bridge);
                for (let i = 0; i < verts.length && pts.length < MAX_BODY_POINTS; i++) {
                    const vp = sampleVertexPoints(verts[i]);
                    if (vp.length > 0) pts.push(vp[0]);
                }
            } catch (e) {}
            // Sample face midpoints & curved grids before edges so edge sampling cannot starve curved walls.
            try {
                sampleBodyFaces(m, Bridge, pts);
            } catch (e) {}
            try {
                const edges = safeGetEdges(m, Bridge);
                const edgeStep = edges.length > 96 ? Math.ceil(edges.length / 96) : 1;
                for (let i = 0; i < edges.length; i += edgeStep) {
                    const ep = sampleEdgePoints(edges[i], vId);
                    if (ep.length >= 2) polylines.push(ep);
                    for (let k = 0; k < ep.length && pts.length < MAX_BODY_POINTS; k++) pts.push(ep[k]);
                }
            } catch (e) {}
        }

        if (pts.length < 3) {
            collectMeshSamples(view, pts);
        }
        // Only fall back to AABB corners when real topology/mesh geometry is unavailable.
        if (pts.length === 0) {
            try {
                const box = (typeof m?.GetBox === 'function') ? m.GetBox() : (typeof item?.GetBox === 'function' ? item.GetBox() : null);
                appendBoxSamples(box, pts, true);
            } catch (e) {}
        }

        const data = { pts, polylines };
        state.strokeBodyDataCache.set(vId, data);
        state.strokeBodyPtsCache.set(vId, data.pts);
        return data;
    }

    function sampleBodyPoints(vId, item, model, Bridge) {
        return sampleBodyData(vId, item, model, Bridge).pts;
    }

    const NON_SELECTABLE_VIEW_CTORS = new Set(['Object3D', 'Group', 'SketchIsland', 'Sketch', 'SketchRegion', 'SketchCurve']);

    /** Plasticity's item2mode throws assertUnreachable on non-body Object3D placeholders such as SketchIsland. */
    function isSelectableBodyView(view) {
        if (!view || typeof view !== 'object') return false;
        const cname = view.constructor?.name || '';
        if (NON_SELECTABLE_VIEW_CTORS.has(cname) || cname.startsWith('Sketch')) return false;
        if (view.type === 'Object3D' && !view.faces && !view.edges && !view._lods && !view.geometry) return false;
        return true;
    }

    function getAllVersionIds(Bridge) {
        const ids = new Set();
        try {
            const gm = Bridge?.geo?.read?.geometryModel || Bridge?.geo?.geometryModel;
            if (gm) {
                for (const [vId, item] of gm.entries()) {
                    if (!item || (item.view && !isSelectableBodyView(item.view))) continue;
                    const numId = typeof vId === 'number' ? vId : parseInt(vId, 10);
                    if (!Number.isNaN(numId) && isItemVisible(Bridge, numId)) ids.add(numId);
                }
            }
        } catch (e) {}

        if (ids.size === 0 && typeof Bridge?.getAllBodies === 'function') {
            try {
                Bridge.getAllBodies().forEach(b => {
                    if (!isSelectableBodyView(b)) return;
                    const vId = b.id || b.versionId || b.userData?.versionId;
                    if (vId && isItemVisible(Bridge, vId)) ids.add(vId);
                });
            } catch (e) {}
        }
        return Array.from(ids);
    }

    function detectSelectionFilters(Bridge) {
        const modes = Bridge?.getSelectionMode ? Bridge.getSelectionMode() : [];
        const numSet = new Set(modes.map(m => parseInt(m, 10)).filter(n => !Number.isNaN(n)));
        const strSet = new Set(modes.map(m => String(m).toLowerCase()));

        // Code 14 is CageFace (face), not vertex; observed Face mode in beta6 is [2, 3, 4, 14].
        const hasVertex = [8, 9, 10, 13, 15].some(n => numSet.has(n))
            || ['vertex', 'control_point', 'control-point', 'curvecv', 'shellcv'].some(s => strSet.has(s));
        // UI Edge filter emits [0, 7] (Edge + Segment).
        const hasEdge = numSet.has(0) || numSet.has(7) || strSet.has('edge') || strSet.has('segment');
        const hasFace = numSet.has(2) || numSet.has(3) || numSet.has(14) || strSet.has('face') || strSet.has('region') || strSet.has('cageface');
        const hasAnyBodyCode = numSet.has(4) || numSet.has(5) || numSet.has(6)
            || strSet.has('solid') || strSet.has('sheet') || strSet.has('shell');
        const hasBodyCore = numSet.has(4) && numSet.has(5);
        const hasSubgeo = hasFace || hasEdge || hasVertex;
        // Treat body codes alongside subgeo as whole-body only when both Solid(4)+Sheet(5) or full Combo mode are active.
        const hasSolid = (hasAnyBodyCode && !hasSubgeo) || hasBodyCore || modes.length >= 8;

        return {
            isCombo: (hasSolid && hasSubgeo) || modes.length >= 8,
            isSingleSubgeo: !hasSolid && hasSubgeo,
            isSolidOnly: hasSolid && !hasSubgeo,
            hasSolid,
            hasFace,
            hasEdge,
            hasVertex,
            rawModes: modes
        };
    }

    /* ── Camera Backface Culling ── */

    function normalizeVec3(v) {
        if (!v) return null;
        const len = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
        if (len < 1e-6 || !Number.isFinite(len)) return null;
        return { x: v.x / len, y: v.y / len, z: v.z / len };
    }

    function getCameraViewInfo(camera) {
        if (!camera) return null;
        const isOrtho = !!(camera.isOrthographicCamera || camera.type === 'OrthographicCamera');
        const el = camera.matrixWorld?.elements;
        let viewDir = null;
        if (el && el.length >= 16) {
            // In Three.js cameras look down local -Z, so local +Z points toward the camera.
            viewDir = normalizeVec3({ x: el[8], y: el[9], z: el[10] });
        }
        const camPos = (el && el.length >= 16)
            ? { x: el[12], y: el[13], z: el[14] }
            : parseVector3(camera.position);
        return { isOrtho, viewDir, camPos };
    }

    function readFaceNormalFromView(faceView) {
        if (!faceView) return null;
        const normAttr = faceView.geometry?.attributes?.normal;
        if (!normAttr || normAttr.count <= 0) return null;
        const lx = normAttr.getX(0), ly = normAttr.getY(0), lz = normAttr.getZ(0);
        const el = faceView.matrixWorld?.elements;
        if (!el || el.length < 16) return normalizeVec3({ x: lx, y: ly, z: lz });
        return normalizeVec3({
            x: lx * el[0] + ly * el[4] + lz * el[8],
            y: lx * el[1] + ly * el[5] + lz * el[9],
            z: lx * el[2] + ly * el[6] + lz * el[10]
        });
    }

    function readEvalNormalAtMidUV(face) {
        if (typeof face.EvalNormal !== 'function') return null;
        if (typeof face.FindUVMidpoint === 'function') {
            try {
                const uv = face.FindUVMidpoint();
                if (uv) {
                    const u = readNumericMember(uv, ['x', 'X', 'u', 'U', 'GetX'], ['x', 'X', 'u', 'U', '0']);
                    const v = readNumericMember(uv, ['y', 'Y', 'v', 'V', 'GetY'], ['y', 'Y', 'v', 'V', '1']);
                    if (u !== null && v !== null) {
                        const n = normalizeVec3(parseVector3(face.EvalNormal(u, v)));
                        if (n) return n;
                    }
                }
            } catch (e) {}
        }
        try { return normalizeVec3(parseVector3(face.EvalNormal(0.5, 0.5))); } catch (e) {}
        return null;
    }

    function getFaceNormalAndPoint(face) {
        let normal = null;
        let point = null;
        if (!face) return { normal, point };
        try {
            if (typeof face.FindMidpoint === 'function') {
                const mid = face.FindMidpoint();
                point = parseVector3(mid?.position || mid);
                normal = normalizeVec3(parseVector3(mid?.normal));
            }
        } catch (e) {}
        if (!normal) normal = readEvalNormalAtMidUV(face);
        if (!normal && typeof face.GetNormal === 'function') {
            try { normal = normalizeVec3(parseVector3(face.GetNormal())); } catch (e) {}
        }
        if (!point && typeof face.EvalPoint === 'function') {
            try { point = parseVector3(face.EvalPoint(0.5, 0.5)); } catch (e) {}
        }
        return { normal, point };
    }

    function isSampleFacingCamera(normal, point, info) {
        if (!normal) return null;
        let toCam = info.viewDir;
        if (!info.isOrtho && info.camPos && point) {
            toCam = normalizeVec3({
                x: info.camPos.x - point.x,
                y: info.camPos.y - point.y,
                z: info.camPos.z - point.z
            }) || toCam;
        }
        if (!toCam) return true;
        return (normal.x * toCam.x + normal.y * toCam.y + normal.z * toCam.z) >= BACKFACE_DOT_EPSILON;
    }

    function checkCurvedFaceVisibility(face, info) {
        if (typeof face.EvalGrid !== 'function') return null;
        try {
            const grid = face.EvalGrid(2, 2);
            if (!grid || ArrayBuffer.isView(grid)) return null;
            const arr = toJSArray(grid);
            let checked = 0;
            for (let i = 0; i < arr.length; i++) {
                const entry = arr[i];
                const normal = normalizeVec3(parseVector3(entry?.normal));
                if (!normal) continue;
                checked++;
                const pt = parseVector3(entry?.position);
                if (isSampleFacingCamera(normal, pt, info)) return true;
            }
            return checked > 0 ? false : null;
        } catch (e) {
            return null;
        }
    }

    function isFaceFacingCamera(face, vId, ctx) {
        if (!ctx.ignoreBackfaces || !ctx.cameraViewInfo) return true;
        const faceId = typeof face?.Id === 'function' ? face.Id() : null;
        const cacheKey = faceId !== null ? `${vId}_${faceId}` : null;
        if (cacheKey && ctx.faceVisCache.has(cacheKey)) return ctx.faceVisCache.get(cacheKey);

        const info = ctx.cameraViewInfo;
        let isPlanar = true;
        try {
            if (typeof face?.IsPlanar === 'function') isPlanar = !!face.IsPlanar();
        } catch (e) {}

        // Curved faces can partially face the camera even when the midpoint normal faces away.
        if (!isPlanar) {
            const curvedVis = checkCurvedFaceVisibility(face, info);
            if (curvedVis !== null) {
                if (cacheKey) ctx.faceVisCache.set(cacheKey, curvedVis);
                return curvedVis;
            }
        }

        let { normal, point } = getFaceNormalAndPoint(face);
        if (!normal && faceId !== null) {
            const bundle = getItemBundle(ctx.Bridge, vId);
            const resolved = safeResolveSubGeometryViewObj(ctx.Bridge, bundle.item, 'face', faceId);
            normal = readFaceNormalFromView(resolved?.targetViewObj || null);
        }
        const visible = normal ? (isSampleFacingCamera(normal, point, info) !== false) : true;
        if (cacheKey) ctx.faceVisCache.set(cacheKey, visible);
        return visible;
    }

    function isEntityFacingViaAdjacentFaces(entity, vId, ctx) {
        if (!ctx.ignoreBackfaces || !ctx.cameraViewInfo) return true;
        if (!entity || typeof entity.GetFaces !== 'function') return true;
        const adjFaces = safeGetFaces(entity, null);
        if (!adjFaces || adjFaces.length === 0) return true;
        return adjFaces.some(f => isFaceFacingCamera(f, vId, ctx));
    }

    function getSelectedBodyVersionIds(Bridge) {
        const bodyIds = new Set();
        const selected = getSelectedObject(Bridge);
        if (selected) {
            collectVersionIdsFromSet(selected.solidIds, bodyIds);
            collectVersionIdsFromSet(selected.sheetIds, bodyIds);
            collectVersionIdsFromSet(selected.curveIds, bodyIds);
            if (bodyIds.size > 0) return bodyIds;
        }
        const selectedIds = Bridge?.getSelectedIds ? Bridge.getSelectedIds() : [];
        for (const rawId of selectedIds) {
            const strId = String(rawId);
            if (strId.includes(':') || /^\d+$/.test(strId)) {
                const vId = parseBodyVersionId(strId);
                if (vId !== null) bodyIds.add(vId);
            }
        }
        return bodyIds;
    }

    /* ── Unified Hit-Testing Engine ── */

    function projectVisiblePoints(pts3D, projViewElements, dims) {
        const screenPts = [];
        for (let i = 0; i < pts3D.length; i++) {
            const sc = worldToScreen(pts3D[i], projViewElements, dims);
            if (sc && sc.isVisible) screenPts.push(sc);
        }
        return screenPts;
    }

    function projectVisiblePolylines(polylines3D, projViewElements, dims) {
        if (!polylines3D || polylines3D.length === 0) return [];
        const out = [];
        for (let i = 0; i < polylines3D.length; i++) {
            const pl = polylines3D[i];
            if (!pl || pl.length < 2) continue;
            let run = [];
            for (let k = 0; k < pl.length; k++) {
                const sc = worldToScreen(pl[k], projViewElements, dims);
                if (sc && sc.isVisible) {
                    run.push(sc);
                } else if (run.length >= 2) {
                    out.push(run);
                    run = [];
                } else {
                    run = [];
                }
            }
            if (run.length >= 2) out.push(run);
        }
        return out;
    }

    function isAnyContourPointInsideFaceLoop(outerPolylines, checkPoints) {
        if (!outerPolylines || outerPolylines.length === 0 || !checkPoints || checkPoints.length === 0) return false;
        const loop = chainEdgePolylinesToLoop(outerPolylines);
        if (loop.length < 3) return false;
        const loopBbox = computePolygonBoundingBox(loop);
        return checkPoints.some(pt => isPointInPolygon(pt, loop, loopBbox));
    }

    function createPolygonTester(polygon, bbox) {
        const tol = clampNumber(getToolSettings().simplifyTolerance, 0.5, 8.0, 1.5);
        const simplifiedPoly = simplifyPolygon(polygon, tol);
        const tester = (screenPts, totalCount, requireAllInside, screenPolylines = null, outerPolylines = null, isFace = false) => {
            if (requireAllInside) {
                if (screenPts.length === 0 || screenPts.length < totalCount) return false;
                return screenPts.every(sp => isPointInPolygon(sp, simplifiedPoly, bbox));
            }
            if (screenPts.some(sp => isPointInPolygon(sp, simplifiedPoly, bbox))) return true;
            if (screenPolylines && screenPolylines.length > 0) {
                for (let i = 0; i < screenPolylines.length; i++) {
                    if (doesPolylineIntersectPolygon(screenPolylines[i], simplifiedPoly)) return true;
                }
            } else if (screenPts.length >= 2 && doesPolylineIntersectPolygon(screenPts, simplifiedPoly)) {
                return true;
            }
            if (isFace && isAnyContourPointInsideFaceLoop(outerPolylines || screenPolylines, simplifiedPoly)) {
                return true;
            }
            return false;
        };
        tester.bbox = bbox;
        return tester;
    }

    function createCircleTester(center, radius) {
        const radiusSq = radius * radius;
        const isInCircle = (sp) => {
            const dx = sp.x - center.x;
            const dy = sp.y - center.y;
            return (dx * dx + dy * dy) <= radiusSq;
        };
        const tester = (screenPts, totalCount, requireAllInside, screenPolylines = null, outerPolylines = null, isFace = false) => {
            if (requireAllInside) {
                if (screenPts.length === 0 || screenPts.length < totalCount) return false;
                return screenPts.every(isInCircle);
            }
            if (screenPts.some(isInCircle)) return true;
            if (screenPolylines && screenPolylines.length > 0) {
                for (let i = 0; i < screenPolylines.length; i++) {
                    if (doesPolylineIntersectCircle(screenPolylines[i], center, radiusSq)) return true;
                }
            } else if (screenPts.length >= 2 && doesPolylineIntersectCircle(screenPts, center, radiusSq)) {
                return true;
            }
            if (isFace && isAnyContourPointInsideFaceLoop(outerPolylines || screenPolylines, [center])) {
                return true;
            }
            return false;
        };
        tester.bbox = { minX: center.x - radius, minY: center.y - radius, maxX: center.x + radius, maxY: center.y + radius };
        return tester;
    }

    function createMultiCircleTester(centers, radius) {
        if (centers.length === 1) return createCircleTester(centers[0], radius);
        const circles = centers.map(c => createCircleTester(c, radius));
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < circles.length; i++) {
            const b = circles[i].bbox;
            if (b.minX < minX) minX = b.minX;
            if (b.minY < minY) minY = b.minY;
            if (b.maxX > maxX) maxX = b.maxX;
            if (b.maxY > maxY) maxY = b.maxY;
        }
        const tester = (screenPts, totalCount, requireAllInside, screenPolylines = null, outerPolylines = null, isFace = false) => {
            for (let i = 0; i < circles.length; i++) {
                if (circles[i](screenPts, totalCount, requireAllInside, screenPolylines, outerPolylines, isFace)) return true;
            }
            return false;
        };
        tester.bbox = { minX, minY, maxX, maxY };
        return tester;
    }

    function getProjectedBody(ctx, vId, item, model) {
        if (state.strokeBodyProjCache.has(vId)) return state.strokeBodyProjCache.get(vId);
        const bodyData = sampleBodyData(vId, item, model, ctx.Bridge);
        const screenPts = projectVisiblePoints(bodyData.pts, ctx.projView, ctx.dims);
        const screenPolylines = projectVisiblePolylines(bodyData.polylines, ctx.projView, ctx.dims);
        const proj = {
            screenPts,
            totalCount: bodyData.pts.length,
            screenPolylines,
            outerPolylines: screenPolylines,
            bbox: computeScreenBbox(screenPts, screenPolylines),
            isFace: false
        };
        state.strokeBodyProjCache.set(vId, proj);
        return proj;
    }

    function getProjectedEdge(ctx, vId, edge) {
        const edgeId = typeof edge.Id === 'function' ? edge.Id() : null;
        const key = edgeId !== null ? `${vId}_${edgeId}` : null;
        if (key && state.strokeEdgeProjCache.has(key)) return state.strokeEdgeProjCache.get(key);
        const pts = sampleEdgePoints(edge, vId);
        const screenPts = projectVisiblePoints(pts, ctx.projView, ctx.dims);
        const screenPolylines = pts.length >= 2 ? projectVisiblePolylines([pts], ctx.projView, ctx.dims) : [];
        const proj = {
            screenPts,
            totalCount: pts.length,
            screenPolylines,
            outerPolylines: screenPolylines,
            bbox: computeScreenBbox(screenPts, screenPolylines),
            isFace: false
        };
        if (key) state.strokeEdgeProjCache.set(key, proj);
        return proj;
    }

    function getProjectedFace(ctx, vId, face) {
        const faceId = typeof face.Id === 'function' ? face.Id() : null;
        const key = faceId !== null ? `${vId}_${faceId}` : null;
        if (key && state.strokeFaceProjCache.has(key)) return state.strokeFaceProjCache.get(key);
        const faceData = sampleFaceData(face, vId, ctx.Bridge);
        const screenPts = projectVisiblePoints(faceData.pts, ctx.projView, ctx.dims);
        const screenPolylines = projectVisiblePolylines(faceData.polylines, ctx.projView, ctx.dims);
        const outerPolylines = (faceData.outerPolylines && faceData.outerPolylines !== faceData.polylines)
            ? projectVisiblePolylines(faceData.outerPolylines, ctx.projView, ctx.dims)
            : screenPolylines;
        const proj = {
            screenPts,
            totalCount: faceData.pts.length,
            screenPolylines,
            outerPolylines,
            bbox: computeScreenBbox(screenPts, screenPolylines),
            isFace: true
        };
        if (key) state.strokeFaceProjCache.set(key, proj);
        return proj;
    }

    function isItemCoarseEligible(ctx, vId, item, model, requireAllInside) {
        const coarse = getCoarseScreenBbox(vId, item, model, ctx.projView, ctx.dims);
        return isBboxEligibleForContour(coarse, ctx.contourBbox, requireAllInside);
    }

    function testProjectedShape(ctx, proj, requireAllInside) {
        if (!proj) return false;
        if (proj.screenPts.length === 0 && proj.screenPolylines.length === 0 && proj.outerPolylines.length === 0) return false;
        if (proj.bbox && !isBboxEligibleForContour(proj.bbox, ctx.contourBbox, requireAllInside)) return false;
        return ctx.tester(proj.screenPts, proj.totalCount, requireAllInside, proj.screenPolylines, proj.outerPolylines, proj.isFace);
    }

    function matchSubgeometryForItem(ctx, vId, item, model, requireAllInside) {
        const { filters, testPoints, matchedItems } = ctx;
        const isCurve = isCurveModel(model);

        if (filters.hasFace && model && !isCurve) {
            for (const face of safeGetFaces(model, ctx.Bridge)) {
                if (!isFaceFacingCamera(face, vId, ctx)) {
                    ctx.culledBackfaces++;
                    continue;
                }
                const proj = getProjectedFace(ctx, vId, face);
                ctx.totalTestedPoints += proj.totalCount;
                if (testProjectedShape(ctx, proj, requireAllInside)) {
                    matchedItems.push({ type: 'face', bodyVersionId: vId, entityId: face.Id() });
                }
            }
        }

        if (filters.hasEdge && model) {
            for (const edge of safeGetEdges(model, ctx.Bridge)) {
                if (!isCurve && !isEntityFacingViaAdjacentFaces(edge, vId, ctx)) {
                    ctx.culledBackfaces++;
                    continue;
                }
                const proj = getProjectedEdge(ctx, vId, edge);
                ctx.totalTestedPoints += proj.totalCount;
                if (testProjectedShape(ctx, proj, requireAllInside)) {
                    matchedItems.push({ type: 'edge', bodyVersionId: vId, entityId: edge.Id() });
                }
            }
        }

        if (!filters.hasVertex) return;

        if (model) {
            for (const vertex of safeGetVertices(model, ctx.Bridge)) {
                if (!isCurve && !isEntityFacingViaAdjacentFaces(vertex, vId, ctx)) {
                    ctx.culledBackfaces++;
                    continue;
                }
                const vPts = sampleVertexPoints(vertex);
                ctx.totalTestedPoints += vPts.length;
                if (testPoints(vPts, requireAllInside)) {
                    matchedItems.push({ type: 'vertex', bodyVersionId: vId, entityId: vertex.Id?.() || 0, pt: vPts[0] });
                }
            }
        }

        for (const cv of sampleCVPointsAndIds(item, ctx.Bridge)) {
            ctx.totalTestedPoints++;
            if (testPoints([cv.pt], requireAllInside)) {
                matchedItems.push({ type: isCurve ? 'curveCV' : 'shellCV', bodyVersionId: vId, entityId: cv.id, pt: cv.pt });
            }
        }
    }

    function isBodyHitViaFaceLoops(ctx, vId, model) {
        if (!model || isCurveModel(model)) return false;
        const faces = safeGetFaces(model, ctx.Bridge);
        for (let i = 0; i < faces.length; i++) {
            const face = faces[i];
            if (!isFaceFacingCamera(face, vId, ctx)) continue;
            const proj = getProjectedFace(ctx, vId, face);
            if (!proj.outerPolylines || proj.outerPolylines.length === 0) continue;
            if (proj.bbox && !doBboxesOverlap(proj.bbox, ctx.contourBbox, 2)) continue;
            if (ctx.tester([], 0, false, [], proj.outerPolylines, true)) {
                return true;
            }
        }
        return false;
    }

    function matchBodyCrossing(ctx, vId, item, model) {
        const proj = getProjectedBody(ctx, vId, item, model);
        ctx.totalTestedPoints += proj.totalCount;
        if (testProjectedShape(ctx, proj, false)) return true;
        if (proj.bbox && !doBboxesOverlap(proj.bbox, ctx.contourBbox, 2)) return false;
        return isBodyHitViaFaceLoops(ctx, vId, model);
    }

    function matchSceneItem(ctx, vId, item, model) {
        const { Bridge, isContainsMode, testPoints, matchedItems } = ctx;

        if (!isContainsMode) {
            if (matchBodyCrossing(ctx, vId, item, model)) {
                matchedItems.push({ type: 'body', bodyVersionId: vId, entityId: 0 });
            }
            return;
        }

        const proj = getProjectedBody(ctx, vId, item, model);
        ctx.totalTestedPoints += proj.totalCount;
        if (testProjectedShape(ctx, proj, true)) {
            matchedItems.push({ type: 'body', bodyVersionId: vId, entityId: 0 });
            return;
        }

        const isCurve = isCurveModel(model);
        if (!isCurve && !isSheetModel(model)) return;

        for (const cv of sampleCVPointsAndIds(item, Bridge)) {
            ctx.totalTestedPoints++;
            if (testPoints([cv.pt], true)) {
                matchedItems.push({ type: isCurve ? 'curveCV' : 'shellCV', bodyVersionId: vId, entityId: cv.id, pt: cv.pt });
            }
        }
    }

    function executeHitTest(Bridge, tester, isContainsMode, dims, logTag) {
        const startTime = performance.now();
        const camera = getActiveViewport()?.camera;
        if (!camera) {
            logDebug('WARN', 'NO_CAMERA_FOR_HIT_TEST', { logTag });
            return { mode: 'body', matchedItems: [], scanStats: null };
        }
        const projView = computeCameraProjViewMatrix(camera);
        if (!projView) {
            logDebug('WARN', 'NO_CAMERA_MATRIX_FOR_HIT_TEST', { logTag });
            return { mode: 'body', matchedItems: [], scanStats: null };
        }
        ensureProjCacheMatches(projView, dims);

        const filters = detectSelectionFilters(Bridge);
        if (!state.strokeVersionIds) state.strokeVersionIds = getAllVersionIds(Bridge);
        const versionIds = state.strokeVersionIds;
        const initialBodies = state.initialSelectionSnapshot
            ? state.initialSelectionSnapshot.initialBodies
            : Array.from(getSelectedBodyVersionIds(Bridge));
        const selectedBodyVIds = new Set(initialBodies);
        const isDrillDown = isContainsMode && selectedBodyVIds.size > 0
            && (filters.isCombo || filters.hasFace || filters.hasEdge || filters.hasVertex);

        const ctx = {
            Bridge,
            filters,
            isContainsMode,
            tester,
            contourBbox: tester.bbox || null,
            projView,
            dims,
            ignoreBackfaces: !!getToolSettings().ignoreBackfaces,
            cameraViewInfo: getCameraViewInfo(camera),
            faceVisCache: new Map(),
            culledBackfaces: 0,
            matchedItems: [],
            totalCandidates: 0,
            totalTestedPoints: 0,
            testPoints: (pts3D, requireAll) => {
                if (!pts3D || pts3D.length === 0) return false;
                return tester(projectVisiblePoints(pts3D, projView, dims), pts3D.length, requireAll);
            }
        };

        if (filters.isSingleSubgeo) {
            for (const vId of versionIds) {
                const { item, model } = getItemBundle(Bridge, vId);
                if (!isItemCoarseEligible(ctx, vId, item, model, false)) continue;
                ctx.totalCandidates++;
                matchSubgeometryForItem(ctx, vId, item, model, isContainsMode);
            }
        } else if (filters.isSolidOnly) {
            for (const vId of versionIds) {
                const { item, model } = getItemBundle(Bridge, vId);
                if (!isItemCoarseEligible(ctx, vId, item, model, isContainsMode)) continue;
                ctx.totalCandidates++;
                if (!isContainsMode) {
                    if (matchBodyCrossing(ctx, vId, item, model)) {
                        ctx.matchedItems.push({ type: 'body', bodyVersionId: vId, entityId: 0 });
                    }
                    continue;
                }
                const proj = getProjectedBody(ctx, vId, item, model);
                ctx.totalTestedPoints += proj.totalCount;
                if (testProjectedShape(ctx, proj, true)) {
                    ctx.matchedItems.push({ type: 'body', bodyVersionId: vId, entityId: 0 });
                }
            }
        } else if (isDrillDown) {
            for (const vId of selectedBodyVIds) {
                if (!isItemVisible(Bridge, vId)) continue;
                const { item, model } = getItemBundle(Bridge, vId);
                if (!isItemCoarseEligible(ctx, vId, item, model, false)) continue;
                ctx.totalCandidates++;
                matchSubgeometryForItem(ctx, vId, item, model, true);
            }
        } else {
            for (const vId of versionIds) {
                const { item, model } = getItemBundle(Bridge, vId);
                if (!isItemCoarseEligible(ctx, vId, item, model, false)) continue;
                ctx.totalCandidates++;
                matchSceneItem(ctx, vId, item, model);
            }
        }

        const elapsedMs = performance.now() - startTime;
        const hasSubgeo = ctx.matchedItems.some(it => it.type !== 'body');
        const mode = isDrillDown ? 'drilldown-subgeo' : (hasSubgeo ? 'subgeo' : 'body');
        state.lastHitInfo = {
            rawModes: filters.rawModes,
            filters: { isCombo: filters.isCombo, isSingleSubgeo: filters.isSingleSubgeo, isSolidOnly: filters.isSolidOnly, hasFace: filters.hasFace, hasEdge: filters.hasEdge, hasVertex: filters.hasVertex },
            mode,
            matchedCount: ctx.matchedItems.length,
            culledBackfaces: ctx.culledBackfaces,
            ignoreBackfaces: ctx.ignoreBackfaces
        };
        const scanStats = {
            totalSceneObjects: versionIds.length || ctx.totalCandidates,
            totalCandidates: ctx.totalCandidates,
            totalTestedPoints: ctx.totalTestedPoints,
            matchedCount: ctx.matchedItems.length,
            mode,
            isContainsMode,
            isDrillDown,
            elapsedMs: Number(elapsedMs.toFixed(2))
        };

        logDebug('INFO', logTag, scanStats);
        return { mode, matchedItems: ctx.matchedItems, scanStats };
    }

    const executeLassoHitTest = (Bridge, polygon, bbox, isContainsMode, dims) =>
        executeHitTest(Bridge, createPolygonTester(polygon, bbox), isContainsMode, dims, 'HIT_TEST_COMPLETED');

    const executeCircleHitTest = (Bridge, center, radius, isContainsMode, dims) =>
        executeHitTest(Bridge, createCircleTester(center, radius), isContainsMode, dims, 'CIRCLE_HIT_TEST');

    const executeMultiCircleHitTest = (Bridge, centers, radius, isContainsMode, dims) =>
        executeHitTest(Bridge, createMultiCircleTester(centers, radius), isContainsMode, dims, 'BRUSH_HIT_TEST');

    /* ── Snapshot & Selection Application ── */

    function captureInitialSelectionSnapshot(Bridge) {
        const selected = getSelectedObject(Bridge);
        const initialBodies = Array.from(getSelectedBodyVersionIds(Bridge));
        if (!selected) {
            return { initialBodies, hasSubgeo: false, rawIds: [], collections: null };
        }

        const rawIds = selected.ids ? Array.from(selected.ids) : (Bridge?.getSelectedIds ? [...Bridge.getSelectedIds()] : []);
        const collections = {
            solids: cloneSet(selected.solids),
            sheets: cloneSet(selected.sheets),
            curves: cloneSet(selected.curves),
            faces: cloneSet(selected.faces),
            edges: cloneSet(selected.edges),
            segments: cloneSet(selected.segments),
            vertices: cloneSet(selected.vertices),
            curveVertices: cloneSet(selected.curveVertices),
            // Plasticity 27.1.0-beta6 exposes curveCVs (uppercase CV); keep fallback for older builds.
            curveCVs: cloneSet(selected.curveCVs || selected.curveCvs),
            shellCvs: cloneSet(selected.shellCvs),
            solidIds: cloneSet(selected.solidIds),
            sheetIds: cloneSet(selected.sheetIds),
            curveIds: cloneSet(selected.curveIds),
            faceIds: cloneSet(selected.faceIds),
            edgeIds: cloneSet(selected.edgeIds),
            segmentIds: cloneSet(selected.segmentIds),
            vertexIds: cloneSet(selected.vertexIds),
            curveVertexIds: cloneSet(selected.curveVertexIds),
            curveCvIds: cloneSet(selected.curveCvIds),
            shellCvIds: cloneSet(selected.shellCvIds),
            selectedViaInspector: cloneSet(Bridge?.selectedViaInspector)
        };

        const hasSubgeo = collections.faces.size > 0
            || collections.edges.size > 0
            || collections.segments.size > 0
            || collections.vertices.size > 0
            || collections.curveVertices.size > 0
            || collections.curveCVs.size > 0
            || collections.shellCvs.size > 0;

        return { initialBodies, hasSubgeo, rawIds, collections };
    }

    function getSelectionSize(selected) {
        if (!selected) return 0;
        if (selected.ids && typeof selected.ids.size === 'number') return selected.ids.size;
        return 0;
    }

    function tryAddById(selected, rawId) {
        if (!selected || typeof selected.addById !== 'function' || rawId === undefined || rawId === null) return false;
        const before = getSelectionSize(selected);
        const str = String(rawId);
        const candidates = [str];
        if (str.includes(':')) candidates.push(str.split(':').slice(1).join(':'));
        for (const cand of candidates) {
            try {
                selected.addById(cand);
                if (getSelectionSize(selected) > before) return true;
            } catch (e) {}
        }
        return false;
    }

    function tryAddViewObjects(selected, col) {
        const apply = (set, adder) => { if (set && adder) set.forEach(v => { try { adder(v); } catch (e) {} }); };
        apply(col.solids, pickAdder(selected, selected.addSolid || selected.add, selected));
        apply(col.sheets, pickAdder(selected, selected.addSheet || selected.add, selected));
        apply(col.curves, pickAdder(selected, selected.addCurve || selected.add, selected));
        const subAdder = (setKey) => typeof selected.add === 'function'
            ? (v => selected.add(v))
            : pickAdder(selected[setKey], selected[setKey]?.add, selected[setKey]);
        apply(col.faces, subAdder('faces'));
        apply(col.edges, subAdder('edges'));
        apply(col.segments, subAdder('segments'));
        apply(col.vertices, subAdder('vertices'));
        apply(col.curveVertices, subAdder('curveVertices'));
        apply(col.curveCVs, subAdder('curveCVs') || subAdder('curveCvs'));
        apply(col.shellCvs, subAdder('shellCvs'));
    }

    function restoreSelectionSnapshot(Bridge, snapshot) {
        const selected = getSelectedObject(Bridge);
        const col = snapshot?.collections;
        if (!selected || !col) return;

        selected.removeAll?.();

        let addedById = 0;
        if (snapshot.rawIds?.length > 0 && typeof selected.addById === 'function') {
            for (const rawId of snapshot.rawIds) {
                if (tryAddById(selected, rawId)) addedById++;
            }
        }
        if (addedById === 0) {
            tryAddViewObjects(selected, col);
        }

        if (Bridge?.selectedViaInspector) {
            Bridge.selectedViaInspector.clear();
            col.selectedViaInspector.forEach(id => Bridge.selectedViaInspector.add(id));
        }
    }

    function resolveClickCommandConstructor(Bridge) {
        if (Bridge?._ClickChangeSelectionCommand) return Bridge._ClickChangeSelectionCommand;
        try {
            const cmds = Bridge?._editor?.registry?.registeredCommands;
            if (!cmds) return null;
            const direct = cmds.get('ClickChangeSelectionCommand');
            if (direct) {
                Bridge._ClickChangeSelectionCommand = direct;
                return direct;
            }
            for (const cmdVal of cmds.values()) {
                if (cmdVal?.name === 'ClickChangeSelectionCommand'
                    || (typeof cmdVal === 'function' && cmdVal.prototype?.constructor?.name === 'ClickChangeSelectionCommand')) {
                    Bridge._ClickChangeSelectionCommand = cmdVal;
                    return cmdVal;
                }
            }
        } catch (e) {}
        return null;
    }

    function findEntityInGroup(group, entityId, Bridge, type) {
        if (!group) return null;
        const items = Bridge?.getGroupItems
            ? Bridge.getGroupItems(group)
            : (Array.isArray(group) ? group : (group.children || []));
        const found = items.find(it => it && (it.entityId === entityId || it.id === entityId || it.userData?.entityId === entityId));
        if (found) return { targetViewObj: found, parentGroup: group };

        try {
            const obj = typeof group.lookup === 'function'
                ? group.lookup(entityId)
                : (typeof group.get === 'function' ? group.get(entityId) : group[entityId]);
            if (obj && typeof obj === 'object') return { targetViewObj: obj, parentGroup: group };
        } catch (e) {}

        // Avoid falling back to array index for face/edge because Parasolid IDs are not 0-based child indices.
        if (type !== 'face' && type !== 'edge' && typeof entityId === 'number' && group.children && group.children[entityId]) {
            return { targetViewObj: group.children[entityId], parentGroup: group };
        }
        return null;
    }

    function pickGroupForType(container, type, fallbackLod = null) {
        if (!container) return null;
        if (type === 'face') return container.faces;
        if (type === 'edge') return container.edges || container.segments;
        if (type === 'vertex') return container._vertices || container.vertices || fallbackLod?.vertices;
        if (type === 'curveCV' || type === 'shellCV') return container.cvs || container._cvs || fallbackLod?.cvs;
        return null;
    }

    function safeResolveSubGeometryViewObj(Bridge, item, type, entityId) {
        const view = item?.view;
        if (!view) return null;

        let lod = null;
        if (view._lods) {
            const lodsArr = Bridge?.getGroupItems ? Bridge.getGroupItems(view._lods) : [...view._lods];
            const ordered = [...lodsArr.filter(l => l.visible), ...lodsArr.filter(l => !l.visible)];
            lod = ordered[0] || null;
            for (const l of ordered) {
                const hit = findEntityInGroup(pickGroupForType(l, type), entityId, Bridge, type);
                if (hit) return hit;
            }
        }
        return findEntityInGroup(pickGroupForType(view, type, lod), entityId, Bridge, type);
    }

    /** Safely links parent references; FaceGroup/ShellEdgeGroup expose getter-only parentItem in newer builds. */
    function assignParentLinks(targetViewObj, parentGroup, view, type, isBeta) {
        if (isBeta) {
            if (!targetViewObj.parent) {
                try { targetViewObj.parent = view; } catch (_) {}
            }
            return;
        }
        if (type === 'face' || type === 'edge' || type === 'curve') {
            if (parentGroup) {
                try { parentGroup.parent = view; } catch (_) {}
                try { parentGroup.parentItem = view; } catch (_) {}
                try { targetViewObj.parent = parentGroup; } catch (_) {}
            }
            try { targetViewObj.parentItem = view; } catch (_) {}
            return;
        }
        try { targetViewObj.parentItem = view; } catch (_) {}
        try { targetViewObj.parent = undefined; } catch (_) {}
    }

    function getSubgeoCollections(selected, type) {
        if (!selected) return [];
        if (type === 'face') return [selected.faces];
        if (type === 'edge') return [selected.edges, selected.segments];
        if (type === 'curveCV') return [selected.curveCvs, selected.vertices];
        if (type === 'shellCV') return [selected.shellCvs, selected.vertices];
        return [selected.curveVertices, selected.vertices];
    }

    function removeSubGeometryEntity(Bridge, type, bodyVersionId, entityId) {
        const item = Bridge.lookupItem ? Bridge.lookupItem(bodyVersionId) : null;
        const selected = getSelectedObject(Bridge);
        const resolved = item ? safeResolveSubGeometryViewObj(Bridge, item, type, entityId) : null;
        const idStr = bodyVersionId + getSubgeoLetter(type) + entityId;

        Bridge.selectedViaInspector?.delete(idStr);
        if (!selected || !resolved?.targetViewObj) return false;

        const target = resolved.targetViewObj;
        let removed = false;
        try {
            if (type === 'face' && typeof selected.removeFace === 'function') {
                selected.removeFace(target);
                removed = true;
            } else if (type === 'edge' && typeof selected.removeEdge === 'function') {
                selected.removeEdge(target);
                removed = true;
            } else if (typeof selected.remove === 'function') {
                selected.remove(target);
                removed = true;
            }
        } catch (e) {}

        if (!removed) {
            for (const col of getSubgeoCollections(selected, type)) {
                if (col && typeof col.delete === 'function' && col.delete(target)) removed = true;
            }
        }
        return removed;
    }

    async function selectSubGeometryEntity(Bridge, type, bodyVersionId, entityId, append, directPt = null) {
        const item = Bridge.lookupItem ? Bridge.lookupItem(bodyVersionId) : null;
        if (!item?.view) return false;

        const resolved = safeResolveSubGeometryViewObj(Bridge, item, type, entityId);
        if (!resolved?.targetViewObj) return false;

        const { targetViewObj, parentGroup } = resolved;
        const isBeta = Bridge.isBeta;
        assignParentLinks(targetViewObj, parentGroup, item.view, type, isBeta);

        const idStr = bodyVersionId + getSubgeoLetter(type) + entityId;
        Bridge.selectedViaInspector?.add(idStr);

        const ClickCmd = resolveClickCommandConstructor(Bridge);
        if (!ClickCmd) {
            const selected = getSelectedObject(Bridge);
            if (!selected) return false;
            if (typeof selected.add === 'function') {
                selected.add(targetViewObj);
                return true;
            }
            if (tryAddById(selected, idStr)) return true;
            const col = getSubgeoCollections(selected, type).find(c => typeof c?.add === 'function');
            if (col) { col.add(targetViewObj); return true; }
            return false;
        }

        const midPoint = directPt || parseVector3(targetViewObj.position);
        const vp = Bridge.getViewport ? Bridge.getViewport() : getActiveViewport();
        const Vector3Ctor = vp?.camera?.position?.constructor || window.THREE?.Vector3;
        const clickPoint = Vector3Ctor ? new Vector3Ctor(0, 0, 0) : { x: 0, y: 0, z: 0 };
        if (midPoint) {
            clickPoint.x = midPoint.x;
            clickPoint.y = midPoint.y;
            clickPoint.z = midPoint.z;
        }

        const interObj = {
            distance: 5.7069,
            distance2d: 3.0e-8,
            point: clickPoint,
            object: targetViewObj,
            topologyItem: targetViewObj
        };
        if (isBeta) {
            interObj.pointOnLine = clickPoint.clone ? clickPoint.clone() : clickPoint;
            interObj.distanceToPoint = 0.0;
        }

        const cmd = new ClickCmd(Bridge._editor);
        cmd.intersection = [interObj];
        cmd.modifier = append ? 1 : 0;
        cmd.option = 0;

        try {
            await Bridge._editor.executor.exec(cmd);
            return true;
        } catch (e) {
            return false;
        }
    }

    function selectBodiesDirect(Bridge, versionIds, append) {
        const selected = getSelectedObject(Bridge);
        if (!selected) return;

        if (!append) {
            selected.removeAll?.();
            Bridge.selectedViaInspector?.clear();
        }
        if (!versionIds || versionIds.length === 0) return;

        for (const vId of versionIds) {
            if (!isItemVisible(Bridge, vId)) continue;
            const item = Bridge.lookupItem ? Bridge.lookupItem(vId) : null;
            const view = item?.view;
            if (!isSelectableBodyView(view)) continue;
            const cname = view.constructor?.name || '';

            try {
                if (cname === 'Solid' && typeof selected.addSolid === 'function') selected.addSolid(view);
                else if (cname === 'Sheet' && typeof selected.addSheet === 'function') selected.addSheet(view);
                else if ((cname === 'Wire' || cname === 'Curve') && typeof selected.addCurve === 'function') selected.addCurve(view);
                else if (typeof selected.add === 'function') selected.add(view);
                else continue;
                Bridge.selectedViaInspector?.add(String(vId));
            } catch (e) {
                logDebug('WARN', 'SKIP_UNSELECTABLE_BODY', { vId, cname, error: String(e) });
            }
        }
    }

    function removeBodyDirect(Bridge, selected, vId) {
        try {
            if (typeof selected?.removeById === 'function') selected.removeById(vId);
            else if (typeof selected?.remove === 'function') selected.remove(Bridge.lookupItem(vId)?.view);
            Bridge.selectedViaInspector?.delete(String(vId));
        } catch (e) {}
    }

    function splitTargets(matchedItems) {
        const subgeoTargets = matchedItems.filter(it => it.type !== 'body');
        const subgeoBodyIds = new Set(subgeoTargets.map(tItem => tItem.bodyVersionId));
        const bodyTargets = matchedItems.filter(it => it.type === 'body' && !subgeoBodyIds.has(it.bodyVersionId));
        return { subgeoTargets, bodyTargets };
    }

    function tryRemoveByIdCandidates(selected, candidates) {
        if (!selected || typeof selected.removeById !== 'function') return false;
        let removedAny = false;
        for (const cand of candidates) {
            if (cand === undefined || cand === null || cand === '') continue;
            const before = getSelectionSize(selected);
            try {
                selected.removeById(cand);
                if (getSelectionSize(selected) < before) removedAny = true;
            } catch (e) {}
        }
        return removedAny;
    }

    function removeBodyFromSelected(Bridge, selected, vId, snapshotRawIds) {
        const candidates = new Set([String(vId), vId]);
        if (snapshotRawIds) {
            for (const raw of snapshotRawIds) {
                const str = String(raw);
                if (!/[fevc]/i.test(str) && parseBodyVersionId(str) === vId) candidates.add(str);
            }
        }
        let removed = tryRemoveByIdCandidates(selected, candidates);
        const view = Bridge.lookupItem ? Bridge.lookupItem(vId)?.view : null;
        if (view && typeof selected.remove === 'function') {
            try {
                selected.remove(view);
                removed = true;
            } catch (e) {}
        }
        if (!removed && view) {
            for (const col of [selected.solids, selected.sheets, selected.curves]) {
                if (col && typeof col.delete === 'function' && col.delete(view)) removed = true;
            }
        }
        Bridge.selectedViaInspector?.delete(String(vId));
        return removed;
    }

    function removeSubgeoFromSelected(Bridge, selected, st, snapshotRawIds) {
        const letter = getSubgeoLetter(st.type);
        const simpleId = `${st.bodyVersionId}${letter}${st.entityId}`;
        const candidates = new Set([simpleId]);
        if (st.type === 'face') candidates.add(`2:${simpleId}`);
        else if (st.type === 'edge') {
            candidates.add(`0:${simpleId}`);
            candidates.add(`7:${simpleId}`);
        } else if (st.type === 'curveCV') candidates.add(`9:${simpleId}`);
        else if (st.type === 'shellCV') candidates.add(`10:${simpleId}`);
        else candidates.add(`8:${simpleId}`);

        if (snapshotRawIds) {
            for (const raw of snapshotRawIds) {
                const str = String(raw);
                if (str === simpleId || str.endsWith(`:${simpleId}`)) candidates.add(str);
            }
        }

        let removed = tryRemoveByIdCandidates(selected, candidates);
        const item = Bridge.lookupItem ? Bridge.lookupItem(st.bodyVersionId) : null;
        const resolved = item ? safeResolveSubGeometryViewObj(Bridge, item, st.type, st.entityId) : null;
        if (resolved?.targetViewObj) {
            const target = resolved.targetViewObj;
            if (typeof selected.remove === 'function') {
                try {
                    selected.remove(target);
                    removed = true;
                } catch (e) {}
            }
            if (!removed) {
                try {
                    if (st.type === 'face' && typeof selected.removeFace === 'function') {
                        selected.removeFace(target);
                        removed = true;
                    } else if (st.type === 'edge' && typeof selected.removeEdge === 'function') {
                        selected.removeEdge(target);
                        removed = true;
                    }
                } catch (e) {}
            }
            if (!removed) {
                for (const col of getSubgeoCollections(selected, st.type)) {
                    if (col && typeof col.delete === 'function' && col.delete(target)) removed = true;
                }
            }
        }
        Bridge.selectedViaInspector?.delete(simpleId);
        return removed;
    }

    /** Restores snapshot via native addById/add and removes only matched targets via native removeById/remove. */
    async function subtractTargetsFromSnapshot(Bridge, snapshot, bodyTargets, subgeoTargets) {
        const selected = getSelectedObject(Bridge);
        if (!selected || !snapshot) return false;

        restoreSelectionSnapshot(Bridge, snapshot);
        const rawIds = snapshot.rawIds || [];

        for (const b of bodyTargets) {
            removeBodyFromSelected(Bridge, selected, b.bodyVersionId, rawIds);
        }
        for (const st of subgeoTargets) {
            removeSubgeoFromSelected(Bridge, selected, st, rawIds);
        }
        return true;
    }

    async function applyTargetsToSelection(Bridge, subgeoTargets, bodyTargets, isCtrl, shouldAbort = null) {
        const selected = getSelectedObject(Bridge);
        if (!selected) return;

        if (isCtrl) {
            if (state.initialSelectionSnapshot?.collections) {
                await subtractTargetsFromSnapshot(Bridge, state.initialSelectionSnapshot, bodyTargets, subgeoTargets, shouldAbort);
                return;
            }
            for (const b of bodyTargets) removeBodyDirect(Bridge, selected, b.bodyVersionId);
            for (const st of subgeoTargets) {
                if (shouldAbort?.()) return;
                removeSubGeometryEntity(Bridge, st.type, st.bodyVersionId, st.entityId);
            }
            return;
        }

        if (bodyTargets.length > 0) {
            selectBodiesDirect(Bridge, bodyTargets.map(b => b.bodyVersionId), true);
        }
        for (const st of subgeoTargets) {
            if (shouldAbort?.()) return;
            await selectSubGeometryEntity(Bridge, st.type, st.bodyVersionId, st.entityId, true, st.pt);
        }
    }

    async function applyRealtimeSelection(Bridge, matchedItems, modifiers) {
        if (!Bridge) return;
        const token = ++state.realtimeToken;
        const shouldAbort = () => token !== state.realtimeToken || !state.isArmed;

        state.isNativeSelectionMuted = true;
        try {
            const visibleItems = (matchedItems || []).filter(it => isItemVisible(Bridge, it.bodyVersionId));
            const { subgeoTargets, bodyTargets } = splitTargets(visibleItems);
            const snapshot = state.initialSelectionSnapshot;

            if (modifiers.isCtrl && snapshot?.collections) {
                await subtractTargetsFromSnapshot(Bridge, snapshot, bodyTargets, subgeoTargets, shouldAbort);
            } else {
                if (modifiers.isShift) restoreSelectionSnapshot(Bridge, snapshot);
                else selectBodiesDirect(Bridge, [], false);
                await applyTargetsToSelection(Bridge, subgeoTargets, bodyTargets, false, shouldAbort);
            }
            if (!shouldAbort()) notifySelectionUpdated(getEditor(Bridge), Bridge);
        } catch (e) {
            logDebug('ERROR', 'REALTIME_SELECTION_ERROR', { error: String(e) });
        } finally {
            if (token === state.realtimeToken) state.isNativeSelectionMuted = false;
        }
    }

    function cancelNativeCommitTimer() {
        if (state.nativeCommitTimer !== null) {
            clearTimeout(state.nativeCommitTimer);
            state.nativeCommitTimer = null;
        }
    }

    /** Sends a synthetic click to commit Plasticity's native selection UI state; kept cancelable until verified removable in live tests. */
    function triggerNativeSelectionCommit() {
        state.nativeCommitTimer = null;
        const canvas = getViewportCanvas(getActiveViewport());
        if (!canvas || canvas.id === CANVAS_ID) return;

        const rect = canvas.getBoundingClientRect();
        const baseInit = {
            bubbles: true,
            cancelable: true,
            composed: true,
            shiftKey: true,
            clientX: rect.left + 5,
            clientY: rect.top + 5,
            button: 0,
            pointerId: 1,
            pointerType: 'mouse',
            isPrimary: true
        };
        try {
            canvas.dispatchEvent(new PointerEvent('pointerdown', { ...baseInit, buttons: 1 }));
            canvas.dispatchEvent(new PointerEvent('pointerup', { ...baseInit, buttons: 0 }));
        } catch (e) {}
    }

    async function applyLassoSelection(Bridge, mode, matchedItems, modifiers) {
        if (!Bridge) return;
        state.realtimeToken++;
        cancelNativeCommitTimer();

        const visibleItems = (matchedItems || []).filter(item => isItemVisible(Bridge, item.bodyVersionId));
        state.isNativeSelectionMuted = true;
        try {
            const selected = getSelectedObject(Bridge);
            if (!selected) return;

            if (visibleItems.length === 0) {
                if (!modifiers.isShift && !modifiers.isCtrl) {
                    selectBodiesDirect(Bridge, [], false);
                    notifySelectionUpdated(getEditor(Bridge), Bridge);
                }
                return;
            }

            logDebug('INFO', 'APPLYING_SELECTION', {
                mode,
                itemsCount: visibleItems.length,
                shift: modifiers.isShift,
                ctrl: modifiers.isCtrl
            });

            const { subgeoTargets, bodyTargets } = splitTargets(visibleItems);
            if (modifiers.isCtrl && state.initialSelectionSnapshot?.collections) {
                await subtractTargetsFromSnapshot(Bridge, state.initialSelectionSnapshot, bodyTargets, subgeoTargets);
            } else {
                if (!modifiers.isShift) {
                    selected.removeAll?.();
                    Bridge.selectedViaInspector?.clear();
                } else if (state.initialSelectionSnapshot?.collections) {
                    restoreSelectionSnapshot(Bridge, state.initialSelectionSnapshot);
                }
                await applyTargetsToSelection(Bridge, subgeoTargets, bodyTargets, modifiers.isCtrl);
            }
            notifySelectionUpdated(getEditor(Bridge), Bridge);
            state.nativeCommitTimer = setTimeout(triggerNativeSelectionCommit, 20);
        } catch (e) {
            logDebug('ERROR', 'SELECTION_APPLY_ERROR', { error: String(e) });
        } finally {
            state.isNativeSelectionMuted = false;
        }
    }

    function buildBrushSweepSamples(prevPt, cursorPt, radius) {
        if (!prevPt) return [cursorPt];
        const dx = cursorPt.x - prevPt.x;
        const dy = cursorPt.y - prevPt.y;
        const dist = Math.hypot(dx, dy);
        const spacing = Math.max(radius * 0.5, 12);
        if (dist <= spacing) return [cursorPt];
        const steps = Math.min(6, Math.ceil(dist / spacing));
        const pts = [];
        for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            pts.push({ x: prevPt.x + dx * t, y: prevPt.y + dy * t });
        }
        return pts;
    }

    async function executeBrushStroke(cursorPt) {
        const Bridge = window.PCMC_Editor;
        if (!Bridge || !state.brushSelectedSet) return;

        const sweepPts = buildBrushSweepSamples(state.brushLastSamplePt, cursorPt, state.brushRadius);
        state.brushLastSamplePt = cursorPt;
        const hitResults = executeMultiCircleHitTest(Bridge, sweepPts, state.brushRadius, getEffectiveBrushContains(), getViewportDimensions());
        if (!hitResults || hitResults.matchedItems.length === 0) return;

        const batchKeys = [];
        const newItems = [];
        for (const item of hitResults.matchedItems) {
            const key = item.type === 'body' ? String(item.bodyVersionId) : `${item.bodyVersionId}_${item.type}_${item.entityId}`;
            if (state.brushSelectedSet.has(key)) continue;
            state.brushSelectedSet.add(key);
            batchKeys.push(key);
            newItems.push(item);
        }
        if (newItems.length === 0) return;

        state.isNativeSelectionMuted = true;
        try {
            if (state.isCtrlPressed && state.initialSelectionSnapshot?.collections) {
                if (!state.brushAccumulatedTargets) state.brushAccumulatedTargets = [];
                state.brushAccumulatedTargets.push(...newItems);
                const { subgeoTargets, bodyTargets } = splitTargets(state.brushAccumulatedTargets);
                await subtractTargetsFromSnapshot(Bridge, state.initialSelectionSnapshot, bodyTargets, subgeoTargets);
            } else {
                const { subgeoTargets, bodyTargets } = splitTargets(newItems);
                await applyTargetsToSelection(Bridge, subgeoTargets, bodyTargets, state.isCtrlPressed);
            }
            notifySelectionUpdated(getEditor(Bridge), Bridge);
        } catch (e) {
            // Roll back failed keys so subsequent brush ticks can retry instead of permanently skipping them.
            for (const key of batchKeys) state.brushSelectedSet?.delete(key);
            logDebug('ERROR', 'BRUSH_STROKE_ERROR', { error: String(e) });
        } finally {
            state.isNativeSelectionMuted = false;
        }
    }

    /* ── Native Selection Logger ── */

    function detachNativeSelectionLogger() {
        if (state.nativeLoggerTimer !== null) {
            clearTimeout(state.nativeLoggerTimer);
            state.nativeLoggerTimer = null;
        }
        if (state.loggerSignal && state.loggerHandler && typeof state.loggerSignal.remove === 'function') {
            try { state.loggerSignal.remove(state.loggerHandler); } catch (e) {}
        }
        state.loggerSignal = null;
        state.loggerHandler = null;
    }

    function setupNativeSelectionLogger() {
        if (!DEBUG_LOGGING) return;
        let attempts = 0;
        const tryAttach = () => {
            state.nativeLoggerTimer = null;
            attempts++;
            const Bridge = window.PCMC_Editor;
            const signals = getEditor(Bridge)?.signals;
            const sig = signals?.selectionDelta || signals?.selectionChanged;

            if (sig && typeof sig.add === 'function') {
                const onSelection = () => {
                    if (state.isNativeSelectionMuted) return;
                    try {
                        const selectedIds = Bridge?.getSelectedIds ? Bridge.getSelectedIds() : [];
                        if (selectedIds.length > 0) logDebug('INFO', 'VIEWPORT_SELECTION_CHANGED', { count: selectedIds.length });
                    } catch (e) {}
                };
                sig.add(onSelection);
                state.loggerSignal = sig;
                state.loggerHandler = onSelection;
                return;
            }
            if (attempts < LOGGER_MAX_ATTEMPTS) {
                state.nativeLoggerTimer = setTimeout(tryAttach, LOGGER_RETRY_MS);
            }
        };
        tryAttach();
    }

    /* ── Pointer & Keyboard Pipeline ── */

    function syncModifiersFromEvent(e) {
        state.isShiftPressed = !!e.shiftKey;
        state.isCtrlPressed = !!(e.ctrlKey || e.metaKey);
        state.isAltInverted = !!e.altKey;
    }

    function resolveBaseContains(toolMode = state.toolMode) {
        const mode = getToolSettings(toolMode).defaultMode;
        if (mode === 'contains') return true;
        return false;
    }

    function computeContainsMode(baseContains) {
        return state.isAltInverted ? !baseContains : baseContains;
    }

    function updateDirectionLock(curX, refX) {
        const cfg = getToolSettings();
        if (cfg.defaultMode !== 'auto') {
            state.baseContainsMode = (cfg.defaultMode === 'contains');
            state.isDirectionLocked = true;
            state.isContainsMode = computeContainsMode(state.baseContainsMode);
            return;
        }
        if (state.isDirectionLocked) return;
        const threshold = clampNumber(cfg.directionThreshold, 2, 20, STYLES.directionLockThreshold);
        const dx = curX - refX;
        if (Math.abs(dx) < threshold) return;
        state.baseContainsMode = (dx > 0);
        state.isDirectionLocked = true;
        state.isContainsMode = computeContainsMode(state.baseContainsMode);
    }

    function clearStrokeCaches() {
        state.strokeBodyPtsCache.clear();
        state.strokeBodyDataCache.clear();
        state.strokeEdgePtsCache.clear();
        state.strokeFaceCache.clear();
        state.strokeCoarseBboxCache.clear();
        state.strokeBodyProjCache.clear();
        state.strokeEdgeProjCache.clear();
        state.strokeFaceProjCache.clear();
        state.strokeVersionIds = null;
        state.strokeProjKey = '';
    }

    function beginStrokeSnapshot(Bridge) {
        clearStrokeCaches();
        state.initialSelectionSnapshot = captureInitialSelectionSnapshot(Bridge);
        state.lastRealtimeHitTime = 0;
    }

    function handlePointerDown(e) {
        if (!state.isArmed || e.button !== 0) return;
        const tag = (e.target?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select'
            || e.target?.closest?.(`#pcmc-mod-panel, .pcmc-mod-panel, command-dialog, #${WINDOW_ID}`)) {
            return;
        }

        e.preventDefault();
        e.stopPropagation();
        syncModifiersFromEvent(e);

        if (state.canvas) {
            state.canvas.style.display = 'block';
            state.canvas.style.pointerEvents = 'none';
        }

        const pt = { x: e.clientX, y: e.clientY };
        const Bridge = window.PCMC_Editor;
        const cfg = getToolSettings();

        if (state.toolMode === 'polypen') {
            if (state.points.length === 0) {
                state.startPoint = pt;
                beginStrokeSnapshot(Bridge);
                state.baseContainsMode = resolveBaseContains('polypen');
                state.isDirectionLocked = cfg.defaultMode !== 'auto';
                state.isContainsMode = computeContainsMode(state.baseContainsMode);
            } else if (state.points.length === 1) {
                updateDirectionLock(pt.x, state.points[0].x);
            }
            state.points.push(pt);
            state.polypenRubberPt = null;
            drawPolypen();
            logDebug('INFO', 'POLYPEN_VERTEX_ADDED', { idx: state.points.length, x: pt.x, y: pt.y });
            return;
        }

        state.isDrawing = true;
        state.isDirectionLocked = cfg.defaultMode !== 'auto';
        state.startPoint = pt;
        beginStrokeSnapshot(Bridge);

        if (state.toolMode === 'brush') {
            state.isContainsMode = getEffectiveBrushContains();
            state.brushPath = [pt];
            state.brushSelectedSet = new Set();
            state.brushAccumulatedTargets = [];
            state.brushLastSamplePt = null;
            state.brushCursor = pt;
            drawBrush(pt.x, pt.y);
            executeBrushStroke(pt);
        } else if (state.toolMode === 'circle') {
            state.circleCenter = pt;
            state.circleRadius = 0;
            state.baseContainsMode = resolveBaseContains('circle');
            state.isContainsMode = computeContainsMode(state.baseContainsMode);
            drawSelectionCircle();
        } else {
            state.points = [pt];
            state.baseContainsMode = resolveBaseContains('lasso');
            state.isContainsMode = computeContainsMode(state.baseContainsMode);
            drawLasso();
        }
        logDebug('INFO', 'STROKE_STARTED', { tool: state.toolMode, x: pt.x, y: pt.y });
    }

    function runRealtimeLassoHitTest(Bridge, poly, dims) {
        if (!getToolSettings().realtimePreview) return;
        const bbox = computePolygonBoundingBox(poly);
        const hitResults = executeLassoHitTest(Bridge, poly, bbox, state.isContainsMode, dims);
        if (hitResults) {
            applyRealtimeSelection(Bridge, hitResults.matchedItems, { isShift: state.isShiftPressed, isCtrl: state.isCtrlPressed });
        }
    }

    function handlePointerMove(e) {
        if (!state.isArmed) return;
        const curX = e.clientX;
        const curY = e.clientY;
        const now = performance.now();
        const dims = getViewportDimensions();
        const Bridge = window.PCMC_Editor;
        const cfg = getToolSettings();

        if (state.toolMode === 'brush') {
            state.brushCursor = { x: curX, y: curY };
            state.isContainsMode = getEffectiveBrushContains();
            if (state.canvas && state.canvas.style.display !== 'block') state.canvas.style.display = 'block';
            if (!state.isDrawing) {
                if (e.target?.closest?.(`#${WINDOW_ID}`)) return clearCanvas();
                return drawBrush(curX, curY);
            }

            e.preventDefault();
            e.stopPropagation();
            syncModifiersFromEvent(e);
            state.brushPath.push({ x: curX, y: curY });
            drawBrush(curX, curY);
            if (now - state.brushLastHitTime >= BRUSH_DEFAULTS.hitThrottleMs) {
                state.brushLastHitTime = now;
                executeBrushStroke({ x: curX, y: curY });
            }
            return;
        }

        if (state.toolMode === 'polypen') {
            if (state.points.length === 0) return;
            e.preventDefault();
            e.stopPropagation();
            syncModifiersFromEvent(e);
            state.polypenRubberPt = { x: curX, y: curY };
            drawPolypen();
            if (cfg.realtimePreview && state.points.length >= 2 && (now - state.lastRealtimeHitTime >= POLYPEN_THROTTLE_MS)) {
                state.lastRealtimeHitTime = now;
                runRealtimeLassoHitTest(Bridge, [...state.points, { x: curX, y: curY }], dims);
            }
            return;
        }

        if (!state.isDrawing) return;
        e.preventDefault();
        e.stopPropagation();
        syncModifiersFromEvent(e);

        if (state.toolMode === 'circle') {
            const dx = curX - state.circleCenter.x;
            const dy = curY - state.circleCenter.y;
            state.circleRadius = Math.sqrt(dx * dx + dy * dy);
            updateDirectionLock(curX, state.circleCenter.x);
            drawSelectionCircle();
            if (cfg.realtimePreview && state.circleRadius >= MIN_CIRCLE_RADIUS && (now - state.lastRealtimeHitTime >= REALTIME_THROTTLE_MS)) {
                state.lastRealtimeHitTime = now;
                const hit = executeCircleHitTest(Bridge, state.circleCenter, state.circleRadius, state.isContainsMode, dims);
                if (hit) applyRealtimeSelection(Bridge, hit.matchedItems, { isShift: state.isShiftPressed, isCtrl: state.isCtrlPressed });
            }
            return;
        }

        if (state.startPoint) updateDirectionLock(curX, state.startPoint.x);
        const lastPt = state.points[state.points.length - 1];
        const dx = curX - lastPt.x;
        const dy = curY - lastPt.y;
        if ((dx * dx + dy * dy) < STYLES.minDistanceSq) return;

        state.points.push({ x: curX, y: curY });
        drawLasso();
        if (cfg.realtimePreview && state.points.length >= 3 && (now - state.lastRealtimeHitTime >= REALTIME_THROTTLE_MS)) {
            state.lastRealtimeHitTime = now;
            runRealtimeLassoHitTest(Bridge, state.points, dims);
        }
    }

    function shouldKeepToolOpen(toolMode = state.toolMode) {
        return getToolSettings(toolMode).keepOpen || state.isShiftPressed || state.isCtrlPressed;
    }

    function finishStrokeAfterCommit() {
        if (shouldKeepToolOpen()) {
            resetStrokeKeepArmed();
            return;
        }
        disarmLasso();
    }

    async function handlePointerUp(e) {
        if (!state.isArmed || state.toolMode === 'polypen' || !state.isDrawing) return;
        e.preventDefault();
        e.stopPropagation();
        syncModifiersFromEvent(e);

        try {
            state.isDrawing = false;
            const dims = getViewportDimensions();
            const Bridge = window.PCMC_Editor;
            const modifiers = { isShift: state.isShiftPressed, isCtrl: state.isCtrlPressed };

            if (state.toolMode === 'circle') {
                if (state.circleRadius >= MIN_CIRCLE_RADIUS) {
                    const hit = executeCircleHitTest(Bridge, state.circleCenter, state.circleRadius, state.isContainsMode, dims);
                    await applyLassoSelection(Bridge, hit.mode, hit.matchedItems, modifiers);
                }
            } else if (state.toolMode === 'brush') {
                logDebug('INFO', 'BRUSH_FINISHED', { selected: state.brushSelectedSet?.size || 0 });
                notifySelectionUpdated(getEditor(Bridge), Bridge);
            } else if (state.points.length >= 3) {
                const bbox = computePolygonBoundingBox(state.points);
                const hit = executeLassoHitTest(Bridge, state.points, bbox, state.isContainsMode, dims);
                await applyLassoSelection(Bridge, hit.mode, hit.matchedItems, modifiers);
            }
        } catch (err) {
            logDebug('ERROR', 'POINTER_UP_ERROR', { error: String(err) });
        } finally {
            finishStrokeAfterCommit();
        }
    }

    async function commitPolypen() {
        const pts = state.points;
        if (pts.length < 3) {
            if (shouldKeepToolOpen('polypen')) {
                resetStrokeKeepArmed();
                return;
            }
            cancelLasso('Polypen needs >= 3 vertices');
            return;
        }
        const Bridge = window.PCMC_Editor;
        const bbox = computePolygonBoundingBox(pts);
        const hit = executeLassoHitTest(Bridge, pts, bbox, state.isContainsMode, getViewportDimensions());
        logDebug('INFO', 'POLYPEN_COMMITTED', { vertices: pts.length, matched: hit.matchedItems.length });
        await applyLassoSelection(Bridge, hit.mode, hit.matchedItems, { isShift: state.isShiftPressed, isCtrl: state.isCtrlPressed });
        finishStrokeAfterCommit();
    }

    function applyAltState(isAltDown) {
        state.isAltInverted = isAltDown;
        if (state.toolMode === 'brush') {
            state.isContainsMode = getEffectiveBrushContains();
        } else {
            const base = state.isDirectionLocked ? state.baseContainsMode : resolveBaseContains();
            state.isContainsMode = computeContainsMode(base);
        }
        redrawActiveTool();
    }

    function handleGlobalKeyDown(e) {
        if (!state.isArmed) return;

        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            cancelLasso('Escape key pressed');
            return;
        }
        if (e.key === 'Enter' && state.toolMode === 'polypen') {
            e.preventDefault();
            e.stopPropagation();
            commitPolypen();
            return;
        }
        if (e.key === 'Alt' && !e.repeat) applyAltState(true);
        if (e.key === 'Shift') state.isShiftPressed = true;
        if (e.key === 'Control' || e.key === 'Meta') state.isCtrlPressed = true;
    }

    function handleGlobalKeyUp(e) {
        if (!state.isArmed) return;
        if (e.key === 'Alt') applyAltState(false);
        if (e.key === 'Shift') state.isShiftPressed = false;
        if (e.key === 'Control' || e.key === 'Meta') state.isCtrlPressed = false;
    }

    function handleWindowBlur() {
        if (!state.isArmed) return;
        state.isShiftPressed = false;
        state.isCtrlPressed = false;
        if (state.isAltInverted) applyAltState(false);
    }

    function handleDblClick(e) {
        if (!state.isArmed || state.toolMode !== 'polypen') return;
        if (e.target?.closest?.(`#${WINDOW_ID}`)) return;
        e.preventDefault();
        e.stopPropagation();
        commitPolypen();
    }

    function handleWheel(e) {
        if (!state.isArmed || state.toolMode !== 'brush') return;
        if (e.target?.closest?.(`#${WINDOW_ID}`)) return;
        e.preventDefault();
        e.stopPropagation();
        const delta = e.deltaY < 0 ? BRUSH_DEFAULTS.radiusStep : -BRUSH_DEFAULTS.radiusStep;
        state.brushRadius = clampNumber(state.brushRadius + delta, BRUSH_DEFAULTS.minRadius, BRUSH_DEFAULTS.maxRadius, BRUSH_DEFAULTS.defaultRadius);
        updateToolSetting('brush', 'brushRadius', state.brushRadius);
        syncBrushRadiusInputs();
        if (state.brushCursor) drawBrush(state.brushCursor.x, state.brushCursor.y);
    }

    /* ── Per-Tool Dialog Window (PCMC_EdgesSelector template) ── */

    function buildModeButtonHtml(value, label, isActive, isFirst, isLast) {
        const rounding = `${isFirst ? '!rounded-l' : ''} ${isLast ? '!rounded-r' : ''}`;
        const activeCls = isActive ? 'bg-black-200-alpha text-black-300 font-semibold' : 'text-black-400-alpha';
        return `<div class="group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0">
            <button tabindex="-1" type="button" data-mode="${escapeHtml(value)}" class="pcmc-lasso-mode-btn relative flex w-full items-center justify-center transition-colors duration-[60ms] h-6 py-0.5 !rounded-none px-0.5 text-xs ${rounding} ${activeCls}"><span>${escapeHtml(label)}</span></button>
        </div>`;
    }

    function buildModeSelectorHtml(toolMode, cfg) {
        const options = toolMode === 'brush'
            ? [['crossing', t('mode_crossing')], ['contains', t('mode_contains')]]
            : [['auto', t('mode_auto')], ['contains', t('mode_contains')], ['crossing', t('mode_crossing')]];
        const buttons = options.map(([val, lbl], idx) =>
            buildModeButtonHtml(val, lbl, cfg.defaultMode === val, idx === 0, idx === options.length - 1)
        ).join('');
        return `<div class="flex flex-col gap-1">
            <span class="text-xs text-black-300">${escapeHtml(t('lbl_default_mode'))}</span>
            <div class="flex bg-black-50-alpha rounded p-0 gap-0 w-full px-0">${buttons}</div>
        </div>`;
    }

    function buildToggleRowHtml(cls, label, checked) {
        return `<div class="flex items-center gap-1.5 px-0.5 w-full">
            <label class="inline-flex items-center w-full cursor-pointer justify-between gap-2">
                <span class="text-xs text-black-400 select-none font-medium">${escapeHtml(label)}</span>
                <input type="checkbox" class="${cls} sr-only peer" tabindex="-1" ${checked ? 'checked' : ''}>
                <div class="relative w-8 h-4 rounded-full bg-black-100-alpha peer min-w-8 after:absolute after:start-[2px] after:top-[2px] after:h-3 after:w-3 after:rounded-full after:bg-white after:transition-transform after:content-[''] peer-checked:bg-accent-600 peer-checked:after:translate-x-4 peer-checked:after:border-white"></div>
            </label>
        </div>`;
    }

    function buildNumericSettingHtml(cls, label, value, min, max, step) {
        return `<div class="flex items-center justify-between gap-2">
            <span class="text-xs text-black-300">${escapeHtml(label)}</span>
            <input type="number" class="${cls} hover:bg-black-100-alpha bg-black-50-alpha px-1.5 py-0.5 text-center text-xs font-medium text-black-300 focus-visible:bg-black-800-alpha focus-visible:outline-none w-16 h-6 rounded" min="${min}" max="${max}" step="${step}" value="${escapeHtml(value)}">
        </div>`;
    }

    function buildExtraSettingsHtml(toolMode, cfg) {
        const rows = [];
        if (toolMode === 'brush') {
            rows.push(`<div class="flex flex-col gap-1">
                <div class="flex items-center justify-between gap-2">
                    <span class="text-xs text-black-300">${escapeHtml(t('lbl_brush_radius'))}</span>
                    <input type="number" class="pcmc-lasso-brush-num hover:bg-black-100-alpha bg-black-50-alpha px-1.5 py-0.5 text-center text-xs font-medium text-black-300 focus-visible:bg-black-800-alpha focus-visible:outline-none w-14 h-6 rounded" min="${BRUSH_DEFAULTS.minRadius}" max="${BRUSH_DEFAULTS.maxRadius}" step="1" value="${escapeHtml(cfg.brushRadius)}">
                </div>
                <input type="range" class="pcmc-lasso-brush-range w-full h-1.5 cursor-pointer accent-accent-600" min="${BRUSH_DEFAULTS.minRadius}" max="${BRUSH_DEFAULTS.maxRadius}" step="1" value="${escapeHtml(cfg.brushRadius)}">
            </div>`);
        }
        if (toolMode === 'lasso' || toolMode === 'polypen') {
            rows.push(buildNumericSettingHtml('pcmc-lasso-simplify-input', t('lbl_simplify'), cfg.simplifyTolerance, 0.5, 8.0, 0.5));
        }
        if (toolMode === 'lasso' || toolMode === 'polypen' || toolMode === 'circle') {
            rows.push(buildNumericSettingHtml('pcmc-lasso-dir-input', t('lbl_dir_threshold'), cfg.directionThreshold, 2, 20, 1));
        }
        return rows.join('');
    }

    const HINT_ARROWS = {
        right: '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10"/><path d="m9 4 4 4-4 4"/></svg>',
        left: '<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 8H3"/><path d="m7 4-4 4 4 4"/></svg>'
    };

    function getMiniToolIconHtml(toolMode) {
        const raw = TOOL_ICONS[toolMode] || '';
        return raw.replace(/width="24"\s+height="24"/, 'width="12" height="12"');
    }

    function buildKeyBadgeHtml(label) {
        return `<kbd class="bg-black-100-alpha rounded text-black-300" style="display:inline-flex;align-items:center;justify-content:center;min-width:34px;padding:1px 5px;font-size:10px;line-height:14px;font-weight:600;font-family:inherit;white-space:nowrap;">${escapeHtml(label)}</kbd>`;
    }

    function buildHoldPillHtml() {
        return `<span style="margin-left:auto;padding:1px 5px;border-radius:999px;font-size:9px;line-height:12px;font-weight:600;letter-spacing:0.02em;background:rgba(138,141,229,0.16);color:#a5b4fc;white-space:nowrap;">${escapeHtml(t('pill_hold'))}</span>`;
    }

    function buildHintRowHtml(keys, desc, showHoldPill = false) {
        const badges = keys.map(k => buildKeyBadgeHtml(k)).join('<span style="font-size:9px;opacity:0.55;margin:0 1px;">/</span>');
        return `<div style="display:flex;align-items:center;gap:6px;min-height:18px;">
            <span style="display:inline-flex;align-items:center;flex-shrink:0;">${badges}</span>
            <span class="text-black-400" style="font-size:11px;line-height:14px;">${escapeHtml(desc)}</span>
            ${showHoldPill ? buildHoldPillHtml() : ''}
        </div>`;
    }

    function buildDirectionCardHtml(dir, title, desc, color, bg) {
        return `<div style="flex:1;min-width:0;border-radius:6px;padding:5px 6px;background:${bg};border:1px solid ${color}33;display:flex;flex-direction:column;gap:2px;">
            <div style="display:flex;align-items:center;gap:4px;color:${color};font-size:10px;font-weight:600;line-height:12px;">
                ${HINT_ARROWS[dir]}
                <span>${escapeHtml(title)}</span>
            </div>
            <span class="text-black-400" style="font-size:10px;line-height:12px;">${escapeHtml(desc)}</span>
        </div>`;
    }

    function buildHintsPanelHtml(toolMode) {
        const rows = [];
        const hasDirectionLegend = toolMode !== 'brush';
        const legend = hasDirectionLegend
            ? `<div style="display:flex;gap:5px;">
                ${buildDirectionCardHtml('right', 'Window', t('leg_window_desc'), STYLES.contains.stroke, STYLES.contains.fill)}
                ${buildDirectionCardHtml('left', 'Crossing', t('leg_crossing_desc'), STYLES.intersects.stroke, STYLES.intersects.fill)}
            </div>`
            : '';

        if (toolMode === 'brush') {
            rows.push(buildHintRowHtml([t('key_lmb')], t('act_brush_paint')));
            rows.push(buildHintRowHtml([t('key_wheel')], t('act_brush_radius')));
            rows.push(buildHintRowHtml(['Alt'], t('act_alt_contains')));
        } else if (toolMode === 'polypen') {
            rows.push(buildHintRowHtml([t('key_lmb')], t('act_poly_vertex')));
            rows.push(buildHintRowHtml(['Enter', t('key_dbl')], t('act_poly_apply')));
            rows.push(buildHintRowHtml(['Alt'], t('act_alt_invert')));
        } else if (toolMode === 'circle') {
            rows.push(buildHintRowHtml([t('key_lmb')], t('act_circle_drag')));
            rows.push(buildHintRowHtml(['Alt'], t('act_alt_invert')));
        } else {
            rows.push(buildHintRowHtml(['Alt'], t('act_alt_invert')));
        }

        rows.push(buildHintRowHtml(['Shift'], t('act_shift_add'), true));
        rows.push(buildHintRowHtml(['Ctrl'], t('act_ctrl_sub'), true));

        const comboNote = toolMode === 'lasso'
            ? `<div style="margin-top:2px;padding:3px 6px;border-left:2px solid ${escapeHtml(STYLES.contains.stroke)};background:rgba(138,141,229,0.08);border-radius:0 4px 4px 0;font-size:10px;line-height:13px;" class="text-black-400">${escapeHtml(t('note_lasso_combo'))}</div>`
            : '';

        return `<div class="bg-black-50-alpha rounded" style="padding:6px;display:flex;flex-direction:column;gap:5px;">
            ${legend}
            <div style="display:flex;flex-direction:column;gap:3px;">${rows.join('')}</div>
            ${comboNote}
        </div>`;
    }

    function getToolWindowHtml(toolMode) {
        const cfg = getToolSettings(toolMode);
        const accent = TOOL_COLORS[toolMode].accent;
        const okLabel = toolMode === 'polypen' ? t('btn_apply') : t('btn_done');

        return `<div class="max-h-[70vh] flex flex-col overflow-hidden">
            <div class="group rounded-lg bg-black-800-alpha p-2 contain-style transition-all w-command-dialog flex flex-col min-h-0" style="min-width:264px;">
                <div class="flex h-4 items-center justify-between rounded-lg bg-transparent text-black-500">
                    <span class="select-none text-overline text-black-400 line-clamp-1">
                        <div class="flex items-center gap-1.5">
                            <span style="display:inline-flex;align-items:center;color:${escapeHtml(accent)};">${getMiniToolIconHtml(toolMode)}</span>
                            <span>${escapeHtml(t(`btn_${toolMode}`))}</span>
                        </div>
                    </span>
                    <button tabindex="-1" type="button" class="pcmc-collapse-btn inline-flex shrink-0 items-center justify-center rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 h-6 w-auto">
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" style="transition: transform 75ms ease-in-out;">
                            <path d="M8 11.0508C7.75977 11.0508 7.56055 10.957 7.36719 10.7695L2.96094 6.25781C2.81445 6.10547 2.73242 5.92383 2.73242 5.70703C2.73242 5.26758 3.08398 4.91016 3.51758 4.91016C3.74023 4.91016 3.93945 5.00391 4.09766 5.16211L8.00586 9.16992L11.9023 5.16211C12.0605 5.00391 12.2656 4.91016 12.4766 4.91016C12.916 4.91016 13.2676 5.26758 13.2676 5.70703C13.2676 5.92383 13.1914 6.10547 13.0391 6.25781L8.63281 10.7637C8.44531 10.957 8.24023 11.0508 8 11.0508Z" fill="currentColor"></path>
                        </svg>
                    </button>
                </div>
                <div class="pcmc-content-wrap flex min-h-0 flex-col transition-[max-height] ease-in-out max-h-[100vh] overflow-visible" style="transition-duration: 75ms;">
                    <div class="pt-2 text-black-400 flex flex-col gap-2 min-h-0">
                        <div class="flex flex-col gap-1">
                            <span class="text-overline text-black-500">${escapeHtml(t('lbl_hints'))}</span>
                            ${buildHintsPanelHtml(toolMode)}
                        </div>
                        <div class="h-px w-full bg-black-100-alpha"></div>
                        <div class="flex flex-col gap-2">
                            <span class="text-overline text-black-500">${escapeHtml(t('lbl_settings'))}</span>
                            ${buildModeSelectorHtml(toolMode, cfg)}
                            ${buildExtraSettingsHtml(toolMode, cfg)}
                            ${buildToggleRowHtml('pcmc-lasso-realtime-toggle', t('lbl_realtime'), cfg.realtimePreview)}
                            ${buildToggleRowHtml('pcmc-lasso-backface-toggle', t('lbl_ignore_backfaces'), cfg.ignoreBackfaces)}
                            ${buildToggleRowHtml('pcmc-lasso-keepopen-toggle', t('lbl_keep_open'), cfg.keepOpen)}
                        </div>
                        <div class="h-px w-full bg-black-100-alpha my-0.5"></div>
                        <div class="flex gap-1 justify-between items-center">
                            <button tabindex="-1" type="button" class="pcmc-cancel-button inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 h-6 w-auto">
                                <div class="bg-black-100-alpha min-w-5 inline-flex h-4 shrink-0 justify-center items-center gap-0.5 rounded p-1 text-black-400 align-baseline">Esc</div>
                                <span>${escapeHtml(t('btn_cancel'))}</span>
                            </button>
                            <button tabindex="-1" type="button" class="pcmc-ok-button inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 h-6 w-auto">
                                <span>${escapeHtml(okLabel)}</span>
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
        </div>`;
    }

    function syncBrushRadiusInputs() {
        const win = document.getElementById(WINDOW_ID);
        if (!win) return;
        const num = win.querySelector('.pcmc-lasso-brush-num');
        const range = win.querySelector('.pcmc-lasso-brush-range');
        if (num) num.value = String(state.brushRadius);
        if (range) range.value = String(state.brushRadius);
    }

    function updateModeButtonsUI(win, activeMode) {
        win.querySelectorAll('.pcmc-lasso-mode-btn').forEach(btn => {
            const isActive = btn.getAttribute('data-mode') === activeMode;
            btn.classList.toggle('bg-black-200-alpha', isActive);
            btn.classList.toggle('text-black-300', isActive);
            btn.classList.toggle('font-semibold', isActive);
            btn.classList.toggle('text-black-400-alpha', !isActive);
        });
    }

    function bindInputHotkeysGuard(el) {
        if (el && window.PCMC_UI && typeof window.PCMC_UI.preventGlobalHotkeys === 'function') {
            window.PCMC_UI.preventGlobalHotkeys(el);
        }
    }

    function bindToolWindowControls(win, toolMode) {
        const collapseBtn = win.querySelector('.pcmc-collapse-btn');
        const contentWrap = win.querySelector('.pcmc-content-wrap');
        if (collapseBtn && contentWrap) {
            collapseBtn.onclick = (e) => {
                e.stopPropagation();
                const collapsed = contentWrap.classList.toggle('hidden');
                const svg = collapseBtn.querySelector('svg');
                if (svg) svg.style.transform = collapsed ? 'rotate(180deg)' : 'rotate(0deg)';
            };
        }

        win.querySelectorAll('.pcmc-lasso-mode-btn').forEach(btn => {
            btn.onclick = (e) => {
                e.stopPropagation();
                const nextMode = btn.getAttribute('data-mode');
                const updated = updateToolSetting(toolMode, 'defaultMode', nextMode);
                updateModeButtonsUI(win, updated.defaultMode);
                if (state.toolMode === 'brush') state.isContainsMode = getEffectiveBrushContains();
                else if (!state.isDrawing) {
                    state.baseContainsMode = resolveBaseContains(toolMode);
                    state.isDirectionLocked = updated.defaultMode !== 'auto';
                    state.isContainsMode = computeContainsMode(state.baseContainsMode);
                }
                redrawActiveTool();
            };
        });

        const realtimeToggle = win.querySelector('.pcmc-lasso-realtime-toggle');
        if (realtimeToggle) {
            realtimeToggle.onchange = () => updateToolSetting(toolMode, 'realtimePreview', !!realtimeToggle.checked);
        }

        const backfaceToggle = win.querySelector('.pcmc-lasso-backface-toggle');
        if (backfaceToggle) {
            backfaceToggle.onchange = () => updateToolSetting(toolMode, 'ignoreBackfaces', !!backfaceToggle.checked);
        }

        const keepOpenToggle = win.querySelector('.pcmc-lasso-keepopen-toggle');
        if (keepOpenToggle) {
            keepOpenToggle.onchange = () => updateToolSetting(toolMode, 'keepOpen', !!keepOpenToggle.checked);
        }

        const brushNum = win.querySelector('.pcmc-lasso-brush-num');
        const brushRange = win.querySelector('.pcmc-lasso-brush-range');
        const applyRadius = (raw) => {
            const next = clampNumber(raw, BRUSH_DEFAULTS.minRadius, BRUSH_DEFAULTS.maxRadius, BRUSH_DEFAULTS.defaultRadius);
            state.brushRadius = next;
            updateToolSetting('brush', 'brushRadius', next);
            syncBrushRadiusInputs();
            if (state.brushCursor) drawBrush(state.brushCursor.x, state.brushCursor.y);
        };
        if (brushNum) {
            bindInputHotkeysGuard(brushNum);
            brushNum.oninput = () => applyRadius(brushNum.value);
        }
        if (brushRange) brushRange.oninput = () => applyRadius(brushRange.value);

        const simplifyInput = win.querySelector('.pcmc-lasso-simplify-input');
        if (simplifyInput) {
            bindInputHotkeysGuard(simplifyInput);
            simplifyInput.onchange = () => {
                const updated = updateToolSetting(toolMode, 'simplifyTolerance', simplifyInput.value);
                simplifyInput.value = String(updated.simplifyTolerance);
            };
        }

        const dirInput = win.querySelector('.pcmc-lasso-dir-input');
        if (dirInput) {
            bindInputHotkeysGuard(dirInput);
            dirInput.onchange = () => {
                const updated = updateToolSetting(toolMode, 'directionThreshold', dirInput.value);
                dirInput.value = String(updated.directionThreshold);
            };
        }

        const cancelBtn = win.querySelector('.pcmc-cancel-button');
        if (cancelBtn) cancelBtn.onclick = (e) => { e.stopPropagation(); cancelLasso('Dialog close button'); };

        const okBtn = win.querySelector('.pcmc-ok-button');
        if (okBtn) {
            okBtn.onclick = (e) => {
                e.stopPropagation();
                if (toolMode === 'polypen' && state.points.length >= 3) commitPolypen();
                else disarmLasso();
            };
        }
    }

    function openToolWindow(toolMode) {
        closeToolWindow();
        const win = document.createElement('pcmc-lasso-tool-log');
        win.id = WINDOW_ID;
        win.className = 'transition-all max-w-96 absolute bottom-standard left-[calc(theme(spacing.8)+2*theme(spacing.standard))] z-viewport-overlay';
        win.style.zIndex = '999999';
        win.innerHTML = getToolWindowHtml(toolMode);
        document.body.appendChild(win);
        bindToolWindowControls(win, toolMode);
    }

    function closeToolWindow() {
        const existing = document.getElementById(WINDOW_ID);
        if (existing) existing.remove();
    }

    /* ── Lifecycle ── */

    function resetTransientState() {
        state.isDrawing = false;
        state.points = [];
        state.isContainsMode = false;
        state.isDirectionLocked = false;
        state.baseContainsMode = false;
        state.startPoint = null;
        state.isAltInverted = false;
        state.isShiftPressed = false;
        state.isCtrlPressed = false;
        state.circleCenter = null;
        state.circleRadius = 0;
        state.polypenRubberPt = null;
        state.brushPath = [];
        state.brushSelectedSet = null;
        state.brushAccumulatedTargets = null;
        state.brushLastSamplePt = null;
        state.brushCursor = null;
        state.initialSelectionSnapshot = null;
        state.lastRealtimeHitTime = 0;
        clearStrokeCaches();
    }

    function resetStrokeKeepArmed() {
        const cursor = state.brushCursor;
        state.isDrawing = false;
        state.points = [];
        state.circleCenter = null;
        state.circleRadius = 0;
        state.polypenRubberPt = null;
        state.brushPath = [];
        state.brushSelectedSet = null;
        state.brushAccumulatedTargets = null;
        state.brushLastSamplePt = null;
        state.initialSelectionSnapshot = null;
        state.lastRealtimeHitTime = 0;
        clearStrokeCaches();
        state.isDirectionLocked = getToolSettings().defaultMode !== 'auto';
        state.baseContainsMode = resolveBaseContains();
        state.isContainsMode = state.toolMode === 'brush'
            ? getEffectiveBrushContains()
            : computeContainsMode(state.baseContainsMode);

        clearCanvas();
        if (state.toolMode === 'brush' && cursor) {
            state.brushCursor = cursor;
            drawBrush(cursor.x, cursor.y);
        }
    }

    /** Activates one of the selection tools (lasso, brush, polypen, circle) and opens its settings dialog. */
    function armLasso(toolMode = 'lasso') {
        if (!window.PCMC_Editor) {
            notifyUser(t('err_no_editor'));
            return;
        }
        if (state.isArmed) disarmLasso();

        state.isArmed = true;
        state.toolMode = TOOL_COLORS[toolMode] ? toolMode : 'lasso';
        resetTransientState();

        if (state.toolMode === 'brush') {
            state.brushRadius = getToolSettings('brush').brushRadius;
        }

        const canvas = getOrCreateCanvas();
        resizeCanvas(canvas);
        state.canvas = canvas;
        state.ctx = canvas.getContext('2d');
        document.body.style.cursor = 'crosshair';

        document.addEventListener('pointerdown', handlePointerDown, true);
        document.addEventListener('pointermove', handlePointerMove, true);
        document.addEventListener('pointerup', handlePointerUp, true);
        document.addEventListener('dblclick', handleDblClick, true);
        window.addEventListener('wheel', handleWheel, { passive: false, capture: true });
        window.addEventListener('resize', handleResize);
        window.addEventListener('blur', handleWindowBlur);

        if (state.toolMode === 'brush') {
            state.canvas.style.display = 'block';
            state.canvas.style.pointerEvents = 'none';
        }
        openToolWindow(state.toolMode);
        updateAllButtonStates(state.toolMode);
        logDebug('INFO', 'ARMED', { toolMode: state.toolMode });
    }

    /** Deactivates the active selection tool, closes its dialog, and releases temporary listeners. */
    function disarmLasso() {
        if (!state.isArmed) return;
        state.realtimeToken++;

        document.removeEventListener('pointerdown', handlePointerDown, true);
        document.removeEventListener('pointermove', handlePointerMove, true);
        document.removeEventListener('pointerup', handlePointerUp, true);
        document.removeEventListener('dblclick', handleDblClick, true);
        window.removeEventListener('wheel', handleWheel, { capture: true });
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('blur', handleWindowBlur);

        document.body.style.cursor = '';
        clearCanvas();
        if (state.canvas) state.canvas.style.display = 'none';
        closeToolWindow();

        state.isArmed = false;
        resetTransientState();
        updateAllButtonStates(null);
        logDebug('INFO', 'DISARMED');
    }

    /** Cancels the current stroke, restores the pre-stroke selection snapshot, and disarms. */
    function cancelLasso(reason) {
        logDebug('INFO', 'CANCELLED', { reason });
        state.realtimeToken++;
        cancelNativeCommitTimer();
        const Bridge = window.PCMC_Editor;
        if (Bridge && state.initialSelectionSnapshot) {
            restoreSelectionSnapshot(Bridge, state.initialSelectionSnapshot);
            notifySelectionUpdated(getEditor(Bridge), Bridge);
        }
        clearCanvas();
        disarmLasso();
    }

    function toggleLasso(toolMode = 'lasso') {
        if (state.isArmed && state.toolMode === toolMode) disarmLasso();
        else armLasso(toolMode);
    }

    /* ── UI Buttons, Icons & Commands ── */

    function updateAllButtonStates(activeToolMode) {
        for (const [mode, btnId] of Object.entries(BUTTON_IDS)) {
            const isActive = mode === activeToolMode;
            const color = TOOL_COLORS[mode].accent;
            if (window.modPanelAPI?.setActive) {
                window.modPanelAPI.setActive(btnId, isActive, color);
            } else {
                const btn = document.getElementById(btnId);
                if (btn) btn.style.color = isActive ? color : '';
            }
        }
    }

    function createToolButton(btnId, title, svgHtml, toolMode) {
        if (document.getElementById(btnId)) return;
        const btn = document.createElement('button');
        btn.id = btnId;
        btn.title = title;
        btn.setAttribute('data-pcmc-panel-btn', 'true');
        btn.innerHTML = svgHtml;
        btn.onclick = (e) => {
            if (e) { e.stopPropagation(); e.preventDefault(); }
            toggleLasso(toolMode);
        };
        btn.style.display = 'none';
        document.body.appendChild(btn);
    }

    function createToolbarButtons() {
        createToolButton(BUTTON_IDS.lasso, t('btn_lasso'), TOOL_ICONS.lasso, 'lasso');
        createToolButton(BUTTON_IDS.brush, t('btn_brush'), TOOL_ICONS.brush, 'brush');
        createToolButton(BUTTON_IDS.polypen, t('btn_polypen'), TOOL_ICONS.polypen, 'polypen');
        createToolButton(BUTTON_IDS.circle, t('btn_circle'), TOOL_ICONS.circle, 'circle');
    }

    function registerIconsWithManager() {
        const iconMgr = window.PCMC_IconManager;
        if (!iconMgr || typeof iconMgr.registerCommandIcon !== 'function') return false;
        for (const [mode, cmdId] of Object.entries(COMMAND_IDS)) {
            iconMgr.registerCommandIcon(cmdId, TOOL_ICONS[mode]);
        }
        return true;
    }

    function registerCommands() {
        let attempts = 0;
        let cmdsRegistered = false;
        const tryRegister = () => {
            state.registerCommandsTimer = null;
            attempts++;
            const cmds = window.PCMC_Commands;
            const iconsReady = registerIconsWithManager();

            if (!cmdsRegistered && cmds && typeof cmds.registerCustomCommand === 'function') {
                for (const [mode, cmdId] of Object.entries(COMMAND_IDS)) {
                    cmds.registerCustomCommand(cmdId, () => toggleLasso(mode), {
                        type: 'action',
                        title: t(`btn_${mode}`),
                        icon: TOOL_ICONS[mode],
                        category: 'pcmc-mod'
                    });
                }
                cmdsRegistered = true;
                logDebug('INFO', 'COMMANDS_REGISTERED_IN_COMMAND_HUB', { ...COMMAND_IDS, iconsReady });
            }
            if (cmdsRegistered && iconsReady) return;
            if (attempts < REGISTER_MAX_ATTEMPTS) {
                state.registerCommandsTimer = setTimeout(tryRegister, REGISTER_RETRY_MS);
            }
        };
        tryRegister();
    }

    function cleanup() {
        disarmLasso();
        closeToolWindow();
        cancelNativeCommitTimer();
        detachNativeSelectionLogger();
        if (state.registerCommandsTimer !== null) {
            clearTimeout(state.registerCommandsTimer);
            state.registerCommandsTimer = null;
        }
        document.removeEventListener('keydown', handleGlobalKeyDown, true);
        document.removeEventListener('keyup', handleGlobalKeyUp, true);
        const canvas = document.getElementById(CANVAS_ID);
        if (canvas) canvas.remove();
        for (const btnId of Object.values(BUTTON_IDS)) {
            document.getElementById(btnId)?.remove();
        }
    }

    function initialize() {
        initLogFile();
        loadTranslations();

        document.addEventListener('keydown', handleGlobalKeyDown, true);
        document.addEventListener('keyup', handleGlobalKeyUp, true);

        createToolbarButtons();
        registerCommands();
        setupNativeSelectionLogger();

        window.__PCMC_LassoSelectionCleanup = cleanup;
        window.__PCMC_LassoSelection = {
            version: MOD_VERSION,
            getState: () => ({
                ...state,
                strokeBodyPtsCache: state.strokeBodyPtsCache.size,
                strokeBodyDataCache: state.strokeBodyDataCache.size,
                strokeEdgePtsCache: state.strokeEdgePtsCache.size,
                strokeFaceCache: state.strokeFaceCache.size,
                strokeCoarseBboxCache: state.strokeCoarseBboxCache.size,
                strokeBodyProjCache: state.strokeBodyProjCache.size,
                strokeEdgeProjCache: state.strokeEdgeProjCache.size,
                strokeFaceProjCache: state.strokeFaceProjCache.size
            }),
            getLastHitInfo: () => state.lastHitInfo || null,
            getSettings: (mode) => ({ ...getToolSettings(mode) }),
            setSetting: (mode, key, value) => ({ ...updateToolSetting(mode, key, value) }),
            arm: armLasso,
            disarm: disarmLasso,
            cancel: cancelLasso,
            setTool: (mode) => armLasso(mode),
            toggleDebug: () => {
                state.debugVisual = !state.debugVisual;
                console.log(`[PCMC] [LassoSelection] Visual Debug: ${state.debugVisual ? 'ON' : 'OFF'}`);
                return state.debugVisual;
            },
            getLogPath: () => LOG_FILE_PATH,
            readLogs: () => {
                if (!fs || !LOG_FILE_PATH) return '';
                try { return fs.readFileSync(LOG_FILE_PATH, 'utf-8'); } catch (e) { return ''; }
            }
        };

        logDebug('INFO', 'INITIALIZED', { version: MOD_VERSION });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initialize);
    } else {
        initialize();
    }
})();
