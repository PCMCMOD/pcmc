/**
 * @fileoverview Pure storage & config resolver for Mod Manager on/off presets.
 * Stores named mod enable/disable profiles in Mods_data/Storage/mod_presets.json.
 * Supports blacklist mode (default profile: new mods enabled) and whitelist mode
 * (strict profiles: only explicitly enabled mods + locked core mods are loaded).
 */
'use strict';

const fs = require('fs');
const path = require('path');

const SCHEMA_VERSION = 1;
const DEFAULT_PRESET_ID = 'default';
const MAX_NAME_LEN = 64;

/** Sanitizes a preset name by trimming whitespace and collapsing control chars. */
function normalizeName(raw) {
    return String(raw || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, MAX_NAME_LEN);
}

/** Filters a raw config map down to clean boolean entries. */
function normalizeFilesMap(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [k, v] of Object.entries(raw)) {
        if (typeof k === 'string' && k && typeof v === 'boolean') out[k] = v;
    }
    return out;
}

/** Normalizes a single preset entry into a predictable shape. */
function normalizePreset(raw) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null;
    const isDefault = raw.id === DEFAULT_PRESET_ID;
    const mode = raw.mode === 'whitelist' && !isDefault ? 'whitelist' : 'blacklist';
    return {
        id: raw.id,
        name: normalizeName(raw.name) || (isDefault ? 'Default' : raw.id),
        mode,
        files: normalizeFilesMap(raw.files),
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
    };
}

/** Builds a fresh store seeded with the default preset from the current mods_config. */
function createDefaultStore(initialConfig = {}) {
    return {
        version: SCHEMA_VERSION,
        activePresetId: DEFAULT_PRESET_ID,
        presets: [{
            id: DEFAULT_PRESET_ID,
            name: 'Default',
            mode: 'blacklist',
            files: normalizeFilesMap(initialConfig),
            updatedAt: new Date().toISOString(),
        }],
    };
}

/** Loads presets store from disk, falling back to a default store seeded from initialConfig. */
function loadPresetsStore(filePath, initialConfig = {}) {
    if (!filePath || !fs.existsSync(filePath)) return createDefaultStore(initialConfig);
    try {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        const list = Array.isArray(parsed && parsed.presets)
            ? parsed.presets.map(normalizePreset).filter(Boolean)
            : [];
        const hasDefault = list.some((p) => p.id === DEFAULT_PRESET_ID);
        if (!hasDefault) list.unshift(createDefaultStore(initialConfig).presets[0]);
        const activeId = list.some((p) => p.id === parsed.activePresetId) ? parsed.activePresetId : DEFAULT_PRESET_ID;
        return { version: SCHEMA_VERSION, activePresetId: activeId, presets: list };
    } catch (e) {
        return createDefaultStore(initialConfig);
    }
}

