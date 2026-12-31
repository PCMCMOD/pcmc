
(function() {
'use strict';

const api = window.__plasticity_mods_api;
const langData = {
    "chk_remember": "Remember",
    "btn_load": "Load",
    "btn_reset": "Reset",
    "sum_adv": "Advanced",
    "btn_exp": "Export",
    "btn_imp": "Import",
    "lbl_hk": "Auto-Hotkey:",
    "ph_hk": "Press a key...",
    "log_del": "Settings deleted.",
    "log_imp": "Settings imported.",
    "lbl_unknown_group": "Unknown Group",
    "btn_save_preset": "Preset",
    "ph_preset_name": "Enter preset name:",
    "msg_preset_saved": "Preset saved!",
    "lbl_keep_visible": "Keep visible",
    "lbl_show_presets": "Preset section",
    "lbl_show_remember": "Remember section",
    "lbl_trace_logging": "Behavior logging",
    "lbl_save_mode": "Remember mode",
    "mode_selected": "Selected parameters",
    "mode_all": "All parameters",
    "ph_simulate_keys": "Simulate keys (optional):",
    "ph_keys_example": "e.g. B or Shift+T",
    "btn_cancel": "Cancel",
    "btn_save": "Save",
    "btn_confirm": "Continue",
    "msg_preset_failed": "Could not save preset. Check Command Hub storage.",
    "msg_keys_invalid": "Use a letter, digit or F1-F12, optionally with Ctrl, Alt or Shift.",
    "msg_import_failed": "Import failed. See the console for details.",
    "aria_remember_param": "Remember parameter:",
    "confirm_reset_title": "Reset command settings",
    "confirm_reset_text": "Saved values, selected parameters and the auto-hotkey of this command will be deleted.",
    "confirm_import_title": "Import settings",
    "confirm_import_text": "All current settings will be replaced by the file. A backup copy is saved first."
};

function loadTranslations() {
    if (typeof api === 'undefined' || !api) return;
    const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
    const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
    if (currentLang === 'en') return;

    const MOD_NAME = 'Persistent_settings_v2';

    try {
        const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
        if (!baseDir) return;

        const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
        const candidates = [
            api.path.join(baseDir, fileName),                                    // 1. Папка мода (приоритет)
            api.path.join(api.path.dirname(baseDir), 'localization', fileName),  // 2. Общая папка (запасной)
        ];

        for (const p of candidates) {
            if (api.fs.existsSync(p)) {
                Object.assign(langData, JSON.parse(api.fs.readFileSync(p, 'utf-8')));
                break;
            }
        }
    } catch (e) {
        console.error(`[PCMC] [${MOD_NAME}] I18N Error:`, e);
    }
}
const t = (k) => langData[k] || k;

const LS_KEY = 'plasticity_mod_settings_v2'; 
const FILE_NAME = 'persistent_settings_v2';
const LEGACY_FILE_NAME = 'persistent_settings';
const LEGACY_LS_KEY = 'plasticity_mod_settings';
const SAVE_MODE_SELECTED = 'selected';
const SAVE_MODE_ALL = 'all';  
const SETTINGS_SCHEMA_VERSION = 1;
const MOD_VERSION = '2.2.1';
const DIALOG_SELECTOR = 'command-log'; 
const CONTENT_CONTAINER_SELECTOR = 'div.flex.flex-col.gap-2';
const ACTIVE_BUTTON_SELECTOR = 'button.bg-black-600, button.bg-neutral-600, button.bg-gray-600, button.bg-neutral-700, button.bg-gray-700, button.bg-neutral-800, button.bg-gray-800, button.text-black-300-alpha, button[data-state="active"], button[data-state="on"]';
const TRACE_STORAGE_KEY = 'pcmc_persistent_settings_v2_trace';
const TRACE_ENABLED_KEY = 'pcmc_persistent_settings_v2_trace_enabled';
const TRACE_LIMIT = 250;
const behaviorTrace = loadBehaviorTrace();
let behaviorTraceEnabled = loadBehaviorTraceEnabled();
window.__PCMC_PersistentSettingsV2Trace = behaviorTrace;

function loadBehaviorTrace() {
    try {
        const stored = JSON.parse(localStorage.getItem(TRACE_STORAGE_KEY) || '[]');
        return Array.isArray(stored) ? stored.slice(-TRACE_LIMIT) : [];
    } catch (error) {
        return [];
    }
}

function loadBehaviorTraceEnabled() {
    try { return localStorage.getItem(TRACE_ENABLED_KEY) === '1'; } catch (error) { return false; }
}

function traceBehavior(eventName, details = {}) {
    if (!behaviorTraceEnabled) return;
    const entry = { time: new Date().toISOString(), event: eventName, ...details };
    behaviorTrace.push(entry);
    if (behaviorTrace.length > TRACE_LIMIT) behaviorTrace.splice(0, behaviorTrace.length - TRACE_LIMIT);
    window.__PCMC_PersistentSettingsV2Trace = behaviorTrace;
    try { localStorage.setItem(TRACE_STORAGE_KEY, JSON.stringify(behaviorTrace)); } catch (error) {}
    console.info('[PCMC] [Persistent Settings v2] [Trace]', entry);
}

function setBehaviorTraceEnabled(enabled) {
    behaviorTraceEnabled = Boolean(enabled);
    try { localStorage.setItem(TRACE_ENABLED_KEY, behaviorTraceEnabled ? '1' : '0'); } catch (error) {}
    if (behaviorTraceEnabled) traceBehavior('logging_started', { version: MOD_VERSION });
    else console.info('[PCMC] [Persistent Settings v2] [Trace] Logging stopped.');
}
window.PCMC_PersistentSettingsV2TraceControl = { setEnabled: setBehaviorTraceEnabled };

traceBehavior('module_loaded', { version: MOD_VERSION });

function getControlSnapshotValue(control) {
    if (control.type === 'input') return control.value;
    if (control.type === 'checkbox') return control.checked;
    if (control.type === 'button-group') return control.value;
    if (control.type === 'toggle-button') return control.active;
    return null;
}

function getControlChanges(previousControls, nextControls, selectedKeys) {
    const previous = new Map(previousControls.map(control => [getControlIdentity(control), control]));
    return nextControls.filter(control => {
        const key = getControlIdentity(control);
        return selectedKeys.has(key) && JSON.stringify(getControlSnapshotValue(previous.get(key) || {})) !==
            JSON.stringify(getControlSnapshotValue(control));
    }).map(control => ({
        key: getControlIdentity(control),
        before: getControlSnapshotValue(previous.get(getControlIdentity(control)) || {}),
        after: getControlSnapshotValue(control)
    }));
}

function describeParameterTarget(target) {
    const heading = findControlHeading(target);
    return {
        tag: target.tagName,
        type: target.type || null,
        name: target.name || null,
        label: heading ? headingText(heading) : null,
        value: typeof target.value === 'string' ? target.value : null,
        state: target.getAttribute('data-state')
    };
}

// Paused: Macros playback owns the dialogs (persistentSettingsAPI.stop). Disposed: a newer copy of this script took over.
let modPaused = false;
let modDisposed = false;

function isModActive() {
    return !modPaused && !modDisposed;
}

const META_KEYS = ['__schemaVersion', '__legacyMigrated'];
const FORBIDDEN_KEYS = ['__proto__', 'prototype', 'constructor'];
const SAVE_DEBOUNCE_MS = 300;
const BACKUP_DIR_NAME = '#backup';
const COMMAND_FIELD_CHECKS = {
    rememberAll: value => typeof value === 'boolean',
    rememberSettings: value => typeof value === 'boolean',
    hotkey: value => typeof value === 'string',
    presets: value => isPlainObject(value),
    selectedControlKeys: value => Array.isArray(value) && value.every(key => typeof key === 'string')
};

let legacySettingsCache = null;
let settingsCache = null;
let pendingSaveTimer = null;
let settingsWritesBlocked = false;
let uiPreferencesCache = null;

function loadLegacySettings() {
    if (legacySettingsCache) return legacySettingsCache;
    try {
        const stored = api && api.storage ? api.storage.get(LEGACY_FILE_NAME) : null;
        const data = stored || JSON.parse(localStorage.getItem(LEGACY_LS_KEY) || '{}');
        legacySettingsCache = sanitizeSettings(data).settings;
    } catch (error) { legacySettingsCache = {}; }
    return legacySettingsCache;
}

/**
 * Imports v1 commands into allControls once. The __legacyMigrated flag stops v1 data from
 * returning after a reset or an import that leaves those commands out.
 */
function mergeLegacySettings(settings) {
    if (settings.__legacyMigrated === true) return { merged: settings, changed: false };
    const merged = { ...settings, __legacyMigrated: true };
    Object.entries(loadLegacySettings()).forEach(([name, legacy]) => {
        if (META_KEYS.includes(name) || !isPlainObject(legacy)) return;
        const next = { ...(merged[name] || {}) };
        if (!Array.isArray(next.allControls)) next.allControls = legacy.controls || [];
        if (typeof next.rememberAll !== 'boolean') next.rememberAll = Boolean(legacy.rememberSettings);
        if (!Array.isArray(next.controls)) next.controls = legacy.controls || [];
        if (!Array.isArray(next.selectedControlKeys)) next.selectedControlKeys = [];
        if (typeof next.hotkey !== 'string') next.hotkey = legacy.hotkey || '';
        if (!next.presets && legacy.presets) next.presets = legacy.presets;
        merged[name] = next;
    });
    return { merged, changed: true };
}

function getStorageFilePath(name) {
    const dir = api && api.env && api.env.storage;
    return dir && api.path ? api.path.join(dir, `${name}.json`) : null;
}

/** Reads the raw settings text so that a damaged file can be backed up before anything overwrites it. */
function readStoredSettings() {
    const filePath = getStorageFilePath(FILE_NAME);
    let raw = null;
    try {
        if (filePath && api.fs) {
            if (!api.fs.existsSync(filePath)) return { data: {}, raw: null, unreadable: false };
            raw = api.fs.readFileSync(filePath, 'utf-8');
        } else if (api && api.storage) {
            return { data: api.storage.get(FILE_NAME) || {}, raw: null, unreadable: false };
        } else {
            raw = localStorage.getItem(LS_KEY);
            if (raw === null) return { data: {}, raw: null, unreadable: false };
        }
        return { data: JSON.parse(raw), raw, unreadable: false };
    } catch (error) {
        return { data: {}, raw, unreadable: true };
    }
}

function backupSettingsText(raw, reason) {
    if (typeof raw !== 'string' || !raw) return false;
    try {
        const dir = api && api.env && api.env.storage;
        if (dir && api.fs && api.path) {
            const backupDir = api.path.join(dir, BACKUP_DIR_NAME);
            if (!api.fs.existsSync(backupDir)) api.fs.mkdirSync(backupDir, { recursive: true });
            const stamp = new Date().toISOString().replace(/[:.]/g, '-');
            const fileName = `${FILE_NAME}_${stamp}.json`;
            api.fs.writeFileSync(api.path.join(backupDir, fileName), raw);
            console.warn(`[PCMC] [Persistent Settings v2] ${reason}. Backup: Mods_data/Storage/${BACKUP_DIR_NAME}/${fileName}`);
            return true;
        }
        localStorage.setItem(`${LS_KEY}_backup`, raw);
        console.warn(`[PCMC] [Persistent Settings v2] ${reason}. Backup: localStorage ${LS_KEY}_backup`);
        return true;
    } catch (error) {
        console.error('[PCMC] [Persistent Settings v2] Backup failed:', error);
        return false;
    }
}

/**
 * Loads settings once per session. Invalid entries are dropped one by one instead of discarding
 * the whole file; the original text is backed up first, and if that fails nothing is written back.
 */
function loadSettings() {
    if (settingsCache) return settingsCache;
    const stored = readStoredSettings();
    const { settings, rejected } = sanitizeSettings(stored.data);
    const damaged = stored.unreadable || rejected.length > 0;
    if (damaged) {
        const reason = stored.unreadable ? 'Settings file is not valid JSON'
            : `Dropped invalid entries: ${rejected.slice(0, 10).join(', ')}${rejected.length > 10 ? ', ...' : ''}`;
        settingsWritesBlocked = !backupSettingsText(stored.raw || JSON.stringify(stored.data), reason);
        if (settingsWritesBlocked) console.warn('[PCMC] [Persistent Settings v2] Saving is disabled for this session to keep the damaged file intact.');
    }
    const { merged, changed } = mergeLegacySettings(settings);
    settingsCache = normalizeSettings(merged);
    if (changed) scheduleSettingsWrite();
    return settingsCache;
}

/** Updates the in-memory settings at once and writes the file after a short pause. */
function saveSettings(settings) {
    if (modDisposed) return;
    settingsCache = normalizeSettings(settings);
    scheduleSettingsWrite();
}

function scheduleSettingsWrite() {
    clearTimeout(pendingSaveTimer);
    pendingSaveTimer = setTimeout(flushSettings, SAVE_DEBOUNCE_MS);
}

function flushSettings() {
    clearTimeout(pendingSaveTimer);
    pendingSaveTimer = null;
    if (!settingsCache || settingsWritesBlocked) return;
    try {
        if (api && api.storage) api.storage.set(FILE_NAME, settingsCache);
        else localStorage.setItem(LS_KEY, JSON.stringify(settingsCache));
    } catch (e) { console.error('[PCMC] Persistent Settings: Save Error', e); }
}

function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isValidControl(control) {
    if (!isPlainObject(control)) return false;
    if (control.type === 'input') return typeof control.label === 'string' && Number.isInteger(control.index) && (typeof control.value === 'string' || typeof control.value === 'number');
    if (control.type === 'checkbox') return typeof control.name === 'string' && typeof control.checked === 'boolean';
    if (control.type === 'button-group') return typeof control.groupLabel === 'string' && Number.isInteger(control.index) && (control.value === null || typeof control.value === 'string' || typeof control.value === 'number');
    if (control.type === 'toggle-button') return typeof control.label === 'string' && Number.isInteger(control.index || 0) && typeof control.active === 'boolean';
    return false;
}

/** Drops wrongly typed fields and unknown controls of one command, keeping everything else. */
function sanitizeCommand(command) {
    const clean = { ...command };
    const dropped = [];
    Object.entries(COMMAND_FIELD_CHECKS).forEach(([field, check]) => {
        if (clean[field] === undefined || check(clean[field])) return;
        delete clean[field];
        dropped.push(field);
    });
    ['controls', 'allControls'].forEach(field => {
        if (clean[field] === undefined) return;
        if (!Array.isArray(clean[field])) { delete clean[field]; dropped.push(field); return; }
        const valid = clean[field].filter(isValidControl);
        if (valid.length !== clean[field].length) dropped.push(`${field}[${clean[field].length - valid.length}]`);
        clean[field] = valid;
    });
    return { clean, dropped };
}

/**
 * Validates settings per command. Returns the usable part and a list of rejected entries.
 * @returns {{settings: object, rejected: string[]}}
 */
function sanitizeSettings(data) {
    if (!isPlainObject(data)) return { settings: {}, rejected: ['<root>'] };
    const settings = {};
    const rejected = [];
    if (data.__schemaVersion !== undefined && data.__schemaVersion !== SETTINGS_SCHEMA_VERSION) rejected.push('__schemaVersion');
    if (data.__legacyMigrated === true) settings.__legacyMigrated = true;
    Object.entries(data).forEach(([name, command]) => {
        if (META_KEYS.includes(name)) return;
        if (FORBIDDEN_KEYS.includes(name) || name.startsWith('__') || !isPlainObject(command)) { rejected.push(name); return; }
        const { clean, dropped } = sanitizeCommand(command);
        dropped.forEach(item => rejected.push(`${name}.${item}`));
        settings[name] = clean;
    });
    return { settings, rejected };
}

function normalizeImportedSettings(settings) {
    const normalized = { ...settings, __legacyMigrated: true };
    Object.entries(normalized).forEach(([name, command]) => {
        if (META_KEYS.includes(name) || !command || Array.isArray(command.selectedControlKeys)) return;
        normalized[name] = {
            ...command, selectedControlKeys: [], allControls: command.allControls || command.controls || [],
            rememberAll: command.rememberAll ?? Boolean(command.rememberSettings)
        };
    });
    return normalized;
}

function normalizeSettings(settings) {
    return { ...settings, __schemaVersion: SETTINGS_SCHEMA_VERSION };
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

const UI_PREFERENCES_KEY = 'persistent_settings_v2_ui';
const DEFAULT_UI_PREFERENCES = { showPresets: true, showRemember: true, saveMode: SAVE_MODE_SELECTED };
const PRESET_INTENT_TTL_MS = 5000;

/** Returns a copy of the cached UI preferences; the file is read once per session. */
function loadUiPreferences() {
    if (uiPreferencesCache) return { ...uiPreferencesCache };
    try {
        const stored = api && api.storage ? api.storage.get(UI_PREFERENCES_KEY) : null;
        const parsed = stored || JSON.parse(localStorage.getItem(UI_PREFERENCES_KEY) || '{}');
        uiPreferencesCache = {
            showPresets: typeof parsed.showPresets === 'boolean' ? parsed.showPresets : DEFAULT_UI_PREFERENCES.showPresets,
            showRemember: typeof parsed.showRemember === 'boolean' ? parsed.showRemember : DEFAULT_UI_PREFERENCES.showRemember,
            saveMode: parsed.saveMode === SAVE_MODE_ALL ? SAVE_MODE_ALL : SAVE_MODE_SELECTED
        };
    } catch (e) { uiPreferencesCache = { ...DEFAULT_UI_PREFERENCES }; }
    return { ...uiPreferencesCache };
}

function saveUiPreferences(preferences) {
    uiPreferencesCache = { ...preferences };
    try {
        if (api && api.storage) api.storage.set(UI_PREFERENCES_KEY, uiPreferencesCache);
        else localStorage.setItem(UI_PREFERENCES_KEY, JSON.stringify(uiPreferencesCache));
    } catch (e) { console.error('[PCMC] Persistent Settings: UI preference save error', e); }
}

function getCommandNameFromTag(tagName) {
    if (!tagName || !tagName.endsWith('-DIALOG')) return null;
    let base = tagName.replace(/-\d+/g, '').replace(/-DIALOG$/i, '').replace(/-/g, '').toUpperCase();
    if (window.PCMC_Commands && typeof window.PCMC_Commands.commandToKey === 'function') {
        return window.PCMC_Commands.commandToKey(base);
    }
    return base;
}

function simulateAction(element, eventName = 'click') {
    if (eventName === 'click' && (element.tagName === 'BUTTON' || element.tagName === 'INPUT')) { element.click(); return; }
    const event = new Event(eventName, { bubbles: true, cancelable: true });
    element.dispatchEvent(event);
    if (element.tagName === 'INPUT' && (eventName === 'input' || eventName === 'change')) {
        const changeEvent = new Event('change', { bubbles: true, cancelable: true });
        element.dispatchEvent(changeEvent);
    }
}

const HOTKEY_KEY_PATTERN = /^(?:[A-Z]|[0-9]|F(?:[1-9]|1[0-2]))$/;
const HOTKEY_MODIFIERS = ['ctrl', 'alt', 'shift'];

/**
 * Parses "Ctrl+Shift+B" into KeyboardEvent options. Only letters, digits and F1-F12 with
 * Ctrl/Alt/Shift are allowed, so a stored preset cannot press Delete, Enter, Escape and the like.
 * @returns {object|null}
 */
function parseHotkey(hotkeyString) {
    if (typeof hotkeyString !== 'string' || !hotkeyString.trim()) return null;
    const parts = hotkeyString.split('+').map(part => part.trim()).filter(Boolean);
    const rawKey = parts.pop() || '';
    const key = rawKey.toUpperCase();
    const modifiers = parts.map(part => part.toLowerCase());
    if (!HOTKEY_KEY_PATTERN.test(key) || !modifiers.every(part => HOTKEY_MODIFIERS.includes(part))) return null;
    const code = /^[A-Z]$/.test(key) ? `Key${key}` : (/^[0-9]$/.test(key) ? `Digit${key}` : key);
    return {
        key: rawKey, code, bubbles: true, cancelable: true,
        ctrlKey: modifiers.includes('ctrl'), altKey: modifiers.includes('alt'), shiftKey: modifiers.includes('shift')
    };
}

function simulateHotkey(hotkeyString) {
    if (!isModActive()) return;
    const options = parseHotkey(hotkeyString);
    if (!options) {
        console.warn(`[PCMC] [Persistent Settings v2] Ignored unsupported hotkey: ${String(hotkeyString).slice(0, 40)}`);
        return;
    }
    if (behaviorTraceEnabled) console.log(`%c[PCMC] %cPersistent Settings: Simulating hotkey press: ${hotkeyString}`, 'color: #ed593d; font-weight: bold;', 'color: white');
    document.body.dispatchEvent(new KeyboardEvent('keydown', options));
    setTimeout(() => document.body.dispatchEvent(new KeyboardEvent('keyup', options)), 50);
}



/**
 * Remembers the last active button of each button group. Plasticity can render a group with no
 * active button after a click, so extractCurrentControls falls back to this observed value.
 * Checkboxes and toggles are read from the DOM directly and need no tracking.
 */
function trackControls(dialogContent) {
    const dialogEl = dialogContent.closest(DIALOG_SELECTOR);
    const trackedStates = dialogEl ? (dialogEl.trackedStates || {}) : {};
    if (dialogEl) dialogEl.trackedStates = trackedStates;
    if (dialogEl && dialogEl.pcmcControlObserver) dialogEl.pcmcControlObserver.disconnect();
    bindButtonGroupTracking(dialogContent, trackedStates);
    let frame = 0;
    const btnObserver = new MutationObserver(() => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
            frame = 0;
            if (dialogContent.isConnected) bindButtonGroupTracking(dialogContent, trackedStates);
        });
    });
    btnObserver.observe(dialogContent, { childList: true, subtree: true });
    if (dialogEl) dialogEl.pcmcControlObserver = btnObserver;
}

