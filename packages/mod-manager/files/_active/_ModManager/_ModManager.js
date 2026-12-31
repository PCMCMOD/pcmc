/**
 * @fileoverview PCMC Mod Manager v13.2
 * Enables and disables mods, manages Ghost Mode, clears mod data, keeps a rollback
 * @data-map
 * - Storage:
 *   - Mods/<version>/_ModManager/mods_config.json (enabled/disabled map, written via api.saveConfig)
 *   - Mods/<version>/_ModManager/ghost_config.json (mods allowed in Ghost Mode)
 *   - Mods_data/Storage/showcase.json (Store repository URL and installed package metadata)
 *   - Mods_data/#backup/ModManager/<timestamp>_<action>/ (rollback snapshots + manifest.json)
 *   - Mods_data/#tmp/ (ephemeral Store staging folder, removed after install/failure)
 * - Cache / Storage of other mods: resolved by findDataPaths() (MOD_DATA_MAP + name prefix)
 * - Logs: none (console only)
 * - LocalStorage:
 *   - 'pcmc_ghost_mode' ('1' when Ghost Mode is active)
 *   - 'pcmc_custom_ghost_enabled' ('1' when custom Ghost Mode config is active)
 *   - 'pls_boot_lang' (read only, UI language)
 *
 * @public window.PCMC_ModManager - service API (backups, install, installFolder, remove) for Store.
 * @event pcmc:mod-manager:changed - { detail: { action, backupId } } after every file operation.
 */
