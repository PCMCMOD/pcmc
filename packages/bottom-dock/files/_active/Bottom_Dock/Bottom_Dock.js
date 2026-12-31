// Bottom_Dock v1.3.0

const MOD_API = window.__plasticity_mods_api || null;
// The mod loader does not guarantee a global `path`, so resolve it explicitly.
const nodePath = (MOD_API && MOD_API.path) || (typeof require === 'function' ? require('path') : null);

// On hot reload the previous copy keeps its observer and listeners alive unless it is disposed first.
if (window.PlasticityPanelLite && typeof window.PlasticityPanelLite.dispose === 'function') {
    window.PlasticityPanelLite.dispose();
}
window.__PCMC_BottomPanelLite_Active = true;

let langData = {
    "lbl_gap": "=== Gap ===",
    "grp_gap": "Gap",
    "btn_add_gap": "+ Gap",
    "lbl_gap_size": "Gap Size",
    "settings_title": "Panel Settings",
    "btn_apply": "Apply & Close",
    "btn_reset": "Reset",
    "msg_reset_confirm": "Reset all settings to default?",
    "tab_visual": "Visual",
    "tab_buttons": "Buttons",
    "tab_system": "System",
    "grp_dims": "Dimensions & Spacing",
    "grp_colors": "Custom colors",
    "grp_effects": "Effects",
    "lbl_btn_size": "Button Size",
    "lbl_panel_height": "Panel Height",
    "lbl_icon_size": "Icon Size",
    "lbl_spacing": "Spacing",
    "lbl_radius": "Border Radius",
    "lbl_scale": "Hover Scale",
    "lbl_shadow": "Shadow",
    "lbl_tooltips": "Tooltips",
    "lbl_labels": "Labels",
    "col_panel_bg": "Panel Background",
    "col_icon": "Icon Color",
    "col_btn_norm": "Button (Normal)",
    "col_btn_hover": "Button (Hover)",
    "grp_manage": "Manage Buttons",
    "btn_sel_all": "Select All",
    "btn_desel_all": "Deselect All",
    "lbl_separator": "--- Separator ---",
    "grp_separator": "Separator",
    "lbl_sep_margin": "Separator Margin",
    "lbl_sep_width": "Line Width",
    "lbl_sep_height": "Line Height",
    "lbl_sep_color": "Line Color",
    "grp_sys": "System Settings",
    "lbl_debug": "Debug Mode",
    "desc_debug": "Log info to console",
    "lbl_persist": "Save Settings",
    "desc_persist": "Keep settings after restart",
    "grp_pos": "Panel Position",
    "btn_reset_pos": "Reset Position",
    "grp_backup": "Backup / Restore",
    "btn_export": "Export JSON",
    "btn_import": "Import JSON",
    "msg_reset_done": "Settings reset.",
    "msg_reload_req": "Settings updated. Reloading...",
    "msg_applied": "Settings applied successfully!",
    "msg_error": "Error applying settings!",
    "msg_imported": "Settings imported. Reloading...",
    "msg_json_err": "Error: Invalid JSON format.",
    "msg_pos_reset": "Position reset. Reloading...",
    "msg_exported": "Settings exported!",
    "tip_placeholder": "No buttons selected. Click to add.",
    "tip_settings": "Panel Settings",
    "btn_yes": "Yes",
    "btn_cancel": "Cancel",
    "title_enable_color": "Enable Custom Color",
    "title_custom_color": "Custom Color",
    "lbl_hide_panel": "Hide Panel",
    "desc_hide_panel": "Hide the bottom panel from viewport",
    "lbl_hide": "Hide",
    "msg_hide_warning": "The panel will be hidden. You can restore it at any time via the Command Hub (default Ctrl+P) by searching for 'Interface Custom Bottompanel Settings'. Hide panel?"
};

function getTranslationCandidates(api, fileName) {
    const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
    if (!baseDir || !nodePath) return [];
    return [
        nodePath.join(baseDir, fileName),
        nodePath.join(nodePath.dirname(baseDir), 'localization', fileName),
    ];
}

/** Merges Bottom_Dock_lang_<lang>.json from the mod or shared localization folder into langData. */
function loadTranslations() {
    const api = window.__plasticity_mods_api;
    if (!api || !api.fs) return;
    const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
    const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
    if (currentLang === 'en') return;
    try {
        const file = getTranslationCandidates(api, `Bottom_Dock_lang_${currentLang}.json`)
            .find((p) => api.fs.existsSync(p));
        if (!file) return;
        Object.assign(langData, JSON.parse(api.fs.readFileSync(file, 'utf-8')));
        if (CONFIG.debugMode) console.log('%c[PCMC] %c[Bottom_Dock] Translation loaded from: ' + file, 'color: #ed9d3d; font-weight: bold;', 'color: white;');
    } catch (e) {
        console.error('[PCMC] [Bottom_Dock] I18N Error:', e);
    }
}
const t = (k) => langData[k] || k;

const BUTTON_COMMAND_MAP = {
    'Extrude':           'command:extrude',
    'Revolve':           'command:revolve',
    'Sweep':             'command:sweep',
    'Loft':              'command:loft',
    'Pipe':              'command:pipe',
    'Boolean':           'command:boolean',
    'Cut':               'command:cut',
    'Fillet':            'command:fillet',
    'Move':              'command:move',
    'Rotate':            'command:rotate',
    'Scale':             'command:scale',
    'Mirror':            'command:mirror',
    'Rectangular Array': 'command:rectangular-array',
    'Radial Array':      'command:radial-array',
    'Curve Array':       'command:curve-array',
    'Join':              'command:join',
    'Unjoin':            'command:unjoin',
    'Hollow':            'command:hollow',
    'Thicken':           'command:thicken',
    'Patch':             'command:patch',
    'Project':           'command:project',
    'Imprint':           'command:imprint',
    'Offset Curve':      'command:offset-curve',
    'Raise Degree':      'command:raise-degree',
    'Rebuild':           'command:rebuild',
    'Complete Edge':     'command:complete-edge',
    'Draft Face':        'command:draft-face',
    'Match Face':        'command:match-face',
    'Duplicate':         'command:duplicate',
    'XNurbs':            'command:xnurbs',
};

const CONFIG = {
    buttonsToMove: [
        'Extrude', 'Revolve', 'Sweep', 'Loft', 'Pipe',
        'Boolean', 'Cut', 'Fillet',
        'Move', 'Rotate', 'Scale', 'Mirror',
        'Rectangular Array', 'Radial Array', 'Curve Array',
        'Join', 'Unjoin', 'Hollow', 'Thicken',
        'Patch', 'Project', 'Imprint',
        'Offset Curve', 'Raise Degree', 'Rebuild', 'Complete Edge', 'Draft Face', 'Match Face',
        'Duplicate', 'XNurbs'
    ],
    visualEnhancements: {
        buttonSize: 30,
        panelHeight: 44, 
        iconSize: 16,
        buttonSpacing: 2,
        borderRadius: 6,
        shadowIntensity: 0.3,
        overridePanelColor: false,
        overrideNormalBtnColor: false,
        overrideNormalHoverBtnColor: false,
        overrideIconColor: false,

        buttonColors: {
            normal:        { color: 'rgb(var(--neutral-600, 68 68 68))', opacity: 1.0 },
            normalHover:   { color: '#ffffff', opacity: 0.2 }
        },
        iconColor: {
            enabled: true, 
            color: '#ffffff',
            opacity: 1.0
        },
        panelColor: { color: 'rgb(var(--neutral-800, 20 20 20) / 0.95)', opacity: 1.0 },
        showLabels: false,
        showTooltips: true,
        transitionDuration: '0.2s',
        hoverScale: 1.05,
        separatorMargin: 2, 
        separatorWidth: 1.5,   
        separatorHeight: 50,   
        separatorColor: '#666666', 
        separatorOpacity: 0.3,
        overrideSeparatorColor: true,
        gapSize: 20,
        hidePanel: false,
    },
    settingsPanel: {
        enabled: true,
        maxHeight: '80vh',
        width: '510px'
    },
    debugMode: false,
    animateButtons: true,
    persistConfig: true,
    uniquePanelId: `plasticity-panel-lite-${Date.now()}`,
    uniqueContainerClass: 'plasticity-custom-panel-container-lite',
    panelPosition: null,
    buttonSpecificColors: {}, 
};

loadTranslations();

const STORAGE_KEYS = {
    config:   { api: 'Custom_bottompanel_lite_config',   ls: 'plasticityPanelLiteConfig' },
    position: { api: 'Custom_bottompanel_lite_position', ls: 'plasticityPanelLitePosition' },
};

/** Reads a JSON value from the mod API storage, falling back to localStorage. */
function storageGet(keys) {
    if (MOD_API && MOD_API.storage) return MOD_API.storage.get(keys.api);
    const raw = localStorage.getItem(keys.ls);
    return raw ? JSON.parse(raw) : null;
}

/** Writes a JSON value to the mod API storage, falling back to localStorage. */
function storageSet(keys, value) {
    if (MOD_API && MOD_API.storage) return MOD_API.storage.set(keys.api, value);
    localStorage.setItem(keys.ls, JSON.stringify(value));
}

