// #core/ui_styles.js
// Global CSS variables, window styles, controls, treeview, toolbars CSS
;(function() {
    'use strict';
    PCMC_INTERNAL.cssBlocks = PCMC_INTERNAL.cssBlocks || [];

    // Prepended to <head> without !important so Plasticity's native theme and Theme_Engine always win when present.
    PCMC_INTERNAL.fallbackCss = `
        :root {
            --accent-50: 236 253 245;  --accent-50-rgb: 236 253 245;
            --accent-100: 209 250 229; --accent-100-rgb: 209 250 229;
            --accent-200: 167 243 208; --accent-200-rgb: 167 243 208;
            --accent-300: 110 231 183; --accent-300-rgb: 110 231 183;
            --accent-400: 52 211 153;  --accent-400-rgb: 52 211 153;
            --accent-500: 16 185 129;  --accent-500-rgb: 16 185 129;
            --accent-600: 5 150 105;   --accent-600-rgb: 5 150 105;
            --accent-700: 4 120 87;    --accent-700-rgb: 4 120 87;
            --accent-800: 6 95 70;     --accent-800-rgb: 6 95 70;
            --accent-900: 6 78 59;     --accent-900-rgb: 6 78 59;
            --neutral-50: 255 255 255;  --neutral-50-rgb: 255 255 255;
            --neutral-100: 255 255 255; --neutral-100-rgb: 255 255 255;
            --neutral-200: 255 255 255; --neutral-200-rgb: 255 255 255;
            --neutral-300: 204 204 204; --neutral-300-rgb: 204 204 204;
            --neutral-400: 153 153 153; --neutral-400-rgb: 153 153 153;
            --neutral-500: 102 102 102; --neutral-500-rgb: 102 102 102;
            --neutral-600: 68 68 68;    --neutral-600-rgb: 68 68 68;
            --neutral-700: 33 33 33;    --neutral-700-rgb: 33 33 33;
            --neutral-800: 20 20 20;    --neutral-800-rgb: 20 20 20;
            --neutral-900: 12 12 12;    --neutral-900-rgb: 12 12 12;
            --supporting: #7c3aed;
        }
    `;

    const CSS_VARIABLES = `
        :root {
            --pcmc-z-overlay: 10000;
            --pcmc-z-window: 10050;
            --pcmc-z-tooltip: 100500;
            --pcmc-radius: 8px;
            /* Fallbacks: если Theme Engine отключен */
            --pcmc-bg-opacity: 0.95;
            --pcmc-blur: 10px;
        }
    `;

    const CSS_UTILITIES = `
        /* --- ИКОНКИ (SVG MASK) --- */
        .pcmc-icon-mask {
            display: inline-block;
            width: 14px;
            height: 14px;
            background-color: currentColor;
            -webkit-mask-size: contain;
            -webkit-mask-position: center;
            -webkit-mask-repeat: no-repeat;
            mask-size: contain;
            mask-position: center;
            mask-repeat: no-repeat;
            vertical-align: middle;
        }

        /* --- ТОСТ-УВЕДОМЛЕНИЯ --- */
        .pcmc-toast {
            position: fixed; bottom: 20px; right: 20px; padding: 12px 20px;
            border-radius: var(--pcmc-radius); color: rgb(var(--neutral-50)); font-weight: 500;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3); z-index: var(--pcmc-z-tooltip);
            transform: translateX(120%); transition: transform 0.3s ease, opacity 0.3s ease;
            border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            font-family: sans-serif; font-size: 13px;
        }
        .pcmc-toast-success { background: rgba(74, 222, 128, 0.95); border-color: rgba(74, 222, 128, 0.5); color: #000; }
        .pcmc-toast-error { background: rgba(248, 113, 113, 0.95); border-color: rgba(248, 113, 113, 0.5); }
        .pcmc-toast-info { background: rgba(99, 102, 241, 0.95); border-color: rgba(99, 102, 241, 0.5); }
        
        /* --- СКРОЛЛБАРЫ --- */
        .pcmc-scroll-area {
            overflow-y: auto;
            flex-grow: 1;
        }
        .pcmc-scroll-area::-webkit-scrollbar { width: 8px; height: 8px; }
        .pcmc-scroll-area::-webkit-scrollbar-track { background: rgba(0,0,0,0.1); }
        .pcmc-scroll-area::-webkit-scrollbar-thumb { background: rgb(var(--neutral-500) / var(--pcmc-neutral-500-opacity, 1)); border-radius: 4px; }
        .pcmc-scroll-area::-webkit-scrollbar-thumb:hover { background: rgb(var(--neutral-400) / var(--pcmc-neutral-400-opacity, 1)); }
    `;

    const CSS_WINDOWS = `
        /* --- ОКНА --- */
        .pcmc-window *, .pcmc-window *::before, .pcmc-window *::after {
            box-sizing: border-box;
        }
        .pcmc-window {
            position: fixed;
            background: rgb(var(--neutral-800-rgb, var(--neutral-800)) / var(--pcmc-bg-opacity));
            backdrop-filter: blur(var(--pcmc-blur));
            border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            border-radius: var(--pcmc-radius);
            box-shadow: none;
            color: rgb(var(--neutral-50));
            display: flex;
            flex-direction: column;
            z-index: var(--pcmc-z-window);
            font-family: sans-serif;
            transition: 0.2s;
        }
        
        /* [PCMC Blur Optimization] Fix: Restore blur on floating panels */
        .z-viewport-overlay > .bg-black-800-alpha,
        .z-viewport-overlay > .bg-neutral-800-alpha,
        .z-viewport-overlay > * > .bg-black-800-alpha,
        .z-viewport-overlay > * > .bg-neutral-800-alpha {
            backdrop-filter: blur(var(--pcmc-blur, 10px)) !important;
            -webkit-backdrop-filter: blur(var(--pcmc-blur, 10px)) !important;
        }

        .pcmc-window.pcmc-pinned {
            box-shadow: 0 0 0 1px rgb(var(--accent-500));
        }

        .pcmc-window-header {
            padding: 12px 15px;
            background: rgb(var(--neutral-900) / var(--pcmc-neutral-900-opacity, 0.7));
            border-bottom: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            border-radius: var(--pcmc-radius) var(--pcmc-radius) 0 0;
            display: flex;
            justify-content: space-between;
            align-items: center;
            cursor: grab;
            user-select: none;
        }
        .pcmc-window-header:active { cursor: grabbing; }
        
        .pcmc-window-footer {
            padding: 10px;
            border-top: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            display: flex;
            justify-content: flex-end;
            gap: 10px;
            background: rgb(var(--neutral-900) / var(--pcmc-neutral-900-opacity, 0.7));
            border-radius: 0 0 var(--pcmc-radius) var(--pcmc-radius);
        }
    `;

    const CSS_CONTROLS = `
        /* --- КНОПКИ --- */
        .pcmc-btn {
            padding: 6px 15px;
            background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));
            border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            color: rgb(var(--neutral-200));
            border-radius: 4px;
            cursor: pointer;
            font-size: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            transition: 0.2s;
        }
        .pcmc-btn:hover { background: rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); color: rgb(var(--neutral-50)); }
        
        .pcmc-btn-primary { background: rgb(var(--accent-600) / var(--pcmc-accent-600-opacity, 1)); border: none; color: rgb(var(--accent-50)); font-weight: bold; }
        .pcmc-btn-primary:hover { background: rgb(var(--accent-500) / var(--pcmc-accent-500-opacity, 1)); }
        
        .pcmc-btn-danger { background: rgba(239, 68, 68, 0.1); border-color: #ef4444; color: #ef4444; }
        .pcmc-btn-danger:hover { background: #ef4444; color: #fff; }

        .pcmc-icon-btn {
            background: none; border: none; padding: 4px; border-radius: 4px; cursor: pointer; color: rgb(var(--neutral-400)); transition: 0.2s; display: inline-flex; align-items: center; justify-content: center;
        }
        .pcmc-icon-btn:hover { background: rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); color: rgb(var(--neutral-50)); }
        .pcmc-icon-btn.active { color: rgb(var(--accent-500)); }

        /* --- COLOR PICKER POPUP (Glassmorphism) --- */
        .pcmc-color-popup {
            background: rgb(var(--neutral-800-rgb) / var(--pcmc-bg-opacity, 0.95));
            backdrop-filter: blur(var(--pcmc-blur, 10px)) !important;
            -webkit-backdrop-filter: blur(var(--pcmc-blur, 10px)) !important;
            border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            border-radius: 8px;
            box-shadow: 0 10px 30px rgba(0,0,0,0.5);
        }

        /* --- ВВОД (INPUT & SELECT) --- */
        .pcmc-input, .pcmc-select {
            background: rgb(var(--neutral-700-rgb, var(--neutral-700)) / var(--pcmc-neutral-700-opacity, 1));
            border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            color: rgb(var(--neutral-200));
            padding: 4px 6px;
            border-radius: 4px;
            font-size: 12px;
            outline: none;
            font-family: inherit;
            transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
        }
        .pcmc-input:hover, .pcmc-select:hover {
            background: rgb(var(--neutral-600-rgb, var(--neutral-600)) / var(--pcmc-neutral-600-opacity, 1));
            border-color: rgb(var(--neutral-500));
        }
        .pcmc-input:focus, .pcmc-select:focus { border-color: rgb(var(--accent-500)); }

        /* Альтернативный дизайн полей ввода (Filled / Native) */
        .pcmc-input.pcmc-input-filled {
            background: rgb(var(--neutral-50, 255 255 255) / 0.05);
            border: 1px solid transparent;
            color: rgb(var(--neutral-300));
            padding: 4px 7px;
            border-radius: 4px;
            font-weight: 500;
            text-align: center;
            height: 24px;
            transition: background 0.1s, box-shadow 0.1s;
        }
        .pcmc-input.pcmc-input-filled:hover {
            background: rgb(var(--neutral-50, 255 255 255) / 0.1);
        }
        .pcmc-input.pcmc-input-filled:focus, .pcmc-input.pcmc-input-filled:focus-visible {
            background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 0.5));
            border-color: transparent;
            box-shadow: inset 0 0 0 1px rgb(var(--accent-500));
            outline: none;
        }
        .pcmc-input.pcmc-input-filled::placeholder { font-weight: 400; color: rgb(var(--neutral-400)); }
        .pcmc-input.pcmc-input-filled:disabled { background: rgb(var(--neutral-50, 255 255 255) / 0.05); color: rgb(var(--neutral-600)); cursor: not-allowed; }
        .pcmc-input.pcmc-input-filled:disabled::placeholder { color: rgb(var(--neutral-600)); }
        .pcmc-input.pcmc-input-filled[type="number"] { cursor: col-resize; }

        .pcmc-input[type="number"] { -moz-appearance: textfield; }
        .pcmc-input[type="number"]::-webkit-inner-spin-button,
        .pcmc-input[type="number"]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
        .pcmc-input[type="number"]:hover::-webkit-inner-spin-button,
        .pcmc-input[type="number"]:focus::-webkit-inner-spin-button { -webkit-appearance: auto; appearance: auto; }

        /* --- КАСТОМНЫЙ SELECT (DROPDOWN) --- */
        .pcmc-custom-select-wrapper {
            position: relative;
            width: 100%;
            user-select: none;
            background: transparent !important;
            border: none !important;
            padding: 0 !important;
        }
        .pcmc-custom-select-display {
            display: flex;
            justify-content: space-between;
            align-items: center;
            cursor: pointer;
            width: 100%;
            box-sizing: border-box;
            padding: 4px 8px;
            background: rgb(var(--neutral-700-rgb, var(--neutral-700)) / var(--pcmc-neutral-700-opacity, 1));
            border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            border-radius: 4px;
            color: rgb(var(--neutral-200));
            font-size: 12px;
            transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
        }
        .pcmc-custom-select-display:hover {
            background: rgb(var(--neutral-600-rgb, var(--neutral-600)) / var(--pcmc-neutral-600-opacity, 1));
            border-color: rgb(var(--neutral-500));
            color: rgb(var(--neutral-50));
        }
        .pcmc-custom-select-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .pcmc-optgroup { padding: 8px 8px 4px 8px; font-size: 11px; font-weight: bold; color: rgb(var(--neutral-400)); text-transform: uppercase; }
        .pcmc-option { padding: 6px 8px; font-size: 12px; color: rgb(var(--neutral-200)); cursor: pointer; border-radius: 4px; transition: background 0.1s, color 0.1s; }
        .pcmc-option:hover { background: rgb(var(--accent-600) / var(--pcmc-accent-600-opacity, 1)); color: rgb(var(--accent-50)); }
        .pcmc-option.selected { background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1)); color: rgb(var(--neutral-50)); }
        .pcmc-custom-select-dropdown {
            background: rgb(var(--neutral-800-rgb, var(--neutral-800)) / var(--pcmc-bg-opacity, 0.95));
            backdrop-filter: blur(var(--pcmc-blur, 10px));
            -webkit-backdrop-filter: blur(var(--pcmc-blur, 10px));
            border-radius: var(--pcmc-radius, 6px);
        }

        /* --- ПЕРЕКЛЮЧАТЕЛИ (SWITCH) --- */
        .pcmc-switch {
            position: relative; display: inline-block; width: 36px; height: 20px;
        }
        .pcmc-switch-sm { width: 28px; height: 16px; }
        .pcmc-switch-lg { width: 44px; height: 24px; }
        
        .pcmc-switch input { opacity: 0; width: 0; height: 0; }
        .pcmc-switch-slider {
            position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0;
            background-color: rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); transition: .3s; border-radius: 999px;
        }
        .pcmc-switch-slider:before {
            position: absolute; content: ""; left: 2px; bottom: 2px;
            background-color: white; transition: .3s; border-radius: 50%;
        }
        .pcmc-switch .pcmc-switch-slider:before { height: 16px; width: 16px; }
        .pcmc-switch input:checked + .pcmc-switch-slider { background-color: rgb(var(--accent-600) / var(--pcmc-accent-600-opacity, 1)); }
        .pcmc-switch input:checked + .pcmc-switch-slider:before { transform: translateX(16px); }
        
        .pcmc-switch-sm .pcmc-switch-slider:before { height: 12px; width: 12px; }
        .pcmc-switch-sm input:checked + .pcmc-switch-slider:before { transform: translateX(12px); }
        
        .pcmc-switch-lg .pcmc-switch-slider:before { height: 20px; width: 20px; }
        .pcmc-switch-lg input:checked + .pcmc-switch-slider:before { transform: translateX(20px); }

        /* --- ПОЛЗУНКИ (RANGE) --- */
        .pcmc-window input[type="range"],
        .pcmc-color-popup input[type="range"] {
            -webkit-appearance: none;
            appearance: none;
            width: 100%;
            height: 4px;
            background: rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            border-radius: 2px;
            outline: none;
        }
        .pcmc-window input[type="range"]::-webkit-slider-thumb,
        .pcmc-color-popup input[type="range"]::-webkit-slider-thumb {
            -webkit-appearance: none;
            appearance: none;
            width: 14px;
            height: 14px;
            border-radius: 50%;
            background: rgb(var(--accent-500) / var(--pcmc-accent-500-opacity, 1));
            cursor: pointer;
            transition: transform 0.1s, background 0.1s;
            box-shadow: 0 1px 3px rgba(0,0,0,0.5);
        }
        .pcmc-window input[type="range"]::-webkit-slider-thumb:hover,
        .pcmc-color-popup input[type="range"]::-webkit-slider-thumb:hover {
            transform: scale(1.15);
            background: rgb(var(--accent-400) / var(--pcmc-accent-400-opacity, 1));
        }
        
        /* --- УНИВЕРСАЛЬНЫЙ ПОИСК --- */
        .pcmc-search-wrapper { position: relative; display: flex; align-items: center; }
        .pcmc-search-icon { position: absolute; top: 50%; transform: translateY(-50%); color: rgb(var(--neutral-400)); display: flex; pointer-events: none; }
        .pcmc-search-clear { position: absolute; top: 50%; transform: translateY(-50%); padding: 2px; display: none; }
        
        .pcmc-search-underline .pcmc-search-icon { left: 0; }
        .pcmc-search-underline .pcmc-search-input {
            background: transparent !important; border: none !important;
            border-bottom: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)) !important;
            border-radius: 0 !important; padding-left: 20px !important; padding-right: 20px !important;
            transition: border-bottom-color 0.2s; width: 100%; box-sizing: border-box;
        }
        .pcmc-search-underline .pcmc-search-input:focus { border-bottom-color: rgb(var(--accent-500)) !important; }
        .pcmc-search-underline .pcmc-search-clear { right: 0; }

        .pcmc-search-contained .pcmc-search-icon { left: 8px; }
        .pcmc-search-contained .pcmc-search-input {
            padding-left: 28px !important; padding-right: 24px !important; width: 100%; box-sizing: border-box;
        }
        .pcmc-search-contained .pcmc-search-clear { right: 4px; }
    `;

    const CSS_COMPONENTS = `
        /* --- ТАБЛИЦЫ --- */
        .pcmc-table { width: 100%; border-collapse: collapse; font-size: 13px; }
        .pcmc-table th { text-align: left; color: rgb(var(--neutral-400)); border-bottom: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); padding: 10px; font-weight: normal; }
        .pcmc-table td { padding: 10px; border-bottom: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1)); }
        .pcmc-table tr:hover td { background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.5)); }

        /* --- ВКЛАДКИ (TABS) --- */
        .pcmc-tabs { display: flex; flex-direction: column; width: 100%; flex-grow: 1; min-height: 0; border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); border-radius: var(--pcmc-radius, 6px); background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 0.3)); overflow: hidden; }
        .pcmc-tabs-vertical { flex-direction: row; }
        .pcmc-tabs-header { display: flex; gap: 2px; border-bottom: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); flex-shrink: 0; background: rgb(var(--neutral-900) / var(--pcmc-neutral-900-opacity, 0.4)); }
        .pcmc-tabs-vertical .pcmc-tabs-header { flex-direction: column; border-bottom: none; border-right: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); padding-right: 4px; }
        .pcmc-tabs-body { flex-grow: 1; min-height: 0; display: flex; flex-direction: column; }
        .pcmc-tabs-vertical .pcmc-tabs-body { padding-left: 10px; }
        .pcmc-tab-btn {
            padding: 7px 15px; border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); background: rgb(var(--neutral-900) / 0.4); color: rgb(var(--neutral-400));
            border-radius: 4px 4px 0 0; cursor: pointer; font-size: 12px; font-weight: 600; transition: 0.2s;
            border-bottom: 2px solid transparent; display: flex; align-items: center; gap: 6px;
            position: relative; z-index: 1;
            box-sizing: border-box;
        }
        .pcmc-tab-btn:focus-visible { outline: 2px solid rgb(var(--accent-500)); outline-offset: -2px; }
        .pcmc-tabs-vertical .pcmc-tab-btn {
            border-radius: 4px 0 0 4px; border-bottom: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); border-right: 2px solid transparent; margin-bottom: 0; margin-right: -1px; justify-content: flex-start;
        }
        .pcmc-tab-btn:hover { color: rgb(var(--neutral-200)); background: rgb(var(--neutral-900) / 0.7); }
        .pcmc-tab-btn.active {
            color: rgb(var(--neutral-50)); background: rgb(var(--neutral-900) / var(--pcmc-neutral-900-opacity, 0.7));
            border-color: rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            border-bottom-color: rgb(var(--accent-600) / var(--pcmc-accent-600-opacity, 1));
            z-index: 2;
        }
        .pcmc-tabs-vertical .pcmc-tab-btn.active {
            border-bottom-color: rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            border-right-color: rgb(var(--accent-600) / var(--pcmc-accent-600-opacity, 1));
        }
        
        /* Вкладки в шапке окна (header) */
        .pcmc-window-header .pcmc-tab-btn { background: rgb(var(--neutral-800) / 0.4); }
        .pcmc-window-header .pcmc-tab-btn:hover { background: rgb(var(--neutral-800) / 0.7); }
        .pcmc-window-header .pcmc-tab-btn.active { background: rgb(var(--neutral-800-rgb, var(--neutral-800)) / var(--pcmc-bg-opacity, 1)); }
        .pcmc-tab-pane { padding: 5px 0; flex-grow: 1; min-height: 0; flex-direction: column; overflow: hidden; }
        .pcmc-tabs-vertical .pcmc-tab-pane { padding: 0; }

        /* --- СТИЛЬНЫЙ САЙДБАР (ВЕРТИКАЛЬНЫЕ ВКЛАДКИ) --- */
        .pcmc-sidebar {
            display: flex;
            flex-direction: column;
            width: 170px;
            flex-shrink: 0;
            background: rgb(var(--neutral-900) / 0.35);
            border-right: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));
            padding: 6px 0;
            gap: 2px;
            overflow-y: auto;
            height: 100%;
            box-sizing: border-box;
            border-radius: 0 0 0 var(--pcmc-radius);
        }
        .pcmc-window:has(.pcmc-window-footer) .pcmc-sidebar {
            border-radius: 0;
        }
        .pcmc-sidebar .pcmc-tab-btn {
            width: calc(100% - 16px);
            margin: 2px 8px;
            border: 1px solid rgb(var(--neutral-700) / 0.8);
            border-radius: 4px;
            background: transparent;
            padding: 8px 12px;
            justify-content: flex-start;
            text-align: left;
            font-size: 11px;
            font-weight: 500;
            color: rgb(var(--neutral-400));
            cursor: pointer;
            transition: 0.15s ease-in-out;
            box-sizing: border-box;
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .pcmc-sidebar .pcmc-tab-btn:hover {
            background: rgb(var(--neutral-700) / 0.3);
            color: rgb(var(--neutral-200));
            border-color: rgb(var(--neutral-600));
        }
        .pcmc-sidebar .pcmc-tab-btn.active {
            background: rgb(var(--neutral-700) / 0.6);
            color: rgb(var(--neutral-50));
            border-color: rgb(var(--accent-500));
            font-weight: 600;
        }

        /* --- СПОЙЛЕРЫ (ACCORDIONS) --- */
        .pcmc-details {
            background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 1)); border: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));
            border-radius: var(--pcmc-radius); margin-bottom: 8px; overflow: hidden;
        }
        .pcmc-summary {
            padding: 10px 12px; background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 1));
            border-bottom: 1px solid transparent; cursor: pointer; font-weight: 600; font-size: 13px; color: rgb(var(--neutral-100)); user-select: none; list-style: none;
            display: flex; align-items: center; justify-content: space-between; transition: background 0.2s;
        }
        .pcmc-summary::-webkit-details-marker { display: none; }
        .pcmc-summary:hover { background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1)); }
        .pcmc-details[open] .pcmc-summary { border-bottom: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1)); }
        .pcmc-summary::after { content: ''; display: block; width: 6px; height: 6px; border-right: 2px solid rgb(var(--neutral-400)); border-bottom: 2px solid rgb(var(--neutral-400)); transform: rotate(-45deg); transition: transform 0.2s ease, border-color 0.2s; margin-right: 2px; }
        .pcmc-details[open] .pcmc-summary::after { transform: rotate(45deg); border-color: rgb(var(--neutral-200)); }
        .pcmc-details-body { padding: 12px; }
    `;

    const CSS_MOD_TREEVIEW = `
        /* --- DYNAMIC TREE VIEW --- */
        .pcmc-tree-row { display: flex; align-items: center; height: 28px; padding-right: 4px; cursor: pointer; user-select: none; color: rgb(var(--neutral-300)); border-radius: 4px; margin-bottom: 1px; }
        .pcmc-tree-row:hover { background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 0.5)); }
        .pcmc-tree-indent { position: relative; width: 14px; height: 100%; margin-right: 6px; }
        .pcmc-tree-indent::after { content: ''; position: absolute; top: 0; bottom: -2px; right: 0; border-right: 1px solid rgb(var(--neutral-700)); }
        .pcmc-tree-chevron { width: 16px; height: 16px; display: flex; align-items: center; justify-content: center; color: rgb(var(--neutral-400)); transition: transform 0.2s; transform: rotate(90deg); }
        .pcmc-tree-chevron.collapsed { transform: rotate(0deg); }
        .pcmc-tree-icon { width: 16px; height: 16px; margin: 0 6px; color: rgb(var(--neutral-400)); display: flex; align-items: center; justify-content: center; }
        .pcmc-tree-name { flex-grow: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 13px; font-weight: 500; }
        .pcmc-tree-actions { display: flex; align-items: center; }
        .pcmc-tree-children { display: block; }
        .pcmc-tree-children.collapsed { display: none; }
    `;

    const CSS_TOOLTIPS = `
        /* --- ТУЛТИПЫ --- */
        #pcmc-tooltip {
            position: fixed;
            background: rgb(var(--neutral-800-rgb) / var(--pcmc-bg-opacity, 0.95));
            backdrop-filter: blur(var(--pcmc-blur, 10px)) !important;
            -webkit-backdrop-filter: blur(var(--pcmc-blur, 10px)) !important;
            color: rgb(var(--neutral-200));
            border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            padding: 4px 8px;
            min-height: 28px;
            border-radius: 8px;
            font-size: 12px;
            z-index: var(--pcmc-z-tooltip, 100500);
            pointer-events: none;
            opacity: 0;
            visibility: hidden;
            display: flex;
            align-items: center;
            justify-content: center;
            transform: translateY(4px) scale(0.98);
            transition: opacity 75ms ease-out, transform 75ms ease-out, visibility 75ms;
            box-shadow: 0 4px 10px rgba(0,0,0,0.15);
            white-space: pre;
            font-family: sans-serif;
            font-weight: 400;
        }
        #pcmc-tooltip.visible {
            opacity: 1;
            visibility: visible;
            transform: translateY(0) scale(1);
        }
        #pcmc-tooltip kbd {
            background: rgb(var(--neutral-100, 255 255 255) / 0.1);
            color: rgb(var(--neutral-400, 153 153 153));
            min-width: 20px;
            height: 16px;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            border-radius: 4px;
            padding: 0 4px;
            margin-left: 6px;
            font-family: inherit;
            font-size: 11px;
        }
    `;

    const CSS_TOOLBARS = `
        /* --- ДВИЖОК ПАНЕЛЕЙ (UNIFIED TOOLBAR ENGINE) --- */
        .custom-toolbar-panel {
            position: fixed;
            display: flex;
            flex-direction: column;
            overflow: visible;
            z-index: 100;
            border-radius: 6px;
            --tb-bg: var(--neutral-800-rgb, 30 30 30);
            --tb-alpha: var(--pcmc-neutral-800-opacity, var(--pcmc-bg-opacity, .95));
            --tb-blur: var(--pcmc-blur, 10px);
            --tb-border: var(--neutral-700);
            --tb-accent: var(--accent-500);
            border: none;
            box-sizing: border-box;
            pointer-events: auto;
        }
        .custom-toolbar-panel.is-editing {
            z-index: 10000;
        }
        .custom-toolbar-panel-bg {
            position: absolute;
            inset: 0;
            pointer-events: none;
            z-index: 0;
            border-radius: inherit;
            background: rgb(var(--tb-bg) / var(--tb-alpha));
            backdrop-filter: blur(var(--tb-blur));
            -webkit-backdrop-filter: blur(var(--tb-blur));
            box-sizing: border-box;
            transition: background-color 0.2s, border 0.2s, backdrop-filter 0.2s, box-shadow 0.2s;
            transform: translateZ(0px);
        }
        .custom-toolbar-panel.is-editing .custom-toolbar-panel-bg {
            border: 1px solid rgb(var(--accent-500)) !important;
            box-shadow: 0 0 0 1px rgb(var(--accent-500)), 0 4px 12px rgba(0, 0, 0, 0.5) !important;
        }
        .custom-toolbar-panel.tb-ghost {
            background: transparent !important;
            border-color: transparent !important;
            box-shadow: none !important;
        }
        .custom-toolbar-panel.tb-ghost .custom-toolbar-panel-bg {
            display: none !important;
        }
        .custom-toolbar-grid {
            flex-grow: 1;
            display: flex;
            flex-wrap: wrap;
            align-content: flex-start;
            justify-content: flex-start;
            position: relative;
            z-index: 1;
        }
        .custom-toolbar-cell {
            width: 32px;
            height: 32px;
            background: rgb(var(--neutral-700-rgb, var(--neutral-700)) / var(--pcmc-neutral-700-opacity, 1));
            border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));
            border-radius: 4px;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            color: white;
            font-weight: bold;
            cursor: pointer;
            position: relative;
            z-index: 2;
            user-select: none;
            box-sizing: border-box;
            transition: transform 0.15s cubic-bezier(0.4, 0, 0.2, 1),
                        box-shadow 0.15s cubic-bezier(0.4, 0, 0.2, 1),
                        background-color 0.15s ease,
                        border-color 0.15s ease;
            transform: translateZ(2px);
        }
        .custom-toolbar-cell::after {
            content: '';
            position: absolute;
            top: 0; left: 0; right: 0; bottom: 0;
            border-radius: inherit;
            background-color: rgb(255, 255, 255);
            opacity: 0;
            transition: opacity 0.15s ease;
            pointer-events: none;
        }
        .custom-toolbar-panel:not(.is-editing) .custom-toolbar-cell:hover,
        #pcmc-group-flyout .custom-toolbar-cell:hover {
            transform: translateY(-1px) scale(1.06) translateZ(2px);
            box-shadow: 0 4px 10px rgba(0, 0, 0, 0.35);
            z-index: 5;
        }
        .custom-toolbar-panel:not(.is-editing) .custom-toolbar-cell:hover::after,
        #pcmc-group-flyout .custom-toolbar-cell:hover::after {
            opacity: 0.15;
        }
        .custom-toolbar-panel:not(.is-editing) .custom-toolbar-cell:active,
        #pcmc-group-flyout .custom-toolbar-cell:active {
            transform: translateY(0) scale(0.95) translateZ(2px);
            box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
        }
        .custom-toolbar-panel:not(.is-editing) .custom-toolbar-cell:active::after,
        #pcmc-group-flyout .custom-toolbar-cell:active::after {
            opacity: 0.3;
            background-color: rgb(0, 0, 0);
        }
        /* --- КРЕСТИК УДАЛЕНИЯ ЭЛЕМЕНТА ПАНЕЛИ --- */
        .cell-remove-icon {
            position: absolute;
            top: -2px;
            right: -2px;
            width: 14px;
            height: 14px;
            background: transparent;
            color: rgb(var(--neutral-400));
            font-size: 13px;
            line-height: 1;
            font-weight: 500;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            z-index: 20;
            user-select: none;
            transition: transform 0.1s ease, color 0.1s ease;
        }
        .cell-remove-icon:hover {
            color: rgb(var(--neutral-100));
            transform: scale(1.2);
        }
        .separator-cell .cell-remove-icon {
            top: 0;
            right: 50%;
            transform: translateX(50%);
        }
        .separator-cell:hover .cell-remove-icon {
            color: rgb(var(--neutral-100));
            transform: translateX(50%) scale(1.2);
        }
        .custom-toolbar-cell svg {
            width: 100%;
            height: 100%;
            transition: color 0.15s ease;
        }
        .custom-toolbar-panel:not(.is-editing) .custom-toolbar-cell:hover svg {
            color: rgb(var(--neutral-100)) !important;
        }
        .spacer-cell {
            background: transparent !important;
            border: 1px dashed rgb(var(--neutral-600)) !important;
            cursor: default !important;
        }
        .custom-toolbar-panel:not(.is-editing) .spacer-cell {
            border-color: transparent !important;
        }
        .custom-toolbar-panel:not(.is-editing) .label-cell.is-non-clickable,
        #pcmc-group-flyout .label-cell.is-non-clickable {
            cursor: default !important;
            pointer-events: none !important;
        }
        .custom-toolbar-panel:not(.is-editing) .label-cell.is-non-clickable:hover,
        .custom-toolbar-panel:not(.is-editing) .label-cell.is-non-clickable:active,
        #pcmc-group-flyout .label-cell.is-non-clickable:hover,
        #pcmc-group-flyout .label-cell.is-non-clickable:active {
            transform: translateZ(2px) !important;
            box-shadow: none !important;
        }
        .custom-toolbar-panel:not(.is-editing) .label-cell.is-non-clickable:hover::after,
        .custom-toolbar-panel:not(.is-editing) .label-cell.is-non-clickable:active::after,
        #pcmc-group-flyout .label-cell.is-non-clickable:hover::after,
        #pcmc-group-flyout .label-cell.is-non-clickable:active::after {
            opacity: 0 !important;
        }
        .custom-toolbar-resizer {
            position: absolute;
            right: 0;
            bottom: 0;
            width: 12px;
            height: 12px;
            cursor: se-resize;
            background: linear-gradient(135deg, transparent 50%, rgb(var(--accent-500)) 50%);
            border-bottom-right-radius: 5px;
            z-index: 100;
        }
        #pcmc-group-flyout {
            position: absolute;
            z-index: 100000;
            border-radius: 6px;
            box-sizing: border-box;
            box-shadow: 0 8px 24px rgba(0,0,0,0.6);
        }
    `;

    PCMC_INTERNAL.cssBlocks.push(
        CSS_VARIABLES,
        CSS_UTILITIES,
        CSS_WINDOWS,
        CSS_CONTROLS,
        CSS_COMPONENTS,
        CSS_MOD_TREEVIEW,
        CSS_TOOLTIPS,
        CSS_TOOLBARS
    );
})();