(function () {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api || !api.env || window.PCMC_ModManager) return;

    // The loader injects __dirname per script; capture it before any later code can shadow it.
    const SCRIPT_DIR = typeof __dirname !== 'undefined' ? __dirname : '';
    if (!SCRIPT_DIR) return;

    const { fs, path } = api;
    const electron = api.require('electron');
    const { shell } = electron;

    const VERSION = '13.8.1';
    const TAG = '[PCMC] [_ModManager]';
    const GHOST_KEY = 'pcmc_ghost_mode';
    const CUSTOM_GHOST_KEY = 'pcmc_custom_ghost_enabled';
    const LANG_KEY = 'pls_boot_lang';
    const WIN_SIZE_KEY = 'pcmc_mm_window_size';
    const CHANGE_EVENT = 'pcmc:mod-manager:changed';
    const WINDOW_ID = 'mod-manager-window';
    const TOOLS_ID = 'pcmc-system-tools-window';
    const BUTTON_ID = 'mod-manager-button';
    const GHOST_STYLE_ID = 'pcmc-ghost-style';
    const STYLE_ID = 'pcmc-mod-manager-style';
    const BACKUP_LIST_LIMIT = 15;
    const DESCRIBE_LIMIT = 6;
    const COMMANDS_RETRY_MS = 250;
    const COMMANDS_MAX_ATTEMPTS = 40;

    // Mirrors GHOST_WHITELIST in injector.js (case-sensitive, like the loader). Its 'theme_engine.js'
    // entry is left out on purpose: Ghost Mode hides every visual change, so Theme_Engine.js must stay off.
    const CORE_FILES = new Set(['_ModManager.js', 'ModPanel.js', 'loader.js', 'injector.js', '_PCMC_UI_Core.js', 'ModPanel_hider.js']);
    const CORE_FOLDERS = new Set(['_ModManager', '_PCMC_Core', '_PCMC_Editor', 'ModPanel', 'ModPanel_hider']);
    const MOD_EXTENSIONS = ['.js', '.css'];
    const TREE_EXTENSIONS = ['.js', '.css', '.json'];
    const REPLACE_ACCEPT = '.js,.css,.json,.png,.jpg';
    const FILE_BADGES = { js: 'JS', css: '#', json: '{}' };

    const PATHS = Object.freeze({
        base: path.dirname(api.env.mods),
        mods: api.env.mods,
        data: api.env.data,
        cache: api.env.cache || path.join(api.env.data, 'Cache'),
        storage: api.env.storage || path.join(api.env.data, 'Storage'),
        showcase: path.join(api.env.storage || path.join(api.env.data, 'Storage'), 'showcase.json'),
        presets: path.join(api.env.storage || path.join(api.env.data, 'Storage'), 'mod_presets.json'),
        backups: path.join(api.env.data, '#backup', 'ModManager'),
        userMods: path.join(api.env.mods, 'User_mods'),
        modsConfig: path.join(SCRIPT_DIR, 'mods_config.json'),
        ghostConfig: path.join(SCRIPT_DIR, 'ghost_config.json'),
    });

    const MOD_DATA_MAP = {
        'dualviewportmod': { cache: ['DualViewport'], storage: ['DualViewportMod_settings.json'] },
        'egoref': { cache: ['EgoRef'], storage: [] },
        'subd_engine': { cache: ['SubD_Engine'], storage: ['subd_data.json', 'pcmc_modifiers.json'] },
        'notes_mod': { cache: [], storage: ['notes_settings.json'] },
        'smart_context_menu': { cache: [], storage: ['smart_context_menu_config.json', 'smart_context_menu_trained_config.json', 'Workflow_Analytics'] },
        'workspace_browser': { cache: ['asset_thumbs'], storage: ['asset_browser_config.json'] },
        'rhinobridge': { cache: ['Rhino-plasticity-bridge'], storage: [] },
        'reference_manager': { cache: [], storage: ['unsaved_sessions.json'] },
        'plasticity_autosavemanager_allpc': { cache: [], storage: ['pcmc_autosave_manager.json'] },
        'bottom_dock': { cache: [], storage: ['Custom_bottompanel_config.json', 'Custom_bottompanel_lite_config.json', 'Custom_bottompanel_lite_position.json'] },
        'outliner_groups': { cache: [], storage: ['style_outliner.json', 'outliner_presets.json'] },
        'icon_colorizer': { cache: [], storage: ['style_svg.json'] },
        'measure_hud': { cache: [], storage: ['style_measure.json'] },
        'floating_outliner': { cache: [], storage: ['move_outliner_layout.json'] },
        'input_enhancer': { cache: [], storage: ['enhancer_mod_config.json'] },
        'quick_action_bar': { cache: [], storage: ['center_bar_config.json'] },
        'mass_inspector': { cache: [], storage: ['mass_calculator.json'] },
        '_pcmc_commands_core': { cache: ['pcmc_known_commands.json'], storage: [] }
    };

    const GARBAGE_LS_KEYS = [
        'pcmc_auth_token', 'pcmc_auth_skip', 'pcmc_auth_enforced',
        'pcmc_persistent_settings_v2_trace', 'pcmc_persistent_settings_v2_trace_enabled',
        'plasticity_mod_settings', 'dual_viewport_presets',
        'plasticity_theme_engine_v2_presets', 'plasticity_theme_engine_v2_settings',
        'pcmc_editor_presets_v1', 'pcmc-center-bar-config', 'asset_browser_config'
    ];
    const GARBAGE_LS_PREFIXES = ['pcmc_auth_', 'EasyRef'];

    const PERSONAL_LS_KEYS = [
        'gemini_api_key', 'reve_api_key', 'gemini_base_url',
        'dual_viewport_prompts_history', 'dual_viewport_ai_settings',
        'asset_browser_personal_paths', 'pcmc_autosave_roots', 'pcmc_camera_bookmarks',
        'pl.projectHub.v1', 'tt.byProject.v4',
        'matcap_custom_ScanPath_v4', 'custom_bottompanel_lite_settings',
        'egoref_metadata_v2', 'pcmc_notes_data'
    ];

    // Paths are relative to the version folder; findConfigKey() matches them by suffix.
    const MOD_COMMANDS = [
        { id: 'command:pcmc-mod:mod-manager', btnId: 'mod-manager-button', path: '_ModManager/_ModManager.js' },
        { id: 'command:pcmc-mod:theme-engine', btnId: 'theme-engine-button', path: 'Theme_Engine/Theme_Engine.js' },
        { id: 'command:pcmc-mod:command-hub', btnId: 'command-hub-button', path: 'CommandHub/CommandHub.js' },
        { id: 'command:pcmc-mod:macros', btnId: 'macros-button', path: 'Macros/Macros.js' },
        { id: 'command:pcmc-mod:workspace-browser', btnId: 'asset-browser-toggle', path: 'Workspace_Browser/Workspace_Browser.js' },
        { id: 'command:pcmc-mod:matcap-studio', btnId: 'matcap-toolbar', path: 'Matcap_Studio/Matcap_Studio.js' },
        { id: 'command:pcmc-mod:measure-hud', btnId: 'style-measure-button', path: 'Measure_HUD/Measure_HUD.js' },
        { id: 'command:pcmc-mod:mass-inspector', btnId: 'mass-calc-button', path: 'Mass_Inspector/Mass_Inspector.js' },
        { id: 'command:pcmc-mod:local-storage-viewer', btnId: 'ls-viewer-btn', path: 'LocalStorageViewer/LocalStorageViewer.js' },
        { id: 'command:pcmc-mod:layout-fixer', btnId: 'layout-fixer-button', path: 'Layout_Fixer/Layout_Fixer.js' },
        { id: 'command:pcmc-mod:overlay-grid', btnId: 'grid-overlay-button', path: 'OverlayGrid/OverlayGrid.js' },
        { id: 'command:pcmc-mod:config-editor', btnId: 'config-editor-button', path: 'Config_Editor/Config_Editor.js' },
        { id: 'command:pcmc-mod:custom-cursors', btnId: 'cursor-mod-btn', path: 'Custom_Cursors/Custom_Cursors.js' },
        { id: 'command:pcmc-mod:outliner-groups', btnId: 'colorizer-settings-btn', path: 'Outliner_Groups/Outliner_Groups.js' },
        { id: 'command:pcmc-mod:icon-colorizer', btnId: 'ui-settings-button', path: 'Icon_Colorizer/Icon_Colorizer.js' },
        { id: 'command:pcmc-mod:bottom-dock', btnId: 'bottom-panel-settings-btn', path: 'Bottom_Dock/Bottom_Dock.js' },
        { id: 'command:pcmc-mod:rhino-bridge', btnId: 'rhinobridge-button', path: 'R-P_bridge/rhinobridge.js' },
        { id: 'command:pcmc-mod:custom-toolbars', btnId: 'custom-toolbars-button', path: 'Custom_Toolbars/Custom_Toolbars.js' },
        { id: 'command:pcmc-mod:help', btnId: 'plasticity-shortcut-trigger-BETA', path: 'Help/Help.js' }
    ];

    // =====================================================================
    // ICONS
    // =====================================================================
    const SVG = (size, body) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
    const RAW_ICONS = {
        edit: SVG(12, '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>'),
        trash: SVG(12, '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>'),
        refresh: SVG(12, '<path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/>'),
        broom: SVG(12, '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>'),
        ghost: SVG(12, '<path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0h6"/><path d="M12 3a9 9 0 11-9 9 9 9 0 019-9z"/>'),
        mod_manager: SVG(18, '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>'),
        folder: SVG(14, '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>'),
        gear: SVG(14, '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
        'open-with': SVG(14, '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>'),
        close: SVG(14, '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'),
        restore: SVG(12, '<path d="M3 2v6h6"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L3 8"/>'),
        store: SVG(14, '<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9"/><path d="M9 21v-6h6v6"/>'),
        link: SVG(14, '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>'),
        pin: SVG(14, '<line x1="12" y1="17" x2="12" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/>'),
        maximize: SVG(14, '<polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>'),
        minimize: SVG(14, '<polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/>'),
        save: SVG(12, '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>'),
        plus: SVG(12, '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
    };
    const ICONS = {};

    /** Resolves icons through PCMC_IconManager when present so themes can override them. */
    function initIcons() {
        const manager = window.PCMC_IconManager;
        Object.keys(RAW_ICONS).forEach((key) => {
            ICONS[key] = manager ? manager.getIcon(key, SCRIPT_DIR, RAW_ICONS[key]) : RAW_ICONS[key];
        });
    }

    // =====================================================================
    // I18N
    // =====================================================================
    const langData = {
        "title": "Mod Manager",
        "tab_installed": "Installed",
        "tab_store": "Modcase",
        "enable_all": "Enable All Mods",
        "btn_install": "+ Install Mod",
        "btn_apply": "Apply & Restart",
        "tip_close": "Close",
        "tip_edit_folder": "Open Folder",
        "tip_edit_file": "Edit Code",
        "tip_open_in_store": "Open in Modcase",
        "tip_open_in_store_update": "Update v{version} available — open in Modcase",
        "tip_replace_folder": "Replace Content",
        "tip_replace": "Replace File",
        "tip_reset": "Clear Data (Cache/Storage)",
        "tip_delete": "Delete",
        "dlg_reset_title": "Reset Mod Data",
        "dlg_reset_text": "Choose data to wipe for",
        "dlg_del_folder_title": "Delete Folder",
        "dlg_del_folder_text": "Delete folder and contents?",
        "dlg_del_mod_title": "Delete Mod",
        "dlg_del_mod_text": "Delete file?",
        "dlg_del_full_title": "Delete Mod & Data",
        "dlg_del_full_text": "This mod has associated data:",
        "dlg_del_core_warn": "Contains core files: {files}. PCMC will not work after restart without them.",
        "lbl_files_count": "Files in folder: {n}",
        "lbl_and_more": "...and {n} more",
        "msg_backup_note": "A backup is saved; restore it in System Tools > Backups.",
        "act_clear_cache": "Clear Cache",
        "act_clear_storage": "Clear Storage",
        "act_cancel": "Cancel",
        "act_delete": "Delete",
        "act_file_only": "File Only",
        "act_folder_only": "Folder Only",
        "act_delete_all": "Delete ALL",
        "act_overwrite": "Overwrite",
        "act_reset": "Reset",
        "act_restore": "Restore",
        "act_restart": "Restart",
        "act_later": "Later",
        "msg_cache_cleared": "Cache cleared!",
        "msg_storage_cleared": "Storage cleared!",
        "msg_deleted": "Deleted.",
        "msg_replaced": "Files replaced.",
        "msg_installed": "Mod installed.",
        "msg_backup_saved": "Backup: {n} item(s).",
        "msg_restart": "Restart Plasticity to apply changes?",
        "err_operation": "Operation failed:",
        "err_save_config": "Failed to save mods_config.json",
        "err_save_ghost": "Failed to save ghost_config.json",
        "dlg_replace_title": "Replace Files",
        "dlg_install_title": "Install Mod",
        "dlg_overwrite_text": "These files will be overwritten:",
        "btn_ghost": "Ghost Mode",
        "msg_ghost_on": "Ghost Mode ON: mods disabled. The hidden button in the center of the top bar shows the panel.",
        "dlg_ghost_on_text": "Plasticity will restart with core mods only and the mod panel hidden. To get back: click the hidden button in the center of the top bar, open Mod Manager and turn Ghost Mode off.",
        "title_system_tools": "System Tools",
        "title_ghost_settings": "Ghost Mode Settings",
        "msg_ghost_warn": "Warning: Configure with caution. Custom ghost config allows non-core mods in Ghost Mode.",
        "lbl_enable_custom_ghost": "Enable Custom Config",
        "btn_reset_ghost_cfg": "Reset Custom Ghost Config",
        "dlg_ghost_reset_text": "Clear the list of mods allowed in Ghost Mode?",
        "msg_ghost_cfg_reset": "Ghost config reset",
        "title_security_tools": "Security Tools",
        "btn_factory_reset": "Factory Reset Configs",
        "dlg_factory_text": "Delete mods_config.json and ghost_config.json and restart? All mods will be enabled.",
        "title_ls_tools": "LocalStorage Maintenance",
        "btn_clean_ls_garbage": "Clean LocalStorage Garbage",
        "btn_reset_ls_personal": "Reset Personal Data (Paths/Keys)",
        "dlg_ls_garbage_text": "Remove legacy LocalStorage keys ({n}):",
        "msg_ls_nothing": "No legacy keys found",
        "msg_ls_garbage_cleaned": "Cleaned garbage keys:",
        "msg_ls_personal_confirm": "Clear all personal paths, API keys, camera bookmarks, and project history from LocalStorage?",
        "msg_ls_no_backup": "No backup is kept for personal data.",
        "msg_ls_personal_cleared": "Personal data cleared from LocalStorage:",
        "title_backups": "Backups",
        "lbl_no_backups": "No backups yet",
        "tip_open_backups": "Open backups folder",
        "btn_create_restore_point": "Create Restore Point",
        "dlg_restore_point_text": "Save the current state without changing anything.\nSettings: mods_config.json, ghost_config.json, Mods_data/Storage ({settings}).\nSettings + Mods: also all mod folders ({mods}).",
        "act_rp_settings": "Settings",
        "act_rp_full": "Settings + Mods",
        "msg_restore_point_created": "Restore point created.",
        "dlg_restore_title": "Restore Backup",
        "dlg_restore_text": "Restore {n} item(s) from {date}? Current versions are backed up first.",
        "msg_restored": "Backup restored.",
        "backup_action_delete": "Delete",
        "backup_action_reset": "Clear data",
        "backup_action_replace": "Replace",
        "backup_action_install": "Install",
        "backup_action_config": "Mods config",
        "backup_action_factory": "Factory reset",
        "backup_action_ghost": "Ghost config",
        "backup_action_localstorage": "LocalStorage",
        "backup_action_restore": "Before restore",
        "backup_action_restorepoint": "Restore point",
        "backup_action_store_install": "Store install",
        "backup_action_store_update": "Store update",
        "backup_action_store_remove": "Store remove",
        "tip_ghost_core": "Core files are always active in Ghost Mode",
        "tip_ghost_remove": "Remove from Ghost Mode",
        "tip_ghost_allow": "Allow in Ghost Mode",
        "tip_ghost_folder": "Toggle Ghost Mode for folder",
        "lbl_subitems": "(+ subitems)",
        "lbl_on": "ON",
        "lbl_off": "OFF",
        "preset_label": "Preset",
        "preset_default": "Default",
        "preset_new_title": "New Mod Preset",
        "preset_rename_title": "Rename Preset",
        "preset_delete_title": "Delete Preset",
        "preset_delete_text": "Delete preset \"{name}\"?",
        "preset_name_placeholder": "e.g. Training",
        "preset_strict_mode": "Strict mode (only selected mods)",
        "preset_strict_hint": "Newly installed mods will stay disabled when this preset is applied.",
        "preset_tip_select": "Select mod preset (updates checkboxes in tree)",
        "preset_tip_save": "Save current checkboxes to selected preset",
        "preset_tip_new": "Create new preset from current checkboxes",
        "preset_tip_rename": "Rename preset",
        "preset_tip_delete": "Delete preset",
        "preset_msg_saved": "Preset \"{name}\" saved.",
        "preset_msg_created": "Preset \"{name}\" created.",
        "preset_msg_renamed": "Preset renamed to \"{name}\".",
        "preset_msg_deleted": "Preset \"{name}\" deleted.",
        "preset_err_empty_name": "Enter a preset name.",
        "preset_err_dup_name": "A preset with this name already exists.",
        "preset_err_save": "Failed to save mod_presets.json.",
        "preset_err_not_found": "Preset not found.",
        "preset_err_protected": "Default preset cannot be deleted.",
        "preset_btn_new": "New",
        "preset_overwrite_default_title": "Overwrite Default Preset",
        "preset_overwrite_default_text": "Overwrite the base \"Default\" preset with the current checkboxes? Click \"New\" to save as a separate preset.",
        "act_save": "Save",
        "act_create": "Create",
        "act_rename": "Rename",
        "store_search_placeholder": "Search",
        "store_cat_all": "All categories",
        "store_cat_local": "Local (outside repo)",
        "store_tip_refresh": "Refresh catalog",
        "store_msg_loading": "Loading catalog",
        "store_msg_empty": "Repository catalog is empty",
        "store_msg_no_match": "No matching packages",
        "store_err_connect": "Failed to load repository registry.json",
        "store_status_loaded": "{name} · {n}",
        "store_status_installed": "Installed",
        "store_status_local_match": "Synced",
        "store_status_update": "Update",
        "store_status_modified": "Modified",
        "store_status_local_diff": "Local copy",
        "store_status_local_only": "Local",
        "store_tip_status_local_only": "Installed locally — not present in enabled repositories",
        "store_tip_open_folder": "Show on disk",
        "store_status_available": "Available",
        "store_act_install": "Install",
        "store_act_update": "Update",
        "store_act_reinstall": "Reinstall",
        "store_lbl_files": "file(s)",
        "store_dlg_install_title": "Install from Store",
        "store_dlg_update_title": "Update from Store",
        "store_dlg_files_summary": "Files: {n} ({size}). Verified with SHA-256 before applying.",
        "store_dlg_trust_warn": "Mods execute with full Node.js access inside Plasticity. Install only from repositories you trust.",
        "store_dlg_remove_title": "Uninstall Package",
        "store_dlg_remove_text": "Move {n} file(s) of \"{name}\" to backup?",
        "store_msg_downloading": "Downloading {name}",
        "store_msg_installed": "Installed {name} v{version} ({n} file(s))",
        "store_msg_removed": "Removed {name}",
        "store_err_unavailable": "Store submodule (#store) was not found",
        "store_filter_all": "All statuses",
        "store_filter_updates": "Updates",
        "store_filter_installed": "Installed",
        "store_filter_available": "Available",
        "store_btn_install_all": "Install all ({n})",
        "store_btn_update_all": "Update all ({n})",
        "store_btn_repos": "Repositories",
        "store_repo_add_placeholder": "https://raw.githubusercontent.com/org/repo/main",
        "store_repo_add_btn": "Add",
        "store_err_partial_repos": "{n} repo(s) failed",
        "store_err_missing_deps": "Cannot install: required package(s) not found in enabled repositories: {deps}",
        "store_err_self_remove": "Mod Manager cannot uninstall itself while running",
        "store_dlg_auto_deps": "Required dependencies will also be installed: {deps}",
        "store_dlg_conflicts_warn": "Conflict warning: incompatible with installed package(s): {list}",
        "store_dlg_core_warn": "Warning: this is a core package. Removing it may break other mods or PCMC startup.",
        "store_dlg_rev_deps_warn": "Warning: currently installed package(s) require this package: {deps}",
        "store_dlg_install_all_title": "Install all mods",
        "store_dlg_install_all_text": "Install {n} available package(s) in dependency order?",
        "store_dlg_install_all_note": "Core libraries and dependencies are installed first. Existing settings are preserved.",
        "store_dlg_install_all_skipped": "Skipped due to conflicts or missing dependencies: {names}",
        "store_dlg_batch_title": "Update all packages",
        "store_dlg_batch_text": "Update {n} non-pinned package(s) in dependency order?",
        "store_dlg_batch_rp_note": "A Settings restore point will be created automatically before updating.",
        "store_msg_restore_point": "Creating restore point",
        "store_msg_batch_done": "Updated {n} package(s)",
        "store_msg_install_batch_done": "Installed {n} package(s)",
        "store_msg_cancelled": "Operation cancelled",
        "store_msg_pinned": "Pinned {name}",
        "store_msg_unpinned": "Unpinned {name}",
        "store_tip_pin": "Pin version (skip in Update all)",
        "store_tip_unpin": "Unpin version",
        "store_lbl_requires": "Requires",
        "store_lbl_conflicts": "Conflicts",
        "store_phase_downloading": "Downloading",
        "store_phase_verifying": "Verifying SHA-256",
        "store_phase_applying": "Applying",
        "store_kind_core": "Core package",
        "store_kind_asset": "Asset pack",
        "store_kind_theme": "Theme",
        "store_kind_bridge": "External bridge",
        "tip_expand": "Expand window",
        "tip_restore_size": "Restore window size",
        "store_err_core_remove": "Core system packages cannot be deleted",
        "store_tip_status_installed": "Installed from Store — all files match the latest repository version",
        "store_tip_status_local_match": "Installed locally — files match the repository version byte-for-byte (SHA-256)",
        "store_tip_status_update": "A newer version is available in the repository",
        "store_tip_status_modified": "Installed from Store, but some files were changed locally — reinstall to restore",
        "store_tip_status_local_diff": "Local copy differs from the repository — reinstalling updates files with a backup",
        "store_tip_status_available": "Package is not installed yet",
        "store_dep_auto_title": "Required dependencies (installed automatically)",
        "store_dep_auto_note": "These packages are needed for the mod to work and will be installed first.",
        "store_dep_missing_title": "Missing dependencies in catalog",
        "store_dep_missing_note": "Installation is blocked because required packages are unavailable in enabled repositories.",
        "store_dep_conflict_title": "Conflicts with installed mods",
        "store_dep_conflict_note": "These installed mods may interfere with this package. Review before continuing.",
        "store_dep_rev_title": "Other installed mods depend on this package",
        "store_dep_rev_note": "After removal, these mods may stop working until this dependency is reinstalled:",
        "store_dep_broken_tip": "Missing required dependencies: {deps}",
        "store_dep_broken_title": "Missing required dependencies",
        "store_dep_broken_action": "Install missing ({n})",
        "store_detail_close": "Close details",
        "store_detail_screenshots": "Screenshots",
        "store_detail_about": "About",
        "store_detail_deps": "Dependencies & Relations",
        "store_detail_used_by": "Used by",
        "store_detail_info": "Package Info",
        "store_detail_author": "Author",
        "store_detail_version": "Version",
        "store_detail_size": "Size",
        "store_detail_files": "Files",
        "store_detail_no_desc": "No detailed description available yet.",
        "store_detail_lightbox_close": "Close preview",
        "store_detail_prev": "Previous screenshot",
        "store_detail_next": "Next screenshot",
        "store_warn_repo_conflicts": "{n} repo conflict(s) blocked",
        "store_repo_shadow_title": "Duplicate ID ignored from secondary repository",
        "store_repo_shadow_note": "A secondary repository also publishes this package ID. Primary repository version is kept for security:",
        "store_trust_official": "Official · signed",
        "store_trust_approved": "Approved · {author}",
        "store_trust_missing_cert": "Blocked: no certificate",
        "store_trust_invalid_sig": "Blocked: invalid signature",
        "store_trust_missing_sig": "Blocked: signature missing",
        "store_trust_url_mismatch": "Blocked: URL mismatch",
        "store_trust_expired": "Blocked: certificate expired",
        "store_trust_revoked": "Blocked: revoked",
        "store_trust_invalid_url": "Blocked: HTTPS required",
        "tip_about_collection": "About PCMC Collection",
        "about_title": "About PCMC Collection",
        "about_empty": "Collection info file (_General_info.json) not found.",
        "act_close": "Close",
        "store_tip_resize_split": "Drag to resize panel. Double-click to reset.",
        "store_err_bad_repo_url": "Only safe HTTPS URLs without spaces, quotes, or control characters are allowed.",
        "store_err_dup_repo_url": "This repository is already in the list.",
        "store_view_grid": "Tile grid",
        "store_view_gallery": "Cards with covers",
        "store_view_list": "Compact list",
        "store_tip_open_settings": "Settings: jump to mod in Installed tab",
        "store_err_not_in_tree": "Mod not found in the Installed tree.",
        "store_col_mod": "Mod",
        "store_col_category": "Category",
        "store_col_author": "Author",
        "store_col_version": "Version",
        "store_col_status": "Status",
        "store_col_size": "Size",
        "store_col_actions": "Actions",
        "store_cfg_enabled": "Enabled",
        "store_cfg_disabled": "Disabled",
        "store_cfg_partial": "Partial",
        "store_detail_id": "Package ID",
        "store_detail_category": "Category / Type",
        "store_detail_source": "Source",
        "store_detail_path": "Install path",
        "store_detail_config_state": "Plasticity state",
        "store_detail_ghost": "Ghost Mode",
        "store_detail_ghost_yes": "Kept active",
        "store_detail_ghost_no": "Hidden",
        "store_detail_cache_size": "Cache size",
        "store_detail_storage_size": "Storage size",
        "store_detail_files_list": "Package files ({n})",
        "store_detail_data_title": "Stored data & cache",
        "store_detail_data_empty": "No cache or storage files declared.",
        "store_detail_data_cache": "Cache",
        "store_detail_data_storage": "Storage",
        "store_detail_data_ls": "LocalStorage",
        "store_detail_recommends": "Recommended",
        "store_tag_disabled": "off",
        "store_tag_modified": "modified",
        "store_btn_settings": "Store settings",
        "store_settings_repos_title": "Repositories",
        "store_settings_cats_title": "Category visibility",
        "store_cats_show_all": "Show all",
        "store_cats_hide_all": "Hide all",
        "store_msg_all_cats_hidden": "All categories are hidden in Store settings.",
        "store_msg_found_in_hidden": "No matches in visible categories (found in hidden categories: {n}).",
        "store_status_hidden_cats": "hidden categories: {n}",
        "store_btn_update_visible": "Update visible ({n})",
        "store_dlg_update_visible_title": "Update visible packages",
        "store_detail_changelog": "Changelog",
        "store_dlg_whats_new": "What's new",
        "store_act_clear_cache": "Clear cache",
        "store_dlg_clear_cache_title": "Clear Mod Cache",
        "store_dlg_clear_cache_text": "Clear cache for {name} ({size})?"
    };

    const BASE_LANG_DATA = Object.freeze({ ...langData });
    const I18N_BLOCK_RE = /Internationalization\s*:\s*\{([^}]*)\}/;
    const LOCALE_RE = /locale\s*:\s*['"]([^'"]+)['"]/;
    let activeLang = 'en';
    let settingsWatcher = null;
    let settingsDebounceTimer = null;

    function normalizeLangCode(raw) {
        const code = String(raw || '').trim().split(/[-_]/)[0].toLowerCase();
        return /^[a-z]{2,3}$/.test(code) ? code : '';
    }

    /** Returns the path to Plasticity v2 `settings.json` for the current OS user. */
    function getPlasticitySettingsPath() {
        try {
            const osMod = typeof api !== 'undefined' && api.require ? api.require('os') : require('os');
            const homeDir = (osMod && osMod.homedir && osMod.homedir()) || process.env.USERPROFILE || process.env.HOME || '';
            return homeDir ? path.join(homeDir, '.plasticity', 'config', 'v2', 'settings.json') : '';
        } catch (e) {
            return '';
        }
    }

    /** Extracts `Internationalization.locale` from Plasticity JSON5 settings text. */
    function parsePlasticityLocale(rawText) {
        if (typeof rawText !== 'string' || !rawText) return '';
        const block = rawText.match(I18N_BLOCK_RE);
        if (!block) return '';
        const match = block[1].match(LOCALE_RE);
        return match ? match[1].trim() : '';
    }

    /** Reads `Internationalization.locale` from Plasticity `settings.json` if accessible. */
    function readPlasticityLocale(settingsFile = getPlasticitySettingsPath()) {
        if (!settingsFile || !fs.existsSync(settingsFile)) return '';
        try {
            return parsePlasticityLocale(fs.readFileSync(settingsFile, 'utf-8'));
        } catch (e) {
            return '';
        }
    }

    /** Resolves active UI language, prioritizing explicit Plasticity `settings.json` locale. */
    function detectActiveLang() {
        const plasticityRaw = readPlasticityLocale().toLowerCase();
        if (plasticityRaw && plasticityRaw !== 'auto') {
            return { lang: normalizeLangCode(plasticityRaw) || 'en', fromPlasticity: true };
        }
        const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(LANG_KEY) : '';
        const navLang = typeof navigator !== 'undefined' ? navigator.language : 'en';
        return { lang: normalizeLangCode(stored) || normalizeLangCode(navLang) || 'en', fromPlasticity: false };
    }

    /** Merges `_ModManager_lang_<lang>.json` over base English strings. */
    function loadTranslations() {
        const detected = detectActiveLang();
        activeLang = detected.lang;
        // Keep shared boot-language storage aligned when Plasticity specifies an explicit locale.
        if (detected.fromPlasticity && typeof localStorage !== 'undefined') {
            try { localStorage.setItem(LANG_KEY, activeLang); } catch (e) {}
        }
        Object.assign(langData, BASE_LANG_DATA);
        // The code becomes part of a file name, so anything but a plain language code is ignored.
        if (activeLang === 'en') return;
        const fileName = `_ModManager_lang_${activeLang}.json`;
        const file = [path.join(SCRIPT_DIR, fileName), path.join(path.dirname(SCRIPT_DIR), 'localization', fileName)]
            .find((p) => fs.existsSync(p));
        if (!file) return;
        try {
            Object.assign(langData, JSON.parse(fs.readFileSync(file, 'utf-8')));
        } catch (e) {
            console.error(TAG, 'I18N Error:', e);
        }
    }

    const t = (key) => langData[key] || key;
    const tf = (key, vars) => t(key).replace(/\{(\w+)\}/g, (m, name) => (vars[name] !== undefined ? String(vars[name]) : m));

    // =====================================================================
    // GENERIC HELPERS
    // =====================================================================
    const byId = (id) => document.getElementById(id);
    const ui = () => window.PCMC_UI;
    const warn = (...args) => console.warn(TAG, ...args);
    const toast = (message, type = 'info') => { if (ui()) ui().showToast(message, type); };
    const restartApp = () => (api.reloadApp ? api.reloadApp() : location.reload());
    const isCore = (name) => CORE_FILES.has(name);
    const isModFile = (name) => MOD_EXTENSIONS.includes(path.extname(name).toLowerCase());
    const toRel = (p) => (api.getRelative ? api.getRelative(p) : path.relative(PATHS.mods, p).replace(/\\/g, '/'));
    const toBaseRel = (p) => path.relative(PATHS.base, p).replace(/\\/g, '/');
    const fromBaseRel = (rel) => path.join(PATHS.base, ...rel.split('/'));
    const clamp = (v, min, max) => Math.max(min, Math.min(v, max));

    /** True when `p` lies strictly inside `root` (the root itself does not count). */
    function isInside(root, p) {
        const rel = path.relative(root, p);
        return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
    }

    /**
     * Creates a DOM element. Text always goes through text nodes; markup is accepted only via
     * `icon`, which must be one of the trusted SVG strings above.
     */
    function h(tag, props = {}, children = []) {
        const node = document.createElement(tag);
        const { className, text, title, icon, attrs = {}, on = {} } = props;
        if (className) node.className = className;
        if (title) node.title = title;
        if (icon) node.innerHTML = icon;
        if (text !== undefined) node.append(document.createTextNode(text));
        Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
        Object.entries(on).forEach(([evt, fn]) => node.addEventListener(evt, fn));
        children.filter(Boolean).forEach((child) => node.append(child));
        return node;
    }

    /** Icon-only button that never lets the click reach the tree row underneath. */
    function iconButton(iconKey, title, onClick, extraClass = '') {
        const handler = (e) => { e.stopPropagation(); onClick(e); };
        return h('button', { className: `pcmc-icon-btn ${extraClass}`.trim(), title, icon: ICONS[iconKey], on: { click: handler } });
    }

    function openPath(p) {
        shell.openPath(p)
            .then((err) => { if (err) toast(err, 'error'); })
            .catch((e) => toast(e.message, 'error'));
    }

    // Electron 32 removed File.path; webUtils is its replacement.
    const getFilePath = (file) => (electron.webUtils && electron.webUtils.getPathForFile
        ? electron.webUtils.getPathForFile(file)
        : file.path);

    /** Opens a native file picker; resolves with absolute paths (never resolves if cancelled). */
    function pickFiles({ accept, multiple = false }) {
        return new Promise((resolve) => {
            const input = h('input', { attrs: { type: 'file', accept } });
            input.multiple = multiple;
            input.onchange = () => resolve(Array.from(input.files).map(getFilePath).filter(Boolean));
            input.click();
        });
    }

    // =====================================================================
    // FILE SYSTEM PRIMITIVES
    // =====================================================================
    function copyRecursive(src, dest) {
        if (fs.lstatSync(src).isDirectory()) {
            fs.mkdirSync(dest, { recursive: true });
            fs.readdirSync(src).forEach((name) => copyRecursive(path.join(src, name), path.join(dest, name)));
            return;
        }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
    }

    function movePath(src, dest) {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        try {
            fs.renameSync(src, dest);
        } catch (e) {
            // A custom base dir may sit on another drive, where rename is impossible.
            if (e.code !== 'EXDEV') throw e;
            copyRecursive(src, dest);
            fs.rmSync(src, { recursive: true, force: true });
        }
    }

    function sizeOnDisk(p) {
        try {
            const stat = fs.lstatSync(p);
            if (!stat.isDirectory()) return stat.size || 0;
            return fs.readdirSync(p).reduce((sum, name) => sum + sizeOnDisk(path.join(p, name)), 0);
        } catch (e) {
            return 0;
        }
    }

    function formatBytes(bytes) {
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
    }

    function countFilesOnDisk(p) {
        try {
            if (!fs.lstatSync(p).isDirectory()) return 1;
            return fs.readdirSync(p).reduce((sum, name) => sum + countFilesOnDisk(path.join(p, name)), 0);
        } catch (e) {
            return 0;
        }
    }

    function readDirSafe(dir) {
        if (!fs.existsSync(dir)) return [];
        try {
            return fs.readdirSync(dir);
        } catch (e) {
            warn(`Cannot read ${dir}`, e);
            return [];
        }
    }

    /** Throws unless every path is inside Mods/ or Mods_data/ and outside the backup store. */
    function assertManaged(paths) {
        const bad = paths.find((p) => !(isInside(PATHS.mods, p) || isInside(PATHS.data, p))
            || p === PATHS.backups || isInside(PATHS.backups, p));
        if (bad) throw new Error(`Refusing to touch a path outside PCMC folders: ${bad}`);
    }

    function snapshotLocalStorage(keys) {
        return Object.fromEntries(keys
            .filter((k) => localStorage.getItem(k) !== null)
            .map((k) => [k, localStorage.getItem(k)]));
    }

    // =====================================================================
    // BACKUPS (rollback store)
    // =====================================================================
    /**
     * Rollback store in Mods_data/#backup/ModManager/<timestamp>_<action>/.
     * Each entry holds the saved files and a manifest.json with paths relative to the
     * collection root, so backups survive a moved base directory.
     */
    const Backups = (() => {
        const MANIFEST = 'manifest.json';
        const backupSize = (m) => m.items.length + Object.keys(m.localStorage || {}).length;

        function uniqueId(action) {
            const stamp = new Date().toISOString().replace(/[:.]/g, '-');
            const base = `${stamp}_${action}`;
            let id = base;
            for (let n = 2; fs.existsSync(path.join(PATHS.backups, id)); n += 1) id = `${base}-${n}`;
            return id;
        }

        function readManifest(id) {
            try {
                return JSON.parse(fs.readFileSync(path.join(PATHS.backups, id, MANIFEST), 'utf-8'));
            } catch (e) {
                return null;
            }
        }

        function transferItems(manifest, dir, paths, move, save) {
            paths.forEach((p, i) => {
                // A parent folder moved earlier in the same backup already took this path with it.
                if (!fs.existsSync(p)) return;
                const stored = `${i}_${path.basename(p)}`;
                (move ? movePath : copyRecursive)(p, path.join(dir, stored));
                manifest.items.push({ original: toBaseRel(p), stored });
                save();
            });
        }

        /**
         * Saves paths (copy, or move when the action itself is a removal) and LocalStorage entries.
         * Returns the manifest; `id` is null when there was nothing to save.
         */
        function create(action, paths = [], { move = false, localStorage: lsEntries = null } = {}) {
            const existing = [...new Set(paths)].filter((p) => fs.existsSync(p));
            const hasLs = !!lsEntries && Object.keys(lsEntries).length > 0;
            if (!existing.length && !hasLs) return { id: null, action, items: [], localStorage: null };
            const id = uniqueId(action);
            const dir = path.join(PATHS.backups, id);
            fs.mkdirSync(dir, { recursive: true });
            const manifest = { id, action, version: VERSION, createdAt: new Date().toISOString(), items: [], localStorage: hasLs ? lsEntries : null };
            // Rewritten after every item so a failure midway still leaves a restorable record.
            const save = () => fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify(manifest, null, 2));
            save();
            transferItems(manifest, dir, existing, move, save);
            return manifest;
        }

        /** Newest first. */
        function list() {
            return readDirSafe(PATHS.backups)
                .map(readManifest)
                .filter((m) => m && Array.isArray(m.items) && typeof m.createdAt === 'string')
                .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        }

        function restoreTargets(manifest) {
            const targets = manifest.items.map((item) => ({
                from: path.join(PATHS.backups, manifest.id, item.stored),
                to: fromBaseRel(item.original),
            }));
            assertManaged(targets.map((x) => x.to));
            const missing = targets.find((x) => !fs.existsSync(x.from));
            if (missing) throw new Error(`Backup is incomplete, missing: ${missing.from}`);
            return targets;
        }

        /** Restores a backup after moving the current versions into a new 'restore' backup. */
        function restore(id) {
            const manifest = readManifest(id);
            if (!manifest) throw new Error(`Backup not found: ${id}`);
            const targets = restoreTargets(manifest);
            const lsEntries = manifest.localStorage || {};
            const safety = create('restore', targets.map((x) => x.to), { move: true, localStorage: snapshotLocalStorage(Object.keys(lsEntries)) });
            targets.forEach((x) => copyRecursive(x.from, x.to));
            Object.entries(lsEntries).forEach(([k, v]) => localStorage.setItem(k, v));
            return safety;
        }

        return { create, list, restore, backupSize };
    })();

    // =====================================================================
    // MOD OPERATIONS (every change goes through a backup)
    // =====================================================================
    const settingsPaths = () => [PATHS.modsConfig, PATHS.ghostConfig, PATHS.storage];
    const modsPaths = () => readDirSafe(PATHS.mods).filter((n) => !/^[.#]/.test(n)).map((n) => path.join(PATHS.mods, n));

    /** Settings (+ mod folders); paths nested in another listed path are dropped to avoid double copies. */
    function restorePointPaths(includeMods) {
        const all = includeMods ? [...modsPaths(), ...settingsPaths()] : settingsPaths();
        return all.filter((p) => !all.some((other) => isInside(other, p)));
    }

    const emitChange = (action, backupId) => window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { action, backupId } }));
    const finish = (action, manifest) => { emitChange(action, manifest.id); return manifest; };

    /** File operations shared by the UI and the public API; each one is reversible via Backups. */
    const ModOps = {
        /** Removes paths by moving them into a new backup. */
        remove(action, paths) {
            assertManaged(paths);
            return finish(action, Backups.create(action, paths, { move: true }));
        },
        /** Copies `src` over `dest` for each pair, saving whatever gets overwritten. */
        overwrite(action, pairs) {
            const effective = pairs.filter(({ src, dest }) => path.resolve(src) !== path.resolve(dest));
            assertManaged(effective.map((p) => p.dest));
            const manifest = Backups.create(action, effective.map((p) => p.dest));
            effective.forEach(({ src, dest }) => copyRecursive(src, dest));
            return finish(action, manifest);
        },
        /** Installs a single mod file into `targetDir` (User_mods by default). */
        installFile(src, targetDir = PATHS.userMods) {
            const dest = path.join(targetDir, path.basename(src));
            if (!isInside(PATHS.mods, dest)) throw new Error(`Install target is outside Mods: ${dest}`);
            return ModOps.overwrite('install', [{ src, dest }]);
        },
        /** Installs a folder recursively into `targetDir` while backing up any overwritten files. */
        installFolder(srcDir, targetDir) {
            if (!isInside(PATHS.mods, targetDir)) throw new Error(`Install target is outside Mods: ${targetDir}`);
            return ModOps.overwrite('install', [{ src: srcDir, dest: targetDir }]);
        },
        /** Copies paths into a backup without changing them. */
        snapshot(action, paths) {
            assertManaged(paths);
            return Backups.create(action, paths);
        },
        /** Copies the current state into a backup without changing anything (a restore point). */
        createRestorePoint(includeMods = false) {
            return finish('restorepoint', Backups.create('restorepoint', restorePointPaths(includeMods)));
        },
        backupLocalStorage(action, keys) {
            return finish(action, Backups.create(action, [], { localStorage: snapshotLocalStorage(keys) }));
        },
        restore(id) {
            return finish('restore', Backups.restore(id));
        },
    };

    // =====================================================================
    // DATA PATHS (Cache / Storage of mods)
    // =====================================================================
    /** Reads pcmc-mod.json inside a folder when present, else null. */
    function readFolderManifest(dirPath) {
        const mf = path.join(dirPath, 'pcmc-mod.json');
        if (!fs.existsSync(mf)) return null;
        try {
            return JSON.parse(fs.readFileSync(mf, 'utf-8'));
        } catch (e) {
            return null;
        }
    }

    /** Lists Cache and Storage once per window so rendering rows does not hit the disk. */
    const buildDataIndex = () => ({ cache: readDirSafe(PATHS.cache), storage: readDirSafe(PATHS.storage) });

    /** Resolves Cache/Storage paths of a mod: MOD_DATA_MAP entries plus case-insensitive name prefix. */
    function findDataPaths(fileName, index) {
        const name = path.parse(fileName).name.toLowerCase();
        const mapped = MOD_DATA_MAP[name] || { cache: [], storage: [] };
        const match = (entries, explicit, dir) => entries
            .filter((entry) => explicit.includes(entry) || entry.toLowerCase().startsWith(name))
            .map((entry) => path.join(dir, entry));
        return { cache: match(index.cache, mapped.cache, PATHS.cache), storage: match(index.storage, mapped.storage, PATHS.storage) };
    }

    /** Data of a file node, or of every mod file inside a folder node (prefers pcmc-mod.json when present). */
    function collectNodeData(index, node) {
        if (node.isFolder) {
            const manifest = readFolderManifest(node.path);
            if (manifest && manifest.data) {
                const resolveList = (names, dir) => (Array.isArray(names) ? names : [])
                    .map((n) => path.join(dir, n))
                    .filter((p) => fs.existsSync(p));
                return {
                    cache: resolveList(manifest.data.cache, PATHS.cache),
                    storage: resolveList(manifest.data.storage, PATHS.storage),
                };
            }
        }
        const files = node.isFolder ? flattenFiles(node).filter((f) => isModFile(f.name)) : [node];
        const merge = (key) => [...new Set(files.flatMap((f) => findDataPaths(f.name, index)[key]))];
        return { cache: merge('cache'), storage: merge('storage') };
    }

    // =====================================================================
    // MODS TREE
    // =====================================================================
    const byFolderThenName = (a, b) => (a.isDirectory() === b.isDirectory()
        ? a.name.localeCompare(b.name)
        : (a.isDirectory() ? -1 : 1));

    function readDirEntries(dir) {
        if (!fs.existsSync(dir)) return [];
        try {
            return fs.readdirSync(dir, { withFileTypes: true })
                .filter((item) => !/^[.#]/.test(item.name))
                .sort(byFolderThenName);
        } catch (e) {
            warn(`Cannot read ${dir}`, e);
            return [];
        }
    }

    function toTreeNode(dir, item) {
        const full = path.join(dir, item.name);
        if (item.isDirectory()) {
            const sub = buildFileTree(full);
            return sub.children.length ? sub : null;
        }
        if (!TREE_EXTENSIONS.includes(path.extname(item.name).toLowerCase())) return null;
        return { name: item.name, path: full, type: 'file', isFolder: false };
    }

    /** Builds the mods tree: .js/.css/.json only, '.'/'#' entries skipped, empty folders dropped. */
    function buildFileTree(dirPath) {
        const children = readDirEntries(dirPath).map((item) => toTreeNode(dirPath, item)).filter(Boolean);
        return { name: path.basename(dirPath), path: dirPath, type: 'folder', isFolder: true, children };
    }

    const flattenFiles = (node) => (node.isFolder ? (node.children || []).flatMap(flattenFiles) : [node]);
    const hasRunnableFiles = (node) => (node.isFolder ? (node.children || []).some(hasRunnableFiles) : isModFile(node.name));

    // =====================================================================
    // GHOST MODE
    // =====================================================================
    /** Hides PCMC launchers in Ghost Mode; ModPanel_hider.js reveals them from the top bar. */
    function applyGhostStyle() {
        const old = byId(GHOST_STYLE_ID);
        if (old) old.remove();
        if (localStorage.getItem(GHOST_KEY) !== '1') return;
        const css = `#mod-master-panel, #${BUTTON_ID} { opacity: 0 !important; pointer-events: none !important; transition: opacity 0.5s ease !important; }`;
        (document.head || document.documentElement).appendChild(h('style', { attrs: { id: GHOST_STYLE_ID }, text: css }));
    }

    const GhostConfig = {
        load() {
            if (!fs.existsSync(PATHS.ghostConfig)) return {};
            try {
                return JSON.parse(fs.readFileSync(PATHS.ghostConfig, 'utf-8'));
            } catch (e) {
                warn('ghost_config.json is unreadable', e);
                return {};
            }
        },
        save(config) {
            try {
                fs.writeFileSync(PATHS.ghostConfig, JSON.stringify(config, null, 2));
                return true;
            } catch (e) {
                warn('ghost_config.json write failed', e);
                toast(t('err_save_ghost'), 'error');
                return false;
            }
        },
    };

    const isGhostAllowed = (ctx, file) => isCore(file.name) || ctx.ghostConfig[toRel(file.path)] === true;

    function folderGhostState(ctx, node) {
        const files = flattenFiles(node).filter((f) => isModFile(f.name));
        const active = files.filter((f) => isGhostAllowed(ctx, f)).length;
        const custom = files.filter((f) => !isCore(f.name) && isGhostAllowed(ctx, f)).length;
        const direct = (node.children || []).some((c) => !c.isFolder && isModFile(c.name) && isGhostAllowed(ctx, c));
        return {
            tone: active === 0 ? 'off' : (custom > 0 ? 'custom' : 'core'),
            partial: active > 0 && active < files.length,
            pinned: direct || (files.length > 0 && active === files.length),
            title: t('tip_ghost_folder'),
        };
    }

    /** Pure view state of a row's ghost toggle. */
    function ghostStateOf(ctx, node, core) {
        if (!hasRunnableFiles(node)) return { hidden: true };
        if (core) return { tone: 'core', pinned: true, locked: true, title: t('tip_ghost_core') };
        if (!ctx.customGhost) return { hidden: true };
        if (node.isFolder) return folderGhostState(ctx, node);
        const on = isGhostAllowed(ctx, node);
        return { tone: on ? 'custom' : 'off', pinned: on, title: t(on ? 'tip_ghost_remove' : 'tip_ghost_allow') };
    }

    function applyGhostState(btn, bar, state) {
        btn.className = ['pcmc-icon-btn', state.hidden ? 'mm-hidden' : `mm-ghost-${state.tone}`,
            state.partial && 'mm-ghost-partial', state.pinned && 'is-active', state.locked && 'mm-ghost-locked']
            .filter(Boolean).join(' ');
        btn.title = state.title || '';
        bar.classList.toggle('has-active', !!state.pinned);
    }

    function onGhostRowClick(ctx, node, core) {
        if (core || !ctx.customGhost || !hasRunnableFiles(node)) return;
        const files = flattenFiles(node).filter((f) => isModFile(f.name) && !isCore(f.name)).map((f) => toRel(f.path));
        const enable = files.some((f) => ctx.ghostConfig[f] !== true);
        const next = { ...ctx.ghostConfig };
        files.forEach((f) => { if (enable) next[f] = true; else delete next[f]; });
        if (!GhostConfig.save(next)) return;
        ctx.ghostConfig = next;
        ctx.hooks.refreshGhost();
    }

    // =====================================================================
    // DIALOGS & OPERATION RUNNER
    // =====================================================================
    /** Stops keyboard events from bubbling to Plasticity global hotkey listeners. */
    function isolateKeyEvents(el) {
        if (!el) return;
        const stop = (e) => e.stopPropagation();
        ['keydown', 'keyup', 'keypress'].forEach((evt) => el.addEventListener(evt, stop));
    }

    /** PCMC dialog with paragraphs separated by blank lines and optional structured DOM content. */
    function showDialog(title, lines, buttons, contentNode = null) {
        if (!ui()) return null;
        const cleanLines = (lines || []).filter(Boolean);
        ui().showDialog(title, cleanLines.join('\n\n'), buttons);
        const overlay = document.body.lastElementChild;
        isolateKeyEvents(overlay);
        // showDialog writes text via textContent; pre-line keeps our line breaks while staying HTML-free.
        const p = overlay && overlay.querySelector('p');
        if (!p) return overlay;
        p.style.whiteSpace = 'pre-line';
        if (contentNode) {
            if (!cleanLines.length) p.style.display = 'none';
            p.insertAdjacentElement('afterend', contentNode);
        }
        return overlay;
    }

    function describePaths(paths) {
        const shown = paths.slice(0, DESCRIBE_LIMIT).map((p) => `- ${toBaseRel(p)}`);
        const rest = paths.length - shown.length;
        return [...shown, rest > 0 ? tf('lbl_and_more', { n: rest }) : ''].filter(Boolean).join('\n');
    }

    const cancelButton = () => ({ label: t('act_cancel') });

    /** Runs a file operation, reports success (with backup size) or failure, then calls onDone. */
    function runOperation(operation, { success, onDone } = {}) {
        try {
            const manifest = operation();
            const size = manifest ? Backups.backupSize(manifest) : 0;
            toast([success, size ? tf('msg_backup_saved', { n: size }) : ''].filter(Boolean).join(' '), 'success');
            if (onDone) onDone(manifest);
        } catch (e) {
            console.error(TAG, e);
            toast(`${t('err_operation')} ${e.message}`, 'error');
        }
    }

    function promptRestart(onLater) {
        showDialog(t('title'), [t('msg_restart')], [
            { label: t('act_later'), action: onLater },
            { label: t('act_restart'), primary: true, action: restartApp },
        ]);
    }

    // =====================================================================
    // ROW ACTIONS
    // =====================================================================
    function onReset(ctx, node) {
        const { cache, storage } = collectNodeData(ctx.dataIndex, node);
        const clear = (paths, msgKey) => () => runOperation(() => ModOps.remove('reset', paths), { success: t(msgKey), onDone: ctx.refresh });
        const buttons = [
            cache.length && { label: `${t('act_clear_cache')} (${cache.length})`, action: clear(cache, 'msg_cache_cleared') },
            storage.length && { label: `${t('act_clear_storage')} (${storage.length})`, danger: true, action: clear(storage, 'msg_storage_cleared') },
            cancelButton(),
        ].filter(Boolean);
        const target = node.isFolder ? `"${node.name}" ${t('lbl_subitems')}` : `"${node.name}"`;
        showDialog(t('dlg_reset_title'), [`${t('dlg_reset_text')} ${target}`, describePaths([...cache, ...storage]), t('msg_backup_note')], buttons);
    }

    function deleteLines(node, dataPaths) {
        const core = flattenFiles(node).filter((f) => isCore(f.name)).map((f) => f.name);
        return [
            `${t(node.isFolder ? 'dlg_del_folder_text' : 'dlg_del_mod_text')} "${node.name}"`,
            node.isFolder ? tf('lbl_files_count', { n: countFilesOnDisk(node.path) }) : '',
            core.length ? tf('dlg_del_core_warn', { files: core.join(', ') }) : '',
            dataPaths.length ? `${t('dlg_del_full_text')}\n${describePaths(dataPaths)}` : '',
            t('msg_backup_note'),
        ];
    }

    function onDelete(ctx, node) {
        const { cache, storage } = collectNodeData(ctx.dataIndex, node);
        const dataPaths = [...cache, ...storage];
        const remove = (paths) => () => runOperation(() => ModOps.remove('delete', paths), { success: t('msg_deleted'), onDone: ctx.refresh });
        const buttons = dataPaths.length
            ? [cancelButton(),
                { label: t(node.isFolder ? 'act_folder_only' : 'act_file_only'), action: remove([node.path]) },
                { label: t('act_delete_all'), danger: true, action: remove([node.path, ...dataPaths]) }]
            : [cancelButton(), { label: t('act_delete'), danger: true, action: remove([node.path]) }];
        const titleKey = node.isFolder ? 'dlg_del_folder_title' : (dataPaths.length ? 'dlg_del_full_title' : 'dlg_del_mod_title');
        showDialog(t(titleKey), deleteLines(node, dataPaths), buttons);
    }

    /** Asks before overwriting existing files; runs immediately when nothing gets overwritten. */
    function confirmOverwrite(title, pairs, run) {
        const existing = pairs.map((p) => p.dest).filter((p) => fs.existsSync(p));
        if (!existing.length) return run();
        showDialog(title, [t('dlg_overwrite_text'), describePaths(existing), t('msg_backup_note')],
            [cancelButton(), { label: t('act_overwrite'), danger: true, action: run }]);
    }

    async function onReplace(ctx, node) {
        const accept = node.isFolder ? REPLACE_ACCEPT : path.extname(node.name);
        const sources = await pickFiles({ accept, multiple: node.isFolder });
        if (!sources.length) return;
        const pairs = node.isFolder
            ? sources.map((src) => ({ src, dest: path.join(node.path, path.basename(src)) }))
            : [{ src: sources[0], dest: node.path }];
        confirmOverwrite(t('dlg_replace_title'), pairs,
            () => runOperation(() => ModOps.overwrite('replace', pairs), { success: t('msg_replaced'), onDone: ctx.refresh }));
    }

    async function onInstall(ctx) {
        const [src] = await pickFiles({ accept: MOD_EXTENSIONS.join(',') });
        if (!src) return;
        const pairs = [{ src, dest: path.join(PATHS.userMods, path.basename(src)) }];
        confirmOverwrite(t('dlg_install_title'), pairs,
            () => runOperation(() => ModOps.installFile(src), { success: t('msg_installed'), onDone: ctx.refresh }));
    }

    function onApply(ctx) {
        const next = ctx.selection.collectConfig(ctx.config);
        if (JSON.stringify(next) !== JSON.stringify(ctx.config)) {
            try { ModOps.snapshot('config', [PATHS.modsConfig]); } catch (e) { warn('mods_config.json snapshot failed', e); }
        }
        if (api.saveConfig(next) === false) {
            toast(t('err_save_config'), 'error');
            return;
        }
        if (typeof ctx.hooks.onApplied === 'function') ctx.hooks.onApplied(next);
        promptRestart(() => ctx.win.remove());
    }

    function onGhostToggle(ctx) {
        if (ctx.isGhost) {
            localStorage.removeItem(GHOST_KEY);
            restartApp();
            return;
        }
        showDialog(t('btn_ghost'), [t('dlg_ghost_on_text')], [cancelButton(), {
            label: t('act_restart'), primary: true,
            action: () => { localStorage.setItem(GHOST_KEY, '1'); restartApp(); },
        }]);
    }

    // =====================================================================
    // TREE SECTION
    // =====================================================================
    function updateFolderState(cb, childrenDiv) {
        const all = Array.from(childrenDiv.querySelectorAll('input[type="checkbox"][data-file]'));
        if (!all.length) return;
        const checked = all.filter((c) => c.checked).length;
        cb.checked = checked === all.length;
        cb.indeterminate = checked > 0 && checked < all.length;
    }

    function updateParents(cb) {
        let row = cb.closest('.pcmc-tree-row');
        while (row) {
            const container = row.parentElement;
            const parentRow = container && container.classList.contains('pcmc-tree-children') ? container.previousElementSibling : null;
            if (!parentRow || !parentRow.classList.contains('pcmc-tree-row')) return;
            const parentCb = parentRow.querySelector('input[data-folder-cb]');
            if (parentCb) updateFolderState(parentCb, container);
            row = parentRow;
        }
    }

    function syncAllFolders(list) {
        list.querySelectorAll('input[data-folder-cb]').forEach((cb) => {
            const row = cb.closest('.pcmc-tree-row');
            if (row && row.pcmcChildrenDiv) updateFolderState(cb, row.pcmcChildrenDiv);
        });
    }

    function onCheckboxChanged(ctx, cb) {
        updateParents(cb);
        ctx.hooks.onSelectionChange();
    }

    /** True when a tree folder or file belongs to protected core/system infrastructure. */
    function isSystemNode(node) {
        if (!node) return false;
        // Boot screen is optional cosmetic UI; keep it toggleable even if Store marks the package as core.
        if (node.name === '_BootScreen' || node.name === '_BootScreen.js') return false;
        if (node.isFolder) {
            if (CORE_FOLDERS.has(node.name)) return true;
            const mf = readFolderManifest(node.path);
            return Boolean(mf && mf.core);
        }
        if (isCore(node.name) || node.name.startsWith('_PCMC_')) return true;
        if (node.name === 'inspector_ui.js') return false;
        const parentName = path.basename(path.dirname(node.path));
        return CORE_FOLDERS.has(parentName);
    }

    function setupFolderCheckbox(ctx, cb, row, locked = false) {
        cb.dataset.folderCb = 'true';
        cb.checked = true;
        row.dataset.isFolder = 'true';
        if (locked) {
            cb.disabled = true;
            row.dataset.isCore = 'true';
            return cb;
        }
        cb.onclick = (e) => {
            e.stopPropagation();
            const state = cb.indeterminate ? true : cb.checked;
            cb.indeterminate = false;
            cb.checked = state;
            const children = row.pcmcChildrenDiv ? row.pcmcChildrenDiv.querySelectorAll('input[type="checkbox"]') : [];
            children.forEach((c) => { if (!c.disabled) { c.checked = state; c.indeterminate = false; } });
            onCheckboxChanged(ctx, cb);
        };
        return cb;
    }

    function createRowCheckbox(ctx, node, row, fileBoxes) {
        const rel = toRel(node.path);
        row.dataset.relPath = rel.toLowerCase();
        if (node.isFolder) {
            row.dataset.isFolder = 'true';
            if (!hasRunnableFiles(node)) return h('span', { className: 'mm-row-cb-spacer' });
            const cb = h('input', { className: 'mm-row-cb', attrs: { type: 'checkbox' } });
            return setupFolderCheckbox(ctx, cb, row, isSystemNode(node));
        }
        // Only .js/.css are executed by injector.js; data/localization .json files stay visible for opening without toggles.
        if (!isModFile(node.name)) return h('span', { className: 'mm-row-cb-spacer' });
        const cb = h('input', { className: 'mm-row-cb', attrs: { type: 'checkbox' } });
        const locked = isSystemNode(node);
        cb.dataset.file = rel;
        cb.checked = ctx.config[rel] !== false;
        if (locked) {
            cb.checked = true;
            cb.disabled = true;
            row.dataset.isCore = 'true';
        } else {
            fileBoxes.push(cb);
        }
        cb.onchange = (e) => { e.stopPropagation(); onCheckboxChanged(ctx, cb); };
        return cb;
    }

    function createRowIcon(node) {
        if (node.isFolder) return h('span', { className: 'mm-folder-icon', icon: ICONS.folder });
        const ext = path.extname(node.name).slice(1).toLowerCase();
        return h('span', { className: `mm-file-badge mm-badge-${ext}`, text: FILE_BADGES[ext] || '#' });
    }

    function createGhostToggle(ctx, node, bar, core) {
        const btn = iconButton('ghost', '', () => onGhostRowClick(ctx, node, core));
        bar._updateGhost = () => applyGhostState(btn, bar, ghostStateOf(ctx, node, core));
        bar._updateGhost();
        return btn;
    }

    function hasNodeData(ctx, node) {
        const { cache, storage } = collectNodeData(ctx.dataIndex, node);
        return cache.length + storage.length > 0;
    }

    let cachedStoreIndex = null;
    let storeIndexPromise = null;

    /** Maps normalized relative mod paths (folder or single-file) to Store package metadata and update status. */
    function buildStoreCatalogIndex(packages, client) {
        const index = new Map();
        const activeDir = client && typeof client.detectActiveVersionDir === 'function'
            ? client.detectActiveVersionDir(PATHS.mods)
            : path.basename(path.dirname(SCRIPT_DIR));
        const resolveRel = (logical) => (client && typeof client.resolveLogicalPath === 'function'
            ? client.resolveLogicalPath(logical, activeDir)
            : String(logical || '').replace(/^@active\//, `${activeDir}/`).replace(/^@user\//, 'User_mods/'));
        const canCheckStatus = client && typeof client.computePackageStatus === 'function' && typeof client.loadStoreState === 'function';
        const storeState = canCheckStatus ? client.loadStoreState(PATHS.showcase) : null;
        const diskManifests = canCheckStatus && typeof client.scanDiskManifests === 'function'
            ? client.scanDiskManifests(PATHS.mods)
            : undefined;

        (packages || []).forEach((pkg) => {
            if (!pkg || !pkg.id || pkg._localOnly) return;
            const info = canCheckStatus
                ? client.computePackageStatus(pkg, storeState, PATHS.mods, { diskManifests })
                : null;
            const entry = {
                id: pkg.id,
                version: pkg.version || '',
                hasUpdate: Boolean(info && info.status === 'update_available'),
            };
            if (pkg.installRoot) {
                const rootRel = resolveRel(pkg.installRoot).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
                if (rootRel && rootRel !== activeDir.toLowerCase() && rootRel !== 'user_mods') index.set(rootRel, entry);
                return;
            }
            (Array.isArray(pkg.files) ? pkg.files : []).forEach((f) => {
                if (!f || !f.path || String(f.path).startsWith('@localization/')) return;
                const fileRel = resolveRel(f.path).replace(/\\/g, '/').toLowerCase();
                if (fileRel) index.set(fileRel, entry);
            });
        });
        return index;
    }

    /** Loads the Store catalog index in the background so Installed rows can link to Store cards. */
    function ensureStoreCatalogIndex(onReady, { force = false } = {}) {
        if (cachedStoreIndex && !force) {
            if (onReady) onReady(cachedStoreIndex);
            return;
        }
        const mods = loadStoreModules();
        if (!mods || !mods.client) return;
        if (!storeIndexPromise || force) {
            const storeState = mods.client.loadStoreState(PATHS.showcase);
            storeIndexPromise = mods.client.fetchAllRegistries(storeState.repositories, {
                cachedRevokedRepos: storeState.cachedRevokedRepos || [],
                lastOfficialGeneratedAt: storeState.lastOfficialGeneratedAt || null,
            })
                .then((res) => {
                    if (res && Array.isArray(res.packages) && res.packages.length) {
                        cachedStoreIndex = buildStoreCatalogIndex(res.packages, mods.client);
                    }
                    return cachedStoreIndex;
                })
                .catch(() => cachedStoreIndex)
                .finally(() => { storeIndexPromise = null; });
        }
        storeIndexPromise.then((idx) => { if (idx && onReady) onReady(idx); });
    }

    function resolveStoreEntry(node) {
        if (!cachedStoreIndex || !node || !node.path) return null;
        const rel = toRel(node.path).replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
        return cachedStoreIndex.get(rel) || null;
    }

    function createStoreLinkButton(ctx, node, bar) {
        const btn = iconButton('store', t('tip_open_in_store'), () => {
            const entry = resolveStoreEntry(node);
            if (entry) ctx.openStorePackage(entry.id);
        }, 'mm-store-link-btn');
        bar._updateStoreLink = () => {
            const entry = resolveStoreEntry(node);
            const hasStore = Boolean(entry);
            const hasUpdate = Boolean(entry && entry.hasUpdate);
            btn.classList.toggle('mm-hidden', !hasStore);
            btn.classList.toggle('is-active', hasStore);
            btn.classList.toggle('has-update', hasUpdate);
            btn.title = hasUpdate
                ? tf('tip_open_in_store_update', { version: entry.version })
                : t('tip_open_in_store');
            bar.classList.toggle('has-store-link', hasStore);
        };
        bar._updateStoreLink();
        return btn;
    }

    function createRowActions(ctx, node) {
        const core = isCore(node.name);
        const sysNode = isSystemNode(node);
        const bar = h('div', { className: 'mm-actions' });
        const openTip = t(node.isFolder ? 'tip_edit_folder' : 'tip_edit_file');
        bar.append(
            createStoreLinkButton(ctx, node, bar),
            createGhostToggle(ctx, node, bar, core),
            iconButton(node.isFolder ? 'open-with' : 'edit', openTip, () => openPath(node.path)),
        );
        if (core || sysNode || node.name === 'User_mods') return bar;
        bar.append(iconButton('refresh', t(node.isFolder ? 'tip_replace_folder' : 'tip_replace'), () => onReplace(ctx, node)));
        if (hasNodeData(ctx, node)) bar.append(iconButton('broom', t('tip_reset'), () => onReset(ctx, node)));
        bar.append(iconButton('trash', t('tip_delete'), () => onDelete(ctx, node), 'mm-btn-danger-icon'));
        return bar;
    }

    function toggleFileRow(node, e, toggleFn, row) {
        const cb = row.querySelector('input[type="checkbox"]');
        if (node.isFolder || !cb || cb.disabled) return false;
        cb.checked = !cb.checked;
        cb.dispatchEvent(new Event('change'));
        return true;
    }

    function createSelectionApi(list, fileBoxes) {
        const allInputs = () => Array.from(list.querySelectorAll('input[data-file]'));
        return {
            allChecked: () => fileBoxes.every((c) => c.checked),
            setAll(state) {
                fileBoxes.forEach((c) => { c.checked = state; });
                syncAllFolders(list);
            },
            getFileKeys: () => allInputs().map((c) => c.dataset.file),
            getLockedKeys: () => new Set(allInputs().filter((c) => c.disabled).map((c) => c.dataset.file)),
            applyConfig(map) {
                fileBoxes.forEach((c) => { c.checked = map[c.dataset.file] !== false; });
                syncAllFolders(list);
            },
            collectConfig(base) {
                const next = { ...base };
                allInputs().forEach((c) => { next[c.dataset.file] = c.checked; });
                return next;
            },
        };
    }

    function createTreeSection(ctx) {
        const list = h('div', { className: 'pcmc-scroll-area', attrs: { id: 'mod-manager-tree' } });
        const fileBoxes = [];
        ui().createTreeView({
            container: list,
            data: ctx.rootNode.children,
            defaultExpanded: false,
            renderPrefix: (node, row) => createRowCheckbox(ctx, node, row, fileBoxes),
            renderIcon: createRowIcon,
            renderActions: (node) => createRowActions(ctx, node),
            onRowClick: toggleFileRow,
        });
        syncAllFolders(list);
        ctx.selection = createSelectionApi(list, fileBoxes);
        ctx.hooks.refreshGhost = () => list.querySelectorAll('.mm-actions').forEach((bar) => bar._updateGhost && bar._updateGhost());
        ctx.hooks.refreshStoreLinks = () => list.querySelectorAll('.mm-actions').forEach((bar) => bar._updateStoreLink && bar._updateStoreLink());
        return list;
    }

    // =====================================================================
    // SYSTEM TOOLS WINDOW
    // =====================================================================
    function closeTools() {
        const win = byId(TOOLS_ID);
        if (win) win.remove();
    }

    const section = (title, children, headerExtra) => h('div', { className: 'mm-section' }, [
        h('div', { className: 'mm-section-head' }, [h('span', { className: 'mm-section-title', text: title }), headerExtra]),
        ...children,
    ]);

    const blockButton = (label, onClick, { danger = false, icon } = {}) => h('button', {
        className: `pcmc-btn mm-block-btn${danger ? ' pcmc-btn-danger' : ''}`, icon: icon && ICONS[icon], on: { click: onClick },
    }, [h('span', { text: label })]);

    function onGhostConfigReset(ctx) {
        showDialog(t('btn_reset_ghost_cfg'), [t('dlg_ghost_reset_text'), t('msg_backup_note')], [cancelButton(), {
            label: t('act_reset'), danger: true,
            action: () => runOperation(() => ModOps.remove('ghost', [PATHS.ghostConfig]), {
                success: t('msg_ghost_cfg_reset'),
                onDone: () => { ctx.ghostConfig = {}; ctx.hooks.refreshGhost(); },
            }),
        }]);
    }

    function createGhostSettingsSection(ctx) {
        const toggle = ui().createSwitchRow({
            label: t('lbl_enable_custom_ghost'),
            checked: ctx.customGhost,
            onChange: (val) => {
                if (val) localStorage.setItem(CUSTOM_GHOST_KEY, '1'); else localStorage.removeItem(CUSTOM_GHOST_KEY);
                closeTools();
                ctx.refresh();
            },
        });
        toggle.wrapper.classList.add('mm-switch-row');
        return section(t('title_ghost_settings'), [
            h('div', { className: 'mm-warn', text: t('msg_ghost_warn') }),
            toggle.wrapper,
            blockButton(t('btn_reset_ghost_cfg'), () => onGhostConfigReset(ctx), { danger: true }),
        ]);
    }

    function onRestore(ctx, manifest) {
        const date = new Date(manifest.createdAt).toLocaleString();
        const files = manifest.items.map((item) => fromBaseRel(item.original));
        showDialog(t('dlg_restore_title'), [tf('dlg_restore_text', { n: Backups.backupSize(manifest), date }), describePaths(files)], [cancelButton(), {
            label: t('act_restore'), primary: true,
            action: () => runOperation(() => ModOps.restore(manifest.id), {
                success: t('msg_restored'),
                onDone: () => { closeTools(); ctx.refresh(); promptRestart(); },
            }),
        }]);
    }

    function backupRows(ctx) {
        const items = Backups.list().slice(0, BACKUP_LIST_LIMIT);
        if (!items.length) return [h('div', { className: 'mm-backup-empty', text: t('lbl_no_backups') })];
        return items.map((m) => h('div', { className: 'mm-backup-row' }, [
            h('span', {
                className: 'mm-backup-meta',
                text: `${new Date(m.createdAt).toLocaleString()} - ${t(`backup_action_${m.action}`)} (${Backups.backupSize(m)})`,
                title: [...m.items.map((i) => i.original), ...Object.keys(m.localStorage || {})].join('\n'),
            }),
            iconButton('restore', t('act_restore'), () => onRestore(ctx, m)),
        ]));
    }

    function openBackupsFolder() {
        try { fs.mkdirSync(PATHS.backups, { recursive: true }); } catch (e) { warn('Cannot create backups folder', e); }
        openPath(PATHS.backups);
    }

    function onCreateRestorePoint() {
        const sum = (paths) => formatBytes(paths.reduce((s, p) => s + sizeOnDisk(p), 0));
        const create = (includeMods) => () => runOperation(() => ModOps.createRestorePoint(includeMods), {
            success: t('msg_restore_point_created'),
            onDone: () => { closeTools(); },
        });
        showDialog(t('btn_create_restore_point'), [tf('dlg_restore_point_text', { settings: sum(settingsPaths()), mods: sum(modsPaths()) })], [
            cancelButton(),
            { label: t('act_rp_settings'), primary: true, action: create(false) },
            { label: t('act_rp_full'), action: create(true) },
        ]);
    }

    const createBackupsSection = (ctx) => section(t('title_backups'), [
        h('div', { className: 'mm-backup-list' }, backupRows(ctx)),
        blockButton(t('btn_create_restore_point'), onCreateRestorePoint, { icon: 'restore' }),
    ], iconButton('open-with', t('tip_open_backups'), openBackupsFolder));

    const isGarbageKey = (k) => GARBAGE_LS_KEYS.includes(k) || GARBAGE_LS_PREFIXES.some((p) => k.startsWith(p));

    function onCleanGarbage() {
        const keys = Object.keys(localStorage).filter(isGarbageKey);
        if (!keys.length) { toast(t('msg_ls_nothing')); return; }
        const kb = (keys.reduce((sum, k) => sum + (k.length + (localStorage.getItem(k) || '').length) * 2, 0) / 1024).toFixed(1);
        const preview = keys.slice(0, DESCRIBE_LIMIT).map((k) => `- ${k}`).concat(keys.length > DESCRIBE_LIMIT ? [tf('lbl_and_more', { n: keys.length - DESCRIBE_LIMIT })] : []);
        showDialog(t('title_ls_tools'), [tf('dlg_ls_garbage_text', { n: keys.length }), preview.join('\n'), t('msg_backup_note')], [cancelButton(), {
            label: t('act_delete'), danger: true,
            action: () => runOperation(() => {
                const manifest = ModOps.backupLocalStorage('localstorage', keys);
                keys.forEach((k) => localStorage.removeItem(k));
                return manifest;
            }, { success: `${t('msg_ls_garbage_cleaned')} ${keys.length} (${kb} KB).` }),
        }]);
    }

    function collectPersonalKeys() {
        const keys = new Set(PERSONAL_LS_KEYS);
        const mods = loadStoreModules();
        if (mods && mods.client && typeof mods.client.scanDiskManifests === 'function') {
            mods.client.scanDiskManifests(PATHS.mods).forEach((m) => {
                const extra = m && m.data && Array.isArray(m.data.personalLocalStorage) ? m.data.personalLocalStorage : [];
                extra.forEach((k) => { if (typeof k === 'string' && k) keys.add(k); });
            });
        }
        return Array.from(keys);
    }

    function onResetPersonal() {
        // No backup on purpose: this button exists to scrub keys and paths, a copy on disk would defeat it.
        showDialog(t('title_ls_tools'), [t('msg_ls_personal_confirm'), t('msg_ls_no_backup')], [cancelButton(), {
            label: t('act_delete'), danger: true,
            action: () => {
                const present = collectPersonalKeys().filter((k) => localStorage.getItem(k) !== null);
                present.forEach((k) => localStorage.removeItem(k));
                toast(`${t('msg_ls_personal_cleared')} ${present.length}`, 'success');
            },
        }]);
    }

    const createLocalStorageSection = () => section(t('title_ls_tools'), [
        blockButton(t('btn_clean_ls_garbage'), onCleanGarbage, { icon: 'broom' }),
        blockButton(t('btn_reset_ls_personal'), onResetPersonal, { danger: true, icon: 'trash' }),
    ]);

    function onFactoryReset() {
        showDialog(t('btn_factory_reset'), [t('dlg_factory_text'), t('msg_backup_note')], [cancelButton(), {
            label: t('act_reset'), danger: true,
            action: () => runOperation(() => ModOps.remove('factory', [PATHS.modsConfig, PATHS.ghostConfig]), { onDone: restartApp }),
        }]);
    }

    const createConfigSection = () => section(t('title_security_tools'), [
        blockButton(t('btn_factory_reset'), onFactoryReset, { danger: true }),
    ]);

    function loadWindowSize() {
        try {
            const raw = JSON.parse(localStorage.getItem(WIN_SIZE_KEY) || 'null');
            if (raw && raw.w >= 520 && raw.h >= 460) return raw;
        } catch (e) {}
        return { w: 920, h: 660 };
    }

    function saveWindowSize(win) {
        if (!win || win.dataset.mmExpanded === '1') return;
        const w = Math.round(win.offsetWidth);
        const hVal = Math.round(win.offsetHeight);
        if (w >= 520 && hVal >= 460) {
            try { localStorage.setItem(WIN_SIZE_KEY, JSON.stringify({ w, h: hVal })); } catch (e) {}
        }
    }

    const BACKDROP_ID = 'pcmc-mod-manager-backdrop';

    function removeBackdrop() {
        const el = byId(BACKDROP_ID);
        if (el) el.remove();
    }

    function syncBackdrop(win, visible) {
        if (typeof document === 'undefined' || !document.body) return;
        if (!visible) {
            removeBackdrop();
            return;
        }
        let backdrop = byId(BACKDROP_ID);
        if (!backdrop) {
            backdrop = h('div', { className: 'mm-backdrop', attrs: { id: BACKDROP_ID } });
            document.body.appendChild(backdrop);
        }
        const winZ = parseInt((win && win.style && win.style.zIndex) || '', 10) || 100000;
        backdrop.style.zIndex = String(Math.max(1, winZ - 1));
    }

    function applyWindowedGeometry(win, rect = null) {
        const saved = rect || loadWindowSize();
        const w = clamp(saved.width || saved.w || 920, 520, Math.max(520, window.innerWidth - 32));
        const hVal = clamp(saved.height || saved.h || 660, 460, Math.max(460, window.innerHeight - 32));
        const left = rect && Number.isFinite(rect.left)
            ? clamp(Math.round(rect.left), 16, Math.max(16, window.innerWidth - w - 16))
            : Math.max(16, Math.round((window.innerWidth - w) / 2));
        const top = rect && Number.isFinite(rect.top)
            ? clamp(Math.round(rect.top), 16, Math.max(16, window.innerHeight - hVal - 16))
            : Math.max(16, Math.round((window.innerHeight - hVal) / 2));
        win.classList.remove('mm-fullscreen');
        win.dataset.mmExpanded = '0';
        win.style.left = `${left}px`;
        win.style.top = `${top}px`;
        win.style.width = `${w}px`;
        win.style.height = `${hVal}px`;
        syncBackdrop(win, false);
    }

    function applyFullscreenGeometry(win) {
        win.classList.add('mm-fullscreen');
        win.dataset.mmExpanded = '1';
        win.style.left = '20px';
        win.style.top = '60px';
        win.style.width = 'calc(100vw - 40px)';
        win.style.height = 'calc(100vh - 80px)';
        syncBackdrop(win, true);
    }

    function createExpandButton(win) {
        let prevRect = null;
        const syncIcon = (btn) => {
            const full = win.dataset.mmExpanded === '1';
            btn.innerHTML = full ? ICONS.minimize : ICONS.maximize;
            btn.title = t(full ? 'tip_restore_size' : 'tip_expand');
        };
        const btn = iconButton('minimize', t('tip_restore_size'), () => {
            const expanded = win.dataset.mmExpanded === '1';
            if (expanded) {
                applyWindowedGeometry(win, prevRect);
            } else {
                const r = win.getBoundingClientRect();
                prevRect = { left: r.left, top: r.top, width: r.width, height: r.height };
                applyFullscreenGeometry(win);
            }
            syncIcon(btn);
        }, 'mm-expand-btn');
        syncIcon(btn);
        return btn;
    }

    function windowHeader(title, onClose, extraButtons = []) {
        return h('div', { className: 'pcmc-window-header' }, [
            h('span', { className: 'mm-window-title', text: title }),
            h('div', { className: 'mm-header-actions' }, [
                ...extraButtons,
                iconButton('close', t('tip_close'), onClose),
            ]),
        ]);
    }

    function mountWindow(win, header, { resizable = false } = {}) {
        document.body.appendChild(win);
        if (!ui()) return;
        ui().makeDraggable(win, header);
        if (resizable && typeof ui().makeResizable === 'function') {
            ui().makeResizable(win, {
                minWidth: 520,
                minHeight: 460,
                handles: 'all',
                onResizeEnd: () => {
                    win.dataset.mmExpanded = '0';
                    saveWindowSize(win);
                },
            });
            win.append(h('div', { className: 'mm-resize-grip', attrs: { 'aria-hidden': 'true' } }));
        }
        ui().bringWindowToFront(win);
    }

    function placeNear(win, anchor, width) {
        const rect = anchor.getBoundingClientRect();
        const left = clamp(rect.left - 250, 8, window.innerWidth - width - 8);
        const top = clamp(rect.bottom + 10, 8, window.innerHeight - 120);
        win.style.cssText = `top:${top}px; left:${left}px; width:${width}px; z-index:100200;`;
    }

    function openSystemTools(ctx, anchor) {
        if (byId(TOOLS_ID)) return;
        const win = h('div', { className: 'pcmc-window', attrs: { id: TOOLS_ID } });
        const header = windowHeader(t('title_system_tools'), () => win.remove());
        const content = h('div', { className: 'pcmc-scroll-area mm-tools-content' }, [
            createGhostSettingsSection(ctx), createBackupsSection(ctx), createLocalStorageSection(), createConfigSection(),
        ]);
        win.append(header, content);
        placeNear(win, anchor, 320);
        mountWindow(win, header);
    }

    // =====================================================================
    // MAIN WINDOW
    // =====================================================================
    function createGhostButton(ctx) {
        const state = h('b', { className: ctx.isGhost ? 'mm-on' : 'mm-off', text: t(ctx.isGhost ? 'lbl_on' : 'lbl_off') });
        return h('button', {
            className: `pcmc-btn mm-ghost-btn${ctx.isGhost ? ' pcmc-btn-danger' : ''}`,
            icon: ICONS.ghost,
            on: { click: () => onGhostToggle(ctx) },
        }, [h('span', { className: 'mm-ghost-label', text: `${t('btn_ghost')}: ` }, [state])]);
    }

    let cachedPresetsApi = undefined;
    function loadPresetsModule() {
        if (cachedPresetsApi !== undefined) return cachedPresetsApi;
        try {
            const modPath = path.join(SCRIPT_DIR, '#presets', 'mod_presets.js');
            cachedPresetsApi = fs.existsSync(modPath) ? api.require(modPath) : null;
        } catch (e) {
            warn('Failed to load #presets/mod_presets.js:', e && e.message ? e.message : e);
            cachedPresetsApi = null;
        }
        return cachedPresetsApi;
    }

    function addSelectionListener(ctx, listener) {
        const prev = ctx.hooks.onSelectionChange;
        ctx.hooks.onSelectionChange = () => {
            if (typeof prev === 'function') prev();
            listener();
        };
    }

    function createMasterSwitch(ctx) {
        const input = h('input', { attrs: { type: 'checkbox' } });
        input.onchange = () => {
            ctx.selection.setAll(input.checked);
            ctx.hooks.onSelectionChange();
        };
        addSelectionListener(ctx, () => { input.checked = ctx.selection.allChecked(); });
        input.checked = ctx.selection.allChecked();
        return h('div', { className: 'mm-master' }, [
            h('span', { text: t('enable_all') }),
            h('label', { className: 'pcmc-switch' }, [input, h('span', { className: 'pcmc-switch-slider' })]),
        ]);
    }

    function promptPresetDialog({ title, initialName = '', showMode = false, defaultStrict = true, submitLabel, onSubmit }) {
        const nameInput = h('input', {
            className: 'mm-preset-input',
            attrs: { type: 'text', value: initialName, placeholder: t('preset_name_placeholder'), maxlength: '64' },
        });
        const strictCb = showMode ? h('input', { attrs: { type: 'checkbox' } }) : null;
        if (strictCb) {
            strictCb.checked = defaultStrict;
            isolateKeyEvents(strictCb);
        }
        const fields = [nameInput];
        if (strictCb) {
            fields.push(
                h('label', { className: 'mm-preset-check' }, [strictCb, h('span', { text: t('preset_strict_mode') })]),
                h('div', { className: 'mm-preset-hint', text: t('preset_strict_hint') }),
            );
        }
        let overlay = null;
        const submit = () => onSubmit({ name: nameInput.value, mode: strictCb && !strictCb.checked ? 'blacklist' : 'whitelist' });
        isolateKeyEvents(nameInput);
        nameInput.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
                e.preventDefault();
                const ok = overlay && overlay.querySelector('.pcmc-btn-primary');
                if (ok) ok.click();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                const cancel = overlay && overlay.querySelector('.pcmc-btn:not(.pcmc-btn-primary)');
                if (cancel) cancel.click();
                else if (overlay) overlay.remove();
            }
        });
        overlay = showDialog(title, [], [cancelButton(), { label: submitLabel, primary: true, action: submit }], h('div', { className: 'mm-preset-dialog' }, fields));
        setTimeout(() => { nameInput.focus(); nameInput.select(); }, 20);
    }

    function createPresetBar(ctx) {
        const presetsApi = loadPresetsModule();
        if (!presetsApi) return null;

        let store = presetsApi.loadPresetsStore(PATHS.presets, ctx.config);
        let selectedId = store.activePresetId;
        const labelOf = (p) => (p.id === presetsApi.DEFAULT_PRESET_ID ? t('preset_default') : p.name);
        const getKeys = () => ({ all: ctx.selection.getFileKeys(), locked: ctx.selection.getLockedKeys() });
        const getSelected = () => store.presets.find((p) => p.id === selectedId) || store.presets[0];

        const select = h('select', { className: 'mm-preset-select', title: t('preset_tip_select') });
        const persistStore = (nextStore) => {
            if (!presetsApi.savePresetsStore(PATHS.presets, nextStore)) {
                toast(t('preset_err_save'), 'error');
                return false;
            }
            store = nextStore;
            return true;
        };

        const syncControls = () => {
            const active = getSelected();
            if (!active) return;
            const { all, locked } = getKeys();
            const current = ctx.selection.collectConfig(ctx.config);
            const dirty = !presetsApi.isConfigMatchingPreset(current, active, all, locked);
            const isDefault = active.id === presetsApi.DEFAULT_PRESET_ID;
            select.innerHTML = '';
            store.presets.forEach((p) => {
                const suffix = (p.id === active.id && dirty) ? ' *' : '';
                select.append(h('option', { text: `${labelOf(p)}${suffix}`, attrs: { value: p.id } }));
            });
            select.value = active.id;
            saveBtn.disabled = !dirty;
            saveBtn.classList.toggle('is-dirty', dirty);
            renameBtn.disabled = isDefault;
            delBtn.disabled = isDefault;
        };

        const onSelectPreset = () => {
            const target = store.presets.find((p) => p.id === select.value);
            if (!target) return;
            selectedId = target.id;
            const { all, locked } = getKeys();
            ctx.selection.applyConfig(presetsApi.resolvePresetConfig(target, all, locked));
            ctx.hooks.onSelectionChange();
        };

        const commitSave = (active) => {
            const { all, locked } = getKeys();
            const files = presetsApi.buildPresetFiles(ctx.selection.collectConfig(ctx.config), active.mode, all, locked);
            const res = presetsApi.updatePreset(store, active.id, { files });
            if (!res.ok) { toast(t(res.errorKey), 'error'); return; }
            if (persistStore(presetsApi.setActivePreset(res.store, active.id))) {
                toast(tf('preset_msg_saved', { name: labelOf(res.preset) }));
                syncControls();
            }
        };

        const onSaveCurrent = () => {
            const active = getSelected();
            if (!active) return;
            if (active.id !== presetsApi.DEFAULT_PRESET_ID) { commitSave(active); return; }
            // Guard against accidental clicks on Save when the user meant to create a new preset.
            showDialog(t('preset_overwrite_default_title'), [t('preset_overwrite_default_text')], [
                cancelButton(),
                { label: t('preset_btn_new'), action: onCreatePreset },
                { label: t('act_overwrite'), primary: true, action: () => commitSave(active) },
            ]);
        };

        const onCreatePreset = () => promptPresetDialog({
            title: t('preset_new_title'),
            showMode: true,
            defaultStrict: true,
            submitLabel: t('act_create'),
            onSubmit: ({ name, mode }) => {
                const { all, locked } = getKeys();
                const files = presetsApi.buildPresetFiles(ctx.selection.collectConfig(ctx.config), mode, all, locked);
                const res = presetsApi.createPreset(store, { name, mode, files });
                if (!res.ok) { toast(t(res.errorKey), 'error'); return; }
                if (persistStore(res.store)) {
                    selectedId = res.preset.id;
                    toast(tf('preset_msg_created', { name: res.preset.name }));
                    syncControls();
                }
            },
        });

        const onRenamePreset = () => {
            const active = getSelected();
            if (!active || active.id === presetsApi.DEFAULT_PRESET_ID) return;
            promptPresetDialog({
                title: t('preset_rename_title'),
                initialName: active.name,
                submitLabel: t('act_rename'),
                onSubmit: ({ name }) => {
                    const res = presetsApi.updatePreset(store, active.id, { name });
                    if (!res.ok) { toast(t(res.errorKey), 'error'); return; }
                    if (persistStore(res.store)) {
                        toast(tf('preset_msg_renamed', { name: res.preset.name }));
                        syncControls();
                    }
                },
            });
        };

        const onDeletePreset = () => {
            const active = getSelected();
            if (!active || active.id === presetsApi.DEFAULT_PRESET_ID) return;
            showDialog(t('preset_delete_title'), [tf('preset_delete_text', { name: active.name })], [
                cancelButton(),
                {
                    label: t('act_delete'),
                    danger: true,
                    action: () => {
                        const res = presetsApi.deletePreset(store, active.id);
                        if (!res.ok) { toast(t(res.errorKey), 'error'); return; }
                        if (persistStore(res.store)) {
                            selectedId = store.activePresetId;
                            const nextActive = getSelected();
                            const { all, locked } = getKeys();
                            if (nextActive) ctx.selection.applyConfig(presetsApi.resolvePresetConfig(nextActive, all, locked));
                            toast(tf('preset_msg_deleted', { name: active.name }));
                            ctx.hooks.onSelectionChange();
                        }
                    },
                },
            ]);
        };

        select.onchange = onSelectPreset;
        const newBtn = h('button', {
            className: 'pcmc-btn mm-preset-new-btn',
            icon: ICONS.plus,
            title: t('preset_tip_new'),
            on: { click: onCreatePreset },
        }, [h('span', { text: t('preset_btn_new') })]);
        const saveBtn = iconButton('save', t('preset_tip_save'), onSaveCurrent, 'mm-preset-btn');
        const renameBtn = iconButton('edit', t('preset_tip_rename'), onRenamePreset, 'mm-preset-btn');
        const delBtn = iconButton('trash', t('preset_tip_delete'), onDeletePreset, 'mm-preset-btn mm-btn-danger-icon');

        addSelectionListener(ctx, syncControls);
        ctx.hooks.onApplied = () => {
            persistStore(presetsApi.setActivePreset(store, selectedId));
        };
        syncControls();

        return h('div', { className: 'mm-preset-bar' }, [select, newBtn, saveBtn, renameBtn, delBtn]);
    }

    function createToolbar(ctx) {
        const bar = h('div', { className: 'mm-toolbar' });
        const sysBtn = iconButton('gear', t('title_system_tools'), () => openSystemTools(ctx, sysBtn), 'mm-sys-btn');
        bar.append(createGhostButton(ctx), sysBtn);
        if (!ctx.isGhost) {
            const presetBar = createPresetBar(ctx);
            if (presetBar) bar.append(presetBar);
            bar.append(createMasterSwitch(ctx));
        }
        return bar;
    }

    const createFooter = (ctx) => h('div', { className: 'pcmc-window-footer mm-footer' }, [
        h('button', { className: 'pcmc-btn', text: t('btn_install'), on: { click: () => onInstall(ctx) } }),
        h('button', { className: 'pcmc-btn pcmc-btn-primary mm-apply', text: t('btn_apply'), on: { click: () => onApply(ctx) } }),
    ]);

    function initialGeometry() {
        const saved = loadWindowSize();
        const w = clamp(saved.w, 520, Math.max(520, window.innerWidth - 32));
        const hVal = clamp(saved.h, 460, Math.max(460, window.innerHeight - 32));
        const anchor = byId('theme-manager-window') || byId('theme-engine-editor');
        const r = anchor ? anchor.getBoundingClientRect() : null;
        const left = clamp(r ? r.left + 40 : Math.round((window.innerWidth - w) / 2), 16, Math.max(16, window.innerWidth - w - 16));
        const top = clamp(r ? r.top + 40 : Math.round((window.innerHeight - hVal) / 2), 16, Math.max(16, window.innerHeight - hVal - 16));
        return `top:${top}px; left:${left}px; width:${w}px; height:${hVal}px;`;
    }

    function loadStoreModules() {
        const clientPath = path.join(SCRIPT_DIR, '#store', 'store_client.js');
        const resolverPath = path.join(SCRIPT_DIR, '#store', 'store_resolver.js');
        const uiPath = path.join(SCRIPT_DIR, '#store', 'store_ui.js');
        if (!fs.existsSync(clientPath) || !fs.existsSync(resolverPath) || !fs.existsSync(uiPath)) return null;
        try {
            return {
                client: api.require(clientPath),
                resolver: api.require(resolverPath),
                ui: api.require(uiPath),
            };
        } catch (e) {
            warn('Failed to load #store modules', e);
            return null;
        }
    }

    function createStoreContainer(ctx) {
        const mods = loadStoreModules();
        if (!mods) {
            return {
                element: h('div', { className: 'mm-store-empty mm-store-error', text: t('store_err_unavailable') }),
                openPackage: () => {},
                getSelectedId: () => null,
            };
        }
        return mods.ui.createStoreView({
            ctx,
            client: mods.client,
            resolver: mods.resolver,
            env: {
                h, t, tf, ICONS, paths: PATHS, modOps: ModOps, stateFile: PATHS.showcase,
                lang: activeLang, getLang: () => activeLang,
                onOpenInstalled: (pkg) => ctx.focusInstalledPackage(pkg, mods.client),
                onCatalogLoaded: (packages) => {
                    cachedStoreIndex = buildStoreCatalogIndex(packages, mods.client);
                    ctx.hooks.refreshStoreLinks();
                },
                formatBytes, showDialog, cancelButton, toast, promptRestart,
                configApi: { getConfig: () => api.getConfig(), saveConfig: (c) => api.saveConfig(c) },
            },
        });
    }

    function createTabButton(id, label, iconKey, active, onSelect) {
        return h('button', {
            className: `mm-tab-btn${active ? ' is-active' : ''}`,
            icon: iconKey ? ICONS[iconKey] : undefined,
            attrs: { 'data-tab': id },
            on: { click: () => onSelect(id) },
        }, [h('span', { text: label })]);
    }

    /** Expands ancestor folders, scrolls to a mod row in the Installed tree, and flashes it. */
    function focusTreeRow(treeEl, pkg, client) {
        if (!treeEl || !pkg) return false;
        const activeDir = client && typeof client.detectActiveVersionDir === 'function'
            ? client.detectActiveVersionDir(PATHS.mods)
            : path.basename(path.dirname(SCRIPT_DIR));
        const resolveRel = (logical) => (client && typeof client.resolveLogicalPath === 'function'
            ? client.resolveLogicalPath(logical, activeDir)
            : String(logical || '').replace(/^@active\//, `${activeDir}/`).replace(/^@user\//, 'User_mods/'));

        const candidates = [];
        if (pkg.installRoot) candidates.push(resolveRel(pkg.installRoot).toLowerCase());
        if (Array.isArray(pkg.files)) {
            pkg.files.forEach((f) => {
                if (f && f.path && !String(f.path).startsWith('@localization/')) {
                    candidates.push(resolveRel(f.path).toLowerCase());
                }
            });
        }

        const rows = Array.from(treeEl.querySelectorAll('.pcmc-tree-row'));
        let targetRow = null;
        for (const cand of candidates) {
            targetRow = rows.find((r) => r.dataset && r.dataset.relPath === cand);
            if (targetRow) break;
        }
        if (!targetRow && pkg.name) {
            const lowerName = pkg.name.toLowerCase();
            targetRow = rows.find((r) => r.dataset && (r.dataset.name || '').toLowerCase() === lowerName);
        }
        if (!targetRow) return false;

        let cur = targetRow.parentElement;
        while (cur && cur !== treeEl) {
            if (cur.classList && cur.classList.contains('pcmc-tree-children')) {
                cur.classList.remove('collapsed');
                const parentRow = cur.previousElementSibling;
                const chev = parentRow && parentRow.querySelector && parentRow.querySelector('.pcmc-tree-chevron');
                if (chev) chev.classList.remove('collapsed');
            }
            cur = cur.parentElement;
        }
        // If target is a folder row, expand it once so its scripts/checkboxes are immediately visible.
        const nextEl = targetRow.nextElementSibling;
        if (nextEl && nextEl.classList && nextEl.classList.contains('pcmc-tree-children')) {
            nextEl.classList.remove('collapsed');
            const selfChev = targetRow.querySelector && targetRow.querySelector('.pcmc-tree-chevron');
            if (selfChev) selfChev.classList.remove('collapsed');
        }

        rows.forEach((r) => r.classList.remove('mm-row-teleport-flash'));
        targetRow.classList.add('mm-row-teleport-flash');
        if (typeof targetRow.scrollIntoView === 'function') {
            targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        setTimeout(() => targetRow.classList.remove('mm-row-teleport-flash'), 2000);
        return true;
    }

    function mountTabbedBody(win, ctx) {
        let activeTab = 'installed';
        let storeDirty = false;
        let treeEl = createTreeSection(ctx);
        const toolbar = createToolbar(ctx);
        const footer = createFooter(ctx);
        let storeView = null;
        const bodyHost = h('div', { className: 'mm-body-host' }, [treeEl]);

        ctx.hooks.onStoreChanged = () => { storeDirty = true; };

        const tabButtons = {};
        const switchTab = (tabId) => {
            if (activeTab === tabId) return;
            activeTab = tabId;
            Object.entries(tabButtons).forEach(([k, btn]) => btn.classList.toggle('is-active', k === tabId));
            const isStore = tabId === 'store';
            toolbar.classList.toggle('mm-hidden', isStore);
            footer.classList.toggle('mm-hidden', isStore);
            bodyHost.innerHTML = '';
            if (isStore) {
                if (!storeView) storeView = createStoreContainer(ctx);
                bodyHost.append(storeView.element);
                return;
            }
            if (storeDirty) {
                storeDirty = false;
                ctx.rootNode = buildFileTree(PATHS.mods);
                ctx.dataIndex = buildDataIndex();
                treeEl = createTreeSection(ctx);
                ctx.hooks.onSelectionChange();
                ensureStoreCatalogIndex(() => ctx.hooks.refreshStoreLinks(), { force: true });
            }
            bodyHost.append(treeEl);
        };

        ctx.openStoreTab = () => switchTab('store');
        ctx.openInstalledTab = () => switchTab('installed');
        ctx.openStorePackage = (pkgIdOrName) => {
            switchTab('store');
            if (storeView && typeof storeView.openPackage === 'function') storeView.openPackage(pkgIdOrName);
        };
        ctx.focusInstalledPackage = (pkg, client) => {
            switchTab('installed');
            const found = focusTreeRow(treeEl, pkg, client);
            if (!found) toast(t('store_err_not_in_tree'), 'error');
        };
        ctx.getActiveTab = () => activeTab;
        ctx.getSelectedPackageId = () => (storeView && typeof storeView.getSelectedId === 'function' ? storeView.getSelectedId() : null);

        tabButtons.store = createTabButton('store', t('tab_store'), 'store', false, switchTab);
        tabButtons.installed = createTabButton('installed', t('tab_installed'), 'folder', true, switchTab);
        const tabsBar = h('div', { className: 'mm-tabs' }, [tabButtons.store, tabButtons.installed]);
        win.append(tabsBar, toolbar, bodyHost, footer);
        ensureStoreCatalogIndex(() => ctx.hooks.refreshStoreLinks());
    }

    /** Reads bilingual _General_info.json and opens the sanitized About PCMC dialog. */
    function openAboutModal() {
        const activeDir = path.dirname(SCRIPT_DIR);
        const candidates = [
            path.join(activeDir, '_General_info.json'),
            path.join(activeDir, 'ModInfoPanel', 'Credits', '_General_info.json'),
        ];
        let info = null;
        for (const p of candidates) {
            if (!fs.existsSync(p)) continue;
            try { info = JSON.parse(fs.readFileSync(p, 'utf-8')); break; } catch (e) {}
        }
        const pickLoc = (val) => (val && typeof val === 'object' ? (val[activeLang] || val.ru || val.en || '') : String(val || ''));
        const rawHtml = info ? pickLoc(info.description) : '';
        const mods = loadStoreModules();
        const safeHtml = rawHtml && mods && mods.ui && typeof mods.ui.sanitizeInfoHtml === 'function'
            ? mods.ui.sanitizeInfoHtml(rawHtml)
            : '';
        const box = h('div', { className: 'pcmc-scroll-area mm-detail-rich', style: 'max-height:55vh;padding-right:8px;' });
        if (safeHtml) box.innerHTML = safeHtml;
        else box.textContent = t('about_empty');
        const heading = info ? `${pickLoc(info.title) || t('about_title')}${info.version ? ` v${info.version}` : ''}` : t('about_title');
        showDialog(heading, [], [{ label: t('act_close'), primary: true }], box);
    }

    function createAboutButton() {
        const infoSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><line x1="12" y1="10" x2="12" y2="16"/><line x1="12" y1="7" x2="12.01" y2="7"/></svg>';
        return h('button', {
            className: 'pcmc-icon-btn mm-tile-icon-btn',
            icon: infoSvg,
            title: t('tip_about_collection'),
            on: { click: openAboutModal },
        });
    }

    let activeWindowCtx = null;

    function createWindowContext(win) {
        return {
            win,
            isGhost: localStorage.getItem(GHOST_KEY) === '1',
            customGhost: localStorage.getItem(CUSTOM_GHOST_KEY) === '1',
            ghostConfig: GhostConfig.load(),
            config: api.getConfig() || {},
            rootNode: buildFileTree(PATHS.mods),
            dataIndex: buildDataIndex(),
            selection: null,
            hooks: { onSelectionChange: () => {}, refreshGhost: () => {}, refreshStoreLinks: () => {}, onStoreChanged: () => {} },
            openStoreTab: () => {},
            openInstalledTab: () => {},
            openStorePackage: () => {},
            focusInstalledPackage: () => {},
            getActiveTab: () => 'store',
            getSelectedPackageId: () => null,
            refresh: () => { removeBackdrop(); win.remove(); activeWindowCtx = null; showWindow(); },
        };
    }

    /** Reloads translations from Plasticity settings.json and updates any open window cleanly. */
    function syncLanguageFromPlasticity({ reopenIfNeeded = true } = {}) {
        const prevLang = activeLang;
        loadTranslations();
        const launcher = typeof document !== 'undefined' ? byId(BUTTON_ID) : null;
        if (launcher && launcher.title !== undefined) {
            launcher.title = t('title');
            if (launcher.hasAttribute && launcher.hasAttribute('data-pcmc-title')) {
                launcher.setAttribute('data-pcmc-title', t('title'));
            }
        }
        if (activeLang === prevLang || !reopenIfNeeded) return activeLang !== prevLang;
        const win = typeof document !== 'undefined' ? byId(WINDOW_ID) : null;
        if (!win || !activeWindowCtx) return true;
        const tab = activeWindowCtx.getActiveTab ? activeWindowCtx.getActiveTab() : 'store';
        const packageId = activeWindowCtx.getSelectedPackageId ? activeWindowCtx.getSelectedPackageId() : null;
        removeBackdrop();
        win.remove();
        activeWindowCtx = null;
        showWindow(packageId ? { packageId } : (tab === 'installed' ? { tab: 'installed' } : { tab: 'store' }));
        return true;
    }

    /** Opens the Mod Manager window in compact windowed mode (toggleable to fullscreen via header button). */
    function showWindow(opts = null) {
        syncLanguageFromPlasticity({ reopenIfNeeded: false });
        const existing = byId(WINDOW_ID);
        if (existing) {
            if (opts && opts.packageId && activeWindowCtx) activeWindowCtx.openStorePackage(opts.packageId);
            else if (opts && opts.tab === 'installed' && activeWindowCtx) activeWindowCtx.openInstalledTab();
            else if (opts && opts.tab === 'store' && activeWindowCtx) activeWindowCtx.openStoreTab();
            return;
        }
        if (!ui()) { warn('PCMC_UI is not loaded, Mod Manager window is unavailable'); return; }
        const win = h('div', { className: 'pcmc-window', attrs: { id: WINDOW_ID } });
        applyWindowedGeometry(win);
        const ctx = createWindowContext(win);
        activeWindowCtx = ctx;
        const closeWin = () => { removeBackdrop(); win.remove(); if (activeWindowCtx === ctx) activeWindowCtx = null; };
        const header = windowHeader(t('title'), closeWin, [createAboutButton(), createExpandButton(win)]);
        win.append(header);
        if (ctx.isGhost) {
            win.append(createToolbar(ctx), h('div', { className: 'pcmc-scroll-area mm-ghost-notice', text: t('msg_ghost_on') }));
        } else {
            mountTabbedBody(win, ctx);
        }
        mountWindow(win, header, { resizable: true });
        syncBackdrop(win, false);
        if (opts && opts.packageId) ctx.openStorePackage(opts.packageId);
        else if (opts && opts.tab === 'installed') ctx.openInstalledTab();
        else if (opts && opts.tab === 'store') ctx.openStoreTab();
    }

    // =====================================================================
    // STYLES
    // =====================================================================
    const STYLES = `
        #${WINDOW_ID}, #${TOOLS_ID} {
            --mm-warn: 229 169 59; --mm-danger: 229 72 77; --mm-ok: 76 195 138; --mm-js: 229 169 59; --mm-css: 96 165 250; --mm-on: 252 165 165;
            --mm-border: rgb(var(--neutral-100) / 0.08);
            --mm-surface: rgb(var(--neutral-800) / 0.45);
            --mm-surface-hover: rgb(var(--neutral-800) / 0.72);
            --mm-ease: cubic-bezier(0.22, 1, 0.36, 1);
        }
        #${WINDOW_ID} { min-width: 520px; min-height: 460px; }
        .mm-hidden { display: none !important; }
        .mm-window-title { font-weight: 500; }
        .mm-header-actions { display: inline-flex; align-items: center; gap: 4px; }
        .mm-resize-grip { position: absolute; right: 4px; bottom: 4px; width: 10px; height: 10px; pointer-events: none; opacity: 0.35; background: linear-gradient(135deg, transparent 50%, rgb(var(--neutral-300)) 50%, rgb(var(--neutral-300)) 62%, transparent 62%, transparent 78%, rgb(var(--neutral-300)) 78%); }
        .mm-tabs { display: flex; gap: 4px; padding: 8px 16px 0; border-bottom: 1px solid var(--mm-border); background: rgb(var(--neutral-900) / 0.28); }
        .mm-tab-btn { display: inline-flex; align-items: center; gap: 8px; height: 32px; padding: 0 12px; font-size: 12px; font-weight: 500; color: rgb(var(--neutral-400)); background: transparent; border: none; border-bottom: 2px solid transparent; cursor: pointer; transition: color 150ms var(--mm-ease), border-color 150ms var(--mm-ease); }
        .mm-tab-btn:hover { color: rgb(var(--neutral-200)); }
        .mm-tab-btn.is-active { color: rgb(var(--neutral-100)); border-bottom-color: rgb(var(--accent-500)); }
        .mm-body-host { flex: 1; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
        .mm-body-host > #mod-manager-tree { flex: 1; min-height: 0; }
        .mm-toolbar { padding: 8px 16px; border-bottom: 1px solid var(--mm-border); display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 13px; color: rgb(var(--neutral-300)); }
        .mm-toolbar .mm-sys-btn { padding: 4px; }
        .mm-preset-bar { display: inline-flex; align-items: center; gap: 4px; margin-right: auto; padding: 2px 6px; border-radius: 6px; border: 1px solid var(--mm-border); background: rgb(var(--neutral-900) / 0.45); }
        .mm-preset-select { height: 24px; max-width: 170px; padding: 0 8px; border-radius: 4px; border: 1px solid transparent; background: transparent; color: rgb(var(--neutral-100)); font-size: 12px; cursor: pointer; outline: none; }
        .mm-preset-select option { background: rgb(var(--neutral-800)); color: rgb(var(--neutral-100)); }
        .mm-preset-btn { width: 24px; height: 24px; border-radius: 4px; color: rgb(var(--neutral-400)); }
        .mm-preset-btn:hover:not(:disabled) { color: rgb(var(--neutral-100)); background: rgb(var(--neutral-100) / 0.08); }
        .mm-preset-btn:disabled { opacity: 0.35; cursor: default; }
        .mm-preset-btn.is-dirty { color: rgb(var(--accent-500)); }
        .mm-preset-new-btn { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border-radius: 4px; font-size: 11px; font-weight: 500; color: rgb(var(--accent-300, 147 197 253)); background: rgb(var(--accent-500) / 0.14); border: 1px solid rgb(var(--accent-500) / 0.35); }
        .mm-preset-new-btn:hover { color: rgb(var(--neutral-100)); background: rgb(var(--accent-500) / 0.28); border-color: rgb(var(--accent-500) / 0.6); }
        .mm-preset-dialog { display: flex; flex-direction: column; gap: 10px; margin: 6px 0 16px; }
        .mm-preset-input { width: 100%; height: 32px; padding: 0 10px; border-radius: 6px; border: 1px solid var(--mm-border); background: rgb(var(--neutral-900) / 0.7); color: rgb(var(--neutral-100)); font-size: 13px; outline: none; }
        .mm-preset-input:focus { border-color: rgb(var(--accent-500)); }
        .mm-preset-check { display: flex; align-items: center; gap: 8px; font-size: 12px; color: rgb(var(--neutral-200)); cursor: pointer; }
        .mm-preset-check input { accent-color: rgb(var(--accent-600)); }
        .mm-preset-hint { font-size: 11px; color: rgb(var(--neutral-400)); line-height: 1.4; }
        .mm-ghost-btn { font-size: 12px; padding: 4px 12px; display: flex; align-items: center; gap: 8px; transition: background-color 150ms var(--mm-ease), color 150ms var(--mm-ease); }
        .mm-ghost-btn:not(.pcmc-btn-danger) { background: none; }
        .mm-ghost-label { display: flex; align-items: center; gap: 4px; }
        .mm-on { color: rgb(var(--mm-on)); }
        .mm-off { color: rgb(var(--neutral-400)); }
        .mm-master { display: flex; align-items: center; gap: 8px; }
        #mod-manager-tree { padding: 12px; }
        .mm-ghost-notice { display: flex; height: 100%; align-items: center; justify-content: center; text-align: center; padding: 20px; color: rgb(var(--neutral-400)); font-size: 13px; }
        .mm-row-cb { margin-right: 8px; accent-color: rgb(var(--accent-600)); }
        .mm-row-cb-spacer { display: inline-block; width: 13px; height: 13px; margin-right: 8px; flex-shrink: 0; }
        .mm-folder-icon { display: flex; align-items: center; margin-right: 4px; }
        .mm-file-badge { width: 16px; text-align: center; font-size: 10px; font-weight: 500; margin-right: 4px; }
        .mm-badge-js { color: rgb(var(--mm-js)); }
        .mm-badge-css, .mm-badge-json { color: rgb(var(--mm-css)); }
        .mm-btn-danger-icon { color: rgb(var(--mm-danger)); }
        .mm-store-link-btn { position: relative; color: rgb(var(--accent-400, 96 165 250)); opacity: 0.55; transition: opacity 140ms var(--mm-ease), color 140ms var(--mm-ease); }
        .mm-store-link-btn.has-update { opacity: 1; color: rgb(var(--mm-warn)); }
        .mm-store-link-btn.has-update::after { content: ''; position: absolute; top: 1px; right: 1px; width: 6px; height: 6px; border-radius: 50%; background: rgb(var(--mm-warn)); box-shadow: 0 0 0 1.5px rgb(var(--neutral-900)); }
        .pcmc-tree-row:hover .mm-store-link-btn { opacity: 0.9; }
        .mm-store-link-btn:hover { opacity: 1 !important; color: rgb(var(--accent-300, 147 197 253)); }
        .mm-store-link-btn.has-update:hover { color: rgb(var(--mm-warn)); }
        .mm-ghost-off { color: rgb(var(--neutral-500)); }
        .mm-ghost-custom { color: rgb(var(--accent-500)); }
        .mm-ghost-core { color: var(--supporting, #db2777); }
        .mm-ghost-locked { cursor: not-allowed; }
        .mm-ghost-partial { opacity: 0.5; }
        .pcmc-tree-row .mm-actions .pcmc-icon-btn.mm-hidden { display: none !important; }
        .pcmc-tree-row .mm-actions { display: none; gap: 4px; margin-left: auto; }
        .pcmc-tree-row .mm-actions.has-active, .pcmc-tree-row .mm-actions.has-store-link { display: flex; }
        .pcmc-tree-row .mm-actions.has-active .pcmc-icon-btn:not(.is-active),
        .pcmc-tree-row .mm-actions.has-store-link .pcmc-icon-btn:not(.is-active) { display: none; }
        .pcmc-tree-row:hover .mm-actions { display: flex; }
        .pcmc-tree-row:hover .mm-actions.has-active .pcmc-icon-btn:not(.mm-hidden),
        .pcmc-tree-row:hover .mm-actions.has-store-link .pcmc-icon-btn:not(.mm-hidden) { display: inline-flex !important; }
        .pcmc-tree-row[data-is-folder="true"] .pcmc-tree-name { font-weight: 500; color: rgb(var(--neutral-200)); }
        .pcmc-tree-row[data-is-core="true"] .pcmc-tree-name { color: rgb(var(--neutral-500)); }
        .mm-footer { justify-content: flex-start; }
        .mm-footer .mm-apply { flex: 1; }
        .mm-tools-content { padding: 16px; display: flex; flex-direction: column; gap: 16px; }
        .mm-section { border: 1px solid var(--mm-border); border-radius: 8px; padding: 12px; background: var(--mm-surface); display: flex; flex-direction: column; gap: 8px; }
        .mm-section-head { display: flex; align-items: center; justify-content: space-between; }
        .mm-section-title { font-size: 12px; font-weight: 500; color: rgb(var(--neutral-200)); }
        .mm-warn { font-size: 11px; color: rgb(var(--mm-warn)); line-height: 1.4; }
        .mm-switch-row { border: none !important; padding: 0 !important; margin: 0 !important; }
        .mm-block-btn { width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px; }
        .mm-backup-list { display: flex; flex-direction: column; gap: 4px; max-height: 180px; overflow-y: auto; }
        .mm-backup-row { display: flex; align-items: center; gap: 8px; font-size: 12px; color: rgb(var(--neutral-300)); font-variant-numeric: tabular-nums; }
        .mm-backup-meta { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .mm-backup-empty { font-size: 12px; color: rgb(var(--neutral-400)); }
        .mm-store-root { flex: 1; min-height: 0; display: flex; flex-direction: column; }
        .mm-store-bar { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--mm-border); }
        .mm-search-wrap { flex: 1; min-width: 120px; position: relative; display: flex; align-items: center; }
        .mm-search-icon { position: absolute; left: 10px; display: inline-flex; color: rgb(var(--neutral-400)); pointer-events: none; }
        .mm-store-input, .mm-store-select { height: 32px; padding: 0 12px; font-size: 12px; font-weight: 400; color: rgb(var(--neutral-100)); background: rgb(var(--neutral-900) / 0.65); border: 1px solid var(--mm-border); border-radius: 8px; outline: none; transition: border-color 150ms var(--mm-ease), background-color 150ms var(--mm-ease); }
        .mm-store-search { width: 100%; padding-left: 32px; }
        .mm-store-input:focus, .mm-store-select:focus { border-color: rgb(var(--accent-500)); }
        .mm-store-select { flex: 0 0 132px; padding-right: 8px; cursor: pointer; }
        .mm-store-select-sm { flex: 0 0 116px; }
        .mm-store-status { padding: 8px 16px; font-size: 12px; color: rgb(var(--neutral-400)); border-bottom: 1px solid var(--mm-border); font-variant-numeric: tabular-nums; }
        .mm-store-repos { padding: 12px 16px; border-bottom: 1px solid var(--mm-border); background: rgb(var(--neutral-900) / 0.45); display: flex; flex-direction: column; gap: 8px; }
        .mm-repo-row { display: flex; align-items: center; gap: 8px; }
        .mm-repo-row .mm-store-input { flex: 1; min-width: 0; }
        .mm-repo-add { display: flex; gap: 8px; }
        .mm-repo-add .mm-store-input { flex: 1; min-width: 0; }
        .mm-store-progress { padding: 12px 16px; border-bottom: 1px solid var(--mm-border); background: rgb(var(--neutral-900) / 0.55); display: flex; flex-direction: column; gap: 8px; }
        .mm-store-progress-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .mm-store-progress-label { font-size: 12px; color: rgb(var(--neutral-200)); font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .mm-store-progress-track { height: 4px; border-radius: 4px; background: rgb(var(--neutral-100) / 0.08); overflow: hidden; }
        .mm-store-progress-fill { height: 100%; width: 100%; transform: scaleX(0); transform-origin: left center; background: rgb(var(--accent-500)); transition: transform 150ms var(--mm-ease); }
        .mm-store-scroll { flex: 1; min-width: 0; min-height: 0; padding: 16px; container-type: inline-size; container-name: storegrid; }
        .mm-store-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 190px), 1fr)); gap: 12px; align-content: start; }
        .mm-tile { min-width: 0; container-type: inline-size; container-name: storetile; border: 1px solid var(--mm-border); border-radius: 12px; padding: 16px; background: var(--mm-surface); display: flex; flex-direction: column; gap: 12px; min-height: 148px; cursor: pointer; transition: background-color 150ms var(--mm-ease), border-color 150ms var(--mm-ease); }
        .mm-tile:hover { background: var(--mm-surface-hover); border-color: rgb(var(--neutral-100) / 0.14); }
        .mm-tile-update { border-color: rgb(var(--accent-500) / 0.35); }
        .mm-tile-core { border-color: rgb(var(--accent-500) / 0.55); }
        .mm-tile-core:hover { border-color: rgb(var(--accent-500) / 0.8); }
        .mm-tile-pinned { border-color: rgb(var(--mm-warn) / 0.42); }
        .mm-tile-pinned:hover { border-color: rgb(var(--mm-warn) / 0.65); }
        .mm-tile-head { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
        .mm-tile-icon { position: relative; flex: 0 0 36px; width: 36px; height: 36px; border-radius: 8px; background: rgb(var(--neutral-900) / 0.72); border: 1px solid var(--mm-border); display: flex; align-items: center; justify-content: center; color: rgb(var(--neutral-200)); }
        .mm-tile-glyph { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; color: inherit; }
        .mm-tile-glyph svg { width: 18px; height: 18px; display: block; color: inherit !important; }
        .mm-tile-head-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
        .mm-tile-title { font-size: 13px; font-weight: 500; line-height: 18px; color: rgb(var(--neutral-100)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .mm-tile-meta { font-size: 12px; line-height: 16px; color: rgb(var(--neutral-400)); font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .mm-tile-inds { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; }
        .mm-ind { display: inline-flex; align-items: center; gap: 2px; width: 20px; height: 20px; justify-content: center; border-radius: 6px; color: rgb(var(--neutral-400)); background: rgb(var(--neutral-900) / 0.5); }
        .mm-ind-core { color: rgb(var(--accent-400, 96 165 250)); }
        .mm-ind-conflict { color: rgb(var(--mm-danger)); }
        .mm-ind-count { font-size: 10px; font-variant-numeric: tabular-nums; line-height: 1; }
        .mm-tile-desc { font-size: 12px; line-height: 18px; color: rgb(var(--neutral-300)); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; min-height: 36px; }
        .mm-tile-actions { margin-top: auto; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-top: 4px; }
        .mm-store-btn { height: 28px; padding: 0 12px; border-radius: 8px; font-size: 12px; font-weight: 500; display: inline-flex; align-items: center; gap: 6px; transition: background-color 150ms var(--mm-ease), border-color 150ms var(--mm-ease), color 150ms var(--mm-ease), transform 120ms var(--mm-ease); }
        .mm-store-btn:active:not(:disabled) { transform: scale(0.97); }
        .mm-tile-cta { flex: 1; min-width: 96px; justify-content: center; }
        .mm-tile-state { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: rgb(var(--neutral-400)); margin-right: auto; }
        .mm-state-ok { color: rgb(var(--mm-ok)); }
        .mm-state-warn { color: rgb(var(--mm-warn)); }
        .mm-state-local { color: rgb(var(--neutral-300)); }
        .mm-tile-local { border-style: dashed; border-color: rgb(var(--neutral-500) / 0.35); }
        .mm-store-section-head { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; padding: 12px 2px 4px; margin-top: 6px; border-top: 1px solid var(--mm-border); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: rgb(var(--neutral-400)); }
        .mm-store-section-count { padding: 1px 6px; border-radius: 999px; background: rgb(var(--neutral-800)); color: rgb(var(--neutral-300)); font-size: 10px; font-variant-numeric: tabular-nums; }
        .mm-tile-icon-group { display: inline-flex; align-items: center; gap: 4px; margin-left: auto; }
        .mm-tile-icon-btn { width: 28px; height: 28px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; color: rgb(var(--neutral-400)); transition: background-color 150ms var(--mm-ease), color 150ms var(--mm-ease), transform 120ms var(--mm-ease); }
        .mm-tile-icon-btn:hover:not(:disabled) { color: rgb(var(--neutral-100)); background: rgb(var(--neutral-100) / 0.08); }
        .mm-tile-icon-btn:active:not(:disabled) { transform: scale(0.97); }
        .mm-tile-icon-btn.is-active { color: rgb(var(--accent-500)); background: rgb(var(--accent-500) / 0.14); }
        .mm-pin-btn.is-pinned { color: rgb(var(--mm-warn)); }
        .mm-store-empty { grid-column: 1 / -1; padding: 32px 16px; text-align: center; font-size: 12px; color: rgb(var(--neutral-400)); white-space: pre-line; }
        .mm-store-error { color: rgb(var(--mm-danger)); }
        .mm-store-busy { opacity: 0.92; }
        .mm-store-workspace { flex: 1; min-height: 0; display: flex; overflow: hidden; }
        .mm-store-workspace > .mm-store-scroll { flex: 1; min-width: 0; }
        .mm-store-workspace.is-resizing { cursor: col-resize; user-select: none; }
        .mm-store-workspace.is-resizing * { pointer-events: none; }
        .mm-split-resizer { position: relative; flex: 0 0 8px; width: 8px; cursor: col-resize; user-select: none; background: transparent; }
        .mm-split-resizer::before { content: ''; position: absolute; top: 0; bottom: 0; left: 3px; width: 1px; background: var(--mm-border); transition: background-color 150ms var(--mm-ease); }
        .mm-split-resizer::after { content: ''; position: absolute; top: 50%; left: 2px; width: 3px; height: 28px; transform: translateY(-50%); border-radius: 2px; background: rgb(var(--neutral-400) / 0.45); transition: background-color 150ms var(--mm-ease), height 150ms var(--mm-ease); }
        .mm-split-resizer:hover::before, .mm-store-workspace.is-resizing .mm-split-resizer::before { background: rgb(var(--accent-500) / 0.7); }
        .mm-split-resizer:hover::after, .mm-store-workspace.is-resizing .mm-split-resizer::after { background: rgb(var(--accent-400, 96 165 250)); height: 42px; }
        .mm-tile.is-selected { border-color: rgb(var(--accent-500) / 0.85); background: rgb(var(--neutral-800) / 0.78); }
        .mm-ind-broken { color: rgb(var(--mm-warn)); background: rgb(var(--mm-warn) / 0.14); }
        .mm-detail-drawer { flex: 0 0 auto; width: 440px; min-width: 280px; max-width: calc(100% - 204px); background: rgb(var(--neutral-900) / 0.55); display: flex; flex-direction: column; min-height: 0; container-type: inline-size; container-name: storedrawer; }
        @container storegrid (max-width: 300px) { .mm-store-scroll { padding: 10px; } .mm-store-grid { gap: 8px; } }
        @container storetile (max-width: 225px) {
            .mm-tile { padding: 12px; gap: 8px; min-height: 128px; }
            .mm-tile-head { gap: 8px; }
            .mm-tile-icon { flex: 0 0 30px; width: 30px; height: 30px; }
            .mm-tile-glyph, .mm-tile-glyph svg { width: 15px; height: 15px; }
            .mm-tile-inds { display: none; }
            .mm-tile-actions { gap: 6px; }
        }
        @container storetile (min-width: 300px) {
            .mm-tile { padding: 18px; min-height: 156px; }
            .mm-tile-desc { -webkit-line-clamp: 3; min-height: 54px; }
        }
        @container storedrawer (max-width: 320px) {
            .mm-detail-head { padding: 10px 12px; }
            .mm-detail-body { padding: 12px; gap: 12px; }
        }
        @container storedrawer (min-width: 520px) {
            .mm-detail-shots { display: grid; grid-template-columns: repeat(auto-fill, minmax(128px, 1fr)); overflow-x: visible; }
            .mm-detail-shot { width: 100%; height: 76px; }
            .mm-detail-meta-grid { grid-template-columns: repeat(2, auto 1fr); gap: 8px 16px; }
        }
        .mm-detail-head { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--mm-border); background: rgb(var(--neutral-900) / 0.4); }
        .mm-detail-head-text { flex: 1; min-width: 0; }
        .mm-detail-title { font-size: 14px; font-weight: 600; color: rgb(var(--neutral-100)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .mm-detail-sub { font-size: 11px; color: rgb(var(--neutral-400)); font-variant-numeric: tabular-nums; }
        .mm-detail-body { flex: 1; min-height: 0; padding: 16px; display: flex; flex-direction: column; gap: 16px; }
        .mm-detail-cover { position: relative; width: 100%; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden; border: 1px solid var(--mm-border); background: rgb(var(--neutral-900) / 0.8); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .mm-detail-cover img { width: 100%; height: 100%; object-fit: cover; display: block; cursor: zoom-in; }
        .mm-detail-cover-placeholder { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: rgb(var(--neutral-400)); }
        .mm-detail-cover-placeholder svg { width: 40px; height: 40px; opacity: 0.72; color: inherit !important; }
        .mm-detail-cover-cat { font-size: 11px; padding: 2px 8px; border-radius: 6px; border: 1px solid var(--mm-border); background: rgb(var(--neutral-800) / 0.6); color: rgb(var(--neutral-300)); }
        .mm-detail-actions { display: flex; align-items: center; gap: 8px; }
        .mm-detail-section { display: flex; flex-direction: column; gap: 8px; }
        .mm-detail-sec-title { font-size: 11px; font-weight: 600; color: rgb(var(--neutral-400)); letter-spacing: 0.02em; }
        .mm-detail-shots { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; }
        .mm-detail-shot { flex: 0 0 112px; height: 64px; border-radius: 6px; overflow: hidden; border: 1px solid var(--mm-border); background: rgb(var(--neutral-900) / 0.8); padding: 0; cursor: zoom-in; transition: border-color 150ms var(--mm-ease); }
        .mm-detail-shot:hover { border-color: rgb(var(--accent-500) / 0.75); }
        .mm-detail-shot img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .mm-detail-rich { font-size: 12px; line-height: 1.6; color: rgb(var(--neutral-200)); }
        .mm-detail-rich p { margin: 0 0 8px; }
        .mm-detail-rich p:last-child { margin-bottom: 0; }
        .mm-detail-rich h2, .mm-detail-rich h3, .mm-detail-rich h4 { margin: 12px 0 6px; font-size: 12px; font-weight: 600; color: rgb(var(--neutral-100)); }
        .mm-detail-rich ul, .mm-detail-rich ol { margin: 0 0 8px; padding-left: 16px; color: rgb(var(--neutral-300)); }
        .mm-detail-rich li { margin-bottom: 4px; }
        .mm-detail-rich code { font-family: monospace; font-size: 11px; padding: 1px 5px; border-radius: 4px; background: rgb(var(--neutral-900) / 0.85); border: 1px solid var(--mm-border); color: rgb(var(--accent-300, 147 197 253)); }
        .mm-detail-rich a { color: rgb(var(--accent-400, 96 165 250)); text-decoration: underline; }
        .mm-detail-chips { display: flex; flex-wrap: wrap; gap: 6px; }
        .mm-detail-chip { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px; border-radius: 6px; font-size: 11px; border: 1px solid var(--mm-border); background: var(--mm-surface); color: rgb(var(--neutral-200)); cursor: pointer; transition: border-color 150ms var(--mm-ease), background-color 150ms var(--mm-ease); }
        .mm-detail-chip:hover { border-color: rgb(var(--accent-500) / 0.65); background: var(--mm-surface-hover); }
        .mm-detail-chip-ok { border-color: rgb(var(--mm-ok) / 0.35); }
        .mm-detail-chip-warn { border-color: rgb(var(--mm-warn) / 0.5); color: rgb(var(--mm-warn)); }
        .mm-detail-chip-danger { border-color: rgb(var(--mm-danger) / 0.5); color: rgb(var(--mm-danger)); }
        .mm-detail-meta-grid { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; font-size: 11px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--mm-border); background: rgb(var(--neutral-900) / 0.4); }
        .mm-detail-meta-k { color: rgb(var(--neutral-400)); }
        .mm-detail-meta-v { color: rgb(var(--neutral-200)); text-align: right; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .mm-dlg-stack { display: flex; flex-direction: column; gap: 10px; margin: 10px 0 4px; text-align: left; }
        .mm-dlg-card { border-radius: 8px; padding: 10px 12px; border: 1px solid var(--mm-border); background: rgb(var(--neutral-900) / 0.55); display: flex; flex-direction: column; gap: 6px; }
        .mm-dlg-card-info { border-color: rgb(var(--accent-500) / 0.4); background: rgb(var(--accent-500) / 0.08); }
        .mm-dlg-card-warn { border-color: rgb(var(--mm-warn) / 0.5); background: rgb(var(--mm-warn) / 0.09); }
        .mm-dlg-card-danger { border-color: rgb(var(--mm-danger) / 0.5); background: rgb(var(--mm-danger) / 0.09); }
        .mm-dlg-card-head { display: flex; align-items: center; gap: 8px; font-size: 12px; font-weight: 600; color: rgb(var(--neutral-100)); }
        .mm-dlg-card-warn .mm-dlg-card-head { color: rgb(var(--mm-warn)); }
        .mm-dlg-card-danger .mm-dlg-card-head { color: rgb(var(--mm-danger)); }
        .mm-dlg-card-note { font-size: 11px; line-height: 1.45; color: rgb(var(--neutral-300)); }
        .mm-dlg-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
        .mm-dlg-chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-variant-numeric: tabular-nums; background: rgb(var(--neutral-900) / 0.75); border: 1px solid var(--mm-border); color: rgb(var(--neutral-100)); }
        .mm-lightbox { position: fixed; inset: 0; z-index: 999999; background: rgb(0 0 0 / 0.84); display: flex; align-items: center; justify-content: center; padding: 32px; }
        .mm-lightbox-img { max-width: 90vw; max-height: 84vh; border-radius: 10px; border: 1px solid rgb(255 255 255 / 0.14); box-shadow: 0 24px 60px rgb(0 0 0 / 0.6); object-fit: contain; }
        .mm-lightbox-close { position: absolute; top: 16px; right: 16px; width: 36px; height: 36px; border-radius: 8px; border: 1px solid rgb(255 255 255 / 0.16); background: rgb(20 20 24 / 0.85); color: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
        .mm-lightbox-nav { position: absolute; top: 50%; transform: translateY(-50%); width: 38px; height: 38px; border-radius: 8px; border: 1px solid rgb(255 255 255 / 0.16); background: rgb(20 20 24 / 0.85); color: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
        .mm-lightbox-prev { left: 16px; }
        .mm-lightbox-next { right: 16px; }
        .mm-repo-trust { flex-shrink: 0; font-size: 10px; line-height: 1; padding: 4px 7px; border-radius: 6px; border: 1px solid var(--mm-border); white-space: nowrap; }
        .mm-repo-trust-ok { color: rgb(var(--mm-ok)); border-color: rgb(var(--mm-ok) / 0.35); background: rgb(var(--mm-ok) / 0.1); }
        .mm-repo-trust-err { color: rgb(var(--mm-danger)); border-color: rgb(var(--mm-danger) / 0.45); background: rgb(var(--mm-danger) / 0.1); }
        .mm-backdrop { position: fixed; inset: 0; background: rgb(0 0 0 / 0.56); backdrop-filter: blur(4px); }
        #${WINDOW_ID}.mm-fullscreen { top: 60px !important; left: 20px !important; width: calc(100vw - 40px) !important; height: calc(100vh - 80px) !important; max-width: calc(100vw - 40px) !important; max-height: calc(100vh - 80px) !important; border-radius: 12px !important; border: 1px solid var(--mm-border) !important; box-shadow: 0 24px 72px rgb(0 0 0 / 0.55) !important; background: rgb(var(--neutral-900) / 0.97) !important; backdrop-filter: blur(12px); }
        #${WINDOW_ID}.mm-fullscreen .mm-resize-grip { display: none; }
        .mm-view-switch { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border-radius: 8px; border: 1px solid var(--mm-border); background: rgb(var(--neutral-900) / 0.5); flex-shrink: 0; }
        .mm-view-btn { width: 24px; height: 24px; border-radius: 6px; display: inline-flex; align-items: center; justify-content: center; color: rgb(var(--neutral-400)); transition: background-color 150ms var(--mm-ease), color 150ms var(--mm-ease); }
        .mm-view-btn:hover { color: rgb(var(--neutral-100)); background: rgb(var(--neutral-100) / 0.08); }
        .mm-view-btn.is-active { color: rgb(var(--neutral-100)); background: rgb(var(--accent-500) / 0.24); }
        .mm-store-grid.mm-view-gallery { grid-template-columns: repeat(auto-fill, minmax(min(100%, 268px), 1fr)); gap: 14px; }
        .mm-store-grid.mm-view-gallery .mm-tile { padding: 12px; gap: 10px; }
        .mm-tile-cover { width: 100%; aspect-ratio: 16 / 9; border-radius: 8px; overflow: hidden; border: 1px solid var(--mm-border); background: rgb(var(--neutral-900) / 0.78); display: flex; align-items: center; justify-content: center; }
        .mm-tile-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .mm-tile-cover-empty { color: rgb(var(--neutral-400)); }
        .mm-tile-cover-empty svg { width: 28px; height: 28px; opacity: 0.7; }
        .mm-store-scroll:has(.mm-view-list) { padding-top: 0; }
        .mm-store-grid.mm-view-list { grid-template-columns: 1fr; gap: 5px; --mm-tbl-cols: minmax(220px, 1fr) 120px 104px 118px 144px 126px 212px; }
        .mm-table-head { display: grid; grid-template-columns: var(--mm-tbl-cols); align-items: center; gap: 12px; margin: 0 -16px 6px; padding: 11px 30px; border-bottom: 1px solid rgb(var(--neutral-100) / 0.1); font-size: 11px; font-weight: 600; letter-spacing: 0.02em; color: rgb(var(--neutral-300)); position: sticky; top: 0; z-index: 4; background: rgb(var(--neutral-900) / 0.98); box-shadow: none; transition: box-shadow 160ms var(--mm-ease), border-color 160ms var(--mm-ease); }
        .mm-table-head::after { content: ''; position: absolute; left: 0; right: 0; top: 100%; height: 18px; pointer-events: none; opacity: 0; transition: opacity 160ms var(--mm-ease); background: linear-gradient(180deg, rgb(var(--neutral-950, 12 13 17) / 0.72) 0%, rgb(var(--neutral-950, 12 13 17) / 0) 100%); }
        .mm-store-scroll.is-scrolled .mm-table-head { border-bottom-color: rgb(var(--accent-500) / 0.28); box-shadow: 0 8px 20px -6px rgb(0 0 0 / 0.65); }
        .mm-store-scroll.is-scrolled .mm-table-head::after { opacity: 1; }
        .mm-table-th { display: inline-flex; align-items: center; gap: 4px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .mm-table-th-sort { background: transparent; border: none; padding: 2px 0; font: inherit; color: inherit; cursor: pointer; text-align: left; transition: color 120ms var(--mm-ease); }
        .mm-table-th-sort:hover, .mm-table-th-sort.is-sorted { color: rgb(var(--accent-300, 147 197 253)); }
        .mm-sort-icon { display: inline-flex; align-items: center; color: rgb(var(--accent-400, 96 165 250)); }
        .mm-store-grid.mm-view-list .mm-table-row { display: grid; grid-template-columns: var(--mm-tbl-cols); align-items: center; gap: 12px; min-height: 0; padding: 9px 14px; border-radius: 8px; container-type: normal; background: rgb(var(--neutral-800) / 0.56); border-color: rgb(var(--neutral-100) / 0.11); }
        .mm-store-grid.mm-view-list .mm-table-row:nth-child(odd) { background: rgb(var(--neutral-800) / 0.42); }
        .mm-store-grid.mm-view-list .mm-table-row:hover { background: rgb(var(--neutral-700, 56 59 68) / 0.58); border-color: rgb(var(--accent-500) / 0.45); }
        .mm-tbl-cell { min-width: 0; font-size: 12px; color: rgb(var(--neutral-200)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
        .mm-tbl-cat { color: rgb(var(--accent-300, 147 197 253) / 0.92); font-weight: 500; }
        .mm-tbl-author { color: rgb(var(--neutral-400)); }
        .mm-tbl-ver { color: rgb(var(--neutral-200)); }
        .mm-tbl-mod { display: flex; align-items: center; gap: 10px; }
        .mm-tbl-mod-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
        .mm-store-grid.mm-view-list .mm-tile-icon { flex: 0 0 30px; width: 30px; height: 30px; }
        .mm-store-grid.mm-view-list .mm-tile-desc { min-height: 0; font-size: 11px; line-height: 15px; color: rgb(var(--neutral-400)); -webkit-line-clamp: 1; }
        .mm-tbl-status { display: flex; align-items: center; gap: 6px; overflow: hidden; }
        .mm-tbl-pill { font-size: 11px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .mm-tbl-cfg { flex-shrink: 0; font-size: 10px; line-height: 1; padding: 3px 6px; border-radius: 5px; border: 1px solid var(--mm-border); }
        .mm-tbl-cfg-enabled { color: rgb(var(--mm-ok)); border-color: rgb(var(--mm-ok) / 0.45); background: rgb(var(--mm-ok) / 0.14); }
        .mm-tbl-cfg-disabled { color: rgb(var(--neutral-400)); background: rgb(var(--neutral-950, 12 13 16) / 0.6); }
        .mm-tbl-cfg-partial { color: rgb(var(--mm-warn)); border-color: rgb(var(--mm-warn) / 0.45); background: rgb(var(--mm-warn) / 0.14); }
        .mm-tbl-size { text-align: right; justify-content: flex-end; color: rgb(var(--neutral-300)); }
        .mm-tbl-actions { display: flex; justify-content: flex-end; overflow: hidden; }
        .mm-store-grid.mm-view-list .mm-tile-actions { width: 100%; margin-top: 0; padding-top: 0; flex-wrap: nowrap; justify-content: flex-end; gap: 4px; }
        .mm-store-grid.mm-view-list .mm-tile-actions .mm-tile-state { display: none; }
        .mm-store-grid.mm-view-list .mm-tile-icon-group { margin-left: 0; flex-shrink: 0; }
        .mm-store-grid.mm-view-list .mm-tile-cta { flex: 0 0 auto; min-width: 0; height: 26px; padding: 0 9px; font-size: 11px; border-radius: 6px; }
        @container storegrid (max-width: 1080px) {
            .mm-store-grid.mm-view-list { --mm-tbl-cols: minmax(190px, 1fr) 108px 104px 136px 204px; }
            .mm-tbl-author, .mm-tbl-size { display: none; }
        }
        @container storegrid (max-width: 720px) {
            .mm-store-grid.mm-view-list { --mm-tbl-cols: minmax(150px, 1fr) 120px 132px; }
            .mm-tbl-cat, .mm-tbl-ver, .mm-tbl-author, .mm-tbl-size, .mm-store-grid.mm-view-list .mm-tile-desc { display: none; }
            .mm-store-grid.mm-view-list .mm-tile-cta { width: 28px; height: 28px; padding: 0; }
            .mm-store-grid.mm-view-list .mm-tile-cta span { display: none; }
        }
        /* Higher theme-aware surface contrast across Store layers */
        .mm-tabs { background: rgb(var(--neutral-950, 14 15 19) / 0.65); border-bottom-color: rgb(var(--neutral-100) / 0.12); }
        .mm-tab-btn.is-active { color: rgb(var(--accent-300, 147 197 253)); border-bottom-color: rgb(var(--accent-500)); }
        .mm-store-bar { background: rgb(var(--neutral-900) / 0.72); border-bottom-color: rgb(var(--neutral-100) / 0.12); }
        .mm-store-search { background: rgb(var(--neutral-950, 10 11 14) / 0.85) !important; border-color: rgb(var(--neutral-100) / 0.14) !important; }
        .mm-store-search:focus { border-color: rgb(var(--accent-500) / 0.7) !important; }
        .mm-store-status { background: transparent; border-bottom: none; }
        .mm-tile { background: rgb(var(--neutral-800) / 0.58); border-color: rgb(var(--neutral-100) / 0.12); }
        .mm-tile:hover { background: rgb(var(--neutral-700, 56 59 68) / 0.58); border-color: rgb(var(--accent-500) / 0.48); }
        .mm-tile-icon { background: rgb(var(--neutral-950, 12 13 17) / 0.85); border-color: rgb(var(--neutral-100) / 0.14); color: rgb(var(--accent-300, 147 197 253)); }
        .mm-tile-core { border-color: rgb(var(--accent-500) / 0.5); background: linear-gradient(90deg, rgb(var(--accent-500) / 0.1) 0%, rgb(var(--neutral-800) / 0.58) 55%); }
        .mm-tile-update { border-color: rgb(var(--accent-500) / 0.65); box-shadow: inset 3px 0 0 rgb(var(--accent-500)); background: linear-gradient(90deg, rgb(var(--accent-500) / 0.14) 0%, rgb(var(--neutral-800) / 0.58) 60%); }
        .mm-tile-pinned { border-color: rgb(var(--mm-warn) / 0.55); box-shadow: inset 3px 0 0 rgb(var(--mm-warn)); }
        .mm-tile.is-selected { border-color: rgb(var(--accent-400, 96 165 250)) !important; background: rgb(var(--accent-500) / 0.16) !important; box-shadow: inset 3px 0 0 rgb(var(--accent-400, 96 165 250)); }
        .mm-detail-drawer { background: rgb(var(--neutral-950, 14 15 19) / 0.78); }
        .mm-detail-head { background: rgb(var(--neutral-950, 12 13 17) / 0.88); border-bottom-color: rgb(var(--accent-500) / 0.25); }
        .mm-store-repos { background: rgb(var(--neutral-950, 14 15 19) / 0.78); border-bottom-color: rgb(var(--accent-500) / 0.25); }
        .mm-detail-fold { border: 1px solid var(--mm-border); border-radius: 8px; background: rgb(var(--neutral-900) / 0.38); overflow: hidden; }
        .mm-detail-fold-sum { padding: 8px 12px; font-size: 11px; font-weight: 600; color: rgb(var(--neutral-200)); cursor: pointer; user-select: none; list-style: none; display: flex; align-items: center; justify-content: space-between; }
        .mm-detail-fold-sum::-webkit-details-marker { display: none; }
        .mm-detail-fold-sum::after { content: '+'; font-size: 13px; color: rgb(var(--neutral-400)); }
        .mm-detail-fold[open] .mm-detail-fold-sum::after { content: '−'; }
        .mm-detail-fold[open] .mm-detail-fold-sum { border-bottom: 1px solid var(--mm-border); }
        .mm-detail-file-list { padding: 8px 12px; display: flex; flex-direction: column; gap: 6px; max-height: 240px; overflow-y: auto; }
        .mm-detail-file-row { display: flex; align-items: center; gap: 8px; font-size: 11px; min-width: 0; }
        .mm-detail-file-path { flex: 1; min-width: 0; font-family: monospace; color: rgb(var(--neutral-300)); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .mm-detail-file-size { flex-shrink: 0; color: rgb(var(--neutral-400)); font-variant-numeric: tabular-nums; }
        .mm-file-tag { flex-shrink: 0; font-size: 10px; padding: 1px 5px; border-radius: 4px; border: 1px solid var(--mm-border); color: rgb(var(--neutral-300)); background: rgb(var(--neutral-800) / 0.7); }
        .mm-file-tag-warn { color: rgb(var(--mm-warn)); border-color: rgb(var(--mm-warn) / 0.45); background: rgb(var(--mm-warn) / 0.12); }
        .mm-detail-data-group { display: flex; flex-direction: column; gap: 4px; }
        .mm-detail-data-empty { padding: 8px 12px; font-size: 11px; color: rgb(var(--neutral-400)); }
        .mm-settings-section { display: flex; flex-direction: column; gap: 8px; }
        .mm-settings-section + .mm-settings-section { padding-top: 10px; border-top: 1px solid var(--mm-border); }
        .mm-settings-sec-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .mm-settings-sec-title { font-size: 11px; font-weight: 600; color: rgb(var(--neutral-300)); letter-spacing: 0.02em; }
        .mm-settings-sec-actions { display: inline-flex; align-items: center; gap: 6px; }
        .mm-cat-chips { display: flex; flex-wrap: wrap; gap: 6px; }
        .mm-cat-chip { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 9px; border-radius: 7px; border: 1px solid var(--mm-border); background: rgb(var(--neutral-800) / 0.55); color: rgb(var(--neutral-200)); font-size: 11px; cursor: pointer; user-select: none; transition: opacity 140ms var(--mm-ease), border-color 140ms var(--mm-ease), background-color 140ms var(--mm-ease); }
        .mm-cat-chip:hover { border-color: rgb(var(--accent-500) / 0.55); }
        .mm-cat-chip.is-hidden-cat { opacity: 0.48; background: rgb(var(--neutral-900) / 0.5); text-decoration: line-through; }
        .mm-cat-chip-core { border-color: rgb(var(--accent-500) / 0.4); }
        .mm-cat-chip-count { font-size: 10px; color: rgb(var(--neutral-400)); font-variant-numeric: tabular-nums; }
        .mm-store-settings-btn { position: relative; }
        .mm-store-settings-btn.has-hidden::after { content: ''; position: absolute; top: 4px; right: 4px; width: 6px; height: 6px; border-radius: 50%; background: rgb(var(--mm-warn)); }
        .mm-empty-actions { margin-top: 12px; display: flex; justify-content: center; }
        .mm-store-bar .mm-search-wrap { flex: 1 1 200px; min-width: 140px; }
        .mm-store-bar .pcmc-custom-select-wrapper { width: 148px !important; flex: 0 0 148px !important; height: 28px; margin: 0 !important; }
        .mm-store-bar .pcmc-custom-select-display { width: 100%; height: 28px; padding: 0 10px; border-radius: 8px; font-size: 12px; box-sizing: border-box; background: rgb(var(--neutral-950, 10 11 14) / 0.85); border: 1px solid rgb(var(--neutral-100) / 0.14); color: rgb(var(--neutral-200)); }
        .mm-store-bar .pcmc-custom-select-display:hover { border-color: rgb(var(--accent-500) / 0.55); }
        .pcmc-custom-select-dropdown { z-index: 200500 !important; }
        .mm-srv-pill { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 9px; border-radius: 8px; border: 1px solid var(--mm-border); background: rgb(var(--neutral-950, 10 11 14) / 0.65); color: rgb(var(--neutral-300)); font-size: 11px; font-variant-numeric: tabular-nums; cursor: pointer; flex-shrink: 0; transition: border-color 140ms var(--mm-ease), background-color 140ms var(--mm-ease); }
        .mm-srv-pill:hover { border-color: rgb(var(--accent-500) / 0.5); background: rgb(var(--neutral-800) / 0.7); }
        .mm-srv-dot { width: 7px; height: 7px; border-radius: 50%; background: rgb(var(--neutral-400)); flex-shrink: 0; }
        .mm-srv-pill.is-ok .mm-srv-dot { background: rgb(var(--mm-ok)); box-shadow: 0 0 6px rgb(var(--mm-ok) / 0.55); }
        .mm-srv-pill.is-warn .mm-srv-dot, .mm-srv-pill.is-loading .mm-srv-dot { background: rgb(var(--mm-warn)); }
        .mm-srv-pill.is-error .mm-srv-dot { background: rgb(var(--mm-danger)); box-shadow: 0 0 6px rgb(var(--mm-danger) / 0.55); }
        .mm-store-repos .mm-store-status { padding: 0 0 6px; font-size: 11px; color: rgb(var(--neutral-400)); }
        .mm-row-teleport-flash { background: rgb(var(--accent-500) / 0.24) !important; box-shadow: inset 3px 0 0 rgb(var(--accent-500)); transition: background-color 400ms var(--mm-ease); }
        .mm-changelog-body { padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; max-height: 260px; overflow-y: auto; font-size: 11.5px; line-height: 1.45; color: rgb(var(--neutral-300)); }
        .mm-changelog-h { font-size: 11.5px; font-weight: 600; color: rgb(var(--neutral-100)); margin-top: 4px; }
        .mm-changelog-h:first-child { margin-top: 0; }
        .mm-changelog-list { margin: 0; padding-left: 16px; display: flex; flex-direction: column; gap: 3px; }
        .mm-changelog-p { margin: 0; color: rgb(var(--neutral-300)); }
        .mm-dlg-changelog { max-height: 150px; overflow-y: auto; font-size: 11px; line-height: 1.4; color: rgb(var(--neutral-200)); display: flex; flex-direction: column; gap: 4px; margin-top: 4px; }
        .mm-detail-whats-new { border: 1px solid rgb(var(--accent-500) / 0.45); border-left: 3px solid rgb(var(--accent-500)); border-radius: 8px; background: rgb(var(--accent-500) / 0.08); padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
        .mm-detail-whats-new-head { display: flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 600; color: rgb(var(--accent-300, 147 197 253)); }
        .mm-detail-whats-new-head svg { width: 13px; height: 13px; flex-shrink: 0; }
        .mm-detail-whats-new-body { max-height: 150px; overflow-y: auto; font-size: 11.5px; line-height: 1.42; color: rgb(var(--neutral-200)); display: flex; flex-direction: column; gap: 4px; }
        .mm-detail-cache-val { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .mm-detail-data-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
        .mm-clear-cache-btn { height: 22px !important; padding: 0 8px !important; font-size: 10.5px !important; gap: 4px !important; color: rgb(var(--mm-danger)) !important; border-color: rgb(var(--mm-danger) / 0.35) !important; background: rgb(var(--mm-danger) / 0.1) !important; }
        .mm-clear-cache-btn:hover { background: rgb(var(--mm-danger) / 0.2) !important; border-color: rgb(var(--mm-danger) / 0.6) !important; }
    `;

    function injectStyles() {
        if (byId(STYLE_ID)) return;
        document.head.appendChild(h('style', { attrs: { id: STYLE_ID }, text: STYLES }));
    }

    // =====================================================================
    // COMMANDS
    // =====================================================================
    /** Finds the config key of a mod path; command paths are relative, config keys are relative to Mods/. */
    function findConfigKey(config, relPath) {
        const target = relPath.replace(/\\/g, '/');
        return Object.keys(config).find((k) => {
            const key = k.replace(/\\/g, '/');
            return key === target || key.endsWith(`/${target}`);
        });
    }

    // A mod missing from the config is not installed: registering its command would add a dead entry.
    function isModEnabled(config, relPath) {
        const key = findConfigKey(config, relPath);
        return key !== undefined && config[key] !== false;
    }

    function clickById(btnId, commandId) {
        const btn = byId(btnId);
        if (btn) { btn.click(); return; }
        warn(`Button #${btnId} not found to execute ${commandId}`);
    }

    function registerModCommands() {
        const config = api.getConfig() || {};
        MOD_COMMANDS
            .filter((cmd) => isModEnabled(config, cmd.path))
            .forEach((cmd) => window.PCMC_Commands.registerCustomCommand(cmd.id, () => clickById(cmd.btnId, cmd.id), { type: 'ui', category: 'pcmc-windows' }));
        // Legacy ModInfoPanel command now opens the unified Store tab directly.
        window.PCMC_Commands.registerCustomCommand('command:pcmc-mod:mod-info-panel', () => showWindow({ tab: 'store' }), { type: 'ui', category: 'pcmc-windows' });
    }

    const commandsReady = () => !!(window.PCMC_Commands && window.PCMC_Commands.registerCustomCommand);

    /** Bounded wait for _PCMC_Commands_core: in Ghost Mode or when it is disabled it never appears. */
    function whenCommandsReady(callback) {
        let attempts = 0;
        const tick = () => {
            if (commandsReady()) { callback(); return; }
            attempts += 1;
            if (attempts < COMMANDS_MAX_ATTEMPTS) setTimeout(tick, COMMANDS_RETRY_MS);
        };
        tick();
    }

    // =====================================================================
    // PUBLIC API & BOOT
    // =====================================================================
    /**
     * Service API for other mods and the embedded PCMC Store.
     * All operations are confined to Mods/ and Mods_data/ and create a rollback backup.
     */
    /** Walks a built file tree and collects all runnable file keys and locked core keys. */
    function collectTreeKeys(node, all = [], locked = new Set()) {
        if (!node) return { all, locked };
        if (node.isFolder) {
            (node.children || []).forEach((ch) => collectTreeKeys(ch, all, locked));
            return { all, locked };
        }
        if (!isModFile(node.name)) return { all, locked };
        const rel = toRel(node.path);
        all.push(rel);
        if (isSystemNode(node)) locked.add(rel);
        return { all, locked };
    }

    /** Programmatically applies a saved preset to mods_config.json (with optional reload). */
    function applyPresetByIdOrName(idOrName, { reload = false } = {}) {
        const presetsApi = loadPresetsModule();
        if (!presetsApi) return false;
        const current = api.getConfig ? (api.getConfig() || {}) : {};
        const store = presetsApi.loadPresetsStore(PATHS.presets, current);
        const preset = presetsApi.findPreset(store, idOrName);
        if (!preset) return false;
        const { all, locked } = collectTreeKeys(buildFileTree(PATHS.mods));
        const next = { ...current, ...presetsApi.resolvePresetConfig(preset, all, locked) };
        try { ModOps.snapshot('config', [PATHS.modsConfig]); } catch (e) {}
        if (api.saveConfig(next) === false) return false;
        presetsApi.savePresetsStore(PATHS.presets, presetsApi.setActivePreset(store, preset.id));
        if (reload) restartApp();
        return true;
    }

    window.PCMC_ModManager = Object.freeze({
        version: VERSION,
        events: Object.freeze({ changed: CHANGE_EVENT }),
        paths: PATHS,
        open: showWindow,
        openStore: () => showWindow({ tab: 'store' }),
        openAbout: openAboutModal,
        openStorePackage: (pkgIdOrName) => showWindow({ packageId: pkgIdOrName }),
        backups: Object.freeze({ list: () => Backups.list(), restore: (id) => ModOps.restore(id) }),
        presets: Object.freeze({
            list: () => {
                const p = loadPresetsModule();
                return p ? p.loadPresetsStore(PATHS.presets, api.getConfig ? api.getConfig() : {}).presets : [];
            },
            getActive: () => {
                const p = loadPresetsModule();
                if (!p) return null;
                const s = p.loadPresetsStore(PATHS.presets, api.getConfig ? api.getConfig() : {});
                return s.presets.find((x) => x.id === s.activePresetId) || null;
            },
            apply: applyPresetByIdOrName,
        }),
        installFile: (src, targetRel = 'User_mods') => ModOps.installFile(src, path.join(PATHS.mods, targetRel)),
        installFolder: (srcDir, targetRel) => ModOps.installFolder(srcDir, path.join(PATHS.mods, targetRel)),
        removeMod: (relPath) => ModOps.remove('delete', [path.join(PATHS.mods, relPath)]),
        createRestorePoint: (includeMods = false) => ModOps.createRestorePoint(includeMods),
    });

    function createLauncherButton() {
        if (byId(BUTTON_ID)) return;
        document.body.appendChild(h('button', { title: t('title'), icon: ICONS.mod_manager, attrs: { id: BUTTON_ID }, on: { click: () => showWindow() } }));
    }

    /** Watches Plasticity config directory so language changes apply immediately without restart. */
    function watchPlasticitySettings() {
        const settingsFile = getPlasticitySettingsPath();
        if (!settingsFile || settingsWatcher) return;
        const dir = path.dirname(settingsFile);
        const targetName = path.basename(settingsFile).toLowerCase();
        if (!fs.existsSync(dir)) return;
        try {
            settingsWatcher = fs.watch(dir, { persistent: false }, (_eventType, filename) => {
                if (filename && String(filename).toLowerCase() !== targetName) return;
                clearTimeout(settingsDebounceTimer);
                settingsDebounceTimer = setTimeout(() => syncLanguageFromPlasticity({ reopenIfNeeded: true }), 250);
            });
            if (settingsWatcher && typeof settingsWatcher.unref === 'function') settingsWatcher.unref();
        } catch (e) {
            warn('Plasticity settings watch failed:', e && e.message ? e.message : e);
        }
    }

    function initialize() {
        loadTranslations();
        initIcons();
        injectStyles();
        createLauncherButton();
        watchPlasticitySettings();
        whenCommandsReady(registerModCommands);
    }

    applyGhostStyle();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize);
    else initialize();
})();