const SPECIAL_ITEMS = ['---', '==='];
const isKnownButton = (name) => Object.prototype.hasOwnProperty.call(BUTTON_COMMAND_MAP, name);
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// Values end up inside a <style> block and inline styles, so anything that can close a rule is rejected.
const isSafeCssValue = (v) => typeof v === 'string' && v.length < 200 && !/[;{}<>"'\\]/.test(v);
const isHexColor = (v) => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
const isPxValue = (v) => typeof v === 'string' && /^-?\d+(\.\d+)?px$/.test(v);

/** Escapes a string for safe interpolation into HTML text and attribute values. */
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const MOD_DIR = typeof __dirname !== 'undefined' ? __dirname : '';
const FALLBACK_PLUS_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>';
const FALLBACK_GEAR_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.71v.51a2 2 0 0 1-1 1.71l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.39a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
const FALLBACK_CROSS_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
const FALLBACK_MENU_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg>';

/** Icon from the shared PCMC_IconManager when present, otherwise the inline SVG fallback. */
function getIcon(name, modDir, fallback) {
    return window.PCMC_IconManager ? window.PCMC_IconManager.getIcon(name, modDir, fallback) : fallback;
}

function sanitizeColorObject(raw, fallback) {
    if (!isPlainObject(raw) || !isSafeCssValue(raw.color)) return fallback;
    const opacity = Number(raw.opacity);
    return {
        ...fallback,
        color: raw.color,
        opacity: Number.isFinite(opacity) ? Math.min(Math.max(opacity, 0), 1) : fallback.opacity,
    };
}

function sanitizeVisualValue(rawValue, defaultValue) {
    if (typeof defaultValue === 'number') {
        const n = Number(rawValue);
        return Number.isFinite(n) ? n : undefined;
    }
    if (typeof defaultValue === 'boolean') return typeof rawValue === 'boolean' ? rawValue : undefined;
    if (typeof defaultValue === 'string') return isSafeCssValue(rawValue) ? rawValue : undefined;
    if (isPlainObject(defaultValue) && 'color' in defaultValue) return sanitizeColorObject(rawValue, defaultValue);
    return undefined;
}

/** Returns only the visual keys known to the defaults, with type-checked values. */
function sanitizeVisual(raw, defaults) {
    if (!isPlainObject(raw)) return {};
    const result = {};
    Object.keys(defaults).forEach((key) => {
        if (key === 'buttonColors') return;
        const value = sanitizeVisualValue(raw[key], defaults[key]);
        if (value !== undefined) result[key] = value;
    });
    if (isPlainObject(raw.buttonColors)) {
        result.buttonColors = {
            normal: sanitizeColorObject(raw.buttonColors.normal, defaults.buttonColors.normal),
            normalHover: sanitizeColorObject(raw.buttonColors.normalHover, defaults.buttonColors.normalHover),
        };
    }
    return result;
}

function sanitizeButtonList(raw) {
    if (!Array.isArray(raw)) return undefined;
    return raw.filter((name) => typeof name === 'string' && (isKnownButton(name) || SPECIAL_ITEMS.includes(name)));
}

function sanitizeButtonColors(raw) {
    if (!isPlainObject(raw)) return undefined;
    return Object.fromEntries(
        Object.entries(raw)
            .filter(([name, c]) => isKnownButton(name) && isPlainObject(c) && isHexColor(c.color))
            .map(([name, c]) => [name, { enabled: c.enabled === true, color: c.color }])
    );
}

function sanitizePosition(raw) {
    if (!isPlainObject(raw) || !isPxValue(raw.top) || !isPxValue(raw.left)) return null;
    return { top: raw.top, left: raw.left };
}

/**
 * Validates a config coming from storage or an imported file.
 * Unknown keys and values of the wrong type are dropped, so callers can merge the result as-is.
 */
function sanitizeConfig(raw) {
    if (!isPlainObject(raw)) return {};
    const clean = { visualEnhancements: sanitizeVisual(raw.visualEnhancements, CONFIG.visualEnhancements) };
    const buttons = sanitizeButtonList(raw.buttonsToMove);
    if (buttons) clean.buttonsToMove = buttons;
    const colors = sanitizeButtonColors(raw.buttonSpecificColors);
    if (colors) clean.buttonSpecificColors = colors;
    if (typeof raw.debugMode === 'boolean') clean.debugMode = raw.debugMode;
    if (typeof raw.persistConfig === 'boolean') clean.persistConfig = raw.persistConfig;
    const position = sanitizePosition(raw.panelPosition);
    if (position) clean.panelPosition = position;
    return clean;
}

/** Merges an already sanitized config into CONFIG. */
function applyConfig(clean) {
    Object.assign(CONFIG.visualEnhancements, clean.visualEnhancements || {});
    if (clean.buttonsToMove) CONFIG.buttonsToMove = [...clean.buttonsToMove];
    if (clean.buttonSpecificColors) CONFIG.buttonSpecificColors = { ...clean.buttonSpecificColors };
    if (clean.debugMode !== undefined) CONFIG.debugMode = clean.debugMode;
    if (clean.persistConfig !== undefined) CONFIG.persistConfig = clean.persistConfig;
    if (clean.panelPosition) CONFIG.panelPosition = clean.panelPosition;
}

/** Loads persisted settings and panel position into CONFIG. */
function loadConfig() {
    try {
        const clean = sanitizeConfig(storageGet(STORAGE_KEYS.config));
        // With persistence disabled only the flag itself survives a restart; the rest stays default.
        if (clean.persistConfig === false) {
            CONFIG.persistConfig = false;
        } else {
            applyConfig(clean);
        }
        const position = sanitizePosition(storageGet(STORAGE_KEYS.position));
        if (position) CONFIG.panelPosition = position;
        if (CONFIG.debugMode) console.log('%c[PCMC] %c[Bottom_Dock] Config loaded.', 'color: #ed9d3d; font-weight: bold;', 'color: white;');
    } catch (e) {
        console.warn('[PCMC] [Bottom_Dock] Failed to load config:', e);
    }
}


const getInputValue = (container, selector, type = 'string') => {
    const el = container.querySelector(selector);
    if (!el) return undefined;
    if (type === 'checkbox') return el.checked;
    if (type === 'int') return parseInt(el.value, 10);
    if (type === 'float') return parseFloat(el.value);
    return el.value;
};

const INSTANCE_ID = CONFIG.uniquePanelId;
// Every listener of this instance is registered with this signal, so dispose() removes them all at once.
const instanceAbort = new AbortController();

let retryCount = 0;
let isInitialized = false;
let isDisposed = false;
let dropdownObserver = null;
let observerFrame = 0;
let mountedContainer = null;
let hoveredPanel = null;
let altKeysBound = false;
let settingsPanel = null;
let isSettingsOpen = false;
let isReloading = false;
let settingsSnapshot = null;

/** Snapshot of the user-editable part of CONFIG, shared by save and export. */
function getSerializableConfig() {
    return {
        visualEnhancements: JSON.parse(JSON.stringify(CONFIG.visualEnhancements)),
        buttonsToMove: [...CONFIG.buttonsToMove],
        debugMode: CONFIG.debugMode,
        persistConfig: CONFIG.persistConfig,
        buttonSpecificColors: JSON.parse(JSON.stringify(CONFIG.buttonSpecificColors)),
    };
}

/** Puts a snapshot from getSerializableConfig back into CONFIG (deep copy, snapshot stays reusable). */
function restoreSnapshot(snapshot) {
    const copy = JSON.parse(JSON.stringify(snapshot));
    Object.assign(CONFIG.visualEnhancements, copy.visualEnhancements);
    CONFIG.buttonsToMove = copy.buttonsToMove;
    CONFIG.buttonSpecificColors = copy.buttonSpecificColors;
    CONFIG.debugMode = copy.debugMode;
    CONFIG.persistConfig = copy.persistConfig;
}

// Captured before loadConfig runs, so Reset can return to defaults without restarting Plasticity.
const DEFAULT_SNAPSHOT = getSerializableConfig();

/** Persists settings; with persistence off only the flag is stored so it survives a restart. */
function saveConfig() {
    try {
        const payload = CONFIG.persistConfig ? getSerializableConfig() : { persistConfig: false };
        storageSet(STORAGE_KEYS.config, payload);
        if (CONFIG.debugMode) console.log('%c[PCMC] %c[Bottom_Dock] Config saved.', 'color: #ed9d3d; font-weight: bold;', 'color: white;');
        return true;
    } catch (error) {
        console.warn('[PCMC] [Bottom_Dock] Save failed:', error);
        return false;
    }
}

/** Persists the dragged panel position ({top, left} in px). */
function savePanelPosition(position) {
    try {
        storageSet(STORAGE_KEYS.position, position);
        if (CONFIG.debugMode) console.log('%c[PCMC] %c[Bottom_Dock] Position saved.', 'color: #ed9d3d; font-weight: bold;', 'color: white;');
    } catch (error) {
        console.warn('[PCMC] [Bottom_Dock] Position save failed:', error);
    }
}

// Native bottom toolbar. The second selector tolerates other class orders seen across Plasticity builds.
const PANEL_SELECTORS = ['div.flex.absolute.bottom-4.left-1\\/2', 'div[class*="bottom-4"][class*="left-1/2"]'];

/** Finds the native bottom toolbar that hosts the custom buttons. */
function findTargetPanel() {
    for (const selector of PANEL_SELECTORS) {
        const el = document.querySelector(selector);
        if (el) return el;
    }
    return null;
}

function findButtonsContainer() {
    const targetPanel = findTargetPanel();
    if (!targetPanel) return null;
    
    const existing = targetPanel.querySelector(`.${CONFIG.uniqueContainerClass}`);
    if (existing) return existing;

    const selectors = ['.flex.rounded-lg.gap-0\\.5', '[class*="rounded-lg"][class*="gap"]', '.flex.rounded-lg.gap-0\\.5.items-center', '.rounded-lg.flex.gap-0\\.5'];
    for (let i = 0; i < selectors.length; i++) {
        const containers = targetPanel.querySelectorAll(selectors[i]);
        if (containers.length > 0) {
            let bestCandidate = containers[containers.length - 1];
            for (let j = 0; j < containers.length; j++) {
                if (containers[j].classList.contains('px-1') || containers[j].querySelectorAll('button').length > 3) {
                    bestCandidate = containers[j];
                    break;
                }
            }
            if (CONFIG.debugMode) console.log('%c[PCMC] %c[Bottom_Dock] Buttons container found: ' + selectors[i], 'color: #ed9d3d; font-weight: bold;', 'color: white;');
            return bestCandidate;
        }
    }
    return null;
}

// Below this distance an Alt+press is treated as a click, not a drag.
const DRAG_THRESHOLD_PX = 3;

function movePanelTo(panel, viewportLeft, viewportTop) {
    const parentRect = panel.offsetParent ? panel.offsetParent.getBoundingClientRect() : { top: 0, left: 0 };
    panel.style.left = `${viewportLeft - parentRect.left}px`;
    panel.style.top = `${viewportTop - parentRect.top}px`;
    panel.style.bottom = 'auto';
    panel.style.transform = 'none';
}

function finishPanelDrag(panel) {
    const position = { top: panel.style.top, left: panel.style.left };
    CONFIG.panelPosition = position;
    savePanelPosition(position);
}

function startPanelDrag(panel, downEvent, signal, onDragged) {
    const start = { x: downEvent.clientX, y: downEvent.clientY, rect: panel.getBoundingClientRect() };
    let moved = false;
    const onMove = (ev) => {
        ev.preventDefault();
        const dx = ev.clientX - start.x;
        const dy = ev.clientY - start.y;
        if (!moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        moved = true;
        movePanelTo(panel, start.rect.left + dx, start.rect.top + dy);
    };
    const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        window.removeEventListener('blur', onUp);
        if (moved) onDragged();
    };
    document.addEventListener('mousemove', onMove, { signal });
    document.addEventListener('mouseup', onUp, { signal });
    window.addEventListener('blur', onUp, { signal });
}

/**
 * Lets the user move the panel with Alt+drag.
 * Uses addEventListener instead of document.on* so other mods' handlers are not overwritten,
 * and swallows the click that follows a real drag so the button under the cursor does not fire.
 */
function makePanelDraggable(panel) {
    if (panel.dataset.pcmcDragBound === INSTANCE_ID) return;
    panel.dataset.pcmcDragBound = INSTANCE_ID;
    const { signal } = instanceAbort;
    let suppressClick = false;

    panel.addEventListener('click', (e) => {
        if (!suppressClick) return;
        suppressClick = false;
        e.stopPropagation();
        e.preventDefault();
    }, { capture: true, signal });

    panel.addEventListener('mousedown', (e) => {
        if (!e.altKey || e.button !== 0) return;
        e.preventDefault();
        startPanelDrag(panel, e, signal, () => {
            suppressClick = true;
            // The click event fires right after mouseup; if it lands outside the panel, clear the flag anyway.
            setTimeout(() => { suppressClick = false; }, 0);
            finishPanelDrag(panel);
        });
    }, { signal });
}

function createSeparatorElement() {
    const separatorContainer = document.createElement('div');
    separatorContainer.className = 'custom-button-container custom-separator-container';
    separatorContainer.dataset.panelId = CONFIG.uniquePanelId;

    const separator = document.createElement('div');
    separator.className = 'custom-separator';
    separatorContainer.appendChild(separator);
    return separatorContainer;
}



// Long English names do not fit under a button; translated names are used as-is.
const SHORT_LABELS = { 'Rectangular Array': 'Rect. Array', 'Radial Array': 'Rad. Array', 'Curve Array': 'Crv. Array' };

function getButtonLabelText(buttonElement, buttonName) {
    if (!buttonName) return buttonElement.getAttribute('data-tooltip') || '';
    const translated = t(buttonName);
    return translated !== buttonName ? translated : (SHORT_LABELS[buttonName] || buttonName);
}

/** Wraps a button into a panel item, adding a caption when labels are enabled. */
function createButtonContainer(buttonElement, buttonName = '') {
    const container = document.createElement('div');
    container.className = 'custom-button-container';
    container.dataset.panelId = CONFIG.uniquePanelId;
    container.appendChild(buttonElement);
    if (!CONFIG.visualEnhancements.showLabels) return container;
    if (buttonElement.classList.contains('plasticity-placeholder-button')) return container;
    const label = document.createElement('div');
    label.className = 'custom-button-label';
    label.textContent = getButtonLabelText(buttonElement, buttonName);
    container.appendChild(label);
    return container;
}

function setButtonTooltip(button, text) {
    button.setAttribute('data-tooltip', text);
    if (!CONFIG.visualEnhancements.showTooltips) return;
    button.setAttribute('data-pcmc-title', text);
    button.setAttribute('data-pcmc-placement', 'top');
}

/** Dashed "+" button shown when no command buttons are selected; opens the Buttons tab. */
function createPlaceholderButton() {
    const placeholder = document.createElement('button');
    placeholder.className = 'plasticity-custom-button plasticity-placeholder-button';
    placeholder.dataset.panelId = CONFIG.uniquePanelId;
    setButtonTooltip(placeholder, t('tip_placeholder'));
    placeholder.innerHTML = getIcon('plus', MOD_DIR, FALLBACK_PLUS_SVG);
    placeholder.addEventListener('click', (e) => {
        e.stopPropagation();
        if (window.PlasticityPanelLite) window.PlasticityPanelLite.openSettings(1);
    });
    return placeholder;
}

/** Gear button that toggles the settings window. */
function createSettingsButton() {
    const settingsButton = document.createElement('button');
    settingsButton.id = 'bottom-panel-settings-btn';
    settingsButton.className = 'plasticity-settings-button plasticity-custom-button';
    settingsButton.setAttribute('aria-label', t('tip_settings'));
    settingsButton.dataset.panelId = CONFIG.uniquePanelId;
    setButtonTooltip(settingsButton, t('tip_settings'));
    settingsButton.innerHTML = getIcon('gear', MOD_DIR, FALLBACK_GEAR_SVG);
    settingsButton.style.color = 'rgb(152, 154, 253)';
    settingsButton.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        toggleSettingsPanel();
    });
    return settingsButton;
}

