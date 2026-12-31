// #outliner/outliner_constants.js
// Константы, селекторы, правила авто-цвета и I18N
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};
    const api = window.__plasticity_mods_api;

    const CONFIG = {
        STORAGE_FILE: 'style_outliner',
        PRESETS_FILE: 'outliner_presets',
        SUBD_DATA_FILE: 'subd_data',
        WIREFRAME_DATA_FILE: 'wireframe_data',
        MODIFIERS_STACK_FILE: 'modifiers_stack',
        CATEGORY_NAMES: ["Solids", "Sheets", "Curves", "Images", "Meshes", "Instances", "Measurements"]
    };

    const SELECTORS = {
        OUTLINER_SCROLL_CONTAINER: '.plasticity-outliner .relative.overflow-y-scroll',
        OUTLINER_ROW: '.relative.flex.w-full.flex-row',
        ITEM_NAME: 'span.truncate',
        ICON_DIV: 'span[class*="text-black-"] > div, div.text-accent-600, div.text-accent-500, div.text-accent-900, div.text-supporting',
        INDENTATION_GUIDE: '.flex.justify-center > .border-r',
        MATERIAL_SWATCH: 'div[draggable="true"][style*="color"]',
        EYE_ICON: 'svg path[d*="M2.68413 6.3594C"]',
        LAMP_ICON: 'svg g[clip-path*="url(#clip0"]',
        ACTIONS_CONTAINER: '.flex.gap-1.shrink-0'
    };

    const AUTO_COLOR_RULES = {
        'Line': '#3DED7D',
        'Curves': 'rgb(var(--neutral-400, 153 153 153))',
        'Curve': '#3DED7D',
        'Circle': '#3DED7D',
        'Bridge': '#ED593D',
        'Polygon': '#3DED7D',
        'Spiral': '#3DED7D',
        'Rectangle': '#3DED7D',
        'Polyline': '#3DED7D',
        'Arc': '#3DED7D',
        'Solids': 'rgb(var(--neutral-400, 153 153 153))',
        'Solid': '#3DC5ED',
        'Sheets': 'rgb(var(--neutral-400, 153 153 153))',
        'Sheet': '#3DC5ED',
        'Box': '#3DC5ED',
        'Cylinder': '#3DC5ED',
        'Sphere': '#3DC5ED',
        'Distance': '#cccccc',
        'Radius': '#cccccc',
        'Continuity': '#cccccc',
        'Curvature': '#cccccc',
        'Extruded': '#3DC5ED',
        '---': '#161718',
        'rainbow': 'linear-gradient(90deg, #3DED7D, #ED593D, #3DC5ED)',
        'gradient': 'linear-gradient(90deg, #3DC5ED, #ED593D, #3DED7D)',
        'fire': 'linear-gradient(180deg, #ffcc5d, #ED593D, #b10000)',
        'sky': 'linear-gradient(180deg, #3DC5ED, #3D7CED, #1a5364)',
        'grass': 'linear-gradient(180deg, #a0f171, #3DED7D, #0e6b13)'
    };

    const langData = {
        "panel_title": "Outliner Style Settings",
        "search_placeholder": "Search by name...",
        "opt_color_text": "Colorize Text",
        "opt_auto_color": "Auto-Color by Side-bar object type",
        "opt_sticky_header": "Sticky Category Header",
        "lbl_sticky_opacity": "Header Opacity",
        "lbl_sticky_blur": "Header Blur",
        "opt_override_bg": "Custom Outliner Background",
        "lbl_bg_opacity": "Background Opacity",
        "lbl_bg_blur": "Background Blur",
        "lbl_border_color": "Border Color",
        "lbl_border_opacity": "Border Opacity",
        "tip_edit_mode": "Toggle Edit Mode (Hide unselected)",
        "btn_refresh": "Refresh",
        "btn_sync": "Sync",
        "btn_sync_svg": "Sync from SVG",
        "btn_export": "Export",
        "btn_import": "Import",
        "tip_close": "Close",
        "tip_settings": "Configure Colors",
        "tip_reset_all": "Reset All",
        "tip_reset_color": "Reset color",
        "tip_presets": "Open presets",
        "msg_sync_success": "Synchronized {n} objects.",
        "msg_no_materials": "No objects with materials found.",
        "msg_sync_svg_ok": "Auto-Colors updated from SVG Toolbar.",
        "msg_confirm_reset": "Reset all color settings?",
        "msg_export_success": "Settings exported.",
        "msg_import_success": "Settings imported!",
        "msg_import_error": "JSON reading error.",
        "btn_yes": "Yes",
        "btn_cancel": "Cancel",
        "prompt_preset_title": "Save Preset",
        "prompt_preset_text": "Enter preset name:",
        "prompt_delete_title": "Delete Preset",
        "prompt_delete_text": "Are you sure you want to delete preset \"{name}\"?",
        "tip_modifiers_menu": "Body Modifiers",
        "lbl_modifiers": "Modifiers",
        "lbl_subd_modifier": "SubD Catmull-Clark",
        "lbl_subd_level": "SubD Level",
        "btn_open_subd": "Open SubD Panel",
        "tip_crease": "Edge Crease Weight",
        "lbl_crease_weight": "Weight: {val}",
        "ph_search_mod": "Search modifier to add...",
        "mod_wireframe": "Wireframe",
        "mod_mesh_preview": "Mesh Preview",
        "tip_global_mods_active": "Modifiers: Active (Click to Pause)",
        "tip_global_mods_paused": "Modifiers: Paused (Click to Resume)",
        "ctx_enable_all": "Enable all",
        "ctx_disable_all": "Disable all",
        "ctx_delete_all": "Delete all",
        "ctx_group_enable_all": "Enable all in \"{name}\"",
        "ctx_group_disable_all": "Disable all in \"{name}\"",
        "ctx_group_delete_all": "Delete all in \"{name}\"",
        "dlg_del_mods_title": "Delete modifiers",
        "dlg_del_mods_msg": "Delete all modifiers of every body in the scene?",
        "dlg_del_group_mods_msg": "Delete all modifiers in the folder \"{name}\"?",
        "btn_delete_all": "Delete all",
        "btn_keep_detached": "Keep detached",
        "dlg_detached_note": "Bodies with their own or detached modifiers: {n}.",
        "lbl_folder": "Folder",
        "tip_mod_inherited": "Inherited from group \"{name}\"",
        "lock_banner": "Ruled by the group \"{name}\"",
        "lock_tip": "Ruled by the group \"{name}\". Click to detach this body",
        "lock_group_tip": "Ruled by the group \"{name}\" above. Change it there",
        "lock_attach_tip": "Detached from the group \"{name}\". Click to obey the group again"
    };

    function loadTranslations(modDir) {
        if (!api || !api.fs || !api.path) return;
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
        if (currentLang === 'en') return;

        const MOD_NAME = 'Outliner_Groups';
        try {
            const baseDir = modDir || (api.env && api.env.mods);
            if (!baseDir) return;

            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            const candidates = [
                api.path.join(baseDir, fileName),
                api.path.join(api.path.dirname(baseDir), 'localization', fileName),
                api.path.join(baseDir, 'localization', fileName)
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

    /** Object names come from the opened file, so they must never reach innerHTML unescaped. */
    const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

    /** Translates and puts `name` in place of {name}. A function replacer keeps "$" in names literal. */
    const tName = (key, name) => t(key).replace('{name}', () => name);

    const t = (k, fallback) => (langData[k] !== undefined) ? langData[k] : (fallback !== undefined ? fallback : k);

    S.CONFIG = CONFIG;
    S.SELECTORS = SELECTORS;
    S.AUTO_COLOR_RULES = AUTO_COLOR_RULES;
    S.DEFAULT_COLOR_RULES = Object.freeze({ ...AUTO_COLOR_RULES });
    S.langData = langData;
    S.loadTranslations = loadTranslations;
    S.t = t;
    S.tName = tName;
    S.escapeHtml = escapeHtml;
    // Before any UI module: some of them read strings while loading.
    loadTranslations(S.MOD_DIR);
})();