function bindButtonGroupTracking(dialogContent, trackedStates) {
    const groupLabelCounts = {};
    dialogContent.querySelectorAll('.flex.bg-black-50-alpha').forEach(groupEl => {
        if (!groupEl.querySelector('button')) return;
        const groupLabelEl = findParameterHeading(groupEl.closest('div.flex.flex-col'));
        const groupLabel = groupLabelEl ? headingText(groupLabelEl) : t('lbl_unknown_group');
        const groupIndex = groupLabelCounts[groupLabel] || 0;
        groupLabelCounts[groupLabel] = groupIndex + 1;
        const groupKey = `buttongroup-${groupLabel}-${groupIndex}`;
        if (!trackedStates[groupKey]) {
            const initialActiveButton = groupEl.querySelector(ACTIVE_BUTTON_SELECTOR);
            trackedStates[groupKey] = { type: 'button-group', groupLabel, value: initialActiveButton ? initialActiveButton.value : null, valueObserved: Boolean(initialActiveButton) };
        }
        groupEl.querySelectorAll('button').forEach(button => {
            if (button.hasPcmcListener) return;
            button.hasPcmcListener = true;
            button.addEventListener('click', () => setTimeout(() => {
                const activeButton = groupEl.querySelector(ACTIVE_BUTTON_SELECTOR);
                trackedStates[groupKey].value = activeButton ? activeButton.value : null;
                trackedStates[groupKey].valueObserved = true;
            }, 0));
        });
    });
}

function getControlIdentity(control) {
    if (control.type === 'input') return `input:${control.label}:${control.index}`;
    if (control.type === 'checkbox') return `checkbox:${control.name}`;
    if (control.type === 'button-group') return `button-group:${control.groupLabel}:${control.index}`;
    if (control.type === 'toggle-button') return `toggle-button:${control.label}:${control.index || 0}`;
    return JSON.stringify(control);
}

function getCurrentButtonGroupValue(groupEl, trackedState) {
    const active = groupEl.querySelector(ACTIVE_BUTTON_SELECTOR);
    if (active) return active.value;
    if (trackedState && trackedState.valueObserved) return trackedState.value;
    if (trackedState && trackedState.value !== null) return trackedState.value;
    return groupEl.querySelector('button')?.value ?? null;
}

function mergeControlSnapshots(currentControls, previousControls, selectedControlKeys) {
    const previousByKey = new Map(previousControls.map(control => [getControlIdentity(control), control]));
    const currentByKey = new Map(currentControls.map(control => [getControlIdentity(control), control]));
    const allKeys = new Set([...previousByKey.keys(), ...currentByKey.keys()]);
    return Array.from(allKeys, key => {
        const previous = previousByKey.get(key);
        const current = currentByKey.get(key);
        return !previous || selectedControlKeys.has(key) ? current || previous : previous;
    }).filter(Boolean);
}

/** Label of the row that holds a control, or the fallback when the row has no heading. */
function rowLabel(element, rowSelector, fallback) {
    const heading = findParameterHeading(element.closest(rowSelector));
    return heading ? headingText(heading) : fallback;
}

