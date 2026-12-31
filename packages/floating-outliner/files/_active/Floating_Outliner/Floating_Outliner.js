/**
 * Move Outliner to Viewport.
 * Floats the left panel over the viewport and shifts the UI that would otherwise sit under it.
 * The outliner offset is the main job; the drawing toolbar (#customized-toolbar, made by Icon_Colorizer) is optional.
 *
 * Contract used by other mods, do not change without updating them:
 * - the panel is a direct DIV child of plasticity-viewport's parent and hides with translateX(-110%);
 * - native dialogs are shifted on `command-log .w-command-dialog`, never on command-log itself;
 * - `--pcmc-outliner-offset` on <html> holds the current offset in px;
 * - #magic-grip-handle and data-screen-side exist on the drawing toolbar.
 *
 * @data-map Mods_data/Storage/move_outliner_layout.json: toolbarSnappedSide, toolbarY, toolbarFreeX
 */
;(function () {
    'use strict';

    const VERSION = '1.2.2';
    const INSTANCE_KEY = '__pcmcMoveOutliner';
    const STORAGE_NAME = 'move_outliner_layout';
    const OFFSET_VAR = '--pcmc-outliner-offset';
    const STYLE_ID = 'pcmc-move-outliner-style';

    const START_DELAY_MS = 1200;
    const PANEL_POLL_MS = 250;
    // The core waits 10 s from its own boot for the moved panel, so give up earlier than that.
    const PANEL_WAIT_MS = 7000;
    const TOOLBAR_POLL_MS = 500;
    const TOOLBAR_WAIT_MS = 30000;

    const PANEL_WIDTH = 220;
    const RAIL_GAP = 8;
    const SNAP_ZONE = 200;
    const RIGHT_SIDEBAR_WIDTH = 210;
    // The toolbar's own origin sits this far below the window top.
    const TOOLBAR_ORIGIN_Y = 35;
    const RIGHT_PANEL_COLLAPSED_MAX_PX = 64;

    const OUTLINER_SELECTORS = ['.plasticity-outliner', '.plasticity-assets', '.plasticity-materials'];
    const RIGHT_COLUMN_SELECTOR = ':scope > div.absolute.top-standard.right-standard';
    const RIGHT_PANEL_SELECTOR = ':scope > div[style*="width"]';
    // Only pre-beta builds have this gizmo.
    const LEGACY_GIZMO_SELECTOR = 'div.absolute.z-40[style*="width: 96px"][style*="height: 96px"]';
    // Windows built on PCMC_CustomCommandTemplate and the core dialogs live in <body>, outside command-log.
    // Self-positioned windows must not be shifted twice. They are excluded by id or attribute, both set before
    // insertion. Matching the inline `left` was not enough: Assembly, which sets it later, was still shifted twice.
    const TEMPLATE_WINDOW_RULE = `
        body > .absolute.bottom-standard.z-viewport-overlay[class*="left-["]:not(#pcmc-assembly-window):not([data-pcmc-self-positioned]) {
            margin-left: var(${OFFSET_VAR}, 0px);
        }`;

    const ARROW_ICON = '<svg width="10" height="10" viewBox="0 0 10 10" style="pointer-events:none"><path d="M4.6 2.6H8.6M8.6 2.6V6.6M8.6 2.6L1.4 9.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const GRIP_ICON = '<svg width="24" height="6" viewBox="0 0 24 6" fill="none"><circle cx="4" cy="3" r="1.5" fill="#cccccc"/><circle cx="12" cy="3" r="1.5" fill="#cccccc"/><circle cx="20" cy="3" r="1.5" fill="#cccccc"/></svg>';

    const modsApi = window.__plasticity_mods_api;

    // A repeated load replaces the previous instance instead of stacking on top of it.
    window[INSTANCE_KEY]?.destroy();

    const abort = new AbortController();
    const cleanups = [];
    const state = {
        panel: null,
        content: null,
        toolbar: null,
        visible: true,
        expanded: false,
        railOffset: 0,
        shiftedBar: null,
        isDragging: false,
        placedTransform: null,
        snappedSide: null,
        toolbarY: window.innerHeight / 2 - 300,
        toolbarFreeX: 228
    };

    const log = (color, ...args) => console.log('%c[PCMC] %cFloating_Outliner.', `color: ${color}; font-weight: bold;`, 'color: white;', ...args);
    const clamp = (value, min, max) => Math.max(min, Math.min(value, Math.max(min, max)));
    const listen = (target, type, handler, options = {}) => target.addEventListener(type, handler, { ...options, signal: abort.signal });

    function addObserver(observer) {
        cleanups.push(() => observer.disconnect());
        return observer;
    }

    function addElement(element) {
        cleanups.push(() => element.remove());
        return element;
    }

    /** Retries `attempt` until it returns true or the time runs out. */
    function retry(attempt, intervalMs, limitMs, onTimeout) {
        if (attempt()) return;
        const startedAt = Date.now();
        const timer = setInterval(() => {
            if (attempt()) return clearInterval(timer);
            if (Date.now() - startedAt < limitMs) return;
            clearInterval(timer);
            onTimeout();
        }, intervalMs);
        cleanups.push(() => clearInterval(timer));
    }

    // ---------- Saved layout ----------

    function loadLayout() {
        const saved = modsApi?.storage?.get(STORAGE_NAME);
        if (!saved || typeof saved !== 'object') return;
        if (saved.toolbarSnappedSide === 'left' || saved.toolbarSnappedSide === 'right') state.snappedSide = saved.toolbarSnappedSide;
        if (Number.isFinite(saved.toolbarY)) state.toolbarY = saved.toolbarY;
        if (Number.isFinite(saved.toolbarFreeX)) state.toolbarFreeX = saved.toolbarFreeX;
    }

    function saveLayout() {
        modsApi?.storage?.set(STORAGE_NAME, {
            toolbarSnappedSide: state.snappedSide,
            toolbarY: Math.round(state.toolbarY),
            toolbarFreeX: Math.round(state.toolbarFreeX)
        });
    }

    // ---------- Offsets ----------

    function getSpacing() {
        const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--spacing-standard'));
        return Number.isFinite(value) ? value : 4;
    }

    const getPanelWidth = () => (state.expanded ? PANEL_WIDTH * 2 : PANEL_WIDTH);
    const getOutlinerOffset = () => getSpacing() + (state.visible ? getPanelWidth() : 0);

    function measureRightEdge(viewport) {
        const viewportGap = Math.max(0, window.innerWidth - viewport.getBoundingClientRect().right);
        const column = viewport.querySelector(RIGHT_COLUMN_SELECTOR);
        if (!column) {
            const gizmoRight = parseFloat(document.querySelector(LEGACY_GIZMO_SELECTOR)?.style.right);
            return Number.isFinite(gizmoRight) ? gizmoRight : viewportGap;
        }
        const panel = column.querySelector(RIGHT_PANEL_SELECTOR);
        const isExpanded = !!panel && panel.offsetHeight > RIGHT_PANEL_COLLAPSED_MAX_PX;
        return isExpanded ? window.innerWidth - panel.getBoundingClientRect().left : viewportGap;
    }

    /** Distance from the window's right edge to the right rail (same model as the core SidebarTracker). */
    function getRightRail() {
        const viewport = document.querySelector('plasticity-viewport');
        const edge = viewport ? measureRightEdge(viewport) : 0;
        return Math.max(edge, getSpacing()) + RAIL_GAP;
    }

    // ---------- Shifting the surrounding UI ----------

    function shiftNativeDialog(offset) {
        const dialog = document.querySelector('command-log .w-command-dialog');
        if (!dialog) return;
        const isFixedByPlasticity = dialog.parentElement.classList.contains('fixed');
        dialog.style.transition = 'none';
        dialog.style.transform = isFixedByPlasticity ? '' : `translateX(${offset}px)`;
    }

    /** Quick_Action_Bar owns the bar's transform when it is active, so only a free bar is shifted. */
    function shiftSelectionBar(offset) {
        const bar = document.querySelector('button[value="control-point"]')?.closest('.absolute.left-standard.top-standard');
        if (!bar) return;
        if (bar.classList.contains('mod-selection-bar-centered')) {
            if (state.shiftedBar === bar) bar.style.transition = '';
            state.shiftedBar = null;
            return;
        }
        state.shiftedBar = bar;
        bar.style.transition = 'transform 0.2s ease';
        bar.style.transform = `translateX(${offset}px)`;
    }

    /** Recalculates everything that depends on the outliner. Does nothing until the panel is moved. */
    function updateLayout() {
        if (!state.panel) return;
        const offset = getOutlinerOffset();
        state.railOffset = offset + RAIL_GAP;
        document.documentElement.style.setProperty(OFFSET_VAR, `${offset}px`);
        shiftNativeDialog(offset);
        shiftSelectionBar(offset);
        placeToolbar();
    }

    function injectStyle() {
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = TEMPLATE_WINDOW_RULE;
        document.head.appendChild(addElement(style));
        cleanups.push(() => document.documentElement.style.removeProperty(OFFSET_VAR));
    }

    function watchCommandDialogs() {
        const hasDialog = (node) => node.nodeType === 1 && (node.matches('.w-command-dialog') || node.querySelector('.w-command-dialog'));
        const observer = addObserver(new MutationObserver((mutations) => {
            if (mutations.some((m) => Array.from(m.addedNodes).some(hasDialog))) updateLayout();
        }));
        observer.observe(document.body, { childList: true, subtree: true });
    }

    // ---------- Outliner panel ----------

    const PANEL_STYLE = {
        position: 'absolute',
        left: 'calc(var(--spacing-standard, 4px) - 1px)',
        top: 'calc(var(--spacing-standard, 4px) - 1px)',
        zIndex: '50',
        maxHeight: 'calc(97vh - (var(--spacing-standard, 4px) - 1px) * 2)',
        backgroundColor: 'rgb(var(--neutral-800, 20 20 20) / 0.95)',
        borderRadius: '8px',
        backdropFilter: 'blur(0px)',
        display: 'flex',
        flexDirection: 'column',
        border: '1px solid rgb(var(--neutral-600, 20 20 20) / 0.95)',
        transition: 'transform 0.1s ease, width 0.1s ease, opacity 0.2s ease 0.1s'
    };

    const findOutliner = (root) => OUTLINER_SELECTORS.map((s) => root.querySelector(s)).find(Boolean) ?? null;

    function enforceInnerStyles(panel) {
        const contained = panel.querySelector('.contain-size');
        if (contained) {
            if (contained.style.contain !== 'none') contained.style.contain = 'none';
            contained.style.setProperty('border', 'none', 'important');
        }
        const background = panel.querySelector('.bg-black-900');
        if (background && background.style.backgroundColor !== 'transparent') background.style.backgroundColor = 'transparent';

        // Written every time: React may reset only the height, and writing an equal value causes no mutation.
        // Materials keeps its native layout, it never needed stretching.
        const holder = panel.querySelector('.plasticity-outliner, .plasticity-assets')?.parentElement;
        if (holder) Object.assign(holder.style, { flex: '1', minHeight: '0', height: 'auto' });
    }

    /** After a tab switch the list is measured before the panel gets its height, so ask it to recount visible rows. */
    function refreshListOnTabSwitch(panel) {
        const content = findOutliner(panel);
        if (content === state.content) return;
        state.content = content;
        if (!content) return;
        requestAnimationFrame(() => requestAnimationFrame(() => {
            const scrollers = [content, ...content.querySelectorAll('.overflow-y-scroll, .overflow-auto')];
            scrollers.forEach((el) => el.dispatchEvent(new Event('scroll')));
        }));
    }

    /** React rewrites the panel on tab switches, so the styles are applied again on every mutation. */
    function enforcePanelStyles() {
        const { panel } = state;
        if (panel.style.position !== 'absolute') Object.assign(panel.style, PANEL_STYLE);
        panel.style.width = `${getPanelWidth()}px`;
        panel.style.transform = state.visible ? 'translateX(0)' : 'translateX(-110%)';
        enforceInnerStyles(panel);
        refreshListOnTabSwitch(panel);
    }

    function addExpandButton(panel) {
        const button = document.createElement('button');
        button.innerHTML = ARROW_ICON;
        Object.assign(button.style, {
            position: 'absolute', right: '-10px', height: '95vh', color: 'rgb(20 20 20 / 50%)', border: 'none', cursor: 'alias', display: 'flex', padding: '0px'
        });
        listen(button, 'click', () => {
            state.expanded = !state.expanded;
            enforcePanelStyles();
            updateLayout();
        });
        panel.appendChild(addElement(button));
    }

    const isTextField = (el) => el instanceof HTMLElement && (el.isContentEditable || el.matches('input, textarea, select'));

    /** Ctrl+B by letter; the physical key is used only for non-Latin layouts, where the letter differs. */
    function isToggleHotkey(e) {
        if (!e.ctrlKey || e.shiftKey || e.altKey || e.metaKey || isTextField(e.target)) return false;
        const isLatin = /^[a-z]$/i.test(e.key);
        return isLatin ? e.key.toLowerCase() === 'b' : e.code === 'KeyB';
    }

    function bindPanelToggle() {
        const nativeButton = document.querySelector('button[value="first"]');
        const toggle = (e) => {
            e.preventDefault();
            e.stopPropagation();
            state.visible = !state.visible;
            enforcePanelStyles();
            if (nativeButton) nativeButton.style.opacity = state.visible ? '1' : '0.5';
            updateLayout();
        };
        if (nativeButton?.parentElement) listen(nativeButton.parentElement, 'click', toggle, { capture: true });
        listen(document, 'keydown', (e) => { if (isToggleHotkey(e)) toggle(e); });
    }

    /** @returns {boolean} Whether the left panel is now inside the viewport container. */
    function movePanel() {
        const panel = findOutliner(document)?.parentElement?.parentElement;
        const container = document.querySelector('plasticity-viewport')?.parentElement;
        if (!panel || !container) return false;

        if (panel.parentElement !== container) container.appendChild(panel);
        document.querySelector('div[style*="cursor-ew-resize"]')?.remove();
        state.panel = panel;

        enforcePanelStyles();
        panel.style.opacity = '0';
        setTimeout(() => { panel.style.opacity = '1'; }, 100);
        addObserver(new MutationObserver(enforcePanelStyles))
            .observe(panel, { attributes: true, attributeFilter: ['style'], childList: true, subtree: true });

        addExpandButton(panel);
        bindPanelToggle();
        injectStyle();
        watchCommandDialogs();
        listen(window, 'resize', updateLayout);
        updateLayout();
        return true;
    }

    // ---------- Drawing toolbar (optional, created by Icon_Colorizer) ----------

    function setToolbarPosition(x, y) {
        const { toolbar } = state;
        const safeX = clamp(x, 0, window.innerWidth - toolbar.offsetWidth);
        const safeY = clamp(y, 0, window.innerHeight - toolbar.offsetHeight - TOOLBAR_ORIGIN_Y);
        toolbar.style.transform = `translate(${safeX}px, ${safeY}px)`;
        // Stored as serialized by the browser, so a later comparison is exact.
        state.placedTransform = toolbar.style.transform;
    }

    /** Puts the toolbar back when something else rewrites its transform, e.g. the app on a sidebar toggle. */
    function guardToolbarPosition(toolbar) {
        const restore = () => {
            if (state.isDragging || toolbar.style.transform === state.placedTransform) return;
            toolbar.style.transition = 'none';
            setToolbarPosition(state.snappedSide ? getSnappedX() : state.toolbarFreeX, state.toolbarY);
            updateScreenSide();
        };
        addObserver(new MutationObserver(restore)).observe(toolbar, { attributes: true, attributeFilter: ['style'] });
    }

    function updateScreenSide() {
        const rect = state.toolbar.getBoundingClientRect();
        const side = state.snappedSide || (rect.left + rect.width / 2 > window.innerWidth / 2 ? 'right' : 'left');
        if (state.toolbar.getAttribute('data-screen-side') !== side) state.toolbar.setAttribute('data-screen-side', side);
    }

    const getLeftRail = () => state.railOffset || getSpacing() + RAIL_GAP;

    function getSnappedX() {
        if (state.snappedSide === 'left') return getLeftRail();
        return window.innerWidth - getRightRail() - state.toolbar.offsetWidth;
    }

    /** Keeps a snapped toolbar on its rail; a free toolbar stays where the user left it. */
    function placeToolbar() {
        if (!state.toolbar) return;
        if (state.snappedSide) {
            state.toolbar.style.transition = state.snappedSide === 'right' ? 'transform 0.1s ease' : '';
            setToolbarPosition(getSnappedX(), state.toolbarY);
        }
        updateScreenSide();
    }

    function createOverlay(styles) {
        const element = document.createElement('div');
        Object.assign(element.style, { position: 'fixed', pointerEvents: 'none', opacity: '0' }, styles);
        document.body.appendChild(addElement(element));
        return element;
    }

    function createHandle(toolbar) {
        const handle = document.createElement('div');
        handle.id = 'magic-grip-handle';
        Object.assign(handle.style, {
            width: '100%', height: '24px', display: 'flex', justifyContent: 'center', alignItems: 'center',
            cursor: 'grab', backgroundColor: 'rgba(35, 35, 35, 0.12)', borderRadius: '8px',
            boxShadow: '0 1px 0 rgba(255,255,255,0.05)', position: 'relative', zIndex: '100', touchAction: 'none'
        });
        handle.innerHTML = GRIP_ICON;
        toolbar.insertBefore(addElement(handle), toolbar.firstChild);
        return handle;
    }

    /** Icon_Colorizer's "custom position" forces the transform with !important, so dragging would do nothing. */
    function isPositionForced(toolbar) {
        toolbar.style.transition = 'none';
        const inline = new DOMMatrix(toolbar.style.transform || 'none');
        const actual = new DOMMatrix(getComputedStyle(toolbar).transform);
        return Math.abs(inline.m41 - actual.m41) > 1 || Math.abs(inline.m42 - actual.m42) > 1;
    }

    function setupDrag(toolbar) {
        const handle = createHandle(toolbar);
        const backdrop = createOverlay({ inset: '0', zIndex: '8000', backgroundColor: 'rgba(0, 0, 0, 0.1)', transition: 'opacity 0.2s', display: 'none' });
        const ghost = createOverlay({
            minHeight: '100px', width: '50px', border: '2px dashed rgba(255,255,255,0.5)', backgroundColor: 'rgba(74, 222, 128, 0.05)',
            borderRadius: '8px', zIndex: '9000', transition: 'opacity 0.15s ease', boxSizing: 'border-box'
        });
        let drag = null;

        const showGhost = (side, rail, distance) => {
            ghost.style.opacity = '1';
            ghost.style.left = side === 'left' ? `${rail}px` : 'auto';
            ghost.style.right = side === 'right' ? `${rail}px` : 'auto';
            ghost.style.borderColor = Math.abs(distance) < 50 ? '#4ade80' : 'rgba(255,255,255,0.3)';
            drag.snap = side;
        };

        const onMove = (e) => {
            if (!drag) return;
            e.preventDefault();
            toolbar.style.transform = `translate(${drag.x + e.clientX - drag.startX}px, ${drag.y + e.clientY - drag.startY}px)`;
            ghost.style.height = `${toolbar.offsetHeight}px`;
            drag.ghostY = clamp(drag.y + e.clientY - drag.startY + TOOLBAR_ORIGIN_Y, 38, window.innerHeight - toolbar.offsetHeight - 5);
            ghost.style.top = `${drag.ghostY}px`;

            const leftRail = getLeftRail();
            if (e.clientX < leftRail + SNAP_ZONE) return showGhost('left', leftRail, e.clientX - leftRail);
            if (e.clientX > window.innerWidth - (RIGHT_SIDEBAR_WIDTH + SNAP_ZONE)) {
                const rightRail = getRightRail();
                return showGhost('right', rightRail, e.clientX - (window.innerWidth - rightRail - ghost.offsetWidth / 2));
            }
            ghost.style.opacity = '0';
            drag.snap = null;
        };

        const onUp = () => {
            if (!drag) return;
            const { snap, ghostY, zIndex } = drag;
            state.isDragging = false;
            drag = null;
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            handle.style.cursor = 'grab';
            toolbar.style.zIndex = zIndex;
            backdrop.style.opacity = '0';
            ghost.style.opacity = '0';
            setTimeout(() => { if (!drag) backdrop.style.display = 'none'; }, 200);
            // A click without movement must not change the saved position.
            if (ghostY !== null) finishDrag(toolbar, snap, ghostY);
        };

        listen(handle, 'mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (isPositionForced(toolbar)) return;
            const matrix = new DOMMatrix(getComputedStyle(toolbar).transform);
            drag = { startX: e.clientX, startY: e.clientY, x: matrix.m41, y: matrix.m42, snap: null, ghostY: null, zIndex: toolbar.style.zIndex };
            state.isDragging = true;
            handle.style.cursor = 'grabbing';
            toolbar.style.zIndex = '9500';
            const rect = toolbar.getBoundingClientRect();
            Object.assign(ghost.style, { width: `${rect.width}px`, height: `${rect.height}px` });
            backdrop.style.display = 'block';
            requestAnimationFrame(() => { if (drag) backdrop.style.opacity = '1'; });
            listen(document, 'mousemove', onMove);
            listen(document, 'mouseup', onUp);
        });
    }

    function finishDrag(toolbar, snap, ghostY) {
        const matrix = new DOMMatrix(getComputedStyle(toolbar).transform);
        toolbar.style.transition = 'transform 0.4s cubic-bezier(0.19, 1, 0.22, 1)';
        state.snappedSide = snap;
        state.toolbarY = snap ? ghostY - TOOLBAR_ORIGIN_Y : matrix.m42;
        if (!snap) state.toolbarFreeX = matrix.m41;
        setToolbarPosition(snap ? getSnappedX() : state.toolbarFreeX, state.toolbarY);
        updateScreenSide();
        saveLayout();
    }

    /** Re-places a right-snapped toolbar when the right sidebar opens, collapses or is re-created. */
    function watchRightSidebar() {
        const column = document.querySelector('plasticity-viewport')?.querySelector(RIGHT_COLUMN_SELECTOR);
        const onChange = () => { if (state.snappedSide === 'right') placeToolbar(); };
        if (!column) {
            const gizmo = document.querySelector(LEGACY_GIZMO_SELECTOR);
            if (gizmo) addObserver(new MutationObserver(onChange)).observe(gizmo, { attributes: true, attributeFilter: ['style'] });
            return;
        }
        const resize = addObserver(new ResizeObserver(onChange));
        const observePanel = () => {
            resize.disconnect();
            resize.observe(column);
            const panel = column.querySelector(RIGHT_PANEL_SELECTOR);
            if (panel) resize.observe(panel);
        };
        addObserver(new MutationObserver(observePanel)).observe(column, { childList: true });
        observePanel();
    }

    /** @returns {boolean} Whether the drawing toolbar was found and connected. */
    function connectToolbar() {
        const toolbar = document.getElementById('customized-toolbar');
        if (!toolbar) return false;
        state.toolbar = toolbar;
        toolbar.querySelector('.cursor-grab')?.remove();
        setupDrag(toolbar);
        toolbar.style.left = '0px';
        toolbar.style.top = '0px';
        setToolbarPosition(state.snappedSide ? getSnappedX() : state.toolbarFreeX, state.toolbarY);
        placeToolbar();
        guardToolbarPosition(toolbar);
        watchRightSidebar();
        return true;
    }

    // ---------- Lifecycle ----------

    function start() {
        try {
            loadLayout();
            retry(movePanel, PANEL_POLL_MS, PANEL_WAIT_MS, () => log('orange', 'Outliner panel not found, layout left unchanged.'));
            retry(connectToolbar, TOOLBAR_POLL_MS, TOOLBAR_WAIT_MS, () => log('#f03dad', 'Drawing toolbar not found (Icon_Colorizer is off), toolbar snapping skipped.'));
            log('#f03dad', `LayoutManager ${VERSION} Initialized.`);
        } catch (error) {
            log('red', error);
        }
    }

    function destroy() {
        abort.abort();
        cleanups.splice(0).forEach((cleanup) => cleanup());
    }

    const startTimer = setTimeout(start, START_DELAY_MS);
    cleanups.push(() => clearTimeout(startTimer));
    window[INSTANCE_KEY] = { version: VERSION, destroy };
})();
