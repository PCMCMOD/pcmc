// #lib/ct_presets.js
// Custom Toolbars: visibility presets store and pure visibility resolution helpers.
;(function(root) {
    'use strict';

    const PRESETS_STORAGE_KEY = 'pcmc_custom_toolbars_presets';
    const DEFAULT_PRESET_ID = 'default';
    const SCHEMA_VERSION = 1;
    const MAX_NAME_LEN = 64;

    /** Trims and normalizes a user-entered preset name. */
    function sanitizeName(raw) {
        return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LEN);
    }

    /** Deduplicates and sorts an array of panel IDs. */
    function normalizeIdList(list) {
        if (!Array.isArray(list)) return [];
        const clean = list.map((v) => String(v || '').trim()).filter(Boolean);
        return [...new Set(clean)].sort();
    }

    /** True when a panel instance or saved panel data is currently hidden. */
    function isPanelHidden(panel) {
        if (!panel) return false;
        if (panel._behavior && typeof panel._behavior.isHidden === 'boolean') return panel._behavior.isHidden;
        if (panel.behavior && typeof panel.behavior.isHidden === 'boolean') return panel.behavior.isHidden;
        return Boolean(panel.isHidden);
    }

    /** Extracts visible or hidden panel IDs from live panels for the requested preset mode. */
    function buildPresetPanelIds(panels, mode) {
        const list = Array.isArray(panels) ? panels : [];
        const pickVisible = mode === 'whitelist';
        return normalizeIdList(
            list.filter((p) => p && p.id && (pickVisible ? !isPanelHidden(p) : isPanelHidden(p))).map((p) => p.id),
        );
    }

    /** Computes desired visibility map ({ [panelId]: boolean }) for all known panel IDs. */
    function resolvePanelVisibility(preset, panelIds) {
        const set = new Set(normalizeIdList(preset && preset.panels));
        const isWhitelist = preset && preset.mode === 'whitelist';
        const result = {};
        (panelIds || []).forEach((id) => {
            if (!id) return;
            result[id] = isWhitelist ? set.has(id) : !set.has(id);
        });
        return result;
    }

    /** Returns true when current live panel visibility matches the preset's resolved visibility. */
    function isVisibilityMatchingPreset(panels, preset) {
        if (!preset) return false;
        const list = (Array.isArray(panels) ? panels : []).filter((p) => p && p.id);
        const desired = resolvePanelVisibility(preset, list.map((p) => p.id));
        return list.every((p) => !isPanelHidden(p) === Boolean(desired[p.id]));
    }

    function createDefaultPreset(panels) {
        return {
            id: DEFAULT_PRESET_ID,
            name: 'Default',
            mode: 'blacklist',
            panels: buildPresetPanelIds(panels, 'blacklist'),
        };
    }

    function normalizePreset(raw) {
        if (!raw || typeof raw !== 'object') return null;
        const id = String(raw.id || '').trim();
        if (!id) return null;
        const isDefault = id === DEFAULT_PRESET_ID;
        const name = isDefault ? 'Default' : sanitizeName(raw.name);
        if (!name) return null;
        const mode = raw.mode === 'whitelist' ? 'whitelist' : 'blacklist';
        return { id, name, mode, panels: normalizeIdList(raw.panels) };
    }

    /** Validates and upgrades raw storage data into a consistent v1 presets store. */
    function normalizeStore(raw, panels = []) {
        const seen = new Set();
        const rawList = raw && Array.isArray(raw.presets) ? raw.presets : [];
        const presets = rawList.map(normalizePreset).filter((p) => {
            if (!p || seen.has(p.id)) return false;
            seen.add(p.id);
            return true;
        });
        if (!seen.has(DEFAULT_PRESET_ID)) presets.unshift(createDefaultPreset(panels));
        const activeId = raw && typeof raw.activePresetId === 'string' && presets.some((p) => p.id === raw.activePresetId)
            ? raw.activePresetId
            : DEFAULT_PRESET_ID;
        return { version: SCHEMA_VERSION, activePresetId: activeId, presets };
    }

    /** Reads the presets store via api.storage, initializing the Default preset if missing. */
    function loadStore(storage, panels = []) {
        try {
            const raw = storage && typeof storage.get === 'function' ? storage.get(PRESETS_STORAGE_KEY) : null;
            return normalizeStore(raw, panels);
        } catch (e) {
            return normalizeStore(null, panels);
        }
    }

    /** Persists the presets store via api.storage. */
    function saveStore(storage, store) {
        if (!storage || typeof storage.set !== 'function') return false;
        try {
            const clean = normalizeStore(store);
            return storage.set(PRESETS_STORAGE_KEY, clean) !== false;
        } catch (e) {
            return false;
        }
    }

    function hasDuplicateName(presets, name, ignoreId = null) {
        const target = name.toLowerCase();
        return presets.some((p) => p.id !== ignoreId && p.name.toLowerCase() === target);
    }

    /** Creates a new visibility preset and activates it in the returned store. */
    function createPreset(store, { name, mode = 'whitelist', panels = [] }) {
        const cleanName = sanitizeName(name);
        if (!cleanName) return { ok: false, errorKey: 'lbl_preset_err_empty' };
        if (hasDuplicateName(store.presets, cleanName)) return { ok: false, errorKey: 'lbl_preset_err_dup' };
        const preset = {
            id: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: cleanName,
            mode: mode === 'blacklist' ? 'blacklist' : 'whitelist',
            panels: normalizeIdList(panels),
        };
        const next = { ...store, activePresetId: preset.id, presets: [...store.presets, preset] };
        return { ok: true, store: next, preset };
    }

    /** Updates an existing preset's name, mode, or panel list. */
    function updatePreset(store, id, patch = {}) {
        const existing = store.presets.find((p) => p.id === id);
        if (!existing) return { ok: false, errorKey: 'lbl_preset_err_not_found' };
        let nextName = existing.name;
        if (patch.name !== undefined && id !== DEFAULT_PRESET_ID) {
            nextName = sanitizeName(patch.name);
            if (!nextName) return { ok: false, errorKey: 'lbl_preset_err_empty' };
            if (hasDuplicateName(store.presets, nextName, id)) return { ok: false, errorKey: 'lbl_preset_err_dup' };
        }
        const updated = {
            ...existing,
            name: nextName,
            mode: patch.mode ? (patch.mode === 'blacklist' ? 'blacklist' : 'whitelist') : existing.mode,
            panels: patch.panels !== undefined ? normalizeIdList(patch.panels) : existing.panels,
        };
        const next = { ...store, presets: store.presets.map((p) => (p.id === id ? updated : p)) };
        return { ok: true, store: next, preset: updated };
    }

    /** Deletes a custom preset; the base Default preset is protected. */
    function deletePreset(store, id) {
        if (id === DEFAULT_PRESET_ID) return { ok: false, errorKey: 'lbl_preset_err_protected' };
        if (!store.presets.some((p) => p.id === id)) return { ok: false, errorKey: 'lbl_preset_err_not_found' };
        const presets = store.presets.filter((p) => p.id !== id);
        const activePresetId = store.activePresetId === id ? DEFAULT_PRESET_ID : store.activePresetId;
        return { ok: true, store: { ...store, activePresetId, presets } };
    }

    /** Sets the active preset ID when it exists in the store. */
    function setActivePreset(store, id) {
        if (!store.presets.some((p) => p.id === id)) return store;
        return { ...store, activePresetId: id };
    }

    /** Finds a preset by exact ID or case-insensitive name. */
    function findPreset(store, idOrName) {
        const query = String(idOrName || '').trim().toLowerCase();
        if (!query || !store || !Array.isArray(store.presets)) return null;
        return store.presets.find((p) => p.id.toLowerCase() === query || p.name.toLowerCase() === query) || null;
    }

    /** Returns the next preset in cyclic order after currentId. */
    function nextPreset(store, currentId) {
        const list = store && Array.isArray(store.presets) ? store.presets : [];
        if (!list.length) return null;
        const idx = list.findIndex((p) => p.id === (currentId || store.activePresetId));
        return list[(idx + 1 + list.length) % list.length];
    }

    const apiObj = {
        PRESETS_STORAGE_KEY,
        DEFAULT_PRESET_ID,
        SCHEMA_VERSION,
        sanitizeName,
        isPanelHidden,
        buildPresetPanelIds,
        resolvePanelVisibility,
        isVisibilityMatchingPreset,
        normalizeStore,
        loadStore,
        saveStore,
        createPreset,
        updatePreset,
        deletePreset,
        setActivePreset,
        findPreset,
        nextPreset,
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = apiObj;
    } else if (root) {
        const CT = root.PCMC_CT = root.PCMC_CT || {};
        CT.presets = apiObj;
    }
})(typeof window !== 'undefined' ? window : null);