function collectGroupControls(dialogContent, trackedStates, wants) {
    const counts = {};
    const controls = [];
    dialogContent.querySelectorAll('.flex.bg-black-50-alpha').forEach(groupEl => {
        if (!groupEl.querySelector('button')) return;
        const label = rowLabel(groupEl, 'div.flex.flex-col', t('lbl_unknown_group'));
        const index = counts[label] || 0;
        counts[label] = index + 1;
        if (!wants('button-group:' + label + ':' + index)) return;
        const value = getCurrentButtonGroupValue(groupEl, trackedStates['buttongroup-' + label + '-' + index]);
        controls.push({ type: 'button-group', groupLabel: label, index, value });
    });
    return controls;
}

function collectCheckboxControls(dialogContent, wants) {
    return Array.from(dialogContent.querySelectorAll('input[type="checkbox"]'))
        .filter(input => input.name && input.name !== 'rememberSettings' && wants('checkbox:' + input.name))
        .map(input => ({ type: 'checkbox', name: input.name, checked: input.checked }));
}

function collectToggleControls(dialogContent, wants) {
    return Array.from(dialogContent.querySelectorAll('button[data-state]'))
        .map((button, index) => ({ type: 'toggle-button', label: rowLabel(button, '.flex.flex-col', 'toggle-button-unknown'), index, active: button.getAttribute('data-state') === 'active' }))
        .filter(control => wants('toggle-button:' + control.label + ':' + control.index));
}

function collectInputControls(dialogContent, wants) {
    const counts = {};
    const controls = [];
    dialogContent.querySelectorAll('input[type="text"], input[type="number"]').forEach(input => {
        const label = rowLabel(input, '.flex.flex-col', '');
        const index = counts[label] || 0;
        counts[label] = index + 1;
        if (wants('input:' + label + ':' + index)) controls.push({ type: 'input', label, index, value: input.value });
    });
    return controls;
}

/**
 * Reads the dialog's current controls (only selectedKeys when given) and appends saved
 * controls that are not on screen now, so they are not lost from the snapshot.
 */
function extractCurrentControls(dialogContent, existingControls = [], selectedKeys = null) {
    const dialogEl = dialogContent.closest(DIALOG_SELECTOR);
    const trackedStates = dialogEl ? (dialogEl.trackedStates || {}) : {};
    const wants = key => !selectedKeys || selectedKeys.has(key);
    const controls = [
        ...collectGroupControls(dialogContent, trackedStates, wants),
        ...collectCheckboxControls(dialogContent, wants),
        ...collectToggleControls(dialogContent, wants),
        ...collectInputControls(dialogContent, wants)
    ];
    const newKeys = new Set(controls.map(getControlIdentity));
    existingControls.forEach(control => { if (!newKeys.has(getControlIdentity(control))) controls.push(control); });
    return controls;
}

function saveCommandSettings(commandName, dialogContent, isRemembered, hotkey, selectedControlKeys, saveMode) {
    if (!isModActive()) return;
    const settings = loadSettings();
    const current = settings[commandName] || {};
    const dialogEl = dialogContent.closest(DIALOG_SELECTOR);
    const liveContent = dialogEl ? (dialogEl.querySelector(CONTENT_CONTAINER_SELECTOR) || dialogContent) : dialogContent;
    const selectedKeys = new Set(selectedControlKeys || []);
    const commandData = saveMode === SAVE_MODE_ALL
        ? { ...current, rememberAll: isRemembered, hotkey: hotkey || '',
            allControls: extractCurrentControls(liveContent, current.allControls || []) }
        : { ...current, hotkey: hotkey || '', selectedControlKeys: Array.from(selectedKeys),
            controls: mergeControlSnapshots(
                extractCurrentControls(liveContent, current.controls || []), current.controls || [], selectedKeys
            ) };
    settings[commandName] = commandData;
    saveSettings(settings);

    logSavedCommandSettings(commandName, commandData, saveMode);
}

function logSavedCommandSettings(commandName, commandData, saveMode) {
    if (!behaviorTraceEnabled) return;
    console.groupCollapsed('%c[PCMC] %cPersistent Settings: Settings for "' + commandName + '" saved', 'color: #ed593d; font-weight: bold;', 'color: white');
    console.log('%c[PCMC] %cPersistent Settings: Saved data object:', 'color: #ed593d; font-weight: bold;', 'color: white;', commandData);
    const controls = saveMode === SAVE_MODE_ALL ? commandData.allControls : commandData.controls;
    if (controls && controls.length) console.table(controls);
    console.groupEnd();
}

function saveCommandMetadata(commandName, isRemembered, hotkey) {
    if (!isModActive()) return;
    const settings = loadSettings();
    const current = settings[commandName] || {};
    const allMode = loadUiPreferences().saveMode === SAVE_MODE_ALL;
    settings[commandName] = { ...current, hotkey: hotkey || '', ...(allMode ? { rememberAll: isRemembered } : {}) };
    saveSettings(settings);
}

// English parameter names and their Russian UI labels, so values survive a UI language switch.
const LABEL_TRANSLATIONS = {
    "shape": ["форма"],
    "orientation": ["ориентация"],
    "pivot": ["точка опоры", "опорная точка", "пивот"],
    "grow mode": ["режим роста"],
    "step": ["шаг"],
    "gap fill": ["заполнение зазоров"],
    "operation": ["операция"],
    "target material": ["целевой материал"],
    "tool material": ["инструментальный материал"],
    "direction": ["направление"],
    "continuity": ["непрерывность"],
    "method": ["метод"],
    "complete": ["завершить"],
    "depth": ["глубина"],
    "display side": ["сторона отображения"],
    "mode": ["режим"],
    "radius": ["радиус"],
    "height": ["высота"],
    "width": ["ширина"],
    "length": ["длина"],
    "distance": ["дистанция", "расстояние"],
    "tension": ["натяжение"],
    "vertex count": ["количество вершин", "число вершин"],
    "diameter": ["диаметр"],
    "thickness": ["толщина"],
    "scale": ["масштаб"],
    "distance 1": ["дистанция 1", "расстояние 1"],
    "distance 2": ["дистанция 2", "расстояние 2"],
    "angle": ["угол"],
    "twist": ["скручивание"],
    "count": ["количество"],
    "param": ["параметр"],
    "angle adjacent": ["смежный угол"],
    "number 1": ["число 1"],
    "number 2": ["число 2"],
    "parameter": ["параметр"],
    "tension g1": ["натяжение g1"],
    "tension g2": ["натяжение g2"],
    "roughness": ["шероховатость"],
    "metalness": ["металличность"],
    "opacity": ["непрозрачность"],
    "clearcoat": ["лак"],
    "clearcoat roughness": ["sheer roughness лака", "шероховатость лака"],
    "sheen": ["блеск"],
    "sheen roughness": ["шероховатость блеска"],
    "specular intensity": ["интенсивность отражения"],
    "iridescence": ["иризация"],
    "iridescence ior": ["ior иризации"],
    "transmission": ["пропускание"],
    "density": ["плотность"],
    "turns": ["витки"],
    "angle or pitch": ["угол или шаг"]
};

/** Maps each lowercase label to the ids of the translation groups it belongs to. */
const LABEL_GROUPS = Object.entries(LABEL_TRANSLATIONS).reduce((groups, [english, russian], groupId) => {
    [english, ...russian].forEach(term => {
        if (!groups.has(term)) groups.set(term, new Set());
        groups.get(term).add(groupId);
    });
    return groups;
}, new Map());

/** True when two labels are equal or are translations of the same parameter name. */
function matchLabel(domLabel, controlLabel) {
    if (!domLabel || !controlLabel) return false;
    const d = domLabel.toLowerCase().trim();
    const c = controlLabel.toLowerCase().trim();
    if (d === c) return true;
    const domGroups = LABEL_GROUPS.get(d);
    const controlGroups = LABEL_GROUPS.get(c);
    if (!domGroups || !controlGroups) return false;
    for (const groupId of domGroups) if (controlGroups.has(groupId)) return true;
    return false;
}

// Plasticity pauses a command while a gizmo is dragged. Writing a field then makes the command
// reject ("invalid update state: paused") and fights the user's drag, so writes wait for release.
let pointerHeld = false;
const pointerReleaseCallbacks = new Set();
const POINTER_RELEASE_DELAY_MS = 50;

function onPointerHoldStart(event) {
    if (event.button === 0) pointerHeld = true;
}

/** Runs queued writes shortly after release, once Plasticity has resumed the command. */
function onPointerHoldEnd() {
    if (!pointerHeld) return;
    pointerHeld = false;
    setTimeout(() => {
        if (pointerHeld) return;
        const callbacks = Array.from(pointerReleaseCallbacks);
        pointerReleaseCallbacks.clear();
        callbacks.forEach(callback => {
            try { callback(); } catch (error) { console.error('[PCMC] [Persistent Settings v2] Deferred restore failed:', error); }
        });
    }, POINTER_RELEASE_DELAY_MS);
}

const POINTER_HOLD_LISTENERS = [
    [document, 'pointerdown', onPointerHoldStart],
    [document, 'pointerup', onPointerHoldEnd],
    [document, 'pointercancel', onPointerHoldEnd],
    [window, 'blur', onPointerHoldEnd]
];

function setPointerHoldTracking(enabled) {
    POINTER_HOLD_LISTENERS.forEach(([target, type, handler]) => {
        if (enabled) target.addEventListener(type, handler, true);
        else target.removeEventListener(type, handler, true);
    });
    if (!enabled) { pointerHeld = false; pointerReleaseCallbacks.clear(); }
}

/** Calls back now, or after the mouse button is released if a drag is in progress. */
function runWhenPointerReleased(callback) {
    if (!pointerHeld) { callback(); return; }
    pointerReleaseCallbacks.add(callback);
}

/**
 * Restores remembered values or a fresh Command Hub preset into a command dialog.
 * Skipped while Macros playback has paused the mod; waits for the release while a gizmo is dragged.
 */
function restoreCommandSettings(commandName, dialogContent) {
    if (!isModActive()) return;
    if (pointerHeld) { runWhenPointerReleased(() => restoreCommandSettings(commandName, dialogContent)); return; }
    const dialogEl = dialogContent.closest(DIALOG_SELECTOR);
    if (!dialogEl) return;
    const commandData = loadSettings()[commandName];
    const saveMode = loadUiPreferences().saveMode;
    const rememberCheckbox = dialogEl.querySelector('input[name="rememberSettings"]');
    const plan = resolveRestoreSource(commandName, commandData, rememberCheckbox, saveMode);
    if (!plan) return;
    if (plan.presetKeys) setTimeout(() => simulateHotkey(plan.presetKeys), 300);
    if (!Array.isArray(plan.controls)) return;
    applyRestorePlan(dialogEl, dialogContent, commandName, commandData, plan, rememberCheckbox);
    if (plan.hotkey) setTimeout(() => simulateHotkey(plan.hotkey), 200);
}

/** A fresh preset intent wins over remembered values; a stale one is discarded. */
function resolveRestoreSource(commandName, commandData, rememberCheckbox, saveMode) {
    const activePreset = window.__pcmc_active_preset;
    const presetAge = activePreset ? Date.now() - activePreset.createdAt : Infinity;
    const isFreshPreset = Boolean(activePreset && activePreset.command === commandName &&
        Number.isFinite(activePreset.createdAt) && presetAge >= 0 && presetAge <= PRESET_INTENT_TTL_MS);
    if (activePreset) window.__pcmc_active_preset = null;
    if (isFreshPreset) {
        const presetData = activePreset.data;
        console.log(`%c[PCMC] %cPersistent Settings: Injected preset applied for ${commandName}`, 'color: #ed593d; font-weight: bold;', 'color: white');
        if (Array.isArray(presetData)) return { source: 'preset', controls: presetData, hotkey: '' };
        return { source: 'preset', controls: presetData && presetData.controls, hotkey: '', presetKeys: presetData && presetData.keys };
    }
    if (!canRestorePersistentSettings(commandData, rememberCheckbox, saveMode)) {
        traceBehavior('restore_skipped', {
            command: commandName,
            reason: 'mode-disabled-or-no-controls',
            saveMode,
            rememberSwitch: Boolean(rememberCheckbox && rememberCheckbox.checked),
            selectedKeys: commandData && commandData.selectedControlKeys || [],
            savedControlCount: commandData && Array.isArray(commandData.controls) ? commandData.controls.length : 0
        });
        return null;
    }
    if (saveMode === SAVE_MODE_ALL) return { source: saveMode, controls: commandData.allControls, hotkey: commandData.hotkey || '' };
    const selectedKeys = new Set(commandData.selectedControlKeys || []);
    const controls = commandData.controls.filter(control => selectedKeys.has(getControlIdentity(control)));
    return { source: saveMode, controls, hotkey: commandData.hotkey || '' };
}