function createSegment() {
    const segment = document.createElement('div');
    segment.className = 'plasticity-panel-segment';
    Object.assign(segment.style, { display: 'flex', alignItems: 'center', gap: '0.5px' });
    return segment;
}

/** Returns the trailing segment of the panel, creating one when the panel ends with a gap. */
function ensureLastSegment(wrapperContainer) {
    const last = wrapperContainer.lastElementChild;
    if (last && last.classList.contains('plasticity-panel-segment')) return last;
    const segment = createSegment();
    wrapperContainer.appendChild(segment);
    return segment;
}

function createCommandButton(buttonName) {
    const commandId = BUTTON_COMMAND_MAP[buttonName];
    
    const button = document.createElement('button');
    button.className = 'plasticity-custom-button';
    button.dataset.panelId = CONFIG.uniquePanelId;
    setButtonTooltip(button, buttonName);
    
    const svgHtml = getButtonIconSvg(buttonName);
    button.innerHTML = svgHtml;
    
    button.addEventListener('click', (e) => {
        e.stopPropagation();
        if (commandId && window.PCMC_Commands && window.PCMC_Commands.execute) {
            window.PCMC_Commands.execute(commandId);
            if (CONFIG.debugMode) console.log('%c[PCMC] %c[Bottom_Dock] Executed: ' + commandId, 'color: #ed9d3d; font-weight: bold;', 'color: white;');
        } else {
            console.warn('[PCMC] [Bottom_Dock] No command mapped for: ' + buttonName);
        }
    });
    
    return button;
}

const NATIVE_CHROME_CLASSES = ['bg-black-800-alpha', 'bg-black-900', 'panel', 'bg-transparent', 'bg-neutral-800', 'bg-neutral-900', 'rounded-lg', 'p-2'];
const TRANSPARENT_CHROME = { background: 'transparent', 'box-shadow': 'none', border: 'none', 'backdrop-filter': 'none', '-webkit-backdrop-filter': 'none' };

/** Removes the native background, border and blur so only the custom segments are visible. */
function stripNativeChrome(el, extraStyles = {}) {
    el.classList.remove(...NATIVE_CHROME_CLASSES);
    Object.entries({ ...TRANSPARENT_CHROME, ...extraStyles })
        .forEach(([prop, value]) => el.style.setProperty(prop, value, 'important'));
}

function createGapElement() {
    const gap = document.createElement('div');
    Object.assign(gap.style, { width: 'var(--gap-size)', height: '1px', flexShrink: '0' });
    return gap;
}

function applyButtonColor(btnNode, specColor) {
    if (!specColor || !specColor.enabled) return;
    [btnNode, btnNode.querySelector('svg')].filter(Boolean)
        .forEach((el) => el.style.setProperty('color', specColor.color, 'important'));
    const mask = btnNode.querySelector('.pcmc-icon-mask');
    if (!mask) return;
    mask.style.setProperty('color', specColor.color, 'important');
    mask.style.setProperty('background-color', specColor.color, 'important');
}

function createPanelItem(buttonName) {
    if (buttonName === '---') return createSeparatorElement();
    const btnNode = createCommandButton(buttonName);
    applyButtonColor(btnNode, CONFIG.buttonSpecificColors[buttonName]);
    return createButtonContainer(btnNode, buttonName);
}

function fadeIn(el, delayMs) {
    if (!CONFIG.animateButtons) return;
    el.style.opacity = '0';
    setTimeout(() => Object.assign(el.style, { transition: 'opacity 0.3s ease', opacity: '1' }), delayMs);
}

/** Builds the panel content: items go into segments, '===' closes a segment and inserts a gap. */
function buildPanelFragment(items) {
    const fragment = document.createDocumentFragment();
    let segment = createSegment();
    const flushSegment = () => {
        if (segment.hasChildNodes()) fragment.appendChild(segment);
        segment = createSegment();
    };
    items.forEach((name, index) => {
        if (name === '===') {
            flushSegment();
            fragment.appendChild(createGapElement());
            return;
        }
        const item = createPanelItem(name);
        fadeIn(item, index * 20);
        segment.appendChild(item);
    });
    if (segment.hasChildNodes()) fragment.appendChild(segment);
    return fragment;
}

/** Replaces the native buttons in the container with the configured command buttons. */
function addCommandButtonsToPanel(wrapperContainer) {
    // Native buttons are the best icon source and disappear with the next line, so cache their icons first.
    CONFIG.buttonsToMove.filter(isKnownButton).forEach((name) => getButtonIconSvg(name));
    wrapperContainer.innerHTML = '';
    stripNativeChrome(wrapperContainer, { padding: '0' });
    wrapperContainer.appendChild(buildPanelFragment(CONFIG.buttonsToMove));
    // Kept as a public hook: other mods may append their buttons to the last segment.
    const last = wrapperContainer.lastElementChild;
    if (last && last.classList.contains('plasticity-panel-segment')) last.classList.add('append-target');
}

function addSettingsButtonToPanel(buttonsContainer) {
    if (!CONFIG.settingsPanel.enabled) return;
    
    buttonsContainer.querySelector('.plasticity-settings-button')?.closest('.custom-button-container')?.remove();
    
    const buttonContainer = createButtonContainer(createSettingsButton(), '');
    
    if (CONFIG.animateButtons) {
        Object.assign(buttonContainer.style, { opacity: '0', transform: 'translateY(10px)' });
        setTimeout(() => {
            Object.assign(buttonContainer.style, { transition: 'all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)', opacity: '1', transform: 'translateY(0)' });
        }, 150);
    }
    
    const target = ensureLastSegment(buttonsContainer);
    target.appendChild(buttonContainer);
    
    if (CONFIG.debugMode) console.log('%c[PCMC] %c[Bottom_Dock] Settings button added/updated', 'color: #ed9d3d; font-weight: bold;', 'color: white;');
}

function managePlaceholderButton(buttonsContainer) {
    buttonsContainer.querySelector('.plasticity-placeholder-button')?.closest('.custom-button-container')?.remove();
    
    const functionalButtons = buttonsContainer.querySelectorAll('.plasticity-custom-button:not(.plasticity-settings-button)');
    
    if (functionalButtons.length === 0) {
        if (CONFIG.debugMode) console.log('%c[PCMC] %c[Bottom_Dock] No functional buttons. Adding placeholder.', 'color: #ed9d3d; font-weight: bold;', 'color: white;');
        
        const placeholderContainer = createButtonContainer(createPlaceholderButton(), '');
        const settingsButton = buttonsContainer.querySelector('.plasticity-settings-button');
        
        if (settingsButton) {
            const settingsContainer = settingsButton.closest('.custom-button-container');
            const segment = settingsButton.closest('.plasticity-panel-segment');
            if (segment && settingsContainer) {
                segment.insertBefore(placeholderContainer, settingsContainer);
                return;
            }
        } 
        
        const target = ensureLastSegment(buttonsContainer);
        target.appendChild(placeholderContainer);
    }
}


function showNotification(message, type = 'info') {
    if (window.PCMC_UI && window.PCMC_UI.showToast) {
        window.PCMC_UI.showToast(message, type);
    } else {
        console.log(`[${type}] ${message}`);
    }
}

function centerSettingsWindowOnce(panel) {
    if (panel.dataset.positioned) return;
    const w = panel.offsetWidth || parseInt(CONFIG.settingsPanel.width) || 510;
    const h = panel.offsetHeight || 600;
    panel.style.left = `${(window.innerWidth - w) / 2}px`;
    panel.style.top = `${(window.innerHeight - h) / 2}px`;
    panel.dataset.positioned = 'true';
}

function openSettingsWindow(panel, tabToOpen) {
    // Sliders and pickers edit CONFIG live for preview; the snapshot lets Close undo that.
    settingsSnapshot = getSerializableConfig();
    panel.style.display = 'flex';
    updateSettingsPanelUI();
    centerSettingsWindowOnce(panel);
    if (window.PCMC_UI && window.PCMC_UI.bringWindowToFront) window.PCMC_UI.bringWindowToFront(panel);
    if (tabToOpen === null) return;
    setTimeout(() => {
        const tabBtns = panel.querySelectorAll('.pcmc-tab-btn');
        if (tabBtns[tabToOpen]) tabBtns[tabToOpen].click();
    }, 0);
}

function closeSettingsWindow(panel) {
    panel.style.display = 'none';
    if (!settingsSnapshot) return;
    restoreSnapshot(settingsSnapshot);
    settingsSnapshot = null;
    addCustomStyles();
}

/** Opens or closes the settings window; closing without Apply reverts the live preview. */
function toggleSettingsPanel(tabToOpen = null) {
    if (!settingsPanel) settingsPanel = createSettingsPanel();
    isSettingsOpen = !isSettingsOpen;
    if (isSettingsOpen) {
        openSettingsWindow(settingsPanel.panel, tabToOpen);
    } else {
        closeSettingsWindow(settingsPanel.panel);
    }
}

function updateSettingsPanelUI() {
    if (!settingsPanel || !settingsPanel.panel) return;
    const panel = settingsPanel.panel;
    const tabContents = { 'tab-0': addVisualSettingsContent, 'tab-1': addButtonsSettingsContent, 'tab-2': addSystemSettingsContent };
    for (const className in tabContents) {
        const container = panel.querySelector(`.${className}`);
        if (container) tabContents[className](container);
    }
}


const toConfigKey = (id) => id.replace('visual-', '').replace(/-([a-z])/g, (g) => g[1].toUpperCase());
const SETTING_ROW_CSS = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;';

/** Range slider bound to CONFIG.visualEnhancements (key derived from the id); updates the preview live. */
function createSlider(id, label, min, max, step, value, unit) {
    const row = document.createElement('div');
    row.style.cssText = SETTING_ROW_CSS;
    row.innerHTML = `
        <span style="font-size:12px; color:rgb(var(--neutral-300));">${escapeHtml(label)}:</span>
        <div style="display:flex; align-items:center; gap:8px; width:60%;">
            <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" class="${id}" style="width:100%;">
            <span class="${id}-value" style="font-size:12px; color:rgb(var(--neutral-400)); width:35px; text-align:right;">${value}${unit}</span>
        </div>`;
    const valueSpan = row.querySelector(`.${id}-value`);
    row.querySelector('input').addEventListener('input', (e) => {
        const num = parseFloat(e.target.value);
        valueSpan.textContent = num + unit;
        CONFIG.visualEnhancements[toConfigKey(id)] = num;
        addCustomStyles();
    });
    return row;
}

