/**
 * Theme_Engine: theme manager and live editor for Plasticity.
 * Soft layer: CSS variables and utility-class overrides in <style id="theme-engine-styles">.
 * Hard layer (Advanced Mode): scene colors and sizes in ~/.plasticity/config/v2/theme.json. Only the keys this mod
 * writes are touched, and their original values are kept in Mods_data/Storage/theme_engine_hard_backup.json for restore.
 */
;(function () {
    'use strict';

    const VERSION = '2.2.0';
    const MOD_NAME = 'Theme_Engine';
    const LOG_PREFIX = '[PCMC] [Theme_Engine]';
    const INSTANCE_KEY = '__pcmc_theme_engine_instance';

    const api = window.__plasticity_mods_api;
    if (!api || !api.fs || !api.path || !api.process) {
        console.error(LOG_PREFIX, 'Mods API not found, the mod is not started.');
        return;
    }

    // A reload of the mod must not double observers, timers or windows: the previous copy shuts itself down first.
    if (window[INSTANCE_KEY] && typeof window[INSTANCE_KEY].destroy === 'function') {
        try { window[INSTANCE_KEY].destroy(); } catch (e) { console.error(LOG_PREFIX, 'Previous instance cleanup failed:', e); }
    }

    const STORAGE_KEY_SETTINGS = 'theme_engine';
    const STORAGE_KEY_PRESETS = 'theme_presets';
    const STORAGE_KEY_HARD_BACKUP = 'theme_engine_hard_backup';
    const LS_KEY_SETTINGS = 'plasticity_theme_engine_v2_settings';
    const LS_KEY_PRESETS = 'plasticity_theme_engine_v2_presets';

    const HOME_DIR = api.process.env.USERPROFILE || api.process.env.HOME || '';
    const PATH_PLASTICITY_THEME = api.path.join(HOME_DIR, '.plasticity', 'config', 'v2', 'theme.json');
    // Full-file copy made by versions before 2.1.0. Read once as the source of original values, then renamed.
    const PATH_LEGACY_BACKUP = PATH_PLASTICITY_THEME + '.original';
    const PATH_LEGACY_MIGRATED = PATH_LEGACY_BACKUP + '.migrated';

    const SHADE_KEYS = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900'];
    const PALETTE_GROUPS = ['neutral', 'accent'];
    const SCENE_COLOR_KEYS = ['solidEdge', 'solidEdgeOccluded', 'sheetEdge', 'sheetEdgeOccluded', 'grid', 'supporting'];
    const HARD_SIZE_KEYS = ['sheet-edge', 'curve-segment', 'standard', 'cv', 'vertex'];
    const SIZE_LIMITS = {
        'sheet-edge': [0, 20], 'curve-segment': [0, 20], 'standard': [0, 100], 'cv': [0, 100], 'vertex': [0, 100],
        'windowOpacity': [0, 1], 'windowBlur': [0, 100]
    };
    const NEUTRAL_PREFIXES = ['neutral', 'gray', 'black'];
    const ACCENT_PREFIXES = ['accent', 'blue', 'primary', 'sky', 'indigo'];
    const MAIN_BG_SHADES = ['700', '800', '900'];

    // Plasticity's settings window labels its size fields in English only.
    const SETTINGS_SIZE_LABELS = { 'VERTICES': 'vertex', 'EDGES': 'sheet-edge', 'CURVE SEGMENTS': 'curve-segment', 'CONTROL POINTS': 'cv' };

    const HARD_WRITE_DELAY_MS = 400;
    const SYNC_DELAY_MS = 150;
    const MAX_GRADIENT_STOPS = 5;
    const STYLE_ID = 'theme-engine-styles';
    const FALLBACK_STYLE_ID = 'theme-engine-fallback-patch';
    const WINDOW_IDS = ['theme-engine-editor', 'theme-manager-window', 'theme-engine-gradient-popup', 'pcmc-mini-palette'];

    // Values from storage, presets and imported files end up inside a <style> tag: only plain color literals and
    // gradients made of a safe character set pass, so a value cannot load a URL or leave its declaration.
    const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
    const RGB_FN_RE = /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/i;
    const SAFE_COLOR_RE = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla)\([\d\s.,%/]+\))$/i;
    const SAFE_GRADIENT_RE = /^(?:repeating-)?(?:linear|radial|conic)-gradient\([#\w\s.,%()+-]+\)$/i;
    const UNSAFE_CSS_RE = /url|var|expression|image|attr/i;
    const GRAD_META_RE = /\s*\/\*\s*pcmc_grad_meta:([\s\S]*?)\*\/\s*$/;
    const LANG_CODE_RE = /^[a-z]{2,3}$/;

    const langData = {
        "title_manager": "Theme Manager",
        "title_editor": "Theme Editor",
        "title_editing": "Editing:",
        "sec_viewport": "Viewport BG",
        "sec_neutral": "Neutral Colors",
        "sec_accent": "Accent Colors",
        "sec_scene": "Scene Colors",
        "sec_sizes": "Sizes & Spacing",
        "sec_windows": "Windows UI",
        "adv_mode": "Advanced Mode",
        "btn_cancel": "Cancel",
        "btn_save": "Save Changes",
        "btn_import": "Import JSON",
        "btn_new": "New Preset",
        "warn_restart": "Requires app restart",
        "warn_config": "Changes the Plasticity config file",
        "msg_restore": "Original theme restored. Restart Plasticity now?",
        "msg_adv_restore": "Original config values restored. Advanced settings disabled.",
        "msg_imported": "Theme imported!",
        "err_json": "Invalid JSON structure.",
        "col_name": "Name",
        "col_preview": "Preview",
        "col_actions": "Actions",
        "lbl_color": "Color",
        "btn_theme_engine": "Theme Engine",
        "lbl_grid": "Grid",
        "lbl_solid_edge": "Solid Edge",
        "lbl_solid_edge_occ": "Solid Edge (Occ)",
        "lbl_sheet_edge": "Sheet Edge",
        "lbl_sheet_edge_occ": "Sheet Edge (Occ)",
        "lbl_supporting": "Supporting Color",
        "lbl_std_space": "Standard Space",
        "lbl_sheet_edge_sz": "Sheet Edge",
        "lbl_curve_width": "Curve Width",
        "lbl_cv_size": "CV Size",
        "lbl_vertex_size": "Vertex Size",
        "tip_auto_comp": "Auto-calculate complementary color from Accent 600",
        "lbl_opacity": "Window Opacity",
        "lbl_blur": "Window Blur (px)",
        "tip_rename": "Double click to rename",
        "tip_apply": "Apply Theme",
        "tip_edit": "Edit Theme",
        "tip_duplicate": "Duplicate",
        "tip_export": "Export JSON",
        "tip_delete": "Delete",
        "msg_del_confirm": "Delete \"{name}\"?",
        "err_json_parse": "Error parsing JSON: ",
        "shade_50": "50 (Text)", "shade_100": "100 (Bright)", "shade_200": "200 (Primary)", "shade_300": "300 (Secondary)",
        "shade_400": "400 (Border)", "shade_500": "500 (Icon)", "shade_600": "600 (Surf Light)", "shade_700": "700 (Surf Main)",
        "shade_800": "800 (Panel BG)", "shade_900": "900 (App BG)",
        "lbl_active_theme": "Active Theme",
        "lbl_new_preset": "New Preset",
        "lbl_imported": "Imported",
        "btn_yes": "Yes",
        "btn_gradient": "Gradient...",
        "title_gradient_settings": "Gradient Settings",
        "lbl_gradient_type": "Type",
        "lbl_gradient_angle": "Angle (deg)",
        "lbl_gradient_color1": "Color 1",
        "lbl_gradient_color2": "Color 2",
        "val_linear": "Linear",
        "val_radial": "Radial",
        "lbl_gradient_weight": "Weight",
        "lbl_smoothing": "Smoothing",
        "val_smooth_linear": "Linear",
        "val_smooth_quad": "Quadratic",
        "val_smooth_cubic": "Cubic",
        "val_smooth_gauss": "Gaussian",
        "btn_add_color": "Add Color",
        "msg_hard_parse_error": "Plasticity theme.json could not be read. The file was not changed.",
        "msg_hard_write_error": "Could not write Plasticity theme.json. See the console for details.",
        "lbl_auto_accent": "Auto Accent",
        "tip_auto_accent": "Pick one color: the other accent shades are generated from it."
    };

    const t = (k) => langData[k] || k;

    // ---------- Generic helpers ----------

    const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    const clone = (v) => JSON.parse(JSON.stringify(v));
    const logInfo = (message) => console.log('%c[PCMC] %cTheme Engine.', 'color: #a855f7; font-weight: bold;', 'color: white;', message);
    const logError = (message, error) => console.error(LOG_PREFIX, message, error === undefined ? '' : error);
    const ui = () => window.PCMC_UI || null;

    /** Number within [min, max], or null when the value is not a finite number. */
    function clampNumber(value, limits) {
        const n = typeof value === 'number' ? value : parseFloat(value);
        if (!isFinite(n)) return null;
        return Math.min(limits[1], Math.max(limits[0], n));
    }

    /** Toast through PCMC_UI when the core is loaded, else the console. */
    function notify(message, type) {
        const core = ui();
        if (core && typeof core.showToast === 'function') { core.showToast(message, type || 'info'); return; }
        if (type === 'error') logError(message); else logInfo(message);
    }

    /** Yes/Cancel dialog through PCMC_UI, falling back to the native confirm. */
    function confirmAction(message, onYes) {
        const core = ui();
        if (core && typeof core.showDialog === 'function') {
            core.showDialog(t('title_manager'), message, [
                { label: t('btn_yes'), primary: true, action: onYes },
                { label: t('btn_cancel') }
            ]);
            return;
        }
        if (window.confirm(message)) onYes();
    }

    /** Stops Plasticity hotkeys while the user types in a mod input. */
    function isolateKeys(input) {
        const stop = (e) => e.stopPropagation();
        ['keydown', 'keyup', 'keypress'].forEach((type) => input.addEventListener(type, stop));
    }

    function loadTranslations() {
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = (localStorage.getItem('pls_boot_lang') || sysLang).toLowerCase();
        if (currentLang === 'en' || !LANG_CODE_RE.test(currentLang)) return;
        try {
            const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
            if (!baseDir) return;
            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            const candidates = [
                api.path.join(baseDir, fileName),
                api.path.join(api.path.dirname(baseDir), 'localization', fileName)
            ];
            const found = candidates.find((p) => api.fs.existsSync(p));
            if (!found) return;
            const data = JSON.parse(api.fs.readFileSync(found, 'utf-8'));
            Object.keys(data).forEach((k) => { if (typeof data[k] === 'string') langData[k] = data[k]; });
        } catch (e) {
            logError('I18N error:', e);
        }
    }

    // ---------- Icons ----------

    const ICONS = {};

    function initIcons() {
        // Fallbacks for an installation without the Icons pack.
        const fallbacks = {
            check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>',
            cross: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
            edit: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>',
            trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
            repeat: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 1 21 5"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 23 3 19"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>',
            auto_comp: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 1 21 5"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 23 3 19"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>',
            export: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>',
            play: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
            copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
            plus: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
            pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="17" x2="12" y2="22"></line><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 11.24V6a3 3 0 0 0-6 0v5.24a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"></path></svg>',
            theme_engine: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 22h20"/><path d="M20 22V5a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v1h11.5c.8 0 1.5.7 1.5 1.5V11h-9"/><path d="M9 11v-1"/><rect x="2" y="11" width="12" height="6" rx="2"/></svg>',
            gradient: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18M12 3v18"/></svg>',
            warn: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>'
        };
        const modDir = typeof __dirname !== 'undefined' ? __dirname : '';
        Object.keys(fallbacks).forEach((key) => {
            ICONS[key] = window.PCMC_IconManager
                ? window.PCMC_IconManager.getIcon(key, modDir, fallbacks[key])
                : fallbacks[key];
        });
    }

    // ---------- Built-in themes and state ----------

    const BUILTIN_PRESETS = [
        {
            name: "Plasticity Dark (Default)",
            data: {
                _id: 'builtin_dark',
                colors: {
                    viewport: '#212121',
                    solidEdge: '#2c2f33', solidEdgeOccluded: '#000000',
                    sheetEdge: '#000000', sheetEdgeOccluded: '#000000',
                    grid: '#444444', supporting: '#db2777',
                    neutral: {'50':'#ffffff','100':'#ffffff','200':'#ffffff','300':'#cccccc','400':'#999999','500':'#666666','600':'#444444','700':'#212121','800':'#141414','900':'#000000'},
                    accent: {'50':'#fefce8','100':'#fef9c3','200':'#fef08a','300':'#fde047','400':'#facc15','500':'#eab308','600':'#ca8a04','700':'#a16207','800':'#854d0e','900':'#713f12'}
                },
                sizes: { 'sheet-edge': 1.5, 'curve-segment': 2, 'standard': 10, 'cv': 10, 'vertex': 15, 'windowOpacity': 0.95, 'windowBlur': 10 }
            }
        },
        {
            name: "Plasticity Light",
            data: {
                _id: 'builtin_light',
                colors: {
                    viewport: '#ffffff',
                    solidEdge: '#e5e5e5', solidEdgeOccluded: '#cccccc',
                    sheetEdge: '#000000', sheetEdgeOccluded: '#aaaaaa',
                    grid: '#dcdcdc', supporting: '#db2777',
                    neutral: {'50':'#000000','100':'#0f0f0f','200':'#1a1a1a','300':'#2a2a2a','400':'#444444','500':'#666666','600':'#dcdcdc','700':'#aaaaaa','800':'#f6f6f6','900':'#f6f6f6'},
                    accent: {'50':'#ebf4ff','100':'#d6eaff','200':'#a8d2ff','300':'#80bdff','400':'#57a7ff','500':'#298fff','600':'#3781e1','700':'#005dc2','800':'#003d80','900':'#002042'}
                },
                sizes: { 'sheet-edge': 1.5, 'curve-segment': 2, 'standard': 10, 'cv': 10, 'vertex': 15, 'windowOpacity': 0.95, 'windowBlur': 10 }
            }
        }
    ];
    const DEFAULT_THEME = BUILTIN_PRESETS[0].data;

    const state = {
        enabled: false,
        advancedMode: false,
        activeTheme: clone(DEFAULT_THEME),
        presets: [],
        editingPresetIndex: -1
    };

    let mainPanelRef = null;
    let managerPanelRef = null;
    let hardWriteTimer = null;
    let miniPaletteCleanup = null;

    // ---------- Colors ----------

    /** Normalizes #rgb, #rrggbb and rgb()/rgba() to #rrggbb; null for anything else. */
    function toHex6(value) {
        if (typeof value !== 'string') return null;
        const v = value.trim();
        if (HEX_RE.test(v)) {
            const body = v.slice(1).toLowerCase();
            return '#' + (body.length === 3 ? body.split('').map((c) => c + c).join('') : body);
        }
        const m = RGB_FN_RE.exec(v);
        if (!m) return null;
        const parts = [m[1], m[2], m[3]].map(Number);
        if (parts.some((n) => n > 255)) return null;
        return '#' + parts.map((n) => n.toString(16).padStart(2, '0')).join('');
    }

    /** "r g b" for CSS `rgb(var(--x) / a)`; black for values that are not plain colors. */
    function hexToRgbString(value) {
        const hex = toHex6(value);
        if (!hex) return '0 0 0';
        return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(' ');
    }

    function balancedParens(s) {
        let depth = 0;
        for (const c of s) {
            if (c === '(') depth++;
            else if (c === ')' && --depth < 0) return false;
        }
        return depth === 0;
    }

    const isSafeColor = (value) => typeof value === 'string' && SAFE_COLOR_RE.test(value.trim());

    /** CSS-safe viewport background (plain color or gradient) without the editor meta comment; null if unsafe. */
    function cssBackground(value) {
        if (typeof value !== 'string') return null;
        const body = value.replace(GRAD_META_RE, '').trim();
        if (body.includes('/*') || body.includes('*/')) return null;
        if (SAFE_COLOR_RE.test(body)) return body;
        const isGradient = SAFE_GRADIENT_RE.test(body) && !UNSAFE_CSS_RE.test(body) && balancedParens(body);
        return isGradient ? body : null;
    }

    /** Viewport value as stored: safe CSS plus the gradient meta comment when that comment is valid JSON. */
    function sanitizeViewport(value) {
        const body = cssBackground(value);
        if (!body) return null;
        const meta = GRAD_META_RE.exec(value);
        if (!meta) return body;
        try {
            const json = JSON.stringify(JSON.parse(meta[1]));
            return json.includes('*/') ? body : body + ' /* pcmc_grad_meta:' + json + ' */';
        } catch (e) {
            return body;
        }
    }

    /** Hue rotated by 180 degrees in HSL, same lightness and saturation. */
    function complementaryRgb(hex) {
        const rgb = hexToRgbString(hex).split(' ').map((n) => Number(n) / 255);
        const r = rgb[0], g = rgb[1], b = rgb[2];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        const l = (max + min) / 2;
        let h = 0, s = 0;
        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            h /= 6;
        }
        h = (h + 0.5) % 1;
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        const hue2rgb = (tt) => {
            if (tt < 0) tt += 1;
            if (tt > 1) tt -= 1;
            if (tt < 1 / 6) return p + (q - p) * 6 * tt;
            if (tt < 1 / 2) return q;
            if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
            return p;
        };
        return [hue2rgb(h + 1 / 3), hue2rgb(h), hue2rgb(h - 1 / 3)].map((v) => Math.round(v * 255));
    }

    const rgbToHex = (rgb) => '#' + rgb.map((n) => n.toString(16).padStart(2, '0')).join('');
    const getComplementaryHex = (hex) => rgbToHex(complementaryRgb(hex));

    // ---------- Accent ramp (OKLCH) ----------

    // Target lightness and relative chroma per shade: 50 is the lightest, 900 the darkest, like Plasticity's ramps.
    // OKLCH keeps the hue steady and the steps even to the eye, which plain HSL does not.
    const RAMP_LIGHTNESS = { '50': 0.975, '100': 0.945, '200': 0.89, '300': 0.82, '400': 0.73, '500': 0.64, '600': 0.56, '700': 0.48, '800': 0.40, '900': 0.33 };
    const RAMP_CHROMA = { '50': 0.12, '100': 0.25, '200': 0.45, '300': 0.7, '400': 0.9, '500': 1, '600': 1, '700': 0.9, '800': 0.75, '900': 0.6 };
    const RAMP_MIN_STEP = 0.02;

    const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
    const toGamma = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);

    /** #rrggbb to OKLCH { l, c, h }. */
    function hexToOklch(hex) {
        const [r, g, b] = hexToRgbString(hex).split(' ').map((n) => toLinear(Number(n) / 255));
        const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
        const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
        const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
        const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
        const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
        const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
        return { l: L, c: Math.sqrt(A * A + B * B), h: Math.atan2(B, A) };
    }

    /** OKLCH to linear sRGB channels (may fall outside 0..1). */
    function oklchToLinear(L, C, h) {
        const A = C * Math.cos(h), B = C * Math.sin(h);
        const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3);
        const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3);
        const s = Math.pow(L - 0.0894841775 * A - 1.2914855480 * B, 3);
        return [
            4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
        ];
    }

    /** OKLCH to #rrggbb; chroma is reduced until the color fits sRGB, so hue and lightness stay as asked. */
    function oklchToHex(L, C, h) {
        const inGamut = (rgb) => rgb.every((v) => v >= -0.0005 && v <= 1.0005);
        let chroma = C;
        if (!inGamut(oklchToLinear(L, chroma, h))) {
            let lo = 0, hi = chroma;
            for (let i = 0; i < 20; i++) {
                const mid = (lo + hi) / 2;
                if (inGamut(oklchToLinear(L, mid, h))) lo = mid; else hi = mid;
            }
            chroma = lo;
        }
        const clamp01 = (v) => Math.min(1, Math.max(0, v));
        return rgbToHex(oklchToLinear(L, chroma, h).map((v) => Math.round(clamp01(toGamma(clamp01(v))) * 255)));
    }

    /**
     * Ten accent shades from one color. The color itself becomes the shade whose target lightness is closest;
     * the others follow the targets (kept monotonic around it) with chroma scaled from the base.
     */
    function generateAccentRamp(baseColor) {
        const baseHex = toHex6(baseColor);
        if (!baseHex) return null;
        const base = hexToOklch(baseHex);
        const anchor = SHADE_KEYS.reduce((best, k) =>
            (Math.abs(RAMP_LIGHTNESS[k] - base.l) < Math.abs(RAMP_LIGHTNESS[best] - base.l) ? k : best), SHADE_KEYS[0]);
        const anchorIdx = SHADE_KEYS.indexOf(anchor);
        const ramp = {};
        SHADE_KEYS.forEach((shade, idx) => {
            if (shade === anchor) { ramp[shade] = baseHex; return; }
            const nearBase = base.l - (idx - anchorIdx) * RAMP_MIN_STEP;
            const target = RAMP_LIGHTNESS[shade];
            const L = Math.min(0.99, Math.max(0.05, idx < anchorIdx ? Math.max(target, nearBase) : Math.min(target, nearBase)));
            ramp[shade] = oklchToHex(L, base.c * RAMP_CHROMA[shade] / RAMP_CHROMA[anchor], base.h);
        });
        return ramp;
    }

    // ---------- Theme data ----------

    /**
     * Keeps only known keys with valid values: colors as #rrggbb (viewport may be a safe gradient), sizes and glass
     * values as clamped numbers, glass switches as booleans. Used for storage, presets, imports and before every apply.
     */
    function sanitizeTheme(raw) {
        const out = { colors: { neutral: {}, accent: {} }, sizes: {}, opacities: {}, blurs: {}, glassEnabled: {} };
        if (!isPlainObject(raw)) return out;
        if (typeof raw._id === 'string' && raw._id.trim()) out._id = raw._id.trim().slice(0, 200);

        const colors = isPlainObject(raw.colors) ? raw.colors : {};
        const viewport = sanitizeViewport(colors.viewport);
        if (viewport) out.colors.viewport = viewport;
        SCENE_COLOR_KEYS.forEach((k) => { const hex = toHex6(colors[k]); if (hex) out.colors[k] = hex; });
        PALETTE_GROUPS.forEach((group) => {
            const src = isPlainObject(colors[group]) ? colors[group] : {};
            SHADE_KEYS.forEach((shade) => { const hex = toHex6(src[shade]); if (hex) out.colors[group][shade] = hex; });
        });

        const sizes = isPlainObject(raw.sizes) ? raw.sizes : {};
        Object.keys(SIZE_LIMITS).forEach((k) => {
            const n = clampNumber(sizes[k], SIZE_LIMITS[k]);
            if (n !== null) out.sizes[k] = n;
        });

        const opacities = isPlainObject(raw.opacities) ? raw.opacities : {};
        const blurs = isPlainObject(raw.blurs) ? raw.blurs : {};
        const glass = isPlainObject(raw.glassEnabled) ? raw.glassEnabled : {};
        PALETTE_GROUPS.forEach((group) => SHADE_KEYS.forEach((shade) => {
            const id = group + '-' + shade;
            const op = clampNumber(opacities[id], [0, 1]);
            const bl = clampNumber(blurs[id], [0, 100]);
            if (op !== null) out.opacities[id] = op;
            if (bl !== null) out.blurs[id] = bl;
            if (typeof glass[id] === 'boolean') out.glassEnabled[id] = glass[id];
        }));
        return out;
    }

    /** Base theme overlaid with the valid parts of `incoming`. Glass maps come from `incoming` only. */
    function mergeThemes(base, incoming) {
        const merged = clone(base);
        const clean = sanitizeTheme(incoming);
        if (clean._id) merged._id = clean._id;
        Object.keys(clean.colors).forEach((k) => { if (typeof clean.colors[k] === 'string') merged.colors[k] = clean.colors[k]; });
        merged.colors.neutral = Object.assign({}, merged.colors.neutral, clean.colors.neutral);
        merged.colors.accent = Object.assign({}, merged.colors.accent, clean.colors.accent);
        merged.sizes = Object.assign({}, merged.sizes, clean.sizes);
        merged.opacities = clean.opacities;
        merged.blurs = clean.blurs;
        merged.glassEnabled = clean.glassEnabled;
        return merged;
    }

    const themeFingerprint = (th) => JSON.stringify({
        c: th.colors, s: th.sizes || {}, o: th.opacities || {}, b: th.blurs || {}, g: th.glassEnabled || {}
    });

    const newPresetId = () => 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

    /** `base`, or `base (2)`, `base (3)`... so that no other preset has the same name. */
    function uniquePresetName(base, skipIndex) {
        const taken = new Set(state.presets.filter((p, i) => i !== skipIndex).map((p) => p.name));
        if (!taken.has(base)) return base;
        let n = 2;
        while (taken.has(base + ' (' + n + ')')) n++;
        return base + ' (' + n + ')';
    }

    /** Valid presets with unique names and ids. Existing ids are kept so the active theme still matches. */
    function normalizePresets(list) {
        const ids = new Set();
        const names = new Set();
        return list.filter((p) => isPlainObject(p) && typeof p.name === 'string' && p.name.trim()).map((p) => {
            const base = p.name.includes('Light') ? BUILTIN_PRESETS[1].data : DEFAULT_THEME;
            const data = mergeThemes(base, p.data);
            const rawId = isPlainObject(p.data) && typeof p.data._id === 'string' ? p.data._id.trim() : '';
            data._id = rawId && !ids.has(rawId) ? rawId : newPresetId();
            ids.add(data._id);
            let name = p.name.trim();
            for (let n = 2; names.has(name); n++) name = p.name.trim() + ' (' + n + ')';
            names.add(name);
            return { name: name, data: data };
        });
    }

    function readStored(storageKey, lsKey) {
        try {
            const stored = api.storage ? api.storage.get(storageKey) : null;
            const hasStored = Array.isArray(stored) ? stored.length > 0 : isPlainObject(stored) && Object.keys(stored).length > 0;
            if (hasStored) return stored;
            const ls = localStorage.getItem(lsKey);
            return ls ? JSON.parse(ls) : null;
        } catch (e) {
            logError('Could not read ' + storageKey + ':', e);
            return null;
        }
    }

    /** Matches the active theme to a preset by content when its id is missing or unknown. */
    function healActiveThemeId() {
        const known = state.presets.some((p) => p.data._id === state.activeTheme._id);
        if (known && state.activeTheme._id) return;
        const fingerprint = themeFingerprint(state.activeTheme);
        const match = state.presets.find((p) => themeFingerprint(p.data) === fingerprint);
        if (match) state.activeTheme._id = match.data._id;
    }

    function loadData() {
        const presets = readStored(STORAGE_KEY_PRESETS, LS_KEY_PRESETS);
        state.presets = Array.isArray(presets) && presets.length > 0 ? normalizePresets(presets) : [];
        if (state.presets.length === 0) state.presets = clone(BUILTIN_PRESETS);
        savePresets();

        const settings = readStored(STORAGE_KEY_SETTINGS, LS_KEY_SETTINGS);
        if (!isPlainObject(settings)) return;
        state.enabled = settings.enabled === true;
        state.advancedMode = settings.advancedMode === true;
        if (isPlainObject(settings.activeTheme)) {
            state.activeTheme = mergeThemes(DEFAULT_THEME, settings.activeTheme);
            healActiveThemeId();
        }
        saveSettings();
    }

    function saveSettings() {
        const data = { enabled: state.enabled, advancedMode: state.advancedMode, activeTheme: state.activeTheme };
        if (api.storage) api.storage.set(STORAGE_KEY_SETTINGS, data);
        else localStorage.setItem(LS_KEY_SETTINGS, JSON.stringify(data));
    }

    function savePresets() {
        if (api.storage) api.storage.set(STORAGE_KEY_PRESETS, state.presets);
        else localStorage.setItem(LS_KEY_PRESETS, JSON.stringify(state.presets));
    }

    // ---------- Plasticity theme.json (hard layer) ----------

    /**
     * Parses JSON5-style text (Plasticity writes theme.json with unquoted keys, single quotes, trailing commas and
     * comments) without executing it. Throws SyntaxError on anything else.
     */
    function parseJson5(text) {
        let i = 0;
        const fail = (msg) => { throw new SyntaxError(msg + ' at position ' + i); };
        const ESCAPES = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', '0': '\0' };

        const skip = () => {
            for (;;) {
                const c = text[i];
                if (c !== undefined && /\s/.test(c)) { i++; continue; }
                if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; continue; }
                if (c === '/' && text[i + 1] === '*') {
                    const end = text.indexOf('*/', i + 2);
                    if (end < 0) fail('Unclosed comment');
                    i = end + 2;
                    continue;
                }
                return;
            }
        };
        const parseString = () => {
            const quote = text[i++];
            let s = '';
            while (i < text.length) {
                const c = text[i++];
                if (c === quote) return s;
                if (c === '\n') fail('Newline in string');
                if (c !== '\\') { s += c; continue; }
                const e = text[i++];
                if (e === 'u' || e === 'x') {
                    const len = e === 'u' ? 4 : 2;
                    const code = text.substr(i, len);
                    if (!/^[0-9a-f]+$/i.test(code) || code.length !== len) fail('Bad escape');
                    s += String.fromCharCode(parseInt(code, 16));
                    i += len;
                } else if (e === '\r') {
                    if (text[i] === '\n') i++;
                } else if (e !== '\n') {
                    s += ESCAPES[e] !== undefined ? ESCAPES[e] : e;
                }
            }
            return fail('Unclosed string');
        };
        const parseNumber = () => {
            let sign = 1;
            if (text[i] === '+' || text[i] === '-') { if (text[i] === '-') sign = -1; i++; }
            const m = /^(?:Infinity|NaN|0x[0-9a-f]+|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/i.exec(text.slice(i, i + 64));
            if (!m) fail('Bad number');
            i += m[0].length;
            return sign * Number(m[0]);
        };
        const parseIdent = () => {
            const m = /^[A-Za-z_$][\w$]*/.exec(text.slice(i, i + 256));
            if (!m) fail('Unexpected character');
            i += m[0].length;
            return m[0];
        };
        const setKey = (obj, key, value) => Object.defineProperty(obj, key, { value: value, enumerable: true, writable: true, configurable: true });

        let parseValue;
        const parseObject = () => {
            i++;
            const obj = {};
            for (;;) {
                skip();
                if (text[i] === '}') { i++; return obj; }
                const key = (text[i] === '"' || text[i] === "'") ? parseString() : parseIdent();
                skip();
                if (text[i] !== ':') fail('Expected ":"');
                i++;
                setKey(obj, key, parseValue());
                skip();
                if (text[i] === ',') { i++; continue; }
                if (text[i] === '}') { i++; return obj; }
                fail('Expected "," or "}"');
            }
        };
        const parseArray = () => {
            i++;
            const arr = [];
            for (;;) {
                skip();
                if (text[i] === ']') { i++; return arr; }
                arr.push(parseValue());
                skip();
                if (text[i] === ',') { i++; continue; }
                if (text[i] === ']') { i++; return arr; }
                fail('Expected "," or "]"');
            }
        };
        const LITERALS = { 'true': true, 'false': false, 'null': null, 'Infinity': Infinity, 'NaN': NaN };
        parseValue = () => {
            skip();
            const c = text[i];
            if (c === '{') return parseObject();
            if (c === '[') return parseArray();
            if (c === '"' || c === "'") return parseString();
            if (c !== undefined && /[-+.\d]/.test(c)) return parseNumber();
            const id = parseIdent();
            if (Object.prototype.hasOwnProperty.call(LITERALS, id)) return LITERALS[id];
            return fail('Unexpected identifier "' + id + '"');
        };

        const result = parseValue();
        skip();
        if (i < text.length) fail('Unexpected trailing data');
        return result;
    }

    /** { ok, data } with the parsed config, or { ok: false, missing | error }. */
    function readConfigFile(filePath) {
        if (!api.fs.existsSync(filePath)) return { ok: false, missing: true };
        try {
            const data = parseJson5(api.fs.readFileSync(filePath, 'utf-8'));
            if (!isPlainObject(data)) return { ok: false, error: new SyntaxError('Top level is not an object') };
            return { ok: true, data: data };
        } catch (e) {
            return { ok: false, error: e };
        }
    }

    /** Writes through a temporary file and a rename, so a crash never leaves a half-written theme.json. */
    function writeFileAtomic(filePath, text) {
        const tmp = filePath + '.pcmc-tmp';
        try {
            api.fs.writeFileSync(tmp, text, 'utf-8');
            api.fs.renameSync(tmp, filePath);
            return true;
        } catch (e) {
            try { if (api.fs.existsSync(tmp)) api.fs.unlinkSync(tmp); } catch (e2) { /* nothing left to clean */ }
            logError('Writing ' + filePath + ' failed:', e);
            notify(t('msg_hard_write_error'), 'error');
            return false;
        }
    }

    const pickValue = (obj, key) => (isPlainObject(obj) && obj[key] !== undefined ? obj[key] : null);

    /** Original values of the keys this mod writes; null marks a key that was absent. */
    function buildHardBackup(source) {
        const backup = { version: 1, created: new Date().toISOString().slice(0, 10), sizes: {}, colors: {} };
        HARD_SIZE_KEYS.forEach((k) => { backup.sizes[k] = pickValue(source.sizes, k); });
        SCENE_COLOR_KEYS.forEach((k) => { backup.colors[k] = pickValue(source.colors, k); });
        return backup;
    }

    function loadHardBackup() {
        const stored = api.storage ? api.storage.get(STORAGE_KEY_HARD_BACKUP) : null;
        return isPlainObject(stored) && stored.version === 1 ? stored : null;
    }

    /** Original values from the pre-2.1.0 full copy; the copy is renamed so it is used only once. */
    function takeLegacyBackup() {
        const legacy = readConfigFile(PATH_LEGACY_BACKUP);
        if (!legacy.ok) return null;
        try {
            if (!api.fs.existsSync(PATH_LEGACY_MIGRATED)) api.fs.renameSync(PATH_LEGACY_BACKUP, PATH_LEGACY_MIGRATED);
        } catch (e) {
            logError('Could not rename the old theme.json.original:', e);
        }
        return buildHardBackup(legacy.data);
    }

    /** The stored backup, or a new one taken from the old full copy or from `currentConfig`. */
    function ensureHardBackup(currentConfig) {
        const existing = loadHardBackup();
        if (existing) return existing;
        if (!api.storage) return null;
        const backup = takeLegacyBackup() || (currentConfig ? buildHardBackup(currentConfig) : null);
        if (backup) api.storage.set(STORAGE_KEY_HARD_BACKUP, backup);
        return backup;
    }

    function reportReadFailure(read) {
        if (read.missing) return;
        logError('Plasticity theme.json not changed, parse error:', read.error);
        notify(t('msg_hard_parse_error'), 'error');
    }

    /** Writes the theme's scene colors and sizes into Plasticity theme.json. Other keys stay as they are. */
    function writeHardSettings(theme) {
        if (!state.enabled || !state.advancedMode || !theme) return false;
        const read = readConfigFile(PATH_PLASTICITY_THEME);
        if (!read.ok) { reportReadFailure(read); return false; }
        if (!ensureHardBackup(read.data)) { logError('No place to keep original values, theme.json not changed.'); return false; }

        const config = read.data;
        const before = JSON.stringify(config);
        const clean = mergeThemes(DEFAULT_THEME, theme);
        if (!isPlainObject(config.sizes)) config.sizes = {};
        if (!isPlainObject(config.colors)) config.colors = {};
        HARD_SIZE_KEYS.forEach((k) => { if (clean.sizes[k] !== undefined) config.sizes[k] = clean.sizes[k]; });
        SCENE_COLOR_KEYS.forEach((k) => { if (clean.colors[k]) config.colors[k] = clean.colors[k]; });

        const after = JSON.stringify(config);
        if (after === before) return true;
        const ok = writeFileAtomic(PATH_PLASTICITY_THEME, JSON.stringify(config, null, 4));
        if (ok) logInfo('Advanced settings applied to config.');
        return ok;
    }

    function cancelHardWrite() {
        if (hardWriteTimer) clearTimeout(hardWriteTimer);
        hardWriteTimer = null;
    }

    /** Coalesces rapid edits (color drags, typing) into one write. */
    function scheduleHardWrite() {
        cancelHardWrite();
        hardWriteTimer = setTimeout(() => { hardWriteTimer = null; writeHardSettings(state.activeTheme); }, HARD_WRITE_DELAY_MS);
    }

    function flushHardWrite() {
        cancelHardWrite();
        return writeHardSettings(state.activeTheme);
    }

    function restoreGroup(config, group, values) {
        if (!isPlainObject(values)) return;
        if (!isPlainObject(config[group])) config[group] = {};
        Object.keys(values).forEach((k) => {
            if (values[k] === null) delete config[group][k];
            else config[group][k] = values[k];
        });
    }

    /** Puts back the original values of the keys this mod wrote; later user edits of other keys survive. */
    function restoreHardSettings() {
        cancelHardWrite();
        const backup = loadHardBackup() || takeLegacyBackup();
        if (!backup) return true;
        const read = readConfigFile(PATH_PLASTICITY_THEME);
        if (!read.ok) { reportReadFailure(read); return false; }
        restoreGroup(read.data, 'sizes', backup.sizes);
        restoreGroup(read.data, 'colors', backup.colors);
        if (!writeFileAtomic(PATH_PLASTICITY_THEME, JSON.stringify(read.data, null, 4))) return false;
        if (api.storage) api.storage.set(STORAGE_KEY_HARD_BACKUP, {});
        logInfo('Original theme values restored.');
        return true;
    }

    // ---------- Plasticity settings window sync (Advanced Mode only) ----------

    let settingsObserver = null;
    let syncTimer = null;
    const pendingRoots = new Set();
    // Each settings field is set once when it appears, so the user can still edit it while the window is open.
    let syncedInputs = new WeakSet();

    const shouldSyncSizes = () => state.enabled && state.advancedMode;

    function findSizeLabel(input) {
        const parent = input.closest('.flex.flex-col') || (input.parentElement && input.parentElement.parentElement);
        // A container with several fields is a whole section, not one labelled field: never guess there.
        if (!parent || parent.querySelectorAll('input[type="text"]').length !== 1) return null;
        const spans = parent.querySelectorAll('span');
        for (let i = 0; i < spans.length; i++) {
            const text = spans[i].textContent.trim().toUpperCase();
            if (SETTINGS_SIZE_LABELS[text]) return text;
        }
        return null;
    }

    function syncInput(input) {
        if (syncedInputs.has(input)) return;
        syncedInputs.add(input);
        if (input.closest('.pcmc-window')) return;
        const label = findSizeLabel(input);
        if (!label) return;
        const target = state.activeTheme.sizes ? state.activeTheme.sizes[SETTINGS_SIZE_LABELS[label]] : null;
        if (typeof target !== 'number' || parseFloat(input.value) === target) return;
        input.value = target;
        ['input', 'change', 'blur'].forEach((type) => input.dispatchEvent(new Event(type, { bubbles: true })));
        logInfo('Synced ' + label + ' to ' + target);
    }

    function processPendingRoots() {
        syncTimer = null;
        if (!shouldSyncSizes()) { pendingRoots.clear(); return; }
        pendingRoots.forEach((root) => {
            if (!root.isConnected) return;
            if (root.matches && root.matches('input[type="text"]')) syncInput(root);
            else if (root.querySelectorAll) root.querySelectorAll('input[type="text"]').forEach(syncInput);
        });
        pendingRoots.clear();
    }

    function scheduleSync() {
        if (!syncTimer) syncTimer = setTimeout(processPendingRoots, SYNC_DELAY_MS);
    }

    function onDomMutations(mutations) {
        for (let i = 0; i < mutations.length; i++) {
            const added = mutations[i].addedNodes;
            for (let j = 0; j < added.length; j++) if (added[j].nodeType === 1) pendingRoots.add(added[j]);
        }
        if (pendingRoots.size > 0) scheduleSync();
    }

    function startSettingsObserver() {
        if (settingsObserver || !document.body) return;
        syncedInputs = new WeakSet();
        settingsObserver = new MutationObserver(onDomMutations);
        settingsObserver.observe(document.body, { childList: true, subtree: true });
        pendingRoots.add(document.body);
        scheduleSync();
    }

    function stopSettingsObserver() {
        if (settingsObserver) settingsObserver.disconnect();
        settingsObserver = null;
        if (syncTimer) clearTimeout(syncTimer);
        syncTimer = null;
        pendingRoots.clear();
    }

    function updateSettingsObserver() {
        if (shouldSyncSizes()) startSettingsObserver(); else stopSettingsObserver();
    }

    // ---------- Soft layer (CSS) ----------

    function getStyleTag(id) {
        let tag = document.getElementById(id);
        if (!tag) {
            tag = document.createElement('style');
            tag.id = id;
            document.head.appendChild(tag);
        }
        return tag;
    }

    function removeElementById(id) {
        const el = document.getElementById(id);
        if (el) el.remove();
    }

    function dispatchThemeChanged(enabled, theme) {
        try {
            window.dispatchEvent(new CustomEvent('pcmc:theme-changed', { detail: { enabled: enabled, theme: theme } }));
        } catch (e) { logError('pcmc:theme-changed dispatch failed:', e); }
    }

    /** With the engine off: adds Plasticity's default palette only for the color groups the app does not define. */
    function applyFallbackIfNeeded() {
        const rootStyle = getComputedStyle(document.documentElement);
        const has = (name) => rootStyle.getPropertyValue(name).trim() !== '';
        const fallback = {
            accent: { '50': '#ecfdf5', '100': '#d1fae5', '200': '#a7f3d0', '300': '#6ee7b7', '400': '#34d399', '500': '#10b981', '600': '#059669', '700': '#047857', '800': '#065f46', '900': '#064e3b' },
            neutral: { '50': '#ffffff', '100': '#ffffff', '200': '#ffffff', '300': '#cccccc', '400': '#999999', '500': '#666666', '600': '#444444', '700': '#212121', '800': '#141414', '900': '#000000' },
            supporting: '#7c3aed',
            viewport: '#212121'
        };
        const lines = [];
        if (!has('--neutral-800')) {
            logInfo('Plasticity defines no neutral colors, fallback added.');
            SHADE_KEYS.forEach((k) => {
                const rgb = hexToRgbString(fallback.neutral[k]);
                lines.push('--neutral-' + k + ': ' + rgb + ';', '--color-neutral-' + k + ': ' + rgb + ';');
            });
            lines.push('--viewport-bg: ' + fallback.viewport + ';');
        }
        if (!has('--accent-500')) {
            logInfo('Plasticity defines no accent colors, fallback added.');
            SHADE_KEYS.forEach((k) => {
                const rgb = hexToRgbString(fallback.accent[k]);
                // Some mods read the blue-* names.
                lines.push('--accent-' + k + ': ' + rgb + ';', '--blue-' + k + ': ' + rgb + ';');
            });
        }
        if (!has('--supporting')) {
            lines.push('--supporting: ' + fallback.supporting + ';', '--color-supporting: ' + fallback.supporting + ';');
        }
        removeElementById(FALLBACK_STYLE_ID);
        if (lines.length > 0) getStyleTag(FALLBACK_STYLE_ID).textContent = ':root {\n' + lines.join('\n') + '\n}';
    }

    function buildSceneColorVars(theme) {
        const lines = [];
        SCENE_COLOR_KEYS.forEach((key) => {
            const hex = theme.colors[key];
            if (!hex) return;
            const cssVar = key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
            const rgb = hexToRgbString(hex);
            lines.push(`  --${cssVar}: ${hex} !important;`, `  --${cssVar}-rgb: ${rgb} !important;`, `  --color-${cssVar}: ${rgb} !important;`);
        });
        return lines;
    }

    /** Opacity and blur of one palette shade: its own glass values, else the window defaults for main backgrounds. */
    function glassValues(theme, group, shade) {
        const id = group + '-' + shade;
        const sizes = theme.sizes || {};
        const globalOp = sizes.windowOpacity !== undefined ? sizes.windowOpacity : 0.95;
        const globalBl = sizes.windowBlur !== undefined ? sizes.windowBlur : 10;
        if (theme.glassEnabled[id]) {
            const op = theme.opacities[id] !== undefined ? theme.opacities[id] : globalOp;
            const bl = theme.blurs[id] !== undefined ? theme.blurs[id] : globalBl;
            return { op: op, blur: bl + 'px' };
        }
        const isMainBg = group === 'neutral' && MAIN_BG_SHADES.includes(shade);
        return isMainBg ? { op: 'var(--pcmc-bg-opacity)', blur: 'var(--pcmc-blur)' } : { op: 1, blur: '0px' };
    }

    /** Variables and Tailwind utility overrides of one palette group; blur stays on the panels (see PANEL_BLUR_CSS). */
    function buildPaletteCss(theme, group) {
        const prefixes = group === 'neutral' ? NEUTRAL_PREFIXES : ACCENT_PREFIXES;
        const vars = [];
        const rules = [];
        SHADE_KEYS.forEach((shade) => {
            const hex = theme.colors[group][shade];
            if (!hex) return;
            const rgb = hexToRgbString(hex);
            const glass = glassValues(theme, group, shade);
            prefixes.forEach((p) => {
                const colorVar = group === 'neutral' ? ` --color-${p}-${shade}: ${rgb} !important;` : '';
                vars.push(`  --${p}-${shade}: ${rgb} !important; --${p}-${shade}-rgb: ${rgb} !important;${colorVar}`);
                vars.push(`  --pcmc-${p}-${shade}-opacity: ${glass.op} !important;`);
                vars.push(`  --pcmc-${p}-${shade}-blur: ${glass.blur} !important;`);
            });
            let selectors = prefixes.map((p) => `.bg-${p}-${shade}`);
            // Only the main backgrounds get the -alpha classes: overriding 50/100-alpha would fill text fields.
            if (group === 'neutral' && MAIN_BG_SHADES.includes(shade)) selectors = selectors.concat(prefixes.map((p) => `.bg-${p}-${shade}-alpha`));
            // Accent covers switched-on toggles (peer-checked) too.
            if (group === 'accent') selectors = selectors.concat(prefixes.map((p) => `.peer:checked ~ .peer-checked\\:bg-${p}-${shade}`));
            rules.push(`  ${selectors.join(', ')} { background-color: rgb(var(--${group}-${shade}-rgb) / var(--pcmc-${group}-${shade}-opacity)) !important; }`);
        });
        return { vars: vars, rules: rules };
    }

    function buildColorSchemeVar(theme) {
        const rgb = hexToRgbString(theme.colors.neutral['900'] || '#000000').split(' ').map(Number);
        const brightness = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000;
        // Native popups (color input) follow color-scheme.
        return ['  color-scheme: ' + (brightness > 128 ? 'light' : 'dark') + ' !important;'];
    }

    function buildSizeVars(theme) {
        const sizes = theme.sizes || {};
        const lines = [];
        Object.keys(sizes).forEach((key) => {
            const val = sizes[key];
            const css = /opacity|scale/i.test(key) ? String(val) : val + 'px';
            lines.push(`  --size-${key}: ${css} !important;`, `  --${key}: ${css} !important;`);
        });
        if (sizes.standard !== undefined) lines.push(`  --spacing-standard: ${sizes.standard}px !important;`);
        // Shared PCMC window variables used by _PCMC_Core and other mods.
        if (sizes.windowOpacity !== undefined) lines.push(`  --pcmc-bg-opacity: ${sizes.windowOpacity} !important;`);
        if (sizes.windowBlur !== undefined) lines.push(`  --pcmc-blur: ${sizes.windowBlur}px !important;`);
        return lines;
    }

    function buildComplementVars(theme) {
        const make = (hex, suffix) => {
            const rgb = complementaryRgb(hex);
            return [`  --accent-comp${suffix}: ${rgbToHex(rgb)} !important;`, `  --accent-comp${suffix}-rgb: ${rgb.join(' ')} !important;`];
        };
        return make(theme.colors.accent['500'] || '#3b82f6', '').concat(make(theme.colors.accent['600'] || '#2563eb', '-600'));
    }

    // One blur on the main containers instead of a backdrop-filter on every utility class: far cheaper for the GPU.
    const PANEL_BLUR_CSS = `
        .plasticity-panel-segment, .matcap-panel-base, .tt-panel, .panel, .contain-size {
            background-color: rgb(var(--neutral-800-rgb) / var(--pcmc-neutral-800-opacity, 1)) !important;
            backdrop-filter: blur(var(--pcmc-blur, 10px)) !important;
            -webkit-backdrop-filter: blur(var(--pcmc-blur, 10px)) !important;
        }`;

    function buildSelectBoxCss(theme) {
        const supp = theme.colors.supporting || '#db2777';
        const acc = theme.colors.accent['500'] || '#3b82f6';
        const commaRgb = (hex) => hexToRgbString(hex).split(' ').join(',');
        return `
            plasticity-viewport .select-box:not(.contains),
            .select-box.crossing {
                border-color: ${supp} !important;
                background-color: rgba(${commaRgb(supp)}, 0.15) !important;
            }
            plasticity-viewport .select-box.contains {
                border-color: ${acc} !important;
                background-color: rgba(${commaRgb(acc)}, 0.15) !important;
            }`;
    }

    /** Full stylesheet of a sanitized theme. */
    function buildThemeCss(theme) {
        const viewport = cssBackground(theme.colors.viewport) || DEFAULT_THEME.colors.viewport;
        const neutral = buildPaletteCss(theme, 'neutral');
        const accent = buildPaletteCss(theme, 'accent');
        const rootLines = [`  --viewport-bg: ${viewport} !important;`].concat(
            buildSceneColorVars(theme), buildColorSchemeVar(theme), neutral.vars, accent.vars,
            buildSizeVars(theme), buildComplementVars(theme));
        return [':root {'].concat(rootLines, ['}'], neutral.rules, accent.rules, [
            PANEL_BLUR_CSS,
            buildSelectBoxCss(theme),
            `.viewport-canvas, canvas[data-engine] { background: ${viewport} !important; }`
        ]).join('\n');
    }

    function clearViewportBackground() {
        document.querySelectorAll('.viewport-canvas, canvas[data-engine]').forEach((c) => {
            c.style.backgroundColor = '';
            c.style.background = '';
        });
    }

    /** Applies the active theme (or removes it when the engine is off) and tells other mods. */
    function applyTheme() {
        if (!state.enabled) {
            removeElementById(STYLE_ID);
            clearViewportBackground();
            applyFallbackIfNeeded();
            dispatchThemeChanged(false, null);
            updateSettingsObserver();
            return;
        }
        removeElementById(FALLBACK_STYLE_ID);
        const theme = mergeThemes(DEFAULT_THEME, state.activeTheme);
        getStyleTag(STYLE_ID).textContent = buildThemeCss(theme);
        dispatchThemeChanged(true, state.activeTheme);
        updateSettingsObserver();
    }

    // ---------- Gradient editor ----------

    function parseGradient(str) {
        const metaMatch = typeof str === 'string' ? str.match(/\/\*\s*pcmc_grad_meta:(.*?)\*\//) : null;
        if (metaMatch) {
            try {
                const meta = JSON.parse(metaMatch[1]);
                if (isPlainObject(meta) && Array.isArray(meta.stops) && meta.stops.length >= 2) return meta;
            } catch (e) { /* fall through to parsing the CSS itself */ }
        }

        const fallback = { type: 'linear', angle: 180, stops: [{ color: '#333333', pos: 0 }, { color: '#1d1d1d', pos: 100 }], color1: '#333333', color2: '#1d1d1d', weight: 50, easing: 'linear' };
        if (!str || typeof str !== 'string') return fallback;

        const weightMatch = str.match(/,\s*(\d+)%\s*,/);
        const weight = weightMatch ? parseInt(weightMatch[1], 10) : 50;
        let angle = 180;
        const degMatch = str.match(/(\d+)deg/);
        if (degMatch) angle = parseInt(degMatch[1], 10);
        else {
            const turnMatch = str.match(/([0-9.]+)turn/);
            if (turnMatch) angle = Math.round(parseFloat(turnMatch[1]) * 360);
        }
        const type = str.includes('radial-gradient') ? 'radial' : 'linear';

        const contentMatch = str.match(/(?:linear|radial)-gradient\((.*)\)/i);
        const content = (contentMatch ? contentMatch[1] : str)
            .replace(/^.*?deg\s*,/, '').replace(/^.*?turn\s*,/, '').replace(/^circle\s*,/, '');

        const stops = [];
        content.split(/,(?![^(]*\))/).forEach((p) => {
            const cMatch = p.match(/(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|[a-zA-Z]+)/i);
            const pMatch = p.match(/(\d+)%/);
            if (cMatch && !cMatch[1].includes('circle')) stops.push({ color: cMatch[1], pos: pMatch ? parseInt(pMatch[1], 10) : null });
        });

        if (stops.length === 0) {
            if (str.startsWith('#')) return { type: 'linear', angle: 180, stops: [{ color: str, pos: 0 }, { color: str, pos: 100 }], color1: str, color2: str, weight: 50, easing: 'linear' };
            return fallback;
        }
        if (stops.length === 1) stops.push({ color: stops[0].color, pos: 100 });
        if (stops[0].pos === null) stops[0].pos = 0;
        if (stops[stops.length - 1].pos === null) stops[stops.length - 1].pos = 100;
        for (let i = 1; i < stops.length - 1; i++) {
            if (stops[i].pos === null) stops[i].pos = Math.round((stops[0].pos + stops[stops.length - 1].pos) / (stops.length - 1) * i);
        }
        return { type: type, angle: angle, stops: stops, color1: stops[0].color, color2: stops[stops.length - 1].color, weight: weight, easing: 'linear' };
    }

    function easeValue(easing, x) {
        if (easing === 'quadratic') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
        if (easing === 'cubic') return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
        if (easing === 'gaussian') return x * x * x * (x * (x * 6 - 15) + 10);
        return x;
    }

    function lerpColor(c1, c2, f) {
        const core = ui();
        const resolve = (c) => toHex6(c) || (core ? core.resolveCssVarColorToHex(c) : '#000000');
        const a = hexToRgbString(resolve(c1)).split(' ').map(Number);
        const b = hexToRgbString(resolve(c2)).split(' ').map(Number);
        return rgbToHex(a.map((v, i) => Math.round(v + (b[i] - v) * f)));
    }

    /** CSS gradient with intermediate stops for non-linear easing (reduces banding), plus the editor meta comment. */
    function generateGradientString(parsed) {
        const meta = ' /* pcmc_grad_meta:' + JSON.stringify(parsed) + ' */';
        const easing = parsed.easing || 'linear';
        const workStops = parsed.type === 'radial'
            ? [{ color: parsed.color1, pos: 0 }, { color: parsed.color2, pos: 100 }]
            : parsed.stops.slice().sort((a, b) => a.pos - b.pos);

        const visualStops = [];
        workStops.forEach((s, i) => {
            visualStops.push(s.color + ' ' + Math.round(s.pos) + '%');
            if (easing === 'linear' || i === workStops.length - 1) return;
            const next = workStops[i + 1];
            for (let j = 1; j < 10; j++) {
                const raw = j / 10;
                visualStops.push(lerpColor(s.color, next.color, easeValue(easing, raw)) + ' ' + (s.pos + raw * (next.pos - s.pos)).toFixed(1) + '%');
            }
        });

        if (parsed.type !== 'radial') return 'linear-gradient(' + parsed.angle + 'deg, ' + visualStops.join(', ') + ')' + meta;
        if (easing !== 'linear') return 'radial-gradient(circle, ' + visualStops.join(', ') + ')' + meta;
        const mid = parsed.weight !== 50 ? ', ' + parsed.weight + '%' : '';
        return 'radial-gradient(circle, ' + parsed.color1 + mid + ', ' + parsed.color2 + ')' + meta;
    }

    function closeMiniPalette() {
        if (miniPaletteCleanup) miniPaletteCleanup();
        miniPaletteCleanup = null;
        removeElementById('pcmc-mini-palette');
    }

    /** Small color popup for one gradient stop. Only plain color literals are accepted. */
    function openMiniPalette(e, stop, onUpdate) {
        closeMiniPalette();
        const core = ui();
        const pop = document.createElement('div');
        pop.id = 'pcmc-mini-palette';
        pop.className = 'pcmc-color-popup';
        pop.style.cssText = 'position:fixed; z-index:100200; padding:12px; display:flex; flex-direction:column; gap:12px; width:220px;';
        pop.style.left = Math.min(e.clientX, window.innerWidth - 240) + 'px';
        pop.style.top = (e.clientY + 15) + 'px';

        const row = document.createElement('div');
        row.style.cssText = 'display:flex; gap:6px;';
        const hexInput = document.createElement('input');
        hexInput.type = 'text'; hexInput.className = 'pcmc-input'; hexInput.value = stop.color;
        hexInput.style.flexGrow = '1'; hexInput.style.fontFamily = 'monospace';
        isolateKeys(hexInput);
        const colorInput = document.createElement('input');
        colorInput.type = 'color';
        colorInput.value = toHex6(stop.color) || '#000000';
        colorInput.style.cssText = 'width:24px; height:24px; padding:0; border:none; background:none; cursor:pointer; border-radius:4px;';

        const setColor = (value) => {
            const ok = isSafeColor(value);
            hexInput.style.outline = ok ? '' : '1px solid #f87171';
            if (!ok) return;
            stop.color = value.trim();
            const hex = toHex6(value) || (core ? core.resolveCssVarColorToHex(value) : null);
            if (hex) colorInput.value = hex;
            onUpdate();
        };
        hexInput.oninput = () => setColor(hexInput.value);
        colorInput.oninput = () => { hexInput.value = colorInput.value; setColor(colorInput.value); };
        row.append(hexInput, colorInput);
        pop.appendChild(row);

        const palette = document.createElement('div');
        palette.style.cssText = 'display:flex; flex-wrap:wrap; gap:4px;';
        ((core && core.colors) || []).filter(isSafeColor).forEach((c) => {
            const sq = document.createElement('div');
            sq.style.cssText = 'width:16px; height:16px; border-radius:3px; cursor:pointer; border:1px solid rgb(var(--neutral-600) / 0.5);';
            sq.style.backgroundColor = c;
            sq.onmousedown = (ev) => { ev.preventDefault(); ev.stopPropagation(); hexInput.value = c; setColor(c); };
            palette.appendChild(sq);
        });
        pop.appendChild(palette);
        document.body.appendChild(pop);

        const onOutside = (ev) => { if (!pop.contains(ev.target)) closeMiniPalette(); };
        const timer = setTimeout(() => document.addEventListener('mousedown', onOutside), 10);
        miniPaletteCleanup = () => { clearTimeout(timer); document.removeEventListener('mousedown', onOutside); };
    }

    /** Draggable stop handles over the linear gradient track. Dropping a stop on a neighbour deletes it. */
    function createGradientTrack(parsed, onChange) {
        const root = document.createElement('div');
        const trackWrap = document.createElement('div');
        trackWrap.style.cssText = 'position:relative; width:100%; height:20px; margin-top:15px; margin-bottom:15px;';
        const trackBg = document.createElement('div');
        trackBg.style.cssText = 'width:100%; height:100%; border-radius:4px; border:1px solid rgb(var(--neutral-600));';
        const handlesWrap = document.createElement('div');
        handlesWrap.style.cssText = 'position:absolute; top:-12px; left:0; width:100%; height:44px; pointer-events:none;';
        trackWrap.append(trackBg, handlesWrap);

        const addBtn = document.createElement('button');
        addBtn.className = 'pcmc-btn pcmc-btn-secondary';
        addBtn.style.cssText = 'width:100%; justify-content:center; margin-top:5px;';
        addBtn.innerHTML = ICONS.plus;
        addBtn.append(' ' + t('btn_add_color'));
        root.append(trackWrap, addBtn);

        const sortStops = () => parsed.stops.sort((a, b) => a.pos - b.pos);
        const removeStop = (stop) => {
            const idx = parsed.stops.indexOf(stop);
            if (idx !== -1 && parsed.stops.length > 2) parsed.stops.splice(idx, 1);
        };

        function createHandle(stop, index) {
            const h = document.createElement('div');
            h.style.cssText = 'position:absolute; top:-5px; width:16px; height:54px; margin-left:-8px; cursor:ew-resize; pointer-events:auto; display:flex; flex-direction:column; align-items:center; z-index:' + (10 + index) + ';';
            h.style.left = stop.pos + '%';

            const swatch = document.createElement('div');
            swatch.style.cssText = 'width:14px; height:14px; border:1px solid rgb(var(--neutral-100)); border-radius:50%; box-shadow:0 1px 3px rgba(0,0,0,0.8); flex-shrink:0; cursor:pointer;';
            swatch.style.background = stop.color;
            swatch.onmousedown = (e) => e.stopPropagation();
            swatch.onclick = (e) => openMiniPalette(e, stop, () => { render(); onChange(); });

            const grip = document.createElement('div');
            grip.style.cssText = 'width:4px; height:23px; background:rgb(var(--neutral-300)); border:1px solid rgb(var(--neutral-600)); border-top:none; border-radius:0 0 2px 2px; flex-shrink:0;';

            const delBtn = document.createElement('div');
            delBtn.innerHTML = ICONS.cross;
            delBtn.style.cssText = 'margin-top:2px; width:14px; height:14px; background:rgb(var(--neutral-600)); color:rgb(var(--neutral-200)); border-radius:50%; display:flex; align-items:center; justify-content:center; cursor:pointer; opacity:0; transition:opacity 0.15s; pointer-events:none; flex-shrink:0;';
            const svg = delBtn.querySelector('svg');
            if (svg) { svg.style.width = '10px'; svg.style.height = '10px'; }
            delBtn.onmousedown = (ev) => { ev.preventDefault(); ev.stopPropagation(); removeStop(stop); render(); onChange(); };

            h.onmouseenter = () => { if (parsed.stops.length > 2) { delBtn.style.opacity = '1'; delBtn.style.pointerEvents = 'auto'; } };
            h.onmouseleave = () => { delBtn.style.opacity = '0'; delBtn.style.pointerEvents = 'none'; };
            h.onmousedown = (e) => startDrag(e, h, stop);
            h.append(swatch, grip, delBtn);
            return h;
        }

        function startDrag(e, h, stop) {
            e.preventDefault(); e.stopPropagation();
            const startX = e.clientX, startPos = stop.pos, width = handlesWrap.offsetWidth || 1;
            let dragged = false;
            const onMove = (em) => {
                const dx = em.clientX - startX;
                if (Math.abs(dx) > 2) dragged = true;
                stop.pos = Math.max(0, Math.min(100, startPos + (dx / width) * 100));
                h.style.left = stop.pos + '%';
                onChange();
            };
            const onUp = () => {
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('mouseup', onUp);
                const collides = parsed.stops.some((s) => s !== stop && Math.abs(s.pos - stop.pos) < 3);
                if (dragged && collides) removeStop(stop);
                sortStops(); render(); onChange();
            };
            document.addEventListener('mousemove', onMove);
            document.addEventListener('mouseup', onUp);
        }

        function render() {
            handlesWrap.innerHTML = '';
            parsed.stops.forEach((stop, index) => handlesWrap.appendChild(createHandle(stop, index)));
            addBtn.style.display = parsed.stops.length >= MAX_GRADIENT_STOPS ? 'none' : 'flex';
        }

        addBtn.onclick = () => {
            if (parsed.stops.length >= MAX_GRADIENT_STOPS) return;
            parsed.stops.push({ color: '#ffffff', pos: 50 });
            sortStops(); render(); onChange();
        };
        render();
        return { element: root, trackBg: trackBg };
    }

    function createRadialControls(parsed, onChange) {
        const core = ui();
        const wrap = document.createElement('div');
        const weightRow = core.createInputRow({
            label: t('lbl_gradient_weight'), type: 'range', value: parsed.weight, step: 1, min: 0, max: 100,
            onChange: (val) => { parsed.weight = isNaN(val) ? 50 : val; onChange(); }
        });
        const picker = (labelKey, field) => core.createColorPicker({
            label: t(labelKey), color: parsed[field], hasGlass: false,
            onChange: (data) => { if (isSafeColor(data.color)) { parsed[field] = data.color; onChange(); } }
        });
        wrap.append(weightRow.wrapper, picker('lbl_gradient_color1', 'color1'), picker('lbl_gradient_color2', 'color2'));
        return { element: wrap, weightRow: weightRow };
    }

    function createWindowHeader(title, onClose) {
        const header = document.createElement('div');
        header.className = 'pcmc-window-header';
        const titleSpan = document.createElement('span');
        titleSpan.style.fontWeight = 'bold';
        titleSpan.textContent = title;
        const closeBtn = document.createElement('button');
        closeBtn.innerHTML = ICONS.cross;
        closeBtn.className = 'pcmc-icon-btn';
        closeBtn.onclick = onClose;
        header.append(titleSpan, closeBtn);
        return header;
    }

    function createFooter(onCancel, onSave) {
        const footer = document.createElement('div');
        footer.className = 'pcmc-window-footer';
        const btnCancel = document.createElement('button');
        btnCancel.textContent = t('btn_cancel'); btnCancel.className = 'pcmc-btn';
        btnCancel.onclick = onCancel;
        const btnSave = document.createElement('button');
        btnSave.textContent = t('btn_save'); btnSave.className = 'pcmc-btn pcmc-btn-primary';
        btnSave.onclick = onSave;
        footer.append(btnCancel, btnSave);
        return footer;
    }

    /** Linear/radial gradient editor for the viewport background; `onSave` gets the final CSS string. */
    function openGradientPopup(currentValue, onSave) {
        const core = ui();
        if (!core) return;
        removeElementById('theme-engine-gradient-popup');
        const parsed = parseGradient(currentValue);

        const popup = document.createElement('div');
        popup.id = 'theme-engine-gradient-popup';
        popup.className = 'pcmc-window';
        popup.style.cssText = 'position:fixed; top:200px; left:400px; width:300px; max-height:80vh; z-index:100080; display:flex; flex-direction:column;';
        const close = () => { closeMiniPalette(); popup.remove(); };
        const header = createWindowHeader(t('title_gradient_settings'), close);

        const content = document.createElement('div');
        content.className = 'pcmc-scroll-area';
        content.style.cssText = 'padding:12px; display:flex; flex-direction:column; gap:10px; overflow:visible;';
        const previewBox = document.createElement('div');
        previewBox.style.cssText = 'width:100%; height:80px; border-radius:6px; border:1px solid rgb(var(--neutral-600)); margin-bottom:4px;';

        let track = null;
        const updatePreview = () => {
            const css = cssBackground(generateGradientString(parsed));
            if (!css) return;
            previewBox.style.background = css;
            if (parsed.type === 'linear' && track) track.trackBg.style.background = css.replace(new RegExp(parsed.angle + 'deg'), 'to right');
        };

        track = createGradientTrack(parsed, updatePreview);
        track.element.style.display = parsed.type === 'linear' ? 'block' : 'none';
        const radial = createRadialControls(parsed, updatePreview);
        radial.element.style.display = parsed.type === 'radial' ? 'block' : 'none';
        radial.weightRow.wrapper.style.display = (parsed.easing || 'linear') === 'linear' ? 'flex' : 'none';

        const angleRow = core.createInputRow({
            label: t('lbl_gradient_angle'), type: 'number', value: parsed.angle, step: 1, min: 0, max: 360,
            onChange: (val) => { parsed.angle = isNaN(val) ? 180 : val; updatePreview(); }
        });
        if (parsed.type === 'radial') angleRow.wrapper.style.display = 'none';

        const typeRow = core.createSelectRow({
            label: t('lbl_gradient_type'),
            options: [{ value: 'linear', text: t('val_linear') }, { value: 'radial', text: t('val_radial') }],
            value: parsed.type,
            onChange: (val) => {
                parsed.type = val;
                angleRow.wrapper.style.display = val === 'radial' ? 'none' : 'flex';
                radial.element.style.display = val === 'radial' ? 'block' : 'none';
                track.element.style.display = val === 'linear' ? 'block' : 'none';
                updatePreview();
            }
        });
        const easingRow = core.createSelectRow({
            label: t('lbl_smoothing'),
            options: [
                { value: 'linear', text: t('val_smooth_linear') }, { value: 'quadratic', text: t('val_smooth_quad') },
                { value: 'cubic', text: t('val_smooth_cubic') }, { value: 'gaussian', text: t('val_smooth_gauss') }
            ],
            value: parsed.easing || 'linear',
            onChange: (val) => { parsed.easing = val; radial.weightRow.wrapper.style.display = val === 'linear' ? 'flex' : 'none'; updatePreview(); }
        });

        content.append(previewBox, typeRow.wrapper, angleRow.wrapper, easingRow.wrapper, track.element, radial.element);
        updatePreview();

        const footer = createFooter(close, () => { onSave(generateGradientString(parsed)); close(); });
        popup.append(header, content, footer);
        document.body.appendChild(popup);
        core.makeDraggable(popup, header);
        core.bringWindowToFront(popup);
    }

    // ---------- Theme editor ----------

    function updateEditorValues() {
        if (!mainPanelRef || !document.body.contains(mainPanelRef)) return;
        const th = state.activeTheme;
        const setPicker = (dataId, values) => {
            const el = mainPanelRef.querySelector('[data-id="' + dataId + '"]');
            if (el && el.updateValues) el.updateValues(values);
        };
        setPicker('viewport', { color: th.colors.viewport });
        PALETTE_GROUPS.forEach((group) => Object.keys(th.colors[group]).forEach((shade) => {
            const id = group + '-' + shade;
            setPicker(id, {
                color: th.colors[group][shade],
                isGlass: (th.glassEnabled && th.glassEnabled[id]) === true,
                opacity: (th.opacities && th.opacities[id] !== undefined) ? th.opacities[id] : 1,
                blur: (th.blurs && th.blurs[id] !== undefined) ? th.blurs[id] : 0
            });
        }));
        SCENE_COLOR_KEYS.forEach((k) => setPicker('extra-' + k, { color: th.colors[k] }));
        Object.keys(SIZE_LIMITS).forEach((k) => {
            const input = mainPanelRef.querySelector('[data-id="size-' + k + '"] input');
            if (input && th.sizes && th.sizes[k] !== undefined) input.value = th.sizes[k];
        });
    }

    function loadPreset(index) {
        const preset = state.presets[index];
        if (!preset) return;
        state.activeTheme = mergeThemes(DEFAULT_THEME, preset.data);
        saveSettings();
        applyTheme();
        flushHardWrite();
        updateEditorValues();
    }

    function duplicatePreset(index) {
        const source = state.presets[index];
        if (!source) return;
        const copy = clone(source);
        copy.name = uniquePresetName(source.name);
        copy.data._id = newPresetId();
        state.presets.push(copy);
        savePresets();
        renderManagerList();
    }

    function createNewPreset() {
        const name = uniquePresetName(t('lbl_new_preset'));
        const data = mergeThemes(DEFAULT_THEME, state.activeTheme);
        data._id = newPresetId();
        state.presets.push({ name: name, data: data });
        savePresets();
        renderManagerList();
    }

    /** Opens the editor for a preset; Cancel returns to the theme that was active before this call. */
    function editPresetAction(index) {
        if (document.getElementById('theme-engine-editor')) {
            if (ui()) ui().bringWindowToFront(mainPanelRef);
            return;
        }
        const before = clone(state.activeTheme);
        loadPreset(index);
        openEditorPanel(index, before);
    }

    /** Every editor change: store, restyle, and (for scene colors and sizes) queue a theme.json write. */
    function onThemeEdited(touchesConfig) {
        saveSettings();
        applyTheme();
        if (touchesConfig) scheduleHardWrite();
    }

    function createWarning(textKey) {
        const warn = document.createElement('div');
        warn.style.cssText = 'display:flex; align-items:center; gap:6px; font-size:10px; color:#fbbf24; margin-bottom:8px; font-style:italic; padding:0 5px;';
        const icon = document.createElement('span');
        icon.style.cssText = 'display:inline-flex; flex-shrink:0;';
        icon.innerHTML = ICONS.warn;
        const text = document.createElement('span');
        text.textContent = t(textKey);
        warn.append(icon, text);
        return warn;
    }

    function createNumberInput(label, value, step, onChange, dataId) {
        const wrapper = document.createElement('div');
        if (dataId) wrapper.dataset.id = dataId;
        wrapper.style.cssText = 'display:flex; align-items:center; justify-content:space-between; margin-bottom:6px; padding:2px 0; border-bottom:1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));';
        const labelSpan = document.createElement('span');
        labelSpan.textContent = label;
        labelSpan.style.cssText = 'font-size:12px; color:rgb(var(--neutral-400));';
        const input = document.createElement('input');
        input.type = 'number'; input.value = value; input.step = step || 0.1;
        input.className = 'pcmc-input';
        input.style.width = '60px';
        isolateKeys(input);
        input.addEventListener('input', () => {
            const n = parseFloat(input.value);
            if (isFinite(n)) onChange(n);
        });
        wrapper.append(labelSpan, input);
        return wrapper;
    }

    function glassPickerOptions(group, shade) {
        const th = state.activeTheme;
        const id = group + '-' + shade;
        return {
            label: t('shade_' + shade),
            color: th.colors[group][shade],
            hasGlass: true,
            isGlass: (th.glassEnabled && th.glassEnabled[id]) === true,
            opacity: (th.opacities && th.opacities[id] !== undefined) ? th.opacities[id] : 1,
            blur: (th.blurs && th.blurs[id] !== undefined) ? th.blurs[id] : 0,
            onChange: (data) => {
                th.colors[group][shade] = data.color;
                th.glassEnabled = th.glassEnabled || {};
                th.opacities = th.opacities || {};
                th.blurs = th.blurs || {};
                th.glassEnabled[id] = data.isGlass;
                th.opacities[id] = data.opacity;
                th.blurs[id] = data.blur;
                onThemeEdited(false);
            }
        };
    }

    /** "Auto Accent" picker: one color in, all ten accent shades out (the supporting color is left alone). */
    function buildAutoAccentRow() {
        const core = ui();
        const wrap = document.createElement('div');
        wrap.style.cssText = 'margin-bottom:8px; padding-bottom:6px; border-bottom:1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));';
        const accent = state.activeTheme.colors.accent;
        const picker = core.createColorPicker({
            label: t('lbl_auto_accent'),
            color: accent['500'] || accent['600'] || '#3b82f6',
            hasGlass: false,
            onChange: (data) => {
                const ramp = generateAccentRamp(data.color);
                if (!ramp) return;
                state.activeTheme.colors.accent = ramp;
                updateEditorValues();
                onThemeEdited(false);
            }
        });
        picker.dataset.id = 'accent-auto';
        const hint = document.createElement('div');
        hint.style.cssText = 'font-size:10px; color:rgb(var(--neutral-400)); padding:0 5px;';
        hint.textContent = t('tip_auto_accent');
        wrap.append(picker, hint);
        return wrap;
    }

    function buildPaletteSection(group, titleKey) {
        const core = ui();
        return core.createSpoiler(t(titleKey), (container) => {
            if (group === 'accent') container.appendChild(buildAutoAccentRow());
            Object.keys(state.activeTheme.colors[group]).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).forEach((shade) => {
                const picker = core.createColorPicker(glassPickerOptions(group, shade));
                picker.dataset.id = group + '-' + shade;
                container.appendChild(picker);
            });
        });
    }

    function buildViewportSection() {
        const core = ui();
        return core.createSpoiler(t('sec_viewport'), (container) => {
            const row = document.createElement('div');
            row.style.cssText = 'display:flex; gap:8px; align-items:center; width:100%;';
            const pickerWrap = document.createElement('div');
            pickerWrap.style.flexGrow = '1';
            const picker = core.createColorPicker({
                label: t('lbl_color'),
                color: state.activeTheme.colors.viewport || '#000000',
                hasGlass: false,
                onChange: (data) => { state.activeTheme.colors.viewport = data.color; onThemeEdited(false); }
            });
            picker.dataset.id = 'viewport';
            pickerWrap.appendChild(picker);

            const btnGradient = document.createElement('button');
            btnGradient.className = 'pcmc-icon-btn';
            btnGradient.style.cssText = 'flex-shrink:0; margin-bottom:6px;';
            btnGradient.title = t('btn_gradient');
            btnGradient.innerHTML = ICONS.gradient;
            btnGradient.onclick = () => openGradientPopup(state.activeTheme.colors.viewport, (css) => {
                state.activeTheme.colors.viewport = css;
                if (picker.updateValues) picker.updateValues({ color: css });
                onThemeEdited(false);
            });
            row.append(pickerWrap, btnGradient);
            container.appendChild(row);
        });
    }

    function buildSupportingSection() {
        const core = ui();
        return core.createSpoiler(t('lbl_supporting'), (container) => {
            const picker = core.createColorPicker({
                label: t('lbl_color'),
                color: state.activeTheme.colors.supporting || '#db2777',
                hasGlass: false,
                onChange: (data) => { state.activeTheme.colors.supporting = data.color; onThemeEdited(true); }
            });
            picker.dataset.id = 'extra-supporting';

            const btnComp = document.createElement('button');
            btnComp.className = 'pcmc-icon-btn';
            btnComp.innerHTML = ICONS.auto_comp || ICONS.repeat;
            btnComp.title = t('tip_auto_comp');
            btnComp.style.marginRight = '6px';
            btnComp.onclick = () => {
                const accent = state.activeTheme.colors.accent;
                const comp = getComplementaryHex(accent['600'] || accent['500'] || '#2563eb');
                state.activeTheme.colors.supporting = comp;
                if (picker.updateValues) picker.updateValues({ color: comp });
                onThemeEdited(true);
            };
            // The button sits left of the picker's HEX field and swatch.
            const rightWrap = picker.lastElementChild;
            if (rightWrap && rightWrap.tagName === 'DIV') rightWrap.insertBefore(btnComp, rightWrap.firstChild);
            else picker.insertBefore(btnComp, rightWrap);
            container.appendChild(picker);
        });
    }

    function buildWindowsSection() {
        return ui().createSpoiler(t('sec_windows'), (container) => {
            const mkInp = (labelKey, key, def, step) => {
                const sizes = state.activeTheme.sizes;
                container.appendChild(createNumberInput(t(labelKey), sizes[key] !== undefined ? sizes[key] : def, step, (v) => {
                    state.activeTheme.sizes[key] = v;
                    onThemeEdited(false);
                }, 'size-' + key));
            };
            mkInp('lbl_opacity', 'windowOpacity', 0.95, 0.05);
            mkInp('lbl_blur', 'windowBlur', 10, 1);
        });
    }

    function buildSceneSection() {
        const core = ui();
        return core.createSpoiler(t('sec_scene'), (container) => {
            container.appendChild(createWarning('warn_config'));
            [
                { k: 'grid', l: 'lbl_grid' }, { k: 'solidEdge', l: 'lbl_solid_edge' }, { k: 'solidEdgeOccluded', l: 'lbl_solid_edge_occ' },
                { k: 'sheetEdge', l: 'lbl_sheet_edge' }, { k: 'sheetEdgeOccluded', l: 'lbl_sheet_edge_occ' }
            ].forEach((item) => {
                const picker = core.createColorPicker({
                    label: t(item.l),
                    color: state.activeTheme.colors[item.k] || '#000000',
                    hasGlass: false,
                    onChange: (data) => { state.activeTheme.colors[item.k] = data.color; onThemeEdited(true); }
                });
                picker.dataset.id = 'extra-' + item.k;
                container.appendChild(picker);
            });
        });
    }

    function buildSizesSection() {
        return ui().createSpoiler(t('sec_sizes'), (container) => {
            if (!state.activeTheme.sizes) state.activeTheme.sizes = {};
            container.appendChild(createWarning('warn_restart'));
            const mkInp = (labelKey, key, def, step) => {
                const sizes = state.activeTheme.sizes;
                container.appendChild(createNumberInput(t(labelKey), sizes[key] !== undefined ? sizes[key] : def, step, (v) => {
                    state.activeTheme.sizes[key] = v;
                    onThemeEdited(true);
                }, 'size-' + key));
            };
            mkInp('lbl_std_space', 'standard', 10, 1);
            mkInp('lbl_sheet_edge_sz', 'sheet-edge', 1.5, 0.1);
            mkInp('lbl_curve_width', 'curve-segment', 2, 0.1);
            mkInp('lbl_cv_size', 'cv', 10, 1);
            mkInp('lbl_vertex_size', 'vertex', 15, 1);
        });
    }

    function onAdvancedToggle(enabled) {
        state.advancedMode = enabled;
        saveSettings();
        updateSettingsObserver();
        if (enabled) { flushHardWrite(); return; }
        if (restoreHardSettings()) notify(t('msg_adv_restore'), 'info');
    }

    function createSwitch(checked, onToggle) {
        const label = document.createElement('label');
        label.className = 'pcmc-switch';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = checked;
        const slider = document.createElement('span');
        slider.className = 'pcmc-switch-slider';
        input.onchange = () => onToggle(input.checked);
        label.append(input, slider);
        return label;
    }

    function buildAdvancedBlock() {
        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'margin-top: 20px; padding-top: 15px; border-top: 1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));';
        const header = document.createElement('div');
        header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;';
        const title = document.createElement('span');
        title.style.cssText = 'font-weight:bold; color:rgb(var(--neutral-300)); font-size:13px;';
        title.textContent = t('adv_mode');

        const content = document.createElement('div');
        content.style.display = state.advancedMode ? 'block' : 'none';
        content.append(buildSceneSection(), buildSizesSection());

        header.append(title, createSwitch(state.advancedMode, (on) => {
            content.style.display = on ? 'block' : 'none';
            onAdvancedToggle(on);
        }));
        wrapper.append(header, content);
        return wrapper;
    }

    function closeEditorPanel() {
        closeMiniPalette();
        removeElementById('theme-engine-gradient-popup');
        if (mainPanelRef) mainPanelRef.remove();
        mainPanelRef = null;
    }

    /**
     * Theme editor window. Edits apply live; Save stores them in the edited preset, Cancel and close return to
     * `themeBeforeEdit` (or the theme active when the window opened).
     */
    function openEditorPanel(editingIndex, themeBeforeEdit) {
        const core = ui();
        if (!core || document.getElementById('theme-engine-editor')) return;
        const originalTheme = mergeThemes(DEFAULT_THEME, themeBeforeEdit || state.activeTheme);
        const editingPreset = state.presets[editingIndex] || null;
        const editingId = editingPreset ? editingPreset.data._id : null;

        const panel = document.createElement('div');
        mainPanelRef = panel;
        panel.id = 'theme-engine-editor';
        panel.className = 'pcmc-window';
        panel.style.top = '150px'; panel.style.right = '100px'; panel.style.width = '360px'; panel.style.maxHeight = '85vh';

        const revert = () => {
            state.activeTheme = clone(originalTheme);
            saveSettings();
            applyTheme();
            if (state.advancedMode) flushHardWrite();
            closeEditorPanel();
            if (managerPanelRef) renderManagerList();
        };
        panel._pcmcRevert = revert;

        const header = createWindowHeader(editingPreset ? t('title_editing') + ' ' + editingPreset.name : t('title_editor'), revert);
        const pinBtn = document.createElement('button');
        pinBtn.className = 'pcmc-icon-btn'; pinBtn.innerHTML = ICONS.pin;
        pinBtn.onclick = () => { panel.classList.toggle('pcmc-pinned'); pinBtn.classList.toggle('active'); };
        header.insertBefore(pinBtn, header.lastElementChild);
        header.firstElementChild.style.flexGrow = '1';

        const scrollArea = document.createElement('div');
        scrollArea.id = 'theme-editor-scroll';
        scrollArea.className = 'pcmc-scroll-area';
        scrollArea.style.padding = '15px';
        scrollArea.append(
            buildViewportSection(), buildSupportingSection(),
            buildPaletteSection('neutral', 'sec_neutral'), buildPaletteSection('accent', 'sec_accent'),
            buildWindowsSection(), buildAdvancedBlock());

        const footer = createFooter(revert, () => {
            // The preset is found by id: the list may have changed while the editor was open.
            const index = state.presets.findIndex((p) => p.data._id === editingId);
            if (index !== -1) {
                state.presets[index].data = clone(state.activeTheme);
                state.presets[index].data._id = editingId;
                state.activeTheme._id = editingId;
                saveSettings();
                savePresets();
            }
            if (state.advancedMode) flushHardWrite();
            closeEditorPanel();
            if (managerPanelRef) renderManagerList();
        });

        panel.append(header, scrollArea, footer);
        document.body.appendChild(panel);
        core.makeDraggable(panel, header);
        core.bringWindowToFront(panel);
    }

    // ---------- Preset manager ----------

    const safeFileName = (name) => name.replace(/[\\/:*?"<>|\s]+/g, '_') || 'theme';

    function downloadPresetAsJson(preset) {
        const json = JSON.stringify({ colors: preset.data.colors, sizes: preset.data.sizes }, null, 4);
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = safeFileName(preset.name) + '.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function importTheme() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (evt) => {
                let data;
                try { data = JSON.parse(evt.target.result); } catch (err) { notify(t('err_json_parse') + err.message, 'error'); return; }
                if (!isPlainObject(data) || !isPlainObject(data.colors)) { notify(t('err_json'), 'error'); return; }
                const merged = mergeThemes(DEFAULT_THEME, data);
                merged._id = newPresetId();
                const name = uniquePresetName(t('lbl_imported') + ' ' + file.name.replace(/\.json$/i, ''));
                state.presets.push({ name: name, data: merged });
                savePresets();
                renderManagerList();
                notify(t('msg_imported'), 'success');
            };
            reader.readAsText(file);
        };
        input.click();
    }

    function createIconBtn(svgHTML, title, onClick, customColor) {
        const btn = document.createElement('button');
        btn.innerHTML = svgHTML;
        btn.title = title;
        btn.className = 'pcmc-icon-btn';
        if (customColor) btn.style.color = customColor;
        btn.onclick = onClick;
        return btn;
    }

    function onEngineToggle(enabled) {
        state.enabled = enabled;
        saveSettings();
        applyTheme();
        if (enabled) { flushHardWrite(); return; }
        if (!state.advancedMode) return;
        if (restoreHardSettings()) {
            confirmAction(t('msg_restore'), () => { if (api.reloadApp) api.reloadApp(); else location.reload(); });
        }
    }

    function closePresetManager() {
        // An open editor is cancelled, not left half-applied.
        if (mainPanelRef && typeof mainPanelRef._pcmcRevert === 'function') mainPanelRef._pcmcRevert();
        if (managerPanelRef) managerPanelRef.remove();
        managerPanelRef = null;
    }

    function ensureManagerStyles() {
        if (document.getElementById('theme-manager-custom-styles')) return;
        getStyleTag('theme-manager-custom-styles').textContent =
            '.pcmc-table tr.pcmc-active-row td { background-color: rgb(var(--accent-600-rgb) / 0.15) !important; }\n' +
            '.pcmc-table tr.pcmc-active-row:hover td { background-color: rgb(var(--accent-500-rgb) / 0.25) !important; }';
    }

    function createManagerHeader(win) {
        const header = document.createElement('div');
        header.className = 'pcmc-window-header';
        const titleGroup = document.createElement('div');
        titleGroup.style.cssText = 'display:flex; align-items:center; gap:15px; width: 100%;';
        const title = document.createElement('span');
        title.style.cssText = 'font-weight:bold; font-size:16px;';
        title.textContent = t('title_manager');
        const toggleWrap = document.createElement('div');
        toggleWrap.style.cssText = 'display:flex; align-items:center; gap:10px; margin-left:auto;';
        toggleWrap.appendChild(createSwitch(state.enabled, onEngineToggle));
        titleGroup.append(title, toggleWrap);

        const controls = document.createElement('div');
        controls.style.cssText = 'display:flex; align-items:center; gap:5px; margin-left: 20px;';
        const pinBtn = document.createElement('button');
        pinBtn.className = 'pcmc-icon-btn'; pinBtn.innerHTML = ICONS.pin;
        pinBtn.onclick = () => { win.classList.toggle('pcmc-pinned'); pinBtn.classList.toggle('active'); };
        const close = document.createElement('button');
        close.innerHTML = ICONS.cross; close.className = 'pcmc-icon-btn';
        close.onclick = closePresetManager;
        controls.append(pinBtn, close);
        header.append(titleGroup, controls);
        return header;
    }

    function createManagerFooter() {
        const footer = document.createElement('div');
        footer.className = 'pcmc-window-footer';
        footer.style.justifyContent = 'flex-start';
        const impBtn = document.createElement('button');
        impBtn.textContent = t('btn_import');
        impBtn.className = 'pcmc-btn';
        impBtn.onclick = importTheme;
        const addBtn = document.createElement('button');
        addBtn.innerHTML = ICONS.plus;
        addBtn.append(' ' + t('btn_new'));
        addBtn.className = 'pcmc-btn pcmc-btn-primary';
        addBtn.style.marginLeft = 'auto';
        addBtn.onclick = createNewPreset;
        footer.append(impBtn, addBtn);
        return footer;
    }

    function openPresetManager() {
        const core = ui();
        if (!core || document.getElementById('theme-manager-window')) return;
        ensureManagerStyles();
        const win = document.createElement('div');
        win.id = 'theme-manager-window';
        win.className = 'pcmc-window';
        win.style.width = '600px'; win.style.height = '550px'; win.style.top = '20%'; win.style.left = '30%';
        managerPanelRef = win;

        const header = createManagerHeader(win);
        const content = document.createElement('div');
        content.id = 'theme-manager-list';
        content.className = 'pcmc-scroll-area';
        content.style.padding = '10px';
        win.append(header, content, createManagerFooter());
        document.body.appendChild(win);
        core.bringWindowToFront(win);
        core.makeDraggable(win, header);
        renderManagerList();
    }

    function createRenameEditor(preset, index) {
        const editDiv = document.createElement('div');
        editDiv.style.display = 'flex'; editDiv.style.gap = '5px';
        const input = document.createElement('input');
        input.type = 'text'; input.value = preset.name;
        input.className = 'pcmc-input'; input.style.flexGrow = '1';
        isolateKeys(input);
        const finish = () => { state.editingPresetIndex = -1; renderManagerList(); };
        const btnOk = createIconBtn(ICONS.check, '', () => {
            const name = input.value.trim();
            if (name) {
                state.presets[index].name = uniquePresetName(name, index);
                savePresets();
            }
            finish();
        });
        btnOk.classList.add('active');
        const btnCancel = createIconBtn(ICONS.cross, '', finish, '#f87171');
        editDiv.append(input, btnOk, btnCancel);
        setTimeout(() => input.focus(), 0);
        return editDiv;
    }

    function createNameCell(preset, index, isActive) {
        const td = document.createElement('td');
        td.style.padding = '10px';
        if (isActive) td.style.boxShadow = 'inset 3px 0 0 rgb(var(--accent-500))';
        if (state.editingPresetIndex === index) {
            td.appendChild(createRenameEditor(preset, index));
            return td;
        }
        const nameSpan = document.createElement('span');
        nameSpan.textContent = preset.name;
        nameSpan.title = t('tip_rename');
        nameSpan.style.cursor = 'text';
        nameSpan.ondblclick = (e) => { e.stopPropagation(); state.editingPresetIndex = index; renderManagerList(); };
        td.appendChild(nameSpan);
        return td;
    }

    function createPreviewCell(preset) {
        const td = document.createElement('td');
        td.style.padding = '10px';
        const row = document.createElement('div');
        row.style.display = 'flex'; row.style.gap = '4px';
        const colors = preset.data.colors;
        [cssBackground(colors.viewport), toHex6(colors.neutral['800']), toHex6(colors.accent['600'])].forEach((c) => {
            const box = document.createElement('div');
            box.style.cssText = 'width:16px; height:16px; border-radius:3px; border:1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1));';
            box.style.background = c || '#000000';
            row.appendChild(box);
        });
        td.appendChild(row);
        return td;
    }

    function deletePreset(preset) {
        confirmAction(t('msg_del_confirm').replace('{name}', preset.name), () => {
            const index = state.presets.indexOf(preset);
            if (index === -1) return;
            state.presets.splice(index, 1);
            state.editingPresetIndex = -1;
            savePresets();
            renderManagerList();
        });
    }

    function createActionsCell(preset, index, isActive) {
        const td = document.createElement('td');
        td.style.padding = '10px';
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex; justify-content:flex-end; align-items:center; gap:8px;';
        const color = isActive ? 'rgb(var(--accent-500))' : '';
        const action = (fn) => (e) => { e.stopPropagation(); fn(); };
        wrap.append(
            createIconBtn(isActive ? ICONS.check : ICONS.play, isActive ? t('lbl_active_theme') : t('tip_apply'),
                action(() => { if (!isActive) { loadPreset(index); renderManagerList(); } }), color),
            createIconBtn(ICONS.edit, t('tip_edit'), action(() => editPresetAction(index)), color),
            createIconBtn(ICONS.copy, t('tip_duplicate'), action(() => duplicatePreset(index)), color),
            createIconBtn(ICONS.export, t('tip_export'), action(() => downloadPresetAsJson(preset)), color),
            createIconBtn(ICONS.trash, t('tip_delete'), action(() => deletePreset(preset)), '#f87171'));
        td.appendChild(wrap);
        return td;
    }

    function createPresetRow(preset, index) {
        const isActive = !!preset.data._id && preset.data._id === state.activeTheme._id;
        const tr = document.createElement('tr');
        if (isActive) tr.classList.add('pcmc-active-row');
        tr.style.cursor = 'pointer';
        tr.ondblclick = () => { if (!isActive) { loadPreset(index); renderManagerList(); } };
        tr.append(createNameCell(preset, index, isActive), createPreviewCell(preset), createActionsCell(preset, index, isActive));
        return tr;
    }

    function renderManagerList() {
        const container = document.getElementById('theme-manager-list');
        if (!container) return;
        container.innerHTML = '';
        const table = document.createElement('table');
        table.className = 'pcmc-table';
        const head = document.createElement('tr');
        [['col_name', ''], ['col_preview', ''], ['col_actions', 'right']].forEach((col) => {
            const th = document.createElement('th');
            th.style.padding = '10px';
            if (col[1]) th.style.textAlign = col[1];
            th.textContent = t(col[0]);
            head.appendChild(th);
        });
        table.appendChild(head);
        state.presets.forEach((preset, index) => table.appendChild(createPresetRow(preset, index)));
        container.appendChild(table);
    }

    function injectButton() {
        if (document.getElementById('theme-engine-button')) return;
        const btn = document.createElement('button');
        btn.id = 'theme-engine-button';
        btn.title = t('btn_theme_engine');
        btn.innerHTML = ICONS.theme_engine;
        // The top bar button uses a larger icon mask than the windows.
        const mask = btn.querySelector('.pcmc-icon-mask');
        if (mask) { mask.style.width = '18px'; mask.style.height = '18px'; }
        btn.onclick = openPresetManager;
        document.body.appendChild(btn);
    }

    // ---------- Lifecycle ----------

    /** Stops observers and timers and removes this mod's windows and button (used before a reload of the mod). */
    function destroy() {
        if (hardWriteTimer) flushHardWrite();
        stopSettingsObserver();
        closeMiniPalette();
        WINDOW_IDS.forEach(removeElementById);
        removeElementById('theme-engine-button');
        mainPanelRef = null;
        managerPanelRef = null;
        if (window[INSTANCE_KEY] && window[INSTANCE_KEY].destroy === destroy) delete window[INSTANCE_KEY];
    }

    function init() {
        loadTranslations();
        initIcons();
        try { loadData(); } catch (e) { logError('Loading theme data failed, built-in theme used:', e); }
        applyTheme();
        const core = ui();
        if (!core) {
            console.error(LOG_PREFIX, '_PCMC_Core (PCMC_UI) not found: the saved theme is applied, the theme manager is unavailable.');
        } else {
            injectButton();
            if (typeof core.injectColorPalette === 'function') core.injectColorPalette();
        }
        logInfo('v' + VERSION + ' loaded.');
    }

    window[INSTANCE_KEY] = { version: VERSION, destroy: destroy };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