function applyRestorePlan(dialogEl, dialogContent, commandName, commandData, plan, rememberCheckbox) {
    const controls = plan.controls;
    traceBehavior('restore_requested', {
        command: commandName,
        source: plan.source,
        rememberSwitch: Boolean(rememberCheckbox && rememberCheckbox.checked),
        selectedKeys: commandData && commandData.selectedControlKeys || [],
        controls: controls.map(control => ({ key: getControlIdentity(control), value: getControlSnapshotValue(control) }))
    });
    console.log(`%c[PCMC] %cPersistent Settings: Applying saved settings/preset for ${commandName}.`, 'color: #ed593d; font-weight: bold;', 'color: white');
    dialogEl.pcmcRestorePending = true;
    const appliedControls = new Set();
    const applyPending = () => {
        const liveContent = dialogEl.querySelector(CONTENT_CONTAINER_SELECTOR) || dialogContent;
        applyRestoreInputs(liveContent, controls, appliedControls, commandName);
        applyRestoreOtherControls(liveContent, controls, appliedControls, commandName);
        return appliedControls.size >= controls.length;
    };
    const done = applyPending();
    dialogEl.pcmcRestorePending = !done;
    traceBehavior('restore_progress', { command: commandName, applied: appliedControls.size, expected: controls.length, pending: !done });
    if (!done) watchPendingRestore(dialogEl, applyPending);
}

function applyRestoreInputs(liveContent, controls, appliedControls, commandName) {
    const inputControls = controls.filter(control => control.type === 'input');
    if (!inputControls.length) return;
    const labelCounts = {};
    liveContent.querySelectorAll('input[type="text"], input[type="number"]').forEach(inputEl => {
        const heading = findParameterHeading(inputEl.closest('.flex.flex-col'));
        const label = heading ? headingText(heading) : '';
        const index = labelCounts[label] || 0;
        labelCounts[label] = index + 1;
        const saved = inputControls.find(control => matchLabel(label, control.label) && control.index === index);
        const controlKey = saved ? `input-${saved.label}-${saved.index}` : null;
        if (!saved || appliedControls.has(controlKey)) return;
        const changed = String(inputEl.value) !== String(saved.value);
        traceBehavior('restore_input_match', {
            command: commandName, key: getControlIdentity(saved), saved: saved.value, current: inputEl.value, changed
        });
        if (changed) {
            inputEl.value = saved.value;
            try { simulateAction(inputEl, 'input'); } catch (err) {}
        }
        appliedControls.add(controlKey);
    });
}

function applyRestoreOtherControls(liveContent, controls, appliedControls, commandName) {
    controls.forEach((control, i) => {
        const controlKey = `other-${control.type}-${i}`;
        if (control.type === 'input' || appliedControls.has(controlKey)) return;
        const found = applyRestoreControl(liveContent, control);
        traceBehavior('restore_control_result', { command: commandName, key: getControlIdentity(control), type: control.type, matched: found });
        if (found) appliedControls.add(controlKey);
    });
}

/** Applies one non-input control. Returns true when its element was found. */
function applyRestoreButtonGroup(liveContent, control) {
    const group = findButtonGroup(liveContent, control);
    if (!group) return false;
    const active = group.querySelector(ACTIVE_BUTTON_SELECTOR);
    if (control.value === null) {
        if (active) simulateAction(active, 'click');
        return true;
    }
    const target = Array.from(group.querySelectorAll('button')).find(button => String(button.value) === String(control.value));
    if (!target) return false;
    if (!active || active.value !== control.value) simulateAction(target, 'click');
    return true;
}

function applyRestoreCheckbox(liveContent, control) {
    const element = Array.from(liveContent.querySelectorAll('input[type="checkbox"]')).find(input => input.name === control.name);
    if (!element) return false;
    if (element.checked !== control.checked) simulateAction(element, 'click');
    return true;
}

function applyRestoreToggle(liveContent, control) {
    const toggleButtons = Array.from(liveContent.querySelectorAll('button[data-state]'));
    const element = Number.isInteger(control.index) ? toggleButtons[control.index] : toggleButtons.find(button => {
        const label = findParameterHeading(button.closest('.flex.flex-col'));
        return label && matchLabel(headingText(label), control.label);
    });
    if (!element) return false;
    if ((element.getAttribute('data-state') === 'active') !== control.active) simulateAction(element, 'click');
    return true;
}

const RESTORE_APPLIERS = {
    'button-group': applyRestoreButtonGroup,
    checkbox: applyRestoreCheckbox,
    'toggle-button': applyRestoreToggle
};

/** Applies one non-input control. Returns true when its element was found. */
function applyRestoreControl(liveContent, control) {
    const apply = RESTORE_APPLIERS[control.type];
    return apply ? apply(liveContent, control) : false;
}

/** Keeps applying values while Plasticity re-renders the dialog, for at most five seconds. */
function watchPendingRestore(dialogEl, applyStep) {
    if (dialogEl.pcmcRestoreObserver) dialogEl.pcmcRestoreObserver.disconnect();
    clearTimeout(dialogEl.pcmcRestoreTimer);
    let finished = false;
    const step = () => {
        if (finished) return;
        if (!dialogEl.isConnected || !isModActive() || applyStep()) finish();
    };
    const observer = new MutationObserver(() => runWhenPointerReleased(step));
    function finish() {
        finished = true;
        observer.disconnect();
        clearTimeout(dialogEl.pcmcRestoreTimer);
        dialogEl.pcmcRestorePending = false;
        if (dialogEl.pcmcRestoreObserver === observer) dialogEl.pcmcRestoreObserver = null;
    }
    observer.observe(dialogEl, { childList: true, subtree: true });
    dialogEl.pcmcRestoreObserver = observer;
    dialogEl.pcmcRestoreTimer = setTimeout(finish, 5000);
}

function canRestorePersistentSettings(commandData, rememberCheckbox, saveMode) {
    if (!commandData) return false;
    if (saveMode === SAVE_MODE_ALL) return Boolean(commandData.rememberAll && rememberCheckbox?.checked &&
        Array.isArray(commandData.allControls) && commandData.allControls.length);
    const selected = new Set(commandData.selectedControlKeys || []);
    return Boolean(Array.isArray(commandData.controls) &&
        commandData.controls.some(control => selected.has(getControlIdentity(control))));
}

function headingText(element) {
    return Array.from(element.childNodes).filter(node => node.nodeType === 3)
        .map(node => node.textContent).join('').trim();
}

function findParameterHeading(row) {
    const header = row?.firstElementChild;
    if (!header) return null;
    const spans = [header, ...header.querySelectorAll('span')];
    return spans.find(span => span.tagName === 'SPAN' && headingText(span) && !span.closest('button')) ||
        (headingText(header) && !header.closest('button') ? header : null);
}

function findControlHeading(control) {
    return findParameterHeading(control.closest('.switch-input') || control.closest('.flex.flex-col'));
}

function findButtonGroup(content, control) {
    const groups = Array.from(content.querySelectorAll('.flex.bg-black-50-alpha'))
        .filter(group => group.querySelector('button'))
        .filter(group => {
            const heading = findParameterHeading(group.closest('div.flex.flex-col'));
            return heading && matchLabel(headingText(heading), control.groupLabel);
        });
    return groups[control.index] || null;
}

function addParameterBinding(entries, heading, control) {
    if (!heading || !headingText(heading)) return;
    let entry = entries.find(candidate => candidate.heading === heading);
    if (!entry) {
        entry = { heading, label: headingText(heading), keys: [] };
        entries.push(entry);
    }
    const key = getControlIdentity(control);
    if (!entry.keys.includes(key)) entry.keys.push(key);
}

function collectParameterBindings(content) {
    const entries = [];
    collectInputBindings(content, entries);
    collectGroupBindings(content, entries);
    collectToggleBindings(content, entries);
    collectCheckboxBindings(content, entries);
    return entries;
}

function getParameterSelectionKeys(entry, entries, savedControls) {
    const keys = new Set();
    entries.filter(candidate => matchLabel(candidate.label, entry.label))
        .forEach(candidate => candidate.keys.forEach(key => keys.add(key)));
    savedControls.forEach(control => {
        const label = control.label || control.groupLabel;
        if (label && matchLabel(label, entry.label)) keys.add(getControlIdentity(control));
    });
    return Array.from(keys);
}

function collectInputBindings(content, entries) {
    const counts = {};
    content.querySelectorAll('input[type="text"], input[type="number"]').forEach(input => {
        const row = input.closest('.flex.flex-col');
        const heading = findParameterHeading(row);
        const label = heading ? headingText(heading) : '';
        const index = counts[label] || 0;
        addParameterBinding(entries, heading, { type: 'input', label, index, value: input.value });
        counts[label] = index + 1;
    });
}

function collectGroupBindings(content, entries) {
    const counts = {};
    content.querySelectorAll('.flex.bg-black-50-alpha').forEach(group => {
        if (!group.querySelector('button')) return;
        const row = group.closest('div.flex.flex-col');
        const heading = findParameterHeading(row);
        const label = heading ? headingText(heading) : t('lbl_unknown_group');
        const index = counts[label] || 0;
        addParameterBinding(entries, heading, { type: 'button-group', groupLabel: label, index, value: null });
        counts[label] = index + 1;
    });
}

function collectToggleBindings(content, entries) {
    content.querySelectorAll('button[data-state]').forEach((button, index) => {
        const row = button.closest('.flex.flex-col');
        const heading = findParameterHeading(row);
        const label = heading ? headingText(heading) : 'toggle-button-unknown';
        addParameterBinding(entries, heading, { type: 'toggle-button', label, index, active: false });
    });
}

function collectCheckboxBindings(content, entries) {
    content.querySelectorAll('input[type="checkbox"]').forEach(checkbox => {
        if (!checkbox.name || checkbox.name === 'rememberSettings') return;
        const heading = findControlHeading(checkbox);
        addParameterBinding(entries, heading, { type: 'checkbox', name: checkbox.name, checked: checkbox.checked });
    });
}

function updateHeadingModifierPreview(heading, event) {
    heading.classList.toggle('ps-v2-mod-ctrl', Boolean(event.ctrlKey));
    heading.classList.toggle('ps-v2-mod-shift', Boolean(event.shiftKey));
}

function bindHeadingModifierPreview() {
    if (document.documentElement.pcmcHeadingModifiersBound) return;
    document.documentElement.pcmcHeadingModifiersBound = true;
    let hoveredHeading = null;
    document.addEventListener('pointerover', event => {
        hoveredHeading = event.target.closest('.ps-v2-param-heading');
        if (hoveredHeading) updateHeadingModifierPreview(hoveredHeading, event);
    }, true);
    document.addEventListener('pointerout', event => {
        if (!hoveredHeading || hoveredHeading.contains(event.relatedTarget)) return;
        updateHeadingModifierPreview(hoveredHeading, { ctrlKey: false, shiftKey: false });
        hoveredHeading = null;
    }, true);
    document.addEventListener('keydown', event => {
        if (!hoveredHeading || !['Control', 'Shift'].includes(event.key)) return;
        updateHeadingModifierPreview(hoveredHeading, event);
    }, true);
    document.addEventListener('keyup', event => {
        if (!hoveredHeading || !['Control', 'Shift'].includes(event.key)) return;
        updateHeadingModifierPreview(hoveredHeading, event);
    }, true);
    window.addEventListener('blur', () => {
        if (!hoveredHeading) return;
        updateHeadingModifierPreview(hoveredHeading, { ctrlKey: false, shiftKey: false });
        hoveredHeading = null;
    });
}

function ensureParameterSelectorStyles() {
    if (!document.getElementById('ps-v2-selector-styles')) {
        const style = document.createElement('style');
        style.id = 'ps-v2-selector-styles';
        style.textContent = '.ps-v2-param-heading{cursor:pointer!important;user-select:none!important;transition:color 120ms ease}.ps-v2-param-heading.ps-v2-saving{color:#6ee7b7!important}.ps-v2-param-heading.ps-v2-saving::after{color:#6ee7b7!important}.ps-v2-param-heading::after{content:"✓";display:inline-block;margin-inline-start:6px;opacity:0;color:var(--accent-color,#8b83ff);font-weight:700}.ps-v2-param-heading.ps-v2-selected{color:var(--accent-color,#8b83ff)!important}.ps-v2-param-heading.ps-v2-selected::after{opacity:1}.ps-v2-param-heading.ps-v2-mod-ctrl:hover{color:#fb7185!important}.ps-v2-param-heading.ps-v2-mod-shift:hover{color:#38bdf8!important}.ps-v2-param-heading:focus-visible{outline:none}';
        document.head.appendChild(style);
    }
    bindHeadingModifierPreview();
}