/** Switch bound to a boolean in CONFIG.visualEnhancements. */
function createCheckbox(id, label, isChecked) {
    const row = document.createElement('div');
    row.style.cssText = SETTING_ROW_CSS;
    row.innerHTML = `
        <span style="font-size:12px; color:rgb(var(--neutral-300));">${escapeHtml(label)}</span>
        <label class="pcmc-switch pcmc-switch-sm">
            <input type="checkbox" class="${id}" ${isChecked ? 'checked' : ''}>
            <span class="pcmc-switch-slider"></span>
        </label>`;
    row.querySelector('input').addEventListener('change', (e) => {
        CONFIG.visualEnhancements[toConfigKey(id)] = e.target.checked;
        addCustomStyles();
    });
    return row;
}

// The separator color is stored as two flat fields, every other color as a {color, opacity} object.
function readColorInit(colorObj) {
    if (typeof colorObj !== 'string') return { color: colorObj.color, opacity: colorObj.opacity };
    return { color: colorObj, opacity: CONFIG.visualEnhancements.separatorOpacity ?? 0.3 };
}

function writeColorValue(id, colorObj, data) {
    if (typeof colorObj === 'object') {
        colorObj.color = data.color;
        colorObj.opacity = data.opacity;
        return;
    }
    if (id !== 'separator-color') return;
    CONFIG.visualEnhancements.separatorColor = data.color;
    CONFIG.visualEnhancements.separatorOpacity = data.opacity;
}

// The picker's label is replaced by "switch + label" so the override toggle sits next to the name.
function attachOverrideToggle(picker, id, isOverridden, overrideKey) {
    const labelSpan = picker.querySelector('span');
    if (!labelSpan) return;
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex; align-items:center; gap:8px;';
    wrap.innerHTML = `
        <label class="pcmc-switch pcmc-switch-sm" title="${escapeHtml(t('title_enable_color'))}" style="margin:0;">
            <input type="checkbox" class="${id}-override" ${isOverridden ? 'checked' : ''}>
            <span class="pcmc-switch-slider"></span>
        </label>`;
    wrap.appendChild(labelSpan.cloneNode(true));
    labelSpan.replaceWith(wrap);
    const toggle = wrap.querySelector('input');
    const controls = picker.querySelector('div:last-child');
    if (!controls) return;
    const setEnabled = (on) => {
        controls.style.opacity = on ? '1' : '0.3';
        controls.style.pointerEvents = on ? 'auto' : 'none';
    };
    controls.style.transition = '0.2s';
    setEnabled(isOverridden);
    toggle.addEventListener('change', () => {
        setEnabled(toggle.checked);
        CONFIG.visualEnhancements[overrideKey] = toggle.checked;
        addCustomStyles();
    });
}

/** PCMC color picker with an override switch; empty wrapper when PCMC_UI has no picker. */
function createColorWithToggle(id, label, isOverridden, colorObj, overrideKey) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'margin-bottom: 2px;';
    if (!window.PCMC_UI || !window.PCMC_UI.createColorPicker) return wrap;
    const init = readColorInit(colorObj);
    const picker = window.PCMC_UI.createColorPicker({
        label, color: init.color, opacity: init.opacity, hasGlass: true, isGlass: true,
        onChange: (data) => { writeColorValue(id, colorObj, data); addCustomStyles(); },
    });
    attachOverrideToggle(picker, id, isOverridden, overrideKey);
    wrap.appendChild(picker);
    return wrap;
}

function createSubTitle(text, margin) {
    const title = document.createElement('div');
    title.style.cssText = `font-size:11px; color:rgb(var(--accent-500)); margin:${margin}; font-weight:bold;`;
    title.textContent = text.toUpperCase();
    return title;
}

function appendSpoiler(grid, title, content) {
    if (window.PCMC_UI && window.PCMC_UI.createSpoiler) grid.appendChild(window.PCMC_UI.createSpoiler(title, content));
}

function buildDimensionsSection(v) {
    const section = document.createElement('div');
    section.append(
        createSlider('visual-button-size', t('lbl_btn_size'), 10, 60, 1, v.buttonSize, 'px'),
        createSlider('visual-panel-height', t('lbl_panel_height'), 10, 80, 1, v.panelHeight, 'px'),
        createSlider('visual-icon-size', t('lbl_icon_size'), 6, 32, 1, v.iconSize, 'px'),
        createSlider('visual-button-spacing', t('lbl_spacing'), 0, 16, 1, v.buttonSpacing, 'px'),
        createSlider('visual-border-radius', t('lbl_radius'), 0, 32, 1, v.borderRadius, 'px')
    );
    return section;
}

function buildColorsSection(v) {
    const section = document.createElement('div');
    section.append(
        createColorWithToggle('panel-bg', t('col_panel_bg'), v.overridePanelColor, v.panelColor, 'overridePanelColor'),
        createColorWithToggle('icon-color', t('col_icon'), v.overrideIconColor, v.iconColor, 'overrideIconColor'),
        createColorWithToggle('normal-btn', t('col_btn_norm'), v.overrideNormalBtnColor, v.buttonColors.normal, 'overrideNormalBtnColor'),
        createColorWithToggle('normal-hover-btn', t('col_btn_hover'), v.overrideNormalHoverBtnColor, v.buttonColors.normalHover, 'overrideNormalHoverBtnColor')
    );
    return section;
}

function buildSeparatorSection(v) {
    const section = document.createElement('div');
    section.append(
        createSubTitle(t('lbl_separator'), '0 0 5px 0'),
        createSlider('visual-separator-margin', t('lbl_sep_margin'), 0, 50, 2, v.separatorMargin ?? 2, 'px'),
        createSlider('visual-separator-width', t('lbl_sep_width'), 1, 10, 0.5, v.separatorWidth ?? 1.5, 'px'),
        createSlider('visual-separator-height', t('lbl_sep_height'), 10, 100, 5, v.separatorHeight ?? 50, '%'),
        createSubTitle(t('lbl_gap'), '15px 0 5px 0'),
        createSlider('visual-gap-size', t('lbl_gap_size'), 5, 800, 5, v.gapSize ?? 20, 'px'),
        createColorWithToggle('separator-color', t('lbl_sep_color'), v.overrideSeparatorColor !== false, v.separatorColor || '#666666', 'overrideSeparatorColor')
    );
    return section;
}

function buildEffectsSection(v) {
    const section = document.createElement('div');
    const checks = document.createElement('div');
    checks.style.cssText = 'display:flex; flex-direction:column; gap:8px; margin-top:10px;';
    checks.append(
        createCheckbox('visual-show-tooltips', t('lbl_tooltips'), v.showTooltips),
        createCheckbox('visual-show-labels', t('lbl_labels'), v.showLabels)
    );
    section.append(
        createSlider('visual-hover-scale', t('lbl_scale'), 1, 1.5, 0.05, v.hoverScale, 'x'),
        createSlider('visual-shadow-intensity', t('lbl_shadow'), 0, 1, 0.05, v.shadowIntensity, ''),
        checks
    );
    return section;
}

/** Renders the Visual tab: dimensions, colors, separators and gaps, effects. */
function addVisualSettingsContent(container) {
    const v = CONFIG.visualEnhancements;
    container.innerHTML = '';
    // Toggling labels changes the button DOM, so applySettings compares against this to decide on a rebuild.
    container.dataset.originalLabels = String(v.showLabels);
    const grid = document.createElement('div');
    grid.style.paddingBottom = '20px';
    appendSpoiler(grid, t('grp_dims'), buildDimensionsSection(v));
    appendSpoiler(grid, t('grp_colors'), buildColorsSection(v));
    appendSpoiler(grid, t('grp_separator'), buildSeparatorSection(v));
    appendSpoiler(grid, t('grp_effects'), buildEffectsSection(v));
    container.appendChild(grid);
}

function haveLabelsChanged(panel) {
    const tab = panel.querySelector('.tab-0');
    return Boolean(tab && tab.dataset.originalLabels && tab.dataset.originalLabels !== String(CONFIG.visualEnhancements.showLabels));
}

/** Copies the Buttons tab into CONFIG; returns true when the panel has to be rebuilt. */
function applyButtonsTab(panel) {
    const tab = panel.querySelector('.tab-1');
    if (!tab || tab.innerHTML.trim() === '') return false;
    const draft = readButtonsDraft(tab);
    const buttons = draft.filter((item) => item.checked).map((item) => item.name);
    const colors = Object.fromEntries(draft
        .filter((item) => !SPECIAL_ITEMS.includes(item.name))
        .map((item) => [item.name, item.color]));
    const buttonsChanged = JSON.stringify(CONFIG.buttonsToMove) !== JSON.stringify(buttons);
    const colorsChanged = JSON.stringify(CONFIG.buttonSpecificColors) !== JSON.stringify(colors);
    if (buttonsChanged) CONFIG.buttonsToMove = buttons;
    if (colorsChanged) CONFIG.buttonSpecificColors = colors;
    return buttonsChanged || colorsChanged;
}

function applySystemTab(panel) {
    const tab = panel.querySelector('.tab-2');
    if (!tab) return;
    const debugMode = getInputValue(tab, '.debug-mode', 'checkbox');
    const persistConfig = getInputValue(tab, '.persist-config', 'checkbox');
    const hidePanel = getInputValue(tab, '.hide-panel', 'checkbox');
    if (debugMode !== undefined) CONFIG.debugMode = debugMode;
    if (persistConfig !== undefined) CONFIG.persistConfig = persistConfig;
    if (hidePanel !== undefined) CONFIG.visualEnhancements.hidePanel = hidePanel;
    document.body.classList.toggle('debug-mode', CONFIG.debugMode);
}

/** Commits the settings window into CONFIG, saves it and refreshes or rebuilds the panel. */
function applySettings() {
    const panel = settingsPanel?.panel;
    if (!panel) return;
    try {
        const labelsChanged = haveLabelsChanged(panel);
        const buttonsChanged = applyButtonsTab(panel);
        applySystemTab(panel);
        saveConfig();
        // Applied values become the new baseline, so closing the window must not revert them.
        settingsSnapshot = null;
        if (labelsChanged || buttonsChanged) {
            showNotification(t('msg_reload_req'), 'info');
            window.PlasticityPanelLite.reload();
            return;
        }
        addCustomStyles();
        showNotification(t('msg_applied'), 'success');
    } catch (error) {
        console.error('%c[PCMC] %c[Bottom_Dock] Error:', 'color: #ed9d3d; font-weight: bold;', 'color: white;', error);
        showNotification(t('msg_error'), 'error');
    }
}

const ICON_CLASSES_TO_STRIP = ['text-black-400-alpha', 'text-black-500-alpha', 'text-white', 'text-black-300-alpha'];
const FALLBACK_ICON_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
// Icon lookups scan the DOM and the disk synchronously, so hits are reused for the whole session.
const iconCache = new Map();
const iconFileCache = new Map();
let iconSearchDirs = null;

function getButtonLabel(button) {
    const direct = button.title || button.getAttribute('aria-label') || button.dataset.tooltip;
    if (direct) return direct;
    const textSpan = button.querySelector('.line-clamp-1.text-left');
    if (textSpan) return textSpan.textContent?.trim() || '';
    const mainSpan = button.querySelector('span[class*="gap-2"]');
    if (!mainSpan) return button.textContent?.trim() || '';
    const clone = mainSpan.cloneNode(true);
    clone.querySelector('svg')?.remove();
    clone.querySelector('div[class*="min-w-5"]')?.remove();
    return clone.textContent?.trim() || '';
}

