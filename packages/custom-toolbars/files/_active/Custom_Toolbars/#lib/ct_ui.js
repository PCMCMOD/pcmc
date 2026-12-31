// #lib/ct_ui.js
// Custom Toolbars: shared DOM helpers, inline SVG fallback icons, ids and translation access.
;(function() {
    'use strict';
    const CT = window.PCMC_CT = window.PCMC_CT || {};

    const svg = (body, size = 16, viewBox = 24) =>
        `<svg width="${size}" height="${size}" viewBox="0 0 ${viewBox} ${viewBox}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

    // Used when PCMC_IconManager or its icon file is unavailable, so buttons never fall back to text glyphs.
    const ICONS = {
        grip: svg('<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>'),
        plus: svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
        spacer: svg('<path d="M8 4H5v16h3M16 4h3v16h-3"/>'),
        separator: svg('<line x1="12" y1="4" x2="12" y2="20"/>'),
        text: svg('<path d="M5 6V4h14v2M12 4v16M9 20h6"/>'),
        folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
        gear: svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/>'),
        cross: svg('<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
        check: svg('<polyline points="20 6 9 17 4 12"/>'),
        restart: svg('<path d="M21 12a9 9 0 1 1-3-6.7"/><polyline points="21 3 21 9 15 9"/>'),
        lockClosed: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
        lockOpen: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>'),
        eye: svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
        eyeOff: svg('<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/>'),
        edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
        copy: svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
        trash: svg('<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4h6v2"/>'),
        save: svg('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>'),
        toolbars: svg('<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/>', 18),
        chevron: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" style="transition: transform 0.2s;"><path d="M6 12L10 8L6 4" stroke="rgb(var(--neutral-400))" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    };

    const UI_KEY_PREFIXES = ['lbl_', 'opt_', 'cat_', 'tip_', 'tab_'];

    /**
     * Translates a UI key through the mod's language table.
     * @param {string} key
     * @param {string} [fallback]
     * @returns {string}
     */
    function t(key, fallback) {
        const res = typeof CT.t === 'function' ? CT.t(key, fallback) : null;
        if (res && res !== key) return res;
        if (fallback !== undefined) return fallback;
        const isUiKey = typeof key === 'string' && UI_KEY_PREFIXES.some(prefix => key.startsWith(prefix));
        return isUiKey ? '' : key;
    }

    /**
     * Returns trusted icon markup: the IconManager file if available, otherwise the inline SVG fallback.
     * @param {string} file Icon file name for PCMC_IconManager.
     * @param {string} fallbackKey Key in ICONS.
     * @returns {string}
     */
    function icon(file, fallbackKey) {
        const fallback = ICONS[fallbackKey] || '';
        if (!window.PCMC_IconManager || !file) return fallback;
        return window.PCMC_IconManager.getIcon(file, CT.modDir || '', fallback) || fallback;
    }

    /**
     * Creates an element. User-provided strings must go through `text`; `html` is for trusted icon markup only.
     * @param {string} tag
     * @param {{className?: string, style?: string, text?: string, title?: string, html?: string}} [opts]
     * @param {Node[]} [children]
     * @returns {HTMLElement}
     */
    function el(tag, opts = {}, children = []) {
        const node = document.createElement(tag);
        if (opts.className) node.className = opts.className;
        if (opts.style) node.style.cssText = opts.style;
        if (opts.html !== undefined) node.innerHTML = opts.html;
        if (opts.text !== undefined) node.textContent = opts.text;
        if (opts.title) node.title = opts.title;
        children.filter(Boolean).forEach(child => node.appendChild(child));
        return node;
    }

    /**
     * Creates a button with trusted icon markup and an onclick handler.
     * @returns {HTMLButtonElement}
     */
    function iconButton(className, iconHtml, title, onClick) {
        const btn = el('button', { className, html: iconHtml, title });
        if (onClick) btn.onclick = onClick;
        return btn;
    }

    /**
     * Unique-enough id for panel items; time prefix keeps ids sortable by creation.
     * @param {string} [prefix]
     * @returns {string}
     */
    function newId(prefix = '') {
        return `${prefix}${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
    }

    /** @returns {object|undefined} PCMC_INTERNAL.ToolbarInteract of the loaded core. */
    function getInteract() {
        return window.PCMC_INTERNAL?.ToolbarInteract;
    }

    /**
     * Display name of a panel, falling back to "Panel 1234" from the id tail.
     * @param {object} panel
     * @returns {string}
     */
    function panelDisplayName(panel) {
        return panel.name || `${t('lbl_panel_title') || 'Panel'} ${panel.id.substring(panel.id.length - 4)}`;
    }

    CT.ui = { ICONS, t, icon, el, iconButton, newId, getInteract, panelDisplayName };
})();