function saveSelectedParameterValues(commandName, dialogContent, selectedControlKeys, source = 'selection') {
    if (!isModActive() || loadUiPreferences().saveMode !== SAVE_MODE_SELECTED) return false;
    const settings = loadSettings();
    const current = settings[commandName] || {};
    const previousControls = current.controls || [];
    const dialogEl = dialogContent.closest(DIALOG_SELECTOR);
    const liveContent = dialogEl ? (dialogEl.querySelector(CONTENT_CONTAINER_SELECTOR) || dialogContent) : dialogContent;
    const currentControls = extractCurrentControls(liveContent, previousControls, selectedControlKeys);
    const selectedKeys = Array.from(selectedControlKeys);
    const nextControls = mergeControlSnapshots(currentControls, previousControls, selectedControlKeys);
    const changes = getControlChanges(previousControls, nextControls, selectedControlKeys);
    const selectionChanged = JSON.stringify(current.selectedControlKeys || []) !== JSON.stringify(selectedKeys);
    if (!selectionChanged && !changes.length) return false;
    settings[commandName] = { ...current, selectedControlKeys: selectedKeys, controls: nextControls };
    saveSettings(settings);
    traceBehavior('parameter_snapshot_saved', { command: commandName, source, selectedKeys, selectionChanged, changes });
    flashSavedParameterHeadings(dialogEl, changes.map(change => change.key));
    return true;
}

function isParameterControlTarget(target) {
    return Boolean(target && (target.matches('input[type="text"], input[type="number"], input[type="checkbox"]') ||
        target.closest('button[data-state], .flex.bg-black-50-alpha button')));
}

/** Adds listeners and returns one function that removes them all. */
function addListeners(target, entries) {
    entries.forEach(([type, handler, capture]) => target.addEventListener(type, handler, Boolean(capture)));
    return () => entries.forEach(([type, handler, capture]) => target.removeEventListener(type, handler, Boolean(capture)));
}

/**
 * Saves selected values while a pointer drag changes them (sliders, scrubbing), at most every
 * 250 ms, and once more on release. Ctrl/Shift clicks only flush a pending save.
 */
function startParameterStateMonitor(dialogEl, dialogContent, commandName, selectedControlKeys) {
    let pollTimer = null;
    let saveTimer = null;
    let lastPollSaveAt = 0;
    const save = source => saveSelectedParameterValues(commandName, dialogContent, selectedControlKeys, source);
    const sample = () => {
        if (!dialogEl.pcmcParameterUserChanged || dialogEl.pcmcRestorePending || !selectedControlKeys.size) return;
        if (Date.now() - lastPollSaveAt < 250) return;
        lastPollSaveAt = Date.now();
        save('pointer-drag');
    };
    const stop = () => {
        if (!pollTimer) return;
        clearInterval(pollTimer);
        pollTimer = null;
        sample();
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => save('pointer-release'), 80);
    };
    const start = event => {
        if (!event.isTrusted || !isModActive() || !dialogEl.isConnected || !selectedControlKeys.size) return;
        if (event.ctrlKey || event.shiftKey) {
            if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; save('before-modifier-click'); }
            return;
        }
        dialogEl.pcmcParameterUserChanged = true;
        clearInterval(pollTimer);
        pollTimer = setInterval(sample, 100);
    };
    const removeListeners = addListeners(document, [['pointerdown', start, true], ['pointerup', stop, true], ['pointercancel', stop, true]]);
    dialogEl.pcmcParameterMonitorCleanup = () => { clearInterval(pollTimer); clearTimeout(saveTimer); removeListeners(); };
}

// Which bubbling events count as a parameter change, by target.
const AUTOSAVE_EVENT_TARGETS = {
    input: target => target.matches('input[type="text"], input[type="number"]'),
    change: target => target.matches('input[type="text"], input[type="number"], input[type="checkbox"]'),
    click: target => Boolean(target.closest('button[data-state], .flex.bg-black-50-alpha button'))
};

function recordParameterInteraction(event, dialogEl, dialogContent, commandName, selectedControlKeys) {
    const liveContent = dialogEl.querySelector(CONTENT_CONTAINER_SELECTOR) || dialogContent;
    if (!event.isTrusted || !liveContent.contains(event.target) || !isParameterControlTarget(event.target)) return false;
    dialogEl.pcmcParameterUserChanged = true;
    traceBehavior('parameter_interaction', {
        command: commandName, event: event.type, target: describeParameterTarget(event.target), selectedKeys: Array.from(selectedControlKeys)
    });
    return true;
}

/** Saves selected values right after each trusted user change inside the dialog. */
function bindParameterAutosave(dialogEl, dialogContent, commandName, selectedControlKeys) {
    const pendingSaves = new Set();
    const record = event => recordParameterInteraction(event, dialogEl, dialogContent, commandName, selectedControlKeys);
    const persist = event => {
        if (!AUTOSAVE_EVENT_TARGETS[event.type](event.target) || !record(event)) return;
        const timer = setTimeout(() => {
            pendingSaves.delete(timer);
            saveSelectedParameterValues(commandName, dialogContent, selectedControlKeys, `event:${event.type}`);
        }, 0);
        pendingSaves.add(timer);
    };
    const removeListeners = addListeners(dialogEl, [
        ['input', persist], ['change', persist], ['click', persist], ['pointerdown', record, true], ['keydown', record, true]
    ]);
    dialogEl.pcmcAutosaveCleanup = () => { pendingSaves.forEach(clearTimeout); pendingSaves.clear(); removeListeners(); };
}

function setParameterHeadingState(entry, selectedControlKeys, enabled) {
    const { heading, label, keys } = entry;
    const isSelected = enabled && keys.length > 0 && keys.some(key => selectedControlKeys.has(key));
    heading.__psV2Keys = keys;
    heading.classList.toggle('ps-v2-param-heading', enabled);
    heading.classList.toggle('ps-v2-selected', isSelected);
    if (!enabled) {
        ['role', 'tabindex', 'aria-label', 'aria-pressed'].forEach(name => heading.removeAttribute(name));
        return;
    }
    heading.setAttribute('role', 'button');
    heading.setAttribute('tabindex', '0');
    heading.setAttribute('aria-label', `${t('aria_remember_param')} ${label}`);
    heading.setAttribute('aria-pressed', String(isSelected));
}

function flashSavedParameterHeadings(dialogEl, changedKeys) {
    if (!dialogEl || !changedKeys.length) return;
    const changed = new Set(changedKeys);
    dialogEl.querySelectorAll('.ps-v2-param-heading').forEach(heading => {
        if (!(heading.__psV2Keys || []).some(key => changed.has(key))) return;
        heading.classList.add('ps-v2-saving');
        clearTimeout(heading.__psV2FlashTimer);
        heading.__psV2FlashTimer = setTimeout(() => heading.classList.remove('ps-v2-saving'), 650);
    });
}

function applyInputSnapshots(content, controls) {
    const counts = {};
    content.querySelectorAll('input[type="text"], input[type="number"]').forEach(input => {
        const row = input.closest('.flex.flex-col');
        const title = findParameterHeading(row);
        const label = title ? headingText(title) : '';
        const index = counts[label] || 0;
        const saved = controls.find(control => control.type === 'input' && matchLabel(label, control.label) && control.index === index);
        if (saved && String(input.value) !== String(saved.value)) { input.value = saved.value; simulateAction(input, 'input'); }
        counts[label] = index + 1;
    });
}

function applyGroupSnapshots(content, controls) {
    controls.filter(control => control.type === 'button-group').forEach(control => {
        const group = findButtonGroup(content, control);
        const active = group && group.querySelector(ACTIVE_BUTTON_SELECTOR);
        if (control.value === null) { if (active) simulateAction(active); return; }
        const button = group && Array.from(group.querySelectorAll('button')).find(item => String(item.value) === String(control.value));
        if (button && active?.value !== control.value) simulateAction(button);
    });
}

function applyBooleanSnapshots(content, controls) {
    controls.filter(control => control.type === 'checkbox').forEach(control => {
        const input = Array.from(content.querySelectorAll('input[type="checkbox"]')).find(item => item.name === control.name);
        if (input && input.checked !== control.checked) simulateAction(input);
    });
    controls.filter(control => control.type === 'toggle-button').forEach(control => {
        const button = content.querySelectorAll('button[data-state]')[control.index];
        if (button && (button.getAttribute('data-state') === 'active') !== control.active) simulateAction(button);
    });
}

function applyControlSnapshots(content, controls) {
    if (!content || !Array.isArray(controls) || !controls.length) return false;
    applyInputSnapshots(content, controls);
    applyGroupSnapshots(content, controls);
    applyBooleanSnapshots(content, controls);
    return true;
}

function getSnapshotForKeys(controls, keys) {
    const selected = new Set(keys);
    return (controls || []).filter(control => selected.has(getControlIdentity(control)));
}

function resetHeadingValues(heading, dialogContent) {
    const dialogEl = dialogContent.closest(DIALOG_SELECTOR);
    const controls = getSnapshotForKeys(dialogEl && dialogEl.pcmcInitialControls, heading.__psV2Keys || []);
    applyControlSnapshots(dialogEl.querySelector(CONTENT_CONTAINER_SELECTOR) || dialogContent, controls);
}

function reapplyRememberedValues(heading, commandName, dialogContent) {
    const saved = loadSettings()[commandName];
    const controls = getSnapshotForKeys(saved && saved.controls, heading.__psV2Keys || []);
    applyControlSnapshots(dialogContent.closest(DIALOG_SELECTOR).querySelector(CONTENT_CONTAINER_SELECTOR) || dialogContent, controls);
}

function toggleParameterSelection(event, heading, commandName, dialogContent, selectedControlKeys, refresh) {
    if (loadUiPreferences().saveMode !== SAVE_MODE_SELECTED) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.ctrlKey) { resetHeadingValues(heading, dialogContent); return; }
    if (event.shiftKey) { reapplyRememberedValues(heading, commandName, dialogContent); return; }
    const keys = heading.__psV2Keys || [];
    const shouldSelect = !keys.some(key => selectedControlKeys.has(key));
    keys.forEach(key => shouldSelect ? selectedControlKeys.add(key) : selectedControlKeys.delete(key));
    saveSelectedParameterValues(commandName, dialogContent, selectedControlKeys, 'selection');
    refresh();
}

function clearParameterHeading(heading) {
    const handlers = heading.__psV2Handlers;
    if (handlers) {
        heading.removeEventListener('click', handlers.click);
        heading.removeEventListener('keydown', handlers.keydown);
    }
    heading.__psV2Handlers = null;
    heading.__psV2Selection = null;
    heading.classList.remove('ps-v2-param-heading', 'ps-v2-selected', 'ps-v2-saving');
    ['role', 'tabindex', 'aria-label', 'aria-pressed'].forEach(name => heading.removeAttribute(name));
}

function bindParameterHeading(heading, commandName, dialogContent, selectedControlKeys, refresh) {
    if (heading.__psV2Selection === selectedControlKeys) return;
    const old = heading.__psV2Handlers;
    if (old) {
        heading.removeEventListener('click', old.click);
        heading.removeEventListener('keydown', old.keydown);
    }
    const click = event => toggleParameterSelection(event, heading, commandName, dialogContent, selectedControlKeys, refresh);
    const keydown = event => {
        if (event.key === 'Enter' || event.key === ' ') click(event);
    };
    heading.addEventListener('click', click);
    heading.addEventListener('keydown', keydown);
    heading.__psV2Selection = selectedControlKeys;
    heading.__psV2Handlers = { click, keydown };
}