function labelMatches(label, buttonName) {
    const tt = label.toLowerCase();
    const target = buttonName.toLowerCase();
    if (tt === target || tt.startsWith(target + ' ')) return true;
    // Native Patch label differs between locales and versions.
    return buttonName === 'Patch' && (tt.includes('patch') || tt.includes('запатчите'));
}

function findIconSvgInDom(buttonName) {
    const match = Array.from(document.querySelectorAll('button'))
        .find((b) => b.querySelector('svg') && labelMatches(getButtonLabel(b), buttonName));
    if (!match) return null;
    const clone = match.querySelector('svg').cloneNode(true);
    clone.setAttribute('width', '16');
    clone.setAttribute('height', '16');
    clone.style.color = 'currentColor';
    [clone, ...clone.querySelectorAll('path, rect, circle, polygon, polyline, g')]
        .forEach((el) => el.classList && el.classList.remove(...ICON_CLASSES_TO_STRIP));
    return clone.outerHTML;
}

function listSubdirs(base) {
    try {
        return MOD_API.fs.readdirSync(base)
            .map((name) => nodePath.join(base, name))
            .filter((p) => MOD_API.fs.statSync(p).isDirectory());
    } catch (e) {
        return [];
    }
}

/** Icon folders to search: mod folder, version folder, mods root and every Mods_* subfolder. Built once. */
function getIconSearchDirs() {
    if (iconSearchDirs) return iconSearchDirs;
    const bases = MOD_DIR ? [MOD_DIR, nodePath.join(MOD_DIR, '..')] : [];
    const modsRoot = MOD_API.env && MOD_API.env.mods;
    if (modsRoot) {
        bases.push(modsRoot);
        listSubdirs(modsRoot)
            .filter((p) => nodePath.basename(p).startsWith('Mods_'))
            .forEach((versionDir) => bases.push(versionDir, ...listSubdirs(versionDir)));
    }
    iconSearchDirs = bases.flatMap((b) => [nodePath.join(b, 'Icons'), nodePath.join(b, 'icons')]);
    return iconSearchDirs;
}

function findIconFile(buttonName) {
    if (iconFileCache.has(buttonName)) return iconFileCache.get(buttonName);
    let content = null;
    if (MOD_API && MOD_API.fs && nodePath) {
        const fileName = buttonName.trim().toLowerCase().replace(/\s+/g, '-') + '.svg';
        for (const dir of getIconSearchDirs()) {
            const filePath = nodePath.join(dir, fileName);
            if (!MOD_API.fs.existsSync(filePath)) continue;
            try { content = MOD_API.fs.readFileSync(filePath, 'utf-8'); break; } catch (e) { /* try next folder */ }
        }
    }
    iconFileCache.set(buttonName, content);
    return content;
}

// Rendered as a CSS mask so the icon follows the button color like a native currentColor SVG.
function svgToMaskSpan(svg) {
    let safeSvg = svg.replace(/currentColor/gi, 'black');
    if (!/xmlns=/i.test(safeSvg)) safeSvg = safeSvg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    const encoded = encodeURIComponent(safeSvg).replace(/'/g, '%27').replace(/\(/g, '%28').replace(/\)/g, '%29');
    const dataUri = 'data:image/svg+xml;charset=utf-8,' + encoded;
    return `<span class="pcmc-icon-mask" style="-webkit-mask-image: url('${dataUri}'); mask-image: url('${dataUri}');"></span>`;
}

function resolveButtonIcon(buttonName) {
    const domSvg = findIconSvgInDom(buttonName);
    if (domSvg) return { markup: domSvg, cacheable: true };
    const fileSvg = findIconFile(buttonName);
    return { markup: svgToMaskSpan(fileSvg || FALLBACK_ICON_SVG), cacheable: Boolean(fileSvg) };
}

/**
 * Returns icon markup for a command button: a clone of the native SVG when one is in the DOM,
 * otherwise a mask from an icon file, otherwise a fallback glyph. Cached per button name.
 */
function getButtonIconSvg(buttonName) {
    if (iconCache.has(buttonName)) return iconCache.get(buttonName);
    const { markup, cacheable } = resolveButtonIcon(buttonName);
    // A fallback is not cached: native buttons may simply not be rendered yet.
    if (cacheable) iconCache.set(buttonName, markup);
    return markup;
}

const DEFAULT_BUTTON_COLOR = { enabled: false, color: '#ffffff' };

const normalizeButtonColor = (c) => (c && isHexColor(c.color))
    ? { enabled: c.enabled === true, color: c.color }
    : { ...DEFAULT_BUTTON_COLOR };

/**
 * Builds the Buttons tab state from CONFIG: configured items first, then the remaining mapped commands.
 * Only commands from BUTTON_COMMAND_MAP are offered; scanning the DOM used to pick up service buttons.
 */
function buildButtonsDraft() {
    const selected = CONFIG.buttonsToMove;
    const rest = Object.keys(BUTTON_COMMAND_MAP).filter((name) => !selected.includes(name));
    return [...selected, ...rest].map((name) => ({
        name,
        checked: SPECIAL_ITEMS.includes(name) || selected.includes(name),
        color: normalizeButtonColor(CONFIG.buttonSpecificColors[name]),
    }));
}

/** Reads the unsaved Buttons tab state (order, checkboxes, colors) back from the DOM. */
function readButtonsDraft(container) {
    return Array.from(container.querySelectorAll('.reorder-item')).map((item) => {
        const name = item.dataset.buttonName;
        const checkbox = item.querySelector('.button-checkbox');
        const trigger = item.querySelector('.color-trigger');
        return {
            name,
            checked: SPECIAL_ITEMS.includes(name) || Boolean(checkbox && checkbox.checked),
            color: normalizeButtonColor(trigger && { enabled: trigger.dataset.enabled === 'true', color: trigger.dataset.color }),
        };
    });
}

// Adding a separator or gap re-renders the tab from its current DOM state, not from CONFIG,
// so unsaved order and checkboxes survive and CONFIG changes only on Apply.
function appendDraftItem(container, name) {
    const draft = readButtonsDraft(container);
    draft.push({ name, checked: true, color: { ...DEFAULT_BUTTON_COLOR } });
    addButtonsSettingsContent(container, draft);
}

const ITEM_BACKGROUNDS = { '---': 'rgba(255,255,255,0.05)', '===': 'rgba(0,0,0,0.3)' };
const DEFAULT_ITEM_BG = 'rgb(var(--neutral-900) / var(--pcmc-neutral-900-opacity, 1))';
const getSpecialItemLabel = (name) => (name === '---' ? t('lbl_separator') : t('lbl_gap'));

function renderColorIndicator(safeName, color) {
    const fill = color.enabled ? color.color : 'transparent';
    const border = color.enabled ? color.color : 'rgb(var(--neutral-500))';
    return `
        <div class="color-trigger" data-btn-name="${safeName}" data-enabled="${color.enabled}" data-color="${color.color}"
             title="${escapeHtml(t('title_custom_color'))}"
             style="width: 18px; height: 18px; min-width: 18px; border-radius: 50%; border: 2px solid ${border}; background: ${fill}; cursor: pointer; transition: 0.2s; position: relative; z-index: 10; pointer-events: auto;">
        </div>`;
}

function renderItemControls(item, safeName, icons) {
    if (SPECIAL_ITEMS.includes(item.name)) {
        return `<button class="delete-item-btn pcmc-icon-btn" style="color:#ef4444; padding:2px;">${icons.cross}</button>`;
    }
    return renderColorIndicator(safeName, item.color) + `
        <label class="pcmc-switch pcmc-switch-sm">
            <input type="checkbox" value="${safeName}" ${item.checked ? 'checked' : ''} class="button-checkbox">
            <span class="pcmc-switch-slider"></span>
        </label>`;
}

function renderReorderItem(item, index, icons) {
    const isSpecial = SPECIAL_ITEMS.includes(item.name);
    const safeName = escapeHtml(item.name);
    const uniqueId = isSpecial ? `${item.name === '---' ? 'sep' : 'gap'}-${index}` : safeName;
    const displayName = isSpecial ? escapeHtml(getSpecialItemLabel(item.name)) : safeName;
    const textColor = (item.checked || isSpecial) ? 'rgb(var(--neutral-50))' : 'rgb(var(--neutral-400))';
    const icon = isSpecial ? '' : `<span class="reorder-item-icon" style="display: flex; align-items: center; justify-content: center; width: 16px; height: 16px; margin-right: 8px; color: ${textColor};">${getButtonIconSvg(item.name)}</span>`;
    return `
        <div class="reorder-item ${isSpecial ? 'special-item' : ''}" draggable="true" data-button-name="${safeName}" data-unique-id="${uniqueId}" style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 12px; margin-bottom: 4px; border-radius: 6px; background: ${ITEM_BACKGROUNDS[item.name] || DEFAULT_ITEM_BG}; border: 1px solid rgb(var(--neutral-700)); cursor: grab; transition: all 0.2s ease;">
            <div style="display: flex; align-items: center; flex-grow: 1;">
                ${icon}
                <span class="reorder-item-text" style="color: ${textColor}; font-size: 12px; font-weight: 500; pointer-events: none;">${displayName}</span>
            </div>
            <div style="display: flex; align-items: center; gap: 10px;">
                ${renderItemControls(item, safeName, icons)}
                <span style="color: rgb(var(--neutral-500)); cursor: grab; display: flex; align-items: center; justify-content: center; width: 16px; height: 16px;">${icons.drag}</span>
            </div>
        </div>`;
}

function buttonsTabTemplate(itemsHTML) {
    return `
        <div class="settings-section">
            <h4 style="margin: 0 0 10px 0; color: rgb(var(--neutral-200)); font-size: 13px; font-weight: 600;">${escapeHtml(t('grp_manage'))}</h4>
            <div class="buttons-grid" style="display: flex; flex-direction: column; max-height: 300px; overflow-y: auto; padding-right: 5px;">${itemsHTML}</div>
            <div style="margin-top: 10px; display: flex; gap: 8px;">
                <button class="add-separator-btn pcmc-btn" style="flex: 1; border-style: dashed; background: rgba(255,255,255,0.05);">+ ${escapeHtml(t('lbl_separator'))}</button>
                <button class="add-gap-btn pcmc-btn" style="flex: 1; border-style: dashed; border-color: rgb(var(--accent-500)); color: rgb(var(--accent-300)); background: rgba(255,255,255,0.05);">${escapeHtml(t('btn_add_gap'))}</button>
            </div>
            <div style="margin-top: 5px; display: flex; gap: 8px;">
                <button class="select-all-buttons pcmc-btn" style="flex: 1; background: transparent;">${escapeHtml(t('btn_sel_all'))}</button>
                <button class="deselect-all-buttons pcmc-btn" style="flex: 1; background: transparent;">${escapeHtml(t('btn_desel_all'))}</button>
            </div>
        </div>`;
}

function setItemHighlight(checkbox) {
    const item = checkbox.closest('.reorder-item');
    const color = checkbox.checked ? 'rgb(var(--neutral-50))' : 'rgb(var(--neutral-400))';
    item.style.borderColor = checkbox.checked ? 'rgb(var(--accent-600))' : 'rgb(var(--neutral-700))';
    item.querySelectorAll('.reorder-item-text, .reorder-item-icon').forEach((el) => { el.style.color = color; });
}

function bindButtonsTabActions(container) {
    const grid = container.querySelector('.buttons-grid');
    container.querySelector('.add-separator-btn').addEventListener('click', () => appendDraftItem(container, '---'));
    container.querySelector('.add-gap-btn').addEventListener('click', () => appendDraftItem(container, '==='));
    grid.addEventListener('click', (e) => {
        const deleteBtn = e.target.closest('.delete-item-btn');
        if (deleteBtn) deleteBtn.closest('.reorder-item').remove();
    });
    const checkboxes = Array.from(grid.querySelectorAll('.button-checkbox'));
    checkboxes.forEach((cb) => {
        setItemHighlight(cb);
        cb.addEventListener('change', () => setItemHighlight(cb));
    });
    const setAll = (on) => checkboxes.forEach((cb) => { cb.checked = on; setItemHighlight(cb); });
    container.querySelector('.select-all-buttons').addEventListener('click', () => setAll(true));
    container.querySelector('.deselect-all-buttons').addEventListener('click', () => setAll(false));
}

function getDragAfterElement(grid, y) {
    const candidates = Array.from(grid.querySelectorAll('.reorder-item:not(.dragging)'));
    return candidates.reduce((closest, child) => {
        const box = child.getBoundingClientRect();
        const offset = y - box.top - box.height / 2;
        return (offset < 0 && offset > closest.offset) ? { offset, element: child } : closest;
    }, { offset: Number.NEGATIVE_INFINITY }).element;
}

function bindReorderDrag(grid) {
    const setDragging = (e, on) => {
        const item = e.target.closest && e.target.closest('.reorder-item');
        if (!item) return;
        item.classList.toggle('dragging', on);
        item.style.opacity = on ? '0.5' : '1';
    };
    grid.addEventListener('dragstart', (e) => setDragging(e, true));
    grid.addEventListener('dragend', (e) => setDragging(e, false));
    grid.addEventListener('dragover', (e) => {
        e.preventDefault();
        const dragged = grid.querySelector('.reorder-item.dragging');
        if (!dragged) return;
        const after = getDragAfterElement(grid, e.clientY);
        if (after) grid.insertBefore(dragged, after);
        else grid.appendChild(dragged);
    });
}

function createColorPopup(isEnabled, color) {
    const popup = document.createElement('div');
    popup.className = 'custom-color-popup pcmc-window';
    Object.assign(popup.style, { position: 'fixed', zIndex: 160000, padding: '10px', display: 'flex', gap: '8px', alignItems: 'center', flexDirection: 'row' });
    popup.innerHTML = `
        <label class="pcmc-switch pcmc-switch-sm" title="${escapeHtml(t('title_enable_color'))}">
            <input type="checkbox" class="popup-enable" ${isEnabled ? 'checked' : ''}>
            <span class="pcmc-switch-slider"></span>
        </label>
        <input type="color" class="popup-color" value="${color}" list="te-colors"
               style="${isEnabled ? '' : 'opacity: 0.5; pointer-events: none;'} width: 24px; height: 24px; border: none; padding: 0; background: none; cursor: pointer;">`;
    return popup;
}

function syncTriggerWithPopup(trigger, enabledInput, colorInput) {
    const on = enabledInput.checked;
    colorInput.style.opacity = on ? '1' : '0.5';
    colorInput.style.pointerEvents = on ? 'auto' : 'none';
    trigger.dataset.enabled = String(on);
    trigger.dataset.color = colorInput.value;
    trigger.style.background = on ? colorInput.value : 'transparent';
    trigger.style.borderColor = on ? colorInput.value : 'rgb(var(--neutral-500))';
}

// Registered on the next tick so the click that opened the popup does not immediately close it.
function closePopupOnOutsideClick(popup, trigger) {
    setTimeout(() => {
        const onDown = (e) => {
            if (popup.contains(e.target) || trigger.contains(e.target)) return;
            popup.remove();
            document.removeEventListener('mousedown', onDown);
        };
        document.addEventListener('mousedown', onDown);
    }, 50);
}

/** Small popup next to a color dot: enable switch + native color input with the shared palette. */
function openColorPopup(trigger) {
    document.querySelector('.custom-color-popup')?.remove();
    const color = isHexColor(trigger.dataset.color) ? trigger.dataset.color : '#ffffff';
    const popup = createColorPopup(trigger.dataset.enabled === 'true', color);
    const rect = trigger.getBoundingClientRect();
    popup.style.top = `${rect.bottom + 5}px`;
    popup.style.left = `${rect.left - 80}px`;
    document.body.appendChild(popup);
    const enabledInput = popup.querySelector('.popup-enable');
    const colorInput = popup.querySelector('.popup-color');
    const sync = () => syncTriggerWithPopup(trigger, enabledInput, colorInput);
    enabledInput.addEventListener('change', sync);
    colorInput.addEventListener('input', sync);
    closePopupOnOutsideClick(popup, trigger);
}

function bindColorTriggers(container) {
    container.querySelectorAll('.color-trigger').forEach((trigger) => {
        trigger.addEventListener('mousedown', (e) => e.stopPropagation());
        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();
            openColorPopup(trigger);
        });
    });
}

