/**
 * Smart Context Menu — Selection-aware context menu, toolbars, and integrated Workflow Analytics
 * @data-map
 * - Storage: Mods_data/Storage/smart_context_menu_config.json (manual groups, UI & toolbar layout)
 * - Storage: Mods_data/Storage/smart_context_menu_trained_config.json (trained lists & shared options)
 * - Storage: Mods_data/Storage/Workflow_Analytics/workflow_*.json (7 analytics & Markov journal files)
 * - Storage: Mods_data/Storage/Workflow_Analytics/backup_v2/ (model migration backups)
 */
(function SmartContextMenuMod() {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    const VERSION = '2.4.0';
    const MOD_NAME = 'Smart_Context_Menu';

    // Hot reload: the previous instance keeps window listeners bound to its own (detached) menu,
    // which can execute commands a second time, so it is disposed before this one starts.
    if (window.__pcmc_scm && typeof window.__pcmc_scm.dispose === 'function') {
        try { window.__pcmc_scm.dispose(); } catch (e) { console.warn('[PCMC] [' + MOD_NAME + '] Dispose of previous instance failed:', e); }
    }

    // Ghost Mode hides every visual change; the whole mod is UI, so it does not start at all.
    if (localStorage.getItem('pcmc_ghost_mode') === '1') return;

    const disposers = [];
    /** Adds an event listener that is removed again when this instance is disposed. */
    function listen(target, type, handler, options) {
        target.addEventListener(type, handler, options);
        disposers.push(() => target.removeEventListener(type, handler, options));
    }

    const MENU_ID = 'pcmc-smart-context-menu';
    const PIE_POINTER_ID = 'pcmc-smart-context-pie-pointer';
    const SETTINGS_WIN_ID = 'pcmc-smart-menu-settings';
    const MODPANEL_BTN_ID = 'smart-context-menu-button';
    const MANUAL_TOOLBAR_ID = 'scm-manual-toolbar';
    const TRAINED_TOOLBAR_ID = 'scm-trained-toolbar';

    const ICON_CLOSE = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
    const ICON_GEAR = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>';
    const ICON_EDIT = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"></path></svg>';
    const ICON_CHEVRON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>';
    const ICON_CHART = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>';
    const ICON_WARN = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';

    /** Returns an icon from PCMC_IconManager, or the built-in SVG when the manager is missing or has no such icon. */
    function getIconOr(name, fallbackSvg) {
        const im = window.PCMC_IconManager;
        if (!im) return fallbackSvg || '';
        try { return im.getIcon(name) || fallbackSvg || ''; } catch (e) { return fallbackSvg || ''; }
    }

    /** Returns the command icon markup (SVG from IconManager) or an empty string. */
    function getCommandIconHtml(command) {
        if (!command || !window.PCMC_IconManager) return '';
        try { return window.PCMC_IconManager.getCommandIcon(command) || ''; } catch (e) { return ''; }
    }

    /** Escapes text for the few places where the core API only accepts HTML strings. */
    function escapeHtml(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    /**
     * Builds an element with inline style and plain text.
     * Text always goes through textContent: labels come from imported presets, macro and preset names.
     */
    function makeEl(tag, cssText, text) {
        const node = document.createElement(tag);
        if (cssText) node.style.cssText = cssText;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    /**
     * Tooltip text for data-pcmc-title. The core tooltip manager currently renders it as HTML
     * (core audit P0), so angle brackets are removed until the core switches to textContent.
     */
    function tooltipText(value) {
        return String(value == null ? '' : value).replace(/[<>]/g, '');
    }

    /** Builds a span that holds trusted icon markup (SVG from IconManager or built-in constants). */
    function makeIconSpan(iconHtml, cssText) {
        const span = makeEl('span', cssText);
        span.innerHTML = iconHtml || '';
        return span;
    }

    function isEditableTarget(target) {
        if (!(target instanceof Element)) return false;
        if (target.isContentEditable) return true;
        return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
    }

    /** True only for the 3D viewport, so the native context menus of outliner, panels and inputs keep working. */
    function isViewportTarget(target) {
        if (!(target instanceof Element)) return false;
        if (isEditableTarget(target)) return false;
        if (target.closest('.pcmc-window')) return false;
        return target.tagName === 'CANVAS' || !!target.closest('plasticity-viewport');
    }

    /**
     * Keeps only well-formed menu items: string command, optional string label and preset.
     * Protects the menu from broken or foreign config and preset files.
     */
    function sanitizeItems(list) {
        if (!Array.isArray(list)) return [];
        return list
            .filter(it => it && typeof it === 'object' && typeof it.command === 'string')
            .map(it => {
                const clean = { command: it.command };
                if (typeof it.label === 'string' && it.label) clean.label = it.label;
                if (typeof it.preset === 'string' && it.preset) clean.preset = it.preset;
                return clean;
            });
    }

    /** CommandHub preset key for a command id (same normalization CommandHub uses). */
    function presetKeyForCommand(commandId) {
        return String(commandId || '').replace(/-\d+/g, '').replace(/-DIALOG$/i, '').replace(/^command:/i, '').replace(/-/g, '').toUpperCase();
    }

    function showToast(message, type) {
        if (window.PCMC_UI && typeof window.PCMC_UI.showToast === 'function') {
            window.PCMC_UI.showToast(message, type || 'info');
            return true;
        }
        return false;
    }

    /** Reports a missing dependency once per session: toast when possible, console otherwise. */
    const reportedMissing = new Set();
    function reportMissing(key, message) {
        if (reportedMissing.has(key)) return;
        reportedMissing.add(key);
        if (!showToast(message, 'warning')) console.warn('[PCMC] [' + MOD_NAME + '] ' + message);
    }
    const DRAG_HANDLE_ICON = `<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" style="opacity:0.5; cursor:grab;"><path d="M8 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM8 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM8 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM18 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM18 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM18 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z"/></svg>`;
    
    const DEFAULT_CONFIG = {
        options: { hotkey: '', autoShow: false, compactMode: false, compactRadius: 60, pieMode: false, fallbackMode: 'shared', mode: 'Manual', menuStyle: 'list', combineMenus: false, toolbarMode: 'menu_only' },
        empty: [
            { label: 'Center Box', command: 'command:center-box' },
            { label: 'Cylinder', command: 'command:cylinder' },
            { label: 'Sphere', command: 'command:sphere' }
        ],
        points_cv_shared: [
            { label: 'Move', command: 'command:move' }
        ],
        points_only: [],
        cv_only: [
            { label: 'Raise Degree', command: 'command:raise-degree' }
        ],
        curves_edges_shared: [
            { label: 'Fillet / Chamfer', command: 'command:fillet' },
            { label: 'Offset Curve', command: 'command:offset-curve' }
        ],
        curves: [
            { label: 'Rebuild', command: 'command:rebuild' },
            { label: 'Cut Curve', command: 'command:cut-curve' }
        ],
        edges: [
            { label: 'Bridge Edges', command: 'command:bridge' },
            { label: 'Extend Edge', command: 'command:extend' }
        ],
        faces: [
            { label: 'Extrude', command: 'command:extrude' },
            { label: 'Offset Face', command: 'command:offset-face' },
            { label: 'Match Face', command: 'command:match-face' }
        ],
        sheets_solids_shared: [
            { label: 'Boolean Union', command: 'command:boolean' },
            { label: 'Mirror', command: 'command:mirror' }
        ],
        sheets: [
            { label: 'Thicken', command: 'command:thicken' },
            { label: 'Patch Hole', command: 'command:patch' }
        ],
        solids: [
            { label: 'Hollow / Shell', command: 'command:hollow' }
        ]
    };

    const TAB_CONFIG_KEYS = {
        0: ['points_cv_shared', 'points_only', 'cv_only'],
        1: ['curves_edges_shared', 'curves', 'edges'],
        2: ['faces'],
        3: ['sheets_solids_shared', 'sheets', 'solids'],
        4: ['empty']
    };
    const ALL_CONFIG_KEYS = Object.keys(TAB_CONFIG_KEYS).reduce((acc, k) => acc.concat(TAB_CONFIG_KEYS[k]), []);

    const TYPE_COMPOSITION = {
        empty: ['empty'],
        vertices: ['points_cv_shared', 'points_only'],
        control_points: ['points_cv_shared', 'cv_only'],
        curves: ['curves_edges_shared', 'curves'],
        edges: ['curves_edges_shared', 'edges'],
        faces: ['faces'],
        sheets: ['sheets_solids_shared', 'sheets'],
        solids: ['sheets_solids_shared', 'solids']
    };

    let langData = {
        "Settings": "Settings",
        "lbl_trigger_key": "Trigger Key", "lbl_auto_show": "Auto-show on selection",
        "lbl_toolbar_usage": "Toolbar Mode",
        "opt_menu_only": "Context Menu Only",
        "opt_menu_and_toolbar": "Menu & Toolbar",
        "opt_toolbar_only": "Toolbar Only",
        "lbl_compact_mode": "Compact Mode", "lbl_compact_radius": "Circle Radius",
        "lbl_pie_mode": "Gesture Auto-Execute", "lbl_mmb": "MMB",
        "lbl_export": "Export", "lbl_export_tab": "Export Tab", "lbl_export_all": "Export All", "lbl_import": "Import",
        "tab_options": "Options",
        "title_export_preset": "Export Preset",
        "msg_preset_exported": "Preset exported!",
        "title_import_preset": "Import Preset",
        "msg_preset_imported": "Preset imported!",
        "err_invalid_preset": "Invalid preset file!",
        "placeholder_command": "Command...",
        "btn_save": "Save",
        "msg_menu_saved": "Smart Context Menu saved!",
        "tab_shared_pts_cv": "Shared (Points & CV)",
        "tab_pts_only": "Points Only",
        "tab_cv_only": "CV Only",
        "tab_shared_crv_edg": "Shared (Curves & Edges)",
        "tab_crv_only": "Curves Only",
        "tab_edg_only": "Edges Only",
        "tab_faces": "Faces",
        "tab_shared_sht_sol": "Shared (Sheets & Solids)",
        "tab_sht_only": "Sheets Only",
        "tab_sol_only": "Solids Only",
        "tab_empty": "Empty (Viewport)",
        "tab_grp_vertex_cv": "Vertex & CV",
        "tab_grp_curve_edge": "Curve & Edge",
        "tab_grp_face": "Face",
        "tab_grp_solid_sheet": "Solid & Sheet",
        "tab_grp_empty": "Empty Space",
        "err_core_required": "PCMC_UI Core is required for settings window.",
        "lbl_fallback_mode": "Fallback Menu",
        "lbl_fallback_shared": "Shared Only",
        "lbl_fallback_all": "All Commands",
        "lbl_default_preset": "Default",
        "lbl_rmb": "RMB",
        "lbl_new_command": "New Command",
        "lbl_style_list": "List",
        "lbl_style_bubbles": "Bubbles",
        "lbl_style_radial": "Radial Menu",
        "lbl_operation_mode": "Operation Mode",
        "lbl_combine_menu": "Combine in one menu",
        "lbl_trained_settings": "Trained Mode Settings",
        "lbl_trained_style": "Trained Style",
        "lbl_limit_general": "Command Limit (General)",
        "lbl_trained_source": "Trained Source",
        "lbl_source_top": "Standard Top",
        "lbl_source_markov": "Markov Chains",
        "lbl_source_both": "Combined",
        "lbl_markov_limit": "Markov Chain Limit",
        "lbl_markov_depth": "Markov Chain Depth",
        "lbl_depth_1": "1 Action",
        "lbl_depth_2": "2 Actions (Hybrid)",
        "lbl_markov_context": "Geometry-Aware Context",
        "lbl_markov_half_life": "Memory Half-Life (Days)",
        "tip_half_life_days": "Half-life in days (0 = disable forgetting)",
        "lbl_markov_accuracy": "Recommendation Accuracy",
        "btn_open_manager": "Manager",
        "mod_title": "Smart Context Menu",
        "lbl_menu_style": "Menu Style",
        "lbl_trained_hotkey": "Trained Hotkey",
        "lbl_mode_manual": "Manual",
        "lbl_mode_trained": "Trained",
        "lbl_mode_both": "Both",
        "warn_hotkeys_overlap": "Hotkeys overlap! Trained and Manual modes will conflict.",
        "btn_open_analytics": "Open Analytics Manager",
        "err_analytics_missing": "Workflow Analytics module not loaded.",
        "err_commands_missing": "Smart Context Menu: PCMC_Commands is not loaded, the command cannot run.",
        "err_config_broken": "Smart Context Menu: config file is damaged. A copy was saved as .broken, defaults are used.",
        "wa_title_manager": "Workflow Analytics Manager",
        "wa_tab_settings": "Settings",
        "wa_tab_unresolved": "Unresolved",
        "wa_lbl_logging_state": "Logging State",
        "wa_btn_resume": "Resume Logging",
        "wa_btn_pause": "Pause Logging",
        "wa_lbl_clear_schedule": "Clear Journal Schedule",
        "wa_lbl_max_entries": "Log Max Entries Limit",
        "wa_lbl_ram_delay": "RAM Buffering Save Delay",
        "wa_lbl_db_maintenance": "DATABASE MAINTENANCE",
        "wa_lbl_stats_db": "Analytics Database (Stats)",
        "wa_lbl_markov_db": "Markov Transitions DB",
        "wa_lbl_trained_db": "Trained Configuration (Menu)",
        "wa_tip_import": "Import",
        "wa_tip_export": "Export",
        "wa_tip_reset": "Reset",
        "wa_msg_stats_reset_confirm": "Are you sure you want to clear all learned stats and start over?",
        "wa_msg_markov_reset_confirm": "Are you sure you want to clear all Markov transition journals and session history?",
        "wa_msg_trained_reset_confirm": "Are you sure you want to clear all trained presets and start over?",
        "wa_msg_stats_reset_success": "Workflow stats reset!",
        "wa_msg_markov_reset_success": "Markov transition data reset!",
        "wa_msg_trained_reset_success": "Trained configuration reset!",
        "wa_msg_import_invalid": "Invalid DB file!",
        "wa_msg_import_success": "Database imported successfully!",
        "wa_msg_export_success": "Database exported!",
        "wa_msg_export_download": "Database exported (download)!",
        "wa_msg_logging_paused": "Logging Paused",
        "wa_msg_logging_resumed": "Logging Resumed",
        "wa_val_session": "Every Session",
        "wa_val_hour": "Hourly",
        "wa_val_day": "Daily",
        "wa_val_week": "Weekly",
        "wa_val_month": "Monthly",
        "wa_val_immediately": "Immediately",
        "wa_val_5sec": "5 seconds",
        "wa_val_10sec": "10 seconds",
        "wa_val_30sec": "30 seconds",
        "wa_val_1min": "1 minute",
        "wa_lbl_no_subgroup": "No subgroup selected.",
        "wa_lbl_no_commands": "No commands recorded yet for this selection state.",
        "wa_lbl_no_unresolved": "No unresolved/unknown commands recorded.",
        "wa_col_command": "COMMAND",
        "wa_col_count": "COUNT",
        "wa_col_preset": "HUB PRESET",
        "wa_col_unknown_cmd": "UNKNOWN COMMAND",
        "wa_col_trigger_count": "TRIGGER COUNT",
        "wa_col_matched_cmd": "MATCHED COMMAND",
        "wa_btn_ok": "OK",
        "wa_btn_cancel": "Cancel",
        "wa_btn_apply": "Apply",
        "wa_btn_clear": "Clear",
        "wa_btn_clear_unresolved": "Clear Unresolved List",
        "wa_title_unresolved": "Unresolved Commands",
        "wa_msg_unresolved_clear_confirm": "Are you sure you want to clear the unresolved commands list?",
        "wa_msg_alias_applied": "Command alias applied!",
        "wa_opt_none": "-- None --",
        "wa_title_import_stats": "Import Analytics DB",
        "wa_title_export_stats": "Export Analytics DB",
        "wa_title_import_markov": "Import Markov DB",
        "wa_title_export_markov": "Export Markov DB",
        "wa_title_import_trained": "Import Trained Config",
        "wa_title_export_trained": "Export Trained Config",
        "wa_lbl_model_evaluation": "MODEL EVALUATION (OFFLINE ACCURACY)",
        "wa_desc_offline_eval": "Evaluates prediction accuracy on the historical command journal using time-travel backoff simulation.",
        "wa_col_metric": "METRIC",
        "wa_col_accuracy": "ACCURACY",
        "wa_metric_top1": "Top-1 Accuracy",
        "wa_metric_top3": "Top-3 Accuracy",
        "wa_metric_top5": "Top-5 Accuracy",
        "wa_metric_steps": "Evaluated steps",
        "wa_btn_run_evaluation": "Run Evaluation",
        "wa_btn_reset_session_metrics": "Reset Session Metrics",
        "wa_msg_eval_running": "Evaluating...",
        "wa_msg_eval_done": "Done",
        "wa_msg_error": "Error",
        "wa_msg_session_metrics_reset": "Session metrics reset"
    };

    function loadTranslations() {
        if (!api || !api.fs || !api.path) return;
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const storedLang = localStorage.getItem('pls_boot_lang');
        // The stored value goes into a file name, so only a plain language code is accepted.
        const currentLang = (storedLang && /^[a-z]{2}(-[a-z]{2})?$/i.test(storedLang) ? storedLang : sysLang).toLowerCase();
        if (currentLang === 'en' || !/^[a-z]{2}(-[a-z]{2})?$/.test(currentLang)) return;
        try {
            const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
            if (!baseDir) return;
            const fileName = MOD_NAME + '_lang_' + currentLang + '.json';
            const candidates = [ api.path.join(baseDir, fileName), api.path.join(api.path.dirname(baseDir), 'localization', fileName) ];
            for (const p of candidates) {
                if (!api.fs.existsSync(p)) continue;
                const parsed = JSON.parse(api.fs.readFileSync(p, 'utf-8'));
                if (parsed && typeof parsed === 'object') {
                    Object.keys(parsed).forEach(k => { if (typeof parsed[k] === 'string') langData[k] = parsed[k]; });
                }
                break;
            }
        } catch (e) { console.error('[PCMC] [' + MOD_NAME + '] I18N Error:', e); }
    }
    loadTranslations();
    const t = (k) => langData[k] || k;
    
    function formatKeyString(e) {
        const key = e.key;
        if (['Control', 'Alt', 'Shift', 'Meta'].includes(key)) return null;
        const parts = [];
        if (e.ctrlKey) parts.push('Ctrl');
        if (e.altKey) parts.push('Alt');
        if (e.shiftKey) parts.push('Shift');
        if (key) {
            let mainKey = e.code.startsWith('Key') ? e.code.substring(3) : e.code.startsWith('Digit') ? e.code.substring(5) : key;
            parts.push(mainKey.toUpperCase().replace(/^DEAD$/, '')); 
        }
        if (parts.length === 0) return null;
        return parts.join('+').toUpperCase();
    }

    function getMacroName(commandId) {
        if (typeof commandId !== 'string' || !commandId) return null;
        let cleanedId = commandId;
        if (cleanedId.startsWith('command:')) {
            cleanedId = cleanedId.substring(8);
        }
        if (!cleanedId.startsWith('macro:')) return null;
        
        const match = cleanedId.match(/_(\d{13})$/);
        if (!match) return null;
        
        const macroId = parseInt(match[1]);
        try {
            const macros = api && api.storage ? api.storage.get('macros') : null;
            if (Array.isArray(macros)) {
                const found = macros.find(m => m.id === macroId);
                if (found && found.name) return found.name;
            }
        } catch (e) {
            console.error('[PCMC] Error reading macro name from storage:', e);
        }
        
        const rawName = cleanedId.slice(6, -14);
        return rawName.replace(/_/g, ' ');
    }

    function humanizeCommand(cmd) {
        if (typeof cmd !== 'string') return '';
        if (!cmd.includes(':')) return cmd;
        const macroName = getMacroName(cmd);
        if (macroName) return macroName;
        const name = cmd.split(':').slice(1).join(':');
        return name.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    }

    function isHotkeyEmpty(hk) { return !hk || hk === '' || hk === 'RMB'; }

    function getHubPresetsForCommand(commandId) {
        if (!commandId) return {};
        const key = presetKeyForCommand(commandId);
        try {
            const d = api && api.storage ? api.storage.get('command_hub_presets') : null;
            const presets = (d && Object.prototype.hasOwnProperty.call(d, key)) ? d[key] : null;
            return (presets && typeof presets === 'object') ? presets : {};
        } catch (e) { return {}; }
    }

    function getMouseHotkey(e) {
        const parts = [];
        if (e.ctrlKey) parts.push('Ctrl');
        if (e.altKey) parts.push('Alt');
        if (e.shiftKey) parts.push('Shift');
        if (e.button === 0) parts.push('LMB');
        else if (e.button === 1) parts.push('MMB');
        else if (e.button === 2 || e.type === 'contextmenu') parts.push('RMB');
        return parts.join('+').toUpperCase();
    }

    // Config loading & paths split
    const baseModsData = (api.env && api.env.data)
        ? api.env.data
        : (api.env && api.env.mods ? api.path.join(api.path.dirname(api.env.mods), 'Mods_data') : '');
    const storageDir = (api.env && api.env.storage) ? api.env.storage : (baseModsData ? api.path.join(baseModsData, 'Storage') : '');
    const analyticsDir = storageDir ? api.path.join(storageDir, 'Workflow_Analytics') : '';
    const MANUAL_CONFIG_FILE = storageDir ? api.path.join(storageDir, 'smart_context_menu_config.json') : '';
    const TRAINED_CONFIG_FILE = storageDir ? api.path.join(storageDir, 'smart_context_menu_trained_config.json') : '';

    const MANUAL_OPTION_DEFAULTS = { hotkey: '', autoShow: false, compactMode: false, compactRadius: 60, pieMode: false, fallbackMode: 'shared', mode: 'Manual', menuStyle: 'list', combineMenus: false, toolbarMode: 'menu_only' };
    const TRAINED_OPTION_DEFAULTS = {
        hotkey: 'Ctrl+RMB', menuStyle: 'donut', compactRadius: 60, pieMode: true,
        trained_source: 'top', limit_markov: 1, markov_depth: 2, markov_context: true, markov_half_life_days: 30,
        limit_general: 6, limit_vertex_cv: 6, limit_edge_curve: 6, limit_face: 6, limit_solid_sheet: 6, limit_empty: 6
    };

    const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

    /** Reads a JSON file. `broken` is true when the file exists but is not a JSON object. */
    function readJsonObject(file) {
        try {
            if (!api.fs.existsSync(file)) return { exists: false, broken: false, data: null };
            const data = JSON.parse(api.fs.readFileSync(file, 'utf-8'));
            return isPlainObject(data) ? { exists: true, broken: false, data } : { exists: true, broken: true, data: null };
        } catch (e) {
            return { exists: true, broken: true, data: null };
        }
    }

    /** Keeps a copy of a damaged config so the next save does not destroy the user's data silently. */
    function quarantineBroken(file) {
        try {
            const target = file + '.broken';
            if (!api.fs.existsSync(target)) api.fs.copyFileSync(file, target);
        } catch (e) {
            console.error('[PCMC] [' + MOD_NAME + '] Could not copy damaged config:', e);
        }
        reportMissing('broken:' + file, t('err_config_broken'));
    }

    function writeJson(file, data) {
        try {
            api.fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
            return true;
        } catch (e) {
            console.error('[PCMC] [' + MOD_NAME + '] Could not write ' + api.path.basename(file) + ':', e);
            return false;
        }
    }

    /** Returns a fresh manual config: every group is a clean array, options are filled with defaults. */
    function normalizeManualConfig(raw) {
        const src = isPlainObject(raw) ? raw : {};
        const cfg = {};
        ALL_CONFIG_KEYS.forEach(k => { cfg[k] = sanitizeItems(Array.isArray(src[k]) ? src[k] : DEFAULT_CONFIG[k]); });
        const opts = isPlainObject(src.options) ? Object.assign({}, src.options) : {};
        Object.keys(MANUAL_OPTION_DEFAULTS).forEach(k => { if (opts[k] === undefined) opts[k] = MANUAL_OPTION_DEFAULTS[k]; });
        if (!isPlainObject(opts.disabledGroups)) opts.disabledGroups = {};
        cfg.options = opts;
        return cfg;
    }

    function loadManualConfig() {
        const res = readJsonObject(MANUAL_CONFIG_FILE);
        if (res.broken) quarantineBroken(MANUAL_CONFIG_FILE);
        return normalizeManualConfig(res.data);
    }

    function saveManualConfig(cfg) {
        return writeJson(MANUAL_CONFIG_FILE, cfg);
    }

    const SMART_MENU_OWNED_KEYS = [
        'hotkey', 'menuStyle', 'compactRadius', 'pieMode', 'trained_source',
        'limit_markov', 'markov_depth', 'markov_context', 'markov_half_life_days',
        'limit_general', 'limit_vertex_cv', 'limit_edge_curve', 'limit_face',
        'limit_solid_sheet', 'limit_empty'
    ];

    let trainedFileBroken = false;
    function loadTrainedConfig() {
        const res = readJsonObject(TRAINED_CONFIG_FILE);
        if (res.broken) { trainedFileBroken = true; quarantineBroken(TRAINED_CONFIG_FILE); }
        const cfg = res.data || {};
        cfg.options = isPlainObject(cfg.options) ? cfg.options : { auto_learning: true };
        Object.keys(TRAINED_OPTION_DEFAULTS).forEach(k => { if (cfg.options[k] === undefined) cfg.options[k] = TRAINED_OPTION_DEFAULTS[k]; });
        return cfg;
    }

    /**
     * Writes the shared trained config. When called from SCM settings (`full` omitted),
     * only SMART_MENU_OWNED_KEYS are updated in the live in-memory object so analytics state
     * is never clobbered. A damaged file on disk is never overwritten.
     */
    function saveTrainedConfig(cfg, opts) {
        if (!TRAINED_CONFIG_FILE || trainedFileBroken) return false;
        const isFull = !!(opts && opts.full);
        if (isFull) {
            if (!isPlainObject(cfg)) return false;
            if (!isPlainObject(cfg.options)) cfg.options = {};
            trainedConfig = cfg;
        } else {
            if (!isPlainObject(trainedConfig.options)) trainedConfig.options = {};
            const incomingOptions = (cfg && cfg.options) || {};
            SMART_MENU_OWNED_KEYS.forEach(k => {
                if (incomingOptions[k] !== undefined) trainedConfig.options[k] = incomingOptions[k];
            });
        }
        if (!writeJson(TRAINED_CONFIG_FILE, trainedConfig)) return false;
        window.dispatchEvent(new CustomEvent('pcmc:trained-config-updated', { detail: { source: isFull ? 'analytics' : 'smart_menu' } }));
        return true;
    }

    let menuConfig = loadManualConfig();
    let trainedConfig = loadTrainedConfig();

    listen(window, 'pcmc:trained-config-updated', (e) => {
        const src = e && e.detail && e.detail.source;
        if (src === 'analytics' || src === 'smart_menu') return;
        trainedConfig = loadTrainedConfig();
    });

    /** Loads a trusted local submodule from this mod's #analytics directory. */
    function loadAnalyticsModule(fileName) {
        if (!api.fs || !api.path) return null;
        const baseDir = (typeof __dirname !== 'undefined')
            ? __dirname
            : (api.env && api.env.mods ? api.path.join(api.env.mods, 'Mods_2_2_3', MOD_NAME) : '');
        if (!baseDir) return null;
        const modPath = api.path.join(baseDir, '#analytics', fileName);
        if (!api.fs.existsSync(modPath)) return null;
        try {
            const code = api.fs.readFileSync(modPath, 'utf-8');
            return new Function(code + '\n//# sourceURL=' + MOD_NAME + '/#analytics/' + fileName)();
        } catch (e) {
            console.error('[PCMC] [' + MOD_NAME + '] Failed to load #analytics/' + fileName + ':', e);
            return null;
        }
    }

    let analyticsStorage = null;
    let analyticsTracker = null;
    let analyticsManagerUI = null;
    let analyticsApi = null;

    function initAnalytics() {
        if (!analyticsDir) return;
        const storageMod = loadAnalyticsModule('wa_storage.js');
        const markovMod = loadAnalyticsModule('wa_markov.js');
        const trackerMod = loadAnalyticsModule('wa_tracker.js');
        const managerMod = loadAnalyticsModule('wa_manager_ui.js');
        if (!storageMod || !markovMod || !trackerMod || !managerMod) return;

        analyticsStorage = storageMod.createAnalyticsStorage({
            api,
            storageDir,
            analyticsDir,
            trainedConfigFile: TRAINED_CONFIG_FILE,
            readJsonObject,
            quarantineBroken,
            isPlainObject,
            sanitizeItems,
            getTrainedConfig: () => trainedConfig,
            saveTrainedConfig: () => saveTrainedConfig(trainedConfig, { full: true })
        });
        analyticsStorage.loadAll();

        analyticsTracker = trackerMod.createAnalyticsTracker({
            storage: analyticsStorage,
            markov: markovMod,
            getTrainedConfig: () => trainedConfig,
            saveTrainedConfig: () => saveTrainedConfig(trainedConfig, { full: true }),
            humanizeCommand,
            listen
        });

        analyticsManagerUI = managerMod.createManagerUI({
            api,
            storage: analyticsStorage,
            markov: markovMod,
            tracker: analyticsTracker,
            getTrainedConfig: () => trainedConfig,
            setTrainedConfig: (next) => { trainedConfig = next; },
            saveTrainedConfig: () => saveTrainedConfig(trainedConfig, { full: true }),
            smartMenuOwnedKeys: SMART_MENU_OWNED_KEYS,
            t,
            makeEl,
            makeIconSpan,
            getIconOr,
            getCommandIconHtml,
            humanizeCommand,
            getHubPresetsForCommand,
            showToast: (msg, type) => showToast(msg, type),
            iconClose: ICON_CLOSE,
            iconGear: ICON_GEAR,
            iconWarn: ICON_WARN
        });

        analyticsApi = {
            openManager: () => analyticsManagerUI.openManagerWindow(),
            isPaused: () => analyticsTracker.isPaused(),
            parseSelectionCounts: () => window.PCMC_Selection ? window.PCMC_Selection.getState().counts : { empty: true },
            getActiveSubgroupId: () => window.PCMC_Selection ? window.PCMC_Selection.getState().subgroupId : 'empty',
            getRecommendations: (limit) => analyticsTracker.computeRecommendations(limit),
            getMarkovRecommendations: (limit) => analyticsTracker.computeRecommendations(limit).map(item => item.command),
            notifyRecommendationShown: (meta) => analyticsTracker.notifyRecommendationShown(meta),
            notifyRecommendationUsed: (meta) => analyticsTracker.notifyRecommendationUsed(meta),
            getAccuracy: () => analyticsTracker.getAccuracy(),
            evaluate: (kList) => analyticsTracker.evaluate(kList)
        };
        window.WorkflowAnalytics = analyticsApi;
    }
    initAnalytics();

    function createMenu() {
        if (!document.getElementById('pcmc-smart-menu-styles')) {
            const styles = document.createElement('style');
            styles.id = 'pcmc-smart-menu-styles';
            styles.textContent = `
                .pcmc-smart-btn {
                    pointer-events: auto;
                    background-color: rgb(var(--neutral-800, 36 36 36) / var(--pcmc-neutral-800-opacity, 0.95));
                    backdrop-filter: blur(var(--pcmc-blur, 10px));
                    color: rgb(var(--neutral-200, 224 224 224));
                    border: 1px solid rgb(var(--neutral-600, 85 85 85));
                    cursor: pointer;
                    display: flex; align-items: center;
                    transition: background 0.1s, transform 0.15s, box-shadow 0.15s, z-index 0.15s;
                    box-shadow: 0 4px 12px rgba(0,0,0,0.3);
                }
                .pcmc-smart-btn-normal {
                    padding: 6px 12px; border-radius: 4px;
                    text-align: left; font-size: 12px; font-weight: 500;
                    width: 100%; min-width: 140px; box-sizing: border-box;
                    white-space: nowrap; transform: scale(1);
                }
                .pcmc-smart-btn-normal:hover, .pcmc-smart-btn-normal.pie-active {
                    background-color: rgb(var(--accent-600, 37 99 235) / var(--pcmc-accent-600-opacity, 0.9));
                    transform: scale(1.02);
                }
                .pcmc-smart-btn-normal svg,
                .pcmc-smart-btn-normal .pcmc-icon-mask,
                .pcmc-smart-btn-normal img {
                    width: 14px !important;
                    height: 14px !important;
                    max-width: 14px !important;
                    max-height: 14px !important;
                    display: block;
                    flex-shrink: 0;
                }
                .pcmc-smart-btn-compact {
                    border-radius: 50%; justify-content: center; position: absolute; padding: 0;
                    transform: translate(-50%, -50%) scale(1);
                    z-index: 1;
                }
                .pcmc-smart-btn-compact:hover, .pcmc-smart-btn-compact.pie-active {
                    background-color: rgb(var(--accent-600, 37 99 235) / var(--pcmc-accent-600-opacity, 0.9));
                    transform: translate(-50%, -50%) scale(1.15);
                    box-shadow: 0 6px 20px rgba(0,0,0,0.5);
                    z-index: 2;
                }
                .pcmc-smart-btn-compact svg,
                .pcmc-smart-btn-compact .pcmc-icon-mask,
                .pcmc-smart-btn-compact img {
                    width: 18px !important;
                    height: 18px !important;
                    max-width: 18px !important;
                    max-height: 18px !important;
                    display: block;
                    flex-shrink: 0;
                }
                .pcmc-sector-icon {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    pointer-events: none;
                }
                .pcmc-sector-icon svg,
                .pcmc-sector-icon .pcmc-icon-mask,
                .pcmc-sector-icon img {
                    width: 100% !important;
                    height: 100% !important;
                    max-width: 100% !important;
                    max-height: 100% !important;
                    display: block;
                    flex-shrink: 0;
                }
                .pcmc-smart-btn-gear svg,
                .pcmc-smart-btn-gear .pcmc-icon-mask {
                    width: 14px !important;
                    height: 14px !important;
                    max-width: 14px !important;
                    max-height: 14px !important;
                    display: block;
                }
            `;
            document.head.appendChild(styles);
        }

        let menu = document.getElementById(MENU_ID);
        if (menu) menu.remove();
        menu = document.createElement('div');
        menu.id = MENU_ID;
        Object.assign(menu.style, {
            position: 'fixed', backgroundColor: 'transparent', backdropFilter: 'none',
            border: 'none', padding: '0', display: 'none', flexDirection: 'column',
            gap: '4px', zIndex: '100000', boxShadow: 'none', fontFamily: 'sans-serif', userSelect: 'none', pointerEvents: 'none'
        });
        menu.addEventListener('pointerdown', e => e.stopPropagation());
        menu.addEventListener('mousedown', e => e.stopPropagation());
        menu.addEventListener('contextmenu', e => e.preventDefault());
        document.body.appendChild(menu);
        return menu;
    }

    function hideMenu() {
        const menuEl = document.getElementById(MENU_ID);
        if (menuEl) menuEl.style.display = 'none';
        const pointer = document.getElementById(PIE_POINTER_ID);
        if (pointer) pointer.style.display = 'none';
        cachedPieBtns = null;
        pieActiveBtn = null;
    }

    /**
     * Runs a menu item. With the core toolbar engine present it does the work
     * (analytics notification and preset). The branch below is the fallback without the engine,
     * kept so the menu still runs commands when only PCMC_Commands is loaded.
     */
    function executeItem(item) {
        hideMenu();
        if (!item) return;
        if (item.isGear || item.command === 'scm:open-settings') {
            openSettingsWindow();
            return;
        }
        if (window.PCMC_UI && window.PCMC_UI.Toolbars && typeof window.PCMC_UI.Toolbars.executeItem === 'function') {
            window.PCMC_UI.Toolbars.executeItem(item);
            return;
        }
        if (!window.PCMC_Commands || typeof window.PCMC_Commands.execute !== 'function') {
            reportMissing('commands', t('err_commands_missing'));
            return;
        }
        if (item.isMarkov && window.WorkflowAnalytics && typeof window.WorkflowAnalytics.notifyRecommendationUsed === 'function') {
            window.WorkflowAnalytics.notifyRecommendationUsed({ command: item.command, rank: item.rank, score: item.score });
        }
        if (item.preset) {
            const presets = getHubPresetsForCommand(item.command);
            if (Object.prototype.hasOwnProperty.call(presets, item.preset)) {
                window.__pcmc_active_preset = { command: presetKeyForCommand(item.command), data: presets[item.preset], createdAt: Date.now() };
            }
        }
        window.PCMC_Commands.execute(item.command);
        window.dispatchEvent(new CustomEvent('viewport:focus'));
    }

    /**
     * Builds a menu button. Label and preset name are plain text: they can come from
     * imported presets, macro names and CommandHub preset names.
     */
    function createButton(item, isCompact = false, size = 36) {
        const btn = document.createElement('button');
        const presetName = item.preset;
        const labelText = String(item.label || humanizeCommand(item.command));
        const iconHtml = getCommandIconHtml(item.command);

        btn.className = 'pcmc-smart-btn ' + (isCompact ? 'pcmc-smart-btn-compact' : 'pcmc-smart-btn-normal');

        if (isCompact) {
            btn.appendChild(makeIconSpan(iconHtml, `display: flex; align-items: center; justify-content: center; width: ${size - 8}px; height: ${size - 8}px;`));
            btn.setAttribute('data-pcmc-title', tooltipText(labelText + (presetName ? ` [${presetName}]` : '')));
            btn.style.width = size + 'px';
            btn.style.height = size + 'px';
        } else {
            btn.appendChild(makeIconSpan(iconHtml, `${iconHtml ? 'opacity: 0.85; ' : ''}margin-right: 8px; width: 16px; height: 16px; min-width: 16px; min-height: 16px; display: flex; align-items: center; justify-content: center; flex-shrink: 0;`));
            btn.appendChild(makeEl('span', 'white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex-grow: 1;', labelText));
            if (presetName) btn.appendChild(makeEl('span', 'opacity: 0.5; font-size: 10px; margin-left: auto; padding-left: 8px;', `[${presetName}]`));
        }

        btn.onclick = (e) => {
            e.stopPropagation();
            executeItem(item);
        };
        return btn;
    }

    function getPieActivationRadius(radius) {
        let r = radius || 60;
        if (r < 30) r = 30;
        if (r > 120) r = 120;
        const ratio = 0.8 - ((r - 30) / 90) * 0.3;
        return r * ratio;
    }


    function exportToFile(data, defaultName) {
        const jsonStr = JSON.stringify(data, null, 2);
        if (api && api.dialog) {
            try {
                api.dialog.showSaveDialog({
                    title: t('title_export_preset'), defaultPath: defaultName || 'pcmc_preset.json',
                    filters: [{ name: 'JSON Files', extensions: ['json'] }]
                }).then(result => {
                    if (!result.canceled && result.filePath) {
                        api.fs.writeFileSync(result.filePath, jsonStr, 'utf-8');
                        if (window.PCMC_UI && PCMC_UI.showToast) PCMC_UI.showToast(t('msg_preset_exported'), 'success');
                    }
                }).catch(() => fallbackDownload());
                return;
            } catch(e) { fallbackDownload(); return; }
        }
        fallbackDownload();
        function fallbackDownload() {
            const blob = new Blob([jsonStr], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = defaultName || 'pcmc_preset.json';
            document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
            if (window.PCMC_UI && PCMC_UI.showToast) PCMC_UI.showToast(t('msg_preset_exported'), 'success');
        }
    }

    function importFromFile(callback) {
        if (api && api.dialog) {
            try {
                api.dialog.showOpenDialog({
                    title: t('title_import_preset'), filters: [{ name: 'JSON Files', extensions: ['json'] }], properties: ['openFile']
                }).then(result => {
                    if (!result.canceled && result.filePaths && result.filePaths.length > 0) {
                        try {
                            const content = api.fs.readFileSync(result.filePaths[0], 'utf-8');
                            const data = JSON.parse(content); callback(data);
                            if (window.PCMC_UI && PCMC_UI.showToast) PCMC_UI.showToast(t('msg_preset_imported'), 'success');
                        } catch(e) { if (window.PCMC_UI && PCMC_UI.showToast) PCMC_UI.showToast(t('err_invalid_preset'), 'error'); }
                    }
                }).catch(() => fallbackUpload());
                return;
            } catch(e) { fallbackUpload(); return; }
        }
        fallbackUpload();
        function fallbackUpload() {
            const input = document.createElement('input'); input.type = 'file'; input.accept = '.json';
            input.onchange = () => {
                const file = input.files[0]; if (!file) return;
                const reader = new FileReader();
                reader.onload = () => {
                    try { const data = JSON.parse(reader.result); callback(data); if (window.PCMC_UI && PCMC_UI.showToast) PCMC_UI.showToast(t('msg_preset_imported'), 'success'); }
                    catch(e) { if (window.PCMC_UI && PCMC_UI.showToast) PCMC_UI.showToast(t('err_invalid_preset'), 'error'); }
                };
                reader.readAsText(file);
            };
            document.body.appendChild(input); input.click(); document.body.removeChild(input);
        }
    }

    // ==========================================
    // SETTINGS WINDOW: shared building blocks
    // ==========================================
    const SEGMENT_WRAP_CSS = 'display:flex; align-items:center; gap: 4px; background: rgb(var(--neutral-900-rgb, 23 23 23) / var(--pcmc-bg-opacity, 0.5)); padding: 2px; border-radius: 6px; border: 1px solid rgb(var(--neutral-700) / 0.8);';
    const SEGMENT_ACTIVE_BG = 'rgb(var(--accent-600-rgb, 37 99 235) / var(--pcmc-accent-600-opacity, 1))';
    const SEGMENT_CSS = {
        icon: 'padding: 4px 8px; border-radius: 4px; transition: 0.2s; cursor: pointer; border: none; display: flex; align-items: center; justify-content: center; width: 34px; height: 26px;',
        textSmall: 'padding: 4px 8px; border-radius: 4px; font-size: 11px; font-weight: 500; transition: 0.2s; cursor: pointer; border: none; white-space: nowrap;',
        text: 'padding: 4px 10px; font-size: 11px; border-radius: 4px; transition: 0.2s; cursor: pointer; border: none; height: 26px;'
    };
    const STYLE_OPTIONS = () => [
        { id: 'list', icon: 'Menu_list.svg', text: t('lbl_style_list') },
        { id: 'circles', icon: 'Menu_bubble.svg', text: t('lbl_style_bubbles') },
        { id: 'sectors', icon: 'Menu_donut.svg', text: t('lbl_style_radial') }
    ];

    /**
     * Segmented control: one active button out of `options` ([{ id, text, icon? }]).
     * kind 'icon' shows the icon and puts the text into the tooltip.
     */
    function createSegmented(options, activeId, onSelect, kind) {
        const wrap = makeEl('div', SEGMENT_WRAP_CSS);
        let current = activeId;
        const buttons = options.map(opt => {
            const btn = document.createElement('button');
            btn.className = kind === 'icon' ? 'pcmc-icon-btn' : (kind === 'textSmall' ? 'pcmc-btn pcmc-btn-sm' : 'pcmc-btn');
            btn.style.cssText = SEGMENT_CSS[kind] || SEGMENT_CSS.text;
            const iconHtml = (kind === 'icon' && window.PCMC_IconManager) ? getIconOr(opt.icon, '') : '';
            if (iconHtml) {
                btn.setAttribute('data-pcmc-title', tooltipText(opt.text));
                btn.appendChild(makeIconSpan(iconHtml, 'display:flex;align-items:center;justify-content:center;width:18px;height:18px;'));
            } else {
                btn.textContent = opt.text;
            }
            btn.onclick = (e) => { e.preventDefault(); current = opt.id; paint(); onSelect(opt.id); };
            wrap.appendChild(btn);
            return btn;
        });
        function paint() {
            buttons.forEach((b, i) => {
                const isActive = options[i].id === current;
                b.style.background = isActive ? SEGMENT_ACTIVE_BG : 'transparent';
                b.style.color = isActive ? 'rgb(var(--neutral-50))' : 'rgb(var(--neutral-400))';
            });
        }
        paint();
        return wrap;
    }

    function createSwitch(checked, onChange) {
        const label = document.createElement('label');
        label.className = 'pcmc-switch pcmc-switch-sm';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = !!checked;
        const slider = document.createElement('span');
        slider.className = 'pcmc-switch-slider';
        input.onchange = () => onChange(input.checked);
        label.append(input, slider);
        return label;
    }

    /** Row with a text label (or a ready node) on the left and a control on the right. */
    function createRow(label, rightElement) {
        const row = makeEl('div', 'display:flex; justify-content:space-between; align-items:center; padding: 8px 12px; background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 0.6)); border: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1)); border-radius: 6px;');
        const lbl = makeEl('span', 'font-size:12px; color:rgb(var(--neutral-200)); font-weight: 500;');
        if (label instanceof Node) lbl.appendChild(label);
        else lbl.textContent = String(label);
        row.append(lbl, rightElement);
        return row;
    }

    /** Label node with a small icon in front of the text. */
    function createIconLabel(iconName, text) {
        const wrap = makeEl('span', 'display:flex;align-items:center;gap:6px;');
        wrap.append(makeIconSpan(getIconOr(iconName, ''), 'display:flex;align-items:center;width:12px;height:12px;opacity:0.7;'), makeEl('span', '', text));
        return wrap;
    }

    /**
     * Hotkey field: read-only capture by default (keys and mouse buttons),
     * the edit button switches it to free typing.
     */
    function createHotkeyInput(initialValue, placeholder, onCommit) {
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'pcmc-input pcmc-input-filled';
        input.style.width = '120px';
        input.style.textAlign = 'center';
        input.value = initialValue || '';
        if (placeholder) input.placeholder = placeholder;
        input.readOnly = true;

        const editBtn = document.createElement('button');
        editBtn.className = 'pcmc-icon-btn';
        editBtn.innerHTML = getIconOr('edit.svg', ICON_EDIT);

        const commit = () => {
            const val = input.value.replace(/\s+/g, '').toUpperCase();
            if (input.value !== val) input.value = val;
            onCommit(val);
        };
        const setEditing = (editing) => {
            input.readOnly = !editing;
            if (editing) {
                input.focus();
                input.classList.remove('pcmc-input-filled');
                input.style.border = '1px solid rgb(var(--accent-500))';
                return;
            }
            input.classList.add('pcmc-input-filled');
            input.style.border = '1px solid transparent';
            commit();
        };

        editBtn.onclick = () => setEditing(input.readOnly);
        input.onblur = () => { if (!input.readOnly) setEditing(false); };
        input.addEventListener('keydown', e => e.stopPropagation());
        input.onkeydown = (e) => {
            if (!input.readOnly) { if (e.key === 'Enter') input.blur(); return; }
            e.preventDefault();
            if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'Delete') input.value = '';
            else { const k = formatKeyString(e); if (k) input.value = k; }
            commit();
        };
        input.onmousedown = (e) => {
            if (!input.readOnly) return;
            if (e.button === 0 && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) return;
            e.preventDefault(); e.stopPropagation();
            input.value = getMouseHotkey(e);
            commit();
        };
        input.oncontextmenu = (e) => { if (input.readOnly) { e.preventDefault(); e.stopPropagation(); } };

        const wrap = makeEl('div', 'display:flex; align-items:center; gap: 6px;');
        wrap.append(input, editBtn);
        return wrap;
    }

    /** Integer field. Empty or too small values become `fallback`, too large ones are clamped to `max`. */
    function createNumberInput({ value, min, max, fallback, title, onChange }) {
        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'pcmc-input';
        input.min = String(min);
        input.max = String(max);
        input.style.width = '60px';
        input.value = value;
        if (title) input.title = title;
        if (window.PCMC_UI && typeof window.PCMC_UI.preventGlobalHotkeys === 'function') window.PCMC_UI.preventGlobalHotkeys(input);
        input.onchange = () => {
            let val = parseInt(input.value, 10);
            if (isNaN(val) || val < min) val = fallback;
            if (val > max) val = max;
            input.value = val;
            onChange(val);
        };
        return input;
    }

    function createRadiusInput(value, onChange) {
        const controls = makeEl('div', 'display:flex; align-items:center; gap:8px; width: 140px;');
        const input = document.createElement('input');
        input.type = 'range'; input.min = '30'; input.max = '120'; input.step = '5';
        input.value = value || 60; input.style.flex = '1';
        const valueLabel = makeEl('span', 'font-size:11px; color:rgb(var(--neutral-400)); min-width:28px; text-align:right;', input.value + 'px');
        input.oninput = () => { onChange(parseInt(input.value, 10)); valueLabel.textContent = input.value + 'px'; };
        controls.append(input, valueLabel);
        return controls;
    }

    /**
     * Menu style selector plus its sub-settings (gesture mode, radius), shared by Manual and Trained.
     * Sub-settings are hidden for the list style.
     */
    function createStyleBlock(options, defaultStyle, label) {
        const subSettings = makeEl('div', `display:${(options.menuStyle || defaultStyle) !== 'list' ? 'flex' : 'none'}; flex-direction:column; gap: 8px; margin-left: 20px;`);
        const selector = createSegmented(STYLE_OPTIONS(), options.menuStyle || defaultStyle, (id) => {
            options.menuStyle = id;
            subSettings.style.display = id !== 'list' ? 'flex' : 'none';
        }, 'icon');
        subSettings.appendChild(createRow(t('lbl_pie_mode'), createSwitch(options.pieMode, v => { options.pieMode = v; })));
        subSettings.appendChild(createRow(t('lbl_compact_radius'), createRadiusInput(options.compactRadius, v => { options.compactRadius = v; })));
        return { row: createRow(label, selector), subSettings };
    }

    function openSettingsWindow() {
        if (document.getElementById(SETTINGS_WIN_ID)) return;
        if (!window.PCMC_UI) return alert(t('err_core_required'));

        let draftConfig = JSON.parse(JSON.stringify(menuConfig));
        let draftTrained = JSON.parse(JSON.stringify(trainedConfig));
        let currentTabIndex = 0;
        // Everything the window attaches outside itself (dropdowns, document listeners) is undone on close.
        const cleanups = [];

        const win = document.createElement('div');
        win.id = SETTINGS_WIN_ID; win.className = 'pcmc-window';
        win.style.cssText = 'width: 420px; height: 625px; top: 10vh; left: calc(50% - 210px); display: flex; flex-direction: column;';

        const runCleanups = () => cleanups.splice(0).forEach(fn => { try { fn(); } catch (e) { /* a broken cleanup must not keep the window open */ } });
        function closeWindow() {
            runCleanups();
            document.removeEventListener('keydown', onEscape, true);
            win.remove();
        }
        win._closeWindow = closeWindow;

        function onEscape(e) {
            if (e.key !== 'Escape' || isEditableTarget(e.target)) return;
            e.stopPropagation();
            closeWindow();
        }
        document.addEventListener('keydown', onEscape, true);

        const header = document.createElement('div'); header.className = 'pcmc-window-header';
        header.style.cssText = 'padding: 10px 15px 0 15px; align-items: flex-end; gap: 10px; display: flex;';
        const tabsSlot = makeEl('div', 'flex-grow: 1; margin-bottom: 0; min-width: 0;');
        header.appendChild(tabsSlot);
        const closeBtn = document.createElement('button'); closeBtn.className = 'pcmc-icon-btn';
        closeBtn.innerHTML = ICON_CLOSE;
        closeBtn.style.cssText = 'margin-bottom: 6px; flex-shrink: 0;'; closeBtn.onclick = closeWindow;
        header.appendChild(closeBtn);

        const content = makeEl('div', 'display: flex; flex-direction: column; flex-grow: 1; min-height: 0; padding: 10px;');

        function createCommandSelector(initialValue, onChange) {
            const formatCmd = (cmd) => cmd && cmd.includes(':') ? cmd.split(':').slice(1).join(':') : (cmd || '');
            let dropdown = null;
            const allCommands = window.PCMC_Commands ? window.PCMC_Commands.getAvailableCommands() : [];
            let filteredCommands = [], selectedIndex = -1;
            const ITEM_HEIGHT = 28, VISIBLE_ITEMS = 6, BUFFER = 3;

            const wrapper = window.PCMC_UI.createSearchInput({
                placeholder: t('placeholder_command'), value: formatCmd(initialValue), variant: 'contained', width: '100%',
                onChange: (val) => {
                    if (!dropdown) openDropdown(); filterCommands(val, true); if (dropdown) dropdown.renderVisible();
                    let newCmd = val; if (!newCmd.includes(':') && newCmd.trim() !== '') newCmd = 'command:' + newCmd;
                    onChange(newCmd);
                    updateSearchIcon(newCmd);
                },
                onClear: () => { filterCommands('', true); if (dropdown) dropdown.renderVisible(); onChange(''); updateSearchIcon(''); }
            });
            wrapper.style.flex = '1'; wrapper.style.minWidth = '0';
            const input = wrapper.input; input.style.textOverflow = 'ellipsis';

            const searchIconEl = wrapper.querySelector('.pcmc-search-icon');
            const defaultSearchSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';

            const outsideClickListener = (e) => { if (!wrapper.contains(e.target) && dropdown && !dropdown.contains(e.target)) closeDropdown(); };

            function updateSearchIcon(cmd) {
                if (!searchIconEl) return;
                searchIconEl.textContent = '';
                if (cmd && cmd.trim() !== '' && allCommands.includes(cmd)) {
                    searchIconEl.appendChild(makeIconSpan(getCommandIconHtml(cmd), 'display:flex; align-items:center; opacity:1; width:14px; height:14px; justify-content:center; color:rgb(var(--neutral-200))'));
                } else {
                    searchIconEl.innerHTML = defaultSearchSvg;
                }
            }
            updateSearchIcon(initialValue);

            function closeDropdown() { if (dropdown) { dropdown.remove(); dropdown = null; selectedIndex = -1; document.removeEventListener('mousedown', outsideClickListener); } }
            cleanups.push(closeDropdown);
            function selectItem(cmd) {
                input.value = formatCmd(cmd); if (wrapper.clearBtn) wrapper.clearBtn.style.display = input.value ? 'flex' : 'none';
                onChange(cmd);
                updateSearchIcon(cmd);
                closeDropdown();
            }
            function openDropdown() {
                if (dropdown) return;
                dropdown = document.createElement('div'); dropdown.className = 'pcmc-window pcmc-scroll-area';
                dropdown.style.cssText = `position: fixed; z-index: 100100; width: ${wrapper.offsetWidth}px; max-height: ${ITEM_HEIGHT * VISIBLE_ITEMS}px; overflow-y: auto; overflow-x: hidden; display: block; border: 1px solid rgb(var(--neutral-600)); box-shadow: 0 10px 30px rgba(0,0,0,0.5);`;
                const spacer = makeEl('div', 'width: 1px;');
                const listContent = makeEl('div', 'position: absolute; top: 0; left: 0; right: 0;');
                dropdown.append(spacer, listContent); document.body.appendChild(dropdown);
                const rect = wrapper.getBoundingClientRect();
                let top = rect.bottom + 2; if (top + (ITEM_HEIGHT * VISIBLE_ITEMS) > window.innerHeight) top = rect.top - (ITEM_HEIGHT * VISIBLE_ITEMS) - 2;
                dropdown.style.top = top + 'px'; dropdown.style.left = rect.left + 'px';
                function renderVisible() {
                    if (!dropdown) return;
                    spacer.style.height = `${filteredCommands.length * ITEM_HEIGHT}px`;
                    const scrollTop = dropdown.scrollTop;
                    const clientHeight = dropdown.clientHeight || (ITEM_HEIGHT * VISIBLE_ITEMS);
                    const startIndex = Math.max(0, Math.floor(scrollTop / ITEM_HEIGHT) - BUFFER);
                    const endIndex = Math.min(filteredCommands.length, Math.floor((scrollTop + clientHeight) / ITEM_HEIGHT) + BUFFER + 1);
                    listContent.textContent = ''; listContent.style.transform = `translateY(${startIndex * ITEM_HEIGHT}px)`;
                    for (let i = startIndex; i < endIndex; i++) {
                        const cmd = filteredCommands[i], isSelected = (i === selectedIndex);
                        const item = makeEl('div', `height: ${ITEM_HEIGHT}px; display: flex; align-items: center; padding: 0 8px; cursor: pointer; color: rgb(var(--neutral-200)); font-size: 12px; gap: 8px; box-sizing: border-box; background-color: ${isSelected ? 'rgb(var(--accent-600) / 0.8)' : 'transparent'};`);
                        item.onmouseover = () => { if (selectedIndex !== i) { selectedIndex = i; renderVisible(); } };
                        item.append(
                            makeIconSpan(getCommandIconHtml(cmd), 'display:flex;align-items:center; opacity:0.7; width:14px; height:14px; justify-content:center;'),
                            makeEl('span', 'white-space:nowrap; overflow:hidden; text-overflow:ellipsis;', formatCmd(cmd))
                        );
                        item.onmousedown = (e) => { e.preventDefault(); selectItem(cmd); }; listContent.appendChild(item);
                    }
                }
                dropdown.onscroll = () => requestAnimationFrame(renderVisible); filterCommands(input.value, false); renderVisible(); dropdown.renderVisible = renderVisible;
                document.addEventListener('mousedown', outsideClickListener);
            }
            function filterCommands(query, resetSelection) { const lowerQuery = query.toLowerCase(); filteredCommands = allCommands.filter(c => formatCmd(c).toLowerCase().includes(lowerQuery)); if (resetSelection) selectedIndex = filteredCommands.length > 0 ? 0 : -1; if (dropdown && resetSelection) dropdown.scrollTop = 0; }
            input.onfocus = openDropdown; input.onclick = openDropdown;
            input.onkeydown = (e) => {
                if (!dropdown) { if (e.key === 'ArrowDown') openDropdown(); return; }
                if (e.key === 'Escape') { closeDropdown(); input.blur(); e.stopPropagation(); }
                else if (e.key === 'Enter') { if (selectedIndex >= 0 && selectedIndex < filteredCommands.length) selectItem(filteredCommands[selectedIndex]); else { closeDropdown(); input.blur(); } e.stopPropagation(); }
                else if (e.key === 'ArrowDown') { e.preventDefault(); if (selectedIndex < filteredCommands.length - 1) { selectedIndex++; scrollIntoView(); } }
                else if (e.key === 'ArrowUp') { e.preventDefault(); if (selectedIndex > 0) { selectedIndex--; scrollIntoView(); } }
            };
            function scrollIntoView() { if (!dropdown) return; const itemTop = selectedIndex * ITEM_HEIGHT, itemBottom = itemTop + ITEM_HEIGHT; if (itemTop < dropdown.scrollTop) dropdown.scrollTop = itemTop; else if (itemBottom > dropdown.scrollTop + dropdown.clientHeight) dropdown.scrollTop = itemBottom - dropdown.clientHeight; dropdown.renderVisible(); }
            const stopP = (ev) => ev.stopPropagation(); input.addEventListener('keydown', stopP); input.addEventListener('keyup', stopP); input.addEventListener('keypress', stopP);
            return wrapper;
        }

        let validationWarn = null;
        function validateHotkeys() {
            if (!validationWarn) return;
            const mHk = (draftConfig.options.hotkey || 'RMB').toUpperCase();
            const tHk = (draftTrained.options.hotkey || 'Ctrl+RMB').toUpperCase();
            const isOverlap = (draftConfig.options.mode || 'Manual') === 'Both' && !draftConfig.options.combineMenus && mHk === tHk;
            validationWarn.style.display = isOverlap ? 'flex' : 'none';
        }

        /** Manual mode block: hotkey, auto-show, style, fallback. */
        function buildManualSection() {
            const section = makeEl('div', 'display: flex; flex-direction: column; gap: 8px;');
            section.appendChild(createRow(t('lbl_trigger_key'), createHotkeyInput(draftConfig.options.hotkey, t('lbl_rmb'), (val) => {
                draftConfig.options.hotkey = val;
                validateHotkeys();
            })));
            section.appendChild(createRow(t('lbl_auto_show'), createSwitch(draftConfig.options.autoShow, v => { draftConfig.options.autoShow = v; })));

            const style = createStyleBlock(draftConfig.options, 'list', t('lbl_menu_style'));
            section.append(style.row, style.subSettings);

            const fallbackWrap = makeEl('div', 'display:flex; align-items:center; width: 120px;');
            const fallbackSelect = document.createElement('select');
            fallbackSelect.className = 'pcmc-select';
            fallbackSelect.style.cssText = 'width: 100%; cursor: pointer;';
            [['shared', t('lbl_fallback_shared')], ['all', t('lbl_fallback_all')]].forEach(([value, text]) => {
                const opt = document.createElement('option');
                opt.value = value; opt.textContent = text;
                opt.selected = (draftConfig.options.fallbackMode === 'all') === (value === 'all');
                fallbackSelect.appendChild(opt);
            });
            fallbackSelect.onchange = () => { draftConfig.options.fallbackMode = fallbackSelect.value; };
            fallbackWrap.appendChild(fallbackSelect);
            section.appendChild(createRow(t('lbl_fallback_mode'), fallbackWrap));
            if (window.PCMC_UI.convertSelect) setTimeout(() => window.PCMC_UI.convertSelect(fallbackSelect), 0);
            return section;
        }

        /** Per-selection-type limits, collapsed behind the general limit. */
        function buildLimitsBlock() {
            const opts = draftTrained.options;
            const customPane = makeEl('div', 'display: none; flex-direction: column; gap: 8px; margin-left: 20px; margin-top: 4px;');
            const groups = [
                ['tab_grp_vertex_cv', 'limit_vertex_cv', 'point-icon.svg'],
                ['tab_grp_curve_edge', 'limit_edge_curve', 'edge-icon.svg'],
                ['tab_grp_face', 'limit_face', 'face-icon.svg'],
                ['tab_grp_solid_sheet', 'limit_solid_sheet', 'solid-icon.svg'],
                ['tab_grp_empty', 'limit_empty', 'select-empty.svg']
            ];
            const customInputs = groups.map(([labelKey, key, icon]) => {
                const inp = createNumberInput({ value: opts[key] || 6, min: 1, max: 20, fallback: 6, onChange: v => { opts[key] = v; } });
                customPane.appendChild(createRow(createIconLabel(icon, t(labelKey)), inp));
                return inp;
            });

            const generalInput = createNumberInput({
                value: opts.limit_general || opts.limit_vertex_cv || 6, min: 1, max: 20, fallback: 6,
                onChange: (v) => {
                    opts.limit_general = v;
                    groups.forEach(([, key]) => { opts[key] = v; });
                    customInputs.forEach(inp => { inp.value = v; });
                }
            });

            const accordionBtn = document.createElement('button');
            accordionBtn.className = 'pcmc-icon-btn';
            accordionBtn.style.padding = '4px 8px';
            accordionBtn.style.cursor = 'pointer';
            const chevron = makeIconSpan(getIconOr('nav-arrow-right.svg', ICON_CHEVRON), 'display:flex; align-items:center; justify-content:center; width:16px; height:16px; transition: transform 0.2s;');
            accordionBtn.appendChild(chevron);
            let isExpanded = false;
            accordionBtn.onclick = (e) => {
                e.preventDefault();
                isExpanded = !isExpanded;
                customPane.style.display = isExpanded ? 'flex' : 'none';
                chevron.style.transform = isExpanded ? 'rotate(90deg)' : 'none';
                generalInput.style.display = isExpanded ? 'none' : 'block';
            };

            const generalWrap = makeEl('div', 'display: flex; align-items: center; gap: 8px;');
            generalWrap.append(generalInput, accordionBtn);
            const wrapper = makeEl('div', 'display: flex; flex-direction: column; gap: 6px; margin-top: 4px;');
            wrapper.append(createRow(t('lbl_limit_general'), generalWrap), customPane);
            return wrapper;
        }

        function openAnalyticsManager() {
            const wa = window.WorkflowAnalytics;
            if (wa && typeof wa.openManager === 'function') { wa.openManager(); return; }
            if (!showToast(t('err_analytics_missing'), 'warning')) alert(t('err_analytics_missing'));
        }

        /** Trained mode block. Returns the rows that updateUIForMode toggles. */
        function buildTrainedSection() {
            const opts = draftTrained.options;
            const section = makeEl('div', 'display: flex; flex-direction: column; gap: 8px; margin-top: 10px;');
            section.appendChild(makeEl('div', 'font-weight: bold; font-size: 12px; color: rgb(var(--neutral-200)); margin-bottom: 4px;', t('lbl_trained_settings')));

            const hotkeyRow = createRow(t('lbl_trained_hotkey'), createHotkeyInput(opts.hotkey || 'Ctrl+RMB', '', (val) => {
                opts.hotkey = val;
                validateHotkeys();
            }));
            const style = createStyleBlock(opts, 'donut', t('lbl_trained_style'));
            section.append(hotkeyRow, style.row, style.subSettings);

            const markovLimitRow = createRow(t('lbl_markov_limit'), createNumberInput({
                value: opts.limit_markov !== undefined ? opts.limit_markov : 1, min: 1, max: 4, fallback: 1,
                onChange: v => { opts.limit_markov = v; }
            }));
            const depthRow = createRow(t('lbl_markov_depth'), createSegmented(
                [{ id: 1, text: t('lbl_depth_1') }, { id: 2, text: t('lbl_depth_2') }],
                opts.markov_depth !== undefined ? opts.markov_depth : 2,
                id => { opts.markov_depth = id; }, 'text'));
            const contextRow = createRow(t('lbl_markov_context'), createSwitch(opts.markov_context !== false, v => { opts.markov_context = v; }));
            const halfLifeRow = createRow(t('lbl_markov_half_life'), createNumberInput({
                value: opts.markov_half_life_days !== undefined ? opts.markov_half_life_days : 30, min: 0, max: 365, fallback: 0,
                title: t('tip_half_life_days'), onChange: v => { opts.markov_half_life_days = v; }
            }));

            const accText = makeEl('span', 'font-size:11px; color:rgb(var(--neutral-400));');
            const updateAccDisplay = () => {
                const wa = window.WorkflowAnalytics;
                const acc = (wa && typeof wa.getAccuracy === 'function') ? wa.getAccuracy() : null;
                if (!acc || !acc.session) { accText.textContent = '-'; return; }
                accText.textContent = `${acc.session.used}/${acc.session.shown} (${Math.round(acc.session.ctr * 100)}%)`;
            };
            const mgrBtn = makeEl('button', 'padding: 2px 8px; font-size: 11px; height: 26px;', t('btn_open_manager'));
            mgrBtn.className = 'pcmc-btn';
            mgrBtn.onclick = (e) => { e.preventDefault(); openAnalyticsManager(); };
            const accWrap = makeEl('div', 'display:flex; align-items:center; gap: 8px;');
            accWrap.append(accText, mgrBtn);
            const accuracyRow = createRow(t('lbl_markov_accuracy'), accWrap);

            const updateSourceRows = (source) => {
                markovLimitRow.style.display = source === 'both' ? 'flex' : 'none';
                const usesMarkov = source === 'markov' || source === 'both';
                [depthRow, contextRow, halfLifeRow, accuracyRow].forEach(r => { r.style.display = usesMarkov ? 'flex' : 'none'; });
                if (usesMarkov) updateAccDisplay();
            };
            const sourceRow = createRow(t('lbl_trained_source'), createSegmented([
                { id: 'top', icon: 'commands-top-list.svg', text: t('lbl_source_top') },
                { id: 'markov', icon: 'commands-history-list.svg', text: t('lbl_source_markov') },
                { id: 'both', icon: 'commands-both-list.svg', text: t('lbl_source_both') }
            ], opts.trained_source || 'top', (id) => { opts.trained_source = id; updateSourceRows(id); }, 'icon'));

            section.append(sourceRow, markovLimitRow, depthRow, contextRow, halfLifeRow, accuracyRow, buildLimitsBlock());
            updateSourceRows(opts.trained_source || 'top');

            validationWarn = makeEl('div', 'color: rgb(var(--accent-comp-500-rgb, 239 68 68)); font-size: 11px; margin-top: 4px; display: none; align-items: center; gap: 6px;');
            validationWarn.append(makeIconSpan(ICON_WARN, 'display:flex;align-items:center;flex-shrink:0;'), makeEl('span', '', t('warn_hotkeys_overlap')));
            section.appendChild(validationWarn);

            return { section, hotkeyRow, styleRow: style.row, subSettings: style.subSettings };
        }

        function renderGlobalOptions(pane) {
            const optWrap = makeEl('div', 'display:flex; flex-direction:column; gap:8px; margin-bottom:15px; flex-shrink: 0;');

            optWrap.appendChild(createRow(t('lbl_toolbar_usage'), createSegmented([
                { id: 'menu_only', text: t('opt_menu_only') },
                { id: 'both', text: t('opt_menu_and_toolbar') },
                { id: 'toolbar_only', text: t('opt_toolbar_only') }
            ], draftConfig.options.toolbarMode || 'menu_only', id => { draftConfig.options.toolbarMode = id; }, 'textSmall')));

            optWrap.appendChild(createRow(t('lbl_operation_mode'), createSegmented([
                { id: 'Manual', icon: 'menu-manual.svg', text: t('lbl_mode_manual') },
                { id: 'Trained', icon: 'menu-trained.svg', text: t('lbl_mode_trained') },
                { id: 'Both', icon: 'menu-both.svg', text: t('lbl_mode_both') }
            ], draftConfig.options.mode || 'Manual', id => { draftConfig.options.mode = id; updateUIForMode(id); }, 'icon')));

            const combineRow = createRow(t('lbl_combine_menu'), createSwitch(draftConfig.options.combineMenus, v => {
                draftConfig.options.combineMenus = v;
                updateUIForMode(draftConfig.options.mode || 'Manual');
            }));
            optWrap.appendChild(combineRow);

            const manualSection = buildManualSection();
            optWrap.appendChild(manualSection);

            const analyticsBtn = document.createElement('button');
            analyticsBtn.className = 'pcmc-btn pcmc-btn-secondary';
            analyticsBtn.style.cssText = 'width: 100%; justify-content: center; margin-top: 8px; display: flex; align-items: center;';
            analyticsBtn.append(
                makeIconSpan(getIconOr('analytics_manager.svg', ICON_CHART), 'display:flex;align-items:center;width:14px;height:14px;margin-right:6px;'),
                makeEl('span', '', t('btn_open_analytics'))
            );
            analyticsBtn.onclick = openAnalyticsManager;
            optWrap.append(makeEl('div', 'border-top: 1px solid rgb(var(--neutral-700)); margin-top: 10px;'), analyticsBtn);

            const trained = buildTrainedSection();
            optWrap.appendChild(trained.section);

            function updateUIForMode(mode) {
                const tabBtns = tabsHeader ? tabsHeader.querySelectorAll('.pcmc-tab-btn') : [];
                const isTrainedOnly = mode === 'Trained';
                tabBtns.forEach((btn, idx) => {
                    const locked = isTrainedOnly && idx > 0;
                    btn.style.pointerEvents = locked ? 'none' : 'auto';
                    btn.style.opacity = locked ? '0.4' : '1';
                });
                if (isTrainedOnly && currentTabIndex > 0) tabsEl.activateTab(0);

                trained.section.style.display = mode === 'Manual' ? 'none' : 'flex';
                manualSection.style.display = isTrainedOnly ? 'none' : 'flex';
                combineRow.style.display = mode === 'Both' ? 'flex' : 'none';

                const showTrainedTrigger = isTrainedOnly || (mode === 'Both' && !draftConfig.options.combineMenus);
                trained.hotkeyRow.style.display = showTrainedTrigger ? 'flex' : 'none';
                trained.styleRow.style.display = showTrainedTrigger ? 'flex' : 'none';
                trained.subSettings.style.display = showTrainedTrigger && (draftTrained.options.menuStyle || 'donut') !== 'list' ? 'flex' : 'none';
                validateHotkeys();
            }
            win._updateUIForMode = updateUIForMode;

            pane.appendChild(optWrap);
        }

        function renderList(container, title, configKey) {
            const wrapper = makeEl('div', 'margin-bottom: 15px; border: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1)); border-radius: 6px; overflow: hidden; flex-shrink: 0; transition: opacity 0.2s;');
            const titleDiv = makeEl('div', 'background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 1)); padding: 6px 10px; font-weight: bold; font-size: 12px; display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));');
            const titleSpan = makeEl('span', '', title);
            const rightWrap = makeEl('div', 'display: flex; align-items: center; gap: 8px;');

            if (!isPlainObject(draftConfig.options.disabledGroups)) draftConfig.options.disabledGroups = {};
            let isEnabled = !draftConfig.options.disabledGroups[configKey];
            const toggle = createSwitch(isEnabled, v => { isEnabled = v; refreshList(); });

            const addBtn = document.createElement('button'); addBtn.className = 'pcmc-icon-btn';
            addBtn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>';
            addBtn.onclick = () => { draftConfig[configKey].push({ command: '' }); refreshList(); };

            rightWrap.append(toggle, addBtn);
            titleDiv.append(titleSpan, rightWrap);

            const listDiv = makeEl('div', 'display: flex; flex-direction: column;');
            wrapper.append(titleDiv, listDiv);

            function refreshList() {
                listDiv.textContent = '';
                const items = draftConfig[configKey] || [];
                listDiv.style.opacity = isEnabled ? '1' : '0.3';
                listDiv.style.pointerEvents = isEnabled ? 'auto' : 'none';
                if (isEnabled) delete draftConfig.options.disabledGroups[configKey];
                else draftConfig.options.disabledGroups[configKey] = true;

                items.forEach((item, idx) => {
                    const row = makeEl('div', 'display: flex; align-items: center; padding: 6px 10px; border-bottom: 1px solid rgb(var(--neutral-700) / 0.5); gap: 8px; box-sizing: border-box; background: transparent; transition: background 0.15s;');
                    row.className = 'pcmc-command-row';
                    row.draggable = true; row.pcmcItem = item;

                    const drag = document.createElement('div'); drag.className = 'pcmc-drag-handle'; drag.innerHTML = DRAG_HANDLE_ICON;

                    const presetSelect = document.createElement('select');
                    presetSelect.className = 'pcmc-select';
                    presetSelect.style.cssText = 'width: 80px; font-size: 11px; cursor: pointer; flex-shrink: 0;';
                    const refreshPresets = () => {
                        presetSelect.textContent = '';
                        const optDef = document.createElement('option');
                        optDef.value = ''; optDef.textContent = '--';
                        presetSelect.appendChild(optDef);
                        Object.keys(getHubPresetsForCommand(item.command)).forEach(pk => {
                            const opt = document.createElement('option');
                            opt.value = pk; opt.textContent = pk;
                            if (item.preset === pk) opt.selected = true;
                            presetSelect.appendChild(opt);
                        });
                    };
                    refreshPresets();
                    presetSelect.onchange = () => { item.preset = presetSelect.value; };

                    const cmdInput = createCommandSelector(item.command || '', (newVal) => {
                        item.command = newVal;
                        item.preset = '';
                        refreshPresets();
                    });

                    const del = document.createElement('button');
                    del.className = 'pcmc-icon-btn';
                    del.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';
                    del.onclick = () => { draftConfig[configKey].splice(idx, 1); refreshList(); };

                    row.append(drag, cmdInput, presetSelect, del);
                    listDiv.appendChild(row);
                    if (window.PCMC_UI.convertSelect) setTimeout(() => window.PCMC_UI.convertSelect(presetSelect), 0);

                    row.addEventListener('dragstart', (e) => {
                        row.classList.add('dragging');
                        e.dataTransfer.effectAllowed = 'move';
                    });
                    row.addEventListener('dragend', () => {
                        row.classList.remove('dragging');
                        draftConfig[configKey] = Array.from(listDiv.children).map(r => r.pcmcItem);
                        refreshList();
                    });
                    row.addEventListener('dragover', (e) => {
                        e.preventDefault(); e.stopPropagation();
                        const draggingItem = row.parentElement.querySelector('.dragging');
                        if (!draggingItem || draggingItem === row) return;
                        const bounding = row.getBoundingClientRect();
                        if (e.clientY - (bounding.y + bounding.height / 2) > 0) row.after(draggingItem);
                        else row.before(draggingItem);
                    });
                });
            }
            refreshList(); container.appendChild(wrapper);
        }

        const styles = document.createElement('style');
        styles.textContent = `
            #${SETTINGS_WIN_ID} .pcmc-tab-btn .pcmc-s-label { display: none; margin-left: 6px; white-space: nowrap; }
            #${SETTINGS_WIN_ID} .pcmc-tab-btn.active .pcmc-s-label { display: inline-block; }
            #${SETTINGS_WIN_ID} .pcmc-tab-pane { overflow-y: auto !important; padding-right: 4px; }
            #${SETTINGS_WIN_ID} .pcmc-drag-handle { margin-right: 6px; cursor: grab; display: flex; align-items: center; }
            #${SETTINGS_WIN_ID} .pcmc-drag-handle:active { cursor: grabbing; }
            #${SETTINGS_WIN_ID} .pcmc-command-row.dragging { opacity: 0.5; background: rgb(var(--neutral-600)); }
        `;
        win.appendChild(styles);

        // createTabs takes the label as markup by contract, so the translated text is escaped here.
        const tabLabel = (key) => '<span class="pcmc-s-label">' + escapeHtml(t(key)) + '</span>';
        const listTab = (labelKey, icon, lists) => ({
            label: tabLabel(labelKey), icon: getIconOr(icon, ''),
            content: (pane) => { pane.classList.add('pcmc-scroll-area'); lists.forEach(([titleKey, cfgKey]) => renderList(pane, t(titleKey), cfgKey)); }
        });
        const tabsData = [
            { label: tabLabel('Settings'), icon: getIconOr('gear', ICON_GEAR), content: (pane) => { pane.classList.add('pcmc-scroll-area'); renderGlobalOptions(pane); } },
            listTab('tab_grp_vertex_cv', 'point-icon.svg', [['tab_shared_pts_cv', 'points_cv_shared'], ['tab_pts_only', 'points_only'], ['tab_cv_only', 'cv_only']]),
            listTab('tab_grp_curve_edge', 'edge-icon.svg', [['tab_shared_crv_edg', 'curves_edges_shared'], ['tab_crv_only', 'curves'], ['tab_edg_only', 'edges']]),
            listTab('tab_grp_face', 'face-icon.svg', [['tab_faces', 'faces']]),
            listTab('tab_grp_solid_sheet', 'solid-icon.svg', [['tab_shared_sht_sol', 'sheets_solids_shared'], ['tab_sht_only', 'sheets'], ['tab_sol_only', 'solids']]),
            listTab('tab_grp_empty', 'select-empty.svg', [['tab_empty', 'empty']])
        ];

        const tabsEl = PCMC_UI.createTabs(tabsData);
        tabsEl.style.flexGrow = '1'; tabsEl.style.minHeight = '0'; tabsEl.style.border = 'none'; tabsEl.style.borderRadius = '0'; tabsEl.style.background = 'transparent';
        const tabsHeader = tabsEl.querySelector(':scope > .pcmc-tabs-header');
        if (tabsHeader) { tabsHeader.style.marginBottom = '0'; tabsHeader.style.borderBottom = 'none'; tabsHeader.style.background = 'transparent'; tabsHeader.querySelectorAll('.pcmc-tab-btn').forEach((btn, idx) => { btn.style.padding = '6px 10px'; btn.style.fontSize = '11px'; btn.addEventListener('click', () => { currentTabIndex = idx; }); }); tabsSlot.appendChild(tabsHeader); }
        const tabsBody = tabsEl.querySelector('.pcmc-tabs-body');
        if (tabsBody) { tabsBody.style.flexGrow = '1'; tabsBody.style.minHeight = '0'; tabsBody.style.display = 'flex'; tabsBody.style.flexDirection = 'column'; }
        content.appendChild(tabsEl);

        const refreshAllTabs = () => {
            runCleanups();
            tabsBody.querySelectorAll('.pcmc-tab-pane').forEach((pane, idx) => { pane.classList.add('pcmc-scroll-area'); pane.textContent = ''; tabsData[idx].content(pane); });
            if (win._updateUIForMode) win._updateUIForMode(draftConfig.options.mode || 'Manual');
        };

        const footer = document.createElement('div'); footer.className = 'pcmc-window-footer'; footer.style.cssText = 'justify-content: space-between; flex-wrap: wrap; gap: 6px;';
        const leftGroup = makeEl('div', 'display: flex; flex-wrap: wrap; gap: 6px;');
        const footerButton = (iconName, text, extraCss) => {
            const btn = document.createElement('button'); btn.className = 'pcmc-btn';
            btn.style.cssText = 'font-size:11px; padding: 4px 12px; gap:4px;' + (extraCss || '');
            btn.append(makeIconSpan(getIconOr(iconName, ''), 'display:flex;align-items:center;width:12px;height:12px;'), makeEl('span', '', text));
            return btn;
        };

        const expBtn = footerButton('exporticon.svg', t('lbl_export'), ' position:relative;');
        const pickPreset = (keys) => keys.reduce((acc, k) => { acc[k] = draftConfig[k] || []; return acc; }, {});
        const doExportAll = () => exportToFile(pickPreset(ALL_CONFIG_KEYS), 'smart_context_menu_preset.json');
        const doExportTab = () => exportToFile(pickPreset(TAB_CONFIG_KEYS[currentTabIndex] || []), 'smart_context_menu_tab_' + currentTabIndex + '_preset.json');

        expBtn.onclick = (e) => {
            e.stopPropagation();
            let dd = document.getElementById('pcmc-export-dropdown');
            if (dd) { dd.remove(); return; }
            dd = makeEl('div', 'position:fixed; z-index:100100; display:flex; flex-direction:column; padding:4px; border:1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); box-shadow:0 10px 30px rgba(0,0,0,0.5); min-width:120px;');
            dd.id = 'pcmc-export-dropdown';
            dd.className = 'pcmc-window';
            const closeDd = (ev) => {
                if (ev && (dd.contains(ev.target) || ev.target === expBtn)) return;
                dd.remove();
                document.removeEventListener('click', closeDd);
            };
            const option = (text, action) => {
                const opt = makeEl('div', '', text); opt.className = 'pcmc-option';
                opt.onclick = (ev) => { ev.stopPropagation(); action(); closeDd(); };
                return opt;
            };
            dd.append(option(t('lbl_export_tab'), doExportTab), option(t('lbl_export_all'), doExportAll));
            document.body.appendChild(dd);
            const rect = expBtn.getBoundingClientRect();
            dd.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
            dd.style.left = rect.left + 'px';
            setTimeout(() => document.addEventListener('click', closeDd), 0);
            cleanups.push(() => closeDd());
        };

        const impBtn = footerButton('importicon.svg', t('lbl_import'));
        impBtn.onclick = () => {
            importFromFile((data) => {
                if (!isPlainObject(data)) throw new Error('Preset is not an object');
                const availableCmds = window.PCMC_Commands ? window.PCMC_Commands.getAvailableCommands() : [];
                const imported = {};
                ALL_CONFIG_KEYS.forEach(k => {
                    if (!Array.isArray(data[k])) return;
                    const items = sanitizeItems(data[k]);
                    imported[k] = availableCmds.length > 0 ? items.filter(item => !item.command || availableCmds.includes(item.command)) : items;
                });
                const importedKeys = Object.keys(imported);
                if (importedKeys.length === 0) throw new Error('Preset has no known groups');

                let targetKeys = ALL_CONFIG_KEYS;
                if (importedKeys.length < 8) {
                    let bestTab = -1, bestScore = 0;
                    Object.keys(TAB_CONFIG_KEYS).forEach(ti => {
                        const tabKeys = TAB_CONFIG_KEYS[ti];
                        const score = tabKeys.filter(k => importedKeys.includes(k)).length;
                        if (score > bestScore && score >= tabKeys.length * 0.5) { bestScore = score; bestTab = parseInt(ti, 10); }
                    });
                    if (bestTab >= 0) targetKeys = TAB_CONFIG_KEYS[bestTab];
                }
                targetKeys.forEach(k => { if (imported[k]) draftConfig[k] = imported[k]; });
                refreshAllTabs();
            });
        };
        leftGroup.append(expBtn, impBtn);

        const saveBtn = makeEl('button', '', t('btn_save')); saveBtn.className = 'pcmc-btn pcmc-btn-primary';
        saveBtn.onclick = () => {
            // Toolbar layout may have changed while the window was open; the draft copy holds the old one.
            const liveLayout = menuConfig.options && menuConfig.options.toolbarsLayout;
            if (liveLayout) draftConfig.options.toolbarsLayout = liveLayout;
            else delete draftConfig.options.toolbarsLayout;
            menuConfig = normalizeManualConfig(draftConfig);
            saveManualConfig(menuConfig);
            saveTrainedConfig(draftTrained);
            updateSCMToolbars();
            closeWindow();
            showToast(t('msg_menu_saved'), 'success');
        };
        footer.append(leftGroup, saveBtn);
        win.append(header, content, footer); document.body.appendChild(win);
        PCMC_UI.makeDraggable(win, header); PCMC_UI.bringWindowToFront(win);

        if (win._updateUIForMode) win._updateUIForMode(draftConfig.options.mode || 'Manual');
    }

    const menu = createMenu();

    // Pie pointer (one per instance: a leftover from a previous load is removed first)
    const oldPointer = document.getElementById(PIE_POINTER_ID);
    if (oldPointer) oldPointer.remove();
    const piePointer = document.createElement('div');
    piePointer.id = PIE_POINTER_ID;
    piePointer.style.cssText = 'position:fixed; pointer-events:none; z-index:100001; display:none; background:rgb(var(--accent-500, 59 130 246)); box-shadow:0 0 8px rgb(var(--accent-500, 59 130 246)); transform-origin: 0 50%; border-radius: 1px;';
    document.body.appendChild(piePointer);
    let lastMouseX = window.innerWidth / 2, lastMouseY = window.innerHeight / 2, lastSelectionType = null;
    let lastSelectionHash = '';
    let pieActiveBtn = null;
    // Non-null only while a radial menu with gestures is open; it is the gesture on/off switch.
    let cachedPieBtns = null;
    // The mousedown that opened the menu must not close it again in hideMenuIfOutside.
    let menuOpenEvent = null;

    const isMenuOpen = () => menu.style.display === 'flex' || menu.style.display === 'block';
    const isToolbarOnly = () => !!(menuConfig.options && menuConfig.options.toolbarMode === 'toolbar_only');

    // Trigger validation helper
    function getTriggeredMode(e) {
        if (!menuConfig.options) return null;
        const opMode = menuConfig.options.mode || 'Manual';
        const manualHk = (menuConfig.options.hotkey || 'RMB').toUpperCase();
        const trainedHk = (trainedConfig.options && trainedConfig.options.hotkey ? trainedConfig.options.hotkey : 'Ctrl+RMB').toUpperCase();

        const eventHk = e.type === 'keydown' ? formatKeyString(e) : getMouseHotkey(e);
        if (!eventHk) return null;

        if (opMode === 'Manual') return eventHk === manualHk ? 'Manual' : null;
        if (opMode === 'Trained') return eventHk === trainedHk ? 'Trained' : null;
        if (opMode !== 'Both') return null;
        if (menuConfig.options.combineMenus) return eventHk === manualHk ? 'BothCombined' : null;
        if (eventHk === trainedHk) return 'Trained';
        if (eventHk === manualHk) return 'Manual';
        return null;
    }

    function setPieHighlight(btn, isActive) {
        if (!btn) return;
        if (btn.classList.contains('pcmc-sector-icon')) btn._boundPath._setPieActive(isActive);
        else btn.classList.toggle('pie-active', isActive);
    }

    /** Button whose direction from the menu center is closest to the given angle. */
    function findClosestPieButton(angleRad, cx, cy) {
        let closestBtn = null;
        let minAngleDiff = Infinity;
        for (const b of cachedPieBtns) {
            const rect = b.getBoundingClientRect();
            const bAngle = Math.atan2(rect.top + rect.height / 2 - cy, rect.left + rect.width / 2 - cx);
            let diff = Math.abs(angleRad - bAngle);
            if (diff > Math.PI) diff = 2 * Math.PI - diff;
            if (diff < minAngleDiff) { minAngleDiff = diff; closestBtn = b; }
        }
        return closestBtn;
    }

    /** Gesture mode: draws the pointer, highlights the sector under it and runs it past the trigger radius. */
    function handlePieGesture(e) {
        if (menu.style.display !== 'block' || !cachedPieBtns || !menu.isConnected) {
            if (piePointer.style.display !== 'none') piePointer.style.display = 'none';
            return;
        }
        const cx = menu._pieCenterX || lastMouseX;
        const cy = menu._pieCenterY || lastMouseY;
        const dx = e.clientX - cx; const dy = e.clientY - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const angleRad = Math.atan2(dy, dx);
        const triggerRadius = getPieActivationRadius(menu._pieRadius);

        piePointer.style.display = 'block'; piePointer.style.width = Math.min(dist, triggerRadius) + 'px'; piePointer.style.height = '2px';
        piePointer.style.left = cx + 'px'; piePointer.style.top = cy + 'px';
        piePointer.style.transform = `translate(0, -50%) rotate(${angleRad * 180 / Math.PI}deg)`;

        const target = dist > 10 ? findClosestPieButton(angleRad, cx, cy) : null;
        if (target !== pieActiveBtn) {
            setPieHighlight(pieActiveBtn, false);
            setPieHighlight(target, true);
            pieActiveBtn = target;
        }

        if (dist < triggerRadius || !pieActiveBtn) return;
        const btnToClick = pieActiveBtn;
        hideMenu();
        if (btnToClick.classList.contains('pcmc-sector-icon')) btnToClick._boundPath.onclick({ stopPropagation: () => {} });
        else btnToClick.click();
    }

    listen(window, 'mousemove', (e) => {
        lastMouseX = e.clientX; lastMouseY = e.clientY;
        handlePieGesture(e);
    }, { passive: true });

    // Keyboard triggers
    listen(window, 'keydown', (e) => {
        if (isEditableTarget(e.target)) return;
        const trgMode = getTriggeredMode(e);
        if (!trgMode) return;
        e.preventDefault(); e.stopPropagation();
        if (isToolbarOnly()) return;
        showMenuAt(lastMouseX, lastMouseY, trgMode);
    }, true);

    // Mouse triggers (all buttons except RMB, which arrives as contextmenu)
    listen(window, 'mousedown', (e) => {
        if (e.target && e.target.tagName === 'CANVAS') { lastSelectionType = null; lastSelectionHash = ''; }
        if (e.button === 2) return;
        const trgMode = getTriggeredMode(e);
        if (!trgMode || !isViewportTarget(e.target)) return;
        if (isMenuOpen()) { hideMenu(); return; }
        if (isToolbarOnly()) return;
        menuOpenEvent = e;
        showMenuAt(e.clientX, e.clientY, trgMode);
    }, true);

    // RMB and modifier+RMB: only over the viewport, so native context menus elsewhere keep working.
    listen(window, 'contextmenu', (e) => {
        if (menu.contains(e.target)) { e.preventDefault(); return; }
        const trgMode = getTriggeredMode(e);
        if (!trgMode || !isViewportTarget(e.target)) return;
        e.preventDefault(); e.stopPropagation();
        if (isToolbarOnly()) return;
        showMenuAt(e.clientX, e.clientY, trgMode);
    }, true);

    listen(window, 'pcmc:selection-changed', (e) => {
        updateSCMToolbars();

        if (!menuConfig.options || !menuConfig.options.autoShow || isToolbarOnly()) return;

        const detected = e.detail || {};
        const currentType = detected.type;
        const currentHash = JSON.stringify(detected.counts);
        if (currentType === lastSelectionType && currentHash === lastSelectionHash) return;
        lastSelectionType = currentType;
        lastSelectionHash = currentHash;
        if (currentType === 'empty' || isMenuOpen()) return;

        const opMode = menuConfig.options.mode || 'Manual';
        const trgMode = opMode === 'Both' ? (menuConfig.options.combineMenus ? 'BothCombined' : 'Manual') : opMode;
        showMenuAt(lastMouseX, lastMouseY, trgMode, true);
    });

    // ==========================================
    // SELECTION & SCM TOOLBARS INTEGRATION
    // ==========================================
    function getMarkovItems(limit, fallbackList, outMeta) {
        let recs = [];
        if (window.WorkflowAnalytics && window.WorkflowAnalytics.getRecommendations) {
            recs = window.WorkflowAnalytics.getRecommendations(limit);
        } else if (window.WorkflowAnalytics && window.WorkflowAnalytics.getMarkovRecommendations) {
            const legacy = window.WorkflowAnalytics.getMarkovRecommendations(limit);
            recs = Array.isArray(legacy) ? legacy.map((c, idx) => ({ command: c, score: 1, rank: idx + 1 })) : [];
        }
        // Recommendations come from recorded analytics data: only string commands are used.
        recs = Array.isArray(recs) ? recs.filter(rec => rec && typeof rec.command === 'string' && rec.command) : [];
        if (outMeta && recs.length > 0) {
            outMeta.count = recs.length;
            outMeta.topCommand = recs[0].command;
        }
        return recs.map(rec => {
            const cmd = rec.command;
            const existing = (fallbackList || []).find(item => item.command === cmd);
            return {
                label: humanizeCommand(cmd),
                command: cmd,
                preset: existing ? existing.preset : null,
                isMarkov: true,
                rank: rec.rank,
                score: rec.score
            };
        });
    }

    function getManualItemsForSelection() {
        const detected = window.PCMC_Selection ? window.PCMC_Selection.getState() : { type: 'empty', isFallback: false, tabIndex: 4 };
        if (!detected || !detected.type) return [];
        const { type, isFallback, tabIndex } = detected;
        let keys = [];
        if (isFallback && type !== 'empty') {
            const fallbackMode = (menuConfig.options && menuConfig.options.fallbackMode) || 'shared';
            if (fallbackMode === 'all') {
                keys = TAB_CONFIG_KEYS[tabIndex] || [];
            } else {
                const allKeys = TAB_CONFIG_KEYS[tabIndex] || [];
                keys = allKeys.length > 0 ? [allKeys[0]] : [];
            }
        } else {
            keys = TYPE_COMPOSITION[type] || [];
        }

        const enabledKeys = keys.filter(k => !(menuConfig.options && menuConfig.options.disabledGroups && menuConfig.options.disabledGroups[k]));
        return enabledKeys.flatMap(k => menuConfig[k] || []);
    }

    function getTrainedItemsForSelection(outMeta) {
        const detected = window.PCMC_Selection ? window.PCMC_Selection.getState() : { type: 'empty', isFallback: false, tabIndex: 4, subgroupId: 'empty' };
        const type = (detected && detected.type) || 'empty';
        const subgroupId = (detected && detected.subgroupId) || 'empty';

        function getLimitForGroup(groupKey) {
            const opts = trainedConfig.options || {};
            if (groupKey === 'vertex_cv') return opts.limit_vertex_cv || opts.limit_general || 6;
            if (groupKey === 'edge_curve') return opts.limit_edge_curve || opts.limit_general || 6;
            if (groupKey === 'face') return opts.limit_face || opts.limit_general || 6;
            if (groupKey === 'solid_sheet') return opts.limit_solid_sheet || opts.limit_general || 6;
            if (groupKey === 'empty') return opts.limit_empty || opts.limit_general || 6;
            return opts.limit_general || 6;
        }

        const selGroupKey = (type === 'control_points' || type === 'vertices') ? 'vertex_cv'
            : (type === 'curves' || type === 'edges') ? 'edge_curve'
            : (type === 'faces') ? 'face'
            : (type === 'sheets' || type === 'solids') ? 'solid_sheet'
            : 'empty';
        const limitForGroup = getLimitForGroup(selGroupKey);

        // Trained items may come from analytics storage or imports; validate before use.
        let trainedItems = Object.prototype.hasOwnProperty.call(trainedConfig, subgroupId) ? sanitizeItems(trainedConfig[subgroupId]) : [];
        if (trainedItems.length === 0) {
            let fallbackKeys = [];
            if (subgroupId === 'empty') fallbackKeys = ['empty'];
            else if (subgroupId.includes('control_points') || subgroupId.includes('vertices')) fallbackKeys = ['points_cv_shared', 'points_only', 'cv_only'];
            else if (subgroupId.includes('edges') || subgroupId.includes('curves')) fallbackKeys = ['curves_edges_shared', 'curves', 'edges'];
            else if (subgroupId.includes('faces')) fallbackKeys = ['faces'];
            else if (subgroupId.includes('sheets') || subgroupId.includes('solids')) fallbackKeys = ['sheets_solids_shared', 'sheets', 'solids'];
            
            trainedItems = fallbackKeys.flatMap(k => menuConfig[k] || []);
        }

        const trainedSource = (trainedConfig.options && trainedConfig.options.trained_source) || 'top';
        const limitMarkov = (trainedConfig.options && trainedConfig.options.limit_markov !== undefined) ? trainedConfig.options.limit_markov : 1;
        
        let finalTrained = [];
        if (trainedSource === 'top') {
            finalTrained = trainedItems;
        } else if (trainedSource === 'markov') {
            finalTrained = getMarkovItems(limitForGroup, trainedItems, outMeta);
            if (finalTrained.length === 0) {
                finalTrained = trainedItems;
            }
        } else if (trainedSource === 'both') {
            const markovs = getMarkovItems(limitMarkov, trainedItems, outMeta);
            const seenM = new Map();
            markovs.forEach(item => {
                if (!seenM.has(item.command)) {
                    const cloned = Object.assign({}, item);
                    seenM.set(item.command, cloned);
                    finalTrained.push(cloned);
                }
            });
            trainedItems.forEach(item => {
                if (item.command) {
                    if (!seenM.has(item.command)) {
                        finalTrained.push(item);
                    }
                }
            });
        }
        return finalTrained;
    }

    const SCM_TOOLBARS = {
        manual: { id: MANUAL_TOOLBAR_ID, name: 'SCM: Manual', idPrefix: 'scm-m', centerDistX: -120, sideDistX: 20, panel: null },
        trained: { id: TRAINED_TOOLBAR_ID, name: 'SCM: Trained', idPrefix: 'scm-t', centerDistX: 120, sideDistX: 200, panel: null }
    };
    const TOOLBAR_STYLE_DEFAULTS = { mode: 'native-glass', btnSize: 32, iconSize: 20, gap: 4, padding: 4, btnRadius: 6, panelRadius: 6 };

    /** Returns the SCM toolbar of the given kind ('manual' | 'trained'), creating it from the saved layout. */
    function getOrCreateToolbar(kind) {
        const def = SCM_TOOLBARS[kind];
        const engine = window.PCMC_UI && window.PCMC_UI.Toolbars;
        if (!engine) return null;
        if (def.panel && engine.getPanel(def.id)) return def.panel;

        const layouts = (menuConfig.options && menuConfig.options.toolbarsLayout) || {};
        const savedLayout = isPlainObject(layouts[kind]) ? layouts[kind] : {};
        const isCenter = savedLayout.alignX === 'center' || savedLayout.alignX === undefined;

        const panel = engine.createPanel({
            id: def.id,
            owner: 'SmartContextMenu',
            name: def.name,
            persist: false,
            alignX: savedLayout.alignX || 'center',
            alignY: savedLayout.alignY || 'bottom',
            distX: savedLayout.distX !== undefined ? savedLayout.distX : (isCenter ? def.centerDistX : def.sideDistX),
            distY: savedLayout.distY !== undefined ? savedLayout.distY : 60,
            width: savedLayout.width || 0,
            orientation: savedLayout.orientation || 'auto',
            style: Object.assign({}, TOOLBAR_STYLE_DEFAULTS, isPlainObject(savedLayout.style) ? savedLayout.style : {}),
            behavior: { isLocked: false, isHidden: false, isEditing: false }
        });
        def.panel = panel;
        if (!panel) return null;

        const onLayoutOrStyleChange = () => {
            if (!menuConfig.options.toolbarsLayout) menuConfig.options.toolbarsLayout = {};
            const pData = panel.getData();
            menuConfig.options.toolbarsLayout[kind] = {
                alignX: pData.alignX,
                alignY: pData.alignY,
                distX: pData.distX,
                distY: pData.distY,
                width: pData.width,
                orientation: pData.orientation,
                style: Object.assign({}, pData.style)
            };
            saveManualConfig(menuConfig);
        };
        panel.on('geometry-change', onLayoutOrStyleChange);
        panel.on('style-change', onLayoutOrStyleChange);
        return panel;
    }

    function hideToolbar(kind) {
        if (SCM_TOOLBARS[kind].panel) SCM_TOOLBARS[kind].panel.hide();
    }

    /** Fills a toolbar with items (and the settings button when requested); hides it when empty. */
    function fillToolbar(kind, items, withGear) {
        const panel = getOrCreateToolbar(kind);
        if (!panel) return;
        const gearItem = { id: 'scm-settings-btn', command: 'scm:open-settings', label: t('Settings'), isGear: true, action: () => openSettingsWindow() };
        const all = withGear ? items.concat([gearItem]) : items;
        const prefix = SCM_TOOLBARS[kind].idPrefix;
        const formatted = all.map((it, idx) => Object.assign({}, it, { id: it.id || `${prefix}-${idx}-${it.command || 'btn'}` }));
        panel.setItems(formatted);
        if (formatted.length > 0) panel.show();
        else panel.hide();
    }

    function updateSCMToolbars() {
        if (!window.PCMC_UI || !window.PCMC_UI.Toolbars) return;
        const tbMode = (menuConfig.options && menuConfig.options.toolbarMode) || 'menu_only';
        if (tbMode === 'menu_only') {
            hideToolbar('manual');
            hideToolbar('trained');
            return;
        }

        const opMode = (menuConfig.options && menuConfig.options.mode) || 'Manual';
        const withGear = tbMode === 'toolbar_only';
        const showManual = opMode === 'Manual' || opMode === 'Both';
        const showTrained = opMode === 'Trained' || opMode === 'Both';

        if (showManual) fillToolbar('manual', getManualItemsForSelection(), withGear);
        else hideToolbar('manual');
        // In Both mode the settings button sits on the manual toolbar only.
        if (showTrained) fillToolbar('trained', getTrainedItemsForSelection(), withGear && opMode === 'Trained');
        else hideToolbar('trained');
    }

    /**
     * Settings button for ModPanel. ModPanel may have moved it into its own panel,
     * so on reload the existing button is kept and only rebound to this instance.
     */
    function injectModPanelButton() {
        const existing = document.getElementById(MODPANEL_BTN_ID);
        if (existing) {
            existing.onclick = () => openSettingsWindow();
            return;
        }
        const btn = document.createElement('button');
        btn.id = MODPANEL_BTN_ID;
        btn.title = t('mod_title');
        btn.setAttribute('data-pcmc-title', tooltipText(t('mod_title')));
        btn.innerHTML = getIconOr('Smart_context_menu.svg', '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M3 6h18v2H3V6m0 5h18v2H3v-2m0 5h18v2H3v-2z"/></svg>');

        const mask = btn.querySelector('.pcmc-icon-mask');
        if (mask) {
            mask.style.width = '18px';
            mask.style.height = '18px';
        }

        btn.onclick = () => openSettingsWindow();
        document.body.appendChild(btn);
    }

    /** Merges manual and trained items for the combined menu; trained duplicates only add Markov data. */
    function mergeCombinedItems(manualItems, trainedItems) {
        const combinedItems = [];
        const cmdMap = new Map();
        manualItems.forEach(item => {
            if (!item.command) return;
            const cloned = Object.assign({}, item);
            cmdMap.set(item.command, cloned);
            combinedItems.push(cloned);
        });
        trainedItems.forEach(item => {
            if (!item.command) return;
            const existing = cmdMap.get(item.command);
            if (!existing) {
                const cloned = Object.assign({}, item);
                cmdMap.set(item.command, cloned);
                combinedItems.push(cloned);
                return;
            }
            if (item.isMarkov) Object.assign(existing, { isMarkov: true, rank: item.rank, score: item.score });
        });
        return combinedItems;
    }

    /** Items and look of the menu for a trigger mode: { items, menuStyle: 'list'|'bubble'|'donut', radius, pieModeEnabled, markovMeta }. */
    function getMenuSpec(displayMode) {
        const isTrained = displayMode === 'Trained';
        const opts = (isTrained ? trainedConfig.options : menuConfig.options) || {};
        const markovMeta = { count: 0, topCommand: null };
        let items;
        if (displayMode === 'BothCombined') items = mergeCombinedItems(getManualItemsForSelection(), getTrainedItemsForSelection(markovMeta));
        else if (isTrained) items = getTrainedItemsForSelection(markovMeta);
        else items = getManualItemsForSelection();
        let menuStyle = opts.menuStyle || (isTrained ? 'donut' : 'list');
        if (menuStyle === 'circles') menuStyle = 'bubble';
        if (menuStyle === 'sectors') menuStyle = 'donut';
        return { items, menuStyle, radius: opts.compactRadius || 60, pieModeEnabled: opts.pieMode !== false, markovMeta };
    }

    /** Bubble style: round buttons on a circle around the cursor. */
    function renderBubbleItems(circleWrap, allCircleItems, radius, PAD, gearItem) {
        const totalItems = allCircleItems.length;
        const angleStep = (2 * Math.PI) / totalItems;
        const startAngle = -Math.PI / 2;
        
        allCircleItems.forEach((item, i) => {
            const angle = startAngle + angleStep * i;
            const cx = radius * Math.cos(angle);
            const cy = radius * Math.sin(angle);

            if (item.isGear) {
                const gearBtn = document.createElement('button');
                gearBtn.className = 'pcmc-smart-btn pcmc-smart-btn-compact';
                gearBtn.setAttribute('data-pcmc-title', tooltipText(t('Settings')));
                gearBtn.innerHTML = getIconOr('gear', ICON_GEAR);
                gearBtn.style.left = (PAD + radius + cx) + 'px';
                gearBtn.style.top = (PAD + radius + cy) + 'px';
                gearBtn.style.width = '36px'; gearBtn.style.height = '36px';
                gearBtn.onclick = (e) => { e.stopPropagation(); executeItem(gearItem); };
                circleWrap.appendChild(gearBtn);
            } else {
                const btn = createButton(item, true, 36);
                btn.style.left = (PAD + radius + cx) + 'px';
                btn.style.top = (PAD + radius + cy) + 'px';
                circleWrap.appendChild(btn);
            }
        });
    }

    /** Radial style: SVG sectors with icons and the hovered command name in the center. */
    function renderDonutItems(circleWrap, allCircleItems, radius, PAD, wrapSize) {
        const totalItems = allCircleItems.length;
        const svgNS = "http://www.w3.org/2000/svg";
        const dRadius = radius;
        const innerR = dRadius * 0.35;
        const outerThinR1 = dRadius + 4;
        const outerThinR2 = dRadius + 10;
        const center = PAD + radius;
        
        const centerLabel = document.createElement('div');
        centerLabel.style.cssText = 'position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: ' + (innerR * 2 - 4) + 'px; text-align: center; font-size: 9px; line-height: 1.1; font-weight: bold; color: rgb(var(--neutral-200)); pointer-events: none; white-space: normal; word-wrap: break-word; overflow: hidden; text-overflow: ellipsis; display: flex; align-items: center; justify-content: center; height: ' + (innerR * 2 - 4) + 'px; text-shadow: 0 1px 2px rgba(0,0,0,0.8); user-select: none; z-index: 5;';

        const svg = document.createElementNS(svgNS, "svg");
        svg.setAttribute("width", wrapSize);
        svg.setAttribute("height", wrapSize);
        svg.style.cssText = `position: absolute; top: 0; left: 0; overflow: visible; backdrop-filter: blur(var(--pcmc-blur, 10px)); -webkit-backdrop-filter: blur(var(--pcmc-blur, 10px)); mask-image: radial-gradient(circle at center, transparent ${innerR - 1}px, black ${innerR - 0.5}px, black ${dRadius + 0.5}px, transparent ${dRadius + 1}px, transparent ${outerThinR1 - 0.5}px, black ${outerThinR1}px, black ${outerThinR2}px, transparent ${outerThinR2 + 0.5}px); -webkit-mask-image: radial-gradient(circle at center, transparent ${innerR - 1}px, black ${innerR - 0.5}px, black ${dRadius + 0.5}px, transparent ${dRadius + 1}px, transparent ${outerThinR1 - 0.5}px, black ${outerThinR1}px, black ${outerThinR2}px, transparent ${outerThinR2 + 0.5}px);`;
        
        const pathsGroup = document.createElementNS(svgNS, "g");
        const linesGroup = document.createElementNS(svgNS, "g");
        svg.appendChild(pathsGroup);
        svg.appendChild(linesGroup);

        const iconsWrap = document.createElement('div');
        iconsWrap.style.cssText = `position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none;`;

        const angleStepRad = (2 * Math.PI) / totalItems;
        const startAngleRad = -Math.PI / 2 - angleStepRad / 2;

        allCircleItems.forEach((item, i) => {
            const startA = startAngleRad + i * angleStepRad;
            const endA = startAngleRad + (i + 1) * angleStepRad;
            const x1 = center + dRadius * Math.cos(startA);
            const y1 = center + dRadius * Math.sin(startA);
            const x2 = center + dRadius * Math.cos(endA);
            const y2 = center + dRadius * Math.sin(endA);
            const ix1 = center + innerR * Math.cos(startA);
            const iy1 = center + innerR * Math.sin(startA);
            const ix2 = center + innerR * Math.cos(endA);
            const iy2 = center + innerR * Math.sin(endA);
            const largeArc = angleStepRad > Math.PI ? 1 : 0;
            
            const path = document.createElementNS(svgNS, "path");
            const d = `M ${ix1} ${iy1} L ${x1} ${y1} A ${dRadius} ${dRadius} 0 ${largeArc} 1 ${x2} ${y2} L ${ix2} ${iy2} A ${innerR} ${innerR} 0 ${largeArc} 0 ${ix1} ${iy1} Z`;
            path.setAttribute("d", d);
            path.setAttribute("fill", "rgb(var(--neutral-800-rgb, 36 36 36) / var(--pcmc-bg-opacity, 0.95))");
            path.setAttribute("stroke", "none");
            path.style.cursor = "pointer";
            path.style.transition = "fill 0.15s ease";
            path.style.pointerEvents = "auto";
            
            const thinPath = document.createElementNS(svgNS, "path");
            const tx1 = center + outerThinR1 * Math.cos(startA);
            const ty1 = center + outerThinR1 * Math.sin(startA);
            const tx2 = center + outerThinR1 * Math.cos(endA);
            const ty2 = center + outerThinR1 * Math.sin(endA);
            const tx3 = center + outerThinR2 * Math.cos(endA);
            const ty3 = center + outerThinR2 * Math.sin(endA);
            const tx4 = center + outerThinR2 * Math.cos(startA);
            const ty4 = center + outerThinR2 * Math.sin(startA);
            const thinD = `M ${tx1} ${ty1} L ${tx4} ${ty4} A ${outerThinR2} ${outerThinR2} 0 ${largeArc} 1 ${tx3} ${ty3} L ${tx2} ${ty2} A ${outerThinR1} ${outerThinR1} 0 ${largeArc} 0 ${tx1} ${ty1} Z`;
            thinPath.setAttribute("d", thinD);
            thinPath.setAttribute("fill", "rgb(var(--neutral-800-rgb, 36 36 36) / var(--pcmc-bg-opacity, 0.95))");
            thinPath.setAttribute("stroke", "none");
            thinPath.style.cursor = "pointer";
            thinPath.style.transition = "fill 0.15s ease";
            thinPath.style.pointerEvents = "auto";

            path._setPieActive = (isActive) => {
                if (isActive) {
                    path.setAttribute("fill", "rgb(var(--accent-600-rgb, 37 99 235) / var(--pcmc-accent-600-opacity, 0.9))"); 
                    thinPath.setAttribute("fill", "rgb(var(--accent-600-rgb, 37 99 235) / var(--pcmc-accent-600-opacity, 0.9))"); 
                    centerLabel.textContent = item.isGear ? t('Settings') : humanizeCommand(item.command);
                } else {
                    path.setAttribute("fill", "rgb(var(--neutral-800-rgb, 36 36 36) / var(--pcmc-bg-opacity, 0.95))"); 
                    thinPath.setAttribute("fill", "rgb(var(--neutral-800-rgb, 36 36 36) / var(--pcmc-bg-opacity, 0.95))"); 
                    const targetText = item.isGear ? t('Settings') : humanizeCommand(item.command);
                    if (centerLabel.textContent === targetText) {
                        centerLabel.textContent = '';
                    }
                }
            };

            path.onmouseenter = () => path._setPieActive(true);
            path.onmouseleave = () => path._setPieActive(false);
            thinPath.onmouseenter = () => path._setPieActive(true);
            thinPath.onmouseleave = () => path._setPieActive(false);

            path.onclick = (e) => {
                e.stopPropagation();
                executeItem(item);
            };
            thinPath.onclick = path.onclick;
            
            const separator = document.createElementNS(svgNS, "line");
            separator.setAttribute("x1", ix1); separator.setAttribute("y1", iy1);
            separator.setAttribute("x2", x1); separator.setAttribute("y2", y1);
            separator.setAttribute("stroke", "rgb(var(--neutral-600-rgb, 85 85 85) / var(--pcmc-neutral-600-opacity, 1))");
            separator.setAttribute("stroke-width", "1");
            separator.style.pointerEvents = "none";
            
            pathsGroup.appendChild(thinPath);
            pathsGroup.appendChild(path);
            linesGroup.appendChild(separator);

            const midA = startAngleRad + (i + 0.5) * angleStepRad;
            const midR = innerR + (dRadius - innerR) / 2;
            const ix = center + midR * Math.cos(midA);
            const iy = center + midR * Math.sin(midA);
            
            const iconSize = Math.max(14, Math.min(22, Math.round((dRadius - innerR) * 0.48)));
            const iconDiv = document.createElement('div');
            iconDiv.className = 'pcmc-sector-icon';
            iconDiv.style.cssText = `position: absolute; left: ${ix}px; top: ${iy}px; width: ${iconSize}px; height: ${iconSize}px; transform: translate(-50%, -50%); color: rgb(var(--neutral-200)); display: flex; align-items: center; justify-content: center; filter: drop-shadow(0 2px 4px rgba(0,0,0,0.5)); pointer-events: none;`;
            if (item.isGear) {
                iconDiv.innerHTML = getIconOr('gear', ICON_GEAR);
            } else {
                iconDiv.innerHTML = getCommandIconHtml(item.command);
            }
            iconDiv._boundPath = path;
            
            iconsWrap.appendChild(iconDiv);
        });

        const innerCircle = document.createElementNS(svgNS, "circle");
        innerCircle.setAttribute("cx", center); innerCircle.setAttribute("cy", center);
        innerCircle.setAttribute("r", innerR);
        innerCircle.setAttribute("stroke", "rgb(var(--neutral-600-rgb, 85 85 85) / var(--pcmc-neutral-600-opacity, 1))");
        innerCircle.setAttribute("stroke-width", "1");
        innerCircle.setAttribute("fill", "none");
        innerCircle.style.pointerEvents = "none";
        linesGroup.appendChild(innerCircle);

        circleWrap.appendChild(svg);
        circleWrap.appendChild(centerLabel);
        circleWrap.appendChild(iconsWrap);
    }

    /** List style: vertical buttons next to the cursor plus the settings button. */
    function renderListMenu(items, x, y) {
        menu.style.display = 'flex'; menu.style.gap = '4px';
        if (items && items.length > 0) { items.forEach(item => { menu.appendChild(createButton(item)); }); }
        const gearRow = document.createElement('div'); gearRow.style.cssText = 'display: flex; justify-content: flex-end; margin-top: 2px;';
        const gearBtn = document.createElement('button');
        gearBtn.className = 'pcmc-smart-btn-gear';
        gearBtn.setAttribute('data-pcmc-title', tooltipText(t('Settings')));
        gearBtn.innerHTML = getIconOr('gear', ICON_GEAR);
        Object.assign(gearBtn.style, { pointerEvents: 'auto', background: 'transparent', border: 'none', color: 'rgb(var(--neutral-400))', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: '0.1s' });
        gearBtn.onmouseover = () => { gearBtn.style.color = 'rgb(var(--neutral-50))'; };
        gearBtn.onmouseout = () => { gearBtn.style.color = 'rgb(var(--neutral-400))'; };
        gearBtn.onclick = (e) => { e.stopPropagation(); executeItem({ isGear: true }); };
        gearRow.appendChild(gearBtn); menu.appendChild(gearRow);
        const menuRect = menu.getBoundingClientRect();
        let left = x + 5, top = y + 5;
        if (left + menuRect.width > window.innerWidth) left = window.innerWidth - menuRect.width - 10;
        if (top + menuRect.height > window.innerHeight) top = window.innerHeight - menuRect.height - 10;
        menu.style.left = `${Math.max(5, left)}px`; menu.style.top = `${Math.max(5, top)}px`;
    }

    function showMenuAt(x, y, displayMode = 'Manual', viaAutoShow = false) {
        const detected = window.PCMC_Selection ? window.PCMC_Selection.getState() : { type: 'empty', isFallback: false, tabIndex: 4 };
        if (!detected || !detected.type) { hideMenu(); return; }

        menu.textContent = ''; pieActiveBtn = null; cachedPieBtns = null;
        menu.dataset.triggerMode = displayMode;
        menu.dataset.viaAutoShow = viaAutoShow ? '1' : '0';
        
        const spec = getMenuSpec(displayMode);
        const { items, menuStyle, radius } = spec;
        // Auto-show opens the menu without any button held: gestures would run a command on a plain mouse move.
        const pieModeEnabled = spec.pieModeEnabled && !viaAutoShow;

        if (items.length === 0) { hideMenu(); return; }
        if (!viaAutoShow && spec.markovMeta && spec.markovMeta.count > 0 && window.WorkflowAnalytics && typeof window.WorkflowAnalytics.notifyRecommendationShown === 'function') {
            window.WorkflowAnalytics.notifyRecommendationShown({ count: spec.markovMeta.count, topCommand: spec.markovMeta.topCommand });
        }

        const PAD = 26;

        if (menuStyle === 'bubble' || menuStyle === 'donut') {
            menu.style.display = 'block'; menu.style.gap = '0';
            const wrapSize = radius * 2 + PAD * 2;
            const circleWrap = document.createElement('div');
            circleWrap.style.cssText = `position: relative; width: ${wrapSize}px; height: ${wrapSize}px;`;

            const gearItem = { label: t('Settings'), isGear: true, command: 'pcmc:settings' };
            const allCircleItems = [...items, gearItem];

            if (menuStyle === 'bubble') renderBubbleItems(circleWrap, allCircleItems, radius, PAD, gearItem);
            else renderDonutItems(circleWrap, allCircleItems, radius, PAD, wrapSize);

            menu.appendChild(circleWrap);
            menu.style.left = (x - radius - PAD) + 'px';
            menu.style.top = (y - radius - PAD) + 'px';
            const menuRect = menu.getBoundingClientRect();
            if (menuRect.left < 0) menu.style.left = '5px';
            if (menuRect.top < 0) menu.style.top = '5px';
            if (menuRect.right > window.innerWidth) menu.style.left = (window.innerWidth - menuRect.width - 5) + 'px';
            if (menuRect.bottom > window.innerHeight) menu.style.top = (window.innerHeight - menuRect.height - 5) + 'px';
            menu._pieCenterX = parseFloat(menu.style.left) + radius + PAD;
            menu._pieCenterY = parseFloat(menu.style.top) + radius + PAD;
            menu._pieRadius = radius;
            
            if (pieModeEnabled) {
                cachedPieBtns = Array.from(menu.querySelectorAll('.pcmc-smart-btn-compact, .pcmc-sector-icon'));
            }
        } else {
            renderListMenu(items, x, y);
        }
    }

    function hideMenuIfOutside(e) {
        if (menu.style.display === 'none') return;
        if (e === menuOpenEvent) return;
        if (menu.contains(e.target)) return;
        setPieHighlight(pieActiveBtn, false);
        hideMenu();
    }
    listen(window, 'mousedown', hideMenuIfOutside, true);
    listen(window, 'pointerdown', hideMenuIfOutside, true);
    listen(window, 'touchstart', hideMenuIfOutside, true);

    /** Removes everything this instance added, so a reload starts from a clean state. */
    function dispose() {
        disposers.splice(0).forEach(fn => { try { fn(); } catch (e) { /* listener already gone */ } });
        const settingsWin = document.getElementById(SETTINGS_WIN_ID);
        if (settingsWin) {
            if (typeof settingsWin._closeWindow === 'function') settingsWin._closeWindow();
            else settingsWin.remove();
        }
        const analyticsWin = analyticsManagerUI ? document.getElementById(analyticsManagerUI.WIN_ID) : null;
        if (analyticsWin) {
            if (typeof analyticsWin._closeWindow === 'function') analyticsWin._closeWindow();
            else analyticsWin.remove();
        }
        if (analyticsTracker && typeof analyticsTracker.dispose === 'function') {
            try { analyticsTracker.dispose(); } catch (e) { /* already disposed */ }
        }
        if (analyticsApi && window.WorkflowAnalytics === analyticsApi) delete window.WorkflowAnalytics;
        menu.remove();
        piePointer.remove();
        const engine = window.PCMC_UI && window.PCMC_UI.Toolbars;
        Object.keys(SCM_TOOLBARS).forEach(kind => {
            if (SCM_TOOLBARS[kind].panel && engine && typeof engine.destroyPanel === 'function') engine.destroyPanel(SCM_TOOLBARS[kind].id);
            SCM_TOOLBARS[kind].panel = null;
        });
        if (window.__pcmc_scm && window.__pcmc_scm.dispose === dispose) delete window.__pcmc_scm;
    }
    window.__pcmc_scm = { version: VERSION, dispose };

    // Initialize ModPanel button & SCM Toolbars
    injectModPanelButton();
    const initTimer = setTimeout(updateSCMToolbars, 100);
    disposers.push(() => clearTimeout(initTimer));

    console.log(
        '%c[PCMC] %cSmart Context Menu ' + VERSION + ' initialized. Operating Mode: ' + (menuConfig.options.mode || 'Manual'),
        'color: #3b82f6; font-weight: bold;',
        'color: inherit;'
    );
})();