function cleanupCommandInjection(dialogEl) {
    if (dialogEl.pcmcControlObserver) dialogEl.pcmcControlObserver.disconnect();
    if (dialogEl.pcmcParameterObserver) dialogEl.pcmcParameterObserver.disconnect();
    if (dialogEl.pcmcParameterMonitorCleanup) dialogEl.pcmcParameterMonitorCleanup();
    if (dialogEl.pcmcAutosaveCleanup) dialogEl.pcmcAutosaveCleanup();
    if (dialogEl.pcmcSaveOnConfirmCleanup) dialogEl.pcmcSaveOnConfirmCleanup();
    if (dialogEl.pcmcRestoreObserver) dialogEl.pcmcRestoreObserver.disconnect();
    if (dialogEl.pcmcPresetCleanup) dialogEl.pcmcPresetCleanup();
    dialogEl.pcmcParameterObserver = null;
    dialogEl.pcmcPresetCleanup = null;
    clearTimeout(dialogEl.pcmcRestoreTimer);
    dialogEl.pcmcRestorePending = false;
    dialogEl.pcmcParameterUserChanged = false;
}

/**
 * Adds the mod's controls to one command dialog. Each step lives in its own function and
 * shares state through `ctx`.
 */
function performInjection(commandName, dialogContent) {
    const dialogEl = dialogContent.closest(DIALOG_SELECTOR);
    if (!dialogEl || dialogEl.querySelector('.mod-injected-container')) return;
    cleanupCommandInjection(dialogEl);

    const commandSettings = loadSettings()[commandName] || {};
    const ctx = {
        commandName, dialogEl, dialogContent, commandSettings,
        selectedControlKeys: new Set(commandSettings.selectedControlKeys || []),
        uiPreferences: loadUiPreferences(),
        refreshPresetBar: () => {},
        refreshParameterSelectors: () => {}
    };
    ctx.modContainer = createSettingsPanel(commandName, commandSettings.hotkey || '');
    Object.assign(ctx, createVisibleSections(commandSettings.rememberAll === true));
    insertPanels(ctx);
    bindVisibilitySettings(ctx);
    injectGearButton(ctx);

    trackControls(dialogContent);
    dialogEl.pcmcInitialControls = extractCurrentControls(dialogContent, []);
    setupParameterSelectors(ctx);

    ctx.modCheckbox = dialogEl.querySelector('input[name="rememberSettings"]');
    ctx.hotkeyInput = dialogEl.querySelector('#mod-hotkey-input');
    ctx.reloadCommandSettings = () => reloadCommandSettings(ctx);
    bindRememberAndConfirm(ctx);
    bindParameterAutosave(dialogEl, dialogContent, commandName, ctx.selectedControlKeys);
    startParameterStateMonitor(dialogEl, dialogContent, commandName, ctx.selectedControlKeys);
    trackInjectedDialog(dialogEl, commandName);

    if (!dialogEl.querySelector('.mod-injected-container')) return;
    setupPresetBar(ctx);
    bindAdvancedButtons(ctx);
    bindHotkeyInput(ctx);
}

/** Re-reads this command after import or reset so the open dialog cannot write stale data back. */
function reloadCommandSettings(ctx) {
    ctx.commandSettings = loadSettings()[ctx.commandName] || {};
    ctx.selectedControlKeys.clear();
    (ctx.commandSettings.selectedControlKeys || []).forEach(key => ctx.selectedControlKeys.add(key));
    if (ctx.modCheckbox) ctx.modCheckbox.checked = ctx.commandSettings.rememberAll === true;
    if (ctx.hotkeyInput) ctx.hotkeyInput.value = ctx.commandSettings.hotkey || '';
    ctx.refreshParameterSelectors();
}

function createSettingsPanel(commandName, savedHotkey) {
    const modContainer = document.createElement('div');
    modContainer.className = 'mod-injected-container w-full';
    modContainer.style.fontFamily = 'sans-serif';
    modContainer.style.display = 'none';
    const radio = value => `
            <label class="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-black-300">
                <input type="radio" class="ps-save-mode-input" style="accent-color:var(--accent-color,#8b83ff)" name="ps-save-mode-${escapeHtml(commandName)}" value="${value}">
                <span>${escapeHtml(t(value === SAVE_MODE_ALL ? 'mode_all' : 'mode_selected'))}</span>
            </label>`;
    const checkbox = (className, labelKey) => `
            <label class="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-black-300">
                <input type="checkbox" class="${className}">
                <span>${escapeHtml(t(labelKey))}</span>
            </label>`;
    const button = (id, labelKey) =>
        `<button id="${id}" class="flex-1 inline-flex items-center justify-center rounded px-2 py-1 bg-black-50-alpha hover:bg-black-100-alpha text-black-300 text-xs">${escapeHtml(t(labelKey))}</button>`;
    modContainer.innerHTML = `
        <fieldset class="flex flex-col gap-1 mb-2 ps-save-mode-settings" style="border:0;padding:0;margin:0 0 8px;min-width:0">
            <legend class="text-black-400 text-xs mb-1">${escapeHtml(t('lbl_save_mode'))}</legend>
            ${radio(SAVE_MODE_SELECTED)}${radio(SAVE_MODE_ALL)}
        </fieldset>
        <div class="h-px w-full bg-black-100-alpha my-2"></div>
        <div class="flex flex-col gap-1 mb-2 ps-visibility-settings">
            <span class="text-black-400 text-xs">${escapeHtml(t('lbl_keep_visible'))}</span>
            ${checkbox('ps-show-presets', 'lbl_show_presets')}${checkbox('ps-show-remember', 'lbl_show_remember')}${checkbox('ps-v2-trace-toggle', 'lbl_trace_logging')}
        </div>
        <div class="h-px w-full bg-black-100-alpha my-2"></div>
        <details class="w-full" open>
            <summary class="text-xs text-black-500 hover:text-white cursor-pointer list-none flex items-center justify-between select-none">
                <div class="flex items-center gap-1">
                    ${escapeHtml(t('sum_adv'))}
                    <svg class="opacity-50" width="10" height="10" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M8 11.0508C7.75977 11.0508 7.56055 10.957 7.36719 10.7695L2.96094 6.25781C2.81445 6.10547 2.73242 5.92383 2.73242 5.70703C2.73242 5.26758 3.08398 4.91016 3.51758 4.91016C3.74023 4.91016 3.93945 5.00391 4.09766 5.16211L8.00586 9.16992L11.9023 5.16211C12.0605 5.00391 12.2656 4.91016 12.4766 4.91016C12.916 4.91016 13.2676 5.26758 13.2676 5.70703C13.2676 5.92383 13.1914 6.10547 13.0391 6.25781L8.63281 10.7637C8.44531 10.957 8.24023 11.0508 8 11.0508Z" fill="currentColor"></path></svg>
                </div>
            </summary>
            <div class="flex flex-col gap-2 mt-2">
                <div class="flex items-center gap-2 w-full">${button('mod-load-btn', 'btn_load')}${button('mod-reset-btn', 'btn_reset')}</div>
                <div class="flex items-center gap-2 w-full">
                    ${button('mod-export-btn', 'btn_exp')}${button('mod-import-btn', 'btn_imp')}
                    <input type="file" id="mod-import-file" style="display: none;" accept=".json">
                </div>
                <div class="flex items-center gap-2 w-full">
                    <label for="mod-hotkey-input" class="text-black-400 text-xs whitespace-nowrap">${escapeHtml(t('lbl_hk'))}</label>
                    <input type="text" id="mod-hotkey-input" placeholder="${escapeHtml(t('ph_hk'))}"
                           class="flex-1 bg-black-800-alpha text-white text-center rounded px-2 py-0.5 focus:outline-none focus:ring-2 focus:ring-accent-500 text-xs">
                </div>
            </div>
        </details>
        <div class="h-px w-full bg-black-100-alpha my-2"></div>
    `;
    modContainer.querySelector('#mod-hotkey-input').value = savedHotkey;
    return modContainer;
}

function createVisibleSections(isRemembered) {
    const visibleSections = document.createElement('div');
    visibleSections.className = 'flex flex-col w-full ps-visible-sections';
    const rememberSection = document.createElement('div');
    rememberSection.className = 'flex flex-col ps-remember-section';
    rememberSection.innerHTML = `
        <div class="h-px w-full bg-black-100-alpha my-2"></div>
        <label class="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-black-300">
            <input type="checkbox" class="sr-only peer" name="rememberSettings" ${isRemembered ? 'checked' : ''}>
            <span class="relative w-8 h-4 rounded-full bg-black-100-alpha peer-checked:bg-accent-600 after:absolute after:start-[2px] after:top-[2px] after:h-3 after:w-3 after:rounded-full after:bg-white after:transition-transform after:content-[''] peer-checked:after:translate-x-4"></span>
            <span class="text-black-300 line-clamp-1 text-xs">${escapeHtml(t('chk_remember'))}</span>
        </label>
        <div class="h-px w-full bg-black-100-alpha my-2"></div>`;
    visibleSections.appendChild(rememberSection);
    return { visibleSections, rememberSection };
}

function insertPanels(ctx) {
    const okCancelContainer = ctx.dialogEl.querySelector('.flex.gap-1.justify-between.items-center');
    if (!okCancelContainer || !okCancelContainer.parentNode) return;
    okCancelContainer.parentNode.insertBefore(ctx.visibleSections, okCancelContainer);
    okCancelContainer.parentNode.insertBefore(ctx.modContainer, okCancelContainer);
}

function updateVisibleSections(ctx) {
    const { uiPreferences, rememberSection, visibleSections, modContainer } = ctx;
    const showRemember = uiPreferences.saveMode === SAVE_MODE_ALL && uiPreferences.showRemember;
    rememberSection.hidden = !showRemember;
    rememberSection.style.display = showRemember ? 'flex' : 'none';
    modContainer.querySelector('.ps-show-remember').disabled = uiPreferences.saveMode !== SAVE_MODE_ALL;
    visibleSections.hidden = !uiPreferences.showPresets && !showRemember;
    visibleSections.style.display = visibleSections.hidden ? 'none' : 'flex';
    ctx.refreshPresetBar();
}

function bindVisibilitySettings(ctx) {
    const { modContainer, uiPreferences } = ctx;
    const showPresetsInput = modContainer.querySelector('.ps-show-presets');
    const showRememberInput = modContainer.querySelector('.ps-show-remember');
    const traceToggle = modContainer.querySelector('.ps-v2-trace-toggle');
    showPresetsInput.checked = uiPreferences.showPresets;
    showRememberInput.checked = uiPreferences.showRemember;
    traceToggle.checked = behaviorTraceEnabled;
    traceToggle.addEventListener('change', () => setBehaviorTraceEnabled(traceToggle.checked));
    const savePreference = (field, value) => {
        uiPreferences[field] = value;
        saveUiPreferences(uiPreferences);
        updateVisibleSections(ctx);
    };
    modContainer.querySelectorAll('.ps-save-mode-input').forEach(input => {
        input.checked = input.value === uiPreferences.saveMode;
        input.addEventListener('change', () => {
            if (!input.checked) return;
            savePreference('saveMode', input.value === SAVE_MODE_ALL ? SAVE_MODE_ALL : SAVE_MODE_SELECTED);
            ctx.refreshParameterSelectors();
        });
    });
    showPresetsInput.addEventListener('change', () => savePreference('showPresets', showPresetsInput.checked));
    showRememberInput.addEventListener('change', () => savePreference('showRemember', showRememberInput.checked));
    updateVisibleSections(ctx);
}

const GEAR_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';

/** Adds the gear button to the dialog header, left of the collapse arrow. */
function injectGearButton(ctx) {
    const { dialogEl, modContainer } = ctx;
    const headerContainer = dialogEl.querySelector('.text-overline')?.closest('.flex') || dialogEl.querySelector('.flex.items-center.justify-between, .flex.justify-between');
    if (!headerContainer || dialogEl.querySelector('.ps-gear-btn')) return;
    const gearBtn = document.createElement('button');
    gearBtn.className = 'ps-gear-btn text-black-400 hover:text-white p-1 rounded transition-colors';
    gearBtn.type = 'button';
    gearBtn.title = `Persistent Settings v${MOD_VERSION}`;
    gearBtn.style.cssText = 'cursor:pointer; display:inline-flex; align-items:center; justify-content:center;';
    gearBtn.innerHTML = GEAR_ICON_SVG;
    gearBtn.addEventListener('click', event => {
        event.stopPropagation();
        event.preventDefault();
        const isOpening = modContainer.style.display === 'none';
        modContainer.style.display = isOpening ? 'block' : 'none';
        modContainer.classList.toggle('ps-settings-open', isOpening);
        gearBtn.classList.toggle('text-accent-500', isOpening);
        gearBtn.classList.toggle('text-black-400', !isOpening);
        if (isOpening && dialogEl.classList.contains('pcmc-compact-log-active')) positionCompactPopover(modContainer, gearBtn);
        ctx.refreshPresetBar();
    });
    const rightBtns = headerContainer.querySelector('.flex.items-center.gap-1, .flex.gap-1') || headerContainer;
    const arrowSvg = rightBtns.querySelector('svg');
    const arrowBtn = arrowSvg ? arrowSvg.closest('button') : null;
    if (arrowBtn && arrowBtn.parentNode === rightBtns) rightBtns.insertBefore(gearBtn, arrowBtn);
    else rightBtns.appendChild(gearBtn);
}

