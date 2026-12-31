/**
 * Measure_HUD: styles static and interactive measurement labels in the Plasticity viewport.
 */
(function () {
    'use strict';

    const VERSION = '1.1.0';
    const MOD_NAME = 'Measure_HUD';
    const INSTANCE_KEY = '__pcmcStyleMeasure';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    // A reload must not leave a second button, observer or listener behind.
    if (window[INSTANCE_KEY] && typeof window[INSTANCE_KEY].dispose === 'function') {
        window[INSTANCE_KEY].dispose();
    }

    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';

    const IDS = {
        button: 'style-measure-button',
        panel: 'measure-styler-panel',
        content: 'measure-styler-content',
        style: 'measure-styler-dynamic-styles'
    };
    const STORAGE_NAME = 'style_measure';
    const LEGACY_LS_KEY = 'plasticity_measure_styler_settings';
    const CONTAINER_SELECTOR = 'div[style*="overflow: hidden"][style*="position: absolute"][style*="pointer-events: none"]';
    const ITEM_SELECTOR = '[draggable="false"][style*="user-select: none"]';
    const SKIP_TAGS = new Set(['IMG', 'SVG', 'CANVAS', 'VIDEO']);
    const OBSERVER_OPTIONS = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['style'] };
    const ROTATE_RE = /rotate\([^)]+\)/;
    const RESCAN_DELAY_MS = 300;
    const SAVE_DELAY_MS = 300;
    const LOG_PREFIX = `[PCMC] [${MOD_NAME}]`;

    const ICONS = {
        measure: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6v12"/><path d="M21 6v12"/><path d="M3 12h18"/><path d="M7 9l-4 3 4 3"/><path d="M17 9l4 3-4 3"/></svg>`,
        cross: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`
    };

    const getIcon = (name) => (window.PCMC_IconManager
        ? window.PCMC_IconManager.getIcon(name, modDir, ICONS[name])
        : (ICONS[name] || ''));

    // ---------------------------------------------------------------- i18n

    const langData = {
        panel_title: 'Measure Styler',
        enable_styling: 'Enable Styling',
        lbl_profile: 'Profile',
        opt_static: 'Static (Display)',
        opt_interactive: 'Interactive (Input)',
        lbl_font_family: 'Font Family',
        lbl_font_size: 'Font Size',
        lbl_border_radius: 'Border Radius',
        lbl_bg_color: 'Background Color',
        lbl_bg_opacity: 'Background Opacity',
        lbl_text_color: 'Text Color',
        lbl_rotation: 'Rotation',
        opt_rot_auto: 'Auto',
        opt_rot_horiz: 'Horizontal',
        opt_rot_manual: 'Manual',
        lbl_angle: 'Angle',
        btn_reset: 'Reset Current Profile',
        msg_reset_confirm: 'Reset current profile settings to default?',
        btn_cancel: 'Cancel',
        btn_reset_action: 'Reset',
        msg_profile_reset: 'Profile reset to default',
        title_style_measure: 'Style Measure',
        font_system: 'System Default',
        font_segoe: 'Segoe UI (Windows)',
        font_mono: 'Monospace (Generic)',
        font_serif: 'Serif (Generic)',
        msg_core_required: 'The settings window needs _PCMC_Core. Measurement styling keeps working with the saved settings.'
    };

    /** Merges the translation file for the current UI language into langData. */
    function loadTranslations() {
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
        if (currentLang === 'en') return;
        try {
            const baseDir = modDir || (api.env && api.env.mods);
            if (!baseDir) return;
            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            // The mod folder wins over the shared localization folder.
            const candidates = [
                api.path.join(baseDir, fileName),
                api.path.join(api.path.dirname(baseDir), 'localization', fileName)
            ];
            const found = candidates.find(p => api.fs.existsSync(p));
            if (found) Object.assign(langData, JSON.parse(api.fs.readFileSync(found, 'utf-8')));
        } catch (error) {
            console.error(`${LOG_PREFIX} I18N error:`, error);
        }
    }

    const t = (key) => langData[key] || key;

    // ---------------------------------------------------------------- settings

    const FONT_OPTIONS = [
        { value: 'system-ui, -apple-system, sans-serif', key: 'font_system' },
        { value: 'Arial, Helvetica, sans-serif', text: 'Arial' },
        { value: '"Segoe UI", sans-serif', key: 'font_segoe' },
        { value: 'Roboto, sans-serif', text: 'Roboto' },
        { value: 'Verdana, Geneva, sans-serif', text: 'Verdana' },
        { value: 'Tahoma, sans-serif', text: 'Tahoma' },
        { value: 'monospace', key: 'font_mono' },
        { value: 'Consolas, monospace', text: 'Consolas' },
        { value: '"Courier New", monospace', text: 'Courier New' },
        { value: '"JetBrains Mono", monospace', text: 'JetBrains Mono' },
        { value: 'serif', key: 'font_serif' },
        { value: 'Georgia, serif', text: 'Georgia' },
        { value: '"Times New Roman", serif', text: 'Times New Roman' }
    ];
    const FONT_VALUES = new Set(FONT_OPTIONS.map(o => o.value));
    const ROTATION_MODES = ['auto', 'horizontal', 'manual'];
    const PROFILE_NAMES = ['display', 'interactive'];

    // Ranges also bound values read from the config file, so a hand-edited file cannot produce broken CSS.
    const NUMBER_RANGES = {
        fontSize: [8, 24],
        paddingX: [0, 40],
        paddingY: [0, 40],
        borderRadius: [0, 40],
        backgroundOpacity: [0, 1],
        textOpacity: [0, 1],
        rotationAngle: [-180, 180]
    };

    const DEFAULT_PROFILE = Object.freeze({
        fontSize: 12,
        paddingX: 8,
        paddingY: 4,
        borderRadius: 6,
        backgroundColor: '#181514',
        backgroundOpacity: 0.85,
        textColor: '#FFFFFF',
        textOpacity: 1,
        fontFamily: 'system-ui, -apple-system, sans-serif',
        rotationMode: 'auto',
        rotationAngle: 0
    });

    const DEFAULT_PROFILES = Object.freeze({
        display: Object.freeze({ ...DEFAULT_PROFILE }),
        interactive: Object.freeze({ ...DEFAULT_PROFILE, backgroundColor: '#3a3a3a', textColor: '#facc15' })
    });

    const isObject = (v) => !!v && typeof v === 'object';
    const isHex = (v) => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);

    function toNumber(value, [min, max], fallback) {
        if (value === null || value === '' || typeof value === 'boolean') return fallback;
        const n = Number(value);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }

    /** Returns a complete, valid profile: every field is checked and missing or broken ones take the default. */
    function normalizeProfile(raw, defaults) {
        const src = isObject(raw) ? raw : {};
        const out = { ...defaults };
        Object.keys(NUMBER_RANGES).forEach((key) => {
            out[key] = toNumber(src[key], NUMBER_RANGES[key], defaults[key]);
        });
        out.backgroundColor = isHex(src.backgroundColor) ? src.backgroundColor : defaults.backgroundColor;
        out.textColor = isHex(src.textColor) ? src.textColor : defaults.textColor;
        out.fontFamily = FONT_VALUES.has(src.fontFamily) ? src.fontFamily : defaults.fontFamily;
        out.rotationMode = ROTATION_MODES.includes(src.rotationMode) ? src.rotationMode : defaults.rotationMode;
        return out;
    }

    /** Returns complete, valid settings from any stored value (or null). */
    function normalizeSettings(raw) {
        const src = isObject(raw) ? raw : {};
        const profiles = isObject(src.profiles) ? src.profiles : {};
        return {
            profiles: {
                display: normalizeProfile(profiles.display, DEFAULT_PROFILES.display),
                interactive: normalizeProfile(profiles.interactive, DEFAULT_PROFILES.interactive)
            },
            activeProfile: PROFILE_NAMES.includes(src.activeProfile) ? src.activeProfile : 'display',
            stylingEnabled: typeof src.stylingEnabled === 'boolean' ? src.stylingEnabled : true
        };
    }

    let settings = normalizeSettings(null);

    const state = {
        observer: null,
        bodyObserver: null,
        containers: new Set(),
        rescanTimer: null,
        saveTimer: null,
        warnedNoUi: false
    };

    function readStoredSettings() {
        const stored = api.storage.get(STORAGE_NAME);
        if (isObject(stored) && Object.keys(stored).length > 0) return { data: stored, migrated: false };
        const legacy = localStorage.getItem(LEGACY_LS_KEY);
        if (!legacy) return { data: null, migrated: false };
        return { data: JSON.parse(legacy), migrated: true };
    }

    /** Loads settings from api.storage, migrating the pre-1.0 localStorage copy once. */
    function loadSettings() {
        try {
            const { data, migrated } = readStoredSettings();
            settings = normalizeSettings(data);
            if (migrated && saveSettings()) localStorage.removeItem(LEGACY_LS_KEY);
        } catch (error) {
            console.warn(`${LOG_PREFIX} Settings could not be read, defaults are used:`, error);
            settings = normalizeSettings(null);
        }
    }

    /** Writes settings to api.storage right away. Returns false on failure. */
    function saveSettings() {
        try {
            api.storage.set(STORAGE_NAME, settings);
            return true;
        } catch (error) {
            console.error(`${LOG_PREFIX} Save error:`, error);
            return false;
        }
    }

    // Sliders fire on every step; the file is written once the user pauses.
    function scheduleSave() {
        clearTimeout(state.saveTimer);
        state.saveTimer = setTimeout(flushSave, SAVE_DELAY_MS);
    }

    function flushSave() {
        if (!state.saveTimer) return;
        clearTimeout(state.saveTimer);
        state.saveTimer = null;
        saveSettings();
    }

    // ---------------------------------------------------------------- CSS

    function hexToRgba(hex, opacity, fallbackHex) {
        let digits = (isHex(hex) ? hex : fallbackHex).slice(1);
        if (digits.length === 3) digits = digits.split('').map(c => c + c).join('');
        const n = parseInt(digits, 16);
        return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${opacity})`;
    }

    function buildProfileCss(name, profile) {
        const defaults = DEFAULT_PROFILES[name];
        return `${ITEM_SELECTOR}[data-measure-type="${name}"] {
    font-family: ${profile.fontFamily} !important;
    font-size: ${profile.fontSize}px !important;
    padding: ${profile.paddingY}px ${profile.paddingX}px !important;
    border-radius: ${profile.borderRadius}px !important;
    background-color: ${hexToRgba(profile.backgroundColor, profile.backgroundOpacity, defaults.backgroundColor)} !important;
    color: ${hexToRgba(profile.textColor, profile.textOpacity, defaults.textColor)} !important;
}`;
    }

    /**
     * Styles labels through one injected stylesheet: the browser does the work,
     * the script only tags labels with data-measure-type.
     */
    function applyDynamicStyles() {
        let tag = document.getElementById(IDS.style);
        if (!tag) {
            tag = document.createElement('style');
            tag.id = IDS.style;
            document.head.appendChild(tag);
        }
        tag.textContent = settings.stylingEnabled
            ? PROFILE_NAMES.map(name => buildProfileCss(name, settings.profiles[name])).join('\n')
            : '';
    }

    // ---------------------------------------------------------------- labels

    function isMeasureNode(node) {
        return !!node && node.nodeType === 1
            && !SKIP_TAGS.has(node.tagName.toUpperCase())
            && node.matches(ITEM_SELECTOR);
    }

    const measureTypeOf = (node) => (node.tagName === 'INPUT' ? 'interactive' : 'display');

    function nodeHasContent(node) {
        const text = node.tagName === 'INPUT' ? node.value : node.textContent;
        return (text || '').trim().length > 0;
    }

    /**
     * Plasticity keeps empty labels in the DOM as blank pills; they are hidden.
     * Inputs with a value are forced visible, as in 1.0.0. Returns true when the label has content.
     */
    function updateVisibility(node) {
        if (!nodeHasContent(node)) {
            node.style.visibility = 'hidden';
            node.dataset.smHidden = '1';
            return false;
        }
        if (node.tagName === 'INPUT') {
            node.style.setProperty('visibility', 'visible', 'important');
            if (node.style.display === 'none') node.style.display = '';
            node.dataset.smShown = '1';
        } else if (node.dataset.smHidden) {
            node.style.visibility = '';
        }
        delete node.dataset.smHidden;
        return true;
    }

    function restoreVisibility(node) {
        if (!node.dataset.smHidden && !node.dataset.smShown) return;
        node.style.visibility = '';
        delete node.dataset.smHidden;
        delete node.dataset.smShown;
    }

    function desiredRotation(profile) {
        if (profile.rotationMode === 'horizontal') return 'rotate(0deg)';
        if (profile.rotationMode === 'manual') return `rotate(${profile.rotationAngle}deg)`;
        return null;
    }

    /**
     * Replaces the label rotation. The rotation Plasticity wrote is remembered,
     * so Auto mode and disabling can put it back. No observer pause is needed:
     * the mutation caused here finds the rotation already in place and stops.
     */
    function applyRotation(node, rotation) {
        const transform = node.style.transform;
        if (!transform || transform.includes(rotation)) return;
        const ours = node.dataset.smRotate;
        const current = transform.match(ROTATE_RE);
        if (!ours || !transform.includes(ours)) node.dataset.smOrigRotate = current ? current[0] : '';
        node.dataset.smRotate = rotation;
        node.style.transform = current ? transform.replace(ROTATE_RE, rotation) : `${transform} ${rotation}`;
    }

    function restoreRotation(node) {
        const ours = node.dataset.smRotate;
        if (!ours) return;
        const transform = node.style.transform || '';
        const original = node.dataset.smOrigRotate || '';
        if (transform.includes(ours)) {
            node.style.transform = original ? transform.replace(ours, original) : transform.replace(ours, '').trim();
        }
        delete node.dataset.smRotate;
        delete node.dataset.smOrigRotate;
    }

    /** Tags, shows or hides and rotates one label according to its profile. */
    function styleNode(node) {
        if (!settings.stylingEnabled) return;
        const type = measureTypeOf(node);
        if (node.dataset.measureType !== type) node.dataset.measureType = type;
        if (!updateVisibility(node)) return;
        const rotation = desiredRotation(settings.profiles[type]);
        if (rotation) applyRotation(node, rotation);
        else restoreRotation(node);
    }

    function restoreNode(node) {
        restoreRotation(node);
        restoreVisibility(node);
    }

    function forEachMeasure(fn) {
        state.containers.forEach((container) => {
            if (!container.isConnected) {
                detachContainer(container);
                return;
            }
            container.querySelectorAll(ITEM_SELECTOR).forEach((node) => {
                if (isMeasureNode(node)) fn(node);
            });
        });
    }

    function reapplyToAllMeasures() {
        forEachMeasure(settings.stylingEnabled ? styleNode : restoreNode);
    }

    // ---------------------------------------------------------------- observation

    function handleMutation(mutation) {
        if (mutation.type === 'childList') {
            // The parent covers text added or removed inside a label.
            if (isMeasureNode(mutation.target)) styleNode(mutation.target);
            mutation.addedNodes.forEach((node) => { if (isMeasureNode(node)) styleNode(node); });
            return;
        }
        const target = mutation.type === 'characterData' ? mutation.target.parentNode : mutation.target;
        if (isMeasureNode(target)) styleNode(target);
    }

    // Typing changes input.value, which is not an attribute, so the observer cannot see it.
    function onInputEvent(event) {
        if (isMeasureNode(event.target)) styleNode(event.target);
    }

    function attachContainer(container) {
        if (state.containers.has(container)) return;
        state.containers.add(container);
        state.observer.observe(container, OBSERVER_OPTIONS);
        container.addEventListener('input', onInputEvent, true);
        container.querySelectorAll(ITEM_SELECTOR).forEach((node) => {
            if (isMeasureNode(node)) styleNode(node);
        });
    }

    function detachContainer(container) {
        container.removeEventListener('input', onInputEvent, true);
        state.containers.delete(container);
    }

    /** Follows every measurement layer, including ones Plasticity recreates or adds for extra viewports. */
    function scanContainers() {
        state.rescanTimer = null;
        state.containers.forEach((container) => {
            if (!container.isConnected) detachContainer(container);
        });
        document.querySelectorAll(CONTAINER_SELECTOR).forEach(attachContainer);
    }

    function scheduleScan() {
        if (state.rescanTimer) return;
        state.rescanTimer = setTimeout(scanContainers, RESCAN_DELAY_MS);
    }

    function startObserving() {
        state.observer = new MutationObserver(list => list.forEach(handleMutation));
        state.bodyObserver = new MutationObserver(scheduleScan);
        state.bodyObserver.observe(document.body, { childList: true, subtree: true });
        scanContainers();
    }

    // ---------------------------------------------------------------- settings window

    const hasUi = () => !!(window.PCMC_UI && typeof window.PCMC_UI.createColorPicker === 'function');
    const activeProfile = () => settings.profiles[settings.activeProfile];

    const ROW_CSS = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;';
    const LABEL_CSS = 'font-size: 12px; color: rgb(var(--neutral-300)); width: 140px; flex-shrink: 0;';
    // Used only when _PCMC_Core is missing and its window classes have no styles.
    const FALLBACK_PANEL_CSS = 'position: fixed; z-index: 10000; flex-direction: column; background: #1e1e1e; color: #e5e5e5; border: 1px solid #444; border-radius: 8px;';

    /** Applies one profile change from the window: normalize, restyle, save soon. */
    function setProfileValue(key, value) {
        const name = settings.activeProfile;
        settings.profiles[name] = normalizeProfile({ ...settings.profiles[name], [key]: value }, DEFAULT_PROFILES[name]);
        commitChanges();
    }

    function commitChanges() {
        applyDynamicStyles();
        reapplyToAllMeasures();
        scheduleSave();
    }

    function createRow(label) {
        const row = document.createElement('div');
        row.style.cssText = ROW_CSS;
        const span = document.createElement('span');
        span.style.cssText = LABEL_CSS;
        span.textContent = label;
        row.appendChild(span);
        return row;
    }

    function createSwitchRow(label, checked, onChange) {
        const row = createRow(label);
        const wrap = document.createElement('label');
        wrap.className = 'pcmc-switch pcmc-switch-sm';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = checked;
        input.onchange = () => onChange(input.checked);
        const slider = document.createElement('span');
        slider.className = 'pcmc-switch-slider';
        wrap.append(input, slider);
        row.appendChild(wrap);
        return row;
    }

    function createRangeRow(label, key, limits) {
        const row = createRow(label);
        const controls = document.createElement('div');
        controls.style.cssText = 'display: flex; align-items: center; gap: 15px; flex-grow: 1; justify-content: flex-end;';
        const input = document.createElement('input');
        input.type = 'range';
        Object.assign(input, limits);
        input.value = activeProfile()[key];
        const value = document.createElement('span');
        value.style.cssText = 'font-size: 10px; color: rgb(var(--neutral-400)); min-width: 24px; text-align: right; flex-shrink: 0;';
        value.textContent = input.value;
        input.oninput = () => {
            value.textContent = input.value;
            setProfileValue(key, Number(input.value));
        };
        controls.append(input, value);
        row.appendChild(controls);
        return row;
    }

    function createSelectRow(label, current, options, onChange) {
        const row = createRow(label);
        const select = document.createElement('select');
        select.className = 'pcmc-select';
        select.style.width = '100%';
        options.forEach(({ value, text }) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = text;
            option.selected = value === current;
            select.appendChild(option);
        });
        select.onchange = () => onChange(select.value);
        row.appendChild(select);
        if (typeof window.PCMC_UI.convertSelect === 'function') window.PCMC_UI.convertSelect(select);
        return row;
    }

    function createColorRow(label, key) {
        const picker = window.PCMC_UI.createColorPicker({
            label,
            color: activeProfile()[key],
            hasGlass: false,
            // The hex field reports every keystroke; only complete colors are applied.
            onChange: (data) => { if (data && isHex(data.color)) setProfileValue(key, data.color); }
        });
        const labelEl = picker.querySelector('span');
        if (labelEl) {
            labelEl.style.width = '140px';
            labelEl.style.flexShrink = '0';
        }
        return picker;
    }

    function createDivider() {
        const hr = document.createElement('hr');
        hr.style.cssText = 'border: 0; border-top: 1px solid rgb(var(--neutral-700)); margin: 5px 0;';
        return hr;
    }

    function resetActiveProfile() {
        const name = settings.activeProfile;
        settings.profiles[name] = { ...DEFAULT_PROFILES[name] };
        commitChanges();
        renderPanelContent();
        if (typeof window.PCMC_UI.showToast === 'function') window.PCMC_UI.showToast(t('msg_profile_reset'), 'success');
    }

    function createResetButton() {
        const button = document.createElement('button');
        button.textContent = t('btn_reset');
        button.className = 'pcmc-btn pcmc-btn-danger';
        button.style.cssText = 'margin-top: 15px; width: 100%;';
        button.onclick = () => {
            if (typeof window.PCMC_UI.showDialog !== 'function') return;
            window.PCMC_UI.showDialog(t('btn_reset'), t('msg_reset_confirm'), [
                { label: t('btn_cancel') },
                { label: t('btn_reset_action'), primary: true, danger: true, action: resetActiveProfile }
            ]);
        };
        return button;
    }

    const profileOptions = () => [
        { value: 'display', text: t('opt_static') },
        { value: 'interactive', text: t('opt_interactive') }
    ];
    const fontOptions = () => FONT_OPTIONS.map(o => ({ value: o.value, text: o.key ? t(o.key) : o.text }));
    const rotationOptions = () => [
        { value: 'auto', text: t('opt_rot_auto') },
        { value: 'horizontal', text: t('opt_rot_horiz') },
        { value: 'manual', text: t('opt_rot_manual') }
    ];

    function onProfileChange(name) {
        settings.activeProfile = name;
        scheduleSave();
        renderPanelContent();
    }

    function onRotationModeChange(mode) {
        setProfileValue('rotationMode', mode);
        renderPanelContent();
    }

    function onToggleStyling(enabled) {
        settings.stylingEnabled = enabled;
        commitChanges();
        renderPanelContent();
    }

    function createProfileControls() {
        const profile = activeProfile();
        const wrap = document.createElement('div');
        wrap.style.cssText = `display: flex; flex-direction: column; gap: 8px; margin-top: 10px; transition: 0.2s; ${settings.stylingEnabled ? '' : 'opacity: 0.4; pointer-events: none;'}`;
        wrap.append(
            createSelectRow(t('lbl_profile'), settings.activeProfile, profileOptions(), onProfileChange),
            createSelectRow(t('lbl_font_family'), profile.fontFamily, fontOptions(), v => setProfileValue('fontFamily', v)),
            createDivider(),
            createRangeRow(t('lbl_font_size'), 'fontSize', { min: 8, max: 24, step: 1 }),
            createRangeRow(t('lbl_border_radius'), 'borderRadius', { min: 0, max: 20, step: 1 }),
            createColorRow(t('lbl_bg_color'), 'backgroundColor'),
            createRangeRow(t('lbl_bg_opacity'), 'backgroundOpacity', { min: 0, max: 1, step: 0.05 }),
            createColorRow(t('lbl_text_color'), 'textColor'),
            createDivider(),
            createSelectRow(t('lbl_rotation'), profile.rotationMode, rotationOptions(), onRotationModeChange)
        );
        if (profile.rotationMode === 'manual') {
            wrap.appendChild(createRangeRow(t('lbl_angle'), 'rotationAngle', { min: -180, max: 180, step: 1 }));
        }
        wrap.appendChild(createResetButton());
        return wrap;
    }

    function createNotice(text) {
        const note = document.createElement('div');
        note.style.cssText = 'font-size: 12px; line-height: 1.5;';
        note.textContent = text;
        return note;
    }

    function renderPanelContent() {
        const content = document.getElementById(IDS.content);
        if (!content) return;
        content.replaceChildren();
        if (!hasUi()) {
            if (!state.warnedNoUi) console.warn(`${LOG_PREFIX} _PCMC_Core not found: the settings window is unavailable, styling still works.`);
            state.warnedNoUi = true;
            content.appendChild(createNotice(t('msg_core_required')));
            return;
        }
        content.append(
            createSwitchRow(t('enable_styling'), settings.stylingEnabled, onToggleStyling),
            createProfileControls()
        );
    }

    function createPanelHeader(panel) {
        const header = document.createElement('div');
        header.className = 'pcmc-window-header';
        header.style.cssText = 'display: flex; justify-content: space-between; align-items: center;';
        const title = document.createElement('h3');
        title.style.cssText = 'margin: 0; font-size: 14px; font-weight: bold;';
        title.textContent = t('panel_title');
        const close = document.createElement('button');
        close.className = 'pcmc-icon-btn';
        close.innerHTML = getIcon('cross'); // Static SVG markup from this file or IconManager.
        close.onclick = () => { panel.style.display = 'none'; };
        header.append(title, close);
        return header;
    }

    function createPanel() {
        const panel = document.createElement('div');
        panel.id = IDS.panel;
        panel.className = 'pcmc-window';
        panel.style.cssText = 'width: 400px; top: 150px; right: 100px; box-shadow: 0 25px 50px rgba(0,0,0,0.7); display: none;';
        if (!hasUi()) panel.style.cssText += FALLBACK_PANEL_CSS;
        const content = document.createElement('div');
        content.id = IDS.content;
        content.className = 'pcmc-scroll-area';
        content.style.cssText = 'padding: 15px; display: flex; flex-direction: column; gap: 12px; max-height: 70vh;';
        const header = createPanelHeader(panel);
        panel.append(header, content);
        document.body.appendChild(panel);
        if (window.PCMC_UI && typeof window.PCMC_UI.makeDraggable === 'function') window.PCMC_UI.makeDraggable(panel, header);
        return panel;
    }

    // The window is built on first open: _PCMC_Core may load after this mod.
    function togglePanel() {
        const panel = document.getElementById(IDS.panel) || createPanel();
        const isVisible = panel.style.display === 'flex';
        panel.style.display = isVisible ? 'none' : 'flex';
        if (isVisible) return;
        renderPanelContent();
        if (window.PCMC_UI && typeof window.PCMC_UI.bringWindowToFront === 'function') window.PCMC_UI.bringWindowToFront(panel);
    }

    function createButton() {
        const button = document.createElement('button');
        button.id = IDS.button;
        button.title = t('title_style_measure');
        button.innerHTML = getIcon('measure'); // Static SVG markup from this file or IconManager.
        button.addEventListener('click', togglePanel);
        document.body.appendChild(button);
    }

    // ---------------------------------------------------------------- lifecycle

    // Also clears elements left by 1.0.0, which had no dispose.
    function removeOwnElements() {
        [IDS.button, IDS.panel].forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.remove();
        });
    }

    /** Stops observers and timers, saves pending changes and removes the button and window. */
    function dispose() {
        if (state.observer) state.observer.disconnect();
        if (state.bodyObserver) state.bodyObserver.disconnect();
        clearTimeout(state.rescanTimer);
        flushSave();
        state.containers.forEach(detachContainer);
        window.removeEventListener('beforeunload', flushSave);
        removeOwnElements();
        if (window[INSTANCE_KEY] && window[INSTANCE_KEY].dispose === dispose) delete window[INSTANCE_KEY];
    }

    function initialize() {
        loadTranslations();
        loadSettings();
        removeOwnElements();
        createButton();
        applyDynamicStyles();
        startObserving();
        window.addEventListener('beforeunload', flushSave);
    }

    window[INSTANCE_KEY] = { version: VERSION, dispose };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initialize, { once: true });
    } else {
        initialize();
    }
})();
