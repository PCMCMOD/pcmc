// #core/toolbars_interact.js
// Toolbar interactions: SidebarTracker, Drag & Snap, Resizer, DnD
;(function() {
    'use strict';

    const VIEWPORT_SELECTOR = 'plasticity-viewport';
    const RIGHT_COLUMN_SELECTOR = ':scope > div.absolute.top-standard.right-standard';
    // The column itself never moves in the beta; only the sidebar inside it appears and disappears.
    const RIGHT_PANEL_SELECTOR = ':scope > div[style*="width"]';
    // Pre-beta builds moved the view gizmo by the right sidebar width; kept as a fallback for them.
    const LEGACY_GIZMO_SELECTOR = 'div.absolute.z-40[style*="width: 96px"][style*="height: 96px"]';
    // Current Plasticity builds drop .plasticity-assets/.plasticity-materials on tab switch; the tab button stays mounted.
    const OUTLINER_SELECTOR = '.plasticity-outliner, .plasticity-assets, .plasticity-materials, button[value="outliner"]';
    // A collapsed right sidebar keeps only its ~32px header, so anything taller means it is expanded.
    const RIGHT_PANEL_COLLAPSED_MAX_PX = 64;
    const HIDDEN_SHIFT_PX = -10;
    const POLL_MS = 250;
    const SETTLE_MS = 1000;
    // Floating_Outliner re-parents the outliner ~1.2s after load; the cap covers a mod that fails to run.
    const MOVE_OUTLINER_WAIT_MS = 10000;
    const MOVE_OUTLINER_FILE = ['Floating_Outliner', 'Floating_Outliner.js'];
    const BOOT_TIME = Date.now();
    const POLL_KEY = '__pcmcSidebarTrackerPoll';
    const ACTIVITY_KEY = '__pcmcSidebarTrackerActivity';
    const ACTIVITY_EVENTS = [['resize', window], ['click', document], ['keyup', document]];

    const isSide = (attach) => attach === 'left' || attach === 'right';
    const toSide = (attach) => (isSide(attach) ? attach : null);
    const isPanelAttach = (attach) => typeof attach === 'string' && attach.startsWith('panel:');

    function getTranslateX(transform) {
        if (!transform || transform === 'none') return 0;
        try {
            return new DOMMatrixReadOnly(transform).m41;
        } catch {
            return 0;
        }
    }

    function isElementHidden(el) {
        if (el.offsetParent === null) return true;
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return true;
        // Percent translate is not parseable by DOMMatrix, so the native collapse marker is checked as text.
        if (el.style.transform.includes('translateX(-110%)')) return true;
        return getTranslateX(style.transform) < HIDDEN_SHIFT_PX;
    }

    /**
     * Returns the outliner panel that Floating_Outliner re-parents next to plasticity-viewport.
     * Natively the outliner lives outside that container, so finding it there means the mod is active.
     * @param {HTMLElement} viewport
     * @returns {HTMLElement|null}
     */
    function findMovedOutlinerPanel(viewport) {
        const siblings = Array.from(viewport.parentElement?.children ?? []);
        return siblings.find(el => el !== viewport && el.tagName === 'DIV' && el.querySelector(OUTLINER_SELECTOR)) ?? null;
    }

    function readJson(file) {
        try {
            return JSON.parse(api.fs.readFileSync(file, 'utf-8'));
        } catch {
            return null;
        }
    }

    function isGhostMode() {
        try {
            return localStorage.getItem('pcmc_ghost_mode') === '1';
        } catch {
            return false;
        }
    }

    // Mirrors the injector's enable rules, so the tracker knows whether to wait for the re-parented outliner.
    function detectMoveOutlinerEnabled() {
        const fs = api?.fs;
        const path = api?.path;
        if (!fs || !path || typeof CORE_DIR === 'undefined' || !api.env?.mods) return false;
        const versionDir = path.dirname(CORE_DIR);
        const file = path.join(versionDir, ...MOVE_OUTLINER_FILE);
        if (!fs.existsSync(file)) return false;
        const key = path.relative(api.env.mods, file).replace(/\\/g, '/');
        const config = readJson(path.join(versionDir, '_ModManager', 'mods_config.json')) || {};
        return isGhostMode() ? config[key] === true : config[key] !== false;
    }

    let moveOutlinerEnabled;
    /** @returns {boolean} Whether Floating_Outliner is enabled in the mod config (cached). */
    function isMoveOutlinerEnabled() {
        if (moveOutlinerEnabled === undefined) moveOutlinerEnabled = detectMoveOutlinerEnabled();
        return moveOutlinerEnabled;
    }

    /**
     * Left free edge: the re-parented outliner when Floating_Outliner is active and the panel is shown,
     * otherwise the viewport's own left edge (the native outliner pushes the viewport instead of overlaying it).
     */
    function measureLeftOffset(viewport) {
        const viewportLeft = Math.max(0, viewport.getBoundingClientRect().left);
        const panel = findMovedOutlinerPanel(viewport);
        if (!panel || isElementHidden(panel)) return viewportLeft;
        return Math.max(viewportLeft, panel.getBoundingClientRect().right);
    }

    function isRightPanelExpanded(panel) {
        return !!panel && panel.offsetHeight > RIGHT_PANEL_COLLAPSED_MAX_PX && !isElementHidden(panel);
    }

    function measureLegacyGizmo(viewportGap) {
        const gizmoRight = parseFloat(document.querySelector(LEGACY_GIZMO_SELECTOR)?.style.right);
        return Number.isFinite(gizmoRight) ? gizmoRight : viewportGap;
    }

    /** Right free edge: the expanded sidebar inside the overlay column, otherwise the viewport's right edge. */
    function measureRightOffset(viewport) {
        const viewportGap = Math.max(0, window.innerWidth - viewport.getBoundingClientRect().right);
        const column = viewport.querySelector(RIGHT_COLUMN_SELECTOR);
        if (!column) return measureLegacyGizmo(viewportGap);
        const panel = column.querySelector(RIGHT_PANEL_SELECTOR);
        if (!isRightPanelExpanded(panel)) return viewportGap;
        return window.innerWidth - panel.getBoundingClientRect().left;
    }

    /** Layout is final once Floating_Outliner (if enabled) has re-parented the outliner. */
    function isLayoutFinal() {
        const viewport = document.querySelector(VIEWPORT_SELECTOR);
        if (!viewport) return false;
        if (!isMoveOutlinerEnabled() || findMovedOutlinerPanel(viewport)) return true;
        return Date.now() - BOOT_TIME > MOVE_OUTLINER_WAIT_MS;
    }

    /**
     * Measures sidebar offsets from the live layout.
     * @returns {{lOffset: number, rOffset: number}|null} null while the viewport is not rendered yet.
     */
    function measureOffsets() {
        const viewport = document.querySelector(VIEWPORT_SELECTOR);
        if (!viewport) return null;
        return { lOffset: measureLeftOffset(viewport), rOffset: measureRightOffset(viewport) };
    }

    function bindActivity(handler) {
        const previous = window[ACTIVITY_KEY];
        if (previous) ACTIVITY_EVENTS.forEach(([type, target]) => target.removeEventListener(type, previous, true));
        window[ACTIVITY_KEY] = handler;
        ACTIVITY_EVENTS.forEach(([type, target]) => target.addEventListener(type, handler, true));
    }

    /**
     * Tracks left (outliner) and right (sidebar) offsets and re-applies panel transforms.
     * Offsets stay "not ready" until the layout settles, so panels are never shifted by a guessed 0.
     */
    const SidebarTracker = {
        leftCurrent: 0,
        rightCurrent: 0,
        isReady: false,
        isTracking: false,
        lastChangeTime: 0,

        /** Starts polling and activity listeners; safe to call again on hot reload. */
        init() {
            clearInterval(window[POLL_KEY]);
            // Polling is not gated by activity: sidebars can toggle from hotkeys or app code with no input events.
            window[POLL_KEY] = setInterval(() => this.checkAndStartTracking(), POLL_MS);
            bindActivity(() => this.startTracking());
            this.checkAndStartTracking();
        },

        /** Starts the rAF loop when offsets differ from the applied ones or tracking has not settled yet. */
        checkAndStartTracking() {
            const offsets = measureOffsets();
            if (!offsets) return;
            if (this.hasChanged(offsets)) {
                this.startTracking();
                return;
            }
            // Must not refresh lastChangeTime here, otherwise the poll keeps the first settle from ever finishing.
            if (!this.isReady) this.runLoop();
        },

        /**
         * Returns the last applied offsets, for callers that need numbers even before the first measurement.
         * @returns {{lOffset: number, rOffset: number}}
         */
        getCurrentOffsets() {
            return measureOffsets() ?? { lOffset: this.leftCurrent, rOffset: this.rightCurrent };
        },

        /**
         * @param {'left'|'right'} side
         * @returns {number}
         */
        getSideOffset(side) {
            return side === 'left' ? this.leftCurrent : this.rightCurrent;
        },

        hasChanged({ lOffset, rOffset }) {
            return Math.abs(this.leftCurrent - lOffset) > 0.1 || Math.abs(this.rightCurrent - rOffset) > 0.1;
        },

        /** Follows sidebar animations every frame until offsets stop changing for SETTLE_MS. */
        startTracking() {
            this.lastChangeTime = Date.now();
            this.runLoop();
        },

        runLoop() {
            if (this.isTracking) return;
            this.isTracking = true;
            requestAnimationFrame(() => this.tick());
        },

        tick() {
            const offsets = measureOffsets();
            if (offsets && this.hasChanged(offsets)) this.applyOffsets(offsets);
            if (Date.now() - this.lastChangeTime < SETTLE_MS) {
                requestAnimationFrame(() => this.tick());
                return;
            }
            this.isTracking = false;
            this.markReady(offsets);
        },

        applyOffsets({ lOffset, rOffset }) {
            this.leftCurrent = lOffset;
            this.rightCurrent = rOffset;
            this.lastChangeTime = Date.now();
            if (this.isReady) updateAllPanelsTransforms();
        },

        markReady(offsets) {
            if (this.isReady || !offsets || !isLayoutFinal()) return;
            this.isReady = true;
            updateAllPanelsTransforms();
        }
    };

    /**
     * Signed horizontal shift a sidebar-attached panel needs right now.
     * @param {object} behavior Panel behavior.
     * @returns {number}
     */
    function getSidebarDelta(behavior) {
        const side = toSide(behavior?.attachSidebar);
        if (!side || !SidebarTracker.isReady) return 0;
        const delta = SidebarTracker.getSideOffset(side) - (behavior.baseSidebarOffset ?? 0);
        return side === 'left' ? delta : -delta;
    }

    /**
     * Visual position of a panel (layout position plus attachment shift), resolved through parent chains.
     * @param {string} panelId
     * @param {Set<string>} [visited] Guards against attachment cycles.
     * @returns {{x: number, y: number}}
     */
    function getPanelVisualPos(panelId, visited = new Set()) {
        const pEl = document.getElementById(`custom-panel-${panelId}`);
        if (!pEl || visited.has(panelId)) return { x: 0, y: 0 };
        visited.add(panelId);

        const behavior = window.PCMC_UI?.Toolbars?.getPanel(panelId)?._behavior;
        const base = { x: pEl.offsetLeft, y: pEl.offsetTop };
        const attach = behavior?.attachSidebar;
        if (!isPanelAttach(attach)) return { x: base.x + getSidebarDelta(behavior), y: base.y };

        const parentId = attach.substring(6);
        if (!document.getElementById(`custom-panel-${parentId}`)) return base;
        const parent = getPanelVisualPos(parentId, visited);
        return {
            x: base.x + parent.x - (behavior.baseParentX ?? 0),
            y: base.y + parent.y - (behavior.baseParentY ?? 0)
        };
    }

    function pickThird(center, total, [start, middle, end]) {
        if (center < total / 3) return start;
        return center > (total * 2) / 3 ? end : middle;
    }

    function distanceFor(align, pos, size, total, endAlign) {
        if (align === endAlign) return total - (pos + size);
        if (align === 'center') return pos - total / 2;
        return pos;
    }

    /**
     * Builds anchored geometry for a panel at a layout position.
     * @param {{x: number, y: number}} pos Position relative to the panel's offsetParent.
     * @param {HTMLElement} el
     * @param {'left'|'right'|null} side Forced horizontal anchor for sidebar-attached panels.
     * @returns {object}
     */
    function buildGeometry(pos, el, side) {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        // A sidebar-attached panel must keep its gap to that edge when the window resizes, not drift with the center.
        const alignX = side || pickThird(pos.x + w / 2, window.innerWidth, ['left', 'center', 'right']);
        const alignY = pickThird(pos.y + h / 2, window.innerHeight, ['top', 'center', 'bottom']);
        return {
            alignX,
            alignY,
            distX: distanceFor(alignX, pos.x, w, window.innerWidth, 'right'),
            distY: distanceFor(alignY, pos.y, h, window.innerHeight, 'bottom'),
            x: pos.x,
            y: pos.y
        };
    }

    function getVisualOffset(el) {
        const parent = el.offsetParent;
        const rect = el.getBoundingClientRect();
        const parentRect = parent ? parent.getBoundingClientRect() : { left: 0, top: 0 };
        return {
            x: Math.round(rect.left - parentRect.left - (parent?.clientLeft || 0)),
            y: Math.round(rect.top - parentRect.top - (parent?.clientTop || 0))
        };
    }

    /**
     * Moves the panel's current on-screen position into its stored geometry and clears the transform,
     * so changing the attachment never makes the panel jump.
     * @returns {boolean} false when the panel is not laid out (hidden) and cannot be measured.
     */
    function bakeVisualPosition(panel, side) {
        const el = panel.element;
        // Panels are position: fixed, and Chromium always reports offsetParent = null for fixed elements,
        // so "hidden" is detected by the absence of layout boxes instead.
        if (!el || !el.isConnected || el.getClientRects().length === 0) return false;
        const pos = getVisualOffset(el);
        el.style.transform = '';
        const geom = buildGeometry(pos, el, side);
        panel._applyGeometry(geom);
        panel.emit('geometry-change', geom);
        return true;
    }

    /**
     * Records the reference offsets the attachment is measured from.
     * @param {object} panel PanelInstance.
     * @param {string} attach
     */
    function rebaseAttachment(panel, attach) {
        const behavior = panel?._behavior;
        if (!behavior) return;
        if (isPanelAttach(attach)) {
            const parent = getPanelVisualPos(attach.substring(6));
            behavior.baseParentX = parent.x;
            behavior.baseParentY = parent.y;
            return;
        }
        if (!isSide(attach)) return;
        behavior.baseSidebarOffset = SidebarTracker.getSideOffset(attach);
    }

    function resetAnchors(behavior) {
        delete behavior.baseSidebarOffset;
        delete behavior.baseParentX;
        delete behavior.baseParentY;
        // Leftover marker from the 2026-11-08 interim builds.
        delete behavior.anchorSchema;
    }

    /**
     * Changes a panel's attachment while keeping it where it is on screen.
     * @param {object} panel PanelInstance.
     * @param {string} attach 'none' | 'left' | 'right' | 'panel:<id>'.
     */
    function attachPanel(panel, attach) {
        const behavior = panel?._behavior;
        if (!behavior) return;
        const target = attach || 'none';
        if (isPanelAttach(target) && wouldCreateCycle(panel.id, target.substring(6))) return;
        resetAnchors(behavior);
        behavior.attachSidebar = target;
        rebaseAttachment(panel, target);
        bakeVisualPosition(panel, toSide(target));
        updateAllPanelsTransforms();
    }

    /**
     * Whether attaching `panelId` to `parentId` would close a loop in the parent chain.
     * @param {string} panelId
     * @param {string} parentId
     * @returns {boolean}
     */
    function wouldCreateCycle(panelId, parentId) {
        const seen = new Set();
        let current = parentId;
        while (current && !seen.has(current)) {
            if (current === panelId) return true;
            seen.add(current);
            const attach = window.PCMC_UI?.Toolbars?.getPanel(current)?._behavior?.attachSidebar;
            current = isPanelAttach(attach) ? attach.substring(6) : null;
        }
        return false;
    }

    /**
     * Detaches every panel attached to `parentId`, keeping each one where it is on screen.
     * @param {string} parentId
     */
    function detachChildren(parentId) {
        const panels = window.PCMC_UI?.Toolbars?.listPanels() ?? [];
        panels
            .filter(p => p._behavior?.attachSidebar === `panel:${parentId}`)
            .forEach(p => attachPanel(p, 'none'));
    }

    // Anchors are written only on user actions (drop, attach change): auto-rebasing at startup captured transient layouts.
    // A stale anchor must never push a panel off-screen where the user cannot grab it back.
    function clampDeltaToWindow(el, delta) {
        const parentLeft = el.offsetParent ? el.offsetParent.getBoundingClientRect().left : 0;
        const screenLeft = parentLeft + el.offsetLeft;
        const maxLeft = Math.max(0, window.innerWidth - el.offsetWidth);
        return Math.min(Math.max(screenLeft + delta, 0), maxLeft) - screenLeft;
    }

    function applySidebarTransform(panel) {
        if (!SidebarTracker.isReady) return;
        const el = panel.element;
        el.style.transform = `translateX(${clampDeltaToWindow(el, getSidebarDelta(panel._behavior))}px)`;
    }

    function applyParentTransform(panel, attach) {
        const el = panel.element;
        const parentId = attach.substring(6);
        if (!document.getElementById(`custom-panel-${parentId}`)) {
            el.style.transform = '';
            return;
        }
        const parent = getPanelVisualPos(parentId);
        const dx = parent.x - (panel._behavior.baseParentX ?? 0);
        const dy = parent.y - (panel._behavior.baseParentY ?? 0);
        el.style.transform = `translate(${dx}px, ${dy}px)`;
    }

    function applyPanelTransform(panel) {
        const el = panel.element;
        if (!el || el._isDragging || !panel._behavior) return;
        const attach = panel._behavior.attachSidebar;
        if (isPanelAttach(attach)) return applyParentTransform(panel, attach);
        if (isSide(attach)) return applySidebarTransform(panel);
        el.style.transform = '';
    }

    /** Re-applies attachment transforms to all panels; sidebar panels go first so children read settled parents. */
    function updateAllPanelsTransforms() {
        if (!window.PCMC_UI?.Toolbars) return;
        const panels = window.PCMC_UI.Toolbars.listPanels();
        const isChild = (p) => isPanelAttach(p._behavior?.attachSidebar);
        panels.filter(p => !isChild(p)).forEach(applyPanelTransform);
        panels.filter(isChild).forEach(applyPanelTransform);
    }

    function setupPanelDraggable(panelEl, panelInstance) {
        let isDragging = false;
        let startX, startY;
        let initialLeft, initialTop;
        let dragAxisLock = null;
        let guideX = null;
        let guideY = null;

        const startDrag = (e) => {
            isDragging = true;
            panelEl._isDragging = true;
            panelEl._isDragMoved = false;
            dragAxisLock = null;
            startX = e.clientX;
            startY = e.clientY;
            initialLeft = panelEl.offsetLeft;
            initialTop = panelEl.offsetTop;

            try {
                const style = window.getComputedStyle(panelEl);
                if (style && style.transform && style.transform !== 'none') {
                    const matrix = new DOMMatrix(style.transform);
                    if (matrix) {
                        initialLeft += matrix.m41;
                        initialTop += matrix.m42;
                    }
                }
            } catch (err) {
                console.error('[PCMC_Toolbars] Error reading transform matrix:', err);
            }
            // The attachment shift is cleared only once the panel really moves (see onMouseMove):
            // a plain click on a button must leave the panel where the sidebar put it.

            guideX = document.createElement('div');
            guideX.style.cssText = 'position:fixed; top:0; bottom:0; width:1px; background:rgb(var(--accent-500, 0,120,215)); opacity:0.6; z-index:9999999; pointer-events:none; display:none;';
            document.body.appendChild(guideX);

            guideY = document.createElement('div');
            guideY.style.cssText = 'position:fixed; left:0; right:0; height:1px; background:rgb(var(--accent-500, 0,120,215)); opacity:0.6; z-index:9999999; pointer-events:none; display:none;';
            document.body.appendChild(guideY);

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        };

        panelEl._startDrag = startDrag;

        panelEl.addEventListener('mousedown', (e) => {
            const data = panelInstance.getData();
            const isLocked = data.behavior ? data.behavior.isLocked : data.isLocked;
            const isEditing = data.behavior ? data.behavior.isEditing : data.isEditing;

            if (isLocked && !isEditing) return;
            if (e.target.closest('.custom-toolbar-resizer')) return;
            if (e.target.closest('.cell-remove-icon')) return;
            if (e.target.closest('.custom-toolbar-floating-btn')) return;
            if (e.target.closest('.custom-toolbar-floating-bar')) return;
            if (isEditing && e.target.closest('.custom-toolbar-cell')) return;

            startDrag(e);
        });

        function onMouseMove(e) {
            if (!isDragging) return;
            let dx = e.clientX - startX;
            let dy = e.clientY - startY;
            if (!panelEl._isDragMoved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
                panelEl._isDragMoved = true;
                panelEl.style.transform = '';
            }
            if (!panelEl._isDragMoved) return;

            if (e.shiftKey) {
                if (!dragAxisLock && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
                    dragAxisLock = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
                }
                if (dragAxisLock === 'x') dy = 0;
                else if (dragAxisLock === 'y') dx = 0;
            } else {
                dragAxisLock = null;
            }

            let newX = initialLeft + dx;
            let newY = initialTop + dy;

            newX = Math.max(0, Math.min(newX, window.innerWidth - panelEl.offsetWidth));
            newY = Math.max(0, Math.min(newY, window.innerHeight - panelEl.offsetHeight));

            if (e.altKey) {
                const snapThreshold = 15;
                let snapX = newX;
                let snapY = newY;
                let snappedX = false;
                let snappedY = false;
                let drawGuideX = null;
                let drawGuideY = null;

                const myW = panelEl.offsetWidth;
                const myH = panelEl.offsetHeight;

                const panels = document.querySelectorAll('.custom-toolbar-panel');
                for (const otherPanel of panels) {
                    if (otherPanel === panelEl) continue;

                    const otherRect = otherPanel.getBoundingClientRect();
                    const oL = otherRect.left;
                    const oT = otherRect.top;
                    const oR = otherRect.right;
                    const oB = otherRect.bottom;

                    if (dragAxisLock !== 'y' && !snappedX) {
                        if (Math.abs(newX - oL) < snapThreshold) { snapX = oL; snappedX = true; drawGuideX = oL; }
                        else if (Math.abs(newX - oR) < snapThreshold) { snapX = oR; snappedX = true; drawGuideX = oR; }
                        else if (Math.abs((newX + myW) - oL) < snapThreshold) { snapX = oL - myW; snappedX = true; drawGuideX = oL; }
                        else if (Math.abs((newX + myW) - oR) < snapThreshold) { snapX = oR - myW; snappedX = true; drawGuideX = oR; }
                    }

                    if (dragAxisLock !== 'x' && !snappedY) {
                        if (Math.abs(newY - oT) < snapThreshold) { snapY = oT; snappedY = true; drawGuideY = oT; }
                        else if (Math.abs(newY - oB) < snapThreshold) { snapY = oB; snappedY = true; drawGuideY = oB; }
                        else if (Math.abs((newY + myH) - oT) < snapThreshold) { snapY = oT - myH; snappedY = true; drawGuideY = oT; }
                        else if (Math.abs((newY + myH) - oB) < snapThreshold) { snapY = oB - myH; snappedY = true; drawGuideY = oB; }
                    }
                }
                newX = snapX;
                newY = snapY;

                if (snappedX && guideX) {
                    guideX.style.display = 'block';
                    guideX.style.left = `${drawGuideX}px`;
                } else if (guideX) {
                    guideX.style.display = 'none';
                }

                if (snappedY && guideY) {
                    guideY.style.display = 'block';
                    guideY.style.top = `${drawGuideY}px`;
                } else if (guideY) {
                    guideY.style.display = 'none';
                }
            } else {
                if (guideX) guideX.style.display = 'none';
                guideY && (guideY.style.display = 'none');
            }

            panelEl.style.right = 'auto';
            panelEl.style.bottom = 'auto';
            panelEl.style.left = `${newX}px`;
            panelEl.style.top = `${newY}px`;

            updateAllPanelsTransforms();
            if (panelEl._updateFloatingPos) panelEl._updateFloatingPos();
        }

        function onMouseUp() {
            if (!isDragging) return;
            isDragging = false;
            panelEl._isDragging = false;

            if (guideX) { guideX.remove(); guideX = null; }
            if (guideY) { guideY.remove(); guideY = null; }
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            if (!panelEl._isDragMoved) {
                // Tracker updates are skipped while the button is held; catch up with any sidebar change.
                updateAllPanelsTransforms();
                return;
            }

            const attach = panelInstance._behavior?.attachSidebar;
            rebaseAttachment(panelInstance, attach);
            bakeVisualPosition(panelInstance, toSide(attach));
            updateAllPanelsTransforms();
        }
    }

    function setupResizer(panelEl, panelInstance) {
        const resizer = panelEl.querySelector('.custom-toolbar-resizer');
        if (!resizer) return;

        let isResizing = false;
        let startX, initialWidth;

        resizer.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            isResizing = true;
            startX = e.clientX;
            initialWidth = panelEl.offsetWidth;

            const onMouseMove = (ev) => {
                if (!isResizing) return;
                const dx = ev.clientX - startX;
                const newWidth = initialWidth + dx;

                const pData = panelInstance.getData();
                const style = pData.style || {};
                const cellSize = style.btnSize || pData.btnSize || 32;
                const gap = style.gap !== undefined ? style.gap : (pData.gap !== undefined ? pData.gap : 4);
                const padding = style.padding !== undefined ? style.padding : (pData.padding !== undefined ? pData.padding : gap);
                const fullCell = cellSize + gap;

                const spaceForCols = newWidth - padding * 2 + gap - 2;
                const cols = Math.max(1, Math.round(spaceForCols / fullCell));
                const targetWidth = cols * fullCell - gap + padding * 2;

                if (pData.width !== targetWidth) {
                    panelInstance._applyWidth(targetWidth);
                    panelInstance.emit('geometry-change', { width: targetWidth });
                }

                if (panelEl._updateFloatingPos) panelEl._updateFloatingPos();
            };

            const onMouseUp = () => {
                if (!isResizing) return;
                isResizing = false;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
                panelInstance.emit('geometry-change', { width: panelEl.offsetWidth });
            };

            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        });
    }

    function setupItemDnD(btnEl, btnInfo, panelInstance, parentArray) {
        btnEl.draggable = true;

        btnEl.addEventListener('dragstart', (e) => {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', btnInfo.id);
            const pEl = panelInstance.element;
            if (pEl) pEl.dataset.draggedBtnId = btnInfo.id;
        });

        btnEl.addEventListener('dragend', () => {
            const pEl = panelInstance.element;
            if (pEl) {
                delete pEl.dataset.draggedBtnId;
                const cells = pEl.querySelectorAll('.custom-toolbar-cell');
                cells.forEach(c => { c.style.boxShadow = ''; });
            }
        });

        btnEl.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            const pEl = panelInstance.element;
            if (!pEl || pEl.dataset.draggedBtnId === btnInfo.id) return;

            const rect = btnEl.getBoundingClientRect();
            const nx = (e.clientX - rect.left) / rect.width - 0.5;
            const ny = (e.clientY - rect.top) / rect.height - 0.5;

            if (Math.abs(nx) > Math.abs(ny)) {
                if (nx > 0) btnEl.style.boxShadow = '2px 0 0 0 rgb(var(--accent-500))';
                else btnEl.style.boxShadow = '-2px 0 0 0 rgb(var(--accent-500))';
            } else {
                if (ny > 0) btnEl.style.boxShadow = '0 2px 0 0 rgb(var(--accent-500))';
                else btnEl.style.boxShadow = '0 -2px 0 0 rgb(var(--accent-500))';
            }
        });

        btnEl.addEventListener('dragleave', () => {
            btnEl.style.boxShadow = '';
        });

        btnEl.addEventListener('drop', (e) => {
            e.preventDefault();
            e.stopPropagation();
            btnEl.style.boxShadow = '';

            const draggedId = e.dataTransfer.getData('text/plain');
            if (!draggedId || draggedId === btnInfo.id) return;

            const items = panelInstance._items;
            let draggedIndex = -1;
            let sourceArray = null;

            if (items.find(b => b.id === draggedId)) {
                draggedIndex = items.findIndex(b => b.id === draggedId);
                sourceArray = items;
            } else {
                for (const group of items) {
                    if (group.type === 'group' && group.children) {
                        const idx = group.children.findIndex(b => b.id === draggedId);
                        if (idx !== -1) {
                            draggedIndex = idx;
                            sourceArray = group.children;
                            break;
                        }
                    }
                }
            }

            if (btnInfo.type === 'group' && sourceArray) {
                const item = sourceArray[draggedIndex];
                if (item && item.type !== 'separator' && item.type !== 'spacer' && item.type !== 'group') {
                    sourceArray.splice(draggedIndex, 1);
                    btnInfo.children = btnInfo.children || [];
                    btnInfo.children.push(item);
                    panelInstance.rerender();
                    panelInstance.emit('item-move', { item, targetGroup: btnInfo });
                    return;
                }
            }

            const targetIndex = parentArray.findIndex(b => b.id === btnInfo.id);
            if (draggedIndex === -1 || targetIndex === -1 || !sourceArray) return;

            const rect = btnEl.getBoundingClientRect();
            const nx = (e.clientX - rect.left) / rect.width - 0.5;
            const ny = (e.clientY - rect.top) / rect.height - 0.5;

            const itemToMove = sourceArray.splice(draggedIndex, 1)[0];
            let newInsertIndex = targetIndex;

            if (sourceArray === parentArray && draggedIndex < targetIndex) {
                newInsertIndex--;
            }

            const insertAfter = (Math.abs(nx) > Math.abs(ny) && nx > 0) || (Math.abs(ny) >= Math.abs(nx) && ny > 0);
            if (insertAfter) newInsertIndex++;

            parentArray.splice(newInsertIndex, 0, itemToMove);
            panelInstance.rerender();
            panelInstance.emit('item-move', { item: itemToMove, sourceIndex: draggedIndex, targetIndex: newInsertIndex });
        });

        const pEl = panelInstance.element;
        const grid = pEl ? pEl.querySelector('.custom-toolbar-grid') : null;
        if (grid && !grid._hasGridDnD) {
            grid._hasGridDnD = true;
            grid.addEventListener('dragover', (e) => {
                if (e.target === grid) {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                }
            });
            grid.addEventListener('drop', (e) => {
                if (e.target !== grid) return;
                e.preventDefault();
                e.stopPropagation();
                const draggedId = e.dataTransfer.getData('text/plain');
                if (!draggedId) return;
                const items = panelInstance._items;
                const idx = items.findIndex(b => b.id === draggedId);
                if (idx !== -1) {
                    const itemToMove = items.splice(idx, 1)[0];
                    items.push(itemToMove);
                    panelInstance.rerender();
                    panelInstance.emit('item-move', { item: itemToMove, sourceIndex: idx, targetIndex: items.length - 1 });
                }
            });
        }
    }

    PCMC_INTERNAL.ToolbarInteract = {
        SidebarTracker,
        getPanelVisualPos,
        updateAllPanelsTransforms,
        attachPanel,
        detachChildren,
        wouldCreateCycle,
        setupPanelDraggable,
        setupResizer,
        setupItemDnD
    };
})();