/** Compact_Command_Bar shows the settings as a popover; it reads these two CSS variables. */
function positionCompactPopover(modContainer, gearBtn) {
    const rect = gearBtn.getBoundingClientRect();
    const width = Math.min(280, window.innerWidth - 16);
    let top = rect.bottom + 6;
    if (top + 420 > window.innerHeight) top = Math.max(8, rect.top - 426);
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    modContainer.style.setProperty('--ps-popover-top', `${top}px`);
    modContainer.style.setProperty('--ps-popover-left', `${left}px`);
}

function setupParameterSelectors(ctx) {
    const { dialogEl, dialogContent, commandName, selectedControlKeys } = ctx;
    ctx.refreshParameterSelectors = () => {
        ensureParameterSelectorStyles();
        const liveContent = dialogEl.querySelector(CONTENT_CONTAINER_SELECTOR) || dialogContent;
        const entries = collectParameterBindings(liveContent);
        const activeHeadings = new Set(entries.map(entry => entry.heading));
        liveContent.querySelectorAll('.ps-v2-param-heading').forEach(heading => {
            if (!activeHeadings.has(heading)) clearParameterHeading(heading);
        });
        const selectedMode = ctx.uiPreferences.saveMode === SAVE_MODE_SELECTED;
        entries.forEach(entry => {
            entry.keys = getParameterSelectionKeys(entry, entries, ctx.commandSettings.controls || []);
            setParameterHeadingState(entry, selectedControlKeys, selectedMode);
            if (selectedMode) bindParameterHeading(entry.heading, commandName, dialogContent, selectedControlKeys, ctx.refreshParameterSelectors);
        });
    };
    ctx.refreshParameterSelectors();
    // One refresh per frame: Plasticity re-renders the dialog many times while a value is dragged.
    let frame = 0;
    const parameterObserver = new MutationObserver(() => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
            frame = 0;
            if (dialogEl.isConnected && dialogEl.pcmcParameterObserver === parameterObserver) ctx.refreshParameterSelectors();
        });
    });
    parameterObserver.observe(dialogContent, { childList: true, subtree: true });
    dialogEl.pcmcParameterObserver = parameterObserver;
}

function bindRememberAndConfirm(ctx) {
    const { dialogEl, dialogContent, commandName, modCheckbox, hotkeyInput } = ctx;
    if (!modCheckbox) return;
    let hasSaved = false;
    const saveOnConfirm = () => {
        if (!dialogEl.isConnected || hasSaved) return;
        hasSaved = true;
        saveCommandSettings(commandName, dialogContent, modCheckbox.checked, hotkeyInput ? hotkeyInput.value : '',
            ctx.selectedControlKeys, loadUiPreferences().saveMode);
    };
    const labelEl = modCheckbox.closest('label');
    if (labelEl) labelEl.addEventListener('click', event => event.stopPropagation());
    restoreCommandSettings(commandName, dialogContent);
    modCheckbox.addEventListener('change', event => saveCommandMetadata(commandName, event.target.checked, hotkeyInput ? hotkeyInput.value : ''));
    const okButton = dialogEl.querySelector('.flex.gap-1.justify-between.items-center button:last-child');
    if (!okButton) return;
    okButton.addEventListener('click', saveOnConfirm, { once: true });
    dialogEl.pcmcSaveOnConfirmCleanup = () => okButton.removeEventListener('click', saveOnConfirm);
}

// ═══════════════════════════════════════════════════════
// Command Hub preset bar: square preset buttons and [+]
// ═══════════════════════════════════════════════════════
const HUB_KEY = 'command_hub_presets';
let missingUiWarned = false;

function getHubCommandKey(commandName) {
    return window.PCMC_Commands?.commandToKey(commandName) || commandName;
}

function hubAbbr(name) {
    const words = name.trim().split(/\s+/);
    if (words.length >= 4) return (words[0][0] + words[1][0] + words[2][0] + words[3][0]).toUpperCase();
    if (words.length === 3) return (words[0][0] + words[1][0] + words[2].substring(0, 2)).toUpperCase();
    if (words.length === 2) return (words[0].substring(0, 2) + words[1].substring(0, 2)).toUpperCase();
    return name.substring(0, 4).toUpperCase();
}

function hubHue(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
    return ((hash % 360) + 360) % 360;
}

function readHubPresets(commandName) {
    try {
        const data = api && api.storage ? api.storage.get(HUB_KEY) : null;
        const commandKey = getHubCommandKey(commandName);
        return (data && data[commandKey]) ? data[commandKey] : {};
    } catch (e) { return {}; }
}

/** Saves through the Command Hub API when present and checks that the preset really landed in storage. */
function writeHubPreset(commandName, name, data) {
    try {
        const commandKey = getHubCommandKey(commandName);
        if (window.CommandHub && typeof window.CommandHub.addPreset === 'function') {
            window.CommandHub.addPreset(commandKey, name, data);
        } else {
            if (!api || !api.storage) throw new Error('Plasticity storage is unavailable');
            const all = api.storage.get(HUB_KEY) || {};
            all[commandKey] = all[commandKey] || {};
            all[commandKey][name] = data;
            api.storage.set(HUB_KEY, all);
            window.dispatchEvent(new CustomEvent('cmdhub:presets-updated', { detail: { command: commandKey } }));
        }
        const saved = api && api.storage ? api.storage.get(HUB_KEY) : null;
        if (!saved || !saved[commandKey] || !Object.prototype.hasOwnProperty.call(saved[commandKey], name)) {
            throw new Error('Preset was not found in Command Hub storage after saving');
        }
        return true;
    } catch (error) {
        console.error('[PCMC] [Persistent Settings] Could not save Command Hub preset:', error);
        return false;
    }
}

function showUiToast(message, type) {
    if (window.PCMC_UI && typeof window.PCMC_UI.showToast === 'function') window.PCMC_UI.showToast(message, type);
}

function createDialogInput(placeholder) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'pcmc-input';
    input.style.width = '100%';
    if (placeholder) input.placeholder = placeholder;
    if (window.PCMC_UI && window.PCMC_UI.preventGlobalHotkeys) window.PCMC_UI.preventGlobalHotkeys(input);
    return input;
}

function createDialogHeading(text, isHint) {
    const heading = document.createElement('h3');
    heading.textContent = text;
    heading.style.margin = isHint ? '8px 0 0 0' : '0';
    if (isHint) { heading.style.fontSize = '12px'; heading.style.opacity = '0.7'; }
    return heading;
}

function createDialogButtons(onCancel, onOk) {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex; justify-content:flex-end; gap:10px; margin-top:8px;';
    const makeButton = (labelKey, className, onClick) => {
        const button = document.createElement('button');
        button.textContent = t(labelKey);
        button.className = className;
        button.onclick = onClick;
        return button;
    };
    row.append(makeButton('btn_cancel', 'pcmc-btn', onCancel), makeButton('btn_save', 'pcmc-btn pcmc-btn-primary', onOk));
    return row;
}

/** Asks for a preset name and optional keys. Requires PCMC_UI styles; the caller checks for it. */
function askForPresetName(callback) {
    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.5); z-index:100100; display:flex; justify-content:center; align-items:center;';
    const win = document.createElement('div');
    win.className = 'pcmc-window';
    win.style.cssText = 'width:300px; padding:20px; box-shadow:0 10px 40px rgba(0,0,0,0.8); display:flex; flex-direction:column; gap:12px;';
    const nameInput = createDialogInput('');
    const keysInput = createDialogInput(t('ph_keys_example'));
    const onOk = () => {
        const name = nameInput.value.trim();
        const keys = keysInput.value.trim().toUpperCase();
        if (keys && !parseHotkey(keys)) { showUiToast(t('msg_keys_invalid'), 'error'); keysInput.focus(); return; }
        overlay.remove();
        if (name) callback(name, keys);
    };
    const onKey = event => { if (event.key === 'Enter') onOk(); else if (event.key === 'Escape') overlay.remove(); };
    nameInput.onkeydown = onKey;
    keysInput.onkeydown = onKey;
    const btnRow = createDialogButtons(() => overlay.remove(), onOk);
    win.append(createDialogHeading(t('ph_preset_name')), nameInput, createDialogHeading(t('ph_simulate_keys'), true), keysInput, btnRow);
    overlay.appendChild(win);
    document.body.appendChild(overlay);
    nameInput.focus();
}

function ensurePresetBarStyles() {
    if (document.getElementById('cmdhub-dialog-css')) return;
    const css = document.createElement('style');
    css.id = 'cmdhub-dialog-css';
    css.textContent = `
        .cmdhub-dialog-bar{display:flex;align-items:center;gap:5px;padding:4px 0 2px;flex-wrap:wrap;max-width:282px}
        .cmdhub-dbtn{width:30px;height:30px;border-radius:6px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.06);color:rgba(255,255,255,.75);font-size:8px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:all .15s ease;font-family:sans-serif;line-height:1;letter-spacing:-.5px;flex-shrink:0}
        .cmdhub-dbtn:hover{border-color:rgb(var(--accent-500)/.5);background:rgb(var(--accent-600)/.25);color:#fff;transform:scale(1.08);box-shadow:0 2px 8px rgba(0,0,0,.3)}
        .cmdhub-dbtn:active{transform:scale(.95)}
        .cmdhub-dbtn.cmdhub-active{border-color:rgb(var(--accent-500));background:rgb(var(--accent-600)/.4);box-shadow:0 0 0 1px rgb(var(--accent-500)/.3)}
        .cmdhub-dadd{border-style:dashed;border-color:rgba(255,255,255,.15);background:transparent;color:rgba(255,255,255,.25)}
        .cmdhub-dadd:hover{border-color:rgb(var(--accent-400)/.6);background:rgb(var(--accent-600)/.12);color:rgb(var(--accent-400));transform:scale(1.08)}
    `;
    document.head.appendChild(css);
}

function createPresetButton(ctx, bar, name, preset) {
    const btn = document.createElement('button');
    btn.className = 'cmdhub-dbtn';
    btn.textContent = hubAbbr(name);
    const hue = hubHue(name);
    btn.style.borderColor = `hsl(${hue},45%,40%)`;
    btn.style.background = `hsla(${hue},40%,30%,0.3)`;
    btn.style.color = `hsl(${hue},60%,75%)`;
    btn.title = name;
    btn.addEventListener('click', event => {
        event.stopPropagation();
        event.preventDefault();
        window.__pcmc_active_preset = { command: ctx.commandName, data: preset, createdAt: Date.now() };
        restoreCommandSettings(ctx.commandName, ctx.dialogContent);
        bar.querySelectorAll('.cmdhub-dbtn').forEach(item => item.classList.remove('cmdhub-active'));
        btn.classList.add('cmdhub-active');
    });
    return btn;
}

function savePresetFromDialog(ctx, name, keys) {
    const liveContent = ctx.dialogEl.querySelector(CONTENT_CONTAINER_SELECTOR) || ctx.dialogContent;
    const presetData = { controls: extractCurrentControls(liveContent, []), _ts: Date.now() };
    if (keys) presetData.keys = keys;
    if (!writeHubPreset(ctx.commandName, name, presetData)) {
        showUiToast(t('msg_preset_failed'), 'error');
        return;
    }
    ctx.refreshPresetBar();
    showUiToast(t('msg_preset_saved'), 'success');
}

function createAddPresetButton(ctx) {
    const addBtn = document.createElement('button');
    addBtn.className = 'cmdhub-dbtn cmdhub-dadd';
    addBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';
    addBtn.title = t('btn_save_preset');
    addBtn.addEventListener('click', event => {
        event.stopPropagation();
        event.preventDefault();
        askForPresetName((name, keys) => savePresetFromDialog(ctx, name, keys));
    });
    return addBtn;
}

/** Without PCMC_UI there is no name dialog, so the [+] button is left out and the reason is logged once. */
function warnMissingUiOnce() {
    if (missingUiWarned) return;
    missingUiWarned = true;
    console.warn('[PCMC] [Persistent Settings v2] PCMC_UI is not loaded: saving new presets from the dialog is unavailable.');
}

function sortPresetNames(presets) {
    return Object.keys(presets).sort((a, b) => ((presets[a] && presets[a]._ts) || 0) - ((presets[b] && presets[b]._ts) || 0));
}