/** Renders the Buttons tab from a draft (CONFIG by default): order, visibility and per-button colors. */
function addButtonsSettingsContent(container, draft = buildButtonsDraft()) {
    const icons = { cross: getIcon('cross', '', FALLBACK_CROSS_SVG), drag: getIcon('menu', '', FALLBACK_MENU_SVG) };
    container.innerHTML = buttonsTabTemplate(draft.map((item, index) => renderReorderItem(item, index, icons)).join(''));
    bindButtonsTabActions(container);
    bindReorderDrag(container.querySelector('.buttons-grid'));
    bindColorTriggers(container);
}

const SETTING_CARD_STYLE = 'background: rgb(var(--neutral-900) / var(--pcmc-neutral-900-opacity, 1)); border: 1px solid rgb(var(--neutral-700));';

function systemToggleTemplate(cls, title, desc, checked) {
    return `
        <div class="setting-item" style="display: flex; align-items: center; justify-content: space-between; ${SETTING_CARD_STYLE} padding: 12px; border-radius: 6px; margin-bottom: 8px;">
            <div>
                <span style="display: block; font-size: 13px; color: rgb(var(--neutral-50)); font-weight: 500;">${escapeHtml(title)}</span>
                <span style="font-size: 11px; color: rgb(var(--neutral-400));">${escapeHtml(desc)}</span>
            </div>
            <label class="pcmc-switch pcmc-switch-sm">
                <input type="checkbox" ${checked ? 'checked' : ''} class="${cls}">
                <span class="pcmc-switch-slider"></span>
            </label>
        </div>`;
}

function systemTabTemplate() {
    return `
        <div class="settings-section">
            <h4 style="margin: 0 0 16px 0; color: rgb(var(--accent-600)); font-size: 14px; font-weight: 600;">${escapeHtml(t('grp_sys'))}</h4>
            ${systemToggleTemplate('debug-mode', t('lbl_debug'), t('desc_debug'), CONFIG.debugMode)}
            ${systemToggleTemplate('persist-config', t('lbl_persist'), t('desc_persist'), CONFIG.persistConfig)}
            ${systemToggleTemplate('hide-panel', t('lbl_hide_panel'), t('desc_hide_panel'), CONFIG.visualEnhancements.hidePanel)}
            <div class="setting-item" style="margin-top: 24px; padding: 16px; ${SETTING_CARD_STYLE} border-radius: 8px;">
                <h5 style="margin: 0 0 12px 0; color: rgb(var(--neutral-300)); font-size: 13px;">${escapeHtml(t('grp_pos'))}</h5>
                <button class="reset-panel-position pcmc-btn" style="width: 100%; justify-content: center;">${escapeHtml(t('btn_reset_pos'))}</button>
            </div>
            <div class="setting-item" style="margin-top: 16px; padding: 16px; ${SETTING_CARD_STYLE} border-radius: 8px;">
                <h5 style="margin: 0 0 12px 0; color: rgb(var(--neutral-300)); font-size: 13px;">${escapeHtml(t('grp_backup'))}</h5>
                <div style="display: flex; gap: 8px;">
                    <button class="export-settings-btn pcmc-btn" style="flex: 1; justify-content: center;">${escapeHtml(t('btn_export'))}</button>
                    <button class="import-settings-btn pcmc-btn" style="flex: 1; justify-content: center;">${escapeHtml(t('btn_import'))}</button>
                    <input type="file" class="import-file-input" style="display: none;" accept=".json,application/json">
                </div>
            </div>
        </div>`;
}

function resetPanelPosition() {
    storageSet(STORAGE_KEYS.position, {});
    localStorage.removeItem(STORAGE_KEYS.position.ls);
    resetPanelPositionStyle();
    showNotification(t('msg_pos_reset'), 'info');
    setTimeout(() => window.PlasticityPanelLite.reload(), 500);
}

// Hiding also hides the settings button, so the user is warned how to get the panel back.
function confirmHidePanel(hideInput) {
    if (!hideInput.checked) return;
    const cancel = () => { hideInput.checked = false; };
    if (!window.PCMC_UI || !window.PCMC_UI.showDialog) {
        if (!confirm(t('msg_hide_warning'))) cancel();
        return;
    }
    window.PCMC_UI.showDialog(t('settings_title'), t('msg_hide_warning'), [
        { label: t('lbl_hide'), primary: true, danger: true, action: () => {} },
        { label: t('btn_cancel'), action: cancel },
    ]);
}

function exportSettings() {
    const data = { ...getSerializableConfig(), panelPosition: CONFIG.panelPosition };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'plasticity_bottom_panel_lite_config.json';
    link.click();
    URL.revokeObjectURL(url);
    showNotification(t('msg_exported'), 'success');
}

function importSettingsText(text) {
    try {
        // Shared configs are untrusted input: keep only known keys with valid values.
        const imported = sanitizeConfig(JSON.parse(text));
        applyConfig(imported);
        saveConfig();
        if (imported.panelPosition) savePanelPosition(imported.panelPosition);
        showNotification(t('msg_imported'), 'success');
        setTimeout(() => window.PlasticityPanelLite.reload(), 500);
    } catch (err) {
        showNotification(t('msg_json_err'), 'error');
        console.error('%c[PCMC] %c[Bottom_Dock] Import failed:', 'color: #ed9d3d; font-weight: bold;', 'color: white;', err);
    }
}

function bindImport(container) {
    const input = container.querySelector('.import-file-input');
    container.querySelector('.import-settings-btn').addEventListener('click', () => input.click());
    input.addEventListener('change', () => {
        const file = input.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            importSettingsText(e.target.result);
            input.value = '';
        };
        reader.readAsText(file);
    });
}

/** Renders the System tab: debug/persist/hide switches, position reset, export and import. */
function addSystemSettingsContent(container) {
    container.innerHTML = systemTabTemplate();
    container.querySelector('.reset-panel-position').addEventListener('click', resetPanelPosition);
    const hideInput = container.querySelector('.hide-panel');
    hideInput.addEventListener('change', () => confirmHidePanel(hideInput));
    container.querySelector('.export-settings-btn').addEventListener('click', exportSettings);
    bindImport(container);
}

function createSettingsHeader() {
    const header = document.createElement('div');
    header.className = 'pcmc-window-header';
    header.style.cssText = 'padding: 10px 15px 0 15px; align-items: flex-end;';
    const tabsSlot = document.createElement('div');
    tabsSlot.style.cssText = 'flex-grow: 1; margin-bottom: 0; display: flex; align-items: center; gap: 15px;';
    const titleSpan = document.createElement('span');
    titleSpan.style.cssText = 'font-weight:bold; font-size:13px; margin-bottom: 8px; margin-right: 15px; color: rgb(var(--neutral-400));';
    titleSpan.textContent = t('settings_title');
    const closeBtn = document.createElement('button');
    closeBtn.className = 'pcmc-icon-btn';
    closeBtn.style.cssText = 'margin-bottom: 6px; z-index: 1; font-size: 16px;';
    closeBtn.innerHTML = getIcon('cross', MOD_DIR, FALLBACK_CROSS_SVG);
    closeBtn.onclick = (e) => { e.stopPropagation(); toggleSettingsPanel(); };
    header.append(tabsSlot, titleSpan, closeBtn);
    return { header, tabsSlot };
}

