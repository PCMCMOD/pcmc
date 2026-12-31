// #outliner/outliner_styles.js
// Утилиты стилей, инъекция CSS, SVG-фильтры градиентов
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};

    const MAX_NORMALIZED_VALUES = 500;
    const scratchStyle = document.createElement('div').style;
    const normalizedValues = new Map();

    /** The browser stores "#abc" as "rgb(...)", so a value is compared in the form the browser would store. */
    function normalizeValue(property, value) {
        const key = `${property}:${value}`;
        if (normalizedValues.has(key)) return normalizedValues.get(key);
        if (normalizedValues.size >= MAX_NORMALIZED_VALUES) normalizedValues.clear();
        scratchStyle.cssText = '';
        scratchStyle.setProperty(property, value);
        normalizedValues.set(key, scratchStyle.getPropertyValue(property));
        return normalizedValues.get(key);
    }

    /** Writes an inline style only when it differs. An empty or invalid value removes the property. */
    function safeSetStyle(element, property, value, priority = '') {
        if (!element) return;
        const { style } = element;
        const next = value ? normalizeValue(property, value) : '';
        if (!next) {
            if (style.getPropertyValue(property)) style.removeProperty(property);
            return;
        }
        if (style.getPropertyValue(property) === next && style.getPropertyPriority(property) === priority) return;
        style.setProperty(property, value, priority);
    }

    /** @returns {Element|null} The content of the open native tab, whichever tab it is. */
    function findOutlinerContainer() {
        return document.querySelector('.plasticity-outliner')
            || document.querySelector('.plasticity-assets')
            || document.querySelector('.plasticity-materials')
            || document.querySelector('button[value="outliner"]')?.closest('.contain-size')?.querySelector('.h-full')
            || null;
    }

    function injectGradientFilters() {
        if (document.getElementById('style-outliner-svg-filters')) return;
        const svgNS = 'http://www.w3.org/2000/svg';
        const svgContainer = document.createElementNS(svgNS, 'svg');
        svgContainer.id = 'style-outliner-svg-filters';
        svgContainer.style.position = 'absolute';
        svgContainer.style.width = '0';
        svgContainer.style.height = '0';
        svgContainer.style.overflow = 'hidden';

        const defs = document.createElementNS(svgNS, 'defs');

        for (const keyword in S.AUTO_COLOR_RULES) {
            const colorValue = S.AUTO_COLOR_RULES[keyword];
            if (typeof colorValue === 'string' && colorValue.includes('gradient')) {
                const match = colorValue.match(/linear-gradient\([^,]+,\s*(.+)\)/);
                if (match && match[1]) {
                    const stops = match[1].split(',').map(s => s.trim());
                    const filter = document.createElementNS(svgNS, 'filter');
                    filter.id = `icon-gradient-filter-${keyword}`;
                    filter.setAttribute('x', '0%');
                    filter.setAttribute('y', '0%');
                    filter.setAttribute('width', '100%');
                    filter.setAttribute('height', '100%');

                    const startColor = stops[0];
                    const endColor = stops[stops.length - 1];

                    const c1 = document.createElement('canvas'); c1.width = 1; c1.height = 1;
                    const ctx1 = c1.getContext('2d'); ctx1.fillStyle = startColor; ctx1.fillRect(0,0,1,1);
                    const d1 = ctx1.getImageData(0,0,1,1).data;
                    const r1 = (d1[0]/255).toFixed(3), g1 = (d1[1]/255).toFixed(3), b1 = (d1[2]/255).toFixed(3);

                    const c2 = document.createElement('canvas'); c2.width = 1; c2.height = 1;
                    const ctx2 = c2.getContext('2d'); ctx2.fillStyle = endColor; ctx2.fillRect(0,0,1,1);
                    const d2 = ctx2.getImageData(0,0,1,1).data;
                    const r2 = (d2[0]/255).toFixed(3), g2 = (d2[1]/255).toFixed(3), b2 = (d2[2]/255).toFixed(3);

                    const feColorMatrix = document.createElementNS(svgNS, 'feColorMatrix');
                    feColorMatrix.setAttribute('type', 'matrix');
                    feColorMatrix.setAttribute('values', `
                        0 0 0 ${r1} 0
                        0 0 0 ${g1} 0
                        0 0 0 ${b1} 0
                        0 0 0 1 0
                    `);
                    filter.appendChild(feColorMatrix);
                    defs.appendChild(filter);
                }
            }
        }
        svgContainer.appendChild(defs);
        document.body.appendChild(svgContainer);
    }

    function injectStaticStyles() {
        const id = 'style-outliner-static-styles';
        if (document.getElementById(id)) return;
        const style = document.createElement('style');
        style.id = id;
        style.textContent = `
            .contain-size .relative.overflow-y-scroll,
            .contain-size .custom-scrollbar,
            .contain-size .overflow-auto,
            .contain-size .pointer-events-auto.absolute.bg-black-900,
            .contain-size .pointer-events-auto.absolute[style*="top: 0px"] {
                background-color: transparent !important;
            }
            button[value="outliner"] .pcmc-icon-mask,
            button[value="assets"] .pcmc-icon-mask,
            [id^="outliner-custom-tab-btn-"] .pcmc-icon-mask,
            [id^="outliner-edit-mode-btn-"] .pcmc-icon-mask {
                width: 16px !important;
                height: 16px !important;
                background-color: rgb(var(--neutral-50, 255 255 255) / 0.8) !important;
            }
            /* A rule survives React rewriting the list, inline styles do not. */
            .pcmc-custom-tab-active :is(.relative.overflow-y-scroll, .custom-scrollbar, .overflow-auto, .plasticity-outliner, .plasticity-assets, .plasticity-materials):not(.pcmc-tab-container, .pcmc-tab-container *) {
                display: none !important;
            }
            #colorizer-tree-container .pcmc-tree-row.pcmc-outliner-selected {
                background: rgb(var(--accent-500, 234 179 8) / 0.22) !important;
                box-shadow: inset 2px 0 0 rgb(var(--accent-500, 234 179 8));
                border-radius: 4px;
            }
            #colorizer-tree-container .pcmc-tree-row.pcmc-outliner-selected .pcmc-tree-name {
                color: rgb(var(--neutral-50, 255 255 255));
            }
            .pcmc-tab-container {
                display: flex;
                flex-direction: column;
                gap: 2px;
                padding: 4px;
                flex-grow: 1;
                overflow-y: auto;
            }
            #pcmc-edit-mode-container {
                display: flex;
                flex-direction: column;
                gap: 2px;
                padding: 4px;
            }
            #pcmc-edit-mode-container .pcmc-tree-row {
                display: flex;
                align-items: center;
                height: 28px;
                padding: 0 4px;
                font-size: 11px;
                cursor: pointer;
                user-select: none;
                color: rgb(var(--neutral-300));
                border-radius: 4px;
                margin-bottom: 1px;
                position: relative;
            }
            #pcmc-edit-mode-container .pcmc-tree-row.pcmc-tree-item .pcmc-tree-icon {
                color: rgb(var(--accent-500)) !important;
            }
            #pcmc-edit-mode-container .pcmc-tree-icon .pcmc-icon-mask {
                background-color: currentColor !important;
            }
            #pcmc-edit-mode-container .pcmc-tree-row.selected {
                color: rgb(var(--neutral-100)) !important;
                font-weight: 500;
            }
            #pcmc-edit-mode-container .pcmc-tree-row.selected .pcmc-tree-icon {
                color: rgb(var(--neutral-200)) !important;
            }
            #pcmc-edit-mode-container .pcmc-tree-row.selected.pcmc-tree-item .pcmc-tree-icon {
                color: rgb(var(--accent-500)) !important;
            }
            #pcmc-edit-mode-container .pcmc-tree-indent {
                position: relative;
                width: 16px !important;
                height: 100%;
                display: inline-flex;
                flex-shrink: 0;
                margin-right: 0 !important;
            }
            #pcmc-edit-mode-container .pcmc-tree-indent::after {
                content: '';
                position: absolute;
                top: 0;
                bottom: -1px;
                left: 7px;
                border-left: 1px solid rgb(var(--neutral-100) / 0.08);
                border-right: none !important;
            }
            #pcmc-edit-mode-container .pcmc-tree-chevron {
                width: 16px;
                height: 16px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                transition: transform 0.15s;
                cursor: pointer;
                flex-shrink: 0;
            }
            #pcmc-edit-mode-container .pcmc-tree-chevron.collapsed {
                transform: rotate(0deg) !important;
            }
            #pcmc-edit-mode-container .pcmc-tree-chevron:not(.collapsed) {
                transform: rotate(90deg) !important;
            }
            #pcmc-edit-mode-container .pcmc-tree-icon {
                width: 16px;
                height: 16px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                margin-right: 4px;
                flex-shrink: 0;
            }
            #pcmc-edit-mode-container .pcmc-tree-icon svg,
            #pcmc-edit-mode-container .pcmc-tree-icon .pcmc-icon-mask {
                width: 14px !important;
                height: 14px !important;
            }
            #pcmc-edit-mode-container .pcmc-tree-name {
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                flex-grow: 1;
                line-height: 1.4;
            }
            #pcmc-edit-mode-container .pcmc-tree-row.pcmc-tree-item .pcmc-tree-chevron {
                display: none !important;
            }
            #pcmc-edit-mode-container .pcmc-tree-children {
                display: block;
            }
            #pcmc-edit-mode-container .pcmc-tree-children.collapsed {
                display: none !important;
            }
            #pcmc-edit-mode-container .pcmc-tree-row:hover .pcmc-save-preset-btn,
            #pcmc-edit-mode-container .pcmc-tree-row:hover .pcmc-update-preset-btn,
            #pcmc-edit-mode-container .pcmc-tree-row:hover .pcmc-delete-preset-btn,
            #pcmc-edit-mode-container .pcmc-tree-row:hover .pcmc-edge-crease-btn {
                opacity: 1 !important;
            }
            .pcmc-save-preset-btn, .pcmc-update-preset-btn, .pcmc-delete-preset-btn {
                opacity: 0;
                transition: opacity 0.15s ease-in-out;
            }

            /* --- Outliner Body Modifier Button & Popover --- */
            .pcmc-outliner-mod-btn {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                width: 16px;
                height: 16px;
                padding: 0;
                margin: 0;
                border: none;
                background: transparent;
                cursor: pointer;
                color: rgb(var(--neutral-400));
                opacity: 0;
                transition: opacity 0.12s, color 0.12s, filter 0.12s;
                flex-shrink: 0;
            }
            .group:hover .pcmc-outliner-mod-btn,
            [class*="group"]:hover .pcmc-outliner-mod-btn,
            [class*="flex-row"]:hover .pcmc-outliner-mod-btn,
            .relative.flex.w-full.flex-row:hover .pcmc-outliner-mod-btn,
            .pcmc-tree-row:hover .pcmc-outliner-mod-btn {
                opacity: 0.85;
            }
            .pcmc-outliner-mod-btn:hover {
                opacity: 1 !important;
                color: rgb(var(--neutral-100));
                filter: brightness(1.25);
            }
            .pcmc-outliner-mod-btn.has-modifier {
                opacity: 1 !important;
                color: rgb(var(--accent-500, 234 179 8)) !important;
            }
            .pcmc-outliner-mod-btn.has-modifier-partial {
                opacity: 1 !important;
                color: var(--supporting, #db2777) !important;
            }
            .pcmc-outliner-mod-btn.has-modifier-disabled {
                opacity: 0.85 !important;
                color: rgb(var(--neutral-100)) !important;
            }
            .pcmc-outliner-mod-btn svg,
            .pcmc-outliner-mod-btn .pcmc-icon-mask {
                display: block;
                width: 16px !important;
                height: 16px !important;
                pointer-events: none;
            }
            .pcmc-outliner-mod-btn .pcmc-icon-mask {
                background-color: currentColor !important;
            }

            /* --- Modifiers Popover --- */
            .pcmc-mod-popover {
                position: fixed;
                z-index: 100060;
                width: 248px;
                background: rgb(var(--neutral-850, 24 24 27) / var(--pcmc-neutral-800-opacity, 0.88));
                backdrop-filter: blur(var(--pcmc-neutral-800-blur, 16px));
                -webkit-backdrop-filter: blur(var(--pcmc-neutral-800-blur, 16px));
                border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 0.65));
                border-radius: var(--pcmc-radius, 8px);
                box-shadow: 0 10px 30px rgba(0, 0, 0, 0.65);
                display: flex;
                flex-direction: column;
                overflow: hidden;
                font-family: inherit;
                font-size: 11px;
                user-select: none;
                animation: pcmc-pop-in 0.12s cubic-bezier(0.16, 1, 0.3, 1);
            }
            @keyframes pcmc-pop-in {
                from { opacity: 0; transform: scale(0.96); }
                to { opacity: 1; transform: scale(1); }
            }
            .pcmc-mod-popover-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 6px 10px;
                border-bottom: 1px solid rgb(var(--neutral-700, 50 50 55) / 0.4);
                background: rgb(var(--neutral-900, 18 18 20) / 0.35);
            }
            .pcmc-mod-popover-body {
                padding: 8px;
                display: flex;
                flex-direction: column;
                gap: 6px;
                max-height: 480px;
                overflow-y: auto;
                scrollbar-gutter: stable;
                scrollbar-width: thin;
                scrollbar-color: rgb(var(--neutral-500) / var(--pcmc-neutral-500-opacity, 1)) rgba(0, 0, 0, 0.1);
            }
            .pcmc-mod-popover-body::-webkit-scrollbar {
                width: 6px;
                height: 6px;
            }
            .pcmc-mod-popover-body::-webkit-scrollbar-track {
                background: rgba(0, 0, 0, 0.1);
                border-radius: 3px;
            }
            .pcmc-mod-popover-body::-webkit-scrollbar-thumb {
                background: rgb(var(--neutral-500) / var(--pcmc-neutral-500-opacity, 1));
                border-radius: 3px;
            }
            .pcmc-mod-popover-body::-webkit-scrollbar-thumb:hover {
                background: rgb(var(--neutral-400) / var(--pcmc-neutral-400-opacity, 1));
            }
            .pcmc-mod-card {
                background: rgb(var(--neutral-800, 32 32 36) / 0.45);
                border: 1px solid rgb(var(--neutral-600, 70 70 76) / 0.35);
                border-radius: 6px;
                display: flex;
                flex-direction: column;
                overflow: hidden;
                transition: border-color 0.15s, background 0.15s;
            }
            .pcmc-mod-card.active {
                border-color: rgb(var(--accent-500, 234 179 8) / 0.45);
                background: rgb(var(--neutral-800, 32 32 36) / 0.65);
            }
            .pcmc-mod-card.is-inherited {
                border-color: rgba(219, 39, 119, 0.45) !important;
            }
            .pcmc-mod-lock-btn {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                width: 20px;
                height: 20px;
                border-radius: 4px;
                border: 1px solid transparent;
                background: transparent;
                color: var(--supporting, #db2777);
                cursor: pointer;
                flex-shrink: 0;
                padding: 0;
                transition: all 0.15s;
            }
            .pcmc-mod-lock-btn:hover {
                background: rgba(219, 39, 119, 0.2);
                border-color: rgba(219, 39, 119, 0.4);
            }
            .pcmc-mod-locked-banner {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 5px 8px;
                background: rgba(219, 39, 119, 0.12);
                border: 1px solid rgba(219, 39, 119, 0.25);
                border-radius: 4px;
                font-size: 10px;
                color: var(--supporting, #db2777);
                margin-bottom: 6px;
            }
            .pcmc-mod-unlock-btn {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                padding: 1px 6px;
                border-radius: 3px;
                border: 1px solid var(--supporting, #db2777);
                background: rgba(219, 39, 119, 0.18);
                color: inherit;
                cursor: pointer;
                font-size: 9px;
                font-weight: 600;
            }
            .pcmc-mod-unlock-btn:hover {
                background: rgba(219, 39, 119, 0.35);
            }
            .pcmc-mod-warn-toast {
                position: absolute;
                z-index: 100090;
                background: rgb(var(--neutral-900, 18 18 20) / 0.96);
                border: 1px solid var(--supporting, #db2777);
                color: rgb(var(--neutral-100, 240 240 240));
                padding: 6px 10px;
                border-radius: 6px;
                font-size: 11px;
                box-shadow: 0 6px 20px rgba(0, 0, 0, 0.65);
                display: flex;
                align-items: center;
                gap: 8px;
                left: 8px;
                right: 8px;
                top: 32px;
                animation: pcmc-pop-in 0.12s ease;
            }
            .pcmc-mod-card-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 5px 8px;
                gap: 6px;
                cursor: default;
                background: transparent;
            }
            .pcmc-mod-card-header:hover {
                background: rgb(var(--neutral-50, 255 255 255) / 0.04);
            }
            .pcmc-mod-chevron {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                width: 16px;
                height: 16px;
                color: rgb(var(--neutral-400));
                transition: transform 0.18s cubic-bezier(0.16, 1, 0.3, 1), color 0.15s;
                cursor: pointer;
                border-radius: 3px;
                flex-shrink: 0;
            }
            .pcmc-mod-chevron:hover {
                color: rgb(var(--neutral-100));
                background: rgba(255, 255, 255, 0.1);
            }
            .pcmc-mod-chevron.expanded {
                transform: rotate(90deg);
                color: rgb(var(--accent-500, 234 179 8));
            }
            .pcmc-mod-chevron svg,
            .pcmc-mod-chevron .pcmc-icon-mask {
                width: 14px !important;
                height: 14px !important;
                pointer-events: none;
            }
            .pcmc-mod-card-body {
                padding: 6px 8px 8px 8px;
                display: flex;
                flex-direction: column;
                gap: 6px;
                border-top: 1px solid rgb(var(--neutral-600, 70 70 76) / 0.25);
                background: rgb(var(--neutral-900, 18 18 20) / 0.3);
            }
            .pcmc-mod-card-body .pcmc-btn {
                background: rgb(var(--neutral-700, 50 50 55) / 0.45);
                border: 1px solid rgb(var(--neutral-600, 70 70 76) / 0.35);
                color: rgb(var(--neutral-200, 210 210 210));
                border-radius: 4px;
                transition: background 0.12s, color 0.12s, border-color 0.12s;
            }
            .pcmc-mod-card-body .pcmc-btn:hover {
                background: rgb(var(--neutral-600, 70 70 76) / 0.65);
                color: rgb(var(--neutral-50, 255 255 255));
                border-color: rgb(var(--neutral-500, 100 100 106) / 0.5);
            }
            .pcmc-mod-card-body .pcmc-btn-primary {
                background: rgb(var(--accent-500, 234 179 8) / 0.22);
                border: 1px solid rgb(var(--accent-500, 234 179 8) / 0.55);
                color: rgb(var(--accent-400, 250 204 21));
                font-weight: 600;
            }
            .pcmc-mod-card-body .pcmc-btn-primary:hover {
                background: rgb(var(--accent-500, 234 179 8) / 0.38);
                border-color: rgb(var(--accent-500, 234 179 8) / 0.8);
                color: #fff;
            }

            /* --- Modifiers Search & Stack Styles --- */
            .pcmc-mod-search-wrap {
                position: relative;
                width: 100%;
                display: flex;
                flex-direction: column;
            }
            .pcmc-mod-search-input {
                width: 100%;
                background: rgba(0, 0, 0, 0.25);
                border: 1px solid rgba(255, 255, 255, 0.1);
                border-radius: 4px;
                padding: 4px 8px;
                color: rgb(var(--neutral-100));
                font-size: 11px;
                outline: none;
                transition: border-color 0.15s;
                box-sizing: border-box;
            }
            .pcmc-mod-search-input:focus {
                border-color: rgb(var(--accent-500, 234 179 8));
            }
            .pcmc-mod-search-dropdown {
                position: relative;
                width: 100%;
                z-index: 10;
                margin-top: 4px;
                background: rgb(var(--neutral-850, 24 24 27) / 0.5);
                border: 1px solid rgb(var(--neutral-600) / 0.4);
                border-radius: 4px;
                box-sizing: border-box;
                display: flex;
                flex-direction: column;
                overflow-y: auto;
                scrollbar-gutter: stable;
                scrollbar-width: thin;
                scrollbar-color: rgb(var(--neutral-500) / var(--pcmc-neutral-500-opacity, 1)) transparent;
                transition: height 0.15s ease-out;
            }
            .pcmc-mod-search-dropdown::-webkit-scrollbar {
                width: 5px;
            }
            .pcmc-mod-search-dropdown::-webkit-scrollbar-track {
                background: transparent;
            }
            .pcmc-mod-search-dropdown::-webkit-scrollbar-thumb {
                background: rgb(var(--neutral-500) / var(--pcmc-neutral-500-opacity, 1));
                border-radius: 4px;
            }
            .pcmc-mod-search-dropdown::-webkit-scrollbar-thumb:hover {
                background: rgb(var(--neutral-400) / var(--pcmc-neutral-400-opacity, 1));
            }
            .pcmc-mod-search-item {
                display: flex;
                align-items: center;
                gap: 6px;
                padding: 0 8px;
                font-size: 11px;
                color: rgb(var(--neutral-200));
                cursor: pointer;
                border: none;
                background: transparent;
                text-align: left;
                width: 100%;
                transition: background 0.1s, color 0.1s;
            }
            .pcmc-mod-search-item:hover,
            .pcmc-mod-search-item.active {
                background: rgba(255, 255, 255, 0.1);
                color: rgb(var(--accent-400));
            }
            .pcmc-mod-search-item .pcmc-icon-mask {
                width: 14px !important;
                height: 14px !important;
                background-color: currentColor !important;
            }
            .pcmc-mod-stack-item {
                position: relative;
                transition: transform 0.15s, opacity 0.15s;
            }
            .pcmc-mod-stack-item.is-dragging {
                opacity: 0.4;
            }
            .pcmc-mod-stack-item.drag-over-top {
                border-top: 2px solid rgb(var(--accent-500, 234 179 8));
            }
            .pcmc-mod-stack-item.drag-over-bottom {
                border-bottom: 2px solid rgb(var(--accent-500, 234 179 8));
            }
            .pcmc-mod-drag-handle {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                width: 14px;
                height: 14px;
                cursor: grab;
                color: rgb(var(--neutral-400));
                flex-shrink: 0;
                transition: color 0.12s;
            }
            .pcmc-mod-drag-handle:hover {
                color: rgb(var(--neutral-100));
            }
            .pcmc-mod-drag-handle:active {
                cursor: grabbing;
            }
            .pcmc-mod-drag-handle svg,
            .pcmc-mod-drag-handle .pcmc-icon-mask {
                width: 14px !important;
                height: 14px !important;
                pointer-events: none;
            }
            .pcmc-mod-drag-handle .pcmc-icon-mask {
                background-color: currentColor !important;
                -webkit-mask-size: contain;
                mask-size: contain;
                -webkit-mask-position: center;
                mask-position: center;
                -webkit-mask-repeat: no-repeat;
                mask-repeat: no-repeat;
            }
            .pcmc-mod-drag-handle svg {
                background: transparent !important;
            }
            .pcmc-mod-remove-btn {
                background: none;
                border: none;
                color: rgb(var(--neutral-400));
                cursor: pointer;
                padding: 0;
                width: 20px;
                height: 20px;
                border-radius: 3px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
                transition: color 0.12s, background 0.12s;
            }
            .pcmc-mod-remove-btn svg,
            .pcmc-mod-remove-btn .pcmc-icon-mask {
                width: 13px !important;
                height: 13px !important;
                pointer-events: none;
                display: block;
                margin: auto;
            }
            .pcmc-mod-remove-btn .pcmc-icon-mask {
                background-color: currentColor !important;
                -webkit-mask-size: contain;
                mask-size: contain;
                -webkit-mask-position: center;
                mask-position: center;
                -webkit-mask-repeat: no-repeat;
                mask-repeat: no-repeat;
            }
            .pcmc-mod-remove-btn svg {
                background: transparent !important;
            }
            .pcmc-mod-remove-btn:hover {
                color: #ef4444;
                background: rgba(239, 68, 68, 0.15);
            }

            /* --- Edge Crease Button --- */
            .pcmc-edge-crease-btn {
                display: inline-flex;
                align-items: center;
                gap: 3px;
                padding: 1px 4px;
                border-radius: 3px;
                border: none;
                background: transparent;
                cursor: pointer;
                font-size: 9px;
                font-family: monospace;
                color: rgb(var(--neutral-400));
                opacity: 0;
                transition: opacity 0.12s, color 0.12s, background 0.12s;
                margin-left: auto;
                flex-shrink: 0;
            }
            .pcmc-edge-crease-btn.has-crease {
                opacity: 1 !important;
                color: rgb(var(--accent-500, 234 179 8)) !important;
                background: rgb(var(--accent-500, 234 179 8) / 0.15);
                font-weight: bold;
            }
            .pcmc-edge-crease-btn:hover {
                background: rgba(255, 255, 255, 0.12);
                color: rgb(var(--neutral-100));
            }
            .pcmc-edge-crease-btn svg,
            .pcmc-edge-crease-btn .pcmc-icon-mask {
                width: 12px;
                height: 12px;
            }
        `;
        document.head.appendChild(style);
    }

    S.safeSetStyle = safeSetStyle;
    S.injectGradientFilters = injectGradientFilters;
    S.findOutlinerContainer = findOutlinerContainer;
    S.injectStaticStyles = injectStaticStyles;
})();