function renderPresetBar(ctx, bar, divider) {
    bar.replaceChildren();
    const presets = readHubPresets(ctx.commandName);
    const names = sortPresetNames(presets);
    names.forEach(name => bar.appendChild(createPresetButton(ctx, bar, name, presets[name])));
    if (window.PCMC_UI) bar.appendChild(createAddPresetButton(ctx));
    else warnMissingUiOnce();
    const showInPanel = names.length > 0 && ctx.uiPreferences.showPresets;
    const settingsOpen = ctx.modContainer.classList.contains('ps-settings-open');
    if (showInPanel) {
        ctx.visibleSections.prepend(divider);
        ctx.visibleSections.prepend(bar);
    } else {
        ctx.modContainer.appendChild(bar);
        ctx.modContainer.appendChild(divider);
    }
    bar.hidden = !showInPanel && !settingsOpen;
    divider.hidden = !showInPanel && !settingsOpen;
}

function setupPresetBar(ctx) {
    ensurePresetBarStyles();
    const bar = document.createElement('div');
    bar.className = 'cmdhub-dialog-bar';
    bar.hidden = !ctx.uiPreferences.showPresets;
    const divider = document.createElement('div');
    divider.className = 'h-px w-full bg-black-100-alpha my-2';
    ctx.refreshPresetBar = () => renderPresetBar(ctx, bar, divider);
    ctx.refreshPresetBar();
    updateVisibleSections(ctx);
    // Presets may change from Command Hub or another window while the dialog is open.
    const onHubUpdate = () => { if (ctx.dialogEl.isConnected) ctx.refreshPresetBar(); };
    window.addEventListener('cmdhub:presets-updated', onHubUpdate);
    window.addEventListener('pcmc:presets-updated', onHubUpdate);
    ctx.dialogEl.pcmcPresetCleanup = () => {
        window.removeEventListener('cmdhub:presets-updated', onHubUpdate);
        window.removeEventListener('pcmc:presets-updated', onHubUpdate);
    };
}

// ═══════════════════════════════════════════════════════
// Advanced section: load, reset, export, import, auto-hotkey
// ═══════════════════════════════════════════════════════
/** Uses the PCMC dialog when available, the native confirm otherwise. */
function confirmAction(title, text, onConfirm) {
    const ui = window.PCMC_UI;
    if (ui && typeof ui.showDialog === 'function') {
        ui.showDialog(title, text, [{ label: t('btn_cancel') }, { label: t('btn_confirm'), primary: true, action: onConfirm }]);
        return;
    }
    if (window.confirm(`${title}\n\n${text}`)) onConfirm();
}

function bindAdvancedButtons(ctx) {
    const container = ctx.modContainer;
    const loadButton = container.querySelector('#mod-load-btn');
    if (loadButton) loadButton.addEventListener('click', () => restoreCommandSettings(ctx.commandName, ctx.dialogContent));
    bindResetButton(ctx, container.querySelector('#mod-reset-btn'));
    bindExportButton(container.querySelector('#mod-export-btn'));
    bindImportButton(ctx, container.querySelector('#mod-import-btn'), container.querySelector('#mod-import-file'));
}

function resetCommandSettings(ctx) {
    const settings = loadSettings();
    if (!settings[ctx.commandName]) return;
    settings[ctx.commandName] = {
        controls: [], allControls: [], selectedControlKeys: [],
        rememberSettings: false, rememberAll: false, hotkey: '', presets: {}
    };
    saveSettings(settings);
    ctx.reloadCommandSettings();
    console.log('%c[PCMC] %cPersistent Settings: ' + t('log_del'), 'color: #ed593d; font-weight: bold;', 'color: white;');
    if (ctx.modCheckbox) ctx.modCheckbox.dispatchEvent(new Event('change', { bubbles: true }));
}

function bindResetButton(ctx, resetButton) {
    if (!resetButton) return;
    resetButton.addEventListener('click', () => {
        if (!loadSettings()[ctx.commandName]) return;
        confirmAction(t('confirm_reset_title'), t('confirm_reset_text'), () => resetCommandSettings(ctx));
    });
}

function bindExportButton(exportButton) {
    if (!exportButton) return;
    exportButton.addEventListener('click', () => {
        const dataStr = JSON.stringify(loadSettings(), null, 2);
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([dataStr], { type: 'application/json' }));
        link.download = `${FILE_NAME}.json`;
        link.click();
        URL.revokeObjectURL(link.href);
    });
}

/**
 * Replaces all settings with an imported file. The current settings are backed up first;
 * without a backup nothing is replaced.
 */
function importSettingsText(text) {
    const imported = JSON.parse(text);
    const { rejected } = sanitizeSettings(imported);
    if (rejected.length) throw new Error(`Unsupported settings file format: ${rejected.slice(0, 5).join(', ')}`);
    if (!backupSettingsText(JSON.stringify(loadSettings(), null, 2), 'Settings replaced by import')) {
        throw new Error('Could not back up current settings, import cancelled');
    }
    saveSettings(normalizeImportedSettings(imported));
    flushSettings();
}

function bindImportButton(ctx, importButton, importFileInput) {
    if (!importButton || !importFileInput) return;
    importButton.addEventListener('click', () => confirmAction(t('confirm_import_title'), t('confirm_import_text'), () => importFileInput.click()));
    importFileInput.addEventListener('change', event => {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = loadEvent => {
            event.target.value = null;
            try {
                importSettingsText(loadEvent.target.result);
                ctx.reloadCommandSettings();
                console.log('%c[PCMC] %cPersistent Settings: ' + t('log_imp'), 'color: #ed593d; font-weight: bold;', 'color: white;');
                showUiToast(t('log_imp'), 'success');
            } catch (err) {
                console.error('%c[PCMC] %cPersistent Settings: Import Error: ' + err.message, 'color: #ed593d; font-weight: bold;', 'color: white;');
                showUiToast(t('msg_import_failed'), 'error');
            }
        };
        reader.readAsText(file);
    });
}

/** Turns a keydown into "Ctrl+Shift+B". Returns null for keys that cannot be replayed safely. */
function formatHotkeyEvent(event) {
    const parts = [];
    if (event.ctrlKey) parts.push('Ctrl');
    if (event.altKey) parts.push('Alt');
    if (event.shiftKey) parts.push('Shift');
    if (['Control', 'Alt', 'Shift', 'Meta'].includes(event.key)) return parts.join('+');
    const code = event.code || '';
    const key = code.startsWith('Key') ? code.slice(3) : (code.startsWith('Digit') ? code.slice(5) : (/^F\d{1,2}$/.test(code) ? code : null));
    if (!key) return null;
    const hotkey = [...parts, key].join('+');
    return parseHotkey(hotkey) ? hotkey : null;
}

function bindHotkeyInput(ctx) {
    const { hotkeyInput, commandName } = ctx;
    if (!hotkeyInput) return;
    hotkeyInput.addEventListener('keydown', event => {
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape') { event.target.value = ''; event.target.blur(); return; }
        if (event.key === 'Enter') {
            saveCommandMetadata(commandName, ctx.modCheckbox ? ctx.modCheckbox.checked : false, event.target.value);
            event.target.blur();
            return;
        }
        const hotkey = formatHotkeyEvent(event);
        if (hotkey !== null) event.target.value = hotkey;
    });
}

// ═══════════════════════════════════════════════════════
// Lifecycle: dialog watcher, Macros pause, reload
// ═══════════════════════════════════════════════════════
const injectedDialogs = new Map();
const pendingDialogTimers = new Set();

function trackInjectedDialog(dialogEl, commandName) {
    injectedDialogs.set(dialogEl, commandName);
}

/** Cleans up dialogs that left the DOM. Driven by the single document observer, not one per dialog. */
function sweepRemovedDialogs() {
    injectedDialogs.forEach((commandName, dialogEl) => {
        if (dialogEl.isConnected) return;
        cleanupCommandInjection(dialogEl);
        injectedDialogs.delete(dialogEl);
        if (window.currentPlasticityCommand === commandName) window.currentPlasticityCommand = null;
    });
}

function cancelPendingDialogs() {
    pendingDialogTimers.forEach(clearTimeout);
    pendingDialogTimers.clear();
}

function processDialog(customDialogEl) {
    if (!isModActive()) return;
    const commandName = getCommandNameFromTag(customDialogEl.tagName);
    if (!commandName) return;
    // Help (F1) and AutoFixer read the current command from here.
    window.currentPlasticityCommand = commandName;
    const contentContainer = customDialogEl.querySelector(CONTENT_CONTAINER_SELECTOR);
    if (contentContainer) {
        performInjection(commandName, contentContainer);
        return;
    }
    const innerObserver = new MutationObserver((mutations, observer) => {
        const delayedContent = customDialogEl.querySelector(CONTENT_CONTAINER_SELECTOR);
        if (!delayedContent && isModActive()) return;
        observer.disconnect();
        if (delayedContent && isModActive()) performInjection(commandName, delayedContent);
    });
    innerObserver.observe(customDialogEl, { childList: true, subtree: true });
    setTimeout(() => innerObserver.disconnect(), 5000);
}

function disposeModInstance() {
    if (modDisposed) return;
    flushSettings();
    modDisposed = true;
    cancelPendingDialogs();
    const psApi = window.persistentSettingsAPI;
    if (psApi && psApi.dispose === disposeModInstance && psApi.observer) psApi.observer.disconnect();
    injectedDialogs.forEach((commandName, dialogEl) => cleanupCommandInjection(dialogEl));
    injectedDialogs.clear();
    window.removeEventListener('beforeunload', flushSettings);
    window.removeEventListener('pagehide', flushSettings);
    setPointerHoldTracking(false);
}

// A second copy of the script (reload) replaces the first one instead of running beside it.
const previousPersistentSettingsApi = window.persistentSettingsAPI;
if (previousPersistentSettingsApi && typeof previousPersistentSettingsApi.dispose === 'function') {
    try { previousPersistentSettingsApi.dispose(); } catch (error) { console.error('[PCMC] [Persistent Settings v2] Could not dispose previous instance:', error); }
}

/**
 * Global API for other mods. Macros calls stop() before playback and start() after it:
 * while stopped, no dialog is processed, restored or saved.
 */
window.persistentSettingsAPI = {
    version: MOD_VERSION,
    observer: null,
    targetNode: null,
    config: null,
    isPaused: () => modPaused,
    stop: function() {
        modPaused = true;
        cancelPendingDialogs();
        if (this.observer) this.observer.disconnect();
        console.log('%c[PCMC] %cPersistent Settings: Observer STOPPED by external script.', 'color: #ed593d; font-weight: bold;', 'color: orange;');
    },
    start: function() {
        if (modDisposed) return;
        modPaused = false;
        if (this.observer && this.targetNode && this.config) this.observer.observe(this.targetNode, this.config);
        sweepRemovedDialogs();
        console.log('%c[PCMC] %cPersistent Settings: Observer RESTARTED by external script.', 'color: #ed593d; font-weight: bold;', 'color: lightgreen;');
    },
    restoreSettings: function(commandName, dialogContent) {
        restoreCommandSettings(commandName, dialogContent);
    },
    dispose: disposeModInstance
};

function initModObserver() {
    if (modDisposed) return;
    const targetNode = document.body;
    const observerConfig = { childList: true, subtree: true };
    const processedDialogs = new WeakSet();
    const scheduleDialog = node => {
        if (processedDialogs.has(node)) return;
        processedDialogs.add(node);
        const timer = setTimeout(() => { pendingDialogTimers.delete(timer); processDialog(node); }, 150);
        pendingDialogTimers.add(timer);
    };
    const observer = new MutationObserver(mutations => {
        let removed = false;
        mutations.forEach(mutation => {
            if (mutation.removedNodes.length) removed = true;
            mutation.addedNodes.forEach(node => {
                if (node.nodeType === 1 && node.tagName && node.tagName.endsWith('-DIALOG')) scheduleDialog(node);
            });
        });
        if (removed && injectedDialogs.size) sweepRemovedDialogs();
    });
    observer.observe(targetNode, observerConfig);
    Object.assign(window.persistentSettingsAPI, { observer, targetNode, config: observerConfig });
    window.addEventListener('beforeunload', flushSettings);
    window.addEventListener('pagehide', flushSettings);
    setPointerHoldTracking(true);
    console.log('%c[PCMC] %cPersistent Settings: Initialized.', 'color: #ed593d; font-weight: bold;', 'color: white;');
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { loadTranslations(); initModObserver(); });
} else {
    loadTranslations();
    initModObserver();
}

})();