const createTabPane = (index) => (pane) => {
    pane.classList.add(`tab-${index}`, 'pcmc-scroll-area');
    pane.style.padding = '15px';
};

// PCMC_UI.createTabs renders header and body together; the header is moved into the window title bar.
function mountSettingsTabs(content, tabsSlot) {
    if (!window.PCMC_UI || !window.PCMC_UI.createTabs) return;
    const tabsEl = window.PCMC_UI.createTabs([t('tab_visual'), t('tab_buttons'), t('tab_system')]
        .map((label, index) => ({ label, content: createTabPane(index) })));
    Object.assign(tabsEl.style, { flexGrow: '1', minHeight: '0', border: 'none', borderRadius: '0', background: 'transparent' });
    const tabsHeader = tabsEl.querySelector('.pcmc-tabs-header');
    if (tabsHeader) {
        Object.assign(tabsHeader.style, { marginBottom: '0', borderBottom: 'none', background: 'transparent' });
        tabsSlot.appendChild(tabsHeader);
    }
    const bodyEl = tabsEl.querySelector('.pcmc-tabs-body');
    if (bodyEl) Object.assign(bodyEl.style, { flexGrow: '1', minHeight: '0', display: 'flex', flexDirection: 'column' });
    content.appendChild(tabsEl);
}

function confirmResetSettings() {
    if (!window.PCMC_UI || !window.PCMC_UI.showDialog) {
        if (confirm(t('msg_reset_confirm'))) resetSettings();
        return;
    }
    window.PCMC_UI.showDialog(t('settings_title'), t('msg_reset_confirm'), [
        { label: t('btn_yes'), primary: true, danger: true, action: () => resetSettings() },
        { label: t('btn_cancel') },
    ]);
}

function createSettingsFooter() {
    const footer = document.createElement('div');
    footer.className = 'pcmc-window-footer';
    const btnReset = document.createElement('button');
    btnReset.className = 'pcmc-btn';
    btnReset.textContent = t('btn_reset');
    btnReset.onclick = (e) => { e.stopPropagation(); confirmResetSettings(); };
    const btnApply = document.createElement('button');
    btnApply.className = 'pcmc-btn pcmc-btn-primary';
    btnApply.textContent = t('btn_apply');
    btnApply.onclick = (e) => {
        e.stopPropagation();
        applySettings();
        if (isSettingsOpen) toggleSettingsPanel();
    };
    footer.append(btnReset, btnApply);
    return footer;
}

/** Builds the (hidden) settings window and attaches it to the document. */
function createSettingsPanel() {
    if (settingsPanel) settingsPanel.panel.remove();
    const panel = document.createElement('div');
    panel.className = 'pcmc-window';
    panel.dataset.panelId = CONFIG.uniquePanelId;
    Object.assign(panel.style, { width: CONFIG.settingsPanel.width, maxHeight: CONFIG.settingsPanel.maxHeight, display: 'none', flexDirection: 'column' });
    const { header, tabsSlot } = createSettingsHeader();
    const content = document.createElement('div');
    content.style.cssText = 'display: flex; flex-direction: column; flex-grow: 1; min-height: 0;';
    mountSettingsTabs(content, tabsSlot);
    panel.append(header, content, createSettingsFooter());
    document.body.appendChild(panel);
    if (window.PCMC_UI && window.PCMC_UI.makeDraggable) window.PCMC_UI.makeDraggable(panel, header);
    panel.addEventListener('click', (e) => e.stopPropagation());
    return settingsPanel = { panel };
}

// Native position classes differ between Plasticity builds (26.1 sits lower than 26.2), while these
// explicit values look right in both; startup and Reset Position use them so the two never disagree.
const DEFAULT_PANEL_POSITION = { left: '50%', top: 'auto', bottom: '1rem', transform: 'translateX(-50%)' };

/** Returns the bottom panel to the default centered position. */
function resetPanelPositionStyle() {
    CONFIG.panelPosition = null;
    const targetPanel = findTargetPanel();
    if (targetPanel) Object.assign(targetPanel.style, DEFAULT_PANEL_POSITION);
}

/** Clears stored settings and restores defaults in memory (previously they stayed until restart). */
function resetSettings() {
    if (CONFIG.debugMode) console.log('%c[PCMC] %c[Bottom_Dock] Resetting settings...', 'color: #ed9d3d; font-weight: bold;', 'color: white;');
    storageSet(STORAGE_KEYS.config, {});
    storageSet(STORAGE_KEYS.position, {});
    localStorage.removeItem(STORAGE_KEYS.config.ls);
    localStorage.removeItem(STORAGE_KEYS.position.ls);
    restoreSnapshot(DEFAULT_SNAPSHOT);
    resetPanelPositionStyle();
    settingsSnapshot = null;
    showNotification(t('msg_reset_done'), 'info');
    if (isSettingsOpen) toggleSettingsPanel();
    setTimeout(() => window.PlasticityPanelLite.reload(), 500);
}

const COLOR_PALETTE = [
    '#ef4444', '#b91c1c', '#f97316', '#c2410c', '#ed593d',
    '#facc15', '#a16207', '#eab308', '#84cc16', '#15803d', '#22c55e', '#10b981', '#3ded7d',
    '#14b8a6', '#0f766e', '#06b6d4', '#0ea5e9', '#3b82f6', '#1d4ed8', '#3dc5ed',
    '#6366f1', '#4338ca', '#8b5cf6', '#7c3aed', '#a855f7',
    '#d946ef', '#a21caf', '#ec4899', '#be123c',
    '#ffffff', '#fafafa', '#f5f5f5', '#eeeeee', '#e5e5e5', 
    '#dcdcdc', '#d2d2d2', '#cccccc', '#999999', '#666666', 
    '#444444', '#262626', '#1e1e1e', '#171717', '#0f0f0f', '#000000'
];

function injectGlobalPalette() {
    if (document.getElementById('te-colors')) return;
    const dl = document.createElement('datalist');
    dl.id = 'te-colors';
    COLOR_PALETTE.forEach(c => {
        const op = document.createElement('option');
        op.value = c;
        dl.appendChild(op);
    });
    document.body.appendChild(dl);
}

