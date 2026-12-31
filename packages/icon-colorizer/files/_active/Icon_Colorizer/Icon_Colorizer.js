/**
 * Icon_Colorizer: styling for Plasticity's native SVG tool sidebar.
 *
 * Contract with other mods (keep stable):
 * - The native toolbar gets id `customized-toolbar` (Floating_Outliner, ModPanel, and other extensions look for it).
 * - The settings button has id `ui-settings-button` (_ModManager, PCMC_IconManager look for it).
 * - `pcmc-svg-settings-changed` is dispatched on window after settings that affect the look are saved
 *   (detail: a copy of the settings). Outliner_Groups and ModPanel can listen instead of polling.
 * - `pcmc-svg-toolbar-ready` is dispatched on window when the toolbar is found (detail: { toolbar }).
 *
 * Styling works without _PCMC_Core; the settings window needs window.PCMC_UI.
 *
 * @data-map Mods_data/Storage/style_svg.json
 */
(function () {
    'use strict';

    const VERSION = '1.1.0';
    const MOD_NAME = 'Icon_Colorizer';
    const INSTANCE_KEY = '__pcmc_style_svg_instance';
    const STORAGE_NAME = 'style_svg';
    const LEGACY_KEY = 'plasticityCustomUISettings';
    const TOOLBAR_ID = 'customized-toolbar';
    const BUTTON_ID = 'ui-settings-button';
    const PANEL_ID = 'style-svg-settings-panel';
    const STYLE_ID = 'custom-ui-dynamic-styles';
    const SETTINGS_COMMAND = 'command:interface:style-svg-settings';
    const EVENT_SETTINGS = 'pcmc-svg-settings-changed';
    const EVENT_READY = 'pcmc-svg-toolbar-ready';
    const WAIT_STEP_MS = 500;
    const WAIT_LIMIT_MS = 60000;
    const GUARD_MS = 2000;
    const COMMIT_DELAY_MS = 200;

    const api = window.__plasticity_mods_api;
    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';

    const CROSS_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    const GEAR_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';

    // --- Localization ---

    const langData = {
        "panel_title": "SVG Toolbar Settings",
        "cat_line": "Lines", "cat_curve": "Curves", "cat_polygon": "Polygons",
        "cat_rectangle": "Rectangles", "cat_curve_ops": "Curve Ops",
        "cat_solid": "Solids", "cat_measure": "Measure",
        "sec_background": "Background", "sec_position": "Position",
        "sec_corners": "Corner Radius", "sec_sizes": "Dimensions",
        "sec_icon_offset": "Icon Offset", "sec_separators": "Separators",
        "sec_coloring": "Tool Coloring", "sec_system": "System",
        "lbl_custom_color": "Custom Color", "lbl_color": "Color", "lbl_opacity": "Opacity",
        "lbl_custom_pos": "Custom Position", "lbl_sync_corners": "Sync Corners",
        "lbl_tl": "Top Left", "lbl_tr": "Top Right", "lbl_br": "Bottom Right", "lbl_bl": "Bottom Left",
        "lbl_btn_size": "Button Size", "lbl_icon_size": "Icon Size", "lbl_spacing": "Spacing",
        "lbl_x_offset": "X Offset", "lbl_y_offset": "Y Offset",
        "lbl_length": "Length", "lbl_width": "Width", "lbl_enable_color": "Enable Coloring",
        "lbl_hover_anim": "Hover Animation", "lbl_hide_panel": "Hide Panel",
        "lbl_hide": "Hide",
        "lbl_global_ui": "Style tooltips and snap guides",
        "hint_global_ui": "Dark tooltips and accent-colored dashed snap frames everywhere in Plasticity, not only on this toolbar.",
        "msg_hide_warning": "The panel will be hidden. You can restore it at any time via the Command Hub (default Ctrl+P) by searching for 'Interface Style Svg Settings'. Hide panel?",
        "btn_export": "Export JSON", "btn_import": "Import JSON", "btn_reset": "Reset to Default",
        "warn_title": "IMPORTANT INFO:",
        "warn_spacing": "Changing spacing requires a restart to adjust the hitbox.",
        "warn_lost_panel": "If the panel is lost under the header: Turn ON Custom Position, move it, then Turn OFF.",
        "msg_export_ok": "Settings exported successfully!",
        "msg_export_err": "Export failed.",
        "msg_import_ok": "Settings imported successfully!",
        "msg_import_err": "Error: Invalid JSON.",
        "msg_reset_confirm": "Reset all settings to default?",
        "lbl_x_pct": "X (%)",
        "lbl_y_pct": "Y (%)",
        "lbl_sep_short": "Sep:",
        "title_sep": "Separator",
        "btn_yes": "Yes",
        "btn_cancel": "Cancel",
        "msg_reset_done": "Reset to defaults"
    };

    const t = (key) => langData[key] || key;

    /** Picks the UI language; only plain language codes reach the file name. */
    function getLanguage() {
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const lang = localStorage.getItem('pls_boot_lang') || sysLang;
        return /^[a-z]{2}(-[a-z]{2})?$/i.test(lang) ? lang : 'en';
    }

    /** Merges the translation file (mod folder first, then the shared localization folder). */
    function loadTranslations() {
        if (!api || !api.fs || !api.path) return;
        const lang = getLanguage();
        if (lang === 'en') return;
        const baseDir = modDir || (api.env && api.env.mods);
        if (!baseDir) return;
        const fileName = `${MOD_NAME}_lang_${lang}.json`;
        const candidates = [
            api.path.join(baseDir, fileName),
            api.path.join(api.path.dirname(baseDir), 'localization', fileName)
        ];
        try {
            const found = candidates.find(p => api.fs.existsSync(p));
            if (found) Object.assign(langData, JSON.parse(api.fs.readFileSync(found, 'utf-8')));
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] I18N Error:`, e);
        }
    }

    // --- Tool categories ---

    const CATEGORY_LIST = ['line', 'curve', 'polygon', 'rectangle', 'curve-ops', 'solid', 'measure'];
    const CATEGORY_LABEL_KEYS = {
        line: 'cat_line', curve: 'cat_curve', polygon: 'cat_polygon', rectangle: 'cat_rectangle',
        'curve-ops': 'cat_curve_ops', solid: 'cat_solid', measure: 'cat_measure'
    };
    const toolCategories = {
        'line': 'line', 'polyline': 'line',
        'curve': 'curve', 'center-circle': 'curve', 'spiral': 'curve', 'control-point-curve': 'curve',
        'two-point-circle': 'curve', 'three-point-circle': 'curve', 'tangent-circle': 'curve',
        'center-point-arc': 'curve', 'three-point-arc': 'curve', 'tangent-arc': 'curve', 'ellipse': 'curve',
        'polygon': 'polygon',
        'corner-rectangle': 'rectangle', 'center-rectangle': 'rectangle', 'three-point-rectangle': 'rectangle',
        'bridge-curve': 'curve-ops', 'trim': 'curve-ops', 'split-segment': 'curve-ops', 'insert-knot': 'curve-ops',
        'sphere': 'solid', 'corner-box': 'solid', 'center-box': 'solid', 'three-point-box': 'solid', 'cylinder': 'solid',
        'measure-distance': 'measure', 'measure-continuity': 'measure', 'toggle-curvature': 'measure'
    };

    // --- Settings model ---

    const defaultSettings = {
        overrideThemeBg: false,
        panelBgColor: '#222222',
        panelBgOpacity: 0.8,
        buttonSize: 32,
        iconSize: 12,
        buttonSpacing: 9,
        hoverAnimation: false,
        colorsEnabled: false,
        colors: {
            line: '#3DED7D', curve: '#3DED7D', polygon: '#3DED7D', rectangle: '#3DED7D',
            'curve-ops': '#ED593D', solid: '#3DC5ED', measure: '#FFFFFF'
        },
        separatorColor: '#5a6578',
        separatorSpacing: 8,
        separatorLength: 20,
        separatorWidth: 1,
        separatorsEnabled: {
            line: false, curve: false, polygon: false, rectangle: false,
            'curve-ops': false, solid: false, measure: false
        },
        useCustomPosition: false,
        panelX: 0, panelY: 28,
        radiusTopLeft: 8, radiusTopRight: 8, radiusBottomRight: 8, radiusBottomLeft: 8,
        syncCorners: true,
        iconOffsetX: 0,
        iconOffsetY: 0,
        hidePanel: false,
        styleGlobalUi: true,
        sectionsExpanded: {
            position: false, corners: false, main: false, sizes: false,
            iconPosition: false, separators: false, colors: false, other: false
        }
    };

    const BOOL_KEYS = ['overrideThemeBg', 'hoverAnimation', 'colorsEnabled', 'useCustomPosition', 'syncCorners', 'hidePanel', 'styleGlobalUi'];
    const COLOR_KEYS = ['panelBgColor', 'separatorColor'];
    // panelX/panelY hold either the dragged pixel position or the custom position (vh/vw), so the range is wide.
    const NUMBER_LIMITS = {
        panelBgOpacity: [0, 1], buttonSize: [28, 56], iconSize: [12, 32], buttonSpacing: [0, 16],
        separatorSpacing: [0, 24], separatorLength: [0, 50], separatorWidth: [0, 5],
        panelX: [-10000, 10000], panelY: [-10000, 10000],
        radiusTopLeft: [0, 24], radiusTopRight: [0, 24], radiusBottomRight: [0, 24], radiusBottomLeft: [0, 24],
        iconOffsetX: [-15, 15], iconOffsetY: [-15, 15]
    };
    const CORNER_KEYS = ['radiusTopLeft', 'radiusTopRight', 'radiusBottomRight', 'radiusBottomLeft'];

    const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
    const isBool = (v) => typeof v === 'boolean';
    const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
    const cloneJson = (v) => JSON.parse(JSON.stringify(v));

    /** Accepts only colors that cannot break out of a CSS declaration. */
    function isCssColor(v) {
        if (typeof v !== 'string') return false;
        return /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)
            || /^(?:rgba?|hsla?)\(\s*[\d.\s,%\/+-]+\)$/i.test(v);
    }

    function toFiniteNumber(v) {
        if (typeof v === 'number') return v;
        if (typeof v === 'string' && v.trim() !== '') return Number(v);
        return NaN;
    }

    function mergeMap(target, source, isValid) {
        if (!isPlainObject(source)) return;
        Object.keys(target).forEach(k => { if (isValid(source[k])) target[k] = source[k]; });
    }

    /**
     * Builds a fresh, validated settings object from any input (file, import, legacy storage).
     * Unknown keys are dropped, wrong types fall back to defaults, numbers are clamped.
     */
    function mergeSettings(raw) {
        const src = isPlainObject(raw) ? raw : {};
        const out = cloneJson(defaultSettings);
        BOOL_KEYS.forEach(k => { if (isBool(src[k])) out[k] = src[k]; });
        COLOR_KEYS.forEach(k => { if (isCssColor(src[k])) out[k] = src[k]; });
        Object.entries(NUMBER_LIMITS).forEach(([k, [min, max]]) => {
            const v = toFiniteNumber(src[k]);
            if (Number.isFinite(v)) out[k] = clamp(v, min, max);
        });
        mergeMap(out.colors, src.colors, isCssColor);
        mergeMap(out.separatorsEnabled, src.separatorsEnabled, isBool);
        mergeMap(out.sectionsExpanded, src.sectionsExpanded, isBool);
        return out;
    }

    // --- Runtime state ---

    let currentSettings = mergeSettings(null);
    const state = {
        abort: new AbortController(),
        toolbar: null,
        panel: null,
        contentObserver: null,
        positionObserver: null,
        waitTimer: null,
        guardTimer: null,
        commitTimer: null,
        uiSaveTimer: null,
        processFrame: 0,
        panelOpenedOnce: false,
        warnedNoCore: false
    };

    const hasUi = () => !!(window.PCMC_UI && typeof window.PCMC_UI.createSpoiler === 'function');

    // --- Persistence ---

    function readStoredSettings() {
        if (api && api.storage) {
            const stored = api.storage.get(STORAGE_NAME);
            if (isPlainObject(stored) && Object.keys(stored).length > 0) return { data: stored, legacy: false };
        }
        const raw = localStorage.getItem(LEGACY_KEY);
        if (!raw) return null;
        try { return { data: JSON.parse(raw), legacy: true }; } catch (e) { return null; }
    }

    function loadSettings() {
        const stored = readStoredSettings();
        currentSettings = mergeSettings(stored && stored.data);
        if (stored && stored.legacy && api && api.storage) saveSettings({ notify: false });
    }

    /**
     * Writes settings to disk (or localStorage without the injector API).
     * notify=false is for UI-only state (open sections, dragged position) that does not change the look.
     */
    function saveSettings({ notify = true } = {}) {
        if (api && api.storage) api.storage.set(STORAGE_NAME, currentSettings);
        else localStorage.setItem(LEGACY_KEY, JSON.stringify(currentSettings));
        if (notify) window.dispatchEvent(new CustomEvent(EVENT_SETTINGS, { detail: cloneJson(currentSettings) }));
    }

    function saveUiStateSoon() {
        clearTimeout(state.uiSaveTimer);
        state.uiSaveTimer = setTimeout(() => saveSettings({ notify: false }), 250);
    }

    /** Applies the current settings to the page and saves them, debounced for sliders. */
    function scheduleCommit() {
        clearTimeout(state.commitTimer);
        state.commitTimer = setTimeout(commitNow, COMMIT_DELAY_MS);
    }

    function commitNow() {
        clearTimeout(state.commitTimer);
        saveSettings();
        refreshToolbar();
    }

    // --- Toolbar processing ---

    function applyToolType(button, toolType) {
        button.setAttribute('data-tool-type', toolType);
        const wrapper = button.closest('.group\\/wrapper');
        if (wrapper) wrapper.setAttribute('data-tool-type', toolType);
        const dropdown = button.closest('.flex.rounded-lg.gap-0\\.5.bg-black-800-alpha');
        if (dropdown) dropdown.setAttribute('data-tool-type', toolType);
    }

    /** Tags tool buttons with their category and marks category borders for separators. */
    function processToolbar() {
        const toolbar = document.getElementById(TOOLBAR_ID);
        if (!toolbar) return;
        const mainContainer = toolbar.querySelector(':scope > .bg-black-800-alpha');
        if (!mainContainer) return;

        let previousCategory = null;
        toolbar.querySelectorAll('.group\\/wrapper').forEach(wrapper => {
            wrapper.removeAttribute('data-is-new-category');
            const button = wrapper.querySelector('button[value]');
            if (!button) return;
            const category = toolCategories[button.getAttribute('value')];
            if (category) applyToolType(button, category);
            // Nested flyout groups get colors but never separators.
            if (wrapper.closest('.bg-black-800-alpha') !== mainContainer || !category) return;
            if (previousCategory && category !== previousCategory && currentSettings.separatorsEnabled[category]) {
                wrapper.setAttribute('data-is-new-category', 'true');
            }
            previousCategory = category;
        });
    }

    function scheduleProcess() {
        if (state.processFrame) return;
        state.processFrame = requestAnimationFrame(() => { state.processFrame = 0; processToolbar(); });
    }

    function refreshToolbar() {
        applyDynamicStyles();
        processToolbar();
    }

    // --- CSS ---

    function toBackground(color, opacity) {
        const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})(?:[0-9a-f]{2})?$/i.exec(color);
        if (m) return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${opacity})`;
        return `color-mix(in srgb, ${color}, transparent ${(1 - opacity) * 100}%)`;
    }

    function buildBackground(s) {
        if (s.overrideThemeBg) return { bg: toBackground(s.panelBgColor, s.panelBgOpacity), blur: '10px' };
        return {
            bg: 'rgb(var(--neutral-800-rgb, var(--neutral-800)) / var(--pcmc-neutral-800-opacity, var(--pcmc-bg-opacity, 0.95)))',
            blur: 'var(--pcmc-neutral-800-blur, var(--pcmc-blur, 10px))'
        };
    }

    function buildColorRules(s) {
        if (!s.colorsEnabled) return '';
        return CATEGORY_LIST
            .map(c => `#${TOOLBAR_ID} [data-tool-type="${c}"] { color: ${s.colors[c]} !important; }`)
            .join('\n');
    }

    function buildPositionRules(s) {
        // Custom position keeps its historic units (X in vh, Y in vw); Kept for compatibility.
        const position = s.useCustomPosition ? `
            #${TOOLBAR_ID} { transform: translate(${s.panelX}vh, ${s.panelY}vw) !important; }
            #${TOOLBAR_ID} > button.bg-drag-button { display: none !important; }
        ` : `
            #${TOOLBAR_ID} > button.bg-drag-button { display: flex !important; }
        `;
        const hidden = s.hidePanel ? `#${TOOLBAR_ID} { display: none !important; }` : '';
        return position + hidden;
    }

    function buildPanelRules(s) {
        const { bg, blur } = buildBackground(s);
        const iconTransform = `translate(${s.iconOffsetX}px, ${s.iconOffsetY}px)`;
        return `
            #${TOOLBAR_ID} { width: ${s.buttonSize + 8}px !important; top: 0 !important; }
            #${TOOLBAR_ID} > .bg-black-800-alpha {
                background-color: ${bg} !important;
                border: 1px solid rgba(255,255,255,0.1) !important;
                border-radius: ${s.radiusTopLeft}px ${s.radiusTopRight}px ${s.radiusBottomRight}px ${s.radiusBottomLeft}px !important;
                width: 100% !important;
                backdrop-filter: blur(${blur}) !important;
                -webkit-backdrop-filter: blur(${blur}) !important;
                gap: ${s.buttonSpacing}px !important;
                padding-top: ${s.buttonSpacing}px !important;
                padding-bottom: ${s.buttonSpacing}px !important;
                box-shadow: 0 3px 10px rgba(0,0,0,0.1) !important;
            }
            #${TOOLBAR_ID} button[value] { width: ${s.buttonSize}px !important; height: ${s.buttonSize}px !important; }
            #${TOOLBAR_ID} button[value] svg { width: ${s.iconSize}px !important; height: ${s.iconSize}px !important; transform: ${iconTransform}; }
        `;
    }

    function buildSeparatorRules(s) {
        const sel = `#${TOOLBAR_ID} [data-is-new-category="true"]`;
        return `
            ${sel} { position: relative !important; padding-top: ${s.separatorSpacing}px !important; }
            ${sel}::before {
                content: ''; display: block; position: absolute; top: calc(${s.separatorSpacing}px / 2); left: 50%;
                transform: translate(calc(-50% + ${s.iconOffsetX}px), -50%);
                background-color: ${s.separatorColor}; width: ${s.separatorLength}px; height: ${s.separatorWidth}px; border-radius: 0;
            }
        `;
    }

    function buildHoverRules(s) {
        const tb = `#${TOOLBAR_ID}`;
        if (!s.hoverAnimation) return `${tb} .group\\/wrapper, ${tb} button[value] svg { transition: none !important; }`;
        return `
            ${tb} .group\\/wrapper { transition: background-color 0.1s ease !important; }
            ${tb} button[value] svg { transition: transform 0.1s ease !important; }
            ${tb} .group\\/wrapper[data-tool-type]:hover { background-color: color-mix(in srgb, currentColor 8%, transparent) !important; }
            ${tb} .group\\/wrapper:not(.group-active\\/wrapper):hover button,
            ${tb} button[value]:not(.bg-accent-600):hover { background-color: transparent !important; }
            ${tb} .group\\/wrapper.group-active\\/wrapper:hover button { background-color: transparent !important; }
            ${tb} .group\\/wrapper:hover button[value] svg { transform: translate(${s.iconOffsetX}px, ${s.iconOffsetY}px) scale(1.333); }
        `;
    }

    /** App-wide tooltip and dashed snap-guide look; optional because it reaches beyond the toolbar. */
    function buildGlobalUiRules(s) {
        if (!s.styleGlobalUi) return '';
        return `
            div[role="tooltip"], .tooltip, .tippy-box, [data-radix-popper-content-wrapper] > div {
                background-color: rgb(var(--neutral-900)) !important;
                color: rgb(var(--neutral-50)) !important;
                border: 1px solid rgb(var(--neutral-600)) !important;
                box-shadow: 0 4px 15px rgba(0,0,0,0.6) !important;
                border-radius: 4px !important;
                font-family: sans-serif !important;
                font-size: 11px !important;
            }
            div[role="tooltip"]::after, .tooltip::after {
                border-color: rgb(var(--neutral-900)) transparent transparent transparent !important;
            }
            .border-dashed, div[style*="dashed"] {
                border-color: rgb(var(--accent-500)) !important;
                background-color: rgb(var(--accent-500) / 0.2) !important;
            }
            rect[stroke-dasharray] {
                stroke: rgb(var(--accent-500)) !important;
                fill: rgb(var(--accent-500) / 0.2) !important;
            }
        `;
    }

    function applyDynamicStyles() {
        let styleTag = document.getElementById(STYLE_ID);
        if (!styleTag) {
            styleTag = document.createElement('style');
            styleTag.id = STYLE_ID;
            document.head.appendChild(styleTag);
        }
        const s = currentSettings;
        styleTag.textContent = [
            buildColorRules(s), buildPositionRules(s), buildPanelRules(s),
            buildSeparatorRules(s), buildHoverRules(s), buildGlobalUiRules(s)
        ].join('\n');
    }

    // --- Settings window: controls ---

    function setWrapperEnabled(panel, id, enabled) {
        const el = panel.querySelector(`#${id}`);
        if (!el) return;
        el.style.opacity = enabled ? '1' : '0.4';
        el.style.pointerEvents = enabled ? 'auto' : 'none';
    }

    /** Pushes currentSettings into every control of the open window. */
    function updatePanelControls(panel) {
        if (!panel) return;
        const s = currentSettings;
        panel.querySelectorAll('input[data-setting]').forEach(inp => {
            if (inp.type === 'checkbox') inp.checked = !!s[inp.dataset.setting];
            else inp.value = s[inp.dataset.setting];
        });
        panel.querySelectorAll('input[data-linked-input]').forEach(inp => { inp.value = s[inp.dataset.linkedInput]; });
        panel.querySelectorAll('[data-color-key]').forEach(el => {
            if (el.updateValues) el.updateValues({ color: s.colors[el.dataset.colorKey] });
        });
        panel.querySelectorAll('[data-setting-color]').forEach(el => {
            if (el.updateValues) el.updateValues({ color: s[el.dataset.settingColor] });
        });
        panel.querySelectorAll('input[data-separator-setting]').forEach(inp => {
            inp.checked = !!s.separatorsEnabled[inp.dataset.separatorSetting];
        });
        setWrapperEnabled(panel, 'color-settings-wrapper', s.colorsEnabled);
        setWrapperEnabled(panel, 'position-controls', s.useCustomPosition);
        setWrapperEnabled(panel, 'bg-manual-controls', s.overrideThemeBg);
    }

    function createRow(labelText) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;';
        const lbl = document.createElement('span');
        lbl.textContent = labelText;
        lbl.style.cssText = 'font-size:12px; color:rgb(var(--neutral-300));';
        row.appendChild(lbl);
        return row;
    }

    function createSwitchInput(checked) {
        const label = document.createElement('label');
        label.className = 'pcmc-switch pcmc-switch-sm';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!checked;
        const slider = document.createElement('span');
        slider.className = 'pcmc-switch-slider';
        label.append(input, slider);
        return { label, input };
    }

    function createSwitch(labelText, key, onAfter) {
        const row = createRow(labelText);
        const { label, input } = createSwitchInput(currentSettings[key]);
        input.dataset.setting = key;
        input.addEventListener('change', () => {
            currentSettings[key] = input.checked;
            if (onAfter) onAfter(input.checked);
            scheduleCommit();
        });
        row.appendChild(label);
        return row;
    }

    function setCorners(value) {
        CORNER_KEYS.forEach(k => { currentSettings[k] = value; });
    }

    /** Number + range pair; corner sliders move all corners while "Sync Corners" is on. */
    function createSlider(panel, labelText, key, min, max, step, isCorner) {
        const row = createRow(labelText);
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex; align-items:center; gap:8px; width:60%;';
        const num = Object.assign(document.createElement('input'), { type: 'number', className: 'pcmc-input', min, max, step, value: currentSettings[key] });
        num.style.width = '50px';
        num.dataset.linkedInput = key;
        const range = Object.assign(document.createElement('input'), { type: 'range', min, max, step, value: currentSettings[key] });
        range.dataset.setting = key;
        range.style.flexGrow = '1';
        const onInput = (e) => {
            const v = parseFloat(e.target.value);
            if (Number.isNaN(v)) return;
            const value = clamp(v, min, max);
            currentSettings[key] = value;
            num.value = value; range.value = value;
            if (isCorner && currentSettings.syncCorners) { setCorners(value); updatePanelControls(panel); }
            scheduleCommit();
        };
        num.addEventListener('input', onInput);
        range.addEventListener('input', onInput);
        wrap.append(num, range);
        row.appendChild(wrap);
        return row;
    }

    function createSettingColorPicker(labelText, key) {
        const picker = window.PCMC_UI.createColorPicker({
            label: labelText, color: currentSettings[key], hasGlass: false,
            onChange: (opt) => { if (isCssColor(opt.color)) { currentSettings[key] = opt.color; scheduleCommit(); } }
        });
        picker.dataset.settingColor = key;
        return picker;
    }

    function createSection(id, title, build) {
        const spoiler = window.PCMC_UI.createSpoiler(title, build, !!currentSettings.sectionsExpanded[id]);
        spoiler.addEventListener('toggle', () => {
            // The initial open state also fires 'toggle'; only real changes are saved.
            if (currentSettings.sectionsExpanded[id] === spoiler.open) return;
            currentSettings.sectionsExpanded[id] = spoiler.open;
            saveUiStateSoon();
        });
        return spoiler;
    }

    // --- Settings window: sections ---

    function buildBackgroundSection(panel) {
        return createSection('main', t('sec_background'), (b) => {
            b.appendChild(createSwitch(t('lbl_custom_color'), 'overrideThemeBg', () => updatePanelControls(panel)));
            const controls = document.createElement('div');
            controls.id = 'bg-manual-controls';
            controls.appendChild(createSettingColorPicker(t('lbl_color'), 'panelBgColor'));
            controls.appendChild(createSlider(panel, t('lbl_opacity'), 'panelBgOpacity', 0, 1, 0.05));
            b.appendChild(controls);
        });
    }

    function buildPositionSection(panel) {
        return createSection('position', t('sec_position'), (b) => {
            b.appendChild(createSwitch(t('lbl_custom_pos'), 'useCustomPosition', (on) => {
                if (!on) return;
                currentSettings.panelX = 0;
                currentSettings.panelY = 0;
                updatePanelControls(panel);
            }));
            const controls = document.createElement('div');
            controls.id = 'position-controls';
            controls.appendChild(createSlider(panel, t('lbl_x_pct'), 'panelX', 0, 132, 1));
            controls.appendChild(createSlider(panel, t('lbl_y_pct'), 'panelY', 0, 39, 1));
            b.appendChild(controls);
        });
    }

    function buildCornersSection(panel) {
        return createSection('corners', t('sec_corners'), (b) => {
            b.appendChild(createSwitch(t('lbl_sync_corners'), 'syncCorners', (on) => {
                if (!on) return;
                setCorners(currentSettings.radiusTopLeft);
                updatePanelControls(panel);
            }));
            [['lbl_tl', 'radiusTopLeft'], ['lbl_tr', 'radiusTopRight'], ['lbl_br', 'radiusBottomRight'], ['lbl_bl', 'radiusBottomLeft']]
                .forEach(([lbl, key]) => b.appendChild(createSlider(panel, t(lbl), key, 0, 24, 1, true)));
        });
    }

    function buildSizesSection(panel) {
        return createSection('sizes', t('sec_sizes'), (b) => {
            b.appendChild(createSlider(panel, t('lbl_btn_size'), 'buttonSize', 28, 56, 1));
            b.appendChild(createSlider(panel, t('lbl_icon_size'), 'iconSize', 12, 32, 1));
            b.appendChild(createSlider(panel, t('lbl_spacing'), 'buttonSpacing', 0, 16, 1));
        });
    }

    function buildIconOffsetSection(panel) {
        return createSection('iconPosition', t('sec_icon_offset'), (b) => {
            b.appendChild(createSlider(panel, t('lbl_x_offset'), 'iconOffsetX', -15, 15, 1));
            b.appendChild(createSlider(panel, t('lbl_y_offset'), 'iconOffsetY', -15, 15, 1));
        });
    }

    function buildSeparatorsSection(panel) {
        return createSection('separators', t('sec_separators'), (b) => {
            b.appendChild(createSettingColorPicker(t('lbl_color'), 'separatorColor'));
            b.appendChild(createSlider(panel, t('lbl_spacing'), 'separatorSpacing', 0, 24, 1));
            b.appendChild(createSlider(panel, t('lbl_length'), 'separatorLength', 0, 50, 1));
            b.appendChild(createSlider(panel, t('lbl_width'), 'separatorWidth', 0, 5, 1));
        });
    }

    function createCategoryRow(category) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex; align-items:center; gap:8px; width:100%;';
        const picker = window.PCMC_UI.createColorPicker({
            label: t(CATEGORY_LABEL_KEYS[category]), color: currentSettings.colors[category], hasGlass: false,
            onChange: (opt) => { if (isCssColor(opt.color)) { currentSettings.colors[category] = opt.color; scheduleCommit(); } }
        });
        picker.dataset.colorKey = category;
        picker.style.flexGrow = '1';
        const sepWrap = document.createElement('div');
        sepWrap.style.cssText = 'display:flex; align-items:center; gap:4px;';
        const sepLbl = document.createElement('span');
        sepLbl.textContent = t('lbl_sep_short');
        sepLbl.style.cssText = 'font-size:10px; color:rgb(var(--neutral-400));';
        const { label, input } = createSwitchInput(currentSettings.separatorsEnabled[category]);
        label.title = input.title = t('title_sep');
        input.dataset.separatorSetting = category;
        input.addEventListener('change', () => { currentSettings.separatorsEnabled[category] = input.checked; scheduleCommit(); });
        sepWrap.append(sepLbl, label);
        row.append(picker, sepWrap);
        return row;
    }

    function buildColorsSection(panel) {
        return createSection('colors', t('sec_coloring'), (b) => {
            b.appendChild(createSwitch(t('lbl_enable_color'), 'colorsEnabled', () => updatePanelControls(panel)));
            const wrapper = document.createElement('div');
            wrapper.id = 'color-settings-wrapper';
            CATEGORY_LIST.forEach(c => wrapper.appendChild(createCategoryRow(c)));
            b.appendChild(wrapper);
        });
    }

    /** Hide switch: stays off until the user confirms, so closing the dialog any other way changes nothing. */
    function createHideSwitch() {
        const row = createRow(t('lbl_hide_panel'));
        const { label, input } = createSwitchInput(currentSettings.hidePanel);
        input.dataset.setting = 'hidePanel';
        input.addEventListener('change', () => {
            if (!input.checked) { currentSettings.hidePanel = false; scheduleCommit(); return; }
            input.checked = false;
            window.PCMC_UI.showDialog(t('panel_title'), t('msg_hide_warning'), [
                { label: t('lbl_hide'), primary: true, danger: true, action: () => {
                    input.checked = true; currentSettings.hidePanel = true; scheduleCommit();
                } },
                { label: t('btn_cancel') }
            ]);
        });
        row.appendChild(label);
        return row;
    }

    function createGlobalUiSwitch() {
        const box = document.createElement('div');
        box.appendChild(createSwitch(t('lbl_global_ui'), 'styleGlobalUi'));
        const hint = document.createElement('div');
        hint.textContent = t('hint_global_ui');
        hint.style.cssText = 'font-size:10px; color:rgb(var(--neutral-400)); margin:-4px 0 8px 0;';
        box.appendChild(hint);
        return box;
    }

    function exportSettings() {
        try {
            const blob = new Blob([JSON.stringify(currentSettings, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'plasticity_svg_style.json';
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            window.PCMC_UI.showToast(t('msg_export_ok'), 'success');
        } catch (e) {
            window.PCMC_UI.showToast(t('msg_export_err'), 'error');
        }
    }

    function importSettingsText(text, panel) {
        try {
            const parsed = JSON.parse(text);
            if (!isPlainObject(parsed)) throw new Error('not an object');
            currentSettings = mergeSettings(parsed);
            commitNow();
            updatePanelControls(panel);
            window.PCMC_UI.showToast(t('msg_import_ok'), 'success');
        } catch (err) {
            window.PCMC_UI.showToast(t('msg_import_err'), 'error');
        }
    }

    function resetSettings(panel) {
        localStorage.removeItem(LEGACY_KEY);
        currentSettings = mergeSettings(null);
        commitNow();
        updatePanelControls(panel);
        window.PCMC_UI.showToast(t('msg_reset_done'), 'success');
    }

    function createButton(text, className, onClick) {
        const btn = document.createElement('button');
        btn.className = className;
        btn.textContent = text;
        btn.addEventListener('click', onClick);
        return btn;
    }

    function createFileButtons(panel) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex; gap:8px; margin-top:10px;';
        const fileInput = Object.assign(document.createElement('input'), { type: 'file', accept: '.json' });
        fileInput.style.display = 'none';
        fileInput.addEventListener('change', () => {
            const file = fileInput.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (e) => importSettingsText(e.target.result, panel);
            reader.readAsText(file);
            fileInput.value = '';
        });
        const btnExport = createButton(t('btn_export'), 'pcmc-btn', exportSettings);
        const btnImport = createButton(t('btn_import'), 'pcmc-btn', () => fileInput.click());
        btnExport.style.flex = btnImport.style.flex = '1';
        row.append(btnExport, btnImport, fileInput);
        return row;
    }

    function buildSystemSection(panel) {
        return createSection('other', t('sec_system'), (b) => {
            b.appendChild(createSwitch(t('lbl_hover_anim'), 'hoverAnimation'));
            b.appendChild(createGlobalUiSwitch());
            b.appendChild(createHideSwitch());
            b.appendChild(createFileButtons(panel));
            const btnReset = createButton(t('btn_reset'), 'pcmc-btn pcmc-btn-danger', () => {
                window.PCMC_UI.showDialog(t('panel_title'), t('msg_reset_confirm'), [
                    { label: t('btn_yes'), primary: true, danger: true, action: () => resetSettings(panel) },
                    { label: t('btn_cancel') }
                ]);
            });
            btnReset.style.cssText = 'width:100%; margin-top:8px;';
            b.appendChild(btnReset);
        });
    }

    // --- Settings window: frame ---

    function createWindowHeader(panel) {
        const header = document.createElement('div');
        header.className = 'pcmc-window-header';
        const title = document.createElement('span');
        title.style.fontWeight = 'bold';
        title.textContent = t('panel_title');
        const closeBtn = document.createElement('button');
        closeBtn.className = 'pcmc-icon-btn';
        closeBtn.innerHTML = getIcon('cross', CROSS_SVG);
        closeBtn.addEventListener('click', () => { panel.style.display = 'none'; });
        header.append(title, closeBtn);
        return header;
    }

    function createWarningBox() {
        const box = document.createElement('div');
        box.style.cssText = 'background: rgba(var(--accent-500-rgb, 59 130 246) / 0.1); border: 1px solid rgba(var(--accent-500-rgb, 59 130 246) / 0.3); border-radius: var(--pcmc-radius, 8px); padding: 10px; margin-bottom: 15px; color: rgb(var(--neutral-100)); font-size: 11px;';
        const lines = [[t('warn_title'), 'font-weight:bold; color:rgb(var(--accent-500)); display:block; margin-bottom:4px;'],
            ['• ' + t('warn_spacing'), 'display:block; margin-bottom:4px;'],
            ['• ' + t('warn_lost_panel'), 'display:block;']];
        lines.forEach(([text, css]) => {
            const span = document.createElement('span');
            span.style.cssText = css;
            span.textContent = text;
            box.appendChild(span);
        });
        return box;
    }

    function createSettingsPanel() {
        const panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.className = 'pcmc-window';
        panel.style.cssText = 'width: 360px; max-height: 85vh; position: fixed; z-index: 10005; display: none; flex-direction: column;';
        const content = document.createElement('div');
        content.className = 'pcmc-scroll-area';
        content.style.padding = '15px';
        content.appendChild(createWarningBox());
        [buildBackgroundSection, buildPositionSection, buildCornersSection, buildSizesSection,
            buildIconOffsetSection, buildSeparatorsSection, buildColorsSection, buildSystemSection]
            .forEach(build => content.appendChild(build(panel)));
        panel.append(createWindowHeader(panel), content);
        document.body.appendChild(panel);
        window.PCMC_UI.makeDraggable(panel, panel.firstChild);
        updatePanelControls(panel);
        return panel;
    }

    function warnNoCore() {
        if (state.warnedNoCore) return;
        state.warnedNoCore = true;
        console.warn(`[PCMC] [${MOD_NAME}] _PCMC_Core (PCMC_UI) not found: toolbar styling works, the settings window is unavailable.`);
    }

    /** Opens or closes the settings window; built on first use. */
    function toggleSettingsPanel() {
        if (!hasUi()) { warnNoCore(); return; }
        if (!state.panel || !state.panel.isConnected) state.panel = createSettingsPanel();
        const panel = state.panel;
        const opening = panel.style.display === 'none';
        panel.style.display = opening ? 'flex' : 'none';
        if (!opening) return;
        if (!state.panelOpenedOnce) {
            state.panelOpenedOnce = true;
            panel.style.left = `${(window.innerWidth - (panel.offsetWidth || 360)) / 2}px`;
            panel.style.top = `${(window.innerHeight - (panel.offsetHeight || 600)) / 2}px`;
        }
        updatePanelControls(panel);
        window.PCMC_UI.bringWindowToFront(panel);
    }

    // --- Toolbar attachment ---

    function getIcon(name, fallback) {
        const im = window.PCMC_IconManager;
        const icon = im && typeof im.getIcon === 'function' ? im.getIcon(name, modDir, fallback) : '';
        return icon || fallback;
    }

    function createSettingsButton(toolbar) {
        if (document.getElementById(BUTTON_ID)) return;
        const btn = document.createElement('button');
        btn.id = BUTTON_ID;
        btn.style.cssText = 'width: 32px; height: 24px; display: flex; align-items: center; justify-content: center; cursor: pointer; border: none; background: transparent; margin-top: 2px; padding: 0; flex-shrink: 0; color: rgba(255,255,255,0.2); transition: 0.2s; align-self: center; border-radius: 0 0 4px 4px;';
        btn.innerHTML = getIcon('gear', GEAR_SVG);
        const iconEl = btn.querySelector('svg, .pcmc-icon-mask');
        if (iconEl) iconEl.style.transition = 'transform 0.3s ease';
        const { signal } = state.abort;
        btn.addEventListener('mouseenter', () => { btn.style.color = 'white'; if (iconEl) iconEl.style.transform = 'rotate(45deg)'; }, { signal });
        btn.addEventListener('mouseleave', () => { btn.style.color = 'rgba(255,255,255,0.2)'; if (iconEl) iconEl.style.transform = 'rotate(0deg)'; }, { signal });
        btn.addEventListener('click', toggleSettingsPanel, { signal });
        toolbar.appendChild(btn);
    }

    /** Remembers where the user dragged the toolbar (pixels) while custom position is off. */
    function onToolbarStyleChange() {
        if (currentSettings.useCustomPosition || !state.toolbar) return;
        const match = state.toolbar.style.transform.match(/translate\(([^,]+)px, ([^)]+)px\)/);
        if (!match) return;
        const x = parseFloat(match[1]);
        const y = parseFloat(match[2]);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (x === currentSettings.panelX && y === currentSettings.panelY) return;
        currentSettings.panelX = x;
        currentSettings.panelY = y;
        if (state.panel && state.panel.style.display !== 'none') updatePanelControls(state.panel);
        saveUiStateSoon();
    }

    function disconnectObservers() {
        if (state.contentObserver) state.contentObserver.disconnect();
        if (state.positionObserver) state.positionObserver.disconnect();
        state.contentObserver = state.positionObserver = null;
    }

    function observeToolbar(toolbar) {
        disconnectObservers();
        state.contentObserver = new MutationObserver(scheduleProcess);
        state.contentObserver.observe(toolbar, { childList: true, subtree: true });
        state.positionObserver = new MutationObserver(onToolbarStyleChange);
        state.positionObserver.observe(toolbar, { attributes: true, attributeFilter: ['style'] });
    }

    function findToolbar() {
        const toolBtn = document.querySelector('button[value="line"], button[value="corner-box"]');
        const inner = toolBtn && toolBtn.closest('.bg-black-800-alpha');
        return inner ? inner.parentElement : null;
    }

    /** Marks the native toolbar, adds the settings button and observers. Returns false if not rendered yet. */
    function tryAttach() {
        const toolbar = findToolbar();
        if (!toolbar) return false;
        if (toolbar.id !== TOOLBAR_ID) {
            toolbar.id = TOOLBAR_ID;
            Object.assign(toolbar.style, { display: 'flex', flexDirection: 'column', alignItems: 'center', overflow: 'visible' });
        }
        state.toolbar = toolbar;
        if (hasUi()) createSettingsButton(toolbar);
        else warnNoCore();
        observeToolbar(toolbar);
        refreshToolbar();
        window.dispatchEvent(new CustomEvent(EVENT_READY, { detail: { toolbar } }));
        return true;
    }

    function stopWaiting() {
        clearInterval(state.waitTimer);
        state.waitTimer = null;
    }

    /** Polls for the toolbar with a time limit instead of forever. */
    function waitForToolbar() {
        stopWaiting();
        if (tryAttach()) return;
        const started = Date.now();
        state.waitTimer = setInterval(() => {
            if (tryAttach()) { stopWaiting(); return; }
            if (Date.now() - started < WAIT_LIMIT_MS) return;
            stopWaiting();
            console.warn(`[PCMC] [${MOD_NAME}] Tool sidebar not found within ${WAIT_LIMIT_MS / 1000} s; styling not attached.`);
        }, WAIT_STEP_MS);
    }

    /** Re-attaches if Plasticity replaces the toolbar element (the id and observers would be lost). */
    function guardToolbar() {
        if (!state.toolbar || state.toolbar.isConnected || state.waitTimer) return;
        disconnectObservers();
        state.toolbar = null;
        waitForToolbar();
    }

    // --- Lifecycle ---

    function dispose() {
        state.abort.abort();
        disconnectObservers();
        stopWaiting();
        clearInterval(state.guardTimer);
        clearTimeout(state.commitTimer);
        clearTimeout(state.uiSaveTimer);
        if (state.processFrame) cancelAnimationFrame(state.processFrame);
        const btn = document.getElementById(BUTTON_ID);
        if (btn) btn.remove();
        if (state.panel) state.panel.remove();
    }

    function registerCommand() {
        const commands = window.PCMC_Commands;
        if (!commands || typeof commands.registerCustomCommand !== 'function') return;
        commands.registerCustomCommand(SETTINGS_COMMAND, toggleSettingsPanel);
    }

    function init() {
        loadTranslations();
        loadSettings();
        applyDynamicStyles();
        registerCommand();
        waitForToolbar();
        state.guardTimer = setInterval(guardToolbar, GUARD_MS);
        console.log(`%c[PCMC] %cIcon_Colorizer ${VERSION} initialized.`, 'color: #ff0086; font-weight: bold;', 'color: white;');
    }

    if (window[INSTANCE_KEY] && typeof window[INSTANCE_KEY].dispose === 'function') {
        try { window[INSTANCE_KEY].dispose(); } catch (e) { /* previous instance already broken */ }
    }
    window[INSTANCE_KEY] = { dispose, version: VERSION };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true, signal: state.abort.signal });
    } else {
        init();
    }
})();
