/**
 * Interactive_Shortcuts
 * Turns Plasticity's bottom viewport shortcut hint badges into clickable controls
 * that synthesize native keyboard events without breaking viewport click-through.
 *
 * @version 1.1.0
 */
(function initInteractiveShortcuts() {
    'use strict';

    const VERSION = '1.1.0';
    const GLOBAL_KEY = '__PCMC_InteractiveShortcuts__';
    const STYLE_ID = 'pcmc-interactive-shortcuts-style';
    const PANEL_SELECTOR = 'div.absolute.bottom-2.z-viewport-overlay.flex.flex-row.gap-4';
    const PANEL_ATTR = 'data-pcmc-interactive-shortcuts';
    const PRIMARY_PANEL_ID = 'interactive-shortcuts-panel';
    const BADGE_SELECTOR = '.bg-black-100-alpha';
    const KEYUP_DELAY_MS = 50;

    // Keep pointer-events-none on the container so custom.css rules still match
    // and empty gaps remain click-through to the 3D viewport.
    const STYLES_CSS = [
        `[${PANEL_ATTR}="true"] ${BADGE_SELECTOR} {`,
        '    pointer-events: auto !important;',
        '    cursor: pointer !important;',
        '    transition: transform 0.1s ease, background-color 0.1s ease, box-shadow 0.1s ease;',
        '    user-select: none;',
        '    position: relative;',
        '    z-index: 10;',
        '}',
        `[${PANEL_ATTR}="true"] ${BADGE_SELECTOR}:hover {`,
        '    transform: scale(1.15);',
        '    background-color: rgba(255, 255, 255, 0.2) !important;',
        '    box-shadow: 0 0 8px rgba(0, 0, 0, 0.5);',
        '}',
        `[${PANEL_ATTR}="true"] ${BADGE_SELECTOR}:active {`,
        '    transform: scale(0.9);',
        '    background-color: rgba(255, 255, 255, 0.3) !important;',
        '}'
    ].join('\n');

    const MODIFIER_ALIASES = {
        shift: 'shiftKey',
        ctrl: 'ctrlKey',
        control: 'ctrlKey',
        alt: 'altKey',
        opt: 'altKey',
        option: 'altKey',
        cmd: 'metaKey',
        command: 'metaKey',
        meta: 'metaKey',
        win: 'metaKey',
        super: 'metaKey'
    };

    const SPECIAL_KEYS = {
        tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
        esc: { key: 'Escape', code: 'Escape', keyCode: 27 },
        escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
        enter: { key: 'Enter', code: 'Enter', keyCode: 13 },
        return: { key: 'Enter', code: 'Enter', keyCode: 13 },
        space: { key: ' ', code: 'Space', keyCode: 32 },
        spacebar: { key: ' ', code: 'Space', keyCode: 32 },
        backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
        delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
        del: { key: 'Delete', code: 'Delete', keyCode: 46 },
        insert: { key: 'Insert', code: 'Insert', keyCode: 45 },
        ins: { key: 'Insert', code: 'Insert', keyCode: 45 },
        home: { key: 'Home', code: 'Home', keyCode: 36 },
        end: { key: 'End', code: 'End', keyCode: 35 },
        pageup: { key: 'PageUp', code: 'PageUp', keyCode: 33 },
        pgup: { key: 'PageUp', code: 'PageUp', keyCode: 33 },
        pagedown: { key: 'PageDown', code: 'PageDown', keyCode: 34 },
        pgdn: { key: 'PageDown', code: 'PageDown', keyCode: 34 },
        arrowup: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
        up: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
        arrowdown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
        down: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
        arrowleft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
        left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
        arrowright: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
        right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 }
    };

    const PUNCTUATION_KEYS = {
        '+': { key: '+', code: 'Equal', keyCode: 187 },
        '=': { key: '=', code: 'Equal', keyCode: 187 },
        '-': { key: '-', code: 'Minus', keyCode: 189 },
        '[': { key: '[', code: 'BracketLeft', keyCode: 219 },
        ']': { key: ']', code: 'BracketRight', keyCode: 221 },
        '\\': { key: '\\', code: 'Backslash', keyCode: 220 },
        ';': { key: ';', code: 'Semicolon', keyCode: 186 },
        "'": { key: "'", code: 'Quote', keyCode: 222 },
        ',': { key: ',', code: 'Comma', keyCode: 188 },
        '.': { key: '.', code: 'Period', keyCode: 190 },
        '/': { key: '/', code: 'Slash', keyCode: 191 },
        '`': { key: '`', code: 'Backquote', keyCode: 192 }
    };

    /**
     * Checks whether Plasticity Ghost Mode is enabled without throwing on restricted storage.
     *
     * @returns {boolean} True when Ghost Mode flag is active.
     */
    function isGhostMode() {
        try {
            return localStorage.getItem('pcmc_ghost_mode') === '1';
        } catch (_err) {
            return false;
        }
    }

    /**
     * Splits a shortcut label into trimmed modifier tokens and a final key token,
     * preserving a literal '+' key when present (e.g. '+' or 'Ctrl++').
     *
     * @param {string} rawText - Text read from a shortcut badge.
     * @returns {{ modifierTokens: string[], keyToken: string } | null} Parsed token groups or null.
     */
    function splitShortcutTokens(rawText) {
        if (typeof rawText !== 'string') return null;
        const trimmed = rawText.trim();
        if (!trimmed) return null;

        if (trimmed === '+') {
            return { modifierTokens: [], keyToken: '+' };
        }

        if (/\+\s*\+$/.test(trimmed)) {
            const prefix = trimmed.replace(/\+\s*\+$/, '');
            const modifierTokens = prefix.split('+').map((part) => part.trim()).filter(Boolean);
            return { modifierTokens, keyToken: '+' };
        }

        const parts = trimmed.split('+').map((part) => part.trim());
        const keyToken = parts.pop();
        if (!keyToken) return null;

        return { modifierTokens: parts.filter(Boolean), keyToken };
    }

    /**
     * Resolves a special key or function key (F1-F12) descriptor by lowercase name.
     *
     * @param {string} lowerKey - Trimmed lowercase key token.
     * @returns {{ key: string, code: string, keyCode: number } | null} Key descriptor or null.
     */
    function resolveSpecialKey(lowerKey) {
        if (Object.prototype.hasOwnProperty.call(SPECIAL_KEYS, lowerKey)) {
            return SPECIAL_KEYS[lowerKey];
        }

        const fnMatch = /^f([1-9]|1[0-2])$/.exec(lowerKey);
        if (!fnMatch) return null;

        const fnNum = Number(fnMatch[1]);
        const name = `F${fnNum}`;
        return { key: name, code: name, keyCode: 111 + fnNum };
    }

    /**
     * Maps a primary key token and Shift state to KeyboardEvent identity fields.
     * Single ASCII letters without Shift are normalized to lowercase.
     *
     * @param {string} keyToken - Primary key token (e.g. 'G', '1', 'Esc').
     * @param {boolean} shiftKey - Whether Shift modifier is active.
     * @returns {{ key: string, code: string, keyCode: number }} Resolved key fields.
     */
    function resolveKeyIdentity(keyToken, shiftKey) {
        const lowerKey = keyToken.toLowerCase();
        const special = resolveSpecialKey(lowerKey);
        if (special) return special;

        if (keyToken.length === 1) {
            if (/^[a-z]$/i.test(keyToken)) {
                const upper = keyToken.toUpperCase();
                return {
                    key: shiftKey ? upper : lowerKey,
                    code: `Key${upper}`,
                    keyCode: upper.charCodeAt(0)
                };
            }

            if (/^[0-9]$/.test(keyToken)) {
                return { key: keyToken, code: `Digit${keyToken}`, keyCode: keyToken.charCodeAt(0) };
            }

            if (Object.prototype.hasOwnProperty.call(PUNCTUATION_KEYS, keyToken)) {
                return PUNCTUATION_KEYS[keyToken];
            }

            return { key: keyToken, code: '', keyCode: keyToken.toUpperCase().charCodeAt(0) };
        }

        return { key: keyToken, code: '', keyCode: 0 };
    }

    /**
     * Parses a human-readable shortcut string into a KeyboardEvent init descriptor.
     *
     * @param {string} rawText - Badge label such as 'Ctrl + Shift + D' or 'Esc'.
     * @returns {KeyboardEventInit | null} Event options or null if the badge is empty/invalid.
     */
    function parseShortcut(rawText) {
        const split = splitShortcutTokens(rawText);
        if (!split) return null;

        const modifiers = { shiftKey: false, ctrlKey: false, altKey: false, metaKey: false };
        for (const token of split.modifierTokens) {
            const flag = MODIFIER_ALIASES[token.toLowerCase()];
            if (flag) modifiers[flag] = true;
        }

        const identity = resolveKeyIdentity(split.keyToken, modifiers.shiftKey);
        if (!identity.key) return null;

        return {
            key: identity.key,
            code: identity.code,
            keyCode: identity.keyCode,
            which: identity.keyCode,
            bubbles: true,
            cancelable: true,
            view: window,
            ...modifiers
        };
    }

    /**
     * Dispatches synthetic keydown and delayed keyup events on window,
     * tracking the pending timer so destroy() can cancel it cleanly.
     *
     * @param {KeyboardEventInit} eventInit - Parsed keyboard event descriptor.
     * @param {Set<number>} timers - Active timer handle registry.
     */
    function dispatchShortcutKey(eventInit, timers) {
        window.dispatchEvent(new KeyboardEvent('keydown', eventInit));

        const timerId = window.setTimeout(() => {
            timers.delete(timerId);
            window.dispatchEvent(new KeyboardEvent('keyup', eventInit));
        }, KEYUP_DELAY_MS);
        timers.add(timerId);
    }

    /**
     * Finds the closest clickable shortcut badge for a DOM event target.
     *
     * @param {Event} event - Pointer or click event inside a shortcut panel.
     * @returns {Element | null} Matching badge element or null.
     */
    function findTargetBadge(event) {
        const rawTarget = event.target;
        const el = rawTarget instanceof Element ? rawTarget : rawTarget?.parentElement;
        return el ? el.closest(BADGE_SELECTOR) : null;
    }

    /**
     * Prevents badge presses from deselecting geometry or dragging the viewport underneath.
     *
     * @param {Event} event - Pointerdown or mousedown event.
     */
    function handleBadgePointerDown(event) {
        if (!findTargetBadge(event)) return;
        event.stopPropagation();
    }

    /**
     * Handles badge clicks by synthesizing the corresponding keyboard shortcut.
     *
     * @param {Event} event - Click event delegated from a shortcut panel.
     * @param {Set<number>} timers - Active timer handle registry.
     */
    function handleBadgeClick(event, timers) {
        const badge = findTargetBadge(event);
        if (!badge) return;

        const descriptor = parseShortcut(badge.textContent);
        if (!descriptor) return;

        event.preventDefault();
        event.stopPropagation();
        dispatchShortcutKey(descriptor, timers);
    }

    /**
     * Injects or reuses the scoped stylesheet for interactive shortcut badges.
     *
     * @returns {HTMLStyleElement} Injected or existing style element.
     */
    function injectStyles() {
        const existing = document.getElementById(STYLE_ID);
        if (existing) {
            existing.textContent = STYLES_CSS;
            return existing;
        }

        const styleEl = document.createElement('style');
        styleEl.id = STYLE_ID;
        styleEl.textContent = STYLES_CSS;
        (document.head || document.documentElement).appendChild(styleEl);
        return styleEl;
    }

    /**
     * Marks a shortcut hint panel as interactive and binds delegated listeners once.
     * Preserves pointer-events-none on the panel to stay compatible with custom.css.
     *
     * @param {Element} panel - Matched viewport shortcut overlay element.
     * @param {object} state - Runtime controller state.
     */
    function enhancePanel(panel, state) {
        if (state.panels.has(panel)) return;

        panel.setAttribute(PANEL_ATTR, 'true');

        // Assign the legacy id only once so external integrations keep working without duplicate IDs.
        const assignedLegacyId = !panel.id && !document.getElementById(PRIMARY_PANEL_ID);
        if (assignedLegacyId) {
            panel.id = PRIMARY_PANEL_ID;
        }

        const onClick = (event) => handleBadgeClick(event, state.timers);
        panel.addEventListener('pointerdown', handleBadgePointerDown);
        panel.addEventListener('mousedown', handleBadgePointerDown);
        panel.addEventListener('click', onClick);

        state.panels.set(panel, { onClick, assignedLegacyId });
    }

    /**
     * Scans a root element (and itself) for shortcut hint panels to enhance.
     *
     * @param {ParentNode | Element} root - Node to inspect.
     * @param {object} state - Runtime controller state.
     */
    function enhanceMatchingPanels(root, state) {
        if (root instanceof Element && root.matches(PANEL_SELECTOR)) {
            enhancePanel(root, state);
        }
        if (typeof root.querySelectorAll !== 'function') return;

        const panels = root.querySelectorAll(PANEL_SELECTOR);
        for (const panel of panels) {
            enhancePanel(panel, state);
        }
    }

    /**
     * Processes DOM mutations to attach handlers to newly mounted shortcut panels.
     *
     * @param {MutationRecord[]} mutations - Batch from MutationObserver.
     * @param {object} state - Runtime controller state.
     */
    function handleMutations(mutations, state) {
        for (const mutation of mutations) {
            if (!mutation.addedNodes.length) continue;
            for (const node of mutation.addedNodes) {
                if (node.nodeType === 1) {
                    enhanceMatchingPanels(node, state);
                }
            }
        }
    }

    /**
     * Removes listeners, attributes, and the legacy id (if added by this mod) from a panel.
     *
     * @param {Element} panel - Previously enhanced panel element.
     * @param {{ onClick: Function, assignedLegacyId: boolean }} record - Listener metadata.
     */
    function cleanupPanel(panel, record) {
        panel.removeEventListener('pointerdown', handleBadgePointerDown);
        panel.removeEventListener('mousedown', handleBadgePointerDown);
        panel.removeEventListener('click', record.onClick);
        panel.removeAttribute(PANEL_ATTR);
        if (record.assignedLegacyId && panel.id === PRIMARY_PANEL_ID) {
            panel.id = '';
        }
    }

    /**
     * Initializes the observer, styles, and existing panels, returning a disposable controller.
     *
     * @returns {{ version: string, destroy: () => void }} Mod lifecycle handle.
     */
    function createController() {
        const state = {
            styleEl: injectStyles(),
            panels: new Map(),
            timers: new Set(),
            observer: null,
            onReady: null
        };

        const startObserving = () => {
            if (!document.body) return;
            enhanceMatchingPanels(document, state);
            state.observer = new MutationObserver((mutations) => handleMutations(mutations, state));
            state.observer.observe(document.body, { childList: true, subtree: true });
        };

        if (document.body) {
            startObserving();
        } else {
            state.onReady = () => startObserving();
            document.addEventListener('DOMContentLoaded', state.onReady, { once: true });
        }

        const destroy = () => {
            if (state.onReady) document.removeEventListener('DOMContentLoaded', state.onReady);
            if (state.observer) state.observer.disconnect();
            for (const timerId of state.timers) window.clearTimeout(timerId);
            state.timers.clear();
            for (const [panel, record] of state.panels) cleanupPanel(panel, record);
            state.panels.clear();
            state.styleEl?.remove();
            if (window[GLOBAL_KEY] === controller) delete window[GLOBAL_KEY];
        };

        const controller = { version: VERSION, destroy };
        return controller;
    }

    const previous = window[GLOBAL_KEY];
    if (previous && typeof previous.destroy === 'function') {
        previous.destroy();
    }

    window[GLOBAL_KEY] = createController();

    if (!isGhostMode()) {
        console.log(`[PCMC] [Interactive_Shortcuts] v${VERSION} loaded.`);
    }
})();