// Theme colors honor the PCMC theme variables; custom colors replace them only when overridden.
function resolveColor(override, customObj, themeValue) {
    if (!override) return themeValue;
    const { color, opacity } = customObj;
    if (isHexColor(color)) {
        const hex = color.length === 4 ? color.slice(1).split('').map((c) => c + c).join('') : color.slice(1);
        const n = parseInt(hex, 16);
        return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${opacity})`;
    }
    // Non-hex values (rgb(var(...)), named colors) cannot be split into channels; mix with transparent instead.
    if (!(opacity < 1)) return color;
    return `color-mix(in srgb, ${color} ${Math.round(opacity * 100)}%, transparent)`;
}

function buildThemeColors(v) {
    return {
        panelBg: resolveColor(v.overridePanelColor, v.panelColor, 'rgb(var(--neutral-800-rgb, var(--neutral-800)) / var(--pcmc-neutral-800-opacity, var(--pcmc-bg-opacity, 0.95)))'),
        panelBlur: v.overridePanelColor ? '5px' : 'var(--pcmc-neutral-800-blur, var(--pcmc-blur, 10px))',
        panelBorder: v.overridePanelColor ? '1px solid rgb(var(--neutral-600))' : '1px solid rgb(var(--neutral-600-rgb, var(--neutral-600)) / var(--pcmc-neutral-600-opacity, 1))',
        btnBg: resolveColor(v.overrideNormalBtnColor, v.buttonColors.normal, 'transparent'),
        btnHoverBg: resolveColor(v.overrideNormalHoverBtnColor, v.buttonColors.normalHover, 'rgb(var(--neutral-700-rgb, var(--neutral-700)) / var(--pcmc-neutral-700-opacity, 1))'),
        icon: resolveColor(v.overrideIconColor, v.iconColor, 'rgb(var(--neutral-300))'),
    };
}

function buildRootVarsCss(v, colors) {
    return `
        :root {
            --btn-size: ${v.buttonSize}px;
            --gap-size: ${v.gapSize ?? 20}px;
            --icon-size: ${v.iconSize}px;
            --btn-radius: ${v.borderRadius}px;
            --btn-spacing: ${v.buttonSpacing}px;
            --panel-height: ${v.panelHeight}px;
            --shadow: 0 5px 15px rgba(0, 0, 0, ${v.shadowIntensity});
            --scale: ${v.hoverScale};
            --transition: all ${v.transitionDuration} cubic-bezier(0.16, 1, 0.3, 1);
            --normal-btn-bg: ${colors.btnBg};
            --normal-btn-hover-bg: ${colors.btnHoverBg};
        }`;
}

function buildOptionalRulesCss(v, colors, sel) {
    const iconRule = !v.overrideIconColor ? '' : `
        ${sel} .plasticity-custom-button:not(.plasticity-settings-button) svg,
        ${sel} .plasticity-custom-button:not(.plasticity-settings-button) .pcmc-icon-mask {
            color: ${colors.icon} !important;
            background-color: ${colors.icon} !important;
        }`;
    const hideRule = !v.hidePanel ? '' : `
        .plasticity-custom-panel-wrapper, ${sel} { display: none !important; }`;
    return iconRule + hideRule;
}

// The native wrapper becomes transparent; each run of buttons between gaps is its own "segment" island.
function buildContainerCss(v, colors, sel) {
    return `
        .plasticity-custom-panel-wrapper, ${sel} {
            background: transparent !important; box-shadow: none !important; border: none !important;
            backdrop-filter: none !important; -webkit-backdrop-filter: none !important;
            padding: 0 !important; gap: 0 !important; display: flex !important; align-items: center !important;
            height: fit-content !important; overflow: visible !important;
        }
        .plasticity-panel-segment {
            background: ${colors.panelBg} !important; padding: 4px !important;
            border-radius: ${v.borderRadius}px !important; backdrop-filter: blur(${colors.panelBlur}) !important;
            border: ${colors.panelBorder} !important; display: flex; align-items: center;
            height: fit-content !important; overflow: visible !important;
        }
        ${sel} .custom-button-container {
            position: relative; display: flex; flex-direction: column; align-items: center;
            margin: 0 var(--btn-spacing) !important; will-change: transform, opacity;
        }`;
}

function buildSeparatorCss(v, sel) {
    const custom = v.overrideSeparatorColor !== false;
    const color = custom ? (v.separatorColor || '#666666') : 'rgb(var(--neutral-600-rgb, var(--neutral-600)) / var(--pcmc-neutral-600-opacity, 1))';
    return `
        ${sel} .custom-separator-container {
            display: flex; align-items: center; justify-content: center;
            padding: 0 ${v.separatorMargin ?? 2}px !important; margin: 0 !important;
            height: var(--btn-size); box-sizing: content-box; min-width: 2px; flex-shrink: 0; flex-grow: 0;
        }
        ${sel} .custom-separator {
            width: ${v.separatorWidth ?? 1.5}px;
            height: calc(var(--btn-size) * ${(v.separatorHeight ?? 50) / 100});
            background-color: ${color};
            opacity: ${custom ? (v.separatorOpacity ?? 0.3) : 1};
            border-radius: 1px;
        }`;
}

function buildButtonCss(sel) {
    return `
        ${sel} .plasticity-custom-button {
            background-color: var(--normal-btn-bg) !important; border-radius: var(--btn-radius) !important;
            transition: var(--transition) !important; position: relative !important; z-index: 1;
            display: flex !important; align-items: center !important; justify-content: center !important;
            height: var(--btn-size) !important; width: var(--btn-size) !important; min-width: var(--btn-size) !important;
            color: inherit !important; border: none !important; padding: 0 !important;
        }
        ${sel} .plasticity-custom-button:hover {
            background-color: var(--normal-btn-hover-bg) !important; transform: scale(var(--scale)) !important;
            box-shadow: var(--shadow) !important; z-index: 2;
        }
        ${sel} .plasticity-custom-button svg { width: var(--icon-size) !important; height: var(--icon-size) !important; pointer-events: none !important; }
        ${sel} .custom-button-label { font-size: 9px; color: rgb(var(--neutral-400)); margin-top: 4px; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; width: calc(var(--btn-size) + 10px); pointer-events: none; user-select: none; }
        ${sel} .plasticity-settings-button:hover { background: transparent !important; color: rgb(var(--accent-500)) !important; transform: scale(1.1) !important; }
        ${sel} .plasticity-placeholder-button { background-color: transparent !important; border: 1px dashed rgb(var(--neutral-500)) !important; color: rgb(var(--neutral-500)) !important; }
        ${sel} .plasticity-placeholder-button:hover { border-color: rgb(var(--accent-500)) !important; color: rgb(var(--accent-500)) !important; background-color: rgba(0,0,0,0.2) !important; }
        .buttons-grid::-webkit-scrollbar { width: 6px; }
        .buttons-grid::-webkit-scrollbar-track { background: transparent; }
        .buttons-grid::-webkit-scrollbar-thumb { background-color: rgb(var(--neutral-500) / var(--pcmc-neutral-500-opacity, 1)); border-radius: 3px; }`;
}

function applyPanelVisibility(hidden) {
    const targetPanel = findTargetPanel();
    if (!targetPanel) return;
    if (hidden) targetPanel.style.setProperty('display', 'none', 'important');
    else targetPanel.style.removeProperty('display');
}

function syncTooltips(showTooltips) {
    document.querySelectorAll('.plasticity-custom-button').forEach((btn) => {
        const text = btn.getAttribute('data-tooltip');
        if (showTooltips && text) {
            btn.setAttribute('data-pcmc-title', text);
            btn.setAttribute('data-pcmc-placement', 'top');
            return;
        }
        if (showTooltips) return;
        ['data-pcmc-title', 'data-pcmc-placement', 'title'].forEach((attr) => btn.removeAttribute(attr));
    });
}

/** Regenerates the mod stylesheet from CONFIG and syncs panel visibility and tooltips. */
function addCustomStyles() {
    document.querySelectorAll('style[data-plasticity-custom-styles]').forEach((el) => el.remove());
    const v = CONFIG.visualEnhancements;
    const sel = `.${CONFIG.uniqueContainerClass}`;
    const colors = buildThemeColors(v);
    applyPanelVisibility(v.hidePanel);
    const style = document.createElement('style');
    style.setAttribute('data-plasticity-custom-styles', 'true');
    style.textContent = [
        buildRootVarsCss(v, colors),
        buildContainerCss(v, colors, sel),
        buildSeparatorCss(v, sel),
        buildButtonCss(sel),
        buildOptionalRulesCss(v, colors, sel),
    ].join('\n');
    document.head.appendChild(style);
    syncTooltips(v.showTooltips);
}

function isPanelAlive() {
    return Boolean(mountedContainer && mountedContainer.isConnected && mountedContainer.querySelector('.plasticity-custom-button'));
}

function checkPanelAlive() {
    observerFrame = 0;
    if (isDisposed || !isInitialized || isReloading || isPanelAlive()) return;
    if (CONFIG.debugMode) console.log('%c[PCMC] %c[Bottom_Dock] Panel reset by React, reloading...', 'color: #ed9d3d; font-weight: bold;', 'color: white;');
    window.PlasticityPanelLite.reload();
}

/**
 * Re-mounts the custom buttons when React re-renders the bottom panel.
 * The whole body is observed because React may replace the panel's ancestors too;
 * mutations come in bursts, so the actual check runs at most once per frame.
 */
function setupObservers() {
    if (dropdownObserver) dropdownObserver.disconnect();
    dropdownObserver = new MutationObserver(() => {
        if (!observerFrame) observerFrame = requestAnimationFrame(checkPanelAlive);
    });
    dropdownObserver.observe(document.body, { childList: true, subtree: true });
}

/** Stops this instance: observer, timers, listeners, settings window and injected styles. */
function disposeInstance() {
    isDisposed = true;
    isInitialized = false;
    clearInterval(initInterval);
    if (dropdownObserver) dropdownObserver.disconnect();
    if (observerFrame) cancelAnimationFrame(observerFrame);
    instanceAbort.abort();
    if (settingsPanel) settingsPanel.panel.remove();
    settingsPanel = null;
    isSettingsOpen = false;
    document.querySelectorAll('style[data-plasticity-custom-styles], #alt-cursor-override-lite').forEach((el) => el.remove());
}

/** Publishes window.PlasticityPanelLite for this instance (replaces an API left by an older copy). */
function setupAPI() {
    if (window.PlasticityPanelLite && window.PlasticityPanelLite.instanceId === INSTANCE_ID) return;
    window.PlasticityPanelLite = {
        instanceId: INSTANCE_ID,
        config: CONFIG,
        initialized: () => isInitialized,
        reload: function() {
            if (isDisposed) return;
            isReloading = true; isInitialized = false; retryCount = 0;
            if (settingsPanel) {
                if (isSettingsOpen) toggleSettingsPanel();
                settingsPanel.panel.remove(); settingsPanel = null;
            }
            setupPanel();
        },
        openSettings: function(tabIndex = 0) { if (!isSettingsOpen) toggleSettingsPanel(tabIndex); },
        showConfig: function() { console.log('%c[PCMC] %c[Bottom_Dock] Current config:', 'color: #ed9d3d; font-weight: bold;', 'color: white;', CONFIG); return CONFIG; },
        dispose: disposeInstance,
    };
}

function getAltCursorStyle() {
    let style = document.getElementById('alt-cursor-override-lite');
    if (!style) {
        style = document.createElement('style');
        style.id = 'alt-cursor-override-lite';
        document.head.appendChild(style);
    }
    return style;
}

function setAltCursor(targetPanel, active) {
    targetPanel.style.cursor = active ? 'move' : '';
    getAltCursorStyle().textContent = active
        ? `.${CONFIG.uniqueContainerClass} .plasticity-custom-button { cursor: move !important; }`
        : '';
}

function bindAltKeysOnce() {
    if (altKeysBound) return;
    altKeysBound = true;
    const onKey = (e) => {
        if (hoveredPanel && e.key === 'Alt') setAltCursor(hoveredPanel, e.type === 'keydown');
    };
    document.addEventListener('keydown', onKey, { signal: instanceAbort.signal });
    document.addEventListener('keyup', onKey, { signal: instanceAbort.signal });
}

/**
 * Shows a move cursor while Alt is held over the panel.
 * Bound once per panel element; previously every reload stacked another pair of listeners.
 */
function bindAltCursor(targetPanel) {
    bindAltKeysOnce();
    if (targetPanel.dataset.pcmcAltBound === INSTANCE_ID) return;
    targetPanel.dataset.pcmcAltBound = INSTANCE_ID;
    const { signal } = instanceAbort;
    targetPanel.addEventListener('mouseenter', (e) => {
        hoveredPanel = targetPanel;
        if (e.altKey) setAltCursor(targetPanel, true);
    }, { signal });
    targetPanel.addEventListener('mouseleave', () => {
        hoveredPanel = null;
        setAltCursor(targetPanel, false);
    }, { signal });
}

const MAX_SETUP_RETRIES = 20;
const SETUP_RETRY_MS = 500;

function retrySetup(what) {
    if (retryCount < MAX_SETUP_RETRIES) {
        retryCount++;
        setTimeout(setupPanel, SETUP_RETRY_MS);
        return;
    }
    console.error(`%c[PCMC] %c[Bottom_Dock] ${what} not found after max retries.`, 'color: #ed9d3d; font-weight: bold;', 'color: white;');
}

function prepareTargetPanel(targetPanel) {
    targetPanel.style.height = 'fit-content';
    targetPanel.classList.add('plasticity-custom-panel-wrapper');
    stripNativeChrome(targetPanel);
}

/** Applies the saved drag position, or the default one (see DEFAULT_PANEL_POSITION). */
function applyPanelPosition(targetPanel) {
    if (!CONFIG.panelPosition) {
        Object.assign(targetPanel.style, DEFAULT_PANEL_POSITION);
        return;
    }
    // Kept from earlier versions: the saved position is applied once the native layout has settled.
    setTimeout(() => {
        if (!CONFIG.panelPosition) return;
        if (CONFIG.debugMode) console.log('%c[PCMC] %c[Bottom_Dock] Applying saved position:', 'color: #ed9d3d; font-weight: bold;', 'color: white;', CONFIG.panelPosition);
        Object.assign(targetPanel.style, CONFIG.panelPosition, { bottom: 'auto', transform: 'none' });
    }, 500);
}

function stripAncestorsChrome(container, targetPanel) {
    for (let node = container.parentElement; node && node !== targetPanel && node !== document.body; node = node.parentElement) {
        stripNativeChrome(node, { height: 'fit-content', overflow: 'visible' });
    }
}

function mountButtons(container, targetPanel) {
    container.classList.add(CONFIG.uniqueContainerClass);
    mountedContainer = container;
    stripAncestorsChrome(container, targetPanel);
    addCustomStyles();
    addCommandButtonsToPanel(container);
    addSettingsButtonToPanel(container);
    managePlaceholderButton(container);
}

/** Mounts the custom panel into the native toolbar; retries while Plasticity is still building its UI. */
function setupPanel() {
    if (isDisposed || (isInitialized && !isReloading)) return;
    isReloading = false;
    setupAPI();
    const targetPanel = findTargetPanel();
    if (!targetPanel) return retrySetup('Target panel');
    prepareTargetPanel(targetPanel);
    applyPanelPosition(targetPanel);
    bindAltCursor(targetPanel);
    makePanelDraggable(targetPanel);
    const buttonsContainer = findButtonsContainer();
    if (!buttonsContainer) return retrySetup('Buttons container');
    mountButtons(buttonsContainer, targetPanel);
    isInitialized = true;
    retryCount = 0;
    if (CONFIG.debugMode) console.log('%c[PCMC] %c[Bottom_Dock] Panel setup complete!', 'color: #ed9d3d; font-weight: bold;', 'color: white;');
}

function initialize() {
    if (isDisposed) return;
    loadConfig();
    injectGlobalPalette(); 
    document.body.classList.toggle('debug-mode', CONFIG.debugMode);
    
    setupObservers();
    setupPanel();

    if (window.PCMC_Commands && window.PCMC_Commands.registerCustomCommand) {
        window.PCMC_Commands.registerCustomCommand('command:interface:custom-bottompanel-lite-settings', () => {
            toggleSettingsPanel();
        });
    }

    console.log('%c[PCMC] %c[Bottom_Dock] Initialized.', 'color: #ed9d3d; font-weight: bold;', 'color: white;');
}

// Plasticity can take a while to build its UI, but polling must stop if the toolbar never appears.
const INIT_POLL_MS = 200;
const INIT_MAX_ATTEMPTS = 600;
let initAttempts = 0;

const initInterval = setInterval(() => {
    initAttempts++;
    if (findTargetPanel()) {
        clearInterval(initInterval);
        setTimeout(initialize, 500);
        return;
    }
    if (initAttempts < INIT_MAX_ATTEMPTS) return;
    clearInterval(initInterval);
    console.error('%c[PCMC] %c[Bottom_Dock] Bottom toolbar not found, initialization stopped.', 'color: #ed9d3d; font-weight: bold;', 'color: white;');
}, INIT_POLL_MS);
