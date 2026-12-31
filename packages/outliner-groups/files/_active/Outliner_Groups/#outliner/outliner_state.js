// #outliner/outliner_state.js
// Реактивное состояние Outliner_Groups
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};

    const STATE = {
        settings: {
            colors: {},
            options: {
                colorText: false,
                autoColoringEnabled: true,
                stickyHeader: true,
                stickyBgOpacity: 85,
                stickyBgBlur: 8,
                overrideBg: false,
                bgOpacity: 100,
                bgBlur: 0,
                borderColor: '#444444',
                borderOpacity: 100
            }
        },
        isPanelFirstTimeOpened: true,
        isInitialized: false,
        collapsedNodes: new Set(),
        expandedNodes: new Set(),
        presetsState: {
            editingPreset: null
        }
    };

    function getDocKey() {
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return "default";
        const uuid = typeof Bridge.getUUID === 'function' ? Bridge.getUUID() : null;
        if (uuid) return uuid;

        if (Bridge.db && Bridge.db.history && Bridge.db.history.head) {
            return "head_" + Bridge.db.history.head;
        }
        return "default";
    }

    function saveSettings() {
        if (S.Storage) {
            S.Storage.set(S.CONFIG.STORAGE_FILE, STATE.settings);
        }
        window.dispatchEvent(new CustomEvent('pcmc-settings-changed', {
            detail: { mod: 'Outliner_Groups', settings: STATE.settings }
        }));
    }

    /** Takes only known options of the right type and string colors, whatever the file or import contains. */
    function mergeSettings(source) {
        const { settings } = STATE;
        if (!source || typeof source !== 'object') throw new TypeError('Settings must be an object');
        const colors = Object.entries(source.colors || {}).filter(([, color]) => typeof color === 'string');
        settings.colors = { ...settings.colors, ...Object.fromEntries(colors) };
        Object.keys(settings.options).forEach((key) => {
            const value = source.options?.[key];
            if (typeof value !== typeof settings.options[key] || Number.isNaN(value)) return;
            settings.options[key] = typeof value === 'number' ? Math.min(100, Math.max(0, value)) : value;
        });
    }

    function loadSettings() {
        const loaded = S.Storage?.get(S.CONFIG.STORAGE_FILE, null);
        if (loaded && typeof loaded === 'object') mergeSettings(loaded);
    }

    S.STATE = STATE;
    S.getDocKey = getDocKey;
    S.saveSettings = saveSettings;
    S.loadSettings = loadSettings;
    S.mergeSettings = mergeSettings;
})();

