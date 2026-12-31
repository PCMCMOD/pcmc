(function() {
    /**
     * AI subsystem lives in #ai/ai_clients.js, #ai/ai_mask.js, and #ai/ai_panel.js.
     * @data-map DualViewportMod Storage Architecture
     * - Storage: Mods_data/Storage/DualViewportMod_presets.json (effect pipeline presets; cache files referenced as "pcmc-cache:<path>")
     * - Cache:   Mods_data/Cache/DualViewport/overlay_*.<ext>, vector_*.svg (cached overlay images & generated vectors)
     * - LocalStorage (Personal/Sensitive):
     *   - 'dual_viewport_prompts_history' (personal AI prompt history)
     *   - 'gemini_api_key', 'gemini_base_url' (Google Gemini API credentials)
     * - LocalStorage (UI Preference):
     *   - 'dual_viewport_gemini_budget' (local Gemini spend counter & optional user budget limit)
 */
    'use strict';

    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';

    console.log('%c[PCMC] %c[DualViewport] Script loading...', 'color: #f59e0b; font-weight: bold;', 'color: white;');

    const MOD_ID = 'DualViewportMod';
    if (window[MOD_ID]) {
        console.log('%c[PCMC] %c[DualViewport] Script already loaded, skipping.', 'color: #f59e0b; font-weight: bold;', 'color: white;');
        return;
    }
    window[MOD_ID] = true;

    // Inject global styles to ensure notifications display on top of overlay and icons are scaled nicely
    const notificationStyle = document.createElement('style');
    notificationStyle.textContent = `
        .pcmc-toast-container, #pcmc-toast-container, .pcmc-notification, .pcmc-toast {
            z-index: 999999 !important;
        }
        /* Enlarge control buttons and active layers icons */
        .pcmc-dual-ui-wrapper .pcmc-icon-btn svg, .pcmc-dual-ui-wrapper .pcmc-btn svg, .pcmc-dual-ui-wrapper .pcmc-icon-mask {
            width: 21px !important;
            height: 21px !important;
        }
        /* Make eye icon larger visually because of its flat horizontal design */
        .pcmc-dual-ui-wrapper .vis-btn svg, .pcmc-dual-ui-wrapper .vis-btn .pcmc-icon-mask {
            transform: scale(1.3) !important;
        }
        /* Active stack and library item icons */
        .pcmc-dual-ui-wrapper .pcmc-scroll-area svg, .pcmc-dual-ui-wrapper .pcmc-scroll-area .pcmc-icon-mask {
            width: 20px !important;
            height: 20px !important;
            vertical-align: middle;
        }
        
        /* Add/Remove Layer buttons — neutral, no custom color */
        /* Custom Accent Colors for Fit and Ghost buttons */
        .fit-btn.active {
            background: rgb(var(--accent-600)) !important;
            border-color: rgb(var(--accent-600)) !important;
            color: #fff !important;
        }
        .fit-btn:hover {
            background: rgb(var(--accent-600) / 0.8) !important;
        }
        .ghost-btn.active {
            background: rgb(var(--accent-500)) !important;
            border-color: rgb(var(--accent-500)) !important;
            color: #fff !important;
        }
        .ghost-btn:hover {
            background: rgb(var(--accent-500) / 0.8) !important;
        }
    `;
    document.head.appendChild(notificationStyle);

    // --- I18N (EN defaults; EN/RU loaded from DualViewportMod_lang.json) ---
    let langData = {
        "msg_startup": "Hover over any object to start the duplicated stream",
        "col_vis": "Vis", "col_num": "#", "col_pause": "Pause", "col_zoom": "Zoom / Pan",
        "col_bg": "Background", "col_bright": "Brightness", "col_contrast": "Contrast",
        "col_sat": "Saturation", "col_tint": "Tint", "col_blend": "Blend Mode",
        "col_op": "Op", "col_clip": "Clip", "col_fx": "FX", "col_ai": "AI", "col_inv": "Inv",
        "tip_vis": "Toggle Visibility", "tip_pause": "Pause Layer", "tip_zoom_out": "Zoom Out",
        "tip_zoom_reset": "Reset Zoom", "tip_zoom_in": "Zoom In", "tip_bg_color": "Background Color",
        "tip_bg_op": "Background Opacity", "tip_tint_color": "Tint Color", "tip_layer_op": "Layer Opacity",
        "tip_clip": "Clip Mask Mode", "tip_fx": "Effect Pipeline", "tip_ai": "AI Generation (Reve / Gemini)",
        "tip_invert": "Invert Colors", "tip_layer_ctrl": "Toggle Layer Controls", "tip_link": "Global Transform",
        "tip_depth": "Toggle Z-Index (Overlay/Underlay) + Auto Fit", "tip_fit": "Fit to Canvas",
        "tip_ghost": "Ghost Mode", "tip_pip": "Pop out", "tip_close": "Close", "tip_main_btn": "PIP Viewport",
        "tip_screenshot": "Save screenshot (PNG)", "lbl_screenshot": "Save shot",
        "lbl_add_layer": "Add layer", "lbl_del_layer": "Del layer",
        "tip_add_layer": "Add layer (max {max})", "tip_max_layers": "Maximum {max} layers", "tip_del_layer": "Delete last layer",
        "ai_ph_key": "Paste Reve API Key here...", "ai_ph_gemini_key": "Paste Gemini API Key...",
        "ai_engine": "Engine:", "ai_mode_edit": "MODE: EDIT", "ai_mode_remix": "MODE: REMIX",
        "ai_upload": "Upload Reference", "ai_change": "Change Image 2", "ai_loading": "Loading...",
        "ai_ph_edit": "Edit Instruction: e.g. \"Remove people in background\"",
        "ai_ph_remix": "Prompt: \"Style <img>0</img> like <img>1</img>\" (0=Viewport, 1=Upload)",
        "ai_asp_orig": "Aspect: Original", "ai_asp_auto": "Aspect: Auto", "ai_mod_lat": "Model: Latest", "ai_mod_fast": "Model: Fast",
        "ai_up_off": "Upscale: Off", "ai_qual": "Qual:", "ai_rmbg": "Rm BG", "ai_fitimg": "Fit 512px",
        "ai_preset": "Preset:", "ai_preset_none": "No preset", "ai_est_cost": "Est. cost:",
        "ai_credits": "credits", "ai_credits_warn_high": "High quality uses more credits.", "ai_gen": "GENERATE",
        "ai_model_nb3": "Nano Banana 3 [Flagship / PNG / Mask / 8K]",
        "ai_model_nb21": "Nano Banana 2.1 [Fast Workhorse]",
        "ai_model_nano2": "Nano Banana 2 (Flash) [Low cost / Balanced]",
        "ai_model_nanolite": "Nano Banana 2 Lite (Flash Lite) [Low cost / Fast]",
        "ai_model_nanopro": "Nano Banana Pro (Pro) [High cost / Slow]",
        "ai_model_nano": "Nano Banana (2.5 Flash) [Low cost / Balanced]",
        "ai_nb3_task_standard": "Task: Standard (Edit / Remix)",
        "ai_nb3_task_mask": "Task: Hard Mask (Paint / Crop)",
        "ai_nb3_task_upscale": "Task: Upscale (1K-8K)",
        "ai_nb3_task_layers": "Task: Split Layers (PNG)",
        "ai_nb3_task_svg": "Task: Vector SVG",
        "ai_nb3_bg_auto": "BG: Auto",
        "ai_nb3_bg_opaque": "BG: Opaque",
        "ai_nb3_bg_transparent": "BG: Transparent PNG",
        "ai_nb3_est_title": "Nano Banana 3",
        "ai_nb3_warn_8k": "8K output costs ~$0.34 per image.",
        "ai_nb3_mask_hint": "Uses active Paint or Crop Mask layer.",
        "ai_nb3_mask_missing": "Add and enable a Paint or Crop Mask effect first.",
        "ai_nb3_mask_empty": "Active Paint or Crop Mask layer is empty. Draw a mask first.",
        "ai_nb3_layers_added": "Added {count} layers",
        "ai_nb3_svg_ready": "SVG ready",
        "ai_size": "Size:", "ai_thinking": "Thinking:", "ai_think_minimal": "Low", "ai_think_high": "High",
        "ai_gemini_info": "Google Gemini API (Nano-Banana)",
        "ai_save": "SAVE", "ai_save_svg": "SAVE SVG", "ai_proc": "Processing...", "ai_err_key": "Please enter a Reve API Key.",
        "ai_err_gemini_key": "Please enter a Gemini API Key.",
        "ai_ph_gemini_proxy": "Proxy / Base URL (e.g. https://proxy-domain/v1beta)...",
        "ai_err_ren": "Renderer must be active to capture image.", "ai_err_reve": "Reve Error: ", "ai_err_gemini": "Gemini Error: ",
        "ai_err_gemini_conn": "[Gemini Connection Closed] Could not connect to Google AI API (ERR_CONNECTION_CLOSED / Failed to fetch). Possible causes: regional restriction or missing VPN/proxy. Set a Proxy URL in mod settings or enable VPN.",
        "ai_status_done": "Generation completed", "ai_status_cancelled": "Generation cancelled",
        "ai_status_cancelled_user": "Generation cancelled by user", "ai_status_error": "Error: {msg}",
        "ai_img_load": "Image loaded: ", "ai_img_fail": "Failed to load image",
        "ai_history_empty": "History is empty", "ai_history_header": "Prompt History",
        "ai_history_append": "Append to current prompt", "ai_history_delete": "Delete",
        "fx_active": "Active Effects", "fx_none": "No Effects", "fx_sel": "Select Effect",
        "fx_search": "Search effects...", "fx_search_none": "Nothing found",
        "fx_load_cube": "Load .CUBE", "fx_load_img": "Load Image", "fx_enable": "Enable/Disable Renderer",
        "fx_paint_start": "Paint", "fx_paint_stop": "Stop Drawing", "fx_paint_clear": "Clear Canvas",
        "fx_mask_start": "Edit Mask", "fx_mask_stop": "Stop Masking", "fx_mask_clear": "Clear Mask",
        "presets_empty": "No saved presets",
        "presets_added_top": "Preset \"{name}\" added on top.", "presets_added_bottom": "Preset \"{name}\" added on bottom.",
        "presets_del_title": "Delete Preset", "presets_del_confirm": "Delete preset \"{name}\"?",
        "presets_deleted": "Preset \"{name}\" deleted.", "presets_none_active": "No active effects to save.",
        "presets_save_title": "Save Effects Preset", "presets_save_placeholder": "Preset name...",
        "presets_saved": "Preset \"{name}\" saved.",
        "shot_failed": "Failed to capture screenshot", "shot_saved": "Screenshot saved", "shot_error": "Screenshot save error: {msg}",
        "lbl_res": "RES:", "lbl_fps": "FPS:", "lbl_drop": "DROP:",
        "btn_gradient": "Gradient...", "title_gradient_settings": "Gradient Settings",
        "lbl_gradient_type": "Type", "lbl_gradient_angle": "Angle (deg)",
        "lbl_gradient_color1": "Color 1", "lbl_gradient_color2": "Color 2", "lbl_gradient_weight": "Position"
    };
    const t = (k) => langData[k] || k;
    const tf = (k, vars = {}) => t(k).replace(/\{(\w+)\}/g, (_, name) => (vars[name] !== undefined ? String(vars[name]) : `{${name}}`));

    /** Reads Plasticity locale from ~/.plasticity/config/v2/settings.json when available. */
    function readPlasticityLocale(api) {
        try {
            const home = api?.process?.env?.USERPROFILE || api?.process?.env?.HOME || '';
            if (!home || !api.fs || !api.path) return '';
            const cfgPath = api.path.join(home, '.plasticity', 'config', 'v2', 'settings.json');
            if (!api.fs.existsSync(cfgPath)) return '';
            const raw = api.fs.readFileSync(cfgPath, 'utf-8');
            const m = raw.match(/["']?locale["']?\s*:\s*["']([a-zA-Z]{2})(?:[-_][a-zA-Z0-9]+)?["']/);
            return m ? m[1].toLowerCase() : '';
        } catch (e) { return ''; }
    }

    /** Detects UI language code (Plasticity settings -> pls_boot_lang -> navigator). */
    function detectUiLanguage(api) {
        const raw = readPlasticityLocale(api)
            || (typeof localStorage !== 'undefined' ? localStorage.getItem('pls_boot_lang') : '')
            || (typeof navigator !== 'undefined' ? navigator.language : 'en')
            || 'en';
        const code = String(raw).split(/[-_]/)[0].toLowerCase();
        return /^[a-z]{2}$/.test(code) ? code : 'en';
    }

    /** Loads EN/RU translations from DualViewportMod_lang.json matching current UI language. */
    function loadTranslations() {
        try {
            const api = window.__plasticity_mods_api;
            if (!api) return;
            const baseDir = (typeof __dirname !== 'undefined' && __dirname) ? __dirname : (api.env && api.env.mods);
            if (!baseDir) return;
            const p = api.path.join(baseDir, 'DualViewportMod_lang.json');
            if (!api.fs.existsSync(p)) return;
            const parsed = JSON.parse(api.fs.readFileSync(p, 'utf-8'));
            const lang = detectUiLanguage(api);
            if (parsed && typeof parsed.en === 'object') {
                Object.assign(langData, parsed.en);
                if (lang !== 'en' && parsed[lang] && typeof parsed[lang] === 'object') {
                    Object.assign(langData, parsed[lang]);
                }
            } else if (parsed && typeof parsed === 'object') {
                Object.assign(langData, parsed);
            }
        } catch (e) { console.error('[DualViewport] I18N Error:', e); }
    }
    loadTranslations();

    // Global constants
    const MAX_LUT_SIZE = 128;
    // Uniforms set by the renderer itself (samplers, resolution, time, orientation flags).
    // Effect definitions may list them as hidden params, but they must never be re-set from params.
    const COMMON_UNIFORMS = ['u_image', 'u_lut', 'u_overlay', 'u_asciiAtlas', 'u_originalVideo', 'u_resolution', 'u_time', 'u_flipHistory', 'u_srcIsVideo', 'u_gradientTex'];
    const TINT_MODES = ['normal', 'multiply', 'overlay', 'screen', 'plus-lighter', 'plus-darker', 'soft-light', 'hard-light', 'color-dodge', 'color-burn', 'darken', 'lighten', 'difference', 'exclusion', 'hue', 'saturation', 'luminosity', 'color'];

    // --- MODULAR AI SUBSYSTEM (#ai/ai_clients.js & #ai/ai_panel.js) ---
    /** Loads the modular AI clients and UI panel from the #ai/ runtime subfolder. */
    function loadAiModules() {
        try {
            const api = window.__plasticity_mods_api;
            const req = (api && typeof api.require === 'function') ? api.require : (typeof require === 'function' ? require : null);
            const pathMod = api && api.path;
            if (!req || !pathMod || !modDir) return { aiClientsMod: null, aiPanelMod: null };
            const aiDir = pathMod.join(modDir, '#ai');
            const clientsPath = pathMod.join(aiDir, 'ai_clients.js');
            const maskPath = pathMod.join(aiDir, 'ai_mask.js');
            const panelPath = pathMod.join(aiDir, 'ai_panel.js');
            if (!api.fs.existsSync(clientsPath) || !api.fs.existsSync(maskPath) || !api.fs.existsSync(panelPath)) {
                console.warn('[DualViewport] #ai modules not found in', aiDir);
                return { aiClientsMod: null, aiPanelMod: null };
            }
            return {
                aiClientsMod: req(clientsPath),
                aiPanelMod: req(panelPath),
            };
        } catch (e) {
            console.error('[DualViewport] Failed to load #ai modules:', e);
            return { aiClientsMod: null, aiPanelMod: null };
        }
    }
    const { aiClientsMod, aiPanelMod } = loadAiModules();

    // --- COLOR PICKER CLOSING FIX ---
    // Registered only while the viewport window is open (see toggleViewport / closeViewport),
    // so clicks in Plasticity are not inspected when the mod is idle.
    const closeColorPopupsOnOutsideClick = (e) => {
        const popups = document.querySelectorAll('.pcmc-color-popup');
        if (popups.length === 0) return;
        
        popups.forEach(pop => {
            if (pop.contains(e.target)) return;
            
            // Check if we clicked on the trigger of this color picker
            let isTrigger = false;
            let cur = e.target;
            while (cur && cur !== document.body) {
                if (cur.style && (cur.style.cursor === 'pointer' || cur.style.cssText.includes('cursor:pointer') || cur.style.cssText.includes('cursor: pointer'))) {
                    if (cur.querySelector('div[style*="width:20px"]') || cur.querySelector('div[style*="width: 20px"]')) {
                        isTrigger = true;
                        break;
                    }
                }
                cur = cur.parentElement;
            }
            
            if (!isTrigger) {
                pop.remove();
            }
        });
    };

    // --- GRADIENT POPUP EDITOR ---
    const openGradientPopup = (currentValue, onSave) => {
        const existing = document.getElementById('pcmc-fx-gradient-popup');
        if (existing) existing.remove();
        
        let stops = [];
        const reg = /(rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}|[a-zA-Z]+)\s+([0-9.]+)%/g;
        let m;
        while(m = reg.exec(currentValue)) {
            stops.push({ color: m[1], pos: parseFloat(m[2]) });
        }
        if (stops.length === 0) {
            stops = [{ color: '#000000', pos: 0 }, { color: '#ffffff', pos: 100 }];
        }
        
        const popup = document.createElement('div');
        popup.id = 'pcmc-fx-gradient-popup';
        popup.className = 'pcmc-window';
        Object.assign(popup.style, {
            position: 'fixed', top: '15%', left: 'calc(50% - 160px)', width: '320px',
            maxHeight: '80vh', zIndex: '100100', display: 'flex', flexDirection: 'column',
            boxShadow: '0 10px 25px rgba(0,0,0,0.5)', border: '1px solid #444',
            background: 'rgb(var(--neutral-800))', borderRadius: '6px'
        });
        
        const header = document.createElement('div');
        header.className = 'pcmc-window-header';
        Object.assign(header.style, {
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '8px 12px', borderBottom: '1px solid #333', background: 'rgb(var(--neutral-700))',
            borderTopLeftRadius: '6px', borderTopRightRadius: '6px', cursor: 'move'
        });
        header.innerHTML = `<span style="font-weight:bold; font-size:11px; color:#fff;">Gradient Map Editor</span>`;
        
        const closeBtn = document.createElement('button');
        closeBtn.innerHTML = renderSvgIcon('close', 12);
        closeBtn.className = 'pcmc-icon-btn';
        Object.assign(closeBtn.style, { background: 'none', border: 'none', color: '#aaa', cursor: 'pointer', display: 'inline-flex', alignItems: 'center' });
        closeBtn.onclick = () => popup.remove();
        header.appendChild(closeBtn);
        popup.appendChild(header);
        
        const content = document.createElement('div');
        content.className = 'pcmc-scroll-area';
        Object.assign(content.style, { padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto', flex: '1' });
        popup.appendChild(content);
        
        const preview = document.createElement('div');
        Object.assign(preview.style, { width: '100%', height: '36px', borderRadius: '4px', border: '1px solid #555', marginBottom: '4px' });
        content.appendChild(preview);
        
        const updatePreview = () => {
            stops.sort((a, b) => a.pos - b.pos);
            const css = 'linear-gradient(to right, ' + stops.map(s => s.color + ' ' + Math.round(s.pos) + '%').join(', ') + ')';
            preview.style.background = css;
        };
        
        const presetsTitle = document.createElement('div');
        presetsTitle.textContent = t('ai_preset');
        presetsTitle.style.fontSize = '10px';
        presetsTitle.style.color = '#888';
        content.appendChild(presetsTitle);
        
        const presetsRow = document.createElement('div');
        Object.assign(presetsRow.style, { display: 'flex', gap: '4px', flexWrap: 'wrap', marginBottom: '4px' });
        
        const presetsList = [
            { name: 'Greyscale', stops: [{color:'#000000', pos:0}, {color:'#ffffff', pos:100}] },
            { name: 'Fire', stops: [{color:'#000000', pos:0}, {color:'#e60000', pos:25}, {color:'#ff7700', pos:55}, {color:'#ffdd00', pos:85}, {color:'#ffffff', pos:100}] },
            { name: 'Rainbow', stops: [{color:'#ff0000', pos:0}, {color:'#ffaa00', pos:17}, {color:'#aaff00', pos:33}, {color:'#00ffaa', pos:50}, {color:'#00aaff', pos:67}, {color:'#aa00ff', pos:83}, {color:'#ff00aa', pos:100}] },
            { name: 'Sunset', stops: [{color:'#0f172a', pos:0}, {color:'#701a75', pos:35}, {color:'#be123c', pos:65}, {color:'#f59e0b', pos:100}] },
            { name: 'Forest', stops: [{color:'#022c22', pos:0}, {color:'#065f46', pos:40}, {color:'#059669', pos:70}, {color:'#34d399', pos:100}] },
            { name: 'Cool', stops: [{color:'#06b6d4', pos:0}, {color:'#3b82f6', pos:50}, {color:'#d946ef', pos:100}] }
        ];
        
        presetsList.forEach(p => {
            const pBtn = document.createElement('button');
            pBtn.className = 'pcmc-btn pcmc-btn-secondary pcmc-btn-sm';
            Object.assign(pBtn.style, { padding: '2px 6px', fontSize: '10px', display: 'inline-flex', alignItems: 'center', gap: '4px' });
            const swatch = document.createElement('span');
            Object.assign(swatch.style, {
                width: '12px', height: '8px', borderRadius: '2px', border: '1px solid rgba(255,255,255,0.25)', flexShrink: '0',
                background: 'linear-gradient(to right, ' + p.stops.map(s => `${s.color} ${s.pos}%`).join(', ') + ')'
            });
            const lbl = document.createElement('span');
            lbl.textContent = p.name;
            pBtn.append(swatch, lbl);
            pBtn.onclick = () => {
                stops = JSON.parse(JSON.stringify(p.stops));
                updatePreview();
                renderStops();
            };
            presetsRow.appendChild(pBtn);
        });
        content.appendChild(presetsRow);
        const utilityRow = document.createElement('div');
        Object.assign(utilityRow.style, { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px', marginBottom: '2px' });
        
        const stopsTitle = document.createElement('div');
        stopsTitle.textContent = 'Color Stops:';
        stopsTitle.style.fontSize = '10px';
        stopsTitle.style.color = '#888';
        
        const reverseBtn = document.createElement('button');
        reverseBtn.className = 'pcmc-btn pcmc-btn-secondary pcmc-btn-sm';
        reverseBtn.innerHTML = '⇄ Reverse';
        Object.assign(reverseBtn.style, { padding: '2px 8px', fontSize: '9px', cursor: 'pointer' });
        reverseBtn.onclick = () => {
            const colors = stops.map(s => s.color).reverse();
            stops.forEach((s, i) => s.color = colors[i]);
            updatePreview();
            renderStops();
        };
        utilityRow.append(stopsTitle, reverseBtn);
        content.appendChild(utilityRow);
        
        const stopsList = document.createElement('div');
        Object.assign(stopsList.style, { display: 'flex', flexDirection: 'column', gap: '6px' });
        content.appendChild(stopsList);
        
        const renderStops = () => {
            stopsList.innerHTML = '';
            stops.forEach((s, idx) => {
                const row = document.createElement('div');
                Object.assign(row.style, { display: 'flex', alignItems: 'center', gap: '8px', background: 'rgba(0,0,0,0.15)', padding: '4px', borderRadius: '4px' });
                
                const pickerContainer = document.createElement('div');
                Object.assign(pickerContainer.style, { flex: '1', display: 'flex', alignItems: 'center' });
                
                const picker = window.PCMC_UI.createColorPicker({
                    label: `Stop ${idx+1}`,
                    color: s.color,
                    hasGlass: false,
                    onChange: (data) => {
                        s.color = data.color;
                        updatePreview();
                    }
                });
                const pickerLbl = picker.querySelector('span');
                if (pickerLbl) Object.assign(pickerLbl.style, { width: '40px', fontSize: '9px', minWidth: '40px' });
                pickerContainer.appendChild(picker);
                
                const sliderContainer = document.createElement('div');
                Object.assign(sliderContainer.style, { display: 'flex', alignItems: 'center', gap: '4px', width: '90px' });
                const slider = document.createElement('input');
                slider.type = 'range'; slider.min = '0'; slider.max = '100'; slider.value = s.pos;
                Object.assign(slider.style, { flex: '1', height: '4px', cursor: 'pointer' });
                
                const posVal = document.createElement('span');
                posVal.textContent = Math.round(s.pos) + '%';
                posVal.style.fontSize = '9px'; posVal.style.width = '24px'; posVal.style.color = '#888';
                
                slider.oninput = (e) => {
                    s.pos = parseFloat(e.target.value);
                    posVal.textContent = Math.round(s.pos) + '%';
                    updatePreview();
                };
                sliderContainer.append(slider, posVal);
                
                const moveBtns = document.createElement('div');
                Object.assign(moveBtns.style, { display: 'flex', flexDirection: 'column', gap: '2px' });
                
                const upBtn = document.createElement('button');
                upBtn.textContent = '▲';
                upBtn.className = 'pcmc-btn pcmc-btn-secondary pcmc-btn-sm';
                Object.assign(upBtn.style, { padding: '1px 3px', fontSize: '8px', lineHeight: '1', height: '11px', minWidth: '16px', cursor: 'pointer' });
                upBtn.disabled = idx === 0;
                upBtn.onclick = () => {
                    const temp = stops[idx].color;
                    stops[idx].color = stops[idx - 1].color;
                    stops[idx - 1].color = temp;
                    updatePreview();
                    renderStops();
                };
                
                const downBtn = document.createElement('button');
                downBtn.textContent = '▼';
                downBtn.className = 'pcmc-btn pcmc-btn-secondary pcmc-btn-sm';
                Object.assign(downBtn.style, { padding: '1px 3px', fontSize: '8px', lineHeight: '1', height: '11px', minWidth: '16px', cursor: 'pointer' });
                downBtn.disabled = idx === stops.length - 1;
                downBtn.onclick = () => {
                    const temp = stops[idx].color;
                    stops[idx].color = stops[idx + 1].color;
                    stops[idx + 1].color = temp;
                    updatePreview();
                    renderStops();
                };
                
                moveBtns.append(upBtn, downBtn);
                
                const delBtn = document.createElement('button');
                delBtn.innerHTML = renderSvgIcon('close', 10);
                delBtn.className = 'pcmc-btn pcmc-btn-secondary pcmc-btn-sm';
                Object.assign(delBtn.style, { padding: '2px 4px', color: '#ff5555', display: 'inline-flex', alignItems: 'center' });
                delBtn.disabled = stops.length <= 2;
                delBtn.onclick = () => {
                    stops.splice(idx, 1);
                    updatePreview();
                    renderStops();
                };
                
                row.append(pickerContainer, sliderContainer, moveBtns, delBtn);
                stopsList.appendChild(row);
            });
            
            if (stops.length < 8) {
                const addRow = document.createElement('div');
                Object.assign(addRow.style, { display: 'flex', justifyContent: 'center', marginTop: '4px' });
                const addBtn = document.createElement('button');
                addBtn.className = 'pcmc-btn pcmc-btn-secondary pcmc-btn-sm';
                addBtn.textContent = '+ Add Color Stop';
                Object.assign(addBtn.style, { padding: '4px 12px', fontSize: '10px' });
                addBtn.onclick = () => {
                    stops.push({ color: '#ffffff', pos: 50 });
                    updatePreview();
                    renderStops();
                };
                addRow.appendChild(addBtn);
                stopsList.appendChild(addRow);
            }
        };
        
        const footer = document.createElement('div');
        Object.assign(footer.style, {
            display: 'flex', gap: '8px', padding: '12px', borderTop: '1px solid #333',
            background: 'rgb(var(--neutral-700))', borderBottomLeftRadius: '6px', borderBottomRightRadius: '6px'
        });
        
        const cancelBtn = document.createElement('button');
        cancelBtn.className = 'pcmc-btn pcmc-btn-secondary'; cancelBtn.textContent = 'Cancel';
        Object.assign(cancelBtn.style, { flex: '1', justifyContent: 'center' });
        cancelBtn.onclick = () => popup.remove();
        
        const saveBtn = document.createElement('button');
        saveBtn.className = 'pcmc-btn pcmc-btn-primary'; saveBtn.textContent = 'Apply';
        Object.assign(saveBtn.style, { flex: '1', justifyContent: 'center' });
        saveBtn.onclick = () => {
            stops.sort((a, b) => a.pos - b.pos);
            const css = 'linear-gradient(to right, ' + stops.map(s => s.color + ' ' + Math.round(s.pos) + '%').join(', ') + ')';
            const meta = " /* pcmc_grad_meta:" + JSON.stringify({ stops }) + " */";
            onSave(css + meta);
            popup.remove();
        };
        
        footer.append(cancelBtn, saveBtn);
        popup.appendChild(footer);
        document.body.appendChild(popup);
        
        if (window.PCMC_UI && window.PCMC_UI.makeDraggable) window.PCMC_UI.makeDraggable(popup, header);
        if (window.PCMC_UI && window.PCMC_UI.bringWindowToFront) window.PCMC_UI.bringWindowToFront(popup);
        
        updatePreview();
        renderStops();
    };

    // --- VECTOR SVG ICON LIBRARY & ICON MANAGER HELPERS ---
    const SVG_ICONS = {
        visibility: '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/>',
        eye: '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/>',
        play_pause: '<polygon points="4 5 12 12 4 19 4 5"/><line x1="15" y1="5" x2="15" y2="19"/><line x1="19" y1="5" x2="19" y2="19"/>',
        blend: '<circle cx="9" cy="12" r="5"/><circle cx="15" cy="12" r="5"/>',
        scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/>',
        sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/>',
        palette: '<circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1.2" fill="currentColor"/><circle cx="13" cy="8" r="1.2" fill="currentColor"/><circle cx="16" cy="11" r="1.2" fill="currentColor"/><circle cx="10" cy="15" r="1.2" fill="currentColor"/>',
        refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/>',
        menu_layers: '<line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/>',
        layers: '<polygon points="12 3 21 8 12 13 3 8 12 3"/><polyline points="3 13 12 18 21 13"/><polyline points="3 18 12 23 21 18"/>',
        fit: '<polyline points="4 9 4 4 9 4"/><polyline points="20 9 20 4 15 4"/><polyline points="4 15 4 20 9 20"/><polyline points="20 15 20 20 15 20"/>',
        ghost: '<path d="M5 20v-9a7 7 0 0 1 14 0v9l-2.5-2-2.25 2-2.25-2-2.25 2L7.5 18 5 20z"/><circle cx="9.5" cy="11" r="1" fill="currentColor"/><circle cx="14.5" cy="11" r="1" fill="currentColor"/>',
        link: '<path d="M10 13a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11 4.93"/><path d="M14 11a5 5 0 0 0-7.07 0L4.1 13.83a5 5 0 0 0 7.07 7.07L13 19.07"/>',
        pip: '<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="12" y="12" width="7" height="5" rx="1"/>',
        close: '<line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/>',
        trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>',
        pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>',
        stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>',
        chroma: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 9h6v6H9z"/>',
        prism: '<polygon points="12 3 21 19 3 19 12 3"/><line x1="12" y1="3" x2="12" y2="19"/>',
        sliders: '<line x1="4" y1="6" x2="20" y2="6"/><circle cx="9" cy="6" r="2"/><line x1="4" y1="12" x2="20" y2="12"/><circle cx="15" cy="12" r="2"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="11" cy="18" r="2"/>',
        droplet: '<path d="M12 2.7l5.66 5.66a8 8 0 1 1-11.32 0L12 2.7z"/>',
        lens: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
        grid: '<rect x="3" y="3" width="18" height="18" rx="1"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/>',
        thermometer: '<path d="M14 14.76V5a2 2 0 0 0-4 0v9.76a4 4 0 1 0 4 0z"/>',
        zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
        noise: '<circle cx="6" cy="6" r="1.2" fill="currentColor"/><circle cx="12" cy="8" r="1.2" fill="currentColor"/><circle cx="18" cy="6" r="1.2" fill="currentColor"/><circle cx="8" cy="14" r="1.2" fill="currentColor"/><circle cx="15" cy="15" r="1.2" fill="currentColor"/><circle cx="11" cy="19" r="1.2" fill="currentColor"/>',
        dots: '<circle cx="7" cy="7" r="2"/><circle cx="17" cy="7" r="2"/><circle cx="7" cy="17" r="2"/><circle cx="17" cy="17" r="2"/><circle cx="12" cy="12" r="2"/>',
        star: '<polygon points="12 2 15 9 22 9.5 16.5 14.2 18.2 21 12 17.3 5.8 21 7.5 14.2 2 9.5 9 9 12 2"/>',
        wind: '<path d="M3 8h11a3 3 0 1 0-3-3"/><path d="M3 12h15a2.5 2.5 0 1 1-2.5 2.5"/><path d="M3 16h8a2 2 0 1 1-2 2"/>',
        image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.5"/><polyline points="21 15 16 10 5 20"/>',
        monitor: '<rect x="2" y="4" width="20" height="13" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
        triangle: '<polygon points="12 4 21 20 3 20 12 4"/>',
        flame: '<path d="M12 2c2 3.5 5 6.2 5 10a5 5 0 0 1-10 0c0-2.5 1.3-4.6 3-6.5.2 1.5 1 2.5 2 2.5-1-2.5-.8-4.5 0-6z"/>',
        circle: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>',
        terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><polyline points="7 9 10 12 7 15"/><line x1="12" y1="15" x2="17" y2="15"/>',
        film: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="7" y1="4" x2="7" y2="20"/><line x1="17" y1="4" x2="17" y2="20"/><line x1="3" y1="12" x2="21" y2="12"/>',
        stripes: '<line x1="4" y1="5" x2="20" y2="5"/><line x1="4" y1="9.5" x2="20" y2="9.5"/><line x1="4" y1="14.5" x2="20" y2="14.5"/><line x1="4" y1="19" x2="20" y2="19"/>',
        cube: '<polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2"/><polyline points="3 7 12 12 21 7"/><line x1="12" y1="12" x2="12" y2="22"/>',
        polygon: '<polygon points="12 2 20 8 17 19 7 19 4 8 12 2"/><line x1="12" y1="2" x2="12" y2="19"/><line x1="4" y1="8" x2="20" y2="8"/>',
        waves: '<path d="M2 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M2 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>',
        gradient: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="8" y1="4" x2="8" y2="20"/><line x1="14" y1="4" x2="14" y2="20"/>',
        mask: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="12" cy="12" r="4"/>',
        folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>'
    };

    /** Returns an inline monochrome SVG icon by semantic key (never uses emojis). */
    function renderSvgIcon(key, size = 14) {
        const body = SVG_ICONS[key] || SVG_ICONS.sparkles;
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
    }

    /** Resolves an icon through PCMC_IconManager with a clean vector SVG fallback. */
    const getIcon = (iconName, fallbackKey = 'sparkles') => {
        const fallbackSvg = renderSvgIcon(fallbackKey, 14);
        if (window.PCMC_IconManager) {
            return window.PCMC_IconManager.getIcon(iconName, modDir, fallbackSvg);
        }
        return fallbackSvg;
    };

    /** Resolves an effect shader icon by effect type and semantic icon key. */
    const getFxIcon = (fxType, fallbackKey) => {
        const map = {
            'bloom': 'icon_sparkles', 'chroma_key': 'accessibility', 'chromatic_aberration': 'icon_rainbow',
            'color_correction': 'icon_sliders', 'color_fill': 'icon_bucket', 'crosshatch': 'icon_pen',
            'distortion': 'icon_search', 'dither': 'icon_pixel_invader', 'emboss': 'icon_masks',
            'false_color': 'icon_thermometer', 'glitch': 'icon_pixel_invader', 'grain': 'icon_tv',
            'halftone': 'icon_newspaper', 'kaleidoscope': 'icon_snowflake', 'lut': 'icon_palette',
            'night_vision': 'icon_visibility', 'overlay': 'icon_image',
            'pixelate': 'icon_pixel_invader', 'posterize': 'icon_palette', 'scanlines': 'icon_tv',
            'sharpen': 'icon_knife', 'sobel': 'icon_pencil', 'thermal': 'icon_fire',
            'transform': 'icon_refresh', 'vignette': 'icon_moon', 'restore_alpha': 'icon_masks'
        };
        return getIcon(map[fxType] || `fx_${fxType}`, fallbackKey || 'sparkles');
    };

    /**
     * Fills an element with an icon (trusted SVG markup from IconManager) followed by a text label.
     * The label comes from data files, so it is set as text, never parsed as HTML.
     * @param {HTMLElement} el
     * @param {string} iconHtml
     * @param {string} text
     * @param {string} [textCss]
     */
    const fillIconLabel = (el, iconHtml, text, textCss = '') => {
        el.innerHTML = iconHtml;
        const label = document.createElement('span');
        if (textCss) label.style.cssText = textCss;
        label.textContent = text;
        el.append(' ', label);
    };

    // --- EFFECT SHADER LIBRARY ---
    let VS_QUAD = `#version 300 es
        layout(location=0) in vec2 a_position;
        layout(location=1) in vec2 a_texCoord;
        out vec2 v_texCoord;
        void main() { gl_Position = vec4(a_position, 0, 1); v_texCoord = a_texCoord; }
    `;
    let EFFECT_DEFS = {};
    const preventShortcuts = (el) => {
        ['keydown', 'keyup', 'keypress'].forEach(evt => 
            el.addEventListener(evt, e => e.stopPropagation())
        );
    };

    // Load shaders from JSON
    try {
        const api = window.__plasticity_mods_api;
        if (api) {
            const fs = api.fs;
            const path = api.path;
            const dir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods ? path.join(api.env.mods, 'User_mods', 'DualViewportMod') : null);
            if (dir) {
                const f = path.join(dir, 'shaders.json');
                if (fs.existsSync(f)) {
                    const d = JSON.parse(fs.readFileSync(f, 'utf-8'));
                    if (d.VS_QUAD) VS_QUAD = d.VS_QUAD;
                    if (d.EFFECT_DEFS) EFFECT_DEFS = d.EFFECT_DEFS;
                    console.log('%c[PCMC] %c[DualViewport] Shaders loaded.', 'color: #f59e0b; font-weight: bold;', 'color: white;');
                }
            }
        }
    } catch(e) { console.error('[DualViewport] Shader load error:', e); }

    // Inject "Restore Alpha" effect definition (Hardcoded override to fix alpha issues)
    EFFECT_DEFS['restore_alpha'] = {
        name: "Restore Alpha",
        icon: "mask",
        uniforms: {
            "u_threshold": { "label": "Threshold", "type": "float", "min": 0, "max": 1, "step": 0.001, "default": 0.0 },
            "u_smoothness": { "label": "Smoothness", "type": "float", "min": 0.001, "max": 1, "step": 0.001, "default": 0.1 },
            "u_boost": { "label": "Alpha Boost", "type": "float", "min": 1.0, "max": 10.0, "step": 0.1, "default": 1.0 },
            "u_invert": { "label": "Invert", "type": "float", "min": 0, "max": 1, "step": 1, "default": 0.0 },
            "u_flip_h": { "label": "Flip H", "type": "float", "min": 0, "max": 1, "step": 1, "default": 0.0 },
            "u_flip_v": { "label": "Flip V", "type": "float", "min": 0, "max": 1, "step": 1, "default": 0.0 }
        },
        fs: `precision mediump float; 
             uniform sampler2D u_image; 
             uniform sampler2D u_originalVideo;
             uniform bool u_srcIsVideo;
             uniform float u_threshold;
             uniform float u_smoothness; 
             uniform float u_boost; 
             uniform float u_invert; 
             uniform float u_flip_h; 
             uniform float u_flip_v; 
             in vec2 v_texCoord; 
             out vec4 outColor;
             void main() {
                 vec4 c = texture(u_image, v_texCoord);
                 // When this pass reads the raw video, v_texCoord is already in video orientation.
                 // After an FBO pass it is flipped vertically relative to the video texture.
                 vec2 uv = v_texCoord;
                 if (!u_srcIsVideo) uv.y = 1.0 - uv.y;
                 if (u_flip_h > 0.5) uv.x = 1.0 - uv.x;
                 if (u_flip_v > 0.5) uv.y = 1.0 - uv.y;
                 float alpha = texture(u_originalVideo, uv).a;
                 if (u_invert > 0.5) alpha = 1.0 - alpha;
                 alpha = smoothstep(u_threshold, u_threshold + u_smoothness, alpha);
                 alpha = clamp(alpha * u_boost, 0.0, 1.0);
                 outColor = vec4(c.rgb, alpha);
             }`
    };

    /**
     * Shows a non-blocking notification toast.
     */
    const showNotification = (message, type = 'info') => {
        if (window.PCMC_UI && window.PCMC_UI.showToast) {
            window.PCMC_UI.showToast(message, type);
        }
    };

    /**
     * Helper to save base64 image data to local cache folder (Mods_data/Cache/DualViewport) and return file:/// path
     */
    const saveBase64ToCache = (base64Str) => {
        const api = window.__plasticity_mods_api;
        if (!api || !base64Str) return base64Str;
        if (base64Str.startsWith('file:///') && base64Str.includes('/Cache/overlay_')) {
            return base64Str.replace('/Cache/overlay_', '/Cache/DualViewport/overlay_');
        }
        if (!base64Str.startsWith('data:')) return base64Str;
        
        try {
            const baseCacheDir = (api.env && api.env.cache) ? api.env.cache : '';
            if (!baseCacheDir) return base64Str;
            const cacheDir = api.path.join(baseCacheDir, 'DualViewport');
            if (!api.fs.existsSync(cacheDir)) {
                api.fs.mkdirSync(cacheDir, { recursive: true });
            }
            
            const sample = base64Str.length > 2000 ? base64Str.substring(0, 1000) + base64Str.substring(base64Str.length - 1000) : base64Str;
            let hash = 0;
            for (let i = 0; i < sample.length; i++) {
                const char = sample.charCodeAt(i);
                hash = (hash << 5) - hash + char;
                hash = hash & hash;
            }
            const hashStr = base64Str.length + '_' + Math.abs(hash).toString(36);
            
            let ext = 'png';
            const mimeMatch = base64Str.match(/^data:image\/(\w+);base64,/);
            if (mimeMatch) ext = mimeMatch[1];
            if (ext === 'jpeg') ext = 'jpg';
            
            const fileName = `overlay_${hashStr}.${ext}`;
            const filePath = api.path.join(cacheDir, fileName);
            
            if (!api.fs.existsSync(filePath)) {
                const base64Data = base64Str.replace(/^data:image\/\w+;base64,/, "");
                api.fs.writeFileSync(filePath, Buffer.from(base64Data, 'base64'));
            }
            
            return 'file:///' + filePath.replace(/\\/g, '/');
        } catch (e) {
            console.error('[DualViewport] Failed to save image to cache:', e);
            return base64Str;
        }
    };

    /** Converts a file:/// or pcmc-cache: URI into a normalized local OS file path. */
    function fileUrlToLocalPath(rawUrl) {
        if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.startsWith('data:')) return '';
        const api = window.__plasticity_mods_api;
        if (rawUrl.startsWith('pcmc-cache:') && api?.env?.cache && api?.path) {
            return api.path.normalize(api.path.join(api.env.cache, rawUrl.slice('pcmc-cache:'.length)));
        }
        if (rawUrl.startsWith('file:///')) {
            let decoded = rawUrl.slice('file:///'.length);
            try { decoded = decodeURIComponent(decoded); } catch (e) {}
            if (!/^[a-zA-Z]:/.test(decoded) && !decoded.startsWith('/')) decoded = '/' + decoded;
            return api?.path ? api.path.normalize(decoded) : decoded;
        }
        if (!/^https?:\/\//i.test(rawUrl)) {
            return api?.path ? api.path.normalize(rawUrl) : rawUrl;
        }
        return '';
    }

    /**
     * Computes exact u_scale and optional transform overrides for an Image Overlay scale preset.
     * @param {'fit'|'fill'|'fit_w'|'fit_h'|'original'|'center'} mode
     * @param {{ screenW: number, screenH: number, imgW: number, imgH: number, imgRatio?: number, maxScale?: number }} m
     * @returns {{ u_scale?: number, u_x?: number, u_y?: number, u_rotate?: number }}
     */
    function computeOverlayScalePreset(mode, m) {
        if (mode === 'center') return { u_x: 0, u_y: 0, u_rotate: 0 };
        const screenW = Number(m?.screenW) || 1920;
        const screenH = Number(m?.screenH) || 1080;
        const screenRatio = screenW / screenH;
        const imgW = Number(m?.imgW) || 0;
        const imgH = Number(m?.imgH) || 0;
        const imgRatio = (imgW > 0 && imgH > 0) ? (imgW / imgH) : (Number(m?.imgRatio) || 1);
        const maxScale = Number(m?.maxScale) || 16;
        const widthScale = screenRatio / imgRatio;
        let scale = 1.0;
        if (mode === 'fit') scale = Math.min(1.0, widthScale);
        else if (mode === 'fill') scale = Math.max(1.0, widthScale);
        else if (mode === 'fit_w') scale = widthScale;
        else if (mode === 'fit_h') scale = 1.0;
        else if (mode === 'original') scale = imgH > 0 ? (imgH / screenH) : 1.0;
        const clamped = Math.max(0.01, Math.min(maxScale, Math.round(scale * 1000) / 1000));
        return mode === 'original' ? { u_scale: clamped } : { u_scale: clamped, u_x: 0, u_y: 0 };
    }

    /**
     * Reads current viewport canvas and loaded overlay pixel dimensions for scale calculations.
     * @param {Object} layer
     * @param {Object} fx
     * @returns {{ screenW: number, screenH: number, imgW: number, imgH: number, imgRatio: number, maxScale: number }}
     */
    function getOverlayScaleMetrics(layer, fx) {
        const ren = layer?.glRenderer;
        const canvas = ren?.canvas;
        const video = ren?.video;
        const screenW = (canvas?.width || canvas?.clientWidth || video?.videoWidth || 1920);
        const screenH = (canvas?.height || canvas?.clientHeight || video?.videoHeight || 1080);
        const size = ren?.overlaySizes?.[fx.id];
        const maxScale = EFFECT_DEFS.overlay?.uniforms?.u_scale?.max || 16;
        return {
            screenW,
            screenH,
            imgW: size?.width || 0,
            imgH: size?.height || 0,
            imgRatio: Number(fx?.params?.u_img_ratio) || 1,
            maxScale,
        };
    }

    /**
     * Builds the compact Image Overlay scale presets bar (1:1, Fit, Fill, Fit W, Fit H, Center) with live pixel ratio badge.
     * @param {Object} layer
     * @param {Object} fx
     * @param {Function} onApplied
     * @returns {{ container: HTMLElement, refreshBadge: Function }}
     */
    function buildOverlayScaleBar(layer, fx, onApplied) {
        const container = document.createElement('div');
        Object.assign(container.style, {
            display: 'flex', flexDirection: 'column', gap: '4px',
            marginBottom: '6px', paddingBottom: '6px', borderBottom: '1px solid #333',
        });

        const headRow = document.createElement('div');
        Object.assign(headRow.style, { display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '10px' });
        const titleEl = document.createElement('span');
        titleEl.textContent = t('fx_scale_title');
        titleEl.style.color = '#9ca3af';
        const badgeEl = document.createElement('span');
        Object.assign(badgeEl.style, { color: '#a78bfa', fontFamily: 'monospace', fontSize: '10px' });
        headRow.append(titleEl, badgeEl);

        const refreshBadge = () => {
            const m = getOverlayScaleMetrics(layer, fx);
            const curScale = Number(fx.params.u_scale ?? 1);
            if (m.imgW > 0 && m.imgH > 0) {
                const pct = Math.round((curScale * m.screenH / m.imgH) * 100);
                badgeEl.textContent = `${m.imgW}x${m.imgH} | ${pct}%`;
            } else {
                badgeEl.textContent = `${Math.round(curScale * 100)}%`;
            }
        };

        const grid = document.createElement('div');
        Object.assign(grid.style, { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '3px' });
        const presets = [
            { mode: 'original', label: t('fx_scale_100'), tip: t('fx_scale_tip_100') },
            { mode: 'fit', label: t('fx_scale_fit'), tip: t('fx_scale_tip_fit') },
            { mode: 'fill', label: t('fx_scale_fill'), tip: t('fx_scale_tip_fill') },
            { mode: 'fit_w', label: t('fx_scale_w'), tip: t('fx_scale_tip_w') },
            { mode: 'fit_h', label: t('fx_scale_h'), tip: t('fx_scale_tip_h') },
            { mode: 'center', label: t('fx_scale_center'), tip: t('fx_scale_tip_center') },
        ];
        presets.forEach(({ mode, label, tip }) => {
            const btn = document.createElement('button');
            btn.className = 'pcmc-btn pcmc-btn-secondary';
            btn.textContent = label;
            btn.title = tip;
            Object.assign(btn.style, { height: '21px', padding: '0 4px', fontSize: '10px', justifyContent: 'center' });
            btn.onmousedown = (e) => e.stopPropagation();
            btn.onclick = () => {
                Object.assign(fx.params, computeOverlayScalePreset(mode, getOverlayScaleMetrics(layer, fx)));
                refreshBadge();
                if (typeof onApplied === 'function') onApplied();
            };
            grid.appendChild(btn);
        });

        refreshBadge();
        container.append(headRow, grid);
        return { container, refreshBadge };
    }

    /**
     * Helper to draw vector data onto 2D canvas, apply filters, and compile to WebGL texture
     */
    const rebuildVectorTexture = (layer, fx) => {
        const gl = layer.glRenderer.gl;
        const video = layer.glRenderer.video;
        // Determine resolution: use video size or fallback to 1920x1080
        const drawW = video.videoWidth || 1920;
        const drawH = video.videoHeight || 1080;
        
        // 1. Get or create persistent canvas for this effect
        if (!layer.glRenderer.vectorCanvases) layer.glRenderer.vectorCanvases = {};
        let canvas = layer.glRenderer.vectorCanvases[fx.id];
        if (!canvas) {
            canvas = document.createElement('canvas');
            layer.glRenderer.vectorCanvases[fx.id] = canvas;
        }
        
        // 2. Only set dimensions if they changed, to avoid clearing/allocation overhead
        if (canvas.width !== drawW || canvas.height !== drawH) {
            canvas.width = drawW;
            canvas.height = drawH;
        }
        
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, drawW, drawH);
        
        if (fx.type === 'paint') {
            const lines = fx.params.lines || [];
            lines.forEach(line => {
                if (!line.points || line.points.length === 0) return;
                ctx.beginPath();
                ctx.strokeStyle = line.color || '#ff0000';
                ctx.lineWidth = (line.size || 10) * (drawW / 1920); // scale line width relative to base 1080p
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.globalAlpha = line.opacity !== undefined ? line.opacity : 1.0;
                
                const p0 = line.points[0];
                ctx.moveTo(p0.x * drawW, p0.y * drawH);
                for (let i = 1; i < line.points.length; i++) {
                    ctx.lineTo(line.points[i].x * drawW, line.points[i].y * drawH);
                }
                ctx.stroke();
            });
        } else if (fx.type === 'crop_mask') {
            const feather = fx.params.u_feather || 0;
            if (feather > 0) {
                const scaledFeather = feather * (drawW / 1920);
                ctx.filter = `blur(${scaledFeather}px)`;
            } else {
                ctx.filter = 'none';
            }
            
            ctx.fillStyle = 'white';
            ctx.globalAlpha = 1.0;
            
            const maskType = fx.params.maskType || 'rectangle';
            const data = fx.params.maskData;
            
            if (data) {
                if (maskType === 'rectangle') {
                    const x = Math.min(data.x0, data.x1) * drawW;
                    const y = Math.min(data.y0, data.y1) * drawH;
                    const w = Math.abs(data.x1 - data.x0) * drawW;
                    const h = Math.abs(data.y1 - data.y0) * drawH;
                    ctx.fillRect(x, y, w, h);
                } else if (maskType === 'circle') {
                    const cx = data.cx * drawW;
                    const cy = data.cy * drawH;
                    const r = data.r * Math.sqrt(drawW * drawW + drawH * drawH);
                    ctx.beginPath();
                    ctx.arc(cx, cy, Math.max(0, r), 0, 2 * Math.PI);
                    ctx.fill();
                } else if (maskType === 'path' && Array.isArray(data) && data.length > 0) {
                    ctx.beginPath();
                    ctx.moveTo(data[0].x * drawW, data[0].y * drawH);
                    for (let i = 1; i < data.length; i++) {
                        ctx.lineTo(data[i].x * drawW, data[i].y * drawH);
                    }
                    ctx.closePath();
                    ctx.fill();
                }
            } else {
                // Default: no mask data means fully white mask (full screen visible)
                ctx.fillRect(0, 0, drawW, drawH);
            }
        }
        
        // 3. Reuse or create WebGL texture
        let tex = layer.glRenderer.overlayTextures[fx.id];
        if (!tex) {
            tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            layer.glRenderer.overlayTextures[fx.id] = tex;
        } else {
            gl.bindTexture(gl.TEXTURE_2D, tex);
        }
        
        // Upload canvas pixels to the texture object in-place
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    };

    /**
     * Prevents mouse events on an active Paint/Crop Mask overlay from bubbling to
     * viewport panning (videoContainer mousedown) or PCMC_UI window dragging.
     */
    const blockUnderlyingMouseEvents = (el) => {
        ['mousedown', 'mousemove', 'mouseup', 'click', 'wheel', 'dragstart'].forEach((evtName) => {
            el.addEventListener(evtName, (ev) => {
                ev.stopPropagation();
                if (evtName === 'mousedown' || evtName === 'dragstart') ev.preventDefault();
            });
        });
    };

    /**
     * Start Paint/Drawing interactive mode on the viewport
     */
    const startDrawingMode = (layer, fx) => {
        stopDrawingMode(layer);
        
        window._pcmc_active_paint_effect = fx.id;
        
        const overlay = document.createElement('canvas');
        overlay.id = 'dv-draw-overlay';
        Object.assign(overlay.style, {
            position: 'absolute', top: '0', left: '0', width: '100%', height: '100%',
            zIndex: '1000', cursor: 'crosshair', pointerEvents: 'auto'
        });
        blockUnderlyingMouseEvents(overlay);
        
        const syncSize = () => {
            overlay.width = layer.contentWrapper.clientWidth;
            overlay.height = layer.contentWrapper.clientHeight;
        };
        syncSize();
        
        layer.contentWrapper.appendChild(overlay);
        
        const ctx = overlay.getContext('2d');
        let isDrawing = false;
        
        const redrawOverlay = () => {
            ctx.clearRect(0, 0, overlay.width, overlay.height);
            const lines = fx.params.lines || [];
            lines.forEach(line => {
                if (!line.points || line.points.length === 0) return;
                ctx.beginPath();
                ctx.strokeStyle = line.color || '#ff0000';
                ctx.lineWidth = line.size * (overlay.width / 1920);
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.globalAlpha = line.opacity !== undefined ? line.opacity : 1.0;
                ctx.moveTo(line.points[0].x * overlay.width, line.points[0].y * overlay.height);
                for (let i = 1; i < line.points.length; i++) {
                    ctx.lineTo(line.points[i].x * overlay.width, line.points[i].y * overlay.height);
                }
                ctx.stroke();
            });
        };
        redrawOverlay();
        
        const getMouseCoords = (e) => {
            const rect = overlay.getBoundingClientRect();
            return {
                x: (e.clientX - rect.left) / rect.width,
                y: (e.clientY - rect.top) / rect.height
            };
        };
        
        overlay.onpointerdown = (e) => {
            e.stopPropagation();
            overlay.setPointerCapture(e.pointerId);
            isDrawing = true;
            
            const pt = getMouseCoords(e);
            if (!fx.params.lines) fx.params.lines = [];
            fx.params.lines.push({
                points: [pt],
                color: fx.params.brushColor || '#ff0000',
                size: fx.params.brushSize || 10,
                opacity: fx.params.brushOpacity !== undefined ? fx.params.brushOpacity : 1.0
            });
            redrawOverlay();
        };
        
        overlay.onpointermove = (e) => {
            if (!isDrawing) return;
            e.stopPropagation();
            
            const pt = getMouseCoords(e);
            const activeLine = fx.params.lines[fx.params.lines.length - 1];
            if (activeLine) {
                activeLine.points.push(pt);
                redrawOverlay();
                
                rebuildVectorTexture(layer, fx);
                layer.glRenderer.render();
            }
        };
        
        overlay.onpointerup = (e) => {
            if (!isDrawing) return;
            e.stopPropagation();
            overlay.releasePointerCapture(e.pointerId);
            isDrawing = false;
            
            rebuildVectorTexture(layer, fx);
            layer.glRenderer.render();
            if (layer?.ui?.refreshAiMaskStatus) layer.ui.refreshAiMaskStatus();
        };
        
        window._pcmc_active_overlay = overlay;
    };

    /**
     * Start Crop Mask interactive mode on the viewport
     */
    const startMaskingMode = (layer, fx) => {
        stopDrawingMode(layer);
        
        window._pcmc_active_mask_effect = fx.id;
        
        const overlay = document.createElement('canvas');
        overlay.id = 'dv-draw-overlay';
        Object.assign(overlay.style, {
            position: 'absolute', top: '0', left: '0', width: '100%', height: '100%',
            zIndex: '1000', cursor: 'crosshair', pointerEvents: 'auto'
        });
        blockUnderlyingMouseEvents(overlay);
        
        const syncSize = () => {
            overlay.width = layer.contentWrapper.clientWidth;
            overlay.height = layer.contentWrapper.clientHeight;
        };
        syncSize();
        
        layer.contentWrapper.appendChild(overlay);
        
        const ctx = overlay.getContext('2d');
        let isDrawing = false;
        
        const maskType = fx.params.maskType || 'rectangle';
        
        const redrawOverlay = () => {
            ctx.clearRect(0, 0, overlay.width, overlay.height);
            ctx.fillStyle = 'rgba(0,0,0,0.6)';
            
            const data = fx.params.maskData;
            
            if (maskType === 'rectangle') {
                if (data) {
                    ctx.beginPath();
                    ctx.rect(0, 0, overlay.width, overlay.height);
                    ctx.rect(data.x0 * overlay.width, data.y0 * overlay.height, (data.x1 - data.x0) * overlay.width, (data.y1 - data.y0) * overlay.height);
                    ctx.fill('evenodd');
                    
                    ctx.strokeStyle = '#22d3ee';
                    ctx.lineWidth = 1.5;
                    ctx.setLineDash([4, 4]);
                    ctx.strokeRect(data.x0 * overlay.width, data.y0 * overlay.height, (data.x1 - data.x0) * overlay.width, (data.y1 - data.y0) * overlay.height);
                    ctx.setLineDash([]);
                } else {
                    ctx.fillRect(0, 0, overlay.width, overlay.height);
                }
            } else if (maskType === 'circle') {
                if (data) {
                    const cx = data.cx * overlay.width;
                    const cy = data.cy * overlay.height;
                    const r = data.r * Math.sqrt(overlay.width * overlay.width + overlay.height * overlay.height);
                    
                    ctx.beginPath();
                    ctx.rect(0, 0, overlay.width, overlay.height);
                    ctx.arc(cx, cy, Math.max(0, r), 0, 2 * Math.PI, true);
                    ctx.fill();
                    
                    ctx.strokeStyle = '#22d3ee';
                    ctx.lineWidth = 1.5;
                    ctx.setLineDash([4, 4]);
                    ctx.beginPath();
                    ctx.arc(cx, cy, Math.max(0, r), 0, 2 * Math.PI);
                    ctx.stroke();
                    ctx.setLineDash([]);
                } else {
                    ctx.fillRect(0, 0, overlay.width, overlay.height);
                }
            } else if (maskType === 'path') {
                const pts = data || [];
                if (pts.length > 0) {
                    ctx.beginPath();
                    ctx.rect(0, 0, overlay.width, overlay.height);
                    ctx.moveTo(pts[0].x * overlay.width, pts[0].y * overlay.height);
                    for (let i = 1; i < pts.length; i++) {
                        ctx.lineTo(pts[i].x * overlay.width, pts[i].y * overlay.height);
                    }
                    ctx.closePath();
                    ctx.fill('evenodd');
                    
                    ctx.strokeStyle = '#22d3ee';
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.moveTo(pts[0].x * overlay.width, pts[0].y * overlay.height);
                    for (let i = 1; i < pts.length; i++) {
                        ctx.lineTo(pts[i].x * overlay.width, pts[i].y * overlay.height);
                    }
                    if (pts.length > 2) ctx.closePath();
                    ctx.stroke();
                    
                    pts.forEach((pt, idx) => {
                        ctx.fillStyle = idx === 0 ? '#10b981' : '#22d3ee';
                        ctx.beginPath();
                        ctx.arc(pt.x * overlay.width, pt.y * overlay.height, 5, 0, 2 * Math.PI);
                        ctx.fill();
                    });
                } else {
                    ctx.fillRect(0, 0, overlay.width, overlay.height);
                }
            }
        };
        redrawOverlay();
        
        const getMouseCoords = (e) => {
            const rect = overlay.getBoundingClientRect();
            return {
                x: (e.clientX - rect.left) / rect.width,
                y: (e.clientY - rect.top) / rect.height
            };
        };
        
        overlay.onpointerdown = (e) => {
            e.stopPropagation();
            overlay.setPointerCapture(e.pointerId);
            
            const pt = getMouseCoords(e);
            
            if (maskType === 'rectangle') {
                isDrawing = true;
                fx.params.maskData = { x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y };
            } else if (maskType === 'circle') {
                isDrawing = true;
                fx.params.maskData = { cx: pt.x, cy: pt.y, r: 0 };
            } else if (maskType === 'path') {
                if (!fx.params.maskData) fx.params.maskData = [];
                const pts = fx.params.maskData;
                
                if (pts.length > 2) {
                    const firstPt = pts[0];
                    const dist = Math.sqrt(Math.pow((pt.x - firstPt.x) * overlay.width, 2) + Math.pow((pt.y - firstPt.y) * overlay.height, 2));
                    if (dist < 15) {
                        stopDrawingMode(layer);
                        if (layer.renderStack) layer.renderStack();
                        return;
                    }
                }
                
                pts.push(pt);
                rebuildVectorTexture(layer, fx);
                layer.glRenderer.render();
            }
            redrawOverlay();
        };
        
        overlay.onpointermove = (e) => {
            e.stopPropagation();
            const pt = getMouseCoords(e);
            
            if (isDrawing && fx.params.maskData) {
                if (maskType === 'rectangle') {
                    fx.params.maskData.x1 = pt.x;
                    fx.params.maskData.y1 = pt.y;
                } else if (maskType === 'circle') {
                    const data = fx.params.maskData;
                    const dx = pt.x - data.cx;
                    const dy = pt.y - data.cy;
                    data.r = Math.sqrt(dx*dx + dy*dy);
                }
                
                rebuildVectorTexture(layer, fx);
                layer.glRenderer.render();
                redrawOverlay();
            }
        };
        
        overlay.onpointerup = (e) => {
            if (!isDrawing) return;
            e.stopPropagation();
            overlay.releasePointerCapture(e.pointerId);
            isDrawing = false;
            
            rebuildVectorTexture(layer, fx);
            layer.glRenderer.render();
            redrawOverlay();
            if (layer?.ui?.refreshAiMaskStatus) layer.ui.refreshAiMaskStatus();
        };
        
        overlay.ondblclick = (e) => {
            e.stopPropagation();
            if (maskType === 'path') {
                stopDrawingMode(layer);
                if (layer.renderStack) layer.renderStack();
            }
        };
        
        window._pcmc_active_overlay = overlay;
    };

    /**
     * Stop Paint/Masking/Anchor interactive mode on the viewport
     */
    const stopDrawingMode = (layer) => {
        window._pcmc_active_paint_effect = null;
        window._pcmc_active_mask_effect = null;

        if (layer && layer.contentWrapper) {
            const overlays = layer.contentWrapper.querySelectorAll('#dv-draw-overlay');
            overlays.forEach(el => el.remove());
        } else {
            const overlays = document.querySelectorAll('#dv-draw-overlay');
            overlays.forEach(el => el.remove());
        }
        window._pcmc_active_overlay = null;
        if (layer?.ui?.refreshAiMaskStatus) layer.ui.refreshAiMaskStatus();
    };

    // Gemini Nano Banana AI client instantiated from modular #ai/ai_clients.js
    const geminiClient = aiClientsMod ? aiClientsMod.createGeminiClient({ t }) : null;

    /**
     * Lightweight WebGL Renderer for video processing.
     * Acts as a mini-library for applying shaders (LUTs, Grain, etc).
     */
    class VideoGLRenderer {
        constructor(videoElement, container, layerIndex) {
            this.video = videoElement;
            this.canvas = document.createElement('canvas');
            this.canvas.id = `dv-webgl-${layerIndex}`;
            Object.assign(this.canvas.style, {
                position: 'absolute', top: '0', left: '0', width: '100%', height: '100%',
                pointerEvents: 'none', display: 'none' // Hidden by default
            });
            // Insert canvas before the tint layer but after video
            container.insertBefore(this.canvas, container.children[1]); 
            
            this.gl = this.canvas.getContext('webgl2', { alpha: true, preserveDrawingBuffer: true, antialias: false, premultipliedAlpha: false });
            if (this.gl) {
                // Essential extensions for Float Textures (LUTs) and Linear Filtering
                this.gl.getExtension('OES_texture_float_linear');
                this.gl.getExtension('OES_texture_half_float_linear');
                this.gl.getExtension('EXT_color_buffer_float');
            } else {
                console.warn('[DualViewport] WebGL2 is not available: effects are disabled for this layer.');
            }

            this.programs = {}; // Cache compiled programs
            this.programCache = {}; // Cache uniform locations
            this.pipeline = []; // Active effects [{id, type, params}]
            
            // Ping-Pong Buffers
            this.textureA = null;
            this.textureB = null;
            this.fboA = null;
            this.fboB = null;
            
            this.videoTexture = null;
            this.lutTexture = null;
            this.currentLutSize = 0; // Store LUT size globally for the renderer
            this.overlayTextures = {}; // Map { effectId: glTexture }
            this.overlaySizes = {}; // Map { effectId: { width, height } }
            this.onOverlayLoaded = null;
            this.asciiTexture = null;
            this.lastAsciiText = null;
            this.asciiCharCount = 0;
            this.rafId = null;
            this.isActive = false;
            // User switch "Active Effects": on by default. The renderer still sleeps while
            // the stack has no enabled effects; this flag only says whether effects may run.
            this.effectsEnabled = true;
            // Controlled by the layer "Clip Mask Mode" (scissors) button: when true, shaders keep source alpha.
            this.clipToAlpha = true;
            this.vaoVideo = null;
            this.vaoFBO = null;

            // Frame presentation tracking to eliminate redundant GPU uploads
            this._hasNewVideoFrame = true;
            this._lastUploadedFrame = -1;
            this._lastVideoTime = -1;
            this._onVideoFrame = () => {
                this._hasNewVideoFrame = true;
                if (this.video && this.video.requestVideoFrameCallback) {
                    this.video.requestVideoFrameCallback(this._onVideoFrame);
                }
            };
            if (this.video && this.video.requestVideoFrameCallback) {
                this.video.requestVideoFrameCallback(this._onVideoFrame);
            }

            this.init();
        }

        init() {
            const gl = this.gl;
            if (!gl) return;

            // Common Position Buffer
            this.positionBuffer = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);

            // 1. VAO for Video Input (Flip Y)
            this.vaoVideo = gl.createVertexArray();
            gl.bindVertexArray(this.vaoVideo);
            
            gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

            this.texCoordBufferVideo = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, this.texCoordBufferVideo);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0,1, 1,1, 0,0, 0,0, 1,1, 1,0]), gl.STATIC_DRAW);
            gl.enableVertexAttribArray(1);
            gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);

            // 2. VAO for FBO Input (Standard Y)
            this.vaoFBO = gl.createVertexArray();
            gl.bindVertexArray(this.vaoFBO);

            gl.bindBuffer(gl.ARRAY_BUFFER, this.positionBuffer);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

            this.texCoordBufferFBO = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, this.texCoordBufferFBO);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0,0, 1,0, 0,1, 0,1, 1,0, 1,1]), gl.STATIC_DRAW);
            gl.enableVertexAttribArray(1);
            gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);

            gl.bindVertexArray(null);

            // Video Texture
            this.videoTexture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, this.videoTexture);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

            // Init FBO
            this.initFBO();
        }

        getProgram(type) {
            if (this.programs[type]) return this.programs[type];
            const def = EFFECT_DEFS[type];
            if (!def) return null;

            const gl = this.gl;
            const createShader = (t, src) => {
                const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
                if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(`[Shader ${type}]`, gl.getShaderInfoLog(s)); return null; }
                return s;
            };
            
            // Prepend version directive to fragment shader
            const fsSource = `#version 300 es\n${def.fs}`;
            
            const vs = createShader(gl.VERTEX_SHADER, VS_QUAD);
            const fs = createShader(gl.FRAGMENT_SHADER, fsSource);
            const prog = gl.createProgram();
            
            if (vs && fs && prog) {
                gl.attachShader(prog, vs); 
                gl.attachShader(prog, fs); 
                gl.linkProgram(prog);
                
                gl.detachShader(prog, vs);
                gl.detachShader(prog, fs);
                gl.deleteShader(vs);
                gl.deleteShader(fs);
                
                if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { 
                    console.error(`[Program ${type}]`, gl.getProgramInfoLog(prog)); 
                    gl.deleteProgram(prog);
                    return null; 
                }
            } else {
                if (vs) gl.deleteShader(vs);
                if (fs) gl.deleteShader(fs);
                if (prog) gl.deleteProgram(prog);
                return null;
            }
            
            this.programs[type] = prog;
            
            // Cache Uniform Locations
            this.programCache[type] = {};
            const cache = this.programCache[type];
            const commonUniforms = COMMON_UNIFORMS;
            commonUniforms.forEach(name => { const loc = gl.getUniformLocation(prog, name); if (loc) cache[name] = loc; });
            
            Object.keys(def.uniforms).forEach(uName => {
                const loc = gl.getUniformLocation(prog, uName);
                if (loc) cache[uName] = loc;
            });

            return prog;
        }

        initFBO() {
            const gl = this.gl;
            const createTex = () => {
                const t = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, t);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                return t;
            };
            this.textureA = createTex();
            this.textureB = createTex();
            this.fboA = gl.createFramebuffer();
            this.fboB = gl.createFramebuffer();
            
            gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboA);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.textureA, 0);
            
            gl.bindFramebuffer(gl.FRAMEBUFFER, this.fboB);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.textureB, 0);
            
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }

        resizeFBO(width, height) {
            const gl = this.gl;
            gl.bindTexture(gl.TEXTURE_2D, this.textureA);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
            gl.bindTexture(gl.TEXTURE_2D, this.textureB);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
        }

        /**
         * Parses a .CUBE file and uploads it to a 3D texture.
         */
        loadLUT(cubeFileContent) {
            const gl = this.gl;
            if (!gl) return;
            const lines = cubeFileContent.split('\n');
            let size = 0;
let data = null;
            let dataIdx = 0;
            for (let i = 0; i < lines.length; i++) {
                let line = lines[i].trim();
                if (!line || line.startsWith('#')) continue;
                
                if (line.startsWith('LUT_3D_SIZE')) {
                    size = parseInt(line.split(/\s+/)[1]);
                    // A malformed size would allocate gigabytes; real LUTs are 17-65
                    if (!(size > 0 && size <= MAX_LUT_SIZE)) {
                        console.error(`[DualViewport] Unsupported LUT_3D_SIZE: ${size} (max ${MAX_LUT_SIZE})`);
                        return;
                    }
                    {
                        // Pre-allocate memory: Size^3 * 3 channels (RGB)
                        data = new Float32Array(size * size * size * 3);
                    }
                    continue;
                }
                
                // Parse RGB data
                const parts = line.split(/\s+/);
                if (parts.length >= 3) {
                    const r = parseFloat(parts[0]);
                    const g = parseFloat(parts[1]);
                    const b = parseFloat(parts[2]);
                    if (!isNaN(r) && !isNaN(g) && !isNaN(b)) {
if (data && dataIdx < data.length) {
                            data[dataIdx++] = r;
                            data[dataIdx++] = g;
                            data[dataIdx++] = b;
                        }                    }
                }
            }

            if (size === 0 || !data || dataIdx !== size * size * size * 3) {
                console.error('[DualViewport] Invalid LUT data');
                return;
            }

            // Convert to 8-bit RGBA (4 channels) for maximum compatibility
            const uintData = new Uint8Array(size * size * size * 4);
            for (let i = 0; i < size * size * size; i++) {
                               uintData[i * 4 + 0] = Math.min(255, Math.max(0, Math.round(data[i * 3 + 0] * 255)));
                uintData[i * 4 + 1] = Math.min(255, Math.max(0, Math.round(data[i * 3 + 1] * 255)));
                uintData[i * 4 + 2] = Math.min(255, Math.max(0, Math.round(data[i * 3 + 2] * 255)));
                uintData[i * 4 + 3] = 255; // Alpha = 1.0
            }

            if (this.lutTexture) gl.deleteTexture(this.lutTexture);
            
            gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); // Fix for non-power-of-2 widths
            this.lutTexture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
            gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, size, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, uintData);
            gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);

            this.currentLutSize = size;
            console.log(`[DualViewport] LUT loaded: ${size}x${size}x${size}`);
            showNotification(`LUT Loaded: ${size}x${size}x${size}`, 'success');
        }

        /**
         * Checks whether any effect in the pipeline is currently active.
         * @returns {boolean}
         */
        hasActiveEffects() {
            return Boolean(this.pipeline && this.pipeline.some(fx => fx.enabled));
        }

        /**
         * Synchronizes renderer running state with pipeline content.
         * Automatically puts WebGL pipeline to sleep when no effects are enabled.
         */
        syncActiveState() {
            const shouldRun = this.effectsEnabled && this.hasActiveEffects();
            if (shouldRun && !this.isActive) {
                this.start();
            } else if (!shouldRun && this.isActive) {
                this.stop();
            }
        }

        /**
         * Activates the WebGL canvas and begins the render loop.
         */
        start() {
            if (this.isActive || !this.gl) return;
            this.isActive = true;
            this._hasNewVideoFrame = true;
            if (this.video && this.video.requestVideoFrameCallback) {
                this.video.requestVideoFrameCallback(this._onVideoFrame);
            }
            this.canvas.style.display = 'block';
            this.video.style.opacity = '0';
            if (this.rafId) cancelAnimationFrame(this.rafId);
            this.render();
        }

        /**
         * Disposes all GPU and DOM resources allocated for a specific effect.
         * @param {string|number} fxId
         */
        cleanupEffectResources(fxId) {
            const gl = this.gl;
            this.stopVideoOverlay(fxId);

            if (this.overlayTextures && this.overlayTextures[fxId]) {
                if (gl) gl.deleteTexture(this.overlayTextures[fxId]);
                delete this.overlayTextures[fxId];
            }
            if (this.overlaySizes) delete this.overlaySizes[fxId];
            
            if (this.gradientTextures && this.gradientTextures[fxId]) {
                if (gl) gl.deleteTexture(this.gradientTextures[fxId]);
                delete this.gradientTextures[fxId];
            }
            if (this.lastGradientStr) delete this.lastGradientStr[fxId];
            
            if (this.vectorCanvases && this.vectorCanvases[fxId]) {
                const c = this.vectorCanvases[fxId];
                c.width = 1;
                c.height = 1;
                delete this.vectorCanvases[fxId];
            }
            
            if (this._lastUploadTime) delete this._lastUploadTime[fxId];
        }

        /**
         * Fully releases all WebGL contexts, textures, buffers, and attached streams.
         */
        destroy() {
            this.stop();
            const gl = this.gl;
            
            if (this.pipeline) {
                this.pipeline.forEach(fx => this.cleanupEffectResources(fx.id));
                this.pipeline = [];
            }
            if (this.vectorCanvases) {
                Object.keys(this.vectorCanvases).forEach(id => this.cleanupEffectResources(id));
                this.vectorCanvases = null;
            }
            if (this.overlayVideos) {
                Object.keys(this.overlayVideos).forEach(id => this.stopVideoOverlay(id));
                this.overlayVideos = null;
            }
            this.overlaySizes = {};
            this.onOverlayLoaded = null;
            this.onOverlaySourcesChanged = null;
            
            if (gl) {
                [this.textureA, this.textureB, this.videoTexture, this.lutTexture, this.asciiTexture].forEach(t => t && gl.deleteTexture(t));
                this.textureA = this.textureB = this.videoTexture = this.lutTexture = this.asciiTexture = null;
                
                if (this.overlayTextures) {
                    Object.values(this.overlayTextures).forEach(t => t && gl.deleteTexture(t));
                    this.overlayTextures = {};
                }
                if (this.gradientTextures) {
                    Object.values(this.gradientTextures).forEach(t => t && gl.deleteTexture(t));
                    this.gradientTextures = {};
                }
                
                [this.fboA, this.fboB].forEach(f => f && gl.deleteFramebuffer(f));
                this.fboA = this.fboB = null;
                
                [this.positionBuffer, this.texCoordBufferVideo, this.texCoordBufferFBO].forEach(b => b && gl.deleteBuffer(b));
                this.positionBuffer = this.texCoordBufferVideo = this.texCoordBufferFBO = null;
                
                Object.values(this.programs).forEach(p => p && gl.deleteProgram(p));
                this.programs = {};
                this.programCache = {};
                
                if (this.vaoVideo) { gl.deleteVertexArray(this.vaoVideo); this.vaoVideo = null; }
                if (this.vaoFBO) { gl.deleteVertexArray(this.vaoFBO); this.vaoFBO = null; }
                
                const ext = gl.getExtension('WEBGL_lose_context');
                if (ext) ext.loseContext();
                this.gl = null;
            }
            
            this.canvas.remove();
        }

        loadOverlay(url, fxId) {
            const gl = this.gl;
            const targetUrl = saveBase64ToCache(url);
            const localPath = fileUrlToLocalPath(targetUrl);
            const fxInit = this.pipeline.find(f => f.id === fxId);
            if (fxInit) {
                fxInit.params.image = targetUrl;
                if (localPath && (!fxInit.params.image_path || !/[\\/]/.test(fxInit.params.image_path))) {
                    fxInit.params.image_path = localPath;
                }
            }
            const img = new Image();
            img.onload = () => {
                // The renderer may have been destroyed (window closed) while the image was loading
                if (!this.gl || gl !== this.gl) return;
                // Update effect params with aspect ratio and source URL/data
                const fx = this.pipeline.find(f => f.id === fxId);
                const imgW = img.naturalWidth || img.width;
                const imgH = img.naturalHeight || img.height;
                if (!this.overlaySizes) this.overlaySizes = {};
                if (imgW > 0 && imgH > 0) this.overlaySizes[fxId] = { width: imgW, height: imgH };
                if (fx) {
                    fx.params.u_img_ratio = imgH > 0 ? (imgW / imgH) : 1;
                    fx.params.image = targetUrl;
                    if (localPath && (!fx.params.image_path || !/[\\/]/.test(fx.params.image_path))) {
                        fx.params.image_path = localPath;
                    }
                }

                if (this.overlayTextures[fxId]) gl.deleteTexture(this.overlayTextures[fxId]);
                const tex = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
                gl.generateMipmap(gl.TEXTURE_2D);
                this.overlayTextures[fxId] = tex;
                if (typeof this.onOverlayLoaded === 'function') this.onOverlayLoaded(fxId);
                if (typeof this.onOverlaySourcesChanged === 'function') this.onOverlaySourcesChanged();
            };
            img.src = targetUrl;
        }

        updateAsciiAtlas(charStr) {
            const gl = this.gl;
            if (!charStr) charStr = ' .:-=+*#%@';
            const chars = Array.from(charStr);
            const num = chars.length;
            const size = 64;
            
            const canvas = document.createElement('canvas');
            canvas.width = num * size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            
            ctx.fillStyle = 'white';
            ctx.font = `${size * 0.8}px monospace, "Segoe UI Emoji", "Apple Color Emoji", sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            
            chars.forEach((char, i) => {
                ctx.fillText(char, (i + 0.5) * size, size * 0.5);
            });
            
            if (this.asciiTexture) {
                gl.deleteTexture(this.asciiTexture);
            }
            this.asciiTexture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, this.asciiTexture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            
            this.asciiCharCount = num;
        }

        updateGradientTexture(gradStr, fxId) {
            const gl = this.gl;
            if (!this.gradientTextures) this.gradientTextures = {};
            
            const canvas = document.createElement('canvas');
            canvas.width = 256; canvas.height = 1;
            const ctx = canvas.getContext('2d');
            
            const grad = ctx.createLinearGradient(0, 0, 256, 0);
            let stops = [];
            const metaMatch = gradStr.match(/\/\*\s*pcmc_grad_meta:(.*?)\*\//);
            if (metaMatch) {
                try {
                    const parsed = JSON.parse(metaMatch[1]);
                    if (parsed.stops) stops = parsed.stops;
                    else if (parsed.color1 && parsed.color2) stops = [{ color: parsed.color1, pos: 0 }, { color: parsed.color2, pos: 100 }];
                } catch(e) {}
            }
            if (stops.length === 0) {
                const stopRegex = /(rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}|[a-zA-Z]+)\s+([0-9.]+)%/g;
                let match;
                while ((match = stopRegex.exec(gradStr)) !== null) {
                    stops.push({ color: match[1], pos: parseFloat(match[2]) });
                }
            }
            if (stops.length === 0) stops = [{ color: '#000000', pos: 0 }, { color: '#ffffff', pos: 100 }];
            
            stops.sort((a, b) => a.pos - b.pos);
            stops.forEach(s => {
                let normalizedPos = Math.max(0, Math.min(100, s.pos)) / 100;
                grad.addColorStop(normalizedPos, s.color);
            });
            
            ctx.fillStyle = grad;
            ctx.fillRect(0, 0, 256, 1);
            
            if (this.gradientTextures[fxId]) gl.deleteTexture(this.gradientTextures[fxId]);
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            
            this.gradientTextures[fxId] = tex;
        }

        startVideoOverlay(stream, fxId) {
            const gl = this.gl;
            if (!this.overlayVideos) this.overlayVideos = {};
            if (!this.overlayTextures) this.overlayTextures = {};
            
            if (this.overlayVideos[fxId]) {
                const oldVideo = this.overlayVideos[fxId];
                if (oldVideo.srcObject) {
                    oldVideo.srcObject.getTracks().forEach(track => track.stop());
                }
                oldVideo.remove();
            }
            
            const video = document.createElement('video');
            video.srcObject = stream;
            video.autoplay = true;
            video.playsInline = true;
            video.muted = true;
            video.loop = true;
            video.play().catch(err => console.error('[DualViewport] Video play error:', err));
            this.overlayVideos[fxId] = video;
            
            if (!this.overlayTextures[fxId]) {
                const tex = gl.createTexture();
                gl.bindTexture(gl.TEXTURE_2D, tex);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
                this.overlayTextures[fxId] = tex;
            }
            
            video.onloadedmetadata = () => {
                const fx = this.pipeline.find(f => f.id === fxId);
                if (fx) {
                    fx.params.u_img_ratio = video.videoWidth / video.videoHeight;
                    if (this.updateFilters) this.updateFilters();
                }
            };
        }

        stopVideoOverlay(fxId) {
            if (this.overlayVideos && this.overlayVideos[fxId]) {
                const video = this.overlayVideos[fxId];
                if (video.srcObject) {
                    video.srcObject.getTracks().forEach(track => track.stop());
                }
                video.remove();
                delete this.overlayVideos[fxId];
            }
            if (this.overlayTextures && this.overlayTextures[fxId]) {
                this.gl.deleteTexture(this.overlayTextures[fxId]);
                delete this.overlayTextures[fxId];
            }
        }

        removeOverlayTexture(fxId) {
            this.cleanupEffectResources(fxId);
        }

        /**
         * Deactivates the WebGL canvas, cancels RAF, and restores native video rendering.
         */
        stop() {
            this.isActive = false;
            if (this.rafId) {
                cancelAnimationFrame(this.rafId);
                this.rafId = null;
            }
            this.canvas.style.display = 'none';
            this.video.style.opacity = '1';
        }

        /**
         * Captures the current layer frame as a PNG data URL.
         * Falls back directly to the live <video> stream when WebGL is auto-sleeping (0 active effects).
         * @returns {string | null}
         */
        snapshot() {
            if (this.isActive && this.canvas && this.canvas.width > 0 && this.canvas.height > 0) {
                return this.canvas.toDataURL('image/png');
            }
            const video = this.video;
            if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
                const tmp = document.createElement('canvas');
                tmp.width = video.videoWidth;
                tmp.height = video.videoHeight;
                const ctx = tmp.getContext('2d');
                if (!ctx) return null;
                ctx.drawImage(video, 0, 0, tmp.width, tmp.height);
                return tmp.toDataURL('image/png');
            }
            return null;
        }

        /**
         * Uploads the latest video frame to GPU texture only when a new frame is ready.
         * Prevents redundant PCI-e bus transfers and GPU memory stalls.
         */
        uploadVideoTextureIfNeeded() {
            const video = this.video;
            if (!video || video.readyState < 2) return;

            let needsUpload = false;
            if (video.requestVideoFrameCallback) {
                needsUpload = this._hasNewVideoFrame || (this._lastUploadedFrame === -1);
            } else if (video.getVideoPlaybackQuality) {
                const q = video.getVideoPlaybackQuality();
                needsUpload = (q.totalVideoFrames !== this._lastUploadedFrame);
            } else {
                needsUpload = (video.currentTime !== this._lastVideoTime || this._lastUploadedFrame === -1);
            }

            if (!needsUpload) return;

            const gl = this.gl;
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, this.videoTexture);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);

            this._hasNewVideoFrame = false;
            this._lastVideoTime = video.currentTime;
            if (video.getVideoPlaybackQuality) {
                this._lastUploadedFrame = video.getVideoPlaybackQuality().totalVideoFrames;
            } else {
                this._lastUploadedFrame = 1;
            }
        }

        /**
         * Updates and binds video stream or static texture overlay.
         * Throttles video overlay uploads to 30fps to conserve GPU bandwidth.
         * @param {Object} fx
         */
        bindOverlayOrVideoTexture(fx) {
            const gl = this.gl;
            if (this.overlayVideos && this.overlayVideos[fx.id]) {
                const video = this.overlayVideos[fx.id];
                if (video.readyState >= video.HAVE_CURRENT_DATA) {
                    const now = performance.now();
                    if (!this._lastUploadTime) this._lastUploadTime = {};
                    const lastTime = this._lastUploadTime[fx.id] || 0;
                    if (now - lastTime >= 33.3) {
                        const tex = this.overlayTextures[fx.id];
                        if (tex) {
                            gl.activeTexture(gl.TEXTURE2);
                            gl.bindTexture(gl.TEXTURE_2D, tex);
                            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
                        }
                        this._lastUploadTime[fx.id] = now;
                    }
                }
            }
            const tex = this.overlayTextures[fx.id];
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, tex || null);
        }

        /**
         * Updates and binds gradient 1D texture for gradient map shader.
         * @param {Object} fx
         */
        bindGradientMapTexture(fx) {
            const gl = this.gl;
            if (!this.gradientTextures) this.gradientTextures = {};
            if (!this.lastGradientStr) this.lastGradientStr = {};
            const gradStr = fx.params.u_gradient || 'linear-gradient(to right, #000000 0%, #ffffff 100%)';
            if (!this.gradientTextures[fx.id] || this.lastGradientStr[fx.id] !== gradStr) {
                this.updateGradientTexture(gradStr, fx.id);
                this.lastGradientStr[fx.id] = gradStr;
            }
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, this.gradientTextures[fx.id]);
        }

        /**
         * Binds texture units and special sampler targets for the active shader pass.
         * @param {Object} fx - Effect configuration
         * @param {Object} cache - Uniform location cache
         * @param {WebGLTexture} inputTex - Source texture from previous pass or video
         * @param {boolean} isVideoInput - Whether the source is raw video
         */
        bindShaderInputs(fx, cache, inputTex, isVideoInput) {
            const gl = this.gl;

            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, inputTex);
            gl.uniform1i(cache['u_image'], 0);

            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, null);
            gl.bindTexture(gl.TEXTURE_3D, null);
            gl.activeTexture(gl.TEXTURE2);
            gl.bindTexture(gl.TEXTURE_2D, null);

            gl.activeTexture(gl.TEXTURE3);
            gl.bindTexture(gl.TEXTURE_2D, this.videoTexture);

            if (cache['u_lut']) gl.uniform1i(cache['u_lut'], 1);
            if (cache['u_overlay']) gl.uniform1i(cache['u_overlay'], 2);
            if (cache['u_asciiAtlas']) gl.uniform1i(cache['u_asciiAtlas'], 2);
            if (cache['u_originalVideo']) gl.uniform1i(cache['u_originalVideo'], 3);
            if (cache['u_gradientTex']) gl.uniform1i(cache['u_gradientTex'], 2);

            if (fx.type === 'lut' && this.lutTexture) {
                gl.activeTexture(gl.TEXTURE1);
                gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
                fx.params.u_lutSize = this.currentLutSize;
            } else if (fx.type === 'overlay' || fx.type === 'paint' || fx.type === 'crop_mask') {
                this.bindOverlayOrVideoTexture(fx);
            } else if (fx.type === 'ascii') {
                if (!this.asciiTexture || this.lastAsciiText !== fx.params.u_chars) {
                    this.updateAsciiAtlas(fx.params.u_chars);
                    this.lastAsciiText = fx.params.u_chars;
                }
                gl.activeTexture(gl.TEXTURE2);
                gl.bindTexture(gl.TEXTURE_2D, this.asciiTexture);
                fx.params.u_charCount = this.asciiCharCount || 10;
            } else if (fx.type === 'gradient_map') {
                this.bindGradientMapTexture(fx);
            }
        }

        /**
         * Transfers uniform variables to GPU program.
         * @param {Object} fx
         * @param {Object} cache
         */
        applyShaderUniforms(fx, cache, isVideoInput = false) {
            const gl = this.gl;
            if (cache['u_resolution']) gl.uniform2f(cache['u_resolution'], this.canvas.width, this.canvas.height);
            if (cache['u_time']) gl.uniform1f(cache['u_time'], performance.now() / 1000);
            if (cache['u_flipHistory']) gl.uniform1i(cache['u_flipHistory'], 0);
            if (cache['u_srcIsVideo']) gl.uniform1i(cache['u_srcIsVideo'], isVideoInput ? 1 : 0);

            const def = EFFECT_DEFS[fx.type];
            const uDefs = def.uniforms || {};

            Object.keys(uDefs).forEach(uName => {
                // Renderer-owned uniforms were set above; setting them again with uniform1f
                // raised GL_INVALID_OPERATION ("Uniform size does not match") every frame.
                if (COMMON_UNIFORMS.includes(uName)) return;
                const loc = cache[uName];
                if (!loc) return;
                const defType = uDefs[uName].type;
                if (defType === 'gradient' || defType === 'text' || String(defType).startsWith('sampler')) return;

                let val = fx.params[uName];
                if (val === undefined) val = uDefs[uName].default;
                if (val === undefined) val = (defType === 'boolean') ? false : 0.0;

                if (defType === 'vec3' && Array.isArray(val)) {
                    gl.uniform3fv(loc, val);
                } else if (defType === 'vec2' && Array.isArray(val)) {
                    gl.uniform2fv(loc, val);
                } else if (defType === 'vec4' && Array.isArray(val)) {
                    gl.uniform4fv(loc, val);
                } else if (String(defType).startsWith('vec')) {
                    return; // vector uniform without a valid array value: leave it at its last value
                } else if (defType === 'boolean') {
                    gl.uniform1f(loc, val ? 1.0 : 0.0);
                } else if (defType === 'int') {
                    gl.uniform1i(loc, parseInt(val) || 0);
                } else {
                    gl.uniform1f(loc, typeof val === 'number' ? val : parseFloat(val) || 0.0);
                }
            });
        }

        /**
         * Renders the ping-pong FBO pipeline for the given active effect indices.
         * @param {number[]} enabledIndices
         */
        executePipelinePasses(enabledIndices) {
            const gl = this.gl;
            let inputTex = this.videoTexture;
            let count = 0;

            enabledIndices.forEach((pipelineIdx, i) => {
                const fx = this.pipeline[pipelineIdx];
                const prog = this.getProgram(fx.type);
                if (!prog) return;

                const cache = this.programCache[fx.type];
                const isVideoInput = (inputTex === this.videoTexture);

                gl.bindVertexArray(isVideoInput ? this.vaoVideo : this.vaoFBO);

                const isLast = (i === enabledIndices.length - 1);
                const destFbo = isLast ? null : (count % 2 === 0 ? this.fboA : this.fboB);

                gl.bindFramebuffer(gl.FRAMEBUFFER, destFbo);
                gl.colorMask(true, true, true, true);
                const clipAlpha = this.clipToAlpha !== false;
                gl.clearColor(0, 0, 0, clipAlpha ? 0.0 : 1.0);
                gl.clear(gl.COLOR_BUFFER_BIT);
                gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
                gl.useProgram(prog);

                this.bindShaderInputs(fx, cache, inputTex, isVideoInput);
                this.applyShaderUniforms(fx, cache, isVideoInput);

                if (!clipAlpha) {
                    // Explicit alpha-authoring effects still work even when Clip Mask Mode is turned off.
                    const allowAlpha = (fx.type === 'restore_alpha' || fx.type === 'chroma_key' || fx.type === 'crop_mask' || fx.type === 'paint');
                    gl.colorMask(true, true, true, allowAlpha);
                }

                gl.drawArrays(gl.TRIANGLES, 0, 6);

                inputTex = (count % 2 === 0 ? this.textureA : this.textureB);
                count++;
            });

            gl.bindVertexArray(null);
        }

        /**
         * Renders one frame of the currently enabled shader pipeline synchronously
         * without stopping the renderer or scheduling an extra requestAnimationFrame.
         * @returns {boolean} true if a frame was rendered
         */
        renderSingleFrame() {
            const enabledIndices = [];
            for (let i = this.pipeline.length - 1; i >= 0; i--) {
                if (this.pipeline[i].enabled) enabledIndices.push(i);
            }
            if (enabledIndices.length === 0) return false;
            const gl = this.gl;
            if (!gl || !this.video) return false;

            const targetW = this.canvas.clientWidth;
            const targetH = this.canvas.clientHeight;
            if (targetW > 0 && targetH > 0 && (this.canvas.width !== targetW || this.canvas.height !== targetH)) {
                this.canvas.width = targetW;
                this.canvas.height = targetH;
                this.resizeFBO(targetW, targetH);
                gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
            }

            this.uploadVideoTextureIfNeeded();
            this.executePipelinePasses(enabledIndices);
            return true;
        }

        /**
         * Executes the active shader pipeline pass on the current video frame.
         */
        render() {
            if (!this.isActive) return;

            if (!this.video || !this.video.isConnected) {
                this.stop();
                return;
            }

            // Put WebGL renderer to sleep immediately if no effects are active
            if (!this.renderSingleFrame()) {
                this.stop();
                return;
            }

            this.rafId = requestAnimationFrame(() => this.render());
        }
    }

    // ==========================================
    // === SECTION 4: STATE & UTILITIES ===
    // ==========================================

    /**
     * DOM Creation Helper
     */
    const createEl = (tag, options = {}, parent = null) => {
        const el = document.createElement(tag);
        const { style, text, html, events, ...attrs } = options;
        if (style) Object.assign(el.style, style);
        if (text !== undefined) el.textContent = text;
        if (html !== undefined) el.innerHTML = html;
        if (events) {
            Object.keys(events).forEach(evt => el.addEventListener(evt, events[evt]));
        }
        Object.assign(el, attrs);
        if (parent) parent.appendChild(el);
        return el;
    };

    // Global state to manage the viewport and rendering
    const state = {
        viewport: null,
        videoContainer: null,
        compositionView: null,
        sourceCanvas: null,
        mainViewport: null, // Reference to the main Plasticity viewport element
        stream: null,
        isFitted: false,
        resizeObserver: null,
        layers: [], // Array of layer objects
        isGlobalTransform: false, // Toggle for linked positioning
        selectedLayerIndex: 0, // Index of the currently selected layer for manipulation
        isGhost: false,
        originalRect: null,
        ui: {},
        isOverlay: true, // Controls z-index depth
        aspectRatio: 16 / 9
    };

    /**
     * Maps CSS blend modes to SVG feBlend modes.
     * @param {string} mode
     * @returns {string}
     */
    const mapToSvgBlendMode = (mode) => {
        const supported = ['normal', 'multiply', 'screen', 'darken', 'lighten'];
        return supported.includes(mode) ? mode : 'normal';
    };

    /**
     * Creates or updates SVG filters for alpha-masking tinting.
     * Uses feBlend for color mixing and feComposite arithmetic for intensity.
     * @param {number} layerIndex
     * @param {string} hexColor
     * @param {string} mode - CSS blend mode
     * @param {number} intensity - 0.0 to 1.0
     */
    const updateSvgFilter = (layerIndex, hexColor, mode, intensity) => {
        let svgContainer = document.getElementById('dual-viewport-svg-filters');
        if (!svgContainer) {
            svgContainer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svgContainer.id = 'dual-viewport-svg-filters';
            Object.assign(svgContainer.style, { position: 'absolute', width: '0', height: '0', pointerEvents: 'none' });
            document.body.appendChild(svgContainer);
        }

        const filterId = `dv-clip-filter-${layerIndex}`;
        let filter = document.getElementById(filterId);
        const svgMode = mapToSvgBlendMode(mode);
        const k2 = 1 - intensity;
        const k3 = intensity;
        
        if (!filter) {
            filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
            filter.id = filterId;
            filter.innerHTML = `
                <feFlood result="FLOOD" flood-color="${hexColor}" />
                <feBlend in="SourceGraphic" in2="FLOOD" mode="${svgMode}" result="BLENDED" />
                <feComposite in="SourceGraphic" in2="BLENDED" operator="arithmetic" k2="${k2}" k3="${k3}" result="MIXED" />
                <feComposite in="MIXED" in2="SourceGraphic" operator="in" />
            `;
            svgContainer.appendChild(filter);
        } else {
            const flood = filter.querySelector('feFlood');
            const blend = filter.querySelector('feBlend');
            const composite = filter.querySelector('feComposite[operator="arithmetic"]');
            if (flood) flood.setAttribute('flood-color', hexColor);
            if (blend) blend.setAttribute('mode', svgMode);
            if (composite) { composite.setAttribute('k2', k2); composite.setAttribute('k3', k3); }
        }
    };

    /**
     * Creates or updates SVG Bloom filter.
     * Chain: Source -> Threshold (ColorMatrix) -> Blur -> Composite (Intensity) -> Blend (Screen)
     */
    const updateBloomFilter = (layerIndex, enabled, threshold, radius, intensity) => {
        let svgContainer = document.getElementById('dual-viewport-svg-filters');
        if (!svgContainer) return; // Should be created by updateSvgFilter or init

        const filterId = `dv-bloom-filter-${layerIndex}`;
        let filter = document.getElementById(filterId);

        if (!enabled) {
            if (filter) filter.remove();
            return;
        }

        // Matrix to subtract threshold: R' = R - T, etc.
        // 1 0 0 0 -T
        const tVal = -parseFloat(threshold);
        const matrixValues = `1 0 0 0 ${tVal}  0 1 0 0 ${tVal}  0 0 1 0 ${tVal}  0 0 0 1 0`;

        if (!filter) {
            filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
            filter.id = filterId;
            // Ensure filter region covers the blur
            filter.setAttribute('x', '-50%');
            filter.setAttribute('y', '-50%');
            filter.setAttribute('width', '200%');
            filter.setAttribute('height', '200%');
            svgContainer.appendChild(filter);
        }

        filter.innerHTML = `
            <feColorMatrix in="SourceGraphic" type="matrix" values="${matrixValues}" result="BRIGHT" />
            <feGaussianBlur in="BRIGHT" stdDeviation="${radius}" result="BLUR" />
            <feComponentTransfer in="BLUR" result="BOOSTED">
                <feFuncR type="linear" slope="${intensity}" />
                <feFuncG type="linear" slope="${intensity}" />
                <feFuncB type="linear" slope="${intensity}" />
            </feComponentTransfer>
            <feBlend in="SourceGraphic" in2="BOOSTED" mode="screen" />
        `;
    };

    const createLayerConfig = (visible = true) => ({
        visible: visible,
        opacity: 1.0,
        blendMode: 'normal', // Layer mixing mode
        bgColor: '#000000',
        bgOpacity: 0.0,
        tintColor: '#ff0000',
        tintOpacity: 0.0,
        tintMode: 'normal',
        brightness: 1.0,
        contrast: 1.0,
        saturation: 1.0,
        invert: false,
        isClipping: true,
        zoom: 1.0,
        panX: 0,
        panY: 0,
        paused: false
    });

    /**
     * Updates the video transform (scale & translate).
     */
    const updateVideoTransform = () => {
        state.layers.forEach(layer => {
            if (layer.video) {
                layer.video.style.transform = `translate(${layer.config.panX}px, ${layer.config.panY}px) scale(${layer.config.zoom})`;
            }
        });
    };

    /**
     * Toggles Ghost Mode, making the window click-through except for controls.
     * @param {boolean} enabled - The desired state for ghost mode.
     */
    const setGhostMode = (enabled) => {
        state.isGhost = enabled;
        const { viewport, ui } = state;
        if (!viewport || !ui.controlsPanel || !ui.ghostBtn || !ui.globalRow) return;

        if (enabled) {
            viewport.style.pointerEvents = 'none';
            ui.ghostBtn.style.pointerEvents = 'auto';
            ui.ghostBtn.classList.add('active');
            ui.ghostBtn.style.background = 'rgb(var(--accent-500))';
            // Hide layer controls, show only the global row and stats row
            Array.from(ui.controlsPanel.children).forEach(c => {
                if (c !== ui.globalRow && c !== ui.statsRow) c.style.display = 'none';
            });
        } else {
            viewport.style.pointerEvents = 'auto';
            ui.ghostBtn.classList.remove('active');
            ui.ghostBtn.style.background = 'rgba(0,0,0,0.3)';
            // Show all controls
            Array.from(ui.controlsPanel.children).forEach(c => {
                if (c !== ui.globalRow) c.style.display = 'flex';
            });
        }
    };

    /**
     * Toggles native Picture-in-Picture mode for the selected layer.
     * @returns {Promise<void>}
     */
    const togglePiP = async () => {
        if (!document.pictureInPictureEnabled || !state.viewport) return;

        const activeLayer = state.layers[state.selectedLayerIndex];
        const video = activeLayer?.video;

        if (!video) return;
        
        const onLeavePiP = () => {
            setGhostMode(false);
            if (state.originalRect) {
                Object.assign(state.viewport.style, state.originalRect);
                state.originalRect = null;
            }
            
            // Reset PiP visibility state
            state.viewport.style.opacity = '';
            state.viewport.style.transition = '';
            state.viewport.onmouseenter = null;
            state.viewport.onmouseleave = null;
            
            video.removeEventListener('leavepictureinpicture', onLeavePiP);
        };

        try {
            if (document.pictureInPictureElement) {
                await document.exitPictureInPicture();
            } else {
                state.originalRect = { width: state.viewport.style.width, height: state.viewport.style.height, top: state.viewport.style.top, left: state.viewport.style.left, bottom: state.viewport.style.bottom, right: state.viewport.style.right, };
                setGhostMode(true);
                await new Promise(r => setTimeout(r, 0));
                state.viewport.style.height = `${state.ui.controlsPanel.offsetHeight + 10}px`;
                state.viewport.style.width = `${state.ui.controlsPanel.offsetWidth + 10}px`;
                
                // PiP Invisibility: Hide controls, show on hover
                state.viewport.style.transition = 'opacity 0.3s ease';
                state.viewport.style.opacity = '0';
                state.viewport.style.pointerEvents = 'auto'; // Enable hover interaction
                
                state.viewport.onmouseenter = () => state.viewport.style.opacity = '1';
                state.viewport.onmouseleave = () => state.viewport.style.opacity = '0';
                
                video.addEventListener('leavepictureinpicture', onLeavePiP);
                await video.requestPictureInPicture();
            }
        } catch (e) {
            console.log('%c[PCMC] %c[DualViewport] PiP failed:', 'color: #f59e0b; font-weight: bold;', 'color: white;', e);
            onLeavePiP();
        }
    };

    /**
     * Composites all visible layers into a single high-quality canvas.
     * @returns {HTMLCanvasElement|null}
     */
    const captureComposite = () => {
        const firstLayer = state.layers[0];
        if (!firstLayer || !firstLayer.video) return null;
        const width = firstLayer.video.videoWidth || firstLayer.video.clientWidth || 1920;
        const height = firstLayer.video.videoHeight || firstLayer.video.clientHeight || 1080;

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        ctx.clearRect(0, 0, width, height);

        const containerWidth = state.videoContainer.clientWidth || 800;
        const containerHeight = state.videoContainer.clientHeight || 450;
        const factorX = width / containerWidth;
        const factorY = height / containerHeight;

        state.layers.forEach((layer) => {
            if (!layer.config.visible) return;

            ctx.save();

            ctx.globalAlpha = layer.config.opacity !== undefined ? parseFloat(layer.config.opacity) : 1.0;

            if (layer.config.blendMode && layer.config.blendMode !== 'normal') {
                ctx.globalCompositeOperation = layer.config.blendMode;
            } else {
                ctx.globalCompositeOperation = 'source-over';
            }

            // Apply transformations (zoom & pan)
            const zoom = layer.config.zoom || 1.0;
            const panX = (layer.config.panX || 0) * factorX;
            const panY = (layer.config.panY || 0) * factorY;

            const centerX = width / 2;
            const centerY = height / 2;

            ctx.translate(centerX + panX, centerY + panY);
            ctx.scale(zoom, zoom);
            ctx.translate(-centerX, -centerY);

            // Draw background color if active
            if (layer.config.bgOpacity > 0 && layer.config.bgColor) {
                ctx.save();
                ctx.fillStyle = layer.config.bgColor;
                ctx.globalAlpha = ctx.globalAlpha * layer.config.bgOpacity;
                ctx.fillRect(0, 0, width, height);
                ctx.restore();
            }

            // Draw layer onto a temporary canvas to apply filters and tint
            const layerCanvas = document.createElement('canvas');
            layerCanvas.width = width;
            layerCanvas.height = height;
            const lCtx = layerCanvas.getContext('2d');
            if (lCtx) {
                let filterStr = '';
                if (layer.config.brightness !== 1.0) filterStr += `brightness(${layer.config.brightness}) `;
                if (layer.config.contrast !== 1.0) filterStr += `contrast(${layer.config.contrast}) `;
                if (layer.config.saturation !== 1.0) filterStr += `saturate(${layer.config.saturation}) `;
                if (layer.config.invert) filterStr += `invert(1) `;
                if (filterStr) lCtx.filter = filterStr.trim();

                const source = (layer.glRenderer && layer.glRenderer.isActive) ? layer.glRenderer.canvas : layer.video;
                lCtx.drawImage(source, 0, 0, width, height);

                // Draw tint if active
                if (layer.config.tintOpacity > 0 && layer.config.tintColor) {
                    lCtx.save();
                    if (layer.config.isClipping) {
                        lCtx.globalCompositeOperation = 'source-atop';
                    } else {
                        lCtx.globalCompositeOperation = layer.config.tintMode || 'normal';
                    }
                    lCtx.fillStyle = layer.config.tintColor;
                    lCtx.globalAlpha = layer.config.tintOpacity;
                    lCtx.fillRect(0, 0, width, height);
                    lCtx.restore();
                }

                ctx.drawImage(layerCanvas, 0, 0, width, height);
            }

            ctx.restore();
        });

        return canvas;
    };

    /**
     * Composites all layers and saves the resulting screenshot.
     */
    const saveScreenshot = () => {
        const canvas = captureComposite();
        if (!canvas) {
            showNotification(t('shot_failed'), 'error');
            return;
        }
        
        try {
            const dataUrl = canvas.toDataURL('image/png');
            const a = document.createElement('a');
            a.href = dataUrl;
            a.download = `viewport_screenshot_${Date.now()}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            showNotification(t('shot_saved'), 'success');
        } catch (e) {
            console.error('[DualViewport] Screenshot error:', e);
            showNotification(tf('shot_error', { msg: e.message }), 'error');
        }
    };

    /**
     * Updates the viewport position/size to match the source canvas.
     */
    const updateFit = () => {
        if (!state.isFitted || !state.sourceCanvas || !state.viewport) return;
        const rect = state.sourceCanvas.getBoundingClientRect();
        
        let x = rect.left;
        let y = rect.top;

        // If absolute (Underlay), adjust coordinates relative to the offset parent
        if (state.viewport.style.position === 'absolute') {
            const offsetParent = state.viewport.offsetParent || document.body;
            const parentRect = offsetParent.getBoundingClientRect();
            x -= parentRect.left;
            y -= parentRect.top;
        }

        // Use transform for sub-pixel positioning and exact dimensions to avoid rounding drift
        Object.assign(state.viewport.style, {
            top: '0px',
            left: '0px',
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            transform: `translate(${x}px, ${y}px)`
        });
    };

    /**
     * Cleans up and removes the mod viewport from the DOM.
     */
    const closeViewport = () => {
        window.removeEventListener('mousedown', closeColorPopupsOnOutsideClick, { capture: true });
        document.querySelectorAll('.pcmc-select').forEach(s => {
            if (s._pcmc_dropdown_close) s._pcmc_dropdown_close();
        });
        // Cancel AI requests in flight, drop interactive modes and popups owned by this window
        state.layers.forEach(l => { if (typeof l.abortAi === 'function') l.abortAi(); });
        stopDrawingMode(null);
        document.getElementById('pcmc-fx-gradient-popup')?.remove();
        if (document.pictureInPictureElement) {
            document.exitPictureInPicture().catch(() => {});
        }
        if (state.resizeObserver) {
            state.resizeObserver.disconnect();
            state.resizeObserver = null;
        }
        if (state.uiSyncObserver) {
            state.uiSyncObserver.disconnect();
            state.uiSyncObserver = null;
        }
        state.layers.forEach(l => l.glRenderer && l.glRenderer.destroy());
        window.removeEventListener('resize', updateFit);
        const svgContainer = document.getElementById('dual-viewport-svg-filters');
        if (svgContainer) svgContainer.remove();
        state.viewport?.remove();
        state.viewport = null;
        if (state.uiWrapper) {
            state.uiWrapper.remove();
            state.uiWrapper = null;
        }
        state.videoContainer = null;
        state.compositionView = null;
        state.isFitted = false;
        state.layers = [];
        if (state.stream) {
            state.stream.getTracks().forEach(t => t.stop());
            state.stream = null;
        }
    };

    /**
     * Extracts the solid background color of the Plasticity viewport.
     */
    const getViewportColor = () => {
        const canvas = document.querySelector('.viewport-canvas, canvas[data-engine]');
        if (canvas) {
            const canvasBg = window.getComputedStyle(canvas).backgroundColor;
            if (canvasBg && canvasBg !== 'rgba(0, 0, 0, 0)' && canvasBg !== 'transparent') {
                const match = canvasBg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
                if (match) return `rgb(${match[1]}, ${match[2]}, ${match[3]})`;
            }
        }
        const vpVar = window.getComputedStyle(document.documentElement).getPropertyValue('--viewport-bg').trim();
        if (vpVar) {
            if (vpVar.startsWith('#')) return vpVar.substring(0, 7); // Strip alpha
            return vpVar;
        }
        return '#212121';
    };

    /**
     * Dynamically updates the viewport wrapper background to transparent when a blend mode is active,
     * allowing the composite view to blend with the original viewport canvas behind it.
     */
    const updateWrapperBackground = () => {
        if (!state.viewport || !state.videoContainer) return;
        const layer0 = state.layers[0];
        const blendMode = layer0 ? (layer0.config.blendMode || 'normal') : 'normal';
        
        if (blendMode === 'normal') {
            const solidBgColor = getViewportColor();
            state.viewport.style.setProperty('background', solidBgColor, 'important');
            state.viewport.style.setProperty('background-color', solidBgColor, 'important');
            state.viewport.style.setProperty('backdrop-filter', 'none', 'important');
            state.viewport.style.setProperty('-webkit-backdrop-filter', 'none', 'important');
            state.viewport.style.setProperty('overflow', 'hidden', 'important');
            
            state.viewport.style.setProperty('mix-blend-mode', 'normal', 'important');
        } else {
            state.viewport.style.setProperty('background', 'transparent', 'important');
            state.viewport.style.setProperty('background-color', 'transparent', 'important');
            state.viewport.style.setProperty('backdrop-filter', 'none', 'important');
            state.viewport.style.setProperty('-webkit-backdrop-filter', 'none', 'important');
            state.viewport.style.setProperty('overflow', 'visible', 'important');
            
            state.viewport.style.setProperty('mix-blend-mode', blendMode, 'important');
        }
        
        if (state.videoContainer) {
            state.videoContainer.style.mixBlendMode = 'normal';
        }
    };

    // ==========================================
    // === SECTION 5: UI LAYOUT GENERATION ===
    // ==========================================

    /**
     * Creates the main floating wrapper.
     * @returns {HTMLElement}
     */
    const createWrapper = () => {
        const solidBgColor = getViewportColor();
        const wrapper = createEl('div', {
            className: 'pcmc-window',
            style: {
                position: 'fixed',
                bottom: '100px',
                right: '30px',
                width: '800px',
                height: '400px',
                minWidth: '300px',
                minHeight: '200px',
                zIndex: state.isOverlay ? '9000' : '5',
                cursor: 'grab',
                overflow: 'hidden',
                background: solidBgColor,
                backgroundColor: solidBgColor,
                backgroundImage: 'none',
                backdropFilter: 'none',
                WebkitBackdropFilter: 'none'
            }
        });
        
        state.aspectRatio = 16 / 9;
        const canvas = document.querySelector('.viewport-canvas, canvas[data-engine]');
        if (canvas && canvas.clientWidth && canvas.clientHeight) {
            state.aspectRatio = canvas.clientWidth / canvas.clientHeight;
        }
        // Корректируем стартовую высоту под реальные пропорции окна
        wrapper.style.height = Math.round(800 / state.aspectRatio) + 'px';

        // Кастомный элемент для изменения размера с сохранением пропорций
        const resizeHandle = createEl('div', {
            className: 'pcmc-resize-handle',
            html: '<svg viewBox="0 0 12 12" width="12" height="12" style="position:absolute; bottom:3px; right:3px; fill:rgb(var(--accent-500)); pointer-events:none;"><polygon points="12,0 12,12 0,12"/></svg>',
            style: {
                position: 'absolute', bottom: '0', right: '0',
                width: '20px', height: '20px',
                cursor: 'nwse-resize', zIndex: '9005'
            }
        }, wrapper);
        
        let isResizing = false;
        let startWidth, startX, startY;
        
        resizeHandle.addEventListener('mousedown', (e) => {
            e.stopPropagation(); e.preventDefault();
            isResizing = true;
            const rect = wrapper.getBoundingClientRect();
            startWidth = rect.width;
            startX = e.clientX;
            startY = e.clientY;
            
            const onMouseMove = (eMove) => {
                if (!isResizing) return;
                const dx = eMove.clientX - startX;
                const dy = eMove.clientY - startY;
                let newWidth = startWidth + Math.max(dx, dy * state.aspectRatio);
                
                if (newWidth < 300) newWidth = 300;
                let newHeight = newWidth / state.aspectRatio;
                if (newHeight < 200) {
                    newHeight = 200;
                    newWidth = newHeight * state.aspectRatio;
                }
                
                wrapper.style.width = `${newWidth}px`;
                wrapper.style.height = `${newHeight}px`;
            };
            
            const onMouseUp = () => {
                isResizing = false;
                document.removeEventListener('mousemove', onMouseMove);
                document.removeEventListener('mouseup', onMouseUp);
            };
            
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        });

        if (window.PCMC_UI && window.PCMC_UI.makeDraggable) {
            window.PCMC_UI.makeDraggable(wrapper, wrapper);
        }
        return wrapper;
    };

    /**
     * Creates the controls panel container.
     * @returns {HTMLElement}
     */
    const createControlsPanel = () => {
        const win = createEl('div', {
            className: 'pcmc-window',
            style: {
                position: 'absolute',
                bottom: '10px',
                right: '10px',
                padding: '4px 6px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
                zIndex: '9002',
                width: 'fit-content',
                minWidth: '420px'
            },
            onmousedown: (e) => e.stopPropagation()
        });

        // Top-Center Vertical Resize Handle — targets active layer's fxSettingsRow
        const resizeHandle = document.createElement('div');
        Object.assign(resizeHandle.style, {
            position: 'absolute',
            top: '0',
            left: '0',
            width: '100%',
            height: '6px',
            cursor: 'ns-resize',
            zIndex: '9999',
            background: 'transparent'
        });
        resizeHandle.title = 'Resize FX panel height (Drag up/down)';

        let isResizing = false;
        let startY = 0, startH = 0, resizeTarget = null;

        resizeHandle.onmousedown = (e) => {
            e.stopPropagation();
            e.preventDefault();
            const activeLayer = state.layers && state.layers[state.selectedLayerIndex];
            resizeTarget = activeLayer && activeLayer.ui && activeLayer.ui.fxSettingsRow;
            if (!resizeTarget || resizeTarget.offsetHeight === 0) return;
            isResizing = true;
            startY = e.clientY;
            startH = resizeTarget.offsetHeight;

            const onMouseMove = (moveEvt) => {
                if (!isResizing || !resizeTarget) return;
                const dy = startY - moveEvt.clientY;
                resizeTarget.style.height = `${Math.max(150, startH + dy)}px`;
            };

            const onMouseUp = () => {
                isResizing = false;
                resizeTarget = null;
                window.removeEventListener('mousemove', onMouseMove);
                window.removeEventListener('mouseup', onMouseUp);
            };

            window.addEventListener('mousemove', onMouseMove);
            window.addEventListener('mouseup', onMouseUp);
        };

        win.appendChild(resizeHandle);
        return win;
    };

    /**
     * Creates a single layer with video and tint elements.
     * @param {number} index
     * @param {MediaStream} stream
     * @returns {Object}
     */
    const createLayer = (index, stream) => {
        const layerContainer = createEl('div', {
            style: {
                position: 'absolute', top: '0', left: '0', width: '100%', height: '100%',
                pointerEvents: 'none', mixBlendMode: 'normal', backgroundColor: 'transparent', zIndex: index
            }
        });

        const contentWrapper = createEl('div', {
            style: {
                position: 'absolute', top: '0', left: '0', width: '100%', height: '100%',
                pointerEvents: 'none', isolation: 'isolate'
            }
        }, layerContainer);

        const video = createEl('video', {
            style: {
                position: 'absolute', top: '0', left: '0', width: '100%', height: '100%',
                objectFit: 'fill', pointerEvents: 'none'
            },
            muted: true,
            autoplay: true,
            srcObject: stream
        }, contentWrapper);

        const tint = createEl('div', {
            style: {
                position: 'absolute', top: '0', left: '0', width: '100%', height: '100%',
                pointerEvents: 'none', zIndex: '1', mixBlendMode: 'normal', backgroundColor: 'transparent'
            }
        }, contentWrapper);

        const config = createLayerConfig(index === 0);
        // Initialize WebGL Renderer (Lazy load logic handled in UI)
        const glRenderer = new VideoGLRenderer(video, contentWrapper, index);
        glRenderer.clipToAlpha = config.isClipping;

        return {
            id: index,
            container: layerContainer,
            contentWrapper: contentWrapper,
            video: video,
            glRenderer: glRenderer,
            tint: tint,
            config: config
        };
    };

    /**
     * Creates the header row for the controls panel.
     * @returns {HTMLElement}
     */
    const createHeaderRow = () => {
        const headerRow = document.createElement('div');
        headerRow.className = 'pcmc-scroll-area pcmc-layer-header-row';
        Object.assign(headerRow.style, {
            display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '8px', width: '100%',
            paddingTop: '0px', paddingBottom: '2px', marginTop: '0px', marginBottom: '0px',
            borderBottom: '1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1))',
            paddingRight: '4px', boxSizing: 'border-box', color: 'rgb(var(--neutral-300))', fontSize: '10px', fontWeight: 'bold', lineHeight: '1.15',
            userSelect: 'none', overflowX: 'auto', whiteSpace: 'nowrap', flexShrink: '0', flexGrow: '0'
        });

        const mkHead = (txt, w) => {
            const d = document.createElement('div');
            d.textContent = txt;
            Object.assign(d.style, { width: w, minWidth: w, textAlign: 'center', flexShrink: '0', overflow: 'hidden', textOverflow: 'ellipsis' });
            return d;
        };

        headerRow.appendChild(mkHead(t('col_vis'), '30px'));
        headerRow.appendChild(mkHead(t('col_num'), '20px'));
        headerRow.appendChild(mkHead(t('col_pause'), '30px'));
        headerRow.appendChild(mkHead('', '8px'));
        headerRow.appendChild(mkHead(t('col_zoom'), '110px'));
        headerRow.appendChild(mkHead('', '8px'));
        headerRow.appendChild(mkHead(t('col_bright'), '60px'));
        headerRow.appendChild(mkHead(t('col_contrast'), '60px'));
        headerRow.appendChild(mkHead(t('col_sat'), '60px'));
        headerRow.appendChild(mkHead(t('col_blend'), '90px'));
        headerRow.appendChild(mkHead(t('col_op'), '60px'));

        const fxHeaderGroup = document.createElement('div');
        Object.assign(fxHeaderGroup.style, { display: 'flex', gap: '2px', width: '62px', minWidth: '62px', flexShrink: '0' });
        fxHeaderGroup.appendChild(mkHead(t('col_clip'), '30px'));
        fxHeaderGroup.appendChild(mkHead(t('col_fx'), '30px'));
        headerRow.appendChild(fxHeaderGroup);

        headerRow.appendChild(mkHead(t('col_ai'), '30px'));
        headerRow.appendChild(mkHead(t('col_inv'), '30px'));

        return headerRow;
    };

    /**
     * Helper to create control buttons.
     * @returns {HTMLElement}
     */
    const createCtrlBtn = (icon, label, title, onClick, hoverColor = '#444', parent) => {
        const btn = document.createElement('button');
        btn.className = label ? 'pcmc-btn' : 'pcmc-icon-btn';
        btn.title = title;
        
        const iconSpan = document.createElement('span');
        iconSpan.style.display = 'inline-flex';
        iconSpan.style.alignItems = 'center';
        iconSpan.style.justifyContent = 'center';
        iconSpan.innerHTML = icon;
        btn.appendChild(iconSpan);

        if (label) {
            const labelSpan = document.createElement('span');
            labelSpan.textContent = label;
            btn.appendChild(labelSpan);
        }

        btn.onclick = onClick;
        if (parent) parent.appendChild(btn);
        return btn;
    };

    /**
     * Creates a statistics row displaying Resolution and FPS.
     * @param {HTMLElement} parent - The container to append to.
     * @param {HTMLVideoElement} video - The video source to monitor.
     */
    const createStatsRow = (parent, video) => {
        const row = document.createElement('div');
        state.ui.statsRow = row;
        Object.assign(row.style, {
            display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            width: '100%', padding: '2px 4px', marginBottom: '2px',
            borderBottom: '1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1))', color: 'rgb(var(--accent-500))',
            fontSize: '10px', fontFamily: 'monospace', fontWeight: 'bold',
            userSelect: 'none', boxSizing: 'border-box',
            cursor: 'pointer', flexShrink: '0', flexGrow: '0'
        });
        row.title = 'Click to collapse';

        const resLabel = document.createElement('span');
        const fpsLabel = document.createElement('span');
        
        row.appendChild(resLabel);
        row.appendChild(fpsLabel);
        
        // Collapse logic
        let isCollapsed = false;
        row.onclick = () => {
            isCollapsed = !isCollapsed;
            resLabel.style.display = isCollapsed ? 'none' : 'inline';
            fpsLabel.style.display = isCollapsed ? 'none' : 'inline';
            row.style.justifyContent = isCollapsed ? 'center' : 'space-between';
        };
        
        // Insert at the very top
        parent.insertBefore(row, parent.firstChild);

        let lastTime = performance.now();
        let lastFrames = 0;

        const intervalId = setInterval(() => {
            if (!video.isConnected || !row.isConnected) {
                clearInterval(intervalId);
                return;
            }

            const now = performance.now();
            const delta = now - lastTime;
            if (delta <= 0) return;

            const q = video.getVideoPlaybackQuality ? video.getVideoPlaybackQuality() : { totalVideoFrames: 0, droppedVideoFrames: 0 };
            const fps = Math.round((q.totalVideoFrames - lastFrames) / (delta / 1000)); 
            
            resLabel.textContent = `${t('lbl_res')} ${video.videoWidth}x${video.videoHeight}`;
            fpsLabel.textContent = `${t('lbl_fps')} ${fps} | ${t('lbl_drop')} ${q.droppedVideoFrames}`;
            
            lastFrames = q.totalVideoFrames;
            lastTime = now;
        }, 1000);
    };

    /**
     * Displays a temporary startup message on the canvas.
     * @param {HTMLElement} parent
     */
    const showStartupMessage = (parent) => {
        const msg = document.createElement('div');
        Object.assign(msg.style, {
            position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
            padding: '12px 24px', background: 'rgba(0, 0, 0, 0.8)', color: '#fff',
            borderRadius: '8px', pointerEvents: 'none', zIndex: '100',
            textAlign: 'center', fontSize: '14px', fontWeight: '500',
            border: '1px solid #444', backdropFilter: 'blur(4px)',
            opacity: '0', transition: 'opacity 0.5s ease',
            whiteSpace: 'nowrap'
        });
        msg.textContent = t('msg_startup');
        parent.appendChild(msg);

        // Fade in + auto-enable Ghost while waiting
        requestAnimationFrame(() => {
            msg.style.opacity = '1';
            setGhostMode(true);
        });

        // Fade out, remove, and disable Ghost
        setTimeout(() => {
            msg.style.opacity = '0';
            setTimeout(() => {
                msg.remove();
                setGhostMode(false);
            }, 500);
        }, 3000);
    };

    /**
     * Toggles the floating viewport.
     */
    const hasCoreUi = () => Boolean(window.PCMC_UI
        && typeof window.PCMC_UI.convertSelect === 'function'
        && typeof window.PCMC_UI.createColorPicker === 'function');

    /**
     * Opens or closes the floating viewport.
     * Refuses to open without _PCMC_Core (selects and color pickers come from it) and
     * rolls back a half-built window, so the capture stream never stays running after an error.
     */
    const toggleViewport = () => {
        if (state.viewport) {
            return closeViewport();
        }
        if (!hasCoreUi()) {
            console.warn('[DualViewport] _PCMC_Core (PCMC_UI) is not loaded: the viewport window needs it. Enable _PCMC_Core and restart Plasticity.');
            return;
        }
        try {
            openViewport();
        } catch (e) {
            console.error('[DualViewport] Failed to open viewport:', e);
            state.viewport = state.viewport || state.pendingWrapper;
            closeViewport();
            showNotification('DualViewport: window failed to open, see console', 'error');
        } finally {
            state.pendingWrapper = null;
        }
        if (state.viewport) {
            window.addEventListener('mousedown', closeColorPopupsOnOutsideClick, { capture: true });
        }
    };

    /**
     * Builds the viewport window, layers and controls, and starts the capture stream.
     */
    const openViewport = () => {
        const mainViewport = document.querySelector('plasticity-viewport');
        if (!mainViewport) return;
        state.mainViewport = mainViewport;

        // 3. Update source canvas reference
        state.sourceCanvas = mainViewport.querySelector('canvas');
        if (!state.sourceCanvas) {
            console.log('%c[PCMC] %c[DualViewport] Source canvas not found inside viewport.', 'color: #f59e0b; font-weight: bold;', 'color: white;');
            return;
        }

        // 4. Create the Wrapper (Main Draggable Entity)
        const wrapper = createWrapper();
        state.pendingWrapper = wrapper; // for rollback in toggleViewport if the build throws

        const uiWrapper = document.createElement('div');
        uiWrapper.className = 'pcmc-dual-ui-wrapper';
        Object.assign(uiWrapper.style, {
            position: 'fixed',
            pointerEvents: 'none',
            zIndex: state.isOverlay ? '9005' : '10',
            overflow: 'visible'
        });
        state.uiWrapper = uiWrapper;
        
        const syncUI = () => {
            if (!uiWrapper || !wrapper) return;
            uiWrapper.style.left = wrapper.style.left;
            uiWrapper.style.top = wrapper.style.top;
            uiWrapper.style.right = wrapper.style.right;
            uiWrapper.style.bottom = wrapper.style.bottom;
            uiWrapper.style.width = wrapper.style.width;
            uiWrapper.style.height = wrapper.style.height;
            uiWrapper.style.transform = wrapper.style.transform;
            uiWrapper.style.display = wrapper.style.display;
            
            const baseZ = parseInt(wrapper.style.zIndex || '5');
            uiWrapper.style.zIndex = (baseZ + 5).toString();
        };
        const syncObserver = new MutationObserver(syncUI);
        syncObserver.observe(wrapper, { attributes: true, attributeFilter: ['style', 'class'] });
        state.uiSyncObserver = syncObserver;

        /**
         * Puts the video window and its control panel into the same host with the same positioning:
         * Overlay = fixed in <body> above the UI, Underlay = absolute inside the Plasticity viewport.
         * Moving only the video (as before) left the panel in the old host and made it jump.
         * @param {boolean} overlay
         */
        const placeViewport = (overlay) => {
            const host = overlay ? document.body : (state.mainViewport || document.body);
            const position = overlay ? 'fixed' : 'absolute';
            state.isOverlay = overlay;
            if (wrapper.parentElement !== host) host.appendChild(wrapper);
            if (uiWrapper.parentElement !== host) host.appendChild(uiWrapper);
            wrapper.style.position = position;
            uiWrapper.style.position = position;
            wrapper.style.zIndex = overlay ? '9000' : '5';
            syncUI();
        };

        // 5. Create Video Container (Holds content + blend modes)
        const videoContainer = document.createElement('div');
        Object.assign(videoContainer.style, {
            position: 'relative',
            width: '100%',
            height: '100%',
            backgroundColor: 'transparent', 
            borderRadius: 'var(--pcmc-radius)',
            overflow: 'hidden'
        });
        wrapper.appendChild(videoContainer);

        // Top Right Close Button
        const closeBtnTop = document.createElement('button');
        closeBtnTop.className = 'pcmc-icon-btn';
        closeBtnTop.innerHTML = getIcon('icon_close', 'close');
        Object.assign(closeBtnTop.style, {
            position: 'absolute', top: '8px', right: '8px', zIndex: '9003',
            width: '24px', height: '24px',
            background: 'rgba(0,0,0,0.5)',
            border: '1px solid rgba(255,255,255,0.1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center'
        });
        closeBtnTop.onmousedown = (e) => e.stopPropagation();
        closeBtnTop.onclick = closeViewport;
        closeBtnTop.style.pointerEvents = 'auto';
        uiWrapper.appendChild(closeBtnTop);

        // Pan logic for Fitted Mode
        let isPanning = false;
        let startX = 0, startY = 0, startPanX = 0, startPanY = 0;

        const onPanMove = (e) => {
            if (!isPanning) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            const newX = startPanX + dx;
            const newY = startPanY + dy;

            if (state.isGlobalTransform) {
                state.layers.forEach(l => { 
                    l.config.panX = newX; l.config.panY = newY; 
                    if (l.ui && l.ui.updateTransformUI) l.ui.updateTransformUI();
                });
            } else {
                const activeLayer = state.layers[state.selectedLayerIndex];
                if (activeLayer) {
                    activeLayer.config.panX = newX; activeLayer.config.panY = newY;
                    if (activeLayer.ui && activeLayer.ui.updateTransformUI) activeLayer.ui.updateTransformUI();
                }
            }
            updateVideoTransform();
        };

        const onPanUp = () => {
            isPanning = false;
            videoContainer.style.cursor = '';
            window.removeEventListener('mousemove', onPanMove);
            window.removeEventListener('mouseup', onPanUp);
        };
        
        videoContainer.addEventListener('mousedown', (e) => {
            if (window._pcmc_active_overlay) {
                e.stopPropagation();
                return;
            }
            if (state.isFitted) {
                e.stopPropagation(); // Prevent PCMC_UI window drag
                isPanning = true;
                startX = e.clientX;
                startY = e.clientY;
                const activeLayer = state.layers[state.selectedLayerIndex] || state.layers[0]; 
                startPanX = activeLayer ? activeLayer.config.panX : 0;
                startPanY = activeLayer ? activeLayer.config.panY : 0;
                videoContainer.style.cursor = 'grabbing';
                window.addEventListener('mousemove', onPanMove);
                window.addEventListener('mouseup', onPanUp);
            }
        });

        // 6. Composition View (Inside Video Container) - Handles blending with the world
        const compositionView = document.createElement('div');
        Object.assign(compositionView.style, {
            position: 'absolute', top: '0', left: '0', width: '100%', height: '100%',
            pointerEvents: 'none',
            mixBlendMode: 'normal'
        });
        videoContainer.appendChild(compositionView);
        state.compositionView = compositionView;

        // Show startup message
        showStartupMessage(videoContainer);

        // 6. Controls Panel (Separate attached panel)
        const controlsPanel = createControlsPanel();
        state.ui.controlsPanel = controlsPanel;
        
        // Prevent dragging when interacting with controls
        controlsPanel.onmousedown = (e) => e.stopPropagation();
        controlsPanel.style.pointerEvents = 'auto';
        uiWrapper.appendChild(controlsPanel);

        // Create Layers Container (Hidden by default): [AI/FX drawers] -> [Column headers] -> [Layer rows]
        const layersContainer = document.createElement('div');
        Object.assign(layersContainer.style, {
            display: 'none', flexDirection: 'column', gap: '0'
        });
        const drawersContainer = document.createElement('div');
        Object.assign(drawersContainer.style, { display: 'flex', flexDirection: 'column', gap: '0' });
        const layerRowsContainer = document.createElement('div');
        Object.assign(layerRowsContainer.style, { display: 'flex', flexDirection: 'column', gap: '0' });
        layersContainer.append(drawersContainer, createHeaderRow(), layerRowsContainer);
        state.ui.layersContainer = layersContainer;
        state.ui.drawersContainer = drawersContainer;
        state.ui.layerRowsContainer = layerRowsContainer;
        controlsPanel.appendChild(layersContainer);

        // Helper for MMB Reset
        const addMmbReset = (el, callback) => {
            el.addEventListener('mousedown', (e) => {
                if (e.button === 1) { // Middle Mouse Button
                    e.preventDefault();
                    e.stopPropagation();
                    callback();
                }
            });
        };

        // --- UI UPDATER FOR SELECTION ---
        const updateSelectionUI = () => {
            state.layers.forEach(l => {
                const isSelected = l.id === state.selectedLayerIndex;
                if (l.ui.block) {
                    l.ui.block.style.borderLeft = isSelected ? '3px solid #d97706' : '3px solid transparent';
                    l.ui.block.style.backgroundColor = isSelected ? 'rgba(255, 255, 255, 0.05)' : 'transparent';
                }
            });
        };

        // Helper: Create a vertical separator/gap
        const createGap = (parent, width = '8px', hasBorder = false) => {
            const gap = document.createElement('div');
            Object.assign(gap.style, { width, minWidth: width, height: '20px' });
            if (hasBorder) gap.style.borderLeft = '1px solid #444';
            parent.appendChild(gap);
        };

        // --- GENERATE UI FOR A LAYER ---
        const createLayerUI = (layer) => {
            layer.ui = {}; // Store UI refs

            // Helper to update all filters at once
            const updateFilters = () => {
                let filters = '';
                const isDefaultColor = (Number(layer.config.brightness) === 1 && Number(layer.config.contrast) === 1 && Number(layer.config.saturation) === 1);
                if (!isDefaultColor) {
                    filters = `brightness(${layer.config.brightness}) contrast(${layer.config.contrast}) saturate(${layer.config.saturation})`;
                }
                
                if (layer.config.isClipping) {
                    updateSvgFilter(layer.id, layer.config.tintColor, layer.config.tintMode, layer.config.tintOpacity);
                    filters += (filters ? ' ' : '') + `url(#dv-clip-filter-${layer.id})`;
                }

                if (layer.config.bloomEnabled) {
                    updateBloomFilter(layer.id, true, layer.config.bloomThreshold, layer.config.bloomRadius, layer.config.bloomIntensity);
                    filters += (filters ? ' ' : '') + `url(#dv-bloom-filter-${layer.id})`;
                } else {
                    updateBloomFilter(layer.id, false);
                }

                layer.video.style.filter = filters || 'none';
                layer.container.style.filter = layer.config.invert ? 'invert(1)' : 'none';
            };

            const layerBlock = document.createElement('div');
            layer.ui.block = layerBlock;
            layerBlock.className = 'pcmc-scroll-area';
            Object.assign(layerBlock.style, {
                display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '8px', width: '100%',
                borderBottom: '1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1))', paddingTop: '2px', paddingBottom: '2px', marginBottom: '0px',
                transition: 'opacity 0.2s',
                opacity: layer.config.visible ? '1' : '0.5', // Initial row opacity
                overflowX: 'auto', // Enable horizontal scroll
                whiteSpace: 'nowrap', 
                paddingRight: '4px',
                boxSizing: 'border-box',
                flexShrink: '0',
                flexGrow: '0'
            });
            
            // 1. [Vis]
            const visBtn = createCtrlBtn(getIcon('icon_visibility', 'visibility'), '', t('tip_vis'), () => {
                layer.config.visible = !layer.config.visible;
                layer.container.style.display = layer.config.visible ? 'block' : 'none';
                layerBlock.style.opacity = layer.config.visible ? '1' : '0.5'; // Dim entire row
                visBtn.classList.toggle('active', layer.config.visible);
                if (!layer.config.visible && layer.glRenderer) layer.glRenderer.stop();
                else if (layer.config.visible && layer.glRenderer) layer.glRenderer.syncActiveState();
            }, '#444', layerBlock);
            visBtn.classList.add('vis-btn');
            Object.assign(visBtn.style, { width: '30px', minWidth: '30px', flexShrink: '0' });
            visBtn.classList.toggle('active', layer.config.visible);
            addMmbReset(visBtn, () => {
                layer.config.visible = true;
                layer.container.style.display = 'block';
                layerBlock.style.opacity = '1';
                visBtn.classList.add('active');
            });
            
            // 2. [Label]
            const label = document.createElement('span');
            label.textContent = `L${layer.id + 1}`;
            Object.assign(label.style, { color: '#fff', fontWeight: 'bold', fontSize: '12px', width: '20px', minWidth: '20px', textAlign: 'center', flexShrink: '0' });
            
            // Click on header to select layer
            label.style.cursor = 'pointer';
            label.addEventListener('click', (e) => {
                if (e.target.tagName === 'INPUT' || e.target.closest('div[title]')) return; // Ignore controls
                state.selectedLayerIndex = layer.id;
                updateSelectionUI();
            });
            layerBlock.appendChild(label);

            // 3. [Pause]
            const pauseBtn = createCtrlBtn(getIcon('icon_play_pause', 'play_pause'), '', t('tip_pause'), () => {
                layer.config.paused = !layer.config.paused;
                if (layer.config.paused) {
                    layer.video.pause();
                    if (layer.glRenderer) layer.glRenderer.stop();
                } else {
                    layer.video.play();
                    if (layer.glRenderer) layer.glRenderer.syncActiveState();
                }
                pauseBtn.classList.toggle('active', layer.config.paused);
            }, '#b45309', layerBlock);
            Object.assign(pauseBtn.style, { width: '30px', minWidth: '30px', flexShrink: '0' });
            pauseBtn.classList.toggle('active', layer.config.paused);
            addMmbReset(pauseBtn, () => {
                layer.config.paused = false;
                layer.video.play();
                pauseBtn.classList.remove('active');
            });

            // Gap
            createGap(layerBlock, '8px');

            // Helper for Zoom Reset
            const resetZoom = () => {
                if (state.isGlobalTransform) {
                    state.layers.forEach(l => { 
                        l.config.zoom = 1.0; l.config.panX = 0; l.config.panY = 0;
                        if (l.ui.updateTransformUI) l.ui.updateTransformUI();
                    });
                } else {
                    layer.config.zoom = 1.0; layer.config.panX = 0; layer.config.panY = 0;
                    if (layer.ui.updateTransformUI) layer.ui.updateTransformUI();
                }
                updateVideoTransform();
            };

            // 4. [Zoom Controls Group]
            const zoomGroup = document.createElement('div');
            Object.assign(zoomGroup.style, {
                display: 'flex', alignItems: 'center', width: '110px', minWidth: '110px', gap: '0', boxSizing: 'border-box'
            });

            // [Zoom Controls]
            const zoomOutBtn = createCtrlBtn('-', '', t('tip_zoom_out'), (e) => {
                const step = e.shiftKey ? 0.1 : 0.01;
                const newZoom = Math.max(0.1, layer.config.zoom - step);
                if (state.isGlobalTransform) {
                    state.layers.forEach(l => { 
                        l.config.zoom = newZoom; 
                        if (l.ui.updateTransformUI) l.ui.updateTransformUI();
                    });
                } else {
                    layer.config.zoom = newZoom;
                    if (layer.ui.updateTransformUI) layer.ui.updateTransformUI();
                }
                updateVideoTransform();
            }, '#444', zoomGroup);
            zoomOutBtn.style.width = '30px'; // Fixed width
            addMmbReset(zoomOutBtn, resetZoom);

            const zoomLbl = createCtrlBtn('100%', '', t('tip_zoom_reset'), resetZoom, '#444', zoomGroup);
            zoomLbl.style.width = '50px'; // Fixed width
            // Store update function
            layer.ui.updateTransformUI = () => {
                zoomLbl.firstChild.textContent = `${Math.round(layer.config.zoom * 100)}%`;
            };

            const zoomInBtn = createCtrlBtn('+', '', t('tip_zoom_in'), (e) => {
                const step = e.shiftKey ? 0.1 : 0.01;
                const newZoom = layer.config.zoom + step;
                if (state.isGlobalTransform) {
                    state.layers.forEach(l => { 
                        l.config.zoom = newZoom; 
                        if (l.ui.updateTransformUI) l.ui.updateTransformUI();
                    });
                } else {
                    layer.config.zoom = newZoom;
                    if (layer.ui.updateTransformUI) layer.ui.updateTransformUI();
                }
                updateVideoTransform();
            }, '#444', zoomGroup);
            zoomInBtn.style.width = '30px'; // Fixed width
            addMmbReset(zoomInBtn, resetZoom);

            layerBlock.appendChild(zoomGroup);

            // Gap with border
            createGap(layerBlock, '8px', true);



            // 6. [BCS Sliders] (Brightness, Contrast, Saturation)
            const createParamSlider = (title, min, max, val, callback, parent, defaultVal = '1') => {
                const box = document.createElement('div');
                Object.assign(box.style, {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'rgba(0,0,0,0.3)',
                    padding: '0 8px',
                    height: '30px',
                    flexShrink: '0',
                    width: '60px', // Fixed width matching header
                    minWidth: '60px',
                    boxSizing: 'border-box'
                });
                const inp = document.createElement('input');
                inp.type = 'range';
                inp.min = min; inp.max = max; inp.step = '0.1'; inp.value = val;
                inp.style.width = '40px'; inp.style.cursor = 'pointer';
                inp.onmousedown = e => e.stopPropagation();
                inp.oninput = e => {
                    callback(layer, e.target.value);
                    updateFilters();
                };
                inp.title = title; // Tooltip instead of label
                addMmbReset(inp, () => {
                    inp.value = defaultVal;
                    callback(layer, defaultVal);
                    updateFilters();
                });
                box.appendChild(inp);
                parent.appendChild(box);
                return inp;
            };

            createParamSlider(t('col_bright'), '0', '3', '1', (l, v) => l.config.brightness = v, layerBlock);
            createParamSlider(t('col_contrast'), '0', '3', '1', (l, v) => l.config.contrast = v, layerBlock);
            createParamSlider(t('col_sat'), '0', '3', '1', (l, v) => l.config.saturation = v, layerBlock);



            // 8. [Blend Mode]
            const mixBtn = createCtrlBtn(getIcon('icon_blend', 'blend'), 'Normal', t('col_blend'), () => {}, '#444', layerBlock);
            Object.assign(mixBtn.style, { width: '90px', minWidth: '90px', flexShrink: '0' });
            mixBtn.onmousedown = (e) => {
                e.preventDefault(); e.stopPropagation();
                const dir = e.button === 1 ? 0 : (e.button === 2 ? -1 : 1);
                const curr = layer.config.blendMode || 'normal';
                let next = 'normal';
                if (dir !== 0) {
                    const nextIdx = (TINT_MODES.indexOf(curr) + dir + TINT_MODES.length) % TINT_MODES.length;
                    next = TINT_MODES[nextIdx];
                }
                
                layer.config.blendMode = next;
                const labelSpan = mixBtn.querySelector('span:nth-child(2)');
                if (labelSpan) labelSpan.textContent = next.charAt(0).toUpperCase() + next.slice(1);

                if (layer.id === 0) {
                    state.compositionView.style.mixBlendMode = 'normal';
                    layer.container.style.mixBlendMode = 'normal';
                    updateWrapperBackground();
                } else {
                    layer.container.style.mixBlendMode = next;
                }
            };
            mixBtn.oncontextmenu = e => e.preventDefault();

            // 9. [Opacity]
            const opSlider = document.createElement('input');
            opSlider.type = 'range'; opSlider.min = '0'; opSlider.max = '1'; opSlider.step = '0.1'; opSlider.value = '1';
            Object.assign(opSlider.style, { width: '60px', minWidth: '60px', flexShrink: '0', cursor: 'pointer' });
            opSlider.title = t('tip_layer_op');
            opSlider.onmousedown = e => e.stopPropagation();
            opSlider.oninput = e => {
                layer.config.opacity = e.target.value;
                layer.container.style.opacity = e.target.value;
            };
            addMmbReset(opSlider, () => {
                opSlider.value = '1';
                layer.config.opacity = 1.0;
                layer.container.style.opacity = 1.0;
            });
            layerBlock.appendChild(opSlider);

            // 10. [FX Group]
            const fxGroup = document.createElement('div');
            Object.assign(fxGroup.style, { display: 'flex', gap: '2px', width: '62px', minWidth: '62px', flexShrink: '0' });

            const applyClipMode = (enabled) => {
                layer.config.isClipping = enabled;
                if (layer.glRenderer) {
                    layer.glRenderer.clipToAlpha = enabled;
                    if (layer.glRenderer.isActive) layer.glRenderer.renderSingleFrame();
                }
                layer.video.style.zIndex = '1';
                layer.tint.style.display = enabled ? 'none' : 'block';
                updateFilters();
                clipBtn.classList.toggle('active', enabled);
            };

            // [Clip] — controls WebGL alpha clipping for all shader effects (ON by default)
            const clipBtn = createCtrlBtn(getIcon('icon_scissors', 'scissors'), '', t('tip_clip'), () => {
                applyClipMode(!layer.config.isClipping);
            }, '#b45309', layerBlock);
            Object.assign(clipBtn.style, { width: '30px', minWidth: '30px', flexShrink: '0' });
            clipBtn.classList.toggle('active', layer.config.isClipping);
            layer.tint.style.display = layer.config.isClipping ? 'none' : 'block';
            addMmbReset(clipBtn, () => {
                applyClipMode(true);
            });
            fxGroup.appendChild(clipBtn);

            // [FX Toggle]
            const fxBtn = createCtrlBtn(getIcon('icon_sparkles', 'sparkles'), '', t('tip_fx'), () => {
                const isHidden = fxWrapper.style.display === 'none';
                fxWrapper.style.display = isHidden ? 'flex' : 'none';
                fxBtn.classList.toggle('active', isHidden);
                
                if (isHidden) {
                    layer.glRenderer.syncActiveState();
                    if (layer.ui.updateRendererToggle) layer.ui.updateRendererToggle();
                }
            }, '#b45309', null); // Parent null, appended manually
            Object.assign(fxBtn.style, { width: '30px', minWidth: '30px', flexShrink: '0' });
            addMmbReset(fxBtn, () => {
                layer.glRenderer.pipeline.forEach(fx => layer.glRenderer.cleanupEffectResources(fx.id));
                layer.glRenderer.pipeline = [];
                layer.glRenderer.syncActiveState();
                fxWrapper.style.display = 'none';
                fxBtn.classList.remove('active');
                updateFilters();
            });
            fxGroup.appendChild(fxBtn);
            layerBlock.appendChild(fxGroup);

            let refreshMaskStatus = () => {};
            // [AI Button]
            const aiBtn = createCtrlBtn(getIcon('icon_palette', 'palette'), '', t('tip_ai'), () => {
                if (!aiSettingsRow) return;
                const isHidden = aiSettingsRow.style.display === 'none';
                aiSettingsRow.style.display = isHidden ? 'flex' : 'none';
                aiBtn.classList.toggle('active', isHidden);
                if (isHidden) refreshMaskStatus();
            }, '#8b5cf6', layerBlock); // Purple hover
            Object.assign(aiBtn.style, { width: '30px', minWidth: '30px', flexShrink: '0', color: '#c4b5fd' });
            layerBlock.appendChild(aiBtn);

            // 11. [Invert]
            const invertBtn = createCtrlBtn(getIcon('icon_refresh', 'refresh'), '', t('tip_invert'), () => {
                layer.config.invert = !layer.config.invert;
                updateFilters();
                invertBtn.classList.toggle('active', layer.config.invert);
            }, '#b45309', layerBlock);
            Object.assign(invertBtn.style, { width: '30px', minWidth: '30px', flexShrink: '0' });
            invertBtn.classList.toggle('active', layer.config.invert);
            addMmbReset(invertBtn, () => {
                layer.config.invert = false;
                updateFilters();
                invertBtn.classList.remove('active');
            });

            // Prepend to make top layers appear first directly beneath the column header row
            state.ui.layerRowsContainer.insertBefore(layerBlock, state.ui.layerRowsContainer.firstChild);

            // --- FX PIPELINE UI WRAPPER & PRESETS ---
            const fxWrapper = document.createElement('div');
            layer.ui.fxWrapper = fxWrapper;
            Object.assign(fxWrapper.style, {
                display: 'none', 
                flexDirection: 'column', gap: '0px',
                marginLeft: '10px', marginBottom: '2px',
                overflow: 'hidden'
            });
            state.ui.drawersContainer.insertBefore(fxWrapper, state.ui.drawersContainer.firstChild);

            // Presets Bar Row
            const presetsRow = document.createElement('div');
            Object.assign(presetsRow.style, {
                display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px',
                background: 'rgba(20, 20, 20, 0.95)', padding: '4px 8px',
                borderLeft: '2px solid #d97706', borderRadius: '4px 4px 0 0',
                borderBottom: '1px solid #333'
            });

            const presetsList = document.createElement('div');
            Object.assign(presetsList.style, {
                display: 'flex', gap: '4px', flex: '1', overflowX: 'auto', minWidth: '0'
            });
            presetsList.className = 'pcmc-scroll-area';

            const actionsCol = document.createElement('div');
            Object.assign(actionsCol.style, {
                display: 'flex', gap: '4px', alignItems: 'center', flexShrink: '0'
            });

            /**
             * Makes a single effect's params safe to persist: images go to the cache folder
             * instead of inline base64, absolute disk paths and secrets are not stored.
             * @param {{type: string, params: object}} s
             * @returns {boolean} true if anything was changed
             */
            const sanitizePresetEffect = (s) => {
                if (!s || !s.params) return false;
                const p = s.params;
                let changed = false;
                if (typeof p.image === 'string' && p.image.startsWith('data:')) {
                    p.image = saveBase64ToCache(p.image);
                    changed = true;
                }
                if (Array.isArray(p.images)) {
                    p.images.forEach(img => {
                        if (typeof img.dataUrl === 'string' && img.dataUrl.startsWith('data:')) {
                            img.dataUrl = saveBase64ToCache(img.dataUrl);
                            changed = true;
                        }
                        if ('path' in img) { delete img.path; changed = true; }
                    });
                }
                if (typeof p.image_path === 'string' && /[\\/]/.test(p.image_path)) {
                    // Keep only the file name for display; the image itself is restored from params.image
                    p.image_path = p.image_path.split(/[\\/]/).pop();
                    changed = true;
                }
                if ('obs_password' in p) { delete p.obs_password; changed = true; }
                return changed;
            };

            /**
             * Sanitizes every effect of every preset in place.
             * @param {Object<string, Array>} presets
             * @returns {boolean} true if anything was changed
             */
            const sanitizePresets = (presets) => Object.values(presets || {})
                .filter(Array.isArray)
                .map(shaders => shaders.map(sanitizePresetEffect).some(Boolean))
                .some(Boolean);

            // Cache files are referenced on disk as "pcmc-cache:<relative path>", so the presets file
            // never contains the user's profile folder; in memory they are absolute file:/// URLs again.
            const CACHE_TOKEN = 'pcmc-cache:';
            const getCacheUrlBase = () => {
                const api = window.__plasticity_mods_api;
                const cacheDir = api && api.env && api.env.cache;
                return cacheDir ? 'file:///' + cacheDir.replace(/\\/g, '/').replace(/\/+$/, '') + '/' : '';
            };
            const presetValueToDisk = (key, value) => {
                if (typeof value !== 'string' || !value.startsWith('file:///')) return value;
                const base = getCacheUrlBase();
                return base && value.startsWith(base) ? CACHE_TOKEN + value.slice(base.length) : value;
            };
            const presetValueFromDisk = (key, value) => {
                if (typeof value !== 'string' || !value.startsWith(CACHE_TOKEN)) return value;
                const base = getCacheUrlBase();
                return base ? base + value.slice(CACHE_TOKEN.length) : value;
            };
            const serializePresets = (presets) => JSON.stringify(presets, presetValueToDisk, 2);

            // Presets are read from disk once; renderPresets re-renders often and the file can be large
            let presetsCache = null;

            const getPresets = () => {
                if (presetsCache) return presetsCache;
                const api = window.__plasticity_mods_api;
                const storageDir = (api && api.env && api.env.storage) ? api.env.storage : '';
                const presetFilePath = api ? api.path.join(storageDir, 'DualViewportMod_presets.json') : '';
                if (api && presetFilePath) {
                    try {
                        if (!api.fs.existsSync(storageDir)) {
                            api.fs.mkdirSync(storageDir, { recursive: true });
                        }
                        if (api.fs.existsSync(presetFilePath)) {
                            const raw = api.fs.readFileSync(presetFilePath, 'utf-8');
                            const loaded = JSON.parse(raw, presetValueFromDisk);
                            const parsed = (loaded && typeof loaded === 'object' && !Array.isArray(loaded)) ? loaded : {};
                            // One-time migration of presets saved by older versions (inline photos, disk paths)
                            const sanitized = sanitizePresets(parsed);
                            const serialized = serializePresets(parsed);
                            if (sanitized || serialized !== raw) {
                                api.fs.writeFileSync(presetFilePath, serialized, 'utf-8');
                            }
                            presetsCache = parsed;
                            return presetsCache;
                        }
                    } catch (e) {
                        console.error('[DualViewport] Failed to read presets file:', e);
                    }
                }
                presetsCache = {};
                return presetsCache;
            };


            const savePresets = (presets) => {
                const api = window.__plasticity_mods_api;

                try {
                    sanitizePresets(presets);
                } catch(e) {
                    console.error('[DualViewport] Error processing images in presets:', e);
                }
                presetsCache = presets;

                const storageDir = (api && api.env && api.env.storage) ? api.env.storage : '';
                const presetFilePath = api ? api.path.join(storageDir, 'DualViewportMod_presets.json') : '';
                if (api && presetFilePath) {
                    try {
                        if (!api.fs.existsSync(storageDir)) {
                            api.fs.mkdirSync(storageDir, { recursive: true });
                        }
                        api.fs.writeFileSync(presetFilePath, serializePresets(presets), 'utf-8');
                        return;
                    } catch (e) {
                        console.error('[DualViewport] Failed to write presets file:', e);
                    }
                }
            };

            const renderPresets = () => {
                presetsList.innerHTML = '';
                const allPresets = getPresets();
                const presetNames = Object.keys(allPresets);
                if (presetNames.length === 0) {
                    const emptySpan = document.createElement('span');
                    emptySpan.style.cssText = 'color:#666;font-size:10px;line-height:22px;';
                    emptySpan.textContent = t('presets_empty');
                    presetsList.appendChild(emptySpan);
                } else {
                    presetNames.forEach(name => {
                        const presetGroup = document.createElement('div');
                        Object.assign(presetGroup.style, {
                            display: 'inline-flex', alignItems: 'center', background: '#333', 
                            borderRadius: '3px', padding: '1px 1px 1px 6px', gap: '2px', height: '22px'
                        });

                        const applyBtn = document.createElement('span');
                        applyBtn.textContent = name;
                        Object.assign(applyBtn.style, {
                            cursor: 'pointer', fontSize: '10px', color: '#ccc', userSelect: 'none', lineHeight: '20px'
                        });
                        applyBtn.onclick = (e) => {
                            const shaders = allPresets[name];
                            if (shaders && Array.isArray(shaders)) {
                                // Presets may contain effects removed from the mod (Image Modeler, OBS Link)
                                const known = shaders.filter(s => s && EFFECT_DEFS[s.type]);
                                if (known.length < shaders.length) {
                                    console.warn(`[DualViewport] Preset "${name}": ${shaders.length - known.length} unsupported effect(s) skipped.`);
                                }
                                const instances = known.map(s => ({
                                    id: Date.now() + Math.random(),
                                    type: s.type,
                                    enabled: s.enabled !== false,
                                    params: JSON.parse(JSON.stringify(s.params || {}))
                                }));
                                
                                let addedOnTop = true;
                                if (e.shiftKey) {
                                    layer.glRenderer.pipeline.push(...instances);
                                    addedOnTop = false;
                                } else {
                                    layer.glRenderer.pipeline.unshift(...instances);
                                }

                                instances.forEach(ins => {
                                    if (ins.type === 'overlay' && ins.params.image) {
                                        layer.glRenderer.loadOverlay(ins.params.image, ins.id);
                                    }
                                    if (ins.type === 'paint' || ins.type === 'crop_mask') {
                                        rebuildVectorTexture(layer, ins);
                                    }
                                });
                                if (layer.config.visible !== false && layer.glRenderer) {
                                    layer.glRenderer.syncActiveState();
                                }
                                if (layer.renderStack) layer.renderStack();
                                if (layer.updateFilters) layer.updateFilters();
                                
                                if (addedOnTop) {
                                    showNotification(tf('presets_added_top', { name }), 'success');
                                } else {
                                    showNotification(tf('presets_added_bottom', { name }), 'success');
                                }
                            }
                        };

                        const delBtn = document.createElement('span');
                        delBtn.innerHTML = '&times;';
                        Object.assign(delBtn.style, {
                            cursor: 'pointer', color: '#ef4444', fontWeight: 'bold', fontSize: '12px',
                            padding: '0 6px', lineHeight: '20px', userSelect: 'none'
                        });
                        delBtn.onclick = (e) => {
                            e.stopPropagation();
                            if (typeof showCustomConfirm === 'function') {
                                showCustomConfirm(t('presets_del_title'), tf('presets_del_confirm', { name }), () => {
                                    delete allPresets[name];
                                    savePresets(allPresets);
                                    renderPresets();
                                    showNotification(tf('presets_deleted', { name }), 'info');
                                });
                            } else {
                                if (confirm(tf('presets_del_confirm', { name }))) {
                                    delete allPresets[name];
                                    savePresets(allPresets);
                                    renderPresets();
                                }
                            }
                        };

                        presetGroup.append(applyBtn, delBtn);
                        presetsList.appendChild(presetGroup);
                    });
                }
            };

            const showCustomPrompt = (title, placeholder, defaultValue, onConfirm) => {
                const overlay = document.createElement('div');
                Object.assign(overlay.style, {
                    position: 'fixed', top: '0', left: '0', width: '100vw', height: '100vh',
                    background: 'rgba(0, 0, 0, 0.6)', zIndex: '99999',
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                });

                const dialog = document.createElement('div');
                Object.assign(dialog.style, {
                    background: '#222', border: '1px solid #d97706', borderRadius: '6px',
                    padding: '16px', width: '280px', display: 'flex', flexDirection: 'column', gap: '12px',
                    boxShadow: '0 4px 20px rgba(0,0,0,0.5)', fontFamily: 'sans-serif'
                });

                const titleEl = document.createElement('div');
                titleEl.textContent = title;
                Object.assign(titleEl.style, {
                    fontSize: '12px', color: '#fff', fontWeight: 'bold'
                });

                const input = document.createElement('input');
                input.type = 'text';
                input.placeholder = placeholder;
                input.value = defaultValue || '';
                Object.assign(input.style, {
                    background: '#111', border: '1px solid #444', borderRadius: '4px',
                    padding: '6px 8px', color: '#fff', fontSize: '11px', outline: 'none'
                });
                setTimeout(() => input.focus(), 10);
                
                preventShortcuts(input);

                const btnsRow = document.createElement('div');
                Object.assign(btnsRow.style, {
                    display: 'flex', justifyContent: 'flex-end', gap: '8px'
                });

                const cancelBtn = document.createElement('button');
                cancelBtn.textContent = 'Cancel';
                cancelBtn.className = 'pcmc-btn pcmc-btn-sm';
                Object.assign(cancelBtn.style, {
                    background: '#444', color: '#ccc', margin: '0', fontSize: '11px', height: '26px'
                });
                cancelBtn.onclick = () => overlay.remove();

                const confirmBtn = document.createElement('button');
                confirmBtn.textContent = 'Save';
                confirmBtn.className = 'pcmc-btn pcmc-btn-sm';
                Object.assign(confirmBtn.style, {
                    background: '#d97706', color: '#fff', margin: '0', fontSize: '11px', height: '26px'
                });
                
                const handleSave = () => {
                    const val = input.value.trim();
                    if (val) {
                        onConfirm(val);
                        overlay.remove();
                    } else {
                        input.style.borderColor = '#ef4444';
                    }
                };

                confirmBtn.onclick = handleSave;
                
                input.onkeydown = (e) => {
                    if (e.key === 'Enter') {
                        handleSave();
                    } else if (e.key === 'Escape') {
                        overlay.remove();
                    }
                };

                btnsRow.append(cancelBtn, confirmBtn);
                dialog.append(titleEl, input, btnsRow);
                overlay.appendChild(dialog);
                document.body.appendChild(overlay);
            };

            const showCustomConfirm = (title, message, onConfirm) => {
                const overlay = document.createElement('div');
                Object.assign(overlay.style, {
                    position: 'fixed', top: '0', left: '0', width: '100vw', height: '100vh',
                    background: 'rgba(0, 0, 0, 0.6)', zIndex: '99999',
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                });

                const dialog = document.createElement('div');
                Object.assign(dialog.style, {
                    background: '#222', border: '1px solid #ef4444', borderRadius: '6px',
                    padding: '16px', width: '280px', display: 'flex', flexDirection: 'column', gap: '12px',
                    boxShadow: '0 4px 20px rgba(0,0,0,0.5)', fontFamily: 'sans-serif'
                });

                const titleEl = document.createElement('div');
                titleEl.textContent = title;
                Object.assign(titleEl.style, {
                    fontSize: '12px', color: '#fff', fontWeight: 'bold'
                });

                const messageEl = document.createElement('div');
                messageEl.textContent = message;
                Object.assign(messageEl.style, {
                    fontSize: '11px', color: '#ccc', lineHeight: '1.4'
                });

                const btnsRow = document.createElement('div');
                Object.assign(btnsRow.style, {
                    display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '4px'
                });

                const cancelBtn = document.createElement('button');
                cancelBtn.textContent = 'Cancel';
                cancelBtn.className = 'pcmc-btn pcmc-btn-sm';
                Object.assign(cancelBtn.style, {
                    background: '#444', color: '#ccc', margin: '0', fontSize: '11px', height: '26px'
                });
                cancelBtn.onclick = () => overlay.remove();

                const confirmBtn = document.createElement('button');
                confirmBtn.textContent = 'Delete';
                confirmBtn.className = 'pcmc-btn pcmc-btn-sm';
                Object.assign(confirmBtn.style, {
                    background: '#ef4444', color: '#fff', margin: '0', fontSize: '11px', height: '26px'
                });
                confirmBtn.onclick = () => {
                    onConfirm();
                    overlay.remove();
                };

                preventShortcuts(overlay);
                overlay.onkeydown = (e) => {
                    if (e.key === 'Escape') {
                        overlay.remove();
                    } else if (e.key === 'Enter') {
                        onConfirm();
                        overlay.remove();
                    }
                };

                btnsRow.append(cancelBtn, confirmBtn);
                dialog.append(titleEl, messageEl, btnsRow);
                overlay.appendChild(dialog);
                document.body.appendChild(overlay);
            };

            const presetSaveBtn = document.createElement('button');
            presetSaveBtn.textContent = '+ Save';
            presetSaveBtn.className = 'pcmc-btn pcmc-btn-sm';
            Object.assign(presetSaveBtn.style, {
                height: '22px', fontSize: '10px', padding: '0 8px', marginBottom: '0'
            });
            presetSaveBtn.onclick = () => {
                if (layer.glRenderer.pipeline.length === 0) {
                    showNotification(t('presets_none_active'), 'error');
                    return;
                }
                showCustomPrompt(t('presets_save_title'), t('presets_save_placeholder'), '', (presetName) => {
                    const serialized = layer.glRenderer.pipeline.map(fx => ({
                        type: fx.type,
                        enabled: fx.enabled,
                        params: JSON.parse(JSON.stringify(fx.params))
                    }));
                    const allPresets = getPresets();
                    allPresets[presetName] = serialized;
                    savePresets(allPresets);
                    renderPresets();
                    showNotification(tf('presets_saved', { name: presetName }), 'success');
                });
            };

            actionsCol.appendChild(presetSaveBtn);
            presetsRow.append(presetsList, actionsCol);
            renderPresets();

            fxWrapper.appendChild(presetsRow);

            const fxSettingsRow = document.createElement('div');
            layer.ui.fxSettingsRow = fxSettingsRow;
            Object.assign(fxSettingsRow.style, {
                display: 'flex', 
                flexDirection: 'row', gap: '8px',
                background: 'rgba(0,0,0,0.4)', padding: '4px 8px',
                borderLeft: '2px solid #d97706', borderRadius: '0 0 4px 4px',
                height: '300px', overflow: 'hidden'
            });
            fxWrapper.appendChild(fxSettingsRow);

            // Populate FX Settings
            createFxSettingsContent(layer, fxSettingsRow, updateFilters);

            // --- AI SETTINGS ROW (modular #ai/ai_panel.js) ---
            let aiSettingsRow = null;
            if (aiPanelMod && geminiClient) {
                const maskActions = {
                    addMaskEffect: (type) => {
                        const def = EFFECT_DEFS[type];
                        if (!def) return null;
                        const newFx = { id: Date.now() + Math.random(), type, enabled: true, params: {} };
                        Object.keys(def.uniforms || {}).forEach((k) => {
                            if (!def.uniforms[k].hidden) newFx.params[k] = def.uniforms[k].default;
                        });
                        if (type === 'paint') newFx.params.lines = [];
                        else if (type === 'crop_mask') { newFx.params.maskType = 'rectangle'; newFx.params.maskData = null; }
                        rebuildVectorTexture(layer, newFx);
                        layer.glRenderer.pipeline.unshift(newFx);
                        layer.glRenderer.syncActiveState();
                        if (layer.ui.updateFxStack) layer.ui.updateFxStack();
                        if (type === 'paint') startDrawingMode(layer, newFx);
                        else startMaskingMode(layer, newFx);
                        if (layer._pcmc_render_settings) layer._pcmc_render_settings();
                        return newFx;
                    },
                    isDrawing: (fx) => (fx.type === 'paint'
                        ? window._pcmc_active_paint_effect === fx.id
                        : window._pcmc_active_mask_effect === fx.id),
                    toggleDraw: (fx) => {
                        if (maskActions.isDrawing(fx)) stopDrawingMode(layer);
                        else if (fx.type === 'paint') startDrawingMode(layer, fx);
                        else startMaskingMode(layer, fx);
                        if (layer._pcmc_render_settings) layer._pcmc_render_settings();
                    },
                    clearMask: (fx) => {
                        if (fx.type === 'paint') fx.params.lines = [];
                        else fx.params.maskData = null;
                        rebuildVectorTexture(layer, fx);
                        layer.glRenderer.renderSingleFrame();
                        if (layer._pcmc_render_settings) layer._pcmc_render_settings();
                    },
                    toggleInvert: (fx) => {
                        fx.params.u_invert = !(Number(fx.params.u_invert) > 0.5);
                        layer.glRenderer.renderSingleFrame();
                        if (layer._pcmc_render_settings) layer._pcmc_render_settings();
                    },
                };
                const aiPanel = aiPanelMod.createAiSettingsPanel({
                    layer,
                    layersContainer: state.ui.drawersContainer,
                    geminiClient,
                    maskActions,
                    t,
                    tf,
                    showNotification,
                    preventShortcuts,
                    api: window.__plasticity_mods_api,
                });
                aiSettingsRow = aiPanel.aiSettingsRow;
                refreshMaskStatus = aiPanel.refreshMaskStatus;
                layer.ui.refreshAiMaskStatus = refreshMaskStatus;
                if (layer.glRenderer && aiPanel.refreshUpscaleSources) {
                    layer.glRenderer.onOverlaySourcesChanged = aiPanel.refreshUpscaleSources;
                }
            } else {
                aiBtn.style.display = 'none';
            }
        };

        const createFxSettingsContent = (layer, fxSettingsRow, updateFilters) => {
            // --- COLUMN 1: LIBRARY (Swapped) ---
            const colLib = document.createElement('div');
            colLib.className = 'pcmc-scroll-area';
            Object.assign(colLib.style, { 
                width: '170px', minWidth: '170px', maxWidth: '170px', flexShrink: '0',
                overflowY: 'auto',
                borderRight: '1px solid #444', paddingRight: '4px',
                height: '100%', minHeight: '0'
            });
            
            // --- COLUMN 2: ACTIVE STACK (Swapped, horizontally resizable) ---
            const DEFAULT_STACK_WIDTH = 165;
            const MIN_STACK_WIDTH = 120;
            let savedStackWidth = DEFAULT_STACK_WIDTH;
            try {
                const rawW = Number(localStorage.getItem('dual_viewport_fx_stack_width'));
                if (Number.isFinite(rawW) && rawW >= MIN_STACK_WIDTH) savedStackWidth = rawW;
            } catch (e) {}

            const colStack = document.createElement('div');
            colStack.className = 'pcmc-scroll-area';
            const applyStackWidth = (w) => {
                const maxW = Math.min(480, Math.max(240, (window.innerWidth || 1280) - 460));
                const clamped = Math.round(Math.max(MIN_STACK_WIDTH, Math.min(maxW, w)));
                colStack.style.width = `${clamped}px`;
                colStack.style.minWidth = `${clamped}px`;
                colStack.style.maxWidth = `${clamped}px`;
                return clamped;
            };
            Object.assign(colStack.style, {
                flexShrink: '0',
                display: 'flex', flexDirection: 'column', gap: '2px', paddingRight: '2px',
                height: '100%', minHeight: '0'
            });
            applyStackWidth(savedStackWidth);
            
            // Stack Header with Toggle
            const stackHeader = document.createElement('div');
            Object.assign(stackHeader.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px', padding: '2px 4px', background: 'rgb(var(--neutral-700))', borderRadius: '3px', marginBottom: '4px' }); 
            
            const headerLabel = document.createElement('span');
            headerLabel.textContent = t('fx_active');
            Object.assign(headerLabel.style, { fontSize: '11px', fontWeight: 'bold', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: '0' });
            const headerToggleWrap = document.createElement('label'); headerToggleWrap.className = 'pcmc-switch pcmc-switch-sm';
            headerToggleWrap.style.flexShrink = '0';
            const headerToggle = document.createElement('input'); headerToggle.type = 'checkbox';
            headerToggle.checked = layer.glRenderer.effectsEnabled;
            const headerSlider = document.createElement('span'); headerSlider.className = 'pcmc-switch-slider';
            headerToggleWrap.append(headerToggle, headerSlider);

            headerToggle.onclick = () => {
                layer.glRenderer.effectsEnabled = headerToggle.checked;
                layer.glRenderer.syncActiveState();
            };
            layer.ui.updateRendererToggle = () => { headerToggle.checked = layer.glRenderer.effectsEnabled; };
            
            stackHeader.append(headerLabel, headerToggleWrap);
            colStack.appendChild(stackHeader);

            const stackList = document.createElement('div');
            stackList.className = 'pcmc-scroll-area';
            Object.assign(stackList.style, { display: 'flex', flexDirection: 'column', gap: '2px', overflowY: 'auto', flex: '1' });
            colStack.appendChild(stackList);

            // Draggable vertical divider between Active Stack and Effect Settings
            const stackResizer = document.createElement('div');
            Object.assign(stackResizer.style, {
                width: '7px', minWidth: '7px', flexShrink: '0', height: '100%',
                cursor: 'ew-resize', display: 'flex', alignItems: 'center', justifyContent: 'center',
                userSelect: 'none'
            });
            const stackResizerLine = document.createElement('div');
            Object.assign(stackResizerLine.style, {
                width: '1px', height: '100%', background: '#444', transition: 'background 0.12s'
            });
            stackResizer.appendChild(stackResizerLine);
            let isResizingStack = false;
            stackResizer.onmouseenter = () => { stackResizerLine.style.background = '#d97706'; };
            stackResizer.onmouseleave = () => { if (!isResizingStack) stackResizerLine.style.background = '#444'; };
            stackResizer.ondblclick = (e) => {
                e.stopPropagation();
                applyStackWidth(DEFAULT_STACK_WIDTH);
                try { localStorage.removeItem('dual_viewport_fx_stack_width'); } catch (err) {}
            };
            stackResizer.onmousedown = (e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                isResizingStack = true;
                stackResizerLine.style.background = '#d97706';
                const startX = e.clientX;
                const startW = colStack.getBoundingClientRect().width || savedStackWidth;
                const prevCursor = document.body.style.cursor;
                document.body.style.cursor = 'ew-resize';
                const onMove = (ev) => {
                    savedStackWidth = applyStackWidth(startW + (ev.clientX - startX));
                };
                const onUp = () => {
                    isResizingStack = false;
                    stackResizerLine.style.background = '#444';
                    document.body.style.cursor = prevCursor;
                    window.removeEventListener('mousemove', onMove);
                    window.removeEventListener('mouseup', onUp);
                    try { localStorage.setItem('dual_viewport_fx_stack_width', String(savedStackWidth)); } catch (err) {}
                };
                window.addEventListener('mousemove', onMove);
                window.addEventListener('mouseup', onUp);
            };

            // --- COLUMN 3: SETTINGS ---
            const colSettings = document.createElement('div');
            colSettings.className = 'pcmc-scroll-area';
            Object.assign(colSettings.style, { 
                flex: '1', minWidth: '220px', display: 'flex', flexDirection: 'column', gap: '4px', overflowY: 'auto', paddingLeft: '2px',
                height: '100%', minHeight: '0'
            });

            fxSettingsRow.append(colLib, colStack, stackResizer, colSettings);

            let selectedEffectId = null;
            let selectedEffectIds = new Set();
            let lastSelectedIndex = -1;

            const renderStack = () => {
                if (layer.ui.refreshAiMaskStatus) layer.ui.refreshAiMaskStatus();
                stackList.innerHTML = '';
                if (layer.glRenderer.pipeline.length === 0) {
                    stackList.innerHTML = `<div style="color:#666;font-size:10px;text-align:center;margin-top:20px;">${t('fx_none')}</div>`;
                    return;
                }
                layer.glRenderer.pipeline.forEach((fx, idx) => {
                    const row = document.createElement('div');
                    const isSelected = selectedEffectIds.has(fx.id);
                    Object.assign(row.style, {
                        display: 'flex', alignItems: 'center', gap: '4px', padding: '2px 4px',
                        background: isSelected ? 'rgba(217, 119, 6, 0.2)' : 'rgba(0,0,0,0.2)',
                        border: isSelected ? '1px solid #d97706' : '1px solid transparent',
                        borderRadius: '3px', cursor: 'grab', fontSize: '11px'
                    });
                    
                    // HTML5 Drag and Drop events
                    row.draggable = true;
                    row.ondragstart = (e) => {
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', fx.id);
                        
                        let group = [];
                        if (selectedEffectIds.has(fx.id)) {
                            group = Array.from(selectedEffectIds);
                            Array.from(stackList.children).forEach(child => {
                                if (selectedEffectIds.has(child._fxId)) {
                                    child.style.opacity = '0.5';
                                }
                            });
                        } else {
                            group = [fx.id];
                            row.style.opacity = '0.5';
                        }
                        
                        window._pcmc_dragged_fx_group = group;
                        window._pcmc_dragged_source_layer_id = layer.id;
                    };
                    
                    row.ondragend = () => {
                        Array.from(stackList.children).forEach(child => {
                            if (child.style) {
                                child.style.opacity = '1';
                                child.style.borderTop = child._originalBorderTop || '1px solid transparent';
                                child.style.borderBottom = child._originalBorderBottom || '1px solid transparent';
                                if (selectedEffectIds.has(child._fxId)) {
                                    child.style.border = '1px solid #d97706';
                                }
                            }
                        });
                        window._pcmc_dragged_fx_group = undefined;
                        window._pcmc_dragged_source_layer_id = undefined;
                    };
 
                    row.ondragover = (e) => {
                        e.preventDefault();
                        if (window._pcmc_dragged_source_layer_id !== layer.id) {
                            e.dataTransfer.dropEffect = 'none';
                            return;
                        }
                        const draggedGroup = window._pcmc_dragged_fx_group;
                        if (draggedGroup && !draggedGroup.includes(fx.id)) {
                            if (row._originalBorderTop === undefined) row._originalBorderTop = row.style.borderTop || '1px solid transparent';
                            if (row._originalBorderBottom === undefined) row._originalBorderBottom = row.style.borderBottom || '1px solid transparent';
                            
                            const targetIdx = idx;
                            const firstDraggedIdx = layer.glRenderer.pipeline.findIndex(item => draggedGroup.includes(item.id));
                            if (firstDraggedIdx === -1) return;
                            
                            if (targetIdx < firstDraggedIdx) {
                                row.style.borderTop = '2px solid #d97706';
                                row.style.borderBottom = row._originalBorderBottom;
                            } else {
                                row.style.borderBottom = '2px solid #d97706';
                                row.style.borderTop = row._originalBorderTop;
                            }
                        }
                    };
 
                    row.ondragleave = () => {
                        const isSel = selectedEffectIds.has(fx.id);
                        row.style.borderTop = row._originalBorderTop || (isSel ? '1px solid #d97706' : '1px solid transparent');
                        row.style.borderBottom = row._originalBorderBottom || (isSel ? '1px solid #d97706' : '1px solid transparent');
                    };
 
                    row.ondrop = (e) => {
                        e.preventDefault();
                        row.style.borderTop = row._originalBorderTop || '';
                        row.style.borderBottom = row._originalBorderBottom || '';
                        
                        if (window._pcmc_dragged_source_layer_id !== layer.id) {
                            return;
                        }
                        
                        const draggedGroup = window._pcmc_dragged_fx_group;
                        if (draggedGroup && draggedGroup.length > 0 && !draggedGroup.includes(fx.id)) {
                            const targetFx = layer.glRenderer.pipeline[idx];
                            const draggedItems = [];
                            const remainingItems = [];
                            
                            layer.glRenderer.pipeline.forEach(item => {
                                if (draggedGroup.includes(item.id)) {
                                    draggedItems.push(item);
                                } else {
                                    remainingItems.push(item);
                                }
                            });
                            
                            let targetIdxInRemaining = remainingItems.indexOf(targetFx);
                            if (targetIdxInRemaining === -1) {
                                targetIdxInRemaining = remainingItems.length;
                            }
                            
                            const firstDraggedIdx = layer.glRenderer.pipeline.findIndex(item => draggedGroup.includes(item.id));
                            if (firstDraggedIdx === -1) return;
                            
                            let dropIdx;
                            if (idx > firstDraggedIdx) {
                                dropIdx = targetIdxInRemaining + 1;
                            } else {
                                dropIdx = targetIdxInRemaining;
                            }
                            
                            remainingItems.splice(dropIdx, 0, ...draggedItems);
                            layer.glRenderer.pipeline = remainingItems;
                            
                            if (draggedGroup.length === 1 && !selectedEffectIds.has(draggedGroup[0])) {
                                selectedEffectIds.clear();
                                selectedEffectIds.add(draggedGroup[0]);
                                selectedEffectId = draggedGroup[0];
                                lastSelectedIndex = idx;
                            }
                            
                            renderStack();
                            renderSettings();
                            updateFilters();
                        }
                        window._pcmc_dragged_fx_group = undefined;
                        window._pcmc_dragged_source_layer_id = undefined;
                    };

                    row._fxId = fx.id;
                    
                    const dragHandle = document.createElement('span');
                    dragHandle.textContent = '⠿';
                    dragHandle.style.cssText = 'color:#666;cursor:grab;margin-right:2px;user-select:none;font-weight:bold;font-size:12px;display:inline-block;';
                    dragHandle.draggable = false;
                    
                    const toggleWrap = document.createElement('label');
                    toggleWrap.className = 'pcmc-switch pcmc-switch-sm';
                    toggleWrap.draggable = false;
                    toggleWrap.onclick = (e) => { e.stopPropagation(); };
                    const toggle = document.createElement('input'); toggle.type = 'checkbox'; toggle.checked = fx.enabled;
                    toggle.draggable = false;
                    const toggleSlider = document.createElement('span'); toggleSlider.className = 'pcmc-switch-slider';
                    toggleWrap.append(toggle, toggleSlider);
                    
                    toggle.onclick = (e) => { 
                        e.stopPropagation(); 
                        const targetState = toggle.checked;
                        fx.enabled = targetState;
                        
                        // Group toggle enabled/disabled status
                        if (selectedEffectIds.has(fx.id)) {
                            layer.glRenderer.pipeline.forEach(item => {
                                if (selectedEffectIds.has(item.id)) {
                                    item.enabled = targetState;
                                }
                            });
                        }
                        
                        layer.glRenderer.syncActiveState();
                        renderStack();
                        updateFilters(); 
                    };
                    
                    const name = document.createElement('span'); fillIconLabel(name, getFxIcon(fx.type, EFFECT_DEFS[fx.type].icon), EFFECT_DEFS[fx.type].name);
                    Object.assign(name.style, { flex: '1', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'flex', alignItems: 'center', gap: '6px' });
                    
                    const delBtn = document.createElement('span'); delBtn.textContent = '×'; delBtn.style.cssText = 'cursor:pointer;color:#ef4444;font-weight:bold;font-size:14px;padding: 0 4px;';
                    delBtn.draggable = false;
                    delBtn.onclick = (e) => { 
                        e.stopPropagation(); 
                        
                        // Group delete logic
                        const toDelete = selectedEffectIds.has(fx.id) ? Array.from(selectedEffectIds) : [fx.id];
                        toDelete.forEach(delId => {
                            const delFx = layer.glRenderer.pipeline.find(item => item.id === delId);
                            if (delFx) {
                                layer.glRenderer.cleanupEffectResources(delFx.id);
                                if (window._pcmc_active_paint_effect === delFx.id || window._pcmc_active_mask_effect === delFx.id) {
                                    stopDrawingMode(layer);
                                }
                            }
                            const index = layer.glRenderer.pipeline.findIndex(item => item.id === delId);
                            if (index !== -1) {
                                layer.glRenderer.pipeline.splice(index, 1);
                            }
                            selectedEffectIds.delete(delId);
                        });
                        
                        if (!selectedEffectIds.has(selectedEffectId)) {
                            selectedEffectId = selectedEffectIds.size > 0 ? Array.from(selectedEffectIds)[0] : null;
                        }
                        
                        lastSelectedIndex = -1; // Reset to avoid index mismatches
                        
                        layer.glRenderer.syncActiveState();
                        renderStack(); 
                        renderSettings();
                        updateFilters();
                    };
 
                    row.append(dragHandle, toggleWrap, name, delBtn);
                    row.onclick = (e) => {
                        e.stopPropagation();
                        
                        if (e.shiftKey && lastSelectedIndex !== -1) {
                            const start = Math.min(lastSelectedIndex, idx);
                            const end = Math.max(lastSelectedIndex, idx);
                            
                            // If Ctrl is NOT held down during Shift+Click, clear other selections
                            if (!e.ctrlKey) {
                                selectedEffectIds.clear();
                            }
                            
                            for (let i = start; i <= end; i++) {
                                const item = layer.glRenderer.pipeline[i];
                                if (item) selectedEffectIds.add(item.id);
                            }
                            selectedEffectId = fx.id;
                        } else {
                            lastSelectedIndex = idx; // Update reference point
                            
                            if (e.ctrlKey) {
                                if (selectedEffectIds.has(fx.id)) {
                                    selectedEffectIds.delete(fx.id);
                                } else {
                                    selectedEffectIds.add(fx.id);
                                }
                                if (selectedEffectIds.has(fx.id)) {
                                    selectedEffectId = fx.id;
                                } else {
                                    selectedEffectId = selectedEffectIds.size > 0 ? Array.from(selectedEffectIds)[0] : null;
                                }
                            } else {
                                selectedEffectIds.clear();
                                selectedEffectIds.add(fx.id);
                                selectedEffectId = fx.id;
                            }
                        }
                        renderStack();
                        renderSettings();
                    };
                    stackList.appendChild(row);
                });
            };
            layer.ui.updateFxStack = renderStack; // Expose for AI

            const FX_GROUPS = [
                { key: 'fx_grp_tools', types: ['overlay', 'paint', 'crop_mask', 'chroma_key', 'restore_alpha'] },
                { key: 'fx_grp_color', types: ['color_correction', 'lut', 'gradient_map', 'color_fill', 'posterize', 'dither'] },
                { key: 'fx_grp_cad', types: ['cavity', 'zebra', 'sobel', 'blueprint', 'false_color', 'xray', 'thermal'] },
                { key: 'fx_grp_light', types: ['bloom', 'orton_glow', 'anamorphic', 'sharpen', 'tilt_shift', 'zoom_blur', 'vignette', 'chromatic_aberration'] },
                { key: 'fx_grp_transform', types: ['transform', 'distortion', 'kaleidoscope', 'voronoi_shatter', 'liquid_flow', 'prism'] },
                { key: 'fx_grp_art', types: ['cel_shading', 'sketch', 'crosshatch', 'watercolor', 'kuwahara', 'emboss', 'halftone', 'cmyk_halftone', 'lego'] },
                { key: 'fx_grp_materials', types: ['chrome', 'iridescent', 'hologram', 'tron', 'matrix_3d', 'night_vision'] },
                { key: 'fx_grp_retro', types: ['grain', 'vhs', 'glitch', 'scanlines', 'crt_lens', 'pixelate', 'ascii', 'vectrex', 'gameboy'] },
            ];

            /**
             * Builds a single clickable effect item button for the library column.
             * @param {string} type
             * @returns {HTMLElement}
             */
            const createLibItemBtn = (type) => {
                const def = EFFECT_DEFS[type];
                const btn = document.createElement('div');
                Object.assign(btn.style, {
                    padding: '4px', background: 'rgb(var(--neutral-700))', borderRadius: '3px',
                    cursor: 'pointer', fontSize: '11px', textAlign: 'left',
                    display: 'flex', alignItems: 'center', gap: '6px', overflow: 'hidden',
                });
                fillIconLabel(btn, getFxIcon(type, def.icon), def.name, 'white-space:nowrap; overflow:hidden; text-overflow:ellipsis; flex:1;');
                btn.onclick = (e) => {
                    const newFx = {
                        id: Date.now() + Math.random(),
                        type: type,
                        enabled: true,
                        params: {}
                    };
                    Object.keys(def.uniforms).forEach(k => { if (!def.uniforms[k].hidden) newFx.params[k] = def.uniforms[k].default; });
                    if (type === 'paint') newFx.params.lines = [];
                    else if (type === 'crop_mask') { newFx.params.maskType = 'rectangle'; newFx.params.maskData = null; }
                    if (type === 'paint' || type === 'crop_mask') rebuildVectorTexture(layer, newFx);
                    if (e.shiftKey) layer.glRenderer.pipeline.push(newFx);
                    else layer.glRenderer.pipeline.unshift(newFx);
                    layer.glRenderer.syncActiveState();
                    selectedEffectId = newFx.id;
                    renderStack();
                    renderSettings();
                };
                return btn;
            };

            /**
             * Search field above the effect library: filters by effect name or id and hides empty groups.
             * @param {Array<{section: HTMLElement, items: Array<{el: HTMLElement, text: string}>}>} sections
             */
            const createLibSearch = (sections) => {
                const search = document.createElement('input');
                search.type = 'search';
                search.className = 'pcmc-input';
                search.placeholder = t('fx_search');
                Object.assign(search.style, {
                    position: 'sticky', top: '0', zIndex: '1', width: '100%', boxSizing: 'border-box',
                    marginBottom: '4px', padding: '3px 6px', fontSize: '11px',
                    background: 'rgb(var(--neutral-800))'
                });
                preventShortcuts(search);
                const empty = document.createElement('div');
                Object.assign(empty.style, { display: 'none', color: '#666', fontSize: '10px', textAlign: 'center', marginTop: '8px' });
                empty.textContent = t('fx_search_none');
                const applyFilter = () => {
                    const q = search.value.trim().toLowerCase();
                    let totalShown = 0;
                    sections.forEach(({ section, items }) => {
                        let groupShown = 0;
                        items.forEach(({ el, text }) => {
                            const match = !q || text.includes(q);
                            el.style.display = match ? 'flex' : 'none';
                            if (match) groupShown++;
                        });
                        section.style.display = groupShown > 0 ? 'flex' : 'none';
                        totalShown += groupShown;
                    });
                    empty.style.display = totalShown ? 'none' : 'block';
                };
                search.oninput = applyFilter;
                search.onkeydown = (e) => {
                    if (e.key !== 'Escape') return;
                    search.value = '';
                    applyFilter();
                };
                search.onmousedown = (e) => e.stopPropagation();
                return { search, empty };
            };

            const renderLib = () => {
                const assigned = new Set();
                const resolvedGroups = FX_GROUPS.map((g) => ({
                    key: g.key,
                    types: g.types.filter((type) => {
                        if (!EFFECT_DEFS[type]) return false;
                        assigned.add(type);
                        return true;
                    }),
                })).filter((g) => g.types.length > 0);
                const leftovers = Object.keys(EFFECT_DEFS).filter((type) => !assigned.has(type));
                if (leftovers.length > 0) resolvedGroups.push({ key: 'fx_grp_other', types: leftovers });

                const sections = [];
                const { search, empty } = createLibSearch(sections);
                colLib.append(search, empty);

                resolvedGroups.forEach((group, groupIdx) => {
                    const section = document.createElement('div');
                    Object.assign(section.style, {
                        display: 'flex', flexDirection: 'column', gap: '1px',
                        marginTop: groupIdx === 0 ? '0px' : '5px',
                    });
                    const head = document.createElement('div');
                    head.textContent = t(group.key);
                    Object.assign(head.style, {
                        fontSize: '9px', fontWeight: '600', letterSpacing: '0.05em', textTransform: 'uppercase',
                        color: 'rgb(var(--neutral-400))', padding: '2px 3px 1px',
                        borderBottom: '1px solid rgba(255,255,255,0.06)', marginBottom: '1px', userSelect: 'none',
                    });
                    section.appendChild(head);

                    const items = [];
                    group.types.forEach((type) => {
                        const btn = createLibItemBtn(type);
                        items.push({ el: btn, text: `${EFFECT_DEFS[type].name} ${type}`.toLowerCase() });
                        section.appendChild(btn);
                    });
                    sections.push({ section, items });
                    colLib.appendChild(section);
                });
            };

            const renderSettings = () => {
                layer._pcmc_render_settings = renderSettings;
                colSettings.innerHTML = ''; 
                let imgSpoiler = null;
                const fx = layer.glRenderer.pipeline.find(f => f.id === selectedEffectId);
                if (!fx) { colSettings.innerHTML = `<div style="color:#666;font-size:10px;text-align:center;margin-top:20px;">${t('fx_sel')}</div>`; return; }

                // Helper for Input Row
                const createInputRow = (label, min, max, step, val, onChange) => {
                    const container = document.createElement('div');
                    Object.assign(container.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: '#ccc', marginBottom: '2px' });
                    
                    const lbl = document.createElement('span'); lbl.textContent = label; lbl.style.width = '60px';
                    const wrapper = document.createElement('div'); Object.assign(wrapper.style, { display: 'flex', alignItems: 'center', gap: '4px', flex: '1' });
                    
                    const range = document.createElement('input'); range.type = 'range'; range.min = min; range.max = max; range.step = step; range.value = val;
                    Object.assign(range.style, { flex: '1', cursor: 'pointer', height: '10px' });
                    
                    const num = document.createElement('input'); num.type = 'number'; num.min = min; num.max = max; num.step = step; num.value = val;
                    num.className = 'pcmc-input';
                    Object.assign(num.style, { width: '40px', padding: '1px', fontSize: '10px' });
                    
                    const update = (v) => { const clamped = Math.max(min, Math.min(max, parseFloat(v))); range.value = clamped; num.value = clamped; onChange(clamped); };
                    range.oninput = (e) => { num.value = range.value; onChange(parseFloat(range.value)); };
                    num.onchange = (e) => update(e.target.value);
                    [range, num].forEach(el => el.onmousedown = e => e.stopPropagation());
                    
                    wrapper.append(range, num); container.append(lbl, wrapper);
                    return container;
                };

                const def = EFFECT_DEFS[fx.type];
                
                if (fx.type === 'paint') {
                    const paintContainer = document.createElement('div');
                    Object.assign(paintContainer.style, {
                        display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '6px',
                        borderBottom: '1px solid #333', paddingBottom: '6px'
                    });
                    
                    const title = document.createElement('div');
                    title.textContent = 'Paint Controls:';
                    title.style.cssText = 'font-size: 10px; color: #888; text-align: left; font-weight: bold; margin-bottom: 2px;';
                    paintContainer.appendChild(title);
                    
                    // 1. Color Picker
                    const colorRow = document.createElement('div');
                    Object.assign(colorRow.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: '#ccc' });
                    const colorLabel = document.createElement('span'); colorLabel.textContent = 'Color:';
                    const colorInput = document.createElement('input'); colorInput.type = 'color';
                    colorInput.value = fx.params.brushColor || '#ff0000';
                    Object.assign(colorInput.style, {
                        border: 'none', background: 'transparent', width: '40px', height: '18px', cursor: 'pointer', padding: '0'
                    });
                    colorInput.onchange = (e) => {
                        fx.params.brushColor = e.target.value;
                    };
                    colorInput.onmousedown = e => e.stopPropagation();
                    colorRow.append(colorLabel, colorInput);
                    
                    // 2. Brush Size
                    if (fx.params.brushSize === undefined) fx.params.brushSize = 10;
                    const sizeRow = createInputRow('Size:', 1, 100, 1, fx.params.brushSize, (v) => {
                        fx.params.brushSize = v;
                    });
                    
                    // 3. Brush Opacity
                    if (fx.params.brushOpacity === undefined) fx.params.brushOpacity = 1.0;
                    const opacityRow = createInputRow('Flow:', 0.01, 1.0, 0.01, fx.params.brushOpacity, (v) => {
                        fx.params.brushOpacity = v;
                    });
                    
                    // 4. Drawing Mode Button
                    const drawBtn = document.createElement('button');
                    drawBtn.className = 'pcmc-btn';
                    drawBtn.style.width = '100%';
                    
                    const isDrawing = (window._pcmc_active_paint_effect === fx.id);
                    fillIconLabel(drawBtn, renderSvgIcon(isDrawing ? 'stop' : 'pen', 12), isDrawing ? t('fx_paint_stop') : t('fx_paint_start'));
                    drawBtn.style.display = 'inline-flex';
                    drawBtn.style.alignItems = 'center';
                    drawBtn.style.justifyContent = 'center';
                    drawBtn.style.gap = '5px';
                    if (isDrawing) {
                        drawBtn.style.background = 'rgb(var(--accent-600) / 0.3)';
                        drawBtn.style.borderColor = 'rgb(var(--accent-600))';
                    }
                    
                    drawBtn.onclick = () => {
                        if (window._pcmc_active_paint_effect === fx.id) {
                            stopDrawingMode(layer);
                        } else {
                            startDrawingMode(layer, fx);
                        }
                        renderSettings();
                    };
                    
                    // 5. Clear Button
                    const clearBtn = document.createElement('button');
                    clearBtn.className = 'pcmc-btn pcmc-btn-secondary';
                    clearBtn.style.cssText = 'width:100%; margin-top:2px; display:inline-flex; align-items:center; justify-content:center; gap:5px;';
                    fillIconLabel(clearBtn, renderSvgIcon('trash', 12), t('fx_paint_clear'));
                    clearBtn.onclick = () => {
                        fx.params.lines = [];
                        rebuildVectorTexture(layer, fx);
                        layer.glRenderer.render();
                    };
                    
                    paintContainer.append(colorRow, sizeRow, opacityRow, drawBtn, clearBtn);
                    colSettings.appendChild(paintContainer);
                }

                if (fx.type === 'crop_mask') {
                    const maskContainer = document.createElement('div');
                    Object.assign(maskContainer.style, {
                        display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '6px',
                        borderBottom: '1px solid #333', paddingBottom: '6px'
                    });
                    
                    const title = document.createElement('div');
                    title.textContent = 'Crop Mask Controls:';
                    title.style.cssText = 'font-size: 10px; color: #888; text-align: left; font-weight: bold; margin-bottom: 2px;';
                    maskContainer.appendChild(title);
                    
                    // 1. Shape Type Selector
                    const typeRow = document.createElement('div');
                    Object.assign(typeRow.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: '#ccc' });
                    const typeLabel = document.createElement('span'); typeLabel.textContent = 'Shape:';
                    
                    const typeSelect = document.createElement('select');
                    typeSelect.className = 'pcmc-input';
                    Object.assign(typeSelect.style, {
                        fontSize: '10px', padding: '2px', background: '#111', border: '1px solid #444', color: '#ccc', borderRadius: '3px'
                    });
                    ['rectangle', 'circle', 'path'].forEach(shape => {
                        const opt = document.createElement('option');
                        opt.value = shape;
                        opt.textContent = shape.toUpperCase();
                        typeSelect.appendChild(opt);
                    });
                    typeSelect.value = fx.params.maskType || 'rectangle';
                    typeSelect.onchange = (e) => {
                        fx.params.maskType = e.target.value;
                        fx.params.maskData = null; // reset mask when changing shape
                        rebuildVectorTexture(layer, fx);
                        layer.glRenderer.render();
                        renderSettings();
                    };
                    typeSelect.onmousedown = e => e.stopPropagation();
                    typeRow.append(typeLabel, typeSelect);
                    
                    // 2. Edit Mask Button
                    const editBtn = document.createElement('button');
                    editBtn.className = 'pcmc-btn';
                    editBtn.style.cssText = 'width:100%; display:inline-flex; align-items:center; justify-content:center; gap:5px;';
                    
                    const isEditing = (window._pcmc_active_mask_effect === fx.id);
                    fillIconLabel(editBtn, renderSvgIcon(isEditing ? 'stop' : 'scissors', 12), isEditing ? t('fx_mask_stop') : t('fx_mask_start'));
                    if (isEditing) {
                        editBtn.style.background = 'rgb(var(--accent-600) / 0.3)';
                        editBtn.style.borderColor = 'rgb(var(--accent-600))';
                    }
                    
                    editBtn.onclick = () => {
                        if (window._pcmc_active_mask_effect === fx.id) {
                            stopDrawingMode(layer);
                        } else {
                            startMaskingMode(layer, fx);
                        }
                        renderSettings();
                    };
                    
                    // 3. Clear Button
                    const clearBtn = document.createElement('button');
                    clearBtn.className = 'pcmc-btn pcmc-btn-secondary';
                    clearBtn.style.cssText = 'width:100%; margin-top:2px; display:inline-flex; align-items:center; justify-content:center; gap:5px;';
                    fillIconLabel(clearBtn, renderSvgIcon('trash', 12), t('fx_mask_clear'));
                    clearBtn.onclick = () => {
                        fx.params.maskData = null;
                        rebuildVectorTexture(layer, fx);
                        layer.glRenderer.render();
                        if (window._pcmc_active_mask_effect === fx.id) {
                            startMaskingMode(layer, fx); // restart drawing overlay
                        }
                    };
                    
                    maskContainer.append(typeRow, editBtn, clearBtn);
                    colSettings.appendChild(maskContainer);
                }

                let overlayScaleUi = null;
                if (fx.type === 'overlay') {
                    overlayScaleUi = buildOverlayScaleBar(layer, fx, () => {
                        layer.glRenderer.renderSingleFrame();
                        renderSettings();
                        updateFilters();
                    });
                    layer.glRenderer.onOverlayLoaded = (loadedId) => {
                        if (loadedId === fx.id && overlayScaleUi) overlayScaleUi.refreshBadge();
                    };
                    colSettings.appendChild(overlayScaleUi.container);
                }

                Object.keys(def.uniforms).forEach(uName => {
                    const u = def.uniforms[uName];
                    if (u.hidden) return;
                    
                    const targetParent = colSettings;

                    if (u.type === 'gradient') {
                        const container = document.createElement('div');
                        Object.assign(container.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: '#ccc', marginBottom: '4px', gap: '8px' });
                        const lbl = document.createElement('span'); lbl.textContent = u.label; lbl.style.width = '60px';
                        
                        const swatch = document.createElement('div');
                        Object.assign(swatch.style, {
                            width: '40px', height: '16px', borderRadius: '3px', border: '1px solid #555', cursor: 'pointer',
                            background: fx.params[uName] || 'linear-gradient(to right, #000, #fff)'
                        });
                        
                        const btn = document.createElement('button');
                        btn.className = 'pcmc-btn pcmc-btn-secondary pcmc-btn-sm';
                        btn.textContent = t('btn_gradient') || 'Gradient...';
                        Object.assign(btn.style, { flex: '1', height: '20px', padding: '0 4px', fontSize: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' });
                        
                        const openEditor = (e) => {
                            e.stopPropagation();
                            openGradientPopup(fx.params[uName] || 'linear-gradient(to right, #000 0%, #fff 100%)', (newGrad) => {
                                fx.params[uName] = newGrad;
                                swatch.style.background = newGrad.split(' /*')[0];
                                updateFilters();
                            });
                        };
                        btn.onclick = openEditor;
                        swatch.onclick = openEditor;
                        
                        container.append(lbl, swatch, btn);
                        targetParent.appendChild(container);
                    } else if (u.type === 'vec3') {
                        const toHex = (c) => Math.round(c * 255).toString(16).padStart(2, '0');
                        const rgb = fx.params[uName] || [0, 1, 0];
                        
                        const pickerRow = window.PCMC_UI.createColorPicker({
                            label: u.label,
                            color: `#${toHex(rgb[0])}${toHex(rgb[1])}${toHex(rgb[2])}`,
                            hasGlass: false,
                            onChange: (data) => {
                                const hex = data.color;
                                const bigint = parseInt(hex.slice(1), 16);
                                fx.params[uName] = [(bigint >> 16 & 255) / 255, (bigint >> 8 & 255) / 255, (bigint & 255) / 255];
                            }
                        });
                        targetParent.appendChild(pickerRow);
                    } else if (u.type === 'text') {
                        const container = document.createElement('div');
                        Object.assign(container.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: '#ccc', marginBottom: '2px' });
                        const lbl = document.createElement('span'); lbl.textContent = u.label; lbl.style.width = '60px';
                        const input = document.createElement('input');
                        input.type = 'text';
                        input.className = 'pcmc-input';
                        input.value = fx.params[uName] || '';
                        Object.assign(input.style, { flex: '1', padding: '2px', fontSize: '10px', background: '#222', border: '1px solid #444', color: '#ccc', borderRadius: '2px' });
                        input.oninput = (e) => {
                            fx.params[uName] = e.target.value;
                        };
                        input.onmousedown = e => e.stopPropagation();
                        container.append(lbl, input);
                        targetParent.appendChild(container);
                    } else if (u.type === 'boolean') {
                        const container = document.createElement('div');
                        Object.assign(container.style, { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: '#ccc', marginBottom: '2px' });
                        const lbl = document.createElement('span'); lbl.textContent = u.label; lbl.style.width = '60px';
                        
                        const labelWrap = document.createElement('label');
                        labelWrap.className = 'pcmc-switch pcmc-switch-sm';
                        
                        const checkbox = document.createElement('input');
                        checkbox.type = 'checkbox';
                        checkbox.checked = fx.params[uName] !== undefined ? !!fx.params[uName] : !!u.default;
                        checkbox.onchange = () => {
                            fx.params[uName] = checkbox.checked;
                            updateFilters();
                            layer.glRenderer.render();
                        };
                        checkbox.onmousedown = e => e.stopPropagation();
                        
                        const slider = document.createElement('span');
                        slider.className = 'pcmc-switch-slider';
                        
                        labelWrap.append(checkbox, slider);
                        container.append(lbl, labelWrap);
                        targetParent.appendChild(container);
                    } else {
                        targetParent.appendChild(createInputRow(u.label, u.min, u.max, u.step, fx.params[uName], (v) => {
                            fx.params[uName] = v;
                            if (fx.type === 'crop_mask' && uName === 'u_feather') {
                                rebuildVectorTexture(layer, fx);
                            }
                            if (overlayScaleUi && uName === 'u_scale') {
                                overlayScaleUi.refreshBadge();
                            }
                            layer.glRenderer.render();
                        }));
                    }
                });

                // Special case for LUT file loading
                if (fx.type === 'lut') {
                    const btn = document.createElement('button'); 
                    btn.textContent = t('fx_load_cube');
                    btn.className = 'pcmc-btn';
                    btn.style.cssText = 'margin-top:5px;width:100%;';
                    btn.onclick = () => {
                        const input = document.createElement('input'); input.type = 'file'; input.accept = '.cube';
                        input.onchange = (e) => {
                            const file = e.target.files[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = (evt) => layer.glRenderer.loadLUT(evt.target.result);
                            reader.readAsText(file);
                        };
                        input.click();
                    };
                    colSettings.appendChild(btn);
                };
                
                if (fx.type === 'overlay') {
                    const pathContainer = document.createElement('div');
                    Object.assign(pathContainer.style, {
                        display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '6px'
                    });

                    const pathLabel = document.createElement('span');
                    pathLabel.textContent = 'Image Path:';
                    pathLabel.style.cssText = 'font-size: 10px; color: #888; text-align: left;';

                    const resolvedInitial = (fx.params.image_path && /[\\/]/.test(fx.params.image_path))
                        ? fx.params.image_path
                        : (fileUrlToLocalPath(fx.params.image) || fx.params.image_path || '');
                    if (resolvedInitial && !fx.params.image_path) fx.params.image_path = resolvedInitial;

                    const pathRow = document.createElement('div');
                    Object.assign(pathRow.style, { display: 'flex', gap: '4px', alignItems: 'center', width: '100%' });

                    const pathInput = document.createElement('input');
                    pathInput.type = 'text';
                    pathInput.value = resolvedInitial;
                    pathInput.title = resolvedInitial;
                    pathInput.className = 'pcmc-input';
                    Object.assign(pathInput.style, {
                        fontSize: '10px', padding: '3px 6px', background: '#111', border: '1px solid #444',
                        color: '#ccc', outline: 'none', borderRadius: '3px', flex: '1', minWidth: '0', boxSizing: 'border-box'
                    });
                    
                    preventShortcuts(pathInput);

                    const openFolderBtn = document.createElement('button');
                    openFolderBtn.className = 'pcmc-btn';
                    openFolderBtn.title = t('fx_open_folder');
                    openFolderBtn.innerHTML = renderSvgIcon('folder', 13);
                    Object.assign(openFolderBtn.style, {
                        width: '24px', height: '24px', padding: '0', flexShrink: '0',
                        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer'
                    });
                    openFolderBtn.onclick = () => {
                        const api = window.__plasticity_mods_api;
                        if (!api) return;
                        try {
                            const { shell } = api.require('electron');
                            if (!shell) return;
                            const cur = pathInput.value.trim() || fileUrlToLocalPath(fx.params.image);
                            if (cur && api.fs && api.fs.existsSync(cur)) {
                                shell.showItemInFolder(cur);
                                return;
                            }
                            const fallbackDir = cur && api.path
                                ? api.path.dirname(cur)
                                : (api.env && api.env.cache && api.path ? api.path.join(api.env.cache, 'DualViewport') : '');
                            if (fallbackDir && api.fs && api.fs.existsSync(fallbackDir)) {
                                shell.openPath(fallbackDir);
                            } else if (api.env && api.env.cache) {
                                shell.openPath(api.env.cache);
                            }
                        } catch (err) {
                            console.error('[DualViewport] Failed to open folder:', err);
                        }
                    };

                    const loadFromPath = (pathVal) => {
                        const api = window.__plasticity_mods_api;
                        if (!api) return;

                        let resolvedPath = pathVal;
                        // Intelligent relative filename resolution:
                        // If user types just a filename (no slashes) and we have a previous full path,
                        // search for the new file in the same directory!
                        if (fx.params.image_path && !pathVal.includes('\\') && !pathVal.includes('/')) {
                            try {
                                const dir = api.path.dirname(fx.params.image_path);
                                resolvedPath = api.path.join(dir, pathVal);
                            } catch(e) {}
                        }

                        if (api.fs && api.fs.existsSync(resolvedPath)) {
                            try {
                                const ext = api.path.extname(resolvedPath).toLowerCase().replace('.', '');
                                const mime = ext === 'jpg' ? 'image/jpeg' : (ext === 'png' ? 'image/png' : 'image/' + ext);
                                const base64 = api.fs.readFileSync(resolvedPath, 'base64');
                                const dataUrl = `data:${mime};base64,${base64}`;
                                fx.params.image_path = resolvedPath;
                                pathInput.value = resolvedPath;
                                pathInput.title = resolvedPath;
                                layer.glRenderer.loadOverlay(dataUrl, fx.id);
                                pathInput.style.borderColor = '#444';
                            } catch(err) {
                                console.error('[DualViewport] Path read error:', err);
                                pathInput.style.borderColor = '#ef4444';
                            }
                        } else {
                            pathInput.style.borderColor = '#ef4444';
                        }
                    };

                    pathInput.onchange = (e) => {
                        loadFromPath(e.target.value.trim());
                    };

                    const btn = document.createElement('button'); 
                    btn.textContent = t('fx_load_img');
                    btn.className = 'pcmc-btn';
                    btn.style.cssText = 'margin-top:5px;width:100%;';
                    btn.onclick = () => {
                        let opened = false;
                        const api = window.__plasticity_mods_api;
                        if (api) {
                            // 1. Try native Electron dialog
                            try {
                                const electron = api.require('electron');
                                const remote = api.require('@electron/remote') || electron.remote;
                                const dialog = remote ? remote.dialog : null;
                                if (dialog) {
                                    const paths = dialog.showOpenDialogSync({
                                        properties: ['openFile'],
                                        filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'] }]
                                    });
                                    if (paths && paths[0]) {
                                        opened = true;
                                        const filePath = paths[0];
                                        loadFromPath(filePath);
                                    } else {
                                        opened = true; // User cancelled
                                    }
                                }
                            } catch (err) {
                                // Electron dialog unavailable: fall back to the file input below
                            }
                        }

                        // 2. Fallback to HTML input (no shell processes are spawned)
                        if (!opened) {
                            const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*';
                            input.onchange = (e) => {
                                const file = e.target.files[0];
                                if (file) {
                                    let filePath = file.path || '';
                                    if (!filePath && api) {
                                        try {
                                            const el = api.require('electron');
                                            if (el?.webUtils?.getPathForFile) filePath = el.webUtils.getPathForFile(file) || '';
                                        } catch (err) {}
                                    }
                                    filePath = filePath || file.name || '';
                                    fx.params.image_path = filePath;
                                    pathInput.value = filePath;
                                    pathInput.title = filePath;
                                    
                                    const reader = new FileReader();
                                    reader.onload = (evt) => {
                                        layer.glRenderer.loadOverlay(evt.target.result, fx.id);
                                        const updated = (fx.params.image_path && /[\\/]/.test(fx.params.image_path))
                                            ? fx.params.image_path
                                            : fileUrlToLocalPath(fx.params.image);
                                        if (updated) { pathInput.value = updated; pathInput.title = updated; }
                                    };
                                    reader.readAsDataURL(file);
                                }
                            };
                            input.click();
                        }
                    };

                    pathRow.append(pathInput, openFolderBtn);
                    pathContainer.append(pathLabel, pathRow);
                    colSettings.appendChild(pathContainer);
                    colSettings.appendChild(btn);
                }

                // Bottom "Reset parameters" button inside effect settings panel
                const resetBtn = document.createElement('button');
                resetBtn.className = 'pcmc-btn pcmc-btn-secondary';
                resetBtn.title = t('fx_reset');
                resetBtn.style.cssText = 'margin-top:8px;width:100%;display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:11px;opacity:0.85;';
                fillIconLabel(resetBtn, renderSvgIcon('refresh', 13), t('fx_reset'));
                const resetSvg = resetBtn.querySelector('svg');
                if (resetSvg) resetSvg.style.cssText = 'width:13px !important;height:13px !important;flex-shrink:0;';
                resetBtn.onmousedown = (e) => e.stopPropagation();
                resetBtn.onclick = () => {
                    const def = EFFECT_DEFS[fx.type];
                    if (!def) return;
                    Object.keys(def.uniforms || {}).forEach((uName) => {
                        const u = def.uniforms[uName];
                        if (!u || u.hidden || u.default === undefined) return;
                        fx.params[uName] = Array.isArray(u.default) ? [...u.default] : u.default;
                    });
                    if (fx.type === 'paint') {
                        fx.params.brushColor = '#ff0000';
                        fx.params.brushSize = 10;
                        fx.params.brushOpacity = 1.0;
                    } else if (fx.type === 'crop_mask') {
                        rebuildVectorTexture(layer, fx);
                    }
                    layer.glRenderer.renderSingleFrame();
                    renderSettings();
                    updateFilters();
                };
                colSettings.appendChild(resetBtn);
            };

            renderLib();
            renderStack();

            layer.renderStack = renderStack;
            layer.updateFilters = updateFilters;
        };

        // --- GLOBAL CONTROLS ROW ---
        const globalRow = document.createElement('div');
        Object.assign(globalRow.style, { display: 'flex', gap: '4px', marginTop: '4px', paddingTop: '4px', borderTop: '1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1))', justifyContent: 'center' });
        state.ui.globalRow = globalRow;
        controlsPanel.appendChild(globalRow);

        // [Layers Toggle]
        const toggleLayersBtn = createCtrlBtn(getIcon('icon_menu_layers', 'menu_layers'), '', t('tip_layer_ctrl'), () => {
            const isHidden = state.ui.layersContainer.style.display === 'none';
            state.ui.layersContainer.style.display = isHidden ? 'flex' : 'none';
            toggleLayersBtn.classList.toggle('active', isHidden);
            
            if (state.isFitted) {
                requestAnimationFrame(updateFit);
            } else if (isHidden) {
                requestAnimationFrame(() => {
                    const cw = state.ui.controlsPanel.offsetWidth + 20;
                    const ch = state.ui.controlsPanel.offsetHeight + 20;
                    
                    const reqW = cw;
                    const reqH = ch * state.aspectRatio;
                    const targetW = Math.max(state.viewport.offsetWidth, reqW, reqH);
                    
                    if (targetW > state.viewport.offsetWidth || Math.abs(state.viewport.offsetHeight - (targetW / state.aspectRatio)) > 2) {
                        state.viewport.style.width = targetW + 'px';
                        state.viewport.style.height = (targetW / state.aspectRatio) + 'px';
                    }
                });
            }
        }, '#b45309', null); // Will be inserted manually at the front

        // Helper to toggle Fit Mode
        const setFitMode = (active) => {
            state.isFitted = active;
            const btn = state.ui.fitBtn;
            const handle = state.viewport ? state.viewport.querySelector('.pcmc-resize-handle') : null;
            
            if (state.isFitted) {
                if (!state.sourceCanvas) { state.isFitted = false; return; }
                
                state.videoContainer.style.border = 'none';
                if (handle) handle.style.display = 'none';
                
                if (!state.resizeObserver) state.resizeObserver = new ResizeObserver(updateFit);
                state.resizeObserver.observe(state.sourceCanvas);
                window.addEventListener('resize', updateFit);
                
                updateFit();
                if (btn) btn.classList.add('active');
            } else {
                state.viewport.style.transform = 'none';
                if (handle) handle.style.display = 'block';
                
                if (state.resizeObserver) {
                    state.resizeObserver.disconnect();
                    state.resizeObserver = null;
                }
                window.removeEventListener('resize', updateFit);
                
                if (btn) btn.classList.remove('active');
            }
        };

        // Helper: thin vertical separator between button groups
        const mkSep = () => {
            const sep = document.createElement('div');
            Object.assign(sep.style, { width: '1px', height: '22px', background: 'rgba(255,255,255,0.15)', alignSelf: 'center', flexShrink: '0', margin: '0 2px' });
            return sep;
        };

        // ORDER: [Fit][Ghost] | [Add Layer][Del Layer] | [Link][Depth][PiP] || [Save shot]

        // [Fit]
        const fitBtn = createCtrlBtn(getIcon('icon_fit', 'fit'), 'Fit', t('tip_fit'), () => {
            setFitMode(!state.isFitted);
        }, '#b45309', globalRow);
        fitBtn.classList.add('fit-btn');
        state.ui.fitBtn = fitBtn;
        addMmbReset(fitBtn, () => {
            setFitMode(false);
        });

        // [Ghost]
        const ghostBtn = createCtrlBtn(getIcon('icon_ghost', 'ghost'), 'Ghost', t('tip_ghost'), () => setGhostMode(!state.isGhost), '#b45309', globalRow);
        ghostBtn.classList.add('ghost-btn');
        state.ui.ghostBtn = ghostBtn;
        addMmbReset(ghostBtn, () => {
            setGhostMode(false);
        });

        // || separator
        globalRow.appendChild(mkSep());

        // [Add Layer]
        const addLayerBtn = createCtrlBtn('', t('lbl_add_layer'), tf('tip_add_layer', { max: 5 }), () => addLayer(), '#1d4ed8', globalRow);
        addLayerBtn.classList.add('add-layer-btn');
        addLayerBtn.style.padding = '2px 6px';
        state.ui.addLayerBtn = addLayerBtn;
        
        // [Del Layer]
        const removeLayerBtn = createCtrlBtn('', t('lbl_del_layer'), t('tip_del_layer'), () => removeLastLayer(), '#7f1d1d', globalRow);
        removeLayerBtn.classList.add('remove-layer-btn');
        removeLayerBtn.style.padding = '2px 6px';
        state.ui.removeLayerBtn = removeLayerBtn;

        // | separator
        globalRow.appendChild(mkSep());

        // [Link]
        const linkBtn = createCtrlBtn(getIcon('icon_link', 'link'), 'Link', t('tip_link'), () => {
            state.isGlobalTransform = !state.isGlobalTransform;
            linkBtn.classList.toggle('active', state.isGlobalTransform);
            if (state.isGlobalTransform) {
                const ref = state.layers[0].config;
                state.layers.forEach(l => {
                    l.config.zoom = ref.zoom; l.config.panX = ref.panX; l.config.panY = ref.panY;
                    if (l.ui.updateTransformUI) l.ui.updateTransformUI();
                });
                updateVideoTransform();
            }
        }, '#b45309', globalRow);
        linkBtn.classList.toggle('active', state.isGlobalTransform);
        addMmbReset(linkBtn, () => {
            state.isGlobalTransform = false;
            linkBtn.classList.remove('active');
        });

        // [Z-Index / Depth]
        // Switch host and fit in one synchronous step, so the browser paints only the final layout
        const setDepth = (overlay) => {
            placeViewport(overlay);
            orderBtn.classList.toggle('active', overlay);
            setFitMode(true);
            syncUI();
        };
        const orderBtn = createCtrlBtn(getIcon('icon_menu_layers', 'layers'), 'Depth', t('tip_depth'), () => {
            setDepth(!state.isOverlay);
        }, '#b45309', globalRow);
        orderBtn.classList.toggle('active', state.isOverlay);
        addMmbReset(orderBtn, () => setDepth(true));

        // [PiP]
        createCtrlBtn(getIcon('icon_pip', 'pip'), 'PiP', t('tip_pip'), togglePiP, '#444', globalRow);

        // || separator
        globalRow.appendChild(mkSep());

        // [Save shot] - floppy disk icon from Icons/save.svg
        const saveShotIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>`;
        const saveShotBtn = createCtrlBtn(saveShotIcon, t('lbl_screenshot'), t('tip_screenshot'), saveScreenshot, '#047857', globalRow);

        // [Close] Button
        createCtrlBtn(getIcon('icon_close', 'close'), '', t('tip_close'), closeViewport, '#c00', globalRow);

        // Insert Layers Toggle at the beginning
        globalRow.insertBefore(toggleLayersBtn, globalRow.firstChild);

        // 7. Create Layers (Start with 1, max 5 via +/- Layer buttons)
        const MAX_LAYERS = 5;
        state.stream = state.sourceCanvas.captureStream(144);
        
        const addLayer = () => {
            if (state.layers.length >= MAX_LAYERS) return;
            const i = state.layers.length;
            const layerObj = createLayer(i, state.stream);
            
            compositionView.appendChild(layerObj.container);
            state.layers.push(layerObj);
            createLayerUI(layerObj);
            
            // Blend mode
            if (i === 0) {
                state.compositionView.style.mixBlendMode = 'normal';
                layerObj.container.style.mixBlendMode = 'normal';
            } else {
                layerObj.container.style.mixBlendMode = layerObj.config.blendMode;
            }

            layerObj.container.style.display = layerObj.config.visible ? 'block' : 'none';
            layerObj.video.play().catch(() => {});
            
            // Update Add/Remove buttons
            updateLayerBtns();
            updateWrapperBackground();
            state.selectedLayerIndex = i;
            updateSelectionUI();
        };
        
        const removeLastLayer = () => {
            if (state.layers.length <= 1) return;
            const layer = state.layers.pop();
            
            // Cleanup
            if (layer.glRenderer) layer.glRenderer.destroy();
            if (layer.container) layer.container.remove();
            if (layer.ui.block) layer.ui.block.remove();
            // Remove fxWrapper and aiSettingsRow if they are part of this layer
            // They are stored via layersContainer children that were prepended for this layer
            // We can track them by the layer object
            if (layer.ui.fxWrapper) layer.ui.fxWrapper.remove();
            if (layer.ui.aiSettingsRow) layer.ui.aiSettingsRow.remove();
            
            // Reset selection if needed
            if (state.selectedLayerIndex >= state.layers.length) {
                state.selectedLayerIndex = state.layers.length - 1;
            }
            
            updateLayerBtns();
            updateSelectionUI();
        };
        
        const updateLayerBtns = () => {
            if (state.ui.addLayerBtn) {
                const atMax = state.layers.length >= MAX_LAYERS;
                state.ui.addLayerBtn.style.opacity = atMax ? '0.4' : '1';
                state.ui.addLayerBtn.style.pointerEvents = atMax ? 'none' : 'auto';
                state.ui.addLayerBtn.title = atMax
                    ? tf('tip_max_layers', { max: MAX_LAYERS })
                    : tf('tip_add_layer', { max: MAX_LAYERS });
            }
            if (state.ui.removeLayerBtn) {
                const atMin = state.layers.length <= 1;
                state.ui.removeLayerBtn.style.opacity = atMin ? '0.4' : '1';
                state.ui.removeLayerBtn.style.pointerEvents = atMin ? 'none' : 'auto';
            }
        };
        
        // Create initial single layer
        addLayer();
        updateWrapperBackground();

        // --- HEADER ROW (inserted by addLayer()) ---
        
        // --- STATS ROW ---
        createStatsRow(controlsPanel, state.layers[0].video);

        // Initialize selection
        state.selectedLayerIndex = 0;
        updateSelectionUI();

        // Initial placement based on state
        placeViewport(state.isOverlay);

        if (window.PCMC_UI && window.PCMC_UI.bringWindowToFront) {
            window.PCMC_UI.bringWindowToFront(wrapper);
        }

        // 8. Update state & Start Stream
        state.viewport = wrapper;
        state.videoContainer = videoContainer;
        
        // Auto-enable Fit mode on launch
        requestAnimationFrame(() => setFitMode(true));
        
        console.log('%c[PCMC] %c[DualViewport] PIP started via captureStream.', 'color: #f59e0b; font-weight: bold;', 'color: white;');
    };

    /**
     * Creates the toggle button on the main UI (captured by ModPanel via data-pcmc-panel-btn).
     */
    const createUiButton = () => {
        console.log('%c[PCMC] %c[DualViewport] Creating UI button...', 'color: #f59e0b; font-weight: bold;', 'color: white;');
        if (document.getElementById('dual-viewport-btn')) return;

        const btn = document.createElement('button');
        btn.id = 'dual-viewport-btn';
        btn.dataset.pcmcPanelBtn = '1';
        const pipIconFallback = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="2" ry="2"></rect><rect x="12" y="12" width="8" height="8" rx="1" ry="1"></rect></svg>';
        btn.innerHTML = window.PCMC_IconManager ? window.PCMC_IconManager.getIcon('dual_viewport', modDir, pipIconFallback) : pipIconFallback;
        btn.title = t('tip_main_btn');
        btn.dataset.originalTitle = t('tip_main_btn'); // For ModPanel tooltip
        btn.style.order = '19';

        btn.onclick = toggleViewport;

        document.body.appendChild(btn);

        console.log('%c[PCMC] %c[DualViewport] Initialized.', 'color: #f59e0b; font-weight: bold;', 'color: white;');
    };

    /**
     * Main entry point.
     */
    const main = () => {
        console.log('%c[PCMC] %c[DualViewport] Main entry point.', 'color: #f59e0b; font-weight: bold;', 'color: white;');
        setTimeout(createUiButton, 500);
    };

    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        main();
    } else {
        window.addEventListener('load', main);
    }

})();