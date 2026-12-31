// #core/command_dialog.js
// Centralized Command Dialog Engine for Plasticity Viewport Overlays
// Provides singleton lifecycle, native overlap observer, Escape interceptor, input isolation, and declarative UI DSL
;(function() {
    'use strict';

    window.PCMC_UI = window.PCMC_UI || {};
    window.PCMC_UI.DIALOG_API_VERSION = 1;

    // ── 1. SINGLETON STATE & GLOBAL WATCHERS ──────────────────────────────────────
    let activeDialog = null;
    let nativeWatcher = null;
    let globalEscapeRegistered = false;

    /**
     * Closes the active command dialog cleanly
     * @param {string} reason - 'cancel' | 'apply' | 'escape' | 'native-overlap' | 'replaced'
     */
    function closeActiveDialog(reason = 'cancel') {
        if (!activeDialog) return;
        activeDialog.close(reason);
    }

    /**
     * Initializes global Escape listener once
     */
    function ensureGlobalEscapeListener() {
        if (globalEscapeRegistered) return;
        globalEscapeRegistered = true;
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && activeDialog) {
                e.preventDefault();
                e.stopPropagation();
                closeActiveDialog('escape');
            }
        }, true);
    }

    /**
     * Observes native command-log emergence to close custom dialog on collision
     */
    function ensureNativeCommandWatcher() {
        if (nativeWatcher) return;
        nativeWatcher = new MutationObserver(() => {
            if (!activeDialog) return;
            const nativeLog = document.querySelector('command-log');
            if (nativeLog && nativeLog.offsetParent !== null) {
                const elements = nativeLog.querySelectorAll('*');
                const hasNativeDialog = Array.from(elements).some(el => el.tagName && el.tagName.endsWith('-DIALOG'));
                if (hasNativeDialog) {
                    closeActiveDialog('native-overlap');
                }
            }
        });
        nativeWatcher.observe(document.body, { childList: true, subtree: true });
    }

    // ── 2. SELECTION SNAPSHOT HELPER ─────────────────────────────────────────────
    function captureSelectionSnapshot() {
        try {
            const Bridge = window.PCMC_Editor;
            const editor = window.__editor || Bridge?._editor;
            const selected = editor?.selection?.selected;
            if (!selected) return null;
            return {
                solids: selected.solids ? new Set(selected.solids) : new Set(),
                sheets: selected.sheets ? new Set(selected.sheets) : new Set(),
                curves: selected.curves ? new Set(selected.curves) : new Set(),
                faces: selected.faces ? new Set(selected.faces) : new Set(),
                edges: selected.edges ? new Set(selected.edges) : new Set(),
                vertices: selected.vertices ? new Set(selected.vertices) : new Set(),
                selectedIds: Bridge?.getSelectedIds ? [...Bridge.getSelectedIds()] : [],
                selectedViaInspector: Bridge?.selectedViaInspector ? new Set(Bridge.selectedViaInspector) : new Set()
            };
        } catch (err) {
            console.warn('[CommandDialog] Failed to capture selection snapshot:', err);
            return null;
        }
    }

    function restoreSelectionSnapshot(snap) {
        if (!snap) return;
        try {
            const Bridge = window.PCMC_Editor;
            const editor = window.__editor || Bridge?._editor;
            const selected = editor?.selection?.selected;
            if (!selected) return;

            selected.removeAll?.();

            // Choose the adder by existence, not by return value: addSolid() returns undefined,
            // so `addSolid(v) || add(v)` used to add every item twice.
            const pickAdder = (specific, owner) => (typeof specific === 'function' ? specific.bind(owner)
                : (typeof selected.add === 'function' ? selected.add.bind(selected) : null));
            const restore = (items, adder) => { if (items && adder) items.forEach(v => adder(v)); };
            restore(snap.solids, pickAdder(selected.addSolid, selected));
            restore(snap.sheets, pickAdder(selected.addSheet, selected));
            restore(snap.curves, pickAdder(selected.addCurve, selected));
            restore(snap.faces, pickAdder(selected.faces?.add, selected.faces));
            restore(snap.edges, pickAdder(selected.edges?.add, selected.edges));
            restore(snap.vertices, pickAdder(selected.vertices?.add, selected.vertices));

            if (Bridge?.selectedViaInspector && snap.selectedViaInspector) {
                Bridge.selectedViaInspector.clear();
                snap.selectedViaInspector.forEach(id => Bridge.selectedViaInspector.add(id));
            }

            editor.signals?.selectionChanged?.dispatch?.();
            editor.signals?.selectionDelta?.dispatch?.();
            const vp = Bridge?.getViewport ? Bridge.getViewport() : null;
            if (vp) vp.needsRender = true;
        } catch (err) {
            console.warn('[CommandDialog] Failed to restore selection snapshot:', err);
        }
    }

    // ── 3. DIALOG STYLES INJECTION ──────────────────────────────────────────────
    function ensureDialogStyles() {
        if (document.getElementById('pcmc-command-dialog-styles')) return;
        const style = document.createElement('style');
        style.id = 'pcmc-command-dialog-styles';
        style.textContent = `
            .pcmc-command-dialog-root input[type="range"] {
                -webkit-appearance: none;
                appearance: none;
                width: 100%;
                height: 4px;
                background: rgb(var(--neutral-600, 75 85 99) / var(--pcmc-neutral-600-opacity, 0.8));
                border-radius: 2px;
                outline: none;
                margin: 6px 0;
                cursor: pointer;
            }
            .pcmc-command-dialog-root input[type="range"]::-webkit-slider-thumb {
                -webkit-appearance: none;
                appearance: none;
                width: 14px;
                height: 14px;
                border-radius: 50%;
                background: rgb(var(--accent-500, 59 130 246) / var(--pcmc-accent-500-opacity, 1));
                cursor: pointer;
                transition: transform 0.1s, background 0.1s;
                box-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
            }
            .pcmc-command-dialog-root input[type="range"]::-webkit-slider-thumb:hover {
                transform: scale(1.15);
                background: rgb(var(--accent-400, 96 165 250) / var(--pcmc-accent-400-opacity, 1));
            }
            .pcmc-command-dialog-root input[type="range"]::-webkit-slider-thumb:active {
                transform: scale(1.2);
                background: rgb(var(--accent-300, 147 197 253) / var(--pcmc-accent-300-opacity, 1));
            }
            .pcmc-slider-num-input::-webkit-outer-spin-button,
            .pcmc-slider-num-input::-webkit-inner-spin-button {
                -webkit-appearance: none;
                margin: 0;
            }
            .pcmc-slider-num-input {
                -moz-appearance: textfield;
                text-align: right !important;
                padding: 1px 5px !important;
                font-size: 11px !important;
                height: 20px !important;
                box-sizing: border-box !important;
            }
        `;
        document.head.appendChild(style);
    }

    // ── 4. INPUT ISOLATION UTILITIES ─────────────────────────────────────────────
    function isolateInput(input) {
        if (!input) return;
        if (window.PCMC_UI && typeof window.PCMC_UI.preventGlobalHotkeys === 'function') {
            window.PCMC_UI.preventGlobalHotkeys(input);
        } else {
            ['keydown', 'keyup', 'keypress'].forEach(evt => {
                input.addEventListener(evt, e => e.stopPropagation());
            });
        }
    }

    function bindNumericWheel(input, onChange, opts = {}) {
        if (!input) return;
        isolateInput(input);
        input.dataset.wheelEnhanced = 'true';

        const min = opts.min !== undefined ? opts.min : -Infinity;
        const max = opts.max !== undefined ? opts.max : Infinity;
        const step = opts.step !== undefined ? opts.step : 1;
        const shiftMult = opts.shiftMultiplier !== undefined ? opts.shiftMultiplier : 5;
        const altDiv = opts.altDivisor !== undefined ? opts.altDivisor : 10;

        const parseVal = () => {
            let v = parseFloat(String(input.value).replace(',', '.')) || 0;
            if (opts.integer) v = Math.round(v);
            return Math.max(min, Math.min(max, v));
        };

        input.addEventListener('input', () => {
            onChange(parseVal(), false);
        });

        const commit = () => {
            const v = parseVal();
            input.value = String(v);
            onChange(v, true);
        };
        input.addEventListener('change', commit);
        input.addEventListener('blur', commit);

        input.addEventListener('wheel', (e) => {
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();

            const delta = (e.deltaY !== 0 ? e.deltaY : e.deltaX) < 0 ? 1 : -1;
            let mult = 1;
            if (e.shiftKey) mult = shiftMult;
            else if (e.altKey) mult = 1 / altDiv;

            let cur = parseVal();
            let next = cur + (delta * step * mult);
            if (opts.integer) next = Math.round(next);
            else next = Math.round(next * 10000) / 10000;
            next = Math.max(min, Math.min(max, next));

            input.value = String(next);
            onChange(next, true);
        }, { capture: true, passive: false });
    }

    // ── 4. ICONS ASSETS ─────────────────────────────────────────────────────────
    /** Span with a text-only child; labels can carry user data. */
    function textNodeSpan(className, text) {
        const span = document.createElement('span');
        span.className = className;
        span.textContent = text == null ? '' : String(text);
        return span;
    }

    /** Standard dialog row label: outer flex span with a text span inside. */
    function textLabel(text) {
        const outer = document.createElement('span');
        outer.className = 'flex flex-1 gap-1 items-center h-6 text-black-300';
        outer.appendChild(textNodeSpan('', text));
        return outer;
    }

    const ICONS = {
        chevron: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" style="transition: transform 75ms ease-in-out;"><path d="M8 11.0508C7.75977 11.0508 7.56055 10.957 7.36719 10.7695L2.96094 6.25781C2.81445 6.10547 2.73242 5.92383 2.73242 5.70703C2.73242 5.26758 3.08398 4.91016 3.51758 4.91016C3.74023 4.91016 3.93945 5.00391 4.09766 5.16211L8.00586 9.16992L11.9023 5.16211C12.0605 5.00391 12.2656 4.91016 12.4766 4.91016C12.916 4.91016 13.2676 5.26758 13.2676 5.70703C13.2676 5.92383 13.1914 6.10547 13.0391 6.25781L8.63281 10.7637C8.44531 10.957 8.24023 11.0508 8 11.0508Z" fill="currentColor"></path></svg>`,
        checkmark: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" clip-rule="evenodd" d="M13.5046 3.44505C13.8111 3.72368 13.8337 4.19802 13.555 4.50451L6.70848 12.0357C6.16506 12.6335 5.20586 12.5665 4.75077 11.899L2.3804 8.42251C2.14706 8.08027 2.23534 7.61368 2.57757 7.38033C2.9198 7.14699 3.3864 7.23527 3.61974 7.5775L5.81166 10.7923L12.4451 3.4955C12.7237 3.18901 13.1981 3.16642 13.5046 3.44505Z" fill="currentColor"></path></svg>`,
        clear: `<svg width="16" height="16" class="size-3" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3.44166 12.334C3.14869 12.0469 3.16041 11.5489 3.4358 11.2735L6.92798 7.77541L3.4358 4.28323C3.16041 4.00783 3.15455 3.51565 3.44166 3.22268C3.72877 2.92971 4.22681 2.94143 4.50806 3.21682L8.00025 6.70901L11.4866 3.21682C11.7737 2.92971 12.26 2.93557 12.553 3.22268C12.846 3.51565 12.846 4.00198 12.5588 4.28908L9.07252 7.77541L12.5588 11.2676C12.846 11.5547 12.8401 12.041 12.553 12.334C12.2659 12.627 11.7737 12.627 11.4866 12.3399L8.00025 8.84768L4.50806 12.3399C4.22681 12.6153 3.73462 12.627 3.44166 12.334Z" fill="currentColor"></path></svg>`,
        checkboxCheck: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3.33301 8.66797L5.99967 11.3346L12.6663 4.66797" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>`,
        enter: `<svg width="10" height="16" viewBox="0 0 10 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M 3.26615 12.1217 C 3.1108 12.1217 2.94543 12.0566 2.82517 11.9313 L 0.680401 9.81661 C 0.565145 9.70636 0.5 9.53097 0.5 9.3656 C 0.5 9.20024 0.565145 9.02986 0.680401 8.9146 L 2.82517 6.7999 C 2.94543 6.67963 3.1108 6.60948 3.26615 6.60948 C 3.62194 6.60948 3.85746 6.86004 3.85746 7.19578 C 3.85746 7.3862 3.77728 7.51649 3.66704 7.63175 L 2.93541 8.33832 L 2.36915 8.79433 L 3.25111 8.75424 H 7.81125 C 8.16203 8.75424 8.30234 8.61393 8.30234 8.26315 V 6.09333 C 8.30234 5.73754 8.16203 5.60224 7.81125 5.60224 H 5.78174 C 5.42595 5.60224 5.16036 5.32663 5.16036 4.98587 C 5.16036 4.65012 5.42595 4.37451 5.78174 4.37451 H 7.86637 C 9.00891 4.37451 9.5 4.87061 9.5 6.01315 V 8.34333 C 9.5 9.48587 9.00891 9.97696 7.86637 9.97696 H 3.25111 L 2.36915 9.93687 L 2.93541 10.3929 L 3.66704 11.1045 C 3.77728 11.2147 3.85746 11.35 3.85746 11.5404 C 3.85746 11.8762 3.62194 12.1217 3.26615 12.1217 Z" fill="currentColor"></path></svg>`
    };

    // ── 5. COMMAND DIALOG CLASS ──────────────────────────────────────────────────
    class CommandDialogInstance {
        constructor(config) {
            this.config = Object.assign({
                id: 'dialog-' + Math.random().toString(36).substring(2, 9),
                title: 'Command',
                icon: null,
                schema: [],
                width: 'w-command-dialog',
                autoSnapshot: true,
                onPreview: null,
                onApply: null,
                onCancel: null
            }, config);

            this.state = {};
            this.domElement = null;
            this.isOpen = false;
            this._selectionSnapshot = null;
            this._controls = new Map(); // key -> { update(val), getVal() }
            this._visibilityTrackers = []; // array of { item, element }
            this._infoTrackers = []; // array of { item, element }

            this._initDefaultState();
        }

        _initDefaultState() {
            const traverse = (items) => {
                items.forEach(item => {
                    if (item.key) {
                        this.state[item.key] = (item.value !== undefined) ? item.value : (item.default !== undefined ? item.default : null);
                    }
                    if (item.children && Array.isArray(item.children)) {
                        traverse(item.children);
                    }
                });
            };
            traverse(this.config.schema);
            this._initialState = JSON.parse(JSON.stringify(this.state));
        }

        getState() {
            return JSON.parse(JSON.stringify(this.state));
        }

        _updateTrackers() {
            if (this._visibilityTrackers) {
                this._visibilityTrackers.forEach(({ item, element }) => {
                    if (typeof item.visible === 'function') {
                        const isVis = item.visible(this.state);
                        element.classList.toggle('hidden', !isVis);
                    }
                });
            }
            if (this._infoTrackers) {
                this._infoTrackers.forEach(({ item, element }) => {
                    if (typeof item.text === 'function') {
                        element.innerHTML = item.text(this.state);
                    }
                });
            }
        }

        setState(partialState, triggerPreview = true) {
            if (!partialState || typeof partialState !== 'object') return;
            Object.assign(this.state, partialState);

            for (const [key, val] of Object.entries(partialState)) {
                if (this._controls.has(key)) {
                    this._controls.get(key).update(val);
                }
            }

            this._updateTrackers();

            if (triggerPreview && typeof this.config.onPreview === 'function') {
                this.config.onPreview(this.getState(), null);
            }
        }

        _notifyChange(key) {
            this._updateTrackers();
            if (typeof this.config.onPreview === 'function') {
                this.config.onPreview(this.getState(), key);
            }
        }

        // ── COMPONENT RENDERING ──────────────────────────────────────────────────
        _renderHeader() {
            const header = document.createElement('div');
            header.className = 'flex h-4 items-center justify-between rounded-lg bg-transparent text-black-500';

            const titleWrap = document.createElement('span');
            titleWrap.className = 'select-none text-overline text-black-400 line-clamp-1 flex items-center gap-1.5';
            if (this.config.icon) {
                const iconSpan = document.createElement('span');
                iconSpan.className = 'inline-flex items-center shrink-0 size-3.5';
                iconSpan.innerHTML = this.config.icon;
                titleWrap.appendChild(iconSpan);
            }
            const titleText = document.createElement('span');
            titleText.textContent = this.config.title;
            titleWrap.appendChild(titleText);
            header.appendChild(titleWrap);

            const actionsWrap = document.createElement('span');
            actionsWrap.className = 'flex items-center gap-1';

            const collapseBtn = document.createElement('button');
            collapseBtn.tabIndex = -1;
            collapseBtn.className = 'pcmc-collapse-btn inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 disabled:bg-transparent disabled:text-black-600 h-6 w-auto';
            collapseBtn.setAttribute('data-pcmc-dialog-btn', 'true');
            collapseBtn.setAttribute('data-pcmc-no-dock', 'true');
            collapseBtn.innerHTML = ICONS.chevron;

            actionsWrap.appendChild(collapseBtn);
            header.appendChild(actionsWrap);

            return { header, collapseBtn };
        }

        _renderPrompt(item) {
            const el = document.createElement('plasticity-prompt');
            el.setAttribute('label', item.label || '');

            const isWaiting = !this.state[item.key];
            const container = document.createElement('div');
            container.className = `group/prompt flex items-center h-10 px-2 justify-between rounded cursor-pointer ${
                isWaiting ? 'bg-black-100-alpha border border-accent-900/25' : 'bg-black-50-alpha'
            }`;

            const left = document.createElement('div');
            left.className = 'flex items-center gap-2 w-full';

            const indicator = document.createElement('div');
            indicator.className = `pcmc-prompt-indicator size-4 rounded-full ${
                isWaiting ? 'bg-accent-800' : 'bg-accent-600 text-white flex items-center justify-center'
            }`;
            if (!isWaiting) indicator.innerHTML = ICONS.checkmark;

            const textBlock = document.createElement('div');
            textBlock.className = 'flex-1 flex flex-col w-full';

            const topRow = document.createElement('div');
            topRow.className = 'flex items-center justify-between';

            const labelEl = document.createElement('div');
            labelEl.className = 'text-base-emphasized text-black-300-alpha';
            labelEl.textContent = item.label || 'Select geometry';
            topRow.appendChild(labelEl);

            const countWrapper = document.createElement('span');
            countWrapper.className = `pcmc-prompt-count-wrapper ${isWaiting ? 'hidden' : ''}`;
            const countText = document.createElement('div');
            countText.className = 'text-black-400 text-right text-xs text-emphasized pcmc-prompt-count';
            const getBadgeText = () => typeof item.badge === 'function' ? item.badge(this.state) : (item.badge || 'Selected');
            countText.textContent = getBadgeText();
            countWrapper.appendChild(countText);
            topRow.appendChild(countWrapper);

            const clearBtn = document.createElement('button');
            clearBtn.tabIndex = -1;
            clearBtn.setAttribute('data-pcmc-dialog-btn', 'true');
            clearBtn.setAttribute('data-pcmc-no-dock', 'true');
            clearBtn.className = 'pcmc-prompt-clear shrink-0 items-center justify-center gap-2 active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent text-black-400 size-4 rounded-full hidden group-hover/prompt:block p-0.5';
            clearBtn.innerHTML = ICONS.clear;
            topRow.appendChild(clearBtn);

            textBlock.appendChild(topRow);

            if (item.subtitle) {
                const sub = document.createElement('div');
                sub.className = 'text-black-500 text-emphasized truncate pr-1 text-xs';
                sub.textContent = item.subtitle;
                textBlock.appendChild(sub);
            }

            left.appendChild(indicator);
            left.appendChild(textBlock);
            container.appendChild(left);
            el.appendChild(container);

            const updateVisual = (val) => {
                if (!val) {
                    indicator.className = 'pcmc-prompt-indicator size-4 rounded-full bg-accent-800';
                    indicator.innerHTML = '';
                    container.className = 'group/prompt flex items-center h-10 px-2 justify-between rounded cursor-pointer bg-black-100-alpha border border-accent-900/25';
                    countWrapper.classList.add('hidden');
                } else {
                    indicator.className = 'pcmc-prompt-indicator size-4 rounded-full bg-accent-600 text-white flex items-center justify-center';
                    indicator.innerHTML = ICONS.checkmark;
                    container.className = 'group/prompt flex items-center h-10 px-2 justify-between rounded cursor-pointer bg-black-50-alpha';
                    countWrapper.classList.remove('hidden');
                    countText.textContent = getBadgeText();
                }
            };

            container.onclick = (e) => {
                if (clearBtn.contains(e.target)) return;
                this.state[item.key] = !this.state[item.key];
                updateVisual(this.state[item.key]);
                this._notifyChange(item.key);
                if (typeof item.onClick === 'function') item.onClick(this.state[item.key], this);
            };

            clearBtn.onclick = (e) => {
                e.stopPropagation();
                this.state[item.key] = false;
                updateVisual(false);
                this._notifyChange(item.key);
                if (typeof item.onClear === 'function') item.onClear(this);
            };

            this._controls.set(item.key, {
                update: (val) => updateVisual(val),
                getVal: () => this.state[item.key]
            });

            return el;
        }

        _renderAccordion(item) {
            const accordion = document.createElement('div');
            accordion.className = 'detail-accordion';

            const header = document.createElement('div');
            header.className = 'flex justify-between items-center cursor-pointer text-black-500 text-overline select-none py-1';
            
            const titleSpan = document.createElement('span');
            titleSpan.className = 'text-black-400 line-clamp-1';
            titleSpan.textContent = item.title || 'Settings';
            header.appendChild(titleSpan);

            const chevronSpan = document.createElement('div');
            chevronSpan.className = 'mr-1';
            chevronSpan.innerHTML = ICONS.chevron;
            const chevronSvg = chevronSpan.querySelector('svg');
            header.appendChild(chevronSpan);

            const isCollapsed = item.collapsed === true;
            if (isCollapsed && chevronSvg) chevronSvg.style.transform = 'rotate(-90deg)';

            const grid = document.createElement('div');
            grid.className = `grid transition-[grid-template-rows] duration-75 ease-in-out ${
                isCollapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'
            }`;

            const overflowWrapper = document.createElement('div');
            overflowWrapper.className = 'overflow-hidden';

            const innerContainer = document.createElement('div');
            innerContainer.className = 'mt-2 flex flex-col gap-2';

            if (item.children && Array.isArray(item.children)) {
                item.children.forEach(child => {
                    const childEl = this._renderItem(child);
                    if (childEl) innerContainer.appendChild(childEl);
                });
            }

            overflowWrapper.appendChild(innerContainer);
            grid.appendChild(overflowWrapper);

            header.onclick = () => {
                const expanded = grid.classList.contains('grid-rows-[1fr]');
                if (expanded) {
                    grid.classList.replace('grid-rows-[1fr]', 'grid-rows-[0fr]');
                    if (chevronSvg) chevronSvg.style.transform = 'rotate(-90deg)';
                } else {
                    grid.classList.replace('grid-rows-[0fr]', 'grid-rows-[1fr]');
                    if (chevronSvg) chevronSvg.style.transform = '';
                }
            };

            accordion.appendChild(header);
            accordion.appendChild(grid);
            return accordion;
        }

        _renderNumber(item) {
            const row = document.createElement('div');
            row.className = 'flex flex-col';

            if (item.label) {
                const labelRow = document.createElement('div');
                labelRow.className = 'flex';
                labelRow.appendChild(textLabel(item.label));
                row.appendChild(labelRow);
            }

            const inputWrapper = document.createElement('div');
            inputWrapper.className = 'relative flex flex-row justify-between w-full h-6 rounded';

            const input = document.createElement('input');
            input.type = 'text';
            input.className = 'hover:bg-black-100-alpha bg-black-50-alpha disabled:bg-black-50-alpha peer flex items-center px-1.75 py-1 text-center font-medium text-black-300 placeholder:font-normal placeholder:text-black-400 focus-visible:bg-black-800-alpha focus-visible:shadow-inner-hover focus-visible:outline-none disabled:text-black-600 disabled:placeholder:text-black-600 cursor-col-resize w-full h-6 rounded text-xs';
            input.value = String(this.state[item.key] !== undefined ? this.state[item.key] : 0);

            bindNumericWheel(input, (val, committed) => {
                this.state[item.key] = val;
                this._notifyChange(item.key);
            }, item);

            inputWrapper.appendChild(input);

            if (item.unit) {
                const unitBadge = document.createElement('div');
                unitBadge.className = 'absolute right-1.5 top-0 bottom-0 flex items-center pointer-events-none text-black-500 text-xs';
                unitBadge.textContent = item.unit;
                inputWrapper.appendChild(unitBadge);
            }

            row.appendChild(inputWrapper);

            this._controls.set(item.key, {
                update: (val) => { input.value = String(val); },
                getVal: () => this.state[item.key]
            });

            return row;
        }

        _renderSlider(item) {
            const row = document.createElement('div');
            row.className = 'flex flex-col gap-1';

            const headerRow = document.createElement('div');
            headerRow.className = 'flex justify-between items-center h-5';

            const labelEl = document.createElement('span');
            labelEl.className = 'text-black-300 text-xs';
            labelEl.textContent = item.label || '';
            headerRow.appendChild(labelEl);

            const curVal = this.state[item.key] !== undefined ? this.state[item.key] : (item.min || 0);

            // Right side: interactive numeric input + optional unit
            const rightWrap = document.createElement('div');
            rightWrap.className = 'flex items-center gap-1 shrink-0';

            const numInput = document.createElement('input');
            numInput.type = 'text';
            numInput.className = 'pcmc-input pcmc-input-filled pcmc-slider-num-input';
            const calcWidth = Math.max(38, Math.min(60, String(item.max !== undefined ? item.max : 100).length * 8 + 14));
            numInput.style.cssText = `width:${calcWidth}px; height:20px; text-align:right; padding:1px 5px; font-size:11px; font-family:inherit; font-weight:500; box-sizing:border-box;`;
            numInput.value = String(curVal);

            const slider = document.createElement('input');
            slider.type = 'range';
            slider.min = item.min !== undefined ? item.min : 0;
            slider.max = item.max !== undefined ? item.max : 100;
            slider.step = item.step !== undefined ? item.step : 1;
            slider.value = curVal;
            slider.className = 'w-full';

            isolateInput(slider);

            const updateValue = (val, trigger = true) => {
                let v = item.integer ? Math.round(val) : Math.round(val * 1000) / 1000;
                const min = item.min !== undefined ? item.min : -Infinity;
                const max = item.max !== undefined ? item.max : Infinity;
                v = Math.max(min, Math.min(max, v));
                this.state[item.key] = v;
                slider.value = String(v);
                numInput.value = String(v);
                if (trigger) this._notifyChange(item.key);
            };

            bindNumericWheel(numInput, (val, committed) => {
                updateValue(val, true);
            }, {
                min: item.min !== undefined ? item.min : 0,
                max: item.max !== undefined ? item.max : 100,
                step: item.step !== undefined ? item.step : 1,
                integer: !!item.integer,
                shiftMultiplier: item.shiftMultiplier || 5,
                altDivisor: item.altDivisor || 10
            });

            slider.addEventListener('input', () => {
                const val = item.integer ? parseInt(slider.value, 10) : parseFloat(slider.value);
                this.state[item.key] = val;
                numInput.value = String(val);
                this._notifyChange(item.key);
            });

            slider.addEventListener('wheel', (e) => {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                const delta = (e.deltaY !== 0 ? e.deltaY : e.deltaX) < 0 ? 1 : -1;
                let step = item.step !== undefined ? item.step : 1;
                if (e.shiftKey) step *= (item.shiftMultiplier || 5);
                else if (e.altKey) step /= (item.altDivisor || 10);
                let cur = parseFloat(slider.value) || 0;
                updateValue(cur + delta * step, true);
            }, { capture: true, passive: false });

            rightWrap.appendChild(numInput);

            if (item.unit) {
                const unitEl = document.createElement('span');
                unitEl.className = 'text-black-400 text-xs font-mono select-none';
                unitEl.textContent = item.unit;
                rightWrap.appendChild(unitEl);
            }

            headerRow.appendChild(rightWrap);
            row.appendChild(headerRow);
            row.appendChild(slider);

            this._controls.set(item.key, {
                update: (val) => {
                    slider.value = String(val);
                    numInput.value = String(val);
                },
                getVal: () => this.state[item.key]
            });

            return row;
        }

        _renderXYZ(item) {
            const row = document.createElement('div');
            row.className = 'flex flex-col';

            if (item.label) {
                const labelRow = document.createElement('div');
                labelRow.className = 'flex';
                labelRow.appendChild(textLabel(item.label));
                row.appendChild(labelRow);
            }

            const inputsRow = document.createElement('div');
            inputsRow.className = 'flex flex-row gap-1';

            const axes = ['x', 'y', 'z'];
            const valObj = (this.state[item.key] && typeof this.state[item.key] === 'object') ? this.state[item.key] : { x: 0, y: 0, z: 0 };
            const axisInputs = {};

            axes.forEach(axis => {
                const wrap = document.createElement('div');
                wrap.className = 'relative flex flex-row justify-between w-full h-6 rounded';

                const input = document.createElement('input');
                input.type = 'text';
                input.className = 'hover:bg-black-100-alpha bg-black-50-alpha disabled:bg-black-50-alpha peer flex items-center px-1.75 py-1 text-center font-medium text-black-300 placeholder:font-normal placeholder:text-black-400 focus-visible:bg-black-800-alpha focus-visible:shadow-inner-hover focus-visible:outline-none disabled:text-black-600 disabled:placeholder:text-black-600 cursor-col-resize w-full h-6 rounded text-xs';
                input.value = String(valObj[axis] !== undefined ? valObj[axis] : 0);

                bindNumericWheel(input, (val) => {
                    valObj[axis] = val;
                    this.state[item.key] = { ...valObj };
                    this._notifyChange(item.key);
                }, item);

                wrap.appendChild(input);

                const badge = document.createElement('div');
                badge.className = `absolute left-1.5 top-0 bottom-0 flex items-center pointer-events-none text-xs font-semibold ${
                    axis === 'x' ? 'text-red-400' : (axis === 'y' ? 'text-green-400' : 'text-blue-400')
                }`;
                badge.textContent = axis.toUpperCase();
                wrap.appendChild(badge);

                inputsRow.appendChild(wrap);
                axisInputs[axis] = input;
            });

            row.appendChild(inputsRow);

            this._controls.set(item.key, {
                update: (newObj) => {
                    if (!newObj) return;
                    axes.forEach(ax => {
                        if (newObj[ax] !== undefined && axisInputs[ax]) {
                            axisInputs[ax].value = String(newObj[ax]);
                        }
                    });
                },
                getVal: () => this.state[item.key]
            });

            return row;
        }

        _renderSegmented(item) {
            const row = document.createElement('div');
            row.className = 'flex flex-col gap-1';

            if (item.label) {
                const lbl = document.createElement('span');
                lbl.className = 'text-black-400 text-overline';
                lbl.textContent = item.label;
                row.appendChild(lbl);
            }

            const bar = document.createElement('div');
            bar.className = 'flex bg-black-50-alpha rounded p-0 gap-0 w-full px-0 pcmc-segmented-control';

            const buttons = [];
            (item.options || []).forEach((opt, idx, arr) => {
                const wrap = document.createElement('div');
                wrap.className = 'group/wrapper border-transparent w-full cursor-pointer min-w-0 border-y-0 border-x-0';

                const btn = document.createElement('button');
                btn.tabIndex = -1;
                btn.setAttribute('data-pcmc-dialog-btn', 'true');
                btn.setAttribute('data-pcmc-no-dock', 'true');
                btn.value = String(opt.value);

                const isFirst = idx === 0;
                const isLast = idx === arr.length - 1;
                const roundClass = isFirst ? '!rounded-l' : (isLast ? '!rounded-r' : '');

                const isActive = this.state[item.key] === opt.value;
                btn.className = `relative flex w-full items-center justify-center transition-colors duration-[60ms] group-active/wrapper:bg-black-600 h-6 py-0.5 group !rounded-none px-0.5 ${roundClass} ${
                    isActive ? 'bg-black-600 group-hover/wrapper:bg-black-600 border-none text-black-300-alpha' : 'bg-transparent group-hover/wrapper:bg-black-50-alpha text-black-400-alpha'
                }`;

                const textSpan = document.createElement('span');
                textSpan.className = 'truncate text-xs';
                textSpan.textContent = opt.label;
                btn.appendChild(textSpan);

                wrap.appendChild(btn);
                bar.appendChild(wrap);
                buttons.push({ opt, btn, wrap });

                wrap.onclick = () => {
                    this.state[item.key] = opt.value;
                    buttons.forEach(b => {
                        const act = b.opt.value === opt.value;
                        b.btn.className = b.btn.className
                            .replace(/bg-black-600|group-hover\/wrapper:bg-black-600|border-none|text-black-300-alpha|bg-transparent|group-hover\/wrapper:bg-black-50-alpha|text-black-400-alpha/g, '')
                            .trim() + (act
                                ? ' bg-black-600 group-hover/wrapper:bg-black-600 border-none text-black-300-alpha'
                                : ' bg-transparent group-hover/wrapper:bg-black-50-alpha text-black-400-alpha');
                    });
                    this._notifyChange(item.key);
                };
            });

            row.appendChild(bar);

            this._controls.set(item.key, {
                update: (targetVal) => {
                    buttons.forEach(b => {
                        const act = b.opt.value === targetVal;
                        b.btn.className = b.btn.className
                            .replace(/bg-black-600|group-hover\/wrapper:bg-black-600|border-none|text-black-300-alpha|bg-transparent|group-hover\/wrapper:bg-black-50-alpha|text-black-400-alpha/g, '')
                            .trim() + (act
                                ? ' bg-black-600 group-hover/wrapper:bg-black-600 border-none text-black-300-alpha'
                                : ' bg-transparent group-hover/wrapper:bg-black-50-alpha text-black-400-alpha');
                    });
                },
                getVal: () => this.state[item.key]
            });

            return row;
        }

        _renderButtonGrid(item) {
            const row = document.createElement('div');
            row.className = 'flex flex-col gap-1';

            if (item.label) {
                const lbl = document.createElement('span');
                lbl.className = 'text-black-400 text-overline';
                lbl.textContent = item.label;
                row.appendChild(lbl);
            }

            const cols = item.columns || (item.options && item.options.length) || 3;
            const grid = document.createElement('div');
            grid.className = 'grid gap-0.5';
            grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;

            const buttons = [];
            (item.options || []).forEach(opt => {
                const btn = document.createElement('button');
                btn.tabIndex = -1;
                btn.setAttribute('data-pcmc-dialog-btn', 'true');
                btn.setAttribute('data-pcmc-no-dock', 'true');
                btn.className = 'inline-flex shrink-0 items-center justify-center gap-2 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha data-[state=active]:bg-black-200-alpha data-[state=active]:hover:bg-black-100-alpha disabled:text-black-600 h-6 w-auto text-xs px-1 py-0.5';
                btn.setAttribute('data-state', this.state[item.key] === opt.value ? 'active' : 'inactive');
                btn.textContent = opt.label;

                btn.onclick = () => {
                    this.state[item.key] = opt.value;
                    buttons.forEach(b => b.setAttribute('data-state', 'inactive'));
                    btn.setAttribute('data-state', 'active');
                    this._notifyChange(item.key);
                };

                grid.appendChild(btn);
                buttons.push(btn);
            });

            row.appendChild(grid);

            this._controls.set(item.key, {
                update: (targetVal) => {
                    buttons.forEach((b, idx) => {
                        const opt = item.options[idx];
                        b.setAttribute('data-state', opt && opt.value === targetVal ? 'active' : 'inactive');
                    });
                },
                getVal: () => this.state[item.key]
            });

            return row;
        }

        _renderSwitch(item) {
            const wrap = document.createElement('div');
            wrap.className = 'mt-1';

            const label = document.createElement('label');
            label.className = 'inline-flex items-center w-full min-w-40 cursor-pointer';

            const textSpan = document.createElement('span');
            textSpan.className = 'flex flex-1 gap-1 items-center';
            textSpan.appendChild(textNodeSpan('text-black-300 text-body line-clamp-1 text-xs', item.label || ''));
            label.appendChild(textSpan);

            const input = document.createElement('input');
            input.type = 'checkbox';
            input.className = 'sr-only peer';
            input.tabIndex = -1;
            input.checked = !!this.state[item.key];

            const switchTrack = document.createElement('div');
            switchTrack.className = "relative w-8 h-4 rounded-full cursor-pointer bg-black-100-alpha peer min-w-8 after:absolute after:start-[2px] after:top-[2px] after:h-3 after:w-3 after:rounded-full after:bg-white after:transition-transform after:content-[''] peer-checked:bg-accent-600 peer-checked:after:translate-x-4 peer-checked:after:border-white rtl:peer-checked:after:-translate-x-4";

            label.appendChild(input);
            label.appendChild(switchTrack);
            wrap.appendChild(label);

            input.onchange = () => {
                this.state[item.key] = input.checked;
                this._notifyChange(item.key);
            };

            this._controls.set(item.key, {
                update: (val) => { input.checked = !!val; },
                getVal: () => this.state[item.key]
            });

            return wrap;
        }

        _renderCheckbox(item) {
            const wrap = document.createElement('div');
            wrap.className = 'flex flex-col';

            const row = document.createElement('div');
            row.className = 'flex items-center justify-between';

            const lblContainer = document.createElement('span');
            lblContainer.className = 'flex flex-1 gap-1 items-center h-6 text-black-300';

            const label = document.createElement('label');
            label.className = 'relative z-0 inline-flex gap-2 text-body cursor-pointer items-center';

            const input = document.createElement('input');
            input.type = 'checkbox';
            input.tabIndex = -1;
            input.className = 'sr-only peer';
            input.checked = !!this.state[item.key];

            const box = document.createElement('span');
            box.className = 'bg-black-100-alpha peer size-4 shrink-0 cursor-pointer rounded text-white peer-checked:bg-accent-600 peer-checked:*:block mr-1 flex items-center justify-center';
            box.innerHTML = `<span class="${input.checked ? 'flex' : 'hidden'} peer-[checked]:flex">${ICONS.checkboxCheck}</span>`;

            label.appendChild(input);
            label.appendChild(box);

            const title = document.createElement('span');
            title.className = 'text-xs';
            title.textContent = item.label || '';
            label.appendChild(title);

            lblContainer.appendChild(label);
            row.appendChild(lblContainer);
            wrap.appendChild(row);

            input.onchange = () => {
                this.state[item.key] = input.checked;
                box.querySelector('span').className = input.checked ? 'flex' : 'hidden';
                this._notifyChange(item.key);
            };

            this._controls.set(item.key, {
                update: (val) => {
                    input.checked = !!val;
                    box.querySelector('span').className = input.checked ? 'flex' : 'hidden';
                },
                getVal: () => this.state[item.key]
            });

            return wrap;
        }

        _renderActionButton(item) {
            const btn = document.createElement('button');
            btn.tabIndex = -1;
            btn.setAttribute('data-pcmc-dialog-btn', 'true');
            btn.setAttribute('data-pcmc-no-dock', 'true');
            btn.className = 'inline-flex items-center justify-center gap-1.5 rounded text-black-300 bg-black-50-alpha active:bg-black-200-alpha hover:bg-black-100-alpha px-2 py-1 text-xs transition-colors ' + (item.fullWidth !== false && !item.labelLeft && !item.prefixText ? 'w-full' : 'w-auto');

            if (item.icon) {
                const icSpan = document.createElement('span');
                icSpan.className = 'shrink-0 size-4 flex items-center justify-center';
                icSpan.innerHTML = item.icon;
                btn.appendChild(icSpan);
            }

            const txt = document.createElement('span');
            txt.textContent = item.label || 'Action';
            btn.appendChild(txt);

            btn.onclick = () => {
                if (typeof item.onClick === 'function') {
                    item.onClick(this.getState(), this, btn);
                }
            };

            if (item.labelLeft || item.prefixText) {
                const wrap = document.createElement('div');
                wrap.className = 'flex items-center justify-between mt-1';
                const leftSpan = document.createElement('span');
                leftSpan.className = 'text-xs text-black-400';
                const updateLeftText = () => {
                    if (typeof item.labelLeft === 'function') leftSpan.innerHTML = item.labelLeft(this.state);
                    else leftSpan.textContent = item.labelLeft || item.prefixText;
                };
                updateLeftText();
                if (typeof item.labelLeft === 'function') {
                    this._infoTrackers.push({ item: { text: item.labelLeft }, element: leftSpan });
                }
                wrap.appendChild(leftSpan);
                wrap.appendChild(btn);
                return wrap;
            }

            return btn;
        }

        _renderInfo(item) {
            const wrap = document.createElement('div');
            wrap.className = 'bg-black-100-alpha rounded p-1.5 text-center transition-all';

            const span = document.createElement('span');
            span.className = 'text-xs text-accent-400 font-medium select-none';

            const getText = () => {
                if (typeof item.text === 'function') return item.text(this.state);
                if (item.key && this.state[item.key] !== undefined) return String(this.state[item.key]);
                return item.text || '';
            };

            if (typeof item.text === 'function') span.innerHTML = getText();
            else span.textContent = getText();
            wrap.appendChild(span);

            if (item.key) {
                this._controls.set(item.key, {
                    update: (val) => {
                        if (typeof item.text === 'function') span.innerHTML = item.text(this.state);
                        else span.textContent = String(val);
                    },
                    getVal: () => span.textContent
                });
            }

            if (typeof item.text === 'function') {
                this._infoTrackers.push({ item: { text: item.text }, element: span });
            }

            return wrap;
        }

        _renderRow(item) {
            const row = document.createElement('div');
            row.className = 'flex flex-row gap-1 items-end';
            if (item.children && Array.isArray(item.children)) {
                item.children.forEach(child => {
                    const childEl = this._renderItem(child);
                    if (childEl) {
                        childEl.classList.add('flex-1');
                        row.appendChild(childEl);
                    }
                });
            }
            return row;
        }

        _renderDivider() {
            const div = document.createElement('div');
            div.className = 'h-px w-full bg-black-100-alpha my-1';
            return div;
        }

        _renderItem(item) {
            let el = null;
            switch (item.type) {
                case 'prompt': el = this._renderPrompt(item); break;
                case 'accordion': el = this._renderAccordion(item); break;
                case 'number': el = this._renderNumber(item); break;
                case 'slider': el = this._renderSlider(item); break;
                case 'xyz': el = this._renderXYZ(item); break;
                case 'segmented': el = this._renderSegmented(item); break;
                case 'button-grid': el = this._renderButtonGrid(item); break;
                case 'switch': el = this._renderSwitch(item); break;
                case 'checkbox': el = this._renderCheckbox(item); break;
                case 'action-button': el = this._renderActionButton(item); break;
                case 'info': el = this._renderInfo(item); break;
                case 'row': el = this._renderRow(item); break;
                case 'divider': el = this._renderDivider(); break;
                default: el = null; break;
            }
            if (el && typeof item.visible === 'function') {
                this._visibilityTrackers.push({ item, element: el });
                const isVis = item.visible(this.state);
                if (!isVis) el.classList.add('hidden');
            }
            return el;
        }

        _renderFooter() {
            const footerWrap = document.createElement('div');

            const div = document.createElement('div');
            div.className = 'h-px w-full bg-black-100-alpha my-2';
            footerWrap.appendChild(div);

            const row = document.createElement('div');
            row.className = 'flex gap-1 justify-between items-center';

            // Cancel Button
            const cancelBtn = document.createElement('button');
            cancelBtn.tabIndex = -1;
            cancelBtn.setAttribute('data-pcmc-dialog-btn', 'true');
            cancelBtn.setAttribute('data-pcmc-no-dock', 'true');
            cancelBtn.className = 'pcmc-cancel-button inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 disabled:bg-transparent disabled:text-black-600 h-6 w-auto text-xs';
            cancelBtn.innerHTML = `<div class="bg-black-100-alpha min-w-5 inline-flex h-4 shrink-0 justify-center items-center gap-0.5 rounded p-1 text-black-400 align-baseline">Esc</div><span></span>`;
            cancelBtn.lastChild.textContent = this.config.cancelText || 'Cancel';
            cancelBtn.onclick = () => this.close('cancel');
            row.appendChild(cancelBtn);

            // Apply Button
            const applyBtn = document.createElement('button');
            applyBtn.tabIndex = -1;
            applyBtn.setAttribute('data-pcmc-dialog-btn', 'true');
            applyBtn.setAttribute('data-pcmc-no-dock', 'true');
            applyBtn.className = 'pcmc-ok-button inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 disabled:bg-transparent disabled:text-black-600 h-6 w-auto text-xs';
            applyBtn.innerHTML = `<span></span><div class="bg-black-100-alpha min-w-5 inline-flex h-4 shrink-0 justify-center items-center gap-0.5 rounded p-1 text-black-400 align-baseline">${ICONS.enter}</div>`;
            applyBtn.firstChild.textContent = this.config.applyText || 'Apply';
            applyBtn.onclick = () => this.close('apply');
            row.appendChild(applyBtn);

            footerWrap.appendChild(row);
            return footerWrap;
        }

        // ── DOM CONSTRUCTION & LIFECYCLE ─────────────────────────────────────────
        _buildDOM() {
            const root = document.createElement('pcmc-template-log');
            root.id = `pcmc-dialog-${this.config.id}`;
            root.className = 'transition-all max-w-96 absolute bottom-standard left-[calc(theme(spacing.8)+2*theme(spacing.standard))] z-viewport-overlay';

            const outerCard = document.createElement('div');
            outerCard.className = 'max-h-[70vh] flex flex-col overflow-hidden';

            const innerCard = document.createElement('div');
            innerCard.className = `group rounded-lg bg-black-800-alpha p-2 contain-style transition-all ${this.config.width || 'w-command-dialog'} flex flex-col min-h-0`;

            const { header, collapseBtn } = this._renderHeader();
            innerCard.appendChild(header);

            const contentWrap = document.createElement('div');
            contentWrap.className = 'pcmc-content-wrap flex min-h-0 flex-col transition-[max-height] ease-in-out max-h-[100vh] overflow-visible';
            contentWrap.style.transitionDuration = '75ms';

            collapseBtn.onclick = (e) => {
                e.stopPropagation();
                const isCollapsed = contentWrap.classList.toggle('hidden');
                const svg = collapseBtn.querySelector('svg');
                if (svg) {
                    svg.style.transform = isCollapsed ? 'rotate(180deg)' : 'rotate(0deg)';
                }
            };

            const ptWrap = document.createElement('div');
            ptWrap.className = 'pt-2 text-black-400 flex flex-col min-h-0';

            const scrollWrap = document.createElement('div');
            scrollWrap.className = 'overflow-y-scroll overscroll-none -mr-[4px] custom-scrollbar';

            const commandLayout = document.createElement('pcmc-custom-command-layout');
            commandLayout.className = 'pcmc-command-dialog-root';

            const itemsContainer = document.createElement('div');
            itemsContainer.className = 'flex flex-col gap-2';

            this.config.schema.forEach(item => {
                const el = this._renderItem(item);
                if (el) itemsContainer.appendChild(el);
            });

            commandLayout.appendChild(itemsContainer);
            scrollWrap.appendChild(commandLayout);
            ptWrap.appendChild(scrollWrap);
            ptWrap.appendChild(this._renderFooter());
            contentWrap.appendChild(ptWrap);
            innerCard.appendChild(contentWrap);
            outerCard.appendChild(innerCard);
            root.appendChild(outerCard);

            this.domElement = root;
            return root;
        }

        open() {
            if (activeDialog && activeDialog !== this) {
                closeActiveDialog('replaced');
            }

            ensureDialogStyles();
            ensureGlobalEscapeListener();
            ensureNativeCommandWatcher();

            if (this.config.autoSnapshot !== false) {
                this._selectionSnapshot = captureSelectionSnapshot();
            }

            const dom = this._buildDOM();
            document.body.appendChild(dom);
            this.isOpen = true;
            activeDialog = this;

            this._updateTrackers();

            if (typeof this.config.onPreview === 'function') {
                this.config.onPreview(this.getState(), null);
            }

            return this;
        }

        close(reason = 'cancel') {
            if (!this.isOpen) return;
            this.isOpen = false;

            if (activeDialog === this) {
                activeDialog = null;
            }

            if (reason === 'apply') {
                if (typeof this.config.onApply === 'function') {
                    this.config.onApply(this.getState());
                }
            } else {
                if (this._selectionSnapshot) {
                    restoreSelectionSnapshot(this._selectionSnapshot);
                }
                if (typeof this.config.onCancel === 'function') {
                    this.config.onCancel(this._initialState);
                }
            }

            if (this.domElement && this.domElement.parentNode) {
                this.domElement.remove();
            }
            this.domElement = null;
        }

        getElement() {
            return this.domElement;
        }
    }

    // ── 6. PUBLIC API EXPORTS ────────────────────────────────────────────────────
    window.PCMC_UI.createCommandDialog = function(config) {
        return new CommandDialogInstance(config);
    };

    window.PCMC_UI.getActiveCommandDialog = function() {
        return activeDialog;
    };

    window.PCMC_UI.closeActiveCommandDialog = function(reason = 'cancel') {
        closeActiveDialog(reason);
    };

})();

