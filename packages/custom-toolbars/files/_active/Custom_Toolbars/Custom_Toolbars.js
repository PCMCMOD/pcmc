/**
 * Custom Toolbars: user-defined floating toolbars with commands, presets, groups and labels.
 * Panels are rendered by the shared Toolbar Engine (_PCMC_Core); this file owns storage, the manager
 * button, command registration and the hidden mini-games.
 */

(function() {
    'use strict';
    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';
    let api = window.__plasticity_mods_api;

    const MOD_NAME = 'CustomToolbars';
    const OWNER = 'custom_toolbars';
    const STORAGE_KEY = 'pcmc_custom_toolbars';
    const MANAGER_COMMAND = 'command:pcmc-mod:custom-toolbars';
    const COMMANDS_RETRY_MS = 100;
    // PCMC_Commands is a core module; if it is still missing after this, it is disabled and retrying is pointless.
    const COMMANDS_MAX_RETRIES = 100;
    const GAMES_DIR = '#games';
    const EASTER_EGG_ITEMS = 100;
    const EASTER_EGG_COLS = 10;

    const langData = {
        "lbl_commands": "Commands",
        "lbl_custom_panels": "Custom Panels",
        "lbl_add_command": "Command",
        "lbl_settings": "Settings",
        "lbl_done": "Done",
        "lbl_create_panel": "Create New Panel",
        "lbl_panel_settings": "Panel Settings",
        "lbl_panel_name": "Name",
        "lbl_icon_size": "Icon size",
        "lbl_btn_size": "Button size",
        "lbl_gap": "Gap",
        "lbl_padding": "Padding",
        "lbl_panel_color": "Panel color",
        "lbl_icon_color": "Icon color",
        "lbl_opacity": "Opacity",
        "lbl_lock_panel": "Lock panel in place",
        "lbl_close": "Close",
        "lbl_delete_panel": "Delete Panel",
        "lbl_manage_panels": "Manage Panels",
        "lbl_no_panels": "You haven't created any panels yet.",
        "lbl_panel_title": "Panel",
        "lbl_buttons_count": "Buttons:",
        "lbl_unlock": "Unlock",
        "lbl_lock": "Lock",
        "lbl_stop_edit": "Stop editing",
        "lbl_edit": "Edit",
        "lbl_delete": "Delete",
        "lbl_show": "Show",
        "lbl_hide": "Hide",
        "lbl_delete_confirm_title": "Delete Panel",
        "lbl_delete_confirm_msg": "Are you sure you want to delete panel",
        "lbl_yes_delete": "Yes, delete",
        "lbl_cancel": "Cancel",
        "lbl_save": "Save",
        "lbl_command_added": "Command added",
        "lbl_behavior": "Behavior",
        "lbl_attach_to": "Attach to",
        "lbl_attach_none": "None",
        "lbl_attach_left": "Left Sidebar",
        "lbl_attach_right": "Right Sidebar",
        "lbl_cleanup": "Clean up dead commands",
        "lbl_duplicate_panel": "Duplicate panel",
        "lbl_separators": "Separators",
        "lbl_sep_length": "Separator length (%)",
        "lbl_sep_thickness": "Separator thickness",
        "lbl_sep_color": "Separator color",
        "lbl_panel_border_color": "Panel border color",
        "lbl_panel_border_width": "Panel border width",
        "lbl_btn_border_color": "Button border color",
        "lbl_make_master": "Make master panel",
        "lbl_import_master": "Import style from master",
        "lbl_sync": "Sync",
        "lbl_style_mode": "Style mode",
        "lbl_geometry_corners": "Geometry & Corners",
        "lbl_panel_radius": "Panel corner radius",
        "lbl_btn_radius": "Button corner radius",
        "lbl_shadow_intensity": "Shadow intensity",
        "lbl_grid_sizes": "Grid sizes",
        "lbl_auto_close_groups": "Auto-close groups on click",
        "lbl_style_native": "Default",
        "lbl_style_solid": "Solid Dark",
        "lbl_style_ghost": "Minimalist (Ghost)",
        "lbl_style_custom": "Custom Colors",
        "lbl_btn_bg_color": "Button background color",
        "lbl_rename_tip": "Double-click to rename",
        "lbl_drag_tip": "Drag this area to move the panel",
        "lbl_spacer_tip": "Invisible spacer cell",
        "lbl_separator_tip": "Thin separator line",
        "lbl_add_label": "Add text label",
        "lbl_enter_label_text": "Enter label text:",
        "lbl_text": "Text",
        "lbl_add_group": "Add dropdown group",
        "lbl_double_click_expand_tip": "Double-click to expand panel",
        "lbl_double_click_collapse_tip": "Double-click to collapse panel",
        "lbl_double_click_edit_text_tip": "Double-click to edit text",
        "lbl_edit_label_text": "Edit label text:",
        "lbl_group": "Group",
        "lbl_add_command_to_group": "Add command to group",
        "lbl_add_mode_finished": "Add mode finished",
        "lbl_appearance_style": "Appearance (Style)",
        "lbl_hide_btn_bg": "Hide button background:",
        "lbl_panel_bg": "Panel background:",
        "lbl_icon_color_colon": "Icon color:",
        "lbl_inherit_panel_bg": "Inherit theme (panel background):",
        "lbl_inherit_btn_bg": "Inherit theme (button background):",
        "lbl_inherit_icon_color": "Inherit theme (icon color):",
        "lbl_style_copied": "Style successfully copied from master panel",
        "lbl_to_panel": "To panel",
        "lbl_button_settings": "Button Settings",
        "lbl_command": "Command",
        "lbl_preset": "Preset",
        "lbl_visual_group": "Visual Group",
        "lbl_group_styling": "Background styling:",
        "lbl_none": "None",
        "lbl_new_group": "+ New Group...",
        "lbl_enter_group_name": "Enter group name:",
        "lbl_orientation": "Orientation:",
        "lbl_orient_auto": "Auto (by shape)",
        "lbl_orient_horizontal": "Horizontal",
        "lbl_orient_vertical": "Vertical",
        "lbl_custom_panels_subtitle": "Custom Panels",
        "lbl_mod_panels_subtitle": "Mod Panels",
        "lbl_label_clickable": "Clickable",
        "lbl_label_edge_collapse_note": "Locked: edge label is used to collapse/expand the panel",
        "lbl_pick_command": "Pick command",
        "lbl_clear_command": "Clear command",
        "lbl_preset_default": "Default",
        "lbl_preset_btn_new": "New",
        "lbl_preset_new_title": "New Panel Preset",
        "lbl_preset_rename_title": "Rename Preset",
        "lbl_preset_delete_title": "Delete Preset",
        "lbl_preset_delete_text": "Delete preset \"{name}\"?",
        "lbl_preset_overwrite_default_title": "Overwrite Default Preset",
        "lbl_preset_overwrite_default_text": "Overwrite the base \"Default\" preset with current panel visibility? Click \"New\" to save as a separate preset.",
        "lbl_preset_name_placeholder": "e.g. Training",
        "lbl_preset_strict_mode": "Strict mode (only currently visible panels)",
        "lbl_preset_strict_hint": "Newly created panels will stay hidden when this preset is applied.",
        "lbl_preset_tip_select": "Select panel visibility preset",
        "lbl_preset_tip_save": "Save current panel visibility to selected preset",
        "lbl_preset_tip_new": "Create new preset from current panel visibility",
        "lbl_preset_tip_rename": "Rename preset",
        "lbl_preset_tip_delete": "Delete preset",
        "lbl_preset_msg_applied": "Panel preset: \"{name}\"",
        "lbl_preset_msg_saved": "Preset \"{name}\" saved.",
        "lbl_preset_msg_created": "Preset \"{name}\" created.",
        "lbl_preset_msg_renamed": "Preset renamed to \"{name}\".",
        "lbl_preset_msg_deleted": "Preset \"{name}\" deleted.",
        "lbl_preset_err_empty": "Enter a preset name.",
        "lbl_preset_err_dup": "A preset with this name already exists.",
        "lbl_preset_err_save": "Failed to save panel presets.",
        "lbl_preset_err_not_found": "Preset not found.",
        "lbl_preset_err_protected": "Default preset cannot be deleted.",
        "lbl_preset_act_create": "Create",
        "lbl_preset_act_rename": "Rename",
        "lbl_preset_act_overwrite": "Overwrite"
    };

    /** Merges the user's language file over the English defaults. */
    function loadTranslations() {
        if (!api?.fs || !api?.path) return;
        const lang = localStorage.getItem('pls_boot_lang') || (navigator.language || 'en').split('-')[0].toLowerCase();
        if (lang === 'en') return;
        const baseDir = modDir || api.env?.mods;
        if (!baseDir) return;
        const fileName = `${MOD_NAME}_lang_${lang}.json`;
        // The collection keeps all translations in <version>/localization; the mod folder is only a fallback.
        const candidates = [
            api.path.join(api.path.dirname(baseDir), 'localization', fileName),
            api.path.join(baseDir, 'localization', fileName),
            api.path.join(baseDir, fileName),
            api.path.join(api.env?.mods || '', 'localization', fileName)
        ];
        try {
            const file = candidates.find(p => api.fs.existsSync(p));
            if (file) Object.assign(langData, JSON.parse(api.fs.readFileSync(file, 'utf-8')));
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] I18N Error:`, e);
        }
    }
    loadTranslations();

    const UI_KEY_PREFIXES = ['lbl_', 'opt_', 'cat_', 'tip_', 'tab_'];

    /**
     * Translates a UI key.
     * @param {string} key
     * @param {string} [fallback]
     * @returns {string} Empty string for unknown UI keys, so raw keys never leak into the interface.
     */
    const t = (key, fallback) => {
        if (langData[key] !== undefined) return langData[key];
        if (fallback !== undefined) return fallback;
        const isUiKey = typeof key === 'string' && UI_KEY_PREFIXES.some(prefix => key.startsWith(prefix));
        return isUiKey ? '' : key;
    };

    /**
     * Normalizes a command id to its display key (e.g. "command:fillet-solid" -> "FILLETSOLID").
     * @param {string} commandId
     * @returns {string}
     */
    function commandToKey(commandId) {
        if (typeof window.PCMC_Commands?.commandToKey === 'function') return window.PCMC_Commands.commandToKey(commandId);
        if (!commandId || typeof commandId !== 'string') return '';
        const parts = commandId.split(':');
        const name = parts.length > 1 ? parts.slice(1).join('') : commandId;
        return name.replace(/-/g, '').toUpperCase();
    }

    // Shared namespace for #lib submodules; they read api/t/storage helpers from here.
    window.PCMC_CT = {
        api,
        modDir,
        t,
        commandToKey,
        editingPanelNameId: null,
        savePanelsToStorage,
        bindPanelEvents,
        syncPresetCommands: () => syncPresetCommands()
    };

    // ==========================================
    // 1. SUBMODULES (#lib)
    // ==========================================
    /**
     * Runs a submodule from the mod folder; "#" folders are skipped by the injector, so they load only from here.
     * @param {string} subPath Path relative to the mod folder.
     */
    function loadSub(subPath) {
        if (!api?.fs || !api?.path || !modDir) return;
        const fullPath = api.path.join(modDir, subPath);
        if (!api.fs.existsSync(fullPath)) return;
        try {
            new Function('api', 'modDir', api.fs.readFileSync(fullPath, 'utf-8'))(api, modDir);
        } catch (e) {
            console.error(`[${MOD_NAME}] Error loading submodule ${subPath}:`, e);
        }
    }

    loadSub('#lib/ct_ui.js');
    loadSub('#lib/ct_presets.js');
    loadSub('#lib/ct_dialogs.js');
    loadSub('#lib/ct_manager.js');

    // ==========================================
    // 2. STORAGE (schema v2)
    // ==========================================
    /**
     * Reads saved panels; accepts the legacy v1 array and the v2 { version, panels } object.
     * @returns {object[]}
     */
    function loadPanelsFromStorage() {
        try {
            const raw = api?.storage ? api.storage.get(STORAGE_KEY) : null;
            if (Array.isArray(raw)) return raw;
            return Array.isArray(raw?.panels) ? raw.panels : [];
        } catch (e) {
            console.error(`[${MOD_NAME}] Error loading panels from storage:`, e);
            return [];
        }
    }

    /** Writes all panels owned by this mod to storage (schema v2). */
    function savePanelsToStorage() {
        if (!api?.storage || !window.PCMC_UI?.Toolbars) return;
        try {
            const panels = window.PCMC_UI.Toolbars.listPanels({ owner: OWNER }).map(panel => {
                const data = panel.getData();
                return Object.assign({}, data, { buttons: data.items, isEditing: false });
            });
            api.storage.set(STORAGE_KEY, { version: 2, panels });
        } catch (e) {
            console.error(`[${MOD_NAME}] Error saving panels to storage:`, e);
        }
    }

    /**
     * Turns a saved panel into an engine config. Flat legacy fields are mapped by the engine itself.
     * @param {object} saved
     * @returns {object}
     */
    function toPanelConfig(saved) {
        return Object.assign({}, saved, {
            owner: OWNER,
            items: saved.items || saved.buttons || [],
            isEditing: false,
            // Edit mode is a session state; restoring it would reopen floating edit bars on every start.
            behavior: Object.assign({}, saved.behavior, { isEditing: false })
        });
    }

    /**
     * Wires engine events of a panel to storage and the mod's dialogs.
     * @param {object} panel PanelInstance.
     */
    function bindPanelEvents(panel) {
        if (!panel) return;
        ['style-change', 'geometry-change', 'item-move', 'item-remove'].forEach(event => panel.on(event, savePanelsToStorage));
        panel.on('add-request', ({ targetArray }) => {
            window.PCMC_CT.openPickerForNewButton?.(panel, targetArray || panel._items);
        });
        panel.on('item-dblclick', ({ item, element }) => {
            window.PCMC_CT.showButtonSettingsDialog?.(item, panel, element);
        });
        panel.on('edit-mode-changed', (isEditing) => {
            if (isEditing) window.PCMC_CT.showFloatingBar?.(panel);
            else window.PCMC_CT.hideFloatingBar?.(panel);
            savePanelsToStorage();
        });
    }

    // ==========================================
    // 3. EASTER EGGS (7 MINI-GAMES)
    // ==========================================
    // Order matters: the first matching rule wins, as in the original if/else chain.
    const GAMES = [
        { file: 'snake.js', global: 'PCMC_CustomToolbars_Snake', match: cmd => cmd === 'bridge' },
        { file: 'arkanoid.js', global: 'PCMC_CustomToolbars_Arkanoid', match: cmd => cmd === 'sphere' },
        { file: 'tetris.js', global: 'PCMC_CustomToolbars_Tetris', match: cmd => cmd.includes('box') || cmd === 'cube' },
        { file: 'flappy.js', global: 'PCMC_CustomToolbars_Flappy', match: cmd => ['pipe', 'tube', 'line'].includes(cmd) || cmd.includes('curve') },
        { file: '2048.js', global: 'PCMC_CustomToolbars_2048', match: cmd => cmd === 'boolean' || cmd === 'join' },
        { file: 'mario.js', global: 'PCMC_CustomToolbars_Mario', match: cmd => cmd === 'mirror' },
        { file: 'pvz.js', global: 'PCMC_CustomToolbars_PvZ', match: cmd => cmd.includes('array') }
    ];

    const isSpacer = (item) => item.type === 'spacer' || item.command === 'spacer' || item.isSpacer;

    function getGridColumns(data) {
        const style = data.style || {};
        const cell = style.btnSize || 32;
        const gap = style.gap !== undefined ? style.gap : 4;
        const padding = style.padding !== undefined ? style.padding : gap;
        if (!data.width) return 1;
        return Math.max(1, Math.round((data.width - padding * 2 + gap) / (cell + gap)));
    }

    /**
     * Secret layout: a 10x10 grid of 99 spacers with the clicked command as the last cell.
     * @returns {boolean}
     */
    function isEasterEggLayout(panel, item) {
        const items = panel._items;
        if (items.length !== EASTER_EGG_ITEMS || getGridColumns(panel.getData()) !== EASTER_EGG_COLS) return false;
        const last = items[EASTER_EGG_ITEMS - 1];
        if (!last || (last !== item && last.id !== item.id)) return false;
        return items.slice(0, EASTER_EGG_ITEMS - 1).every(isSpacer);
    }

    function findGame(command) {
        const cmd = (command || '').toLowerCase().replace(/^(command:)?(macro:)?/i, '').replace(/[-_:]/g, '');
        return GAMES.find(game => game.match(cmd)) || null;
    }

    /**
     * Loads a game script on first use; games live in #games so the injector does not run them at startup.
     * @returns {object|null} The game module.
     */
    function loadGame(game) {
        if (window[game.global]) return window[game.global];
        if (!api?.fs || !api?.path) return null;
        const file = [api.path.join(modDir, GAMES_DIR, game.file), api.path.join(modDir, game.file)].find(p => api.fs.existsSync(p));
        if (!file) return null;
        try {
            new Function('api', 'modDir', api.fs.readFileSync(file, 'utf-8'))(api, modDir);
        } catch (err) {
            console.error(`[${MOD_NAME}] Failed to load ${game.file}:`, err);
        }
        return window[game.global] || null;
    }

    /**
     * Engine activate interceptor: starts a mini-game instead of the command when the secret layout is used.
     * @returns {boolean} true when the click was consumed by a game.
     */
    function interceptEasterEgg(item, panel) {
        if (!panel?.element || !item || !isEasterEggLayout(panel, item)) return false;
        const game = findGame(item.command);
        const module = game ? loadGame(game) : null;
        if (typeof module?.start !== 'function') return false;
        module.start(panel.element, panel.getData(), () => panel.rerender());
        return true;
    }

    // ==========================================
    // 4. INIT
    // ==========================================
    function restorePanels() {
        loadPanelsFromStorage().forEach(saved => {
            const panel = window.PCMC_UI.Toolbars.createPanel(toPanelConfig(saved));
            bindPanelEvents(panel);
        });
    }

    const MANAGER_ICON_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/></svg>';

    /** Opens or closes the panels manager window. */
    function toggleManager() {
        if (typeof window.PCMC_CT?.toggleManager === 'function') window.PCMC_CT.toggleManager();
        else window.PCMC_CT?.openManager?.();
    }

    function createManagerButton() {
        if (document.getElementById('custom-toolbars-button')) return;
        const btn = document.createElement('button');
        const title = t('lbl_manage_panels') || 'Custom Toolbars';
        btn.id = 'custom-toolbars-button';
        btn.title = title;
        btn.setAttribute('data-pcmc-title', title);
        btn.innerHTML = window.PCMC_IconManager?.getIcon('Custom_toolbars.svg', modDir) || MANAGER_ICON_SVG;
        btn.addEventListener('click', toggleManager);
        document.body.appendChild(btn);
    }

    const NEXT_PRESET_COMMAND = 'command:pcmc-mod:custom-toolbars:next-preset';
    const PRESET_CMD_PREFIX = 'command:pcmc-mod:custom-toolbars:preset:';
    const registeredPresetCmds = new Set();

    /** Registers next-preset and per-preset commands in PCMC_Commands, cleaning up deleted presets. */
    function syncPresetCommands() {
        const commands = window.PCMC_Commands;
        if (!commands || typeof window.PCMC_CT?.listPresets !== 'function') return;
        const presets = window.PCMC_CT.listPresets();
        const nextSet = new Set();

        commands.registerCommand?.(NEXT_PRESET_COMMAND, () => window.PCMC_CT?.cyclePreset?.(), {
            type: 'ui',
            category: 'pcmc-toolbars'
        });

        presets.forEach((p) => {
            const cmdId = `${PRESET_CMD_PREFIX}${p.id}`;
            nextSet.add(cmdId);
            commands.registerCommand?.(cmdId, () => window.PCMC_CT?.applyPreset?.(p.id), {
                type: 'ui',
                category: 'pcmc-toolbars',
                label: p.name
            });
        });

        registeredPresetCmds.forEach((cmdId) => {
            if (!nextSet.has(cmdId)) commands.unregisterCustomCommand?.(cmdId);
        });
        registeredPresetCmds.clear();
        nextSet.forEach((cmdId) => registeredPresetCmds.add(cmdId));

        commands.registerSource?.('custom_toolbars_mod', {
            list: () => [MANAGER_COMMAND, NEXT_PRESET_COMMAND, ...registeredPresetCmds]
        });
    }

    function registerModCommands(attempt = 0) {
        const commands = window.PCMC_Commands;
        if (!commands) {
            if (attempt < COMMANDS_MAX_RETRIES) setTimeout(() => registerModCommands(attempt + 1), COMMANDS_RETRY_MS);
            else console.warn(`[${MOD_NAME}] PCMC_Commands is unavailable; the manager command was not registered.`);
            return;
        }
        commands.registerCommand?.(MANAGER_COMMAND, toggleManager);
        syncPresetCommands();
    }

    window.PCMC_CustomToolbars = Object.freeze({
        version: '2.3.0',
        presets: Object.freeze({
            /** Lists all saved panel visibility presets. */
            list: () => (typeof window.PCMC_CT?.listPresets === 'function' ? window.PCMC_CT.listPresets() : []),
            /** Returns the active preset ID. */
            getActive: () => (typeof window.PCMC_CT?.getActivePresetId === 'function' ? window.PCMC_CT.getActivePresetId() : null),
            /** Applies a visibility preset immediately by ID or name without restarting. */
            apply: (idOrName, opts) => (typeof window.PCMC_CT?.applyPreset === 'function' ? window.PCMC_CT.applyPreset(idOrName, opts) : false),
            /** Switches to the next visibility preset in cyclic order. */
            cycle: (opts) => (typeof window.PCMC_CT?.cyclePreset === 'function' ? window.PCMC_CT.cyclePreset(opts) : false)
        })
    });

    function init() {
        api = window.__plasticity_mods_api || api;
        window.PCMC_CT.api = api;
        if (!window.PCMC_UI?.Toolbars) {
            console.error(`[${MOD_NAME}] Toolbar Engine (_PCMC_Core) is not loaded.`);
            return;
        }
        restorePanels();
        window.PCMC_INTERNAL?.ToolbarInteract?.updateAllPanelsTransforms?.();
        window.PCMC_UI.Toolbars.setActivateInterceptor(interceptEasterEgg);
        createManagerButton();
        registerModCommands();
    }

    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        setTimeout(init, 300);
    } else {
        window.addEventListener('load', () => setTimeout(init, 300));
    }
})();
