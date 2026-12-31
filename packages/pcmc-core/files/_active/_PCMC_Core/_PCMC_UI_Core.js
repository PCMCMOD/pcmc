const CORE_DIR = (typeof __dirname !== 'undefined') ? __dirname : '';

;(function() {
    'use strict';
    const api = window.__plasticity_mods_api;
    const fs = api ? api.fs : null;
    const path = api ? api.path : null;

    let langData = {
        "lbl_search": "Search...",
        "lbl_color": "Color",
        "lbl_custom_glass": "Custom Glass",
        "lbl_opacity": "Opacity",
        "lbl_blur": "Blur (px)",
        "lbl_gradient": "Gradient",
        "lbl_cancel": "Cancel",
        "lbl_ok": "OK",
        "lbl_close": "Close",
        "lbl_text": "Text",
        "lbl_remove_btn": "Remove",
        "lbl_add_command_to_group": "Add command to group",
        "lbl_group": "Group",
        "lbl_double_click_expand_tip": "Double-click to expand panel",
        "lbl_double_click_collapse_tip": "Double-click to collapse panel",
        "lbl_apply": "Apply",
        "lbl_cancel_dialog": "Cancel"
    };

    function loadTranslations() {
        if (!api || !fs || !path) return;
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
        if (currentLang === 'en') return;
        // The value becomes part of a file path; anything but a language tag is ignored.
        if (!/^[a-z]{2,3}(-[a-z]{2,4})?$/i.test(currentLang)) return;

        const MOD_NAME = '_PCMC_UI_Core';

        try {
            const baseDir = CORE_DIR || (api.env && api.env.mods);
            if (!baseDir) return;

            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            const candidates = [
                path.join(baseDir, fileName),
                path.join(path.dirname(baseDir), 'localization', fileName),
            ];

            for (const p of candidates) {
                if (fs.existsSync(p)) {
                    Object.assign(langData, JSON.parse(fs.readFileSync(p, 'utf-8')));
                    break;
                }
            }
        } catch (e) {
            console.error(`[PCMC] [${MOD_NAME}] I18N Error:`, e);
        }
    }
    loadTranslations();
    const t = (k, fallback) => (langData[k] !== undefined) ? langData[k] : (fallback !== undefined ? fallback : null);

    if (document.getElementById('pcmc-ui-core')) return;

    const PCMC_INTERNAL = {
        cssBlocks: []
    };

    function loadModule(name) {
        if (!api || !fs || !path) return;
        try {
            const modulePath = path.join(CORE_DIR, '#core', name);
            const code = fs.readFileSync(modulePath, 'utf-8');
            (new Function('PCMC_INTERNAL', 'api', 'CORE_DIR', 't',
                code + '\n//# sourceURL=_PCMC_UI_Core/#core/' + name
            ))(PCMC_INTERNAL, api, CORE_DIR, t);
        } catch (e) {
            console.error('[PCMC_UI_Core] Failed to load #core/' + name, e);
        }
    }

    window.PCMC_INTERNAL = PCMC_INTERNAL;

    loadModule('ui_base.js');
    loadModule('ui_controls.js');
    loadModule('ui_styles.js');
    loadModule('command_dialog.js');
    loadModule('toolbars_interact.js');
    loadModule('toolbars_engine.js');

    if (PCMC_INTERNAL.fallbackCss) {
        const oldFallback = document.getElementById('pcmc-core-theme-fallback');
        if (oldFallback) oldFallback.remove();
        const fallbackStyle = document.createElement('style');
        fallbackStyle.id = 'pcmc-core-theme-fallback';
        fallbackStyle.textContent = PCMC_INTERNAL.fallbackCss;
        document.head.prepend(fallbackStyle);
    }

    const oldStyle = document.getElementById('pcmc-ui-core');
    if (oldStyle) oldStyle.remove();
    const style = document.createElement('style');
    style.id = 'pcmc-ui-core';
    style.textContent = (PCMC_INTERNAL.cssBlocks || []).join('\n\n');
    document.head.appendChild(style);

    if (window.PCMC_UI && typeof window.PCMC_UI.preventGlobalHotkeys !== 'function') {
        window.PCMC_UI.preventGlobalHotkeys = function(el) {
            if (!el) return;
            ['keydown', 'keyup', 'keypress'].forEach(evt => el.addEventListener(evt, e => e.stopPropagation()));
        };
    }

    if (localStorage.getItem('pcmc_ghost_mode') !== '1') {
        console.log('%c[PCMC] %cCore UI & Window Manager initialized.', 'color: #3b82f6; font-weight: bold;', 'color: white;');
    }

    // The injector runs all priority files in one synchronous pass, so a macrotask fires after
    // Commands, Selection, IconManager and Loader exist. Late mods can wait for this instead of polling.
    setTimeout(() => {
        window.__pcmc_core_ready = true;
        window.dispatchEvent(new CustomEvent('pcmc:core-ready', { detail: { version: window.PCMC_UI && window.PCMC_UI.version } }));
    }, 0);
})();