/** Saves presets store to disk atomically via a temp file. Returns true on success. */
function savePresetsStore(filePath, store) {
    if (!filePath || !store) return false;
    try {
        const dir = path.dirname(filePath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const tmp = `${filePath}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(store, null, 2) + '\n', 'utf-8');
        fs.renameSync(tmp, filePath);
        return true;
    } catch (e) {
        return false;
    }
}

/** Resolves effective on/off config for all known files while keeping locked core files enabled. */
function resolvePresetConfig(preset, allFileKeys = [], lockedKeys = new Set()) {
    const result = {};
    const files = (preset && preset.files) || {};
    const isWhitelist = Boolean(preset && preset.mode === 'whitelist');
    for (const key of allFileKeys) {
        if (lockedKeys.has(key)) {
            result[key] = true;
        } else {
            result[key] = isWhitelist ? files[key] === true : files[key] !== false;
        }
    }
    return result;
}

/** Builds a compact files map to persist inside a preset from the current tree selection. */
function buildPresetFiles(currentConfig, mode, allFileKeys = [], lockedKeys = new Set()) {
    const out = {};
    const isWhitelist = mode === 'whitelist';
    for (const key of allFileKeys) {
        if (lockedKeys.has(key)) continue;
        const enabled = currentConfig[key] !== false;
        if (isWhitelist && enabled) out[key] = true;
        if (!isWhitelist && !enabled) out[key] = false;
    }
    return out;
}

/** Returns true when currentConfig matches the resolved state of preset across allFileKeys. */
function isConfigMatchingPreset(currentConfig, preset, allFileKeys = [], lockedKeys = new Set()) {
    if (!preset) return false;
    const expected = resolvePresetConfig(preset, allFileKeys, lockedKeys);
    for (const key of allFileKeys) {
        if (lockedKeys.has(key)) continue;
        if ((currentConfig[key] !== false) !== expected[key]) return false;
    }
    return true;
}

/** Checks whether another preset already uses the given case-insensitive name. */
function hasDuplicateName(store, name, excludeId = null) {
    const target = normalizeName(name).toLowerCase();
    return Boolean(target && store.presets.some((p) => p.id !== excludeId && p.name.toLowerCase() === target));
}

/** Creates a unique preset ID from its human name. */
function generatePresetId(name, existingIds) {
    const slug = normalizeName(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'preset';
    let candidate = `${slug}-${Date.now().toString(36)}`;
    while (existingIds.has(candidate) || candidate === DEFAULT_PRESET_ID) {
        candidate = `${slug}-${Math.random().toString(36).slice(2, 7)}`;
    }
    return candidate;
}

/** Adds a new preset to the store and sets it as active. */
function createPreset(store, { name, mode = 'whitelist', files = {} }) {
    const cleanName = normalizeName(name);
    if (!cleanName) return { ok: false, errorKey: 'preset_err_empty_name' };
    if (hasDuplicateName(store, cleanName)) return { ok: false, errorKey: 'preset_err_dup_name' };
    const id = generatePresetId(cleanName, new Set(store.presets.map((p) => p.id)));
    const preset = {
        id,
        name: cleanName,
        mode: mode === 'blacklist' ? 'blacklist' : 'whitelist',
        files: normalizeFilesMap(files),
        updatedAt: new Date().toISOString(),
    };
    return {
        ok: true,
        preset,
        store: { ...store, activePresetId: id, presets: [...store.presets, preset] },
    };
}

/** Updates an existing preset's files, name, or mode. */
function updatePreset(store, id, patch = {}) {
    const existing = store.presets.find((p) => p.id === id);
    if (!existing) return { ok: false, errorKey: 'preset_err_not_found' };
    const isDefault = id === DEFAULT_PRESET_ID;
    const nextName = (!isDefault && patch.name !== undefined) ? normalizeName(patch.name) : existing.name;
    if (!nextName) return { ok: false, errorKey: 'preset_err_empty_name' };
    if (nextName !== existing.name && hasDuplicateName(store, nextName, id)) {
        return { ok: false, errorKey: 'preset_err_dup_name' };
    }
    const nextMode = (!isDefault && patch.mode !== undefined)
        ? (patch.mode === 'blacklist' ? 'blacklist' : 'whitelist')
        : existing.mode;
    const updated = {
        ...existing,
        name: nextName,
        mode: nextMode,
        files: patch.files !== undefined ? normalizeFilesMap(patch.files) : existing.files,
        updatedAt: new Date().toISOString(),
    };
    return {
        ok: true,
        preset: updated,
        store: { ...store, presets: store.presets.map((p) => (p.id === id ? updated : p)) },
    };
}

/** Deletes a user preset by ID. The default preset cannot be deleted. */
function deletePreset(store, id) {
    if (!id || id === DEFAULT_PRESET_ID) return { ok: false, errorKey: 'preset_err_protected' };
    if (!store.presets.some((p) => p.id === id)) return { ok: false, errorKey: 'preset_err_not_found' };
    const presets = store.presets.filter((p) => p.id !== id);
    const activePresetId = store.activePresetId === id ? DEFAULT_PRESET_ID : store.activePresetId;
    return { ok: true, store: { ...store, activePresetId, presets } };
}

/** Sets activePresetId in store when the target preset exists. */
function setActivePreset(store, id) {
    const exists = store.presets.some((p) => p.id === id);
    return { ...store, activePresetId: exists ? id : DEFAULT_PRESET_ID };
}

/** Finds a preset by exact ID or case-insensitive name. */
function findPreset(store, idOrName) {
    if (!store || !idOrName) return null;
    const q = String(idOrName).trim().toLowerCase();
    return store.presets.find((p) => p.id === idOrName || p.name.toLowerCase() === q) || null;
}

module.exports = {
    SCHEMA_VERSION,
    DEFAULT_PRESET_ID,
    normalizeName,
    createDefaultStore,
    loadPresetsStore,
    savePresetsStore,
    resolvePresetConfig,
    buildPresetFiles,
    isConfigMatchingPreset,
    createPreset,
    updatePreset,
    deletePreset,
    setActivePreset,
    findPreset,
};
