/*
 * PCMC Center Selection Bar
 * Version: 1.8.2
 * Alt+Drag moves the selection bar horizontally, Alt+DoubleClick resets it to center.
 */

(function () {
    'use strict';

    const INSTANCE_KEY = '__pcmcCenterBar';
    const STYLE_ID = 'mod-center-bar-styles';
    const LEGACY_LS_KEY = 'pcmc-center-bar-config';
    const EDGE_MARGIN_PX = 8;
    const ITEM_GAP_PX = 8;
    const RIGHT_OVERLAY_SELECTOR = ':scope > div.absolute.top-standard.right-standard';
    // Used only when the right overlay column is not found, to stay clear of it on unknown layouts.
    const RIGHT_RESERVED_FALLBACK_PX = 340;
    const DOCK_SNAP_PX = 16;
    const CTX_DOCK_OFFSET_Y_PX = 40;
    const HIDDEN_PANEL_SHIFT_PX = -10;
    const BAR_SCAN_INTERVAL_MS = 200;
    const CTX_SCAN_INTERVAL_MS = 150;
    const LAYOUT_INTERVAL_MS = 150;
    const IDLE_POLL_MS = 150;
    const NATIVE_BAR_ANCHOR = 'button[value="control-point"]';
    const NATIVE_BAR_CONTAINER = '.absolute.left-standard.top-standard';
    // Current Plasticity builds drop .plasticity-assets/.plasticity-materials on tab switch; the tab button stays mounted.
    const OUTLINER_SELECTOR = '.plasticity-outliner, .plasticity-assets, .plasticity-materials, button[value="outliner"]';
    // Fallback heuristic only: used when the native anchor button is not found.
    const EXCLUDED_BAR_LABELS = ['Asset', 'Macros', 'SHADER'];
    const LOG_STYLES = ['color: #4ade80; font-weight: bold;', 'color: white;'];

    // On hot reload the newest code must win, so the previous instance is disposed instead of skipping init.
    window[INSTANCE_KEY]?.dispose?.();

    const api = window.__plasticity_mods_api;
    const fs = api?.fs ?? null;
    const path = api?.path ?? null;
    const CONFIG_FILE = (fs && path && api.env?.storage) ? path.join(api.env.storage, 'center_bar_config.json') : null;

    const state = {
        bar: null,
        ctx: null,
        layout: null,
        layoutBar: null,
        layoutCtx: null,
        lastBarScan: 0,
        lastCtxScan: 0,
        lastLayout: 0,
        isDragging: false,
        dragStartX: 0,
        dragStartOffset: 0,
        isAltPressed: false,
        isBarHovered: false,
        lastCursorMove: false,
        rafId: 0,
        pollTimer: 0,
    };
    const writtenTransforms = new WeakMap();
    let config = { offsetX: 0 };
    let lastSavedJson = '';

    /**
     * Writes a prefixed PCMC console line.
     * @param {'log'|'warn'|'error'} level
     * @param {string} message
     * @param {...*} details
     */
    function log(level, message, ...details) {
        console[level](`%c[PCMC] %cCenter Selection Bar: ${message}`, ...LOG_STYLES, ...details);
    }

    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    const findFirst = (selector, predicate) => Array.from(document.querySelectorAll(selector)).find(predicate) ?? null;

    // ---------- Config ----------

    /**
     * Normalizes raw config data so invalid values never reach CSS.
     * @param {*} raw
     * @returns {{offsetX: number}}
     */
    function sanitizeConfig(raw) {
        const offsetX = Number(raw?.offsetX);
        return { offsetX: Number.isFinite(offsetX) ? offsetX : 0 };
    }

    /**
     * Persists config to the JSON file, skipping the write when nothing changed.
     * @returns {boolean} true when the file holds the current config.
     */
    function saveConfig() {
        if (!CONFIG_FILE) return false;
        const json = JSON.stringify(config, null, 2);
        if (json === lastSavedJson) return true;
        try {
            fs.writeFileSync(CONFIG_FILE, json);
            lastSavedJson = json;
            return true;
        } catch (e) {
            log('error', 'failed to save config.', e);
            return false;
        }
    }

    /**
     * Reads the config file.
     * @returns {*} Parsed JSON or null when the file is absent.
     */
    function readConfigFile() {
        if (!CONFIG_FILE || !fs.existsSync(CONFIG_FILE)) return null;
        const text = fs.readFileSync(CONFIG_FILE, 'utf-8');
        lastSavedJson = text;
        return JSON.parse(text);
    }

    /**
     * Moves legacy localStorage config into the file.
     * The legacy key is dropped only after a successful write, so the single copy is never lost.
     */
    function migrateFromLocalStorage() {
        const legacy = localStorage.getItem(LEGACY_LS_KEY);
        if (!legacy) return;
        config = sanitizeConfig(JSON.parse(legacy));
        if (saveConfig()) localStorage.removeItem(LEGACY_LS_KEY);
    }

    /**
     * Loads config from file, falling back to legacy localStorage.
     */
    function loadConfig() {
        try {
            const saved = readConfigFile();
            if (saved) {
                config = sanitizeConfig(saved);
                return;
            }
            migrateFromLocalStorage();
        } catch (e) {
            log('warn', 'failed to load config, using defaults.', e);
        }
    }

    // ---------- Styles ----------

    /**
     * Injects mod CSS once per instance.
     */
    function injectStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            .mod-selection-bar-centered {
                position: absolute !important;
                left: 50% !important;
                top: var(--spacing-standard, 12px) !important;
                right: auto !important;
                bottom: auto !important;
                z-index: 50 !important;
                margin: 0 !important;
                transition: transform 0.1s ease-out;
            }
            .mod-cursor-move, .mod-cursor-move * { cursor: move !important; }
            .mod-dragging, .mod-dragging * { transition: none !important; }
            .mod-ctx-indicator { z-index: 50 !important; }
        `;
        document.head.appendChild(style);
    }

    // ---------- Transforms ----------

    /**
     * Writes an inline transform only when it changed.
     * Re-writes when something else (React re-render, another mod) changed or cleared the inline style.
     * @param {HTMLElement} el
     * @param {string} value
     */
    function setTransform(el, value) {
        const written = writtenTransforms.get(el);
        // Floating_Outliner also writes the bar's transform, so the live value is compared, not just our last input.
        if (written?.value === value && written.serialized === el.style.transform) return;
        el.style.transform = value;
        writtenTransforms.set(el, { value, serialized: el.style.transform });
    }

    /**
     * Removes the mod's inline transform from an element.
     * @param {HTMLElement} el
     */
    function clearTransform(el) {
        el.style.transform = '';
        writtenTransforms.delete(el);
    }

    const barTransform = (x) => `translateX(calc(-50% + ${x}px))`;
    const dockedCtxTransform = (x) => `translate(calc(-50% + ${x}px), ${CTX_DOCK_OFFSET_Y_PX}px)`;

    // ---------- Selection bar ----------

    const barListeners = {
        mousedown: onMouseDown,
        dblclick: onDoubleClick,
        mouseenter: (e) => { state.isBarHovered = true; updateCursorState(e.currentTarget); },
        mouseleave: (e) => { state.isBarHovered = false; updateCursorState(e.currentTarget); },
    };

    /**
     * Validates whether an element looks like the native selection bar.
     * Text labels are checked last because innerText forces layout.
     * @param {Element} el
     * @returns {boolean}
     */
    function isValidBarCandidate(el) {
        if (el.offsetParent === null || el.classList.contains('rounded-full') || el.classList.contains('top-1/2')) return false;
        if (el.querySelector('canvas') || el.getBoundingClientRect().top > 60) return false;

        const buttonCount = el.querySelectorAll('button').length;
        if (buttonCount < 3 || buttonCount > 12) return false;

        const text = el.innerText || '';
        return !EXCLUDED_BAR_LABELS.some((label) => text.includes(label));
    }

    /**
     * Checks that a previously found bar is still the selection bar.
     * @param {HTMLElement} el
     * @returns {boolean}
     */
    function isBarStillValid(el) {
        return el.isConnected && !el.querySelector('canvas') && !el.classList.contains('rounded-full');
    }

    /**
     * Takes ownership of a bar element: classes and listeners.
     * @param {HTMLElement} el
     */
    function attachBar(el) {
        Object.entries(barListeners).forEach(([type, handler]) => el.addEventListener(type, handler));
        el.classList.add('mod-selection-bar-centered');
        state.isBarHovered = el.matches(':hover');
    }

    /**
     * Restores a bar element to its native state.
     * Plasticity's React reuses DOM nodes, so leftovers would leak onto unrelated UI.
     * @param {HTMLElement} el
     */
    function releaseBar(el) {
        stopDrag();
        Object.entries(barListeners).forEach(([type, handler]) => el.removeEventListener(type, handler));
        el.classList.remove('mod-selection-bar-centered', 'mod-dragging', 'mod-cursor-move');
        clearTransform(el);
        state.isBarHovered = false;
        state.lastCursorMove = false;
    }

    /**
     * Finds the selection bar by its control-point mode button (same anchor Floating_Outliner uses).
     * Falls back to the structural heuristic if Plasticity changes that markup.
     * @returns {HTMLElement|null}
     */
    function findSelectionBar() {
        const native = document.querySelector(NATIVE_BAR_ANCHOR)?.closest(NATIVE_BAR_CONTAINER);
        if (native && native.offsetParent !== null && isBarStillValid(native)) return native;
        return findFirst('div.absolute.flex', isValidBarCandidate);
    }

    /**
     * Returns the cached selection bar or rescans the DOM (throttled).
     * @param {number} now
     * @returns {HTMLElement|null}
     */
    function getSelectionBar(now) {
        if (state.bar && isBarStillValid(state.bar)) return state.bar;
        if (state.bar) {
            releaseBar(state.bar);
            state.bar = null;
        }
        if (now - state.lastBarScan < BAR_SCAN_INTERVAL_MS) return null;
        state.lastBarScan = now;

        const found = findSelectionBar();
        if (found) attachBar(found);
        state.bar = found;
        return found;
    }

    // ---------- Context indicator ----------

    /**
     * Validates whether an element is the contextual indicator block.
     * @param {Element} el
     * @param {HTMLElement} bar
     * @returns {boolean}
     */
    function isValidCtxCandidate(el, bar) {
        if (el === bar || el.offsetParent === null) return false;
        if (el.classList.contains('top-1/2') || el.classList.contains('rounded-full')) return false;
        if (el.classList.contains('pointer-events-none') || el.style.pointerEvents === 'none') return false;
        if (el.querySelector('canvas') || el.offsetTop > 150) return false;

        const w = el.offsetWidth;
        if (w < 10 || w > 800 || el.offsetHeight < 28) return false;

        return window.getComputedStyle(el).pointerEvents !== 'none';
    }

    /**
     * Restores a context indicator element to its native state.
     * @param {HTMLElement} el
     */
    function releaseCtx(el) {
        el.classList.remove('mod-ctx-indicator');
        clearTransform(el);
    }

    /**
     * Returns the cached context indicator or rescans the DOM.
     * Scans every frame while none is found, so a freshly opened indicator never flashes at its native spot.
     * @param {HTMLElement} bar
     * @param {number} now
     * @returns {HTMLElement|null}
     */
    function getContextMenu(bar, now) {
        // Also throttle when no indicator is currently mounted, otherwise idle ticks scan the DOM every frame.
        const isCtxValid = !state.ctx || state.ctx.isConnected;
        if (isCtxValid && now - state.lastCtxScan < CTX_SCAN_INTERVAL_MS) return state.ctx;
        state.lastCtxScan = now;

        const found = findFirst('.absolute.left-1\\/2', (el) => isValidCtxCandidate(el, bar));
        if (state.ctx && state.ctx !== found) releaseCtx(state.ctx);
        if (found) found.classList.add('mod-ctx-indicator');
        state.ctx = found;
        return found;
    }

    // ---------- Boundaries ----------

    const getViewport = (bar) => bar.closest('plasticity-viewport') ?? document.querySelector('plasticity-viewport');

    /**
     * Returns the outliner panel that Floating_Outliner re-parents next to plasticity-viewport.
     * Natively the outliner lives outside that container, so finding it there means the mod is active.
     * @param {HTMLElement} bar
     * @returns {HTMLElement|null}
     */
    function findMovedOutlinerPanel(bar) {
        const container = getViewport(bar)?.parentElement;
        if (!container) return null;
        const isPanel = (el) => el.tagName === 'DIV' && el.querySelector(OUTLINER_SELECTOR) !== null;
        return Array.from(container.children).find(isPanel) ?? null;
    }

    /**
     * Extracts horizontal translation from any CSS transform (matrix or matrix3d).
     * @param {string} transform
     * @returns {number}
     */
    function getTranslateX(transform) {
        if (!transform || transform === 'none') return 0;
        try {
            return new DOMMatrixReadOnly(transform).m41;
        } catch {
            return 0;
        }
    }

    /**
     * Checks whether the moved outliner panel is collapsed or hidden.
     * @param {HTMLElement} panel
     * @returns {boolean}
     */
    function isPanelHidden(panel) {
        if (panel.offsetParent === null) return true;
        const style = window.getComputedStyle(panel);
        if (style.display === 'none' || style.visibility === 'hidden') return true;
        // Percent translate is unparseable by DOMMatrix, so the inline collapse marker is checked as text.
        if (panel.style.transform.includes('translateX(-110%)')) return true;
        return getTranslateX(style.transform) < HIDDEN_PANEL_SHIFT_PX;
    }

    /**
     * Minimum allowed left edge of the bar in screen coordinates.
     * @param {DOMRect} parentRect Bounding rect of the bar's offsetParent.
     * @param {HTMLElement} bar
     * @returns {number}
     */
    function getMinAllowedLeftScreen(parentRect, bar) {
        const fallback = Math.max(EDGE_MARGIN_PX, Math.round(parentRect.left) + EDGE_MARGIN_PX);
        const panel = findMovedOutlinerPanel(bar);
        if (!panel || isPanelHidden(panel)) return fallback;

        const rect = panel.getBoundingClientRect();
        if (rect.right <= 0) return fallback;
        return Math.max(fallback, Math.round(rect.right) + EDGE_MARGIN_PX);
    }

    /**
     * Finds the right overlay column (Shader mode, Grid, Units...) of the bar's viewport.
     * @param {HTMLElement} bar
     * @returns {HTMLElement|null}
     */
    function findRightOverlay(bar) {
        const overlay = getViewport(bar)?.querySelector(RIGHT_OVERLAY_SELECTOR);
        return overlay && overlay !== bar ? overlay : null;
    }

    /**
     * Checks whether the overlay column currently occupies space.
     * @param {HTMLElement} overlay
     * @returns {boolean}
     */
    function isOverlayVisible(overlay) {
        if (overlay.offsetWidth === 0 || overlay.offsetParent === null) return false;
        return window.getComputedStyle(overlay).visibility !== 'hidden';
    }

    /**
     * Right limit imposed by the overlay column, in screen coordinates.
     * @param {HTMLElement} bar
     * @returns {number} Infinity when the column exists but is hidden, so the viewport edge applies.
     */
    function getRightOverlayLimit(bar) {
        const overlay = findRightOverlay(bar);
        if (!overlay) return window.innerWidth - RIGHT_RESERVED_FALLBACK_PX;
        if (!isOverlayVisible(overlay)) return Infinity;
        return Math.round(overlay.getBoundingClientRect().left) - EDGE_MARGIN_PX;
    }

    /**
     * Maximum allowed right edge of the bar in screen coordinates.
     * @param {DOMRect} parentRect
     * @param {HTMLElement} bar
     * @returns {number}
     */
    function getMaxAllowedRightScreen(parentRect, bar) {
        return Math.min(Math.round(parentRect.right) - EDGE_MARGIN_PX, getRightOverlayLimit(bar));
    }

    /**
     * Builds an offset range centered on an item of the given width.
     * @returns {{min: number, max: number}|null} null when the item does not fit.
     */
    function itemRange(minRel, maxRel, width) {
        const min = minRel + width / 2;
        const max = maxRel - width / 2;
        return min > max ? null : { min, max };
    }

    /**
     * Measures bar/indicator and computes offset limits relative to the parent's center.
     * `bar` limits the bar alone, `group` limits bar + indicator side by side (null if they do not fit).
     * @param {HTMLElement} bar
     * @param {HTMLElement|null} ctx
     */
    function computeLayout(bar, ctx) {
        const parent = bar.offsetParent || document.body;
        const pRect = parent.getBoundingClientRect();
        const centerX = pRect.left + pRect.width / 2;
        const minRel = getMinAllowedLeftScreen(pRect, bar) - centerX;
        const maxRel = getMaxAllowedRightScreen(pRect, bar) - centerX;
        const barW = bar.offsetWidth;
        const ctxW = ctx ? ctx.offsetWidth : 0;

        return {
            barW,
            ctxW,
            // A too-narrow viewport keeps the bar centered instead of jittering between limits.
            bar: itemRange(minRel, maxRel, barW) ?? { min: 0, max: 0 },
            group: ctx ? itemRange(minRel, maxRel, barW + ITEM_GAP_PX + ctxW) : null,
        };
    }

    /**
     * Recomputes layout when it is stale or the tracked elements changed.
     * @param {HTMLElement} bar
     * @param {HTMLElement|null} ctx
     * @param {number} now
     */
    function refreshLayout(bar, ctx, now) {
        const isSameElements = bar === state.layoutBar && ctx === state.layoutCtx;
        if (state.layout && isSameElements && now - state.lastLayout <= LAYOUT_INTERVAL_MS) return;
        state.layout = computeLayout(bar, ctx);
        state.layoutBar = bar;
        state.layoutCtx = ctx;
        state.lastLayout = now;
    }

    const clampToBar = (offsetX) => clamp(offsetX, state.layout.bar.min, state.layout.bar.max);

    // ---------- Positioning (pure) ----------

    /**
     * Decides whether the indicator docks under the bar, and on which side.
     * Docking starts exactly where the side-by-side group would hit a limit, so there is no dead zone.
     * @param {number} offsetX
     * @param {object} layout
     * @returns {'left'|'right'|null}
     */
    function getDockSide(offsetX, layout) {
        if (!layout.group) return offsetX < 0 ? 'left' : 'right';
        if (offsetX - layout.group.min <= DOCK_SNAP_PX) return 'left';
        if (layout.group.max - offsetX <= DOCK_SNAP_PX) return 'right';
        return null;
    }

    /**
     * Transforms for the bar pinned to an edge with the indicator below it, aligned to that edge.
     * @param {'left'|'right'} side
     * @param {object} layout
     * @returns {{bar: string, ctx: string}}
     */
    function resolveDocked(side, layout) {
        const isLeft = side === 'left';
        const barX = isLeft ? layout.bar.min : layout.bar.max;
        const edgeShift = (layout.barW - layout.ctxW) / 2;
        const ctxX = isLeft ? barX - edgeShift : barX + edgeShift;
        return { bar: barTransform(barX), ctx: dockedCtxTransform(ctxX) };
    }

    /**
     * Transforms for bar and indicator side by side; offsetX is the center of the pair.
     * The indicator sits on the side facing the screen center.
     * @param {number} offsetX
     * @param {object} layout
     * @returns {{bar: string, ctx: string}}
     */
    function resolveInline(offsetX, layout) {
        const groupX = clamp(offsetX, layout.group.min, layout.group.max);
        const barShift = (layout.ctxW + ITEM_GAP_PX) / 2;
        const centersGap = layout.barW / 2 + ITEM_GAP_PX + layout.ctxW / 2;
        const ctxOnLeft = offsetX >= 0;
        const barX = ctxOnLeft ? groupX + barShift : groupX - barShift;
        const ctxX = ctxOnLeft ? barX - centersGap : barX + centersGap;
        return { bar: barTransform(barX), ctx: barTransform(ctxX) };
    }

    /**
     * Resolves transforms for the current offset.
     * @param {number} offsetX Offset already clamped to the bar range.
     * @param {object} layout
     * @param {boolean} hasCtx
     * @returns {{bar: string, ctx: string|null}}
     */
    function resolveTransforms(offsetX, layout, hasCtx) {
        if (!hasCtx) return { bar: barTransform(offsetX), ctx: null };
        const dockSide = getDockSide(offsetX, layout);
        return dockSide ? resolveDocked(dockSide, layout) : resolveInline(offsetX, layout);
    }

    // ---------- Input ----------

    /**
     * Starts Alt+Drag on the bar.
     * @param {MouseEvent} e
     */
    function onMouseDown(e) {
        if (!e.altKey || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();

        const bar = e.currentTarget;
        state.lastLayout = 0;
        refreshLayout(bar, state.ctx, Date.now());
        state.isDragging = true;
        state.dragStartX = e.clientX;
        // Start from the visible position, not the stored one, which may lie outside a narrower viewport.
        state.dragStartOffset = clampToBar(config.offsetX);

        bar.classList.add('mod-dragging');
        startDragLoop();
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', stopDrag);
    }

    /**
     * Updates offset during drag.
     * @param {MouseEvent} e
     */
    function onMouseMove(e) {
        if (!state.isDragging) return;
        config.offsetX = clampToBar(state.dragStartOffset + (e.clientX - state.dragStartX));
        startDragLoop();
    }

    /**
     * Finishes drag and persists the offset. Safe to call when not dragging.
     */
    function stopDrag() {
        if (!state.isDragging) return;
        state.isDragging = false;
        stopDragLoop();
        state.bar?.classList.remove('mod-dragging');
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', stopDrag);
        saveConfig();
        renderFrame(Date.now());
    }

    /**
     * Alt+DoubleClick resets the bar to center.
     * @param {MouseEvent} e
     */
    function onDoubleClick(e) {
        if (!e.altKey) return;
        e.preventDefault();
        e.stopPropagation();
        config.offsetX = 0;
        saveConfig();
        renderFrame(Date.now());
    }

    function updateCursorState(bar) {
        const shouldShowMove = state.isAltPressed && state.isBarHovered;
        if (state.lastCursorMove === shouldShowMove) return;
        state.lastCursorMove = shouldShowMove;
        bar.classList.toggle('mod-cursor-move', shouldShowMove);
    }

    const windowListeners = [
        ['keydown', (e) => { if (e.key === 'Alt') { state.isAltPressed = true; if (state.bar) updateCursorState(state.bar); } }],
        ['keyup', (e) => { if (e.key === 'Alt') { state.isAltPressed = false; if (state.bar) updateCursorState(state.bar); } }],
        // Alt+Tab during a drag never delivers mouseup to this window, so blur must end the drag.
        ['blur', () => { state.isAltPressed = false; if (state.bar) updateCursorState(state.bar); stopDrag(); }],
    ];

    // ---------- Frame loop ----------

    /**
     * Renders one frame: all DOM reads first, then writes, to avoid forced layouts.
     * @param {number} now
     */
    function renderFrame(now) {
        const bar = getSelectionBar(now);
        if (!bar) return;
        const ctx = getContextMenu(bar, now);
        refreshLayout(bar, ctx, now);

        updateCursorState(bar);
        // Stored offset is clamped only for display, so a temporarily narrow window does not overwrite it.
        const transforms = resolveTransforms(clampToBar(config.offsetX), state.layout, Boolean(ctx));
        setTransform(bar, transforms.bar);
        if (ctx) setTransform(ctx, transforms.ctx);
    }

    /**
     * requestAnimationFrame loop used strictly during active Alt+Drag.
     */
    function tick() {
        state.rafId = 0;
        renderFrame(Date.now());
        if (state.isDragging) state.rafId = requestAnimationFrame(tick);
    }

    function startDragLoop() {
        if (state.rafId) return;
        state.rafId = requestAnimationFrame(tick);
    }

    function stopDragLoop() {
        if (!state.rafId) return;
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
    }

    const start = () => {
        if (state.pollTimer) return;
        renderFrame(Date.now());
        state.pollTimer = setInterval(() => {
            if (!state.isDragging) renderFrame(Date.now());
        }, IDLE_POLL_MS);
    };

    /**
     * Stops the mod and restores all touched DOM to its native state.
     */
    function dispose() {
        stopDragLoop();
        if (state.pollTimer) {
            clearInterval(state.pollTimer);
            state.pollTimer = 0;
        }
        document.removeEventListener('DOMContentLoaded', start);
        stopDrag();
        windowListeners.forEach(([type, handler]) => window.removeEventListener(type, handler));
        if (state.bar) releaseBar(state.bar);
        if (state.ctx) releaseCtx(state.ctx);
        state.bar = null;
        state.ctx = null;
        state.lastCursorMove = false;
        document.getElementById(STYLE_ID)?.remove();
        if (window[INSTANCE_KEY]?.dispose === dispose) delete window[INSTANCE_KEY];
    }

    /**
     * Mod entry point.
     */
    function init() {
        loadConfig();
        injectStyles();
        windowListeners.forEach(([type, handler]) => window.addEventListener(type, handler));
        window[INSTANCE_KEY] = { dispose, version: '1.8.2' };
        log('log', 'v1.8.2 loaded.');

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', start);
            return;
        }
        start();
    }

    init();
})();
