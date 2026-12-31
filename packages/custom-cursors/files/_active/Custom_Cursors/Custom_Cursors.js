(function () {
    'use strict';

    if (typeof window === 'undefined') return;
    const api = window.__plasticity_mods_api;
    if (!api) return;

    const STORAGE_KEY = 'cursor_settings';
    const CURSORS_ROOT = api.path.join(api.env.storage, 'Cursors'); 

    const CURSOR_TYPES = [
        { id: 'default', label: 'lbl_cur_default', keys: ['default', 'arrow', 'normal', 'main'], infKeys: ['pointer'], fallbackHotspot: 'top-left', css: 'html, body, *' },
        { id: 'pointer', label: 'lbl_cur_pointer', keys: ['pointer', 'hand', 'link'], infKeys: ['link', 'hand'], fallbackHotspot: 'top-left', css: 'button, a, .pointer, [role="button"], [type="button"]' },
        { id: 'text', label: 'lbl_cur_text', keys: ['text', 'ibeam', 'input'], infKeys: ['text'], fallbackHotspot: 'center', css: 'input, textarea, .text, [contenteditable="true"]' },
        { id: 'move', label: 'lbl_cur_move', keys: ['move', 'drag'], infKeys: ['move'], fallbackHotspot: 'center', css: '.move, [data-cursor="move"]' },
        { id: 'crosshair', label: 'lbl_cur_crosshair', keys: ['cross', 'precision'], infKeys: ['cross'], fallbackHotspot: 'center', css: '.crosshair' },
        { id: 'ew-resize', label: 'lbl_cur_resize_h', keys: ['ew', 'horizontal', 'width', 'col'], infKeys: ['horz'], fallbackHotspot: 'center', css: '.ew-resize, .col-resize' },
        { id: 'ns-resize', label: 'lbl_cur_resize_v', keys: ['ns', 'vertical', 'height', 'row'], infKeys: ['vert'], fallbackHotspot: 'center', css: '.ns-resize, .row-resize' },
        { id: 'nesw-resize', label: 'lbl_cur_resize_d1', keys: ['nesw', 'dgn2'], infKeys: ['dgn2'], fallbackHotspot: 'center', css: '.nesw-resize' },
        { id: 'nwse-resize', label: 'lbl_cur_resize_d2', keys: ['nwse', 'dgn1'], infKeys: ['dgn1'], fallbackHotspot: 'center', css: '.nwse-resize' },
        { id: 'not-allowed', label: 'lbl_cur_not_allowed', keys: ['no', 'block', 'forbidden', 'unavail'], infKeys: ['unavailable'], fallbackHotspot: 'top-left', css: '.not-allowed, [disabled]' },
        { id: 'help', label: 'lbl_cur_help', keys: ['help'], infKeys: ['help'], fallbackHotspot: 'top-left', css: '.help, [cursor="help"]' },
        { id: 'progress', label: 'lbl_cur_busy', keys: ['busy', 'wait', 'work'], infKeys: ['busy', 'work'], fallbackHotspot: 'top-left', css: '.wait, .progress' }
    ];

    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';
    const getIcon = (name, fallback) => window.PCMC_IconManager ? window.PCMC_IconManager.getIcon(name, modDir, fallback) : fallback;

    const ICONS = {
        edit: getIcon('edit', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>'),
        trash: getIcon('trash', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'),
        back: getIcon('back', '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg>'),
        settings: getIcon('gear', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>'),
        repeat: getIcon('repeat', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 1 21 5"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 23 3 19"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>'),
        main_cursor: getIcon('main_cursor', '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M3 3L10 21L13 13.5L20.5 10.5L3 3Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>')
    };

    const langData = {
        "title": "Cursor Packs",
        "btn_import": "Import Folder / Pack",
        "lbl_active": "Active Pack:",
        "lbl_none": "Default",
        "lbl_scale": "Scale:",
        "col_pack": "Pack Name",
        "col_prev": "Preview",
        "col_actions": "Actions",
        "msg_imp": "Pack imported successfully!",
        "err_imp": "Import failed:",
        "title_edit": "Edit Pack:",
        "tip_scale_warn": "Scale works for .CUR, .PNG, .SVG",
        "msg_warn_formats": "Supported formats: .cur, .png, .svg, .ani. Do not import .zip archives directly.",
        "pack_default": "Plasticity Default",
        "title_settings": "Cursor Settings",
        "btn_back": "Back",
        "btn_edit": "Edit",
        "btn_delete": "Delete",
        "btn_settings": "Settings",
        "btn_change": "Change",
        "btn_set": "Set",
        "lbl_fill_color": "Fill Color",
        "lbl_use_theme": "Use Theme Accent",
        "tip_change_color": "Change Color",
        "lbl_custom_color": "Custom Color:",
        "lbl_stroke": "Stroke",
        "lbl_shadow": "Enable Shadow",
        "lbl_opacity": "Opacity:",
        "btn_match_fill": "Match Fill Color",
        "title_delete_pack": "Delete Pack",
        "msg_delete_confirm": "Delete",
        "btn_cancel": "Cancel",
        "lbl_width": "Width",
        "lbl_none_val": "None",
        "lbl_cur_default": "Default",
        "lbl_cur_pointer": "Pointer",
        "lbl_cur_text": "Text",
        "lbl_cur_move": "Move",
        "lbl_cur_crosshair": "Crosshair",
        "lbl_cur_resize_h": "Resize Horz",
        "lbl_cur_resize_v": "Resize Vert",
        "lbl_cur_resize_d1": "Resize Diag 1",
        "lbl_cur_resize_d2": "Resize Diag 2",
        "lbl_cur_not_allowed": "Not Allowed",
        "lbl_cur_help": "Help",
        "lbl_cur_busy": "Busy/Work"
    };

    function loadTranslations() {
        if (typeof api === 'undefined' || !api) return;
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
        if (currentLang === 'en') return;

        const MOD_NAME = 'Custom_Cursors'; // имя JS-файла мода без расширения

        try {
            const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
            if (!baseDir) return;

            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            const candidates = [
                api.path.join(baseDir, fileName),                                    // 1. Папка мода (приоритет)
                api.path.join(api.path.dirname(baseDir), 'localization', fileName),  // 2. Общая папка (запасной)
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
    const t = (k) => langData[k] || k;

    const DEFAULT_INTERNAL = {
        useThemeColor: true,
        customColor: '#007aff',
        strokeColor: '#ffffff',
        strokeWidth: 1.5,
        shadow: true,
        shadowOpacity: 0.3,
        shadowBlur: 2,
        scale: 1.0
    };

    let state = {
        enabled: false,
        activePackName: null,
        scale: 1.0,
        packs: [],
        internalSettings: { ...DEFAULT_INTERNAL }
    };

    function loadData() {
        if (!api.fs.existsSync(CURSORS_ROOT)) api.fs.mkdirSync(CURSORS_ROOT, { recursive: true });
        
        if (api && api.storage) {
            const data = api.storage.get(STORAGE_KEY);
            if (data) {
                state.enabled = data.enabled || false;
                state.activePackName = data.activePackName || null;
                state.scale = data.scale || 1.0;
                state.internalSettings = { ...DEFAULT_INTERNAL, ...(data.internalSettings || {}) };
            }
        }

        state.packs = [];
        try {
            const items = api.fs.readdirSync(CURSORS_ROOT, { withFileTypes: true });
            items.forEach(item => {
                if (item.isDirectory()) {
                    const packName = item.name;
                    const packPath = api.path.join(CURSORS_ROOT, packName);
                    const files = {};
                    try {
                        const mapPath = api.path.join(packPath, '_map.json');
                        if (api.fs.existsSync(mapPath)) {
                            Object.assign(files, JSON.parse(api.fs.readFileSync(mapPath, 'utf-8')));
                        } else {
                            const packFiles = api.fs.readdirSync(packPath);
                            CURSOR_TYPES.forEach(type => {
                                const match = packFiles.find(f => {
                                    const lower = f.toLowerCase();
                                    return type.keys && type.keys.some(k => lower.includes(k));
                                });
                                if (match) files[type.id] = match;
                            });
                        }
                    } catch(e){}
                    state.packs.push({ name: packName, files: files });
                }
            });
            
            state.packs.unshift({
                name: t('pack_default'),
                isInternal: true,
                files: {
                    default: 'internal:default',
                    pointer: 'internal:pointer',
                    text: 'internal:text',
                    move: 'internal:move',
                    crosshair: 'internal:crosshair',
                    'ew-resize': 'internal:ew-resize',
                    'ns-resize': 'internal:ns-resize',
                    'nesw-resize': 'internal:nesw-resize',
                    'nwse-resize': 'internal:nwse-resize',
                    'not-allowed': 'internal:not-allowed',
                    help: 'internal:help',
                    progress: 'internal:progress'
                }
            });
        } catch(e) {}
    }

    function saveData() {
        if (api && api.storage) api.storage.set(STORAGE_KEY, { 
            enabled: state.enabled, 
            activePackName: state.activePackName,
            scale: state.scale,
            internalSettings: state.internalSettings
        });
    }

    function savePackMapping(packName, files) {
        try {
            const mapPath = api.path.join(CURSORS_ROOT, packName, '_map.json');
            api.fs.writeFileSync(mapPath, JSON.stringify(files, null, 2));
        } catch(e){}
    }

    function parseInfAndMap(infContent, packFiles) {
        const mapping = {};
        try {
            const stringsMatch = infContent.match(/\[Strings\]([\s\S]*?)(?:\[|$)/i);
            if (!stringsMatch) return mapping;
            const lines = stringsMatch[1].split(/\r?\n/);
            lines.forEach(line => {
                const parts = line.match(/^\s*(\w+)\s*=\s*"([^"]+)"/);
                if (parts) {
                    const key = parts[1].toLowerCase();
                    const fileName = parts[2];
                    const type = CURSOR_TYPES.find(t => t.infKeys && t.infKeys.includes(key));
                    if (type) {
                        const actualFile = packFiles.find(f => f.toLowerCase() === fileName.toLowerCase());
                        if (actualFile) mapping[type.id] = actualFile;
                    }
                }
            });
        } catch(e) { console.error('%c[PCMC] %c[CustomCursors] INF Parse Error', 'color: #8b5cf6; font-weight: bold;', 'color: white;', e); }
        return mapping;
    }

    function parseCurFile(buffer) {
        try {
            if (buffer.readUInt16LE(0) !== 0 || buffer.readUInt16LE(2) !== 2) return null;

            const count = buffer.readUInt16LE(4);
            if (count === 0) return null;

            let bestEntry = null;
            let maxArea = 0;

            for (let i = 0; i < count; i++) {
                const offset = 6 + (i * 16); 
                
                let w = buffer.readUInt8(offset);
                let h = buffer.readUInt8(offset + 1);
                if (w === 0) w = 256;
                if (h === 0) h = 256;

                const hx = buffer.readUInt16LE(offset + 4);
                const hy = buffer.readUInt16LE(offset + 6);
                
                const area = w * h;
                if (area > maxArea) {
                    maxArea = area;
                    bestEntry = { hotspotX: hx, hotspotY: hy };
                }
            }

            if (!bestEntry) return null;

            const icoBuffer = api.Buffer.from(buffer);
            icoBuffer.writeUInt16LE(1, 2); 

            const blob = new Blob([icoBuffer], { type: 'image/x-icon' });
            return { blob, hotspotX: bestEntry.hotspotX, hotspotY: bestEntry.hotspotY };

        } catch (e) {
            console.error('%c[PCMC] %c[CustomCursors] CUR Parse Error', 'color: #8b5cf6; font-weight: bold;', 'color: white;', e);
            return null;
        }
    }

    function getThemeColor() {
        try {
            const div = document.createElement('div');
            div.style.color = 'rgb(var(--accent-600))';
            div.style.display = 'none';
            document.body.appendChild(div);
            const color = getComputedStyle(div).color;
            div.remove();
            return color && color !== '' ? color : '#007aff';
        } catch(e) { return '#007aff'; }
    }

    function generateInternalCursor(typeId, scale, settings) {
        return new Promise((resolve) => {
            const s = settings || state.internalSettings;
            const color = s.useThemeColor ? getThemeColor() : s.customColor;
            const strokeColor = s.strokeColor;
            const sw = s.strokeWidth;
            
            const baseSize = 24;
            const w = Math.round(baseSize * scale);
            const h = Math.round(baseSize * scale);

            const filterDef = s.shadow ? `<defs><filter id="shadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="0" dy="${1 * scale}" stdDeviation="${(s.shadowBlur/2) * scale}" flood-color="black" flood-opacity="${s.shadowOpacity}"/></filter></defs>` : '';
            const filterAttr = s.shadow ? 'filter="url(#shadow)"' : '';

            const commonAttrs = 'shape-rendering="geometricPrecision"';
            let svgContent = '';
            let x = 0, y = 0;

            if (typeId === 'internal:text') { 
                svgContent = `<g ${filterAttr}><path d="M12 4V20" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"/><path d="M9 4H15" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"/><path d="M9 20H15" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"/><path d="M12 4V20" stroke="${strokeColor}" stroke-width="1" stroke-opacity="0.5"/></g>`;
                x = 12; y = 12;
            } else if (typeId === 'internal:move') { 
                svgContent = `<g ${filterAttr}><path d="M12 3L15 6M12 3L9 6M12 3V21M12 21L15 18M12 21L9 18M3 12L6 9M3 12L6 15M3 12H21M21 12L18 9M21 12L18 15" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="2" fill="${color}"/></g>`;
                x = 12; y = 12;
            } else if (typeId === 'internal:crosshair') {
                svgContent = `<g ${filterAttr}><path d="M12 4V20M4 12H20" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"/></g>`;
                x = 12; y = 12;
            } else if (typeId === 'internal:ew-resize') { 
                svgContent = `<g ${filterAttr}><path d="M3 12H21M3 12L7 8M3 12L7 16M21 12L17 8M21 12L17 16" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
                x = 12; y = 12;
            } else if (typeId === 'internal:ns-resize') { 
                svgContent = `<g ${filterAttr}><path d="M12 3V21M12 3L8 7M12 3L16 7M12 21L8 17M12 21L16 17" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
                x = 12; y = 12;
            } else if (typeId === 'internal:nesw-resize') { 
                svgContent = `<g ${filterAttr}><path d="M4.5 19.5L19.5 4.5M4.5 19.5L9 18M4.5 19.5L6 15M19.5 4.5L15 6M19.5 4.5L18 9" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
                x = 12; y = 12;
            } else if (typeId === 'internal:nwse-resize') { 
                svgContent = `<g ${filterAttr}><path d="M4.5 4.5L19.5 19.5M4.5 4.5L9 6M4.5 4.5L6 9M19.5 19.5L15 18M19.5 19.5L18 15" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
                x = 12; y = 12;
            } else if (typeId === 'internal:not-allowed') {
                svgContent = `<g ${filterAttr}><circle cx="12" cy="12" r="8" stroke="${color}" stroke-width="${sw}" fill="none"/><path d="M6 18L18 6" stroke="${color}" stroke-width="${sw}" stroke-linecap="round"/></g>`;
                x = 12; y = 12;
            } else {
                const path = "M3 3L10 21L13 13.5L20.5 10.5L3 3Z";
                let extras = '';
                if (typeId === 'internal:help') {
                    extras = `<path d="M17 17.5C17 16.67 17.67 16 18.5 16C19.33 16 20 16.67 20 17.5C20 18.14 19.5 18.8 18.75 19.25L18.5 19.5V20" stroke="${color}" stroke-width="1.5" fill="none" stroke-linecap="round"/><circle cx="18.5" cy="21.5" r="0.75" fill="${color}"/>`;
                } else if (typeId === 'internal:progress') {
                    extras = `<path d="M20 18 A 3 3 0 0 1 17 21" stroke="${color}" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M14 18 A 3 3 0 0 1 17 15" stroke="${color}" stroke-width="2" fill="none" stroke-linecap="round" stroke-opacity="0.5"/>`;
                }
                svgContent = `<g ${filterAttr}><path d="${path}" stroke="${strokeColor}" stroke-width="${sw * 2}" stroke-linejoin="round" fill="none"/><path d="${path}" fill="${color}" stroke="none"/>${extras}</g>`;
                x = 3; y = 3;
            }

            const svg = `<svg width="${w}" height="${h}" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" ${commonAttrs}>${filterDef}${svgContent}</svg>`;
            
            resolve({ url: 'data:image/svg+xml;base64,' + btoa(svg), x: Math.round(x * scale), y: Math.round(y * scale), raw: false });
        });
    }

    async function processCursor(path, scale) {
        return new Promise((resolve) => {
            try {
                const ext = api.path.extname(path).substring(1).toLowerCase();
                const buffer = api.fs.readFileSync(path);
                
                let srcUrl = '';
                let origHotspotX = 0;
                let origHotspotY = 0;
                let isCur = false;

                if (ext === 'cur' || ext === 'ani') {
                    const parsed = parseCurFile(buffer);
                    if (parsed) {
                        srcUrl = URL.createObjectURL(parsed.blob);
                        origHotspotX = parsed.hotspotX;
                        origHotspotY = parsed.hotspotY;
                        isCur = true;
                    } else {
                        resolve({ url: `file:///${path.replace(/\\/g, '/')}`, x: 0, y: 0, raw: true });
                        return;
                    }
                } else {
                    const b64 = buffer.toString('base64');
                    srcUrl = `data:image/${ext === 'svg' ? 'svg+xml' : ext};base64,${b64}`;
                }

                const img = new Image();
                img.onload = () => {
                    let w = Math.round(img.width * scale);
                    let h = Math.round(img.height * scale);

                    const MAX_SIZE = 128;
                    if (w > MAX_SIZE || h > MAX_SIZE) {
                        const ratio = Math.min(MAX_SIZE / w, MAX_SIZE / h);
                        w = Math.round(w * ratio);
                        h = Math.round(h * ratio);
                        scale = scale * ratio; 
                    }
                    
                    let newX = 0, newY = 0;
                    if (isCur) {
                        
                        
                        const finalScale = w / img.width; // Реальный масштаб трансформации
                        
                        newX = Math.round(origHotspotX * finalScale);
                        newY = Math.round(origHotspotY * finalScale);
                        
                        if (newX >= w) newX = w - 1;
                        if (newY >= h) newY = h - 1;
                    } else {
                        newX = -1; newY = -1;
                    }

                    const canvas = document.createElement('canvas');
                    canvas.width = w; canvas.height = h;
                    const ctx = canvas.getContext('2d');
                    ctx.imageSmoothingEnabled = true;
                    ctx.imageSmoothingQuality = 'high';
                    ctx.drawImage(img, 0, 0, w, h);
                    
                    resolve({ url: canvas.toDataURL('image/png'), x: newX, y: newY, raw: false });
                    
                    if (isCur) URL.revokeObjectURL(srcUrl);
                };
                img.onerror = () => {
                    resolve({ url: `file:///${path.replace(/\\/g, '/')}`, x: 0, y: 0, raw: true });
                };
                img.src = srcUrl;

            } catch(e) {
                resolve({ url: `file:///${path.replace(/\\/g, '/')}`, x: 0, y: 0, raw: true });
            }
        });
    }

    let applyTimeout = null;
    function requestApplyCursor() {
        if (applyTimeout) clearTimeout(applyTimeout);
        applyTimeout = setTimeout(applyCursor, 50);
    }

    async function applyCursor() {
        const styleId = 'custom-cursor-style';
        let style = document.getElementById(styleId);
        
        if (!state.enabled || !state.activePackName) {
            if (style) style.remove();
            return;
        }

        const pack = state.packs.find(p => p.name === state.activePackName);
        if (!pack) return;

        let css = '';
        const promises = [];

        CURSOR_TYPES.forEach(type => {
            const fileName = pack.files[type.id];
            if (fileName) {
                const isInternal = pack.isInternal && fileName.startsWith('internal:');
                const task = isInternal 
                    ? generateInternalCursor(fileName, state.internalSettings.scale, state.internalSettings)
                    : processCursor(api.path.join(CURSORS_ROOT, pack.name, fileName), state.scale);
                
                const p = task.then(res => {
                    let hotX = 0, hotY = 0;

                    if (res.x !== -1) {
                        hotX = res.x; hotY = res.y;
                    } else {
                        if (res.url.startsWith('data:')) {
                             if (type.fallbackHotspot === 'center') {
                                 hotX = 16 * state.scale; hotY = 16 * state.scale;
                             }
                        }
                    }

                    const hotspotStr = `${hotX} ${hotY}`;
                    const fallback = type.id === 'default' ? 'auto' : type.id;
                    const cursorVal = `url("${res.url}") ${hotspotStr}, ${fallback}`;

                    if (type.id === 'default') {
                        css += `html, body, body * { cursor: ${cursorVal} !important; }\n`;
                    } else {
                        const selectors = type.css.split(', ').map(s => `${s}, ${s} *`).join(', ');
                        css += `${selectors} { cursor: ${cursorVal} !important; }\n`;
                    }
                });
                promises.push(p);
            }
        });

        await Promise.all(promises);

        if (!style) {
            style = document.createElement('style');
            style.id = styleId;
            document.head.appendChild(style);
        }
        style.textContent = css;
    }

    function importPack() {
        const input = document.createElement('input'); 
        input.type = 'file'; input.webkitdirectory = true; input.multiple = true; 
        
        input.onchange = (e) => {
            if (e.target.files.length > 0) {
                const filesArray = Array.from(e.target.files);
                const first = filesArray[0];
                const isFolderImport = !!first.webkitRelativePath;
                let packName = isFolderImport ? first.webkitRelativePath.split('/')[0] : 'Imported_Files_' + Date.now();
                const destDir = api.path.join(CURSORS_ROOT, packName);
                
                try {
                    if (!api.fs.existsSync(destDir)) api.fs.mkdirSync(destDir);
                    const fileNames = [];
                    filesArray.forEach(f => {
                         if (/\.(cur|png|svg|ani|inf)$/i.test(f.name)) {
                             api.fs.copyFileSync(f.path, api.path.join(destDir, f.name));
                             fileNames.push(f.name);
                         }
                    });

                    const infFile = filesArray.find(f => f.name.toLowerCase().endsWith('.inf'));
                    if (infFile) {
                        const content = api.fs.readFileSync(infFile.path, 'utf-8');
                        const mappedFiles = parseInfAndMap(content, fileNames);
                        if (Object.keys(mappedFiles).length > 0) savePackMapping(packName, mappedFiles);
                    }
                    loadData(); renderMain(); window.PCMC_UI.showToast(t('msg_imp'), 'success');
                } catch(err) { window.PCMC_UI.showToast(t('err_imp') + " " + err.message, 'error'); }
            }
        };
        input.click();
    }

    function deletePack(name) {
        window.PCMC_UI.showDialog(t('title_delete_pack'), `${t('msg_delete_confirm')} "${name}"?`, [
            { label: t('btn_delete'), primary: true, danger: true, action: () => {
                try {
                    api.fs.rmSync(api.path.join(CURSORS_ROOT, name), { recursive: true, force: true });
                    if (state.activePackName === name) { state.activePackName = null; state.enabled = false; applyCursor(); }
                    loadData(); renderMain();
                } catch(e) {}
            }}, { label: t('btn_cancel') }
        ]);
    }

    function togglePack(name) {
        if (state.activePackName === name) return;
        state.activePackName = name; state.enabled = true;
        saveData(); requestApplyCursor(); renderMain();
    }

    function createIconBtn(svg, title, onClick, color) {
        const btn = document.createElement('button');
        btn.innerHTML = svg; btn.title = title;
        const c = color || 'rgb(var(--neutral-400))';
        btn.style.cssText = `background:none; border:none; cursor:pointer; padding:4px; border-radius:4px; color:${c}; transition:0.2s;`;
        btn.onmouseenter = () => { btn.style.background='rgb(var(--neutral-600))'; btn.style.color='rgb(var(--neutral-50))'; };
        btn.onmouseleave = () => { btn.style.background='none'; btn.style.color=c; };
        btn.onclick = onClick; return btn;
    }

    function renderEditor(packName) {
        const content = document.getElementById('cursor-content');
        if (!content) return; content.innerHTML = '';
        const pack = state.packs.find(p => p.name === packName);
        if (!pack) { renderMain(); return; }

        const header = document.createElement('div');
        header.style.cssText = 'padding:12px 15px; border-bottom:1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); display:flex; align-items:center; gap:10px; flex-shrink:0;';
        const btnBack = createIconBtn(ICONS.back, t('btn_back'), renderMain);
        const title = document.createElement('span'); title.innerHTML = `<b>${t('title_edit')}</b> ${packName}`;
        title.style.cssText = 'font-size:13px; color:rgb(var(--neutral-200));';
        header.append(btnBack, title);
        content.appendChild(header);

        const list = document.createElement('div');
        list.className = 'pcmc-scroll-area';
        list.style.padding = '10px';
        
        const table = document.createElement('table');
        table.className = 'pcmc-table';
        
        CURSOR_TYPES.forEach(type => {
            const fileName = pack.files[type.id];
            const tr = document.createElement('tr');
            
            const tdLabel = document.createElement('td');
            tdLabel.style.color = 'rgb(var(--neutral-300))'; tdLabel.textContent = t(type.label);
            const tdVal = document.createElement('td'); tdVal.style.textAlign = 'right';
            
            if (fileName) {
                const img = document.createElement('img');
                if (pack.isInternal) {
                    img.src = ''; 
                } else {
                    img.src = `file:///${api.path.join(CURSORS_ROOT, packName, fileName).replace(/\\/g, '/')}`;
                }
                img.style.cssText = 'width:20px; height:20px; object-fit:contain; vertical-align:middle; margin-right:10px;';
                tdVal.appendChild(img);
            }
            const btnChange = document.createElement('button');
            btnChange.textContent = fileName ? t('btn_change') : t('btn_set');
            btnChange.className = 'pcmc-btn';
            btnChange.style.padding = '2px 6px'; btnChange.style.fontSize = '10px';
            btnChange.onclick = () => {
                const input = document.createElement('input'); input.type='file'; input.accept='.cur,.png,.svg,.ani';
                input.onchange = (e) => {
                    if (e.target.files.length) {
                        const f = e.target.files[0];
                        const dest = api.path.join(CURSORS_ROOT, packName, f.name);
                        api.fs.copyFileSync(f.path, dest);
                        pack.files[type.id] = f.name;
                        savePackMapping(packName, pack.files);
                        renderEditor(packName);
                        if (state.activePackName === packName) requestApplyCursor();
                    }
                };
                input.click();
            };
            tdVal.appendChild(btnChange); tr.append(tdLabel, tdVal); table.appendChild(tr);
        });
        list.appendChild(table); content.appendChild(list);
    }

    function createToggle(checked, onChange) {
        const lbl = document.createElement('label');
        lbl.className = 'pcmc-switch pcmc-switch-sm';
        const inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = checked;
        const slider = document.createElement('span'); slider.className = 'pcmc-switch-slider';
        lbl.append(inp, slider);
        inp.onchange = () => { onChange(inp.checked); };
        lbl.set = (v) => { inp.checked = v; };
        return lbl;
    }

    function renderInternalSettings() {
        const content = document.getElementById('cursor-content');
        if (!content) return; content.innerHTML = '';

        const header = document.createElement('div');
        header.style.cssText = 'padding:12px 15px; border-bottom:1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); display:flex; align-items:center; gap:10px; flex-shrink:0;';
        const btnBack = createIconBtn(ICONS.back, t('btn_back'), renderMain);
        const title = document.createElement('span'); title.innerHTML = `<b>${t('title_settings')}</b>`;
        title.style.cssText = 'font-size:13px; color:rgb(var(--neutral-200));';
        header.append(btnBack, title);
        content.appendChild(header);

        const body = document.createElement('div');
        body.className = 'pcmc-scroll-area';
        body.style.cssText = 'padding:15px; display:flex; flex-direction:column; gap:15px; font-size:12px; color:rgb(var(--neutral-300));';
        
        const s = state.internalSettings;
        const update = () => { saveData(); requestApplyCursor(); };

        const grpSize = document.createElement('div');
        const lblSize = document.createElement('div'); lblSize.textContent = t('lbl_scale') + ' ' + (s.scale * 100).toFixed(0) + '%'; lblSize.style.marginBottom='5px';
        const rowSize = document.createElement('div'); rowSize.style.cssText = 'display:flex; gap:10px; align-items:center;';
        const sizeInp = document.createElement('input'); sizeInp.type='range'; sizeInp.min=0.2; sizeInp.max=3.0; sizeInp.step=0.1; sizeInp.value=s.scale;
        sizeInp.style.flexGrow = '1';
        sizeInp.oninput = () => { 
            s.scale = parseFloat(sizeInp.value); 
            lblSize.textContent = t('lbl_scale') + ' ' + (s.scale * 100).toFixed(0) + '%';
            update(); 
        };
        rowSize.appendChild(sizeInp);
        grpSize.append(lblSize, rowSize);

        const grpColor = document.createElement('div');
        
        const toggleTheme = createToggle(s.useThemeColor, (v) => { 
            s.useThemeColor = v; 
            if(v) pickerFill.updateValues({color: getThemeColor()});
            update(); 
        });
        const lblTheme = document.createElement('span'); lblTheme.textContent = t('lbl_use_theme');
        const rowTheme = document.createElement('div');
        rowTheme.style.cssText = 'display:flex; gap:10px; align-items:center; margin-bottom:10px;';
        rowTheme.append(toggleTheme, lblTheme);

        const pickerFill = window.PCMC_UI.createColorPicker({
            label: t('lbl_fill_color'),
            color: s.useThemeColor ? getThemeColor() : s.customColor,
            hasGlass: false,
            onChange: (data) => {
                s.customColor = data.color;
                s.useThemeColor = false;
                toggleTheme.set(false);
                update();
            }
        });
        grpColor.append(rowTheme, pickerFill);

        const grpStroke = document.createElement('div');
        const pickerStroke = window.PCMC_UI.createColorPicker({
            label: t('lbl_stroke'),
            color: s.strokeColor,
            hasGlass: false,
            onChange: (data) => {
                s.strokeColor = data.color;
                update();
            }
        });

        const rowStrokeW = document.createElement('div'); rowStrokeW.style.cssText = 'display:flex; gap:10px; align-items:center; margin-top:5px;';
        const strokeW = document.createElement('input'); strokeW.type='range'; strokeW.min=0; strokeW.max=3; strokeW.step=0.1; strokeW.value=s.strokeWidth;
        strokeW.style.flexGrow = '1';
        strokeW.oninput = () => { s.strokeWidth = parseFloat(strokeW.value); update(); };
        rowStrokeW.append(document.createTextNode(t('lbl_width')), strokeW);

        const btnMatchFill = document.createElement('button');
        btnMatchFill.className = 'pcmc-btn';
        btnMatchFill.innerHTML = ICONS.repeat + ' ' + t('btn_match_fill');
        btnMatchFill.style.marginTop = '10px';
        btnMatchFill.onclick = () => {
            const fillColor = s.useThemeColor ? getThemeColor() : s.customColor;
            s.strokeColor = fillColor;
            pickerStroke.updateValues({ color: fillColor });
            update();
        };

        grpStroke.append(pickerStroke, rowStrokeW, btnMatchFill);

        const grpShadow = document.createElement('div');
        const rowShadow = document.createElement('div'); rowShadow.style.cssText = 'display:flex; gap:10px; align-items:center; margin-bottom:5px;';
        const toggleShadow = createToggle(s.shadow, (v) => { s.shadow = v; update(); });
        const lblShadow = document.createElement('span'); lblShadow.textContent = t('lbl_shadow');
        rowShadow.append(toggleShadow, lblShadow);

        const rowShadowOpts = document.createElement('div'); rowShadowOpts.style.cssText = 'display:flex; gap:10px; align-items:center;';
        const shadowOp = document.createElement('input'); shadowOp.type='range'; shadowOp.min=0; shadowOp.max=1; shadowOp.step=0.1; shadowOp.value=s.shadowOpacity;
        shadowOp.title = 'Opacity'; shadowOp.style.flexGrow = '1';
        shadowOp.oninput = () => { s.shadowOpacity = parseFloat(shadowOp.value); update(); };
        
        rowShadowOpts.append(document.createTextNode(t('lbl_opacity')), shadowOp);
        grpShadow.append(rowShadow, rowShadowOpts);

        const div = (m) => { const d = document.createElement('div'); d.style.cssText=`height:1px; background:rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1)); margin:${m||'10px'} 0;`; return d; };

        body.append(grpSize, div(), grpColor, div(), grpStroke, div(), grpShadow);
        content.appendChild(body);
    }

    function renderMain() {
        const content = document.getElementById('cursor-content');
        if (!content) return; content.innerHTML = '';

        const topBar = document.createElement('div');
        topBar.style.cssText = 'padding:12px 15px; border-bottom:1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); display:flex; flex-direction:column; gap:8px; flex-shrink:0;';
        
        const row1 = document.createElement('div');
        row1.style.cssText = 'display:flex; justify-content:space-between; align-items:center; width:100%;';
        const info = document.createElement('div'); info.style.fontSize = '12px';
        info.innerHTML = `${t('lbl_active')} <b style="color:rgb(var(--accent-400))">${state.enabled ? (state.activePackName || t('lbl_none_val')) : t('lbl_none')}</b>`;
        
        const lbl = document.createElement('label'); lbl.className = 'pcmc-switch'; 
        const inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = state.enabled;
        const slider = document.createElement('span'); slider.className = 'pcmc-switch-slider'; 
        lbl.append(inp, slider);
        inp.onchange = () => { state.enabled = inp.checked; saveData(); requestApplyCursor(); renderMain(); };
        row1.append(info, lbl);

        const isInternalActive = state.packs.find(p => p.name === state.activePackName)?.isInternal;
        topBar.appendChild(row1);

        if (!isInternalActive) {
            const row2 = document.createElement('div');
            row2.style.cssText = 'display:flex; align-items:center; gap:10px; font-size:11px; color:rgb(var(--neutral-400));';
            row2.innerHTML = `<span>${t('lbl_scale')} ${(state.scale*100).toFixed(0)}%</span>`;
            row2.title = t('tip_scale_warn');
            const scaleRange = document.createElement('input'); 
            scaleRange.type='range'; scaleRange.min=0.2; scaleRange.max=3.0; scaleRange.step=0.1; scaleRange.value=state.scale;
            scaleRange.style.flexGrow = '1';
            
            let scaleTimeout;
            scaleRange.oninput = (e) => { 
                state.scale = parseFloat(e.target.value); 
                row2.querySelector('span').textContent = `${t('lbl_scale')} ${(state.scale*100).toFixed(0)}%`;
                clearTimeout(scaleTimeout);
                scaleTimeout = setTimeout(() => { saveData(); requestApplyCursor(); }, 100);
            };
            row2.appendChild(scaleRange);
            topBar.appendChild(row2);
        }
        content.appendChild(topBar);

        const list = document.createElement('div');
        list.className = 'pcmc-scroll-area';
        const table = document.createElement('table');
        table.className = 'pcmc-table';
        
        const thead = document.createElement('tr');
        thead.innerHTML = `<th>${t('col_prev')}</th><th>${t('col_pack')}</th><th style="text-align:right;">${t('col_actions')}</th>`;
        table.appendChild(thead);

        state.packs.forEach(pack => {
            const isActive = state.activePackName === pack.name;
            const tr = document.createElement('tr');
            tr.style.cursor = 'pointer';
            if(isActive) tr.style.background = 'rgba(var(--accent-600), 0.15)';
            tr.onclick = (e) => { if(e.target.tagName !== 'BUTTON') togglePack(pack.name); };

            const tdPrev = document.createElement('td');
            const f = pack.files['default'] || pack.files['pointer'] || Object.values(pack.files)[0];
            if(f) {
                const img = document.createElement('img');
                if (pack.isInternal) {
                    img.src = 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjQiIGhlaWdodD0iMjQiIHZpZXdCb3g9IjAgMCAyNCAyNCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBkPSJNMyAzTDEwIDIxTDEzIDEzLjVMMjAuNSAxMC41TDMgM1oiIGZpbGw9IiM4ODgiIHN0cm9rZT0id2hpdGUiIHN0cm9rZS13aWR0aD0iMS41IiBzdHJva2UtbGluZWpvaW49InJvdW5kIi8+PC9zdmc+';
                } else {
                    img.src = `file:///${api.path.join(CURSORS_ROOT, pack.name, f).replace(/\\/g, '/')}`;
                }
                img.style.cssText = 'width:20px; height:20px; object-fit:contain; filter: drop-shadow(0 1px 2px black);';
                tdPrev.appendChild(img);
            }

            const tdName = document.createElement('td');
            tdName.innerHTML = `<span style="color:${isActive ? 'rgb(var(--accent-400))' : 'rgb(var(--neutral-200))'}; font-weight:${isActive?'bold':'normal'}">${pack.name}</span>`;

            const tdAct = document.createElement('td'); tdAct.style.textAlign = 'right';
            
            const btnEdit = !pack.isInternal ? createIconBtn(ICONS.edit, t('btn_edit'), (e) => { e.stopPropagation(); renderEditor(pack.name); }) : createIconBtn(ICONS.settings, t('btn_settings'), (e) => { e.stopPropagation(); renderInternalSettings(); });
            const btnDel = !pack.isInternal ? createIconBtn(ICONS.trash, t('btn_delete'), (e) => { e.stopPropagation(); deletePack(pack.name); }, '#f87171') : document.createTextNode('');
            tdAct.append(btnEdit, btnDel);

            tr.append(tdPrev, tdName, tdAct);
            table.appendChild(tr);
        });
        list.appendChild(table);
        content.appendChild(list);

        const footer = document.createElement('div');
        footer.className = 'pcmc-window-footer';
        footer.style.flexDirection = 'column'; footer.style.alignItems = 'center'; footer.style.gap = '8px';
        const btnImp = document.createElement('button');
        btnImp.textContent = t('btn_import');
        btnImp.className = 'pcmc-btn pcmc-btn-primary';
        btnImp.onclick = importPack;
        footer.appendChild(btnImp);

        const warn = document.createElement('div');
        warn.style.cssText = 'font-size:10px; color:rgb(var(--neutral-400)); text-align:center; opacity:0.7; max-width: 90%;';
        warn.textContent = t('msg_warn_formats');
        footer.appendChild(warn);

        content.appendChild(footer);
    }

    function showWindow() {
        if (document.getElementById('cursor-manager-window')) {
            window.PCMC_UI.bringWindowToFront(document.getElementById('cursor-manager-window'));
            return;
        }
        const win = document.createElement('div');
        win.id = 'cursor-manager-window';
        win.className = 'pcmc-window';
        win.style.cssText = 'top:20%; left:40%; width:380px; height:500px; z-index:10006;';

        const header = document.createElement('div');
        header.className = 'pcmc-window-header';
        const titleWrap = document.createElement('div'); titleWrap.style.fontWeight = 'bold'; titleWrap.textContent = t('title');
        const close = document.createElement('button'); close.innerHTML='✕'; close.className = 'pcmc-icon-btn';
        close.onclick = () => {
            win.querySelectorAll('select').forEach(s => { if (s._pcmc_dropdown_close) s._pcmc_dropdown_close(); });
            win.remove();
        };
        header.append(titleWrap, close);

        const content = document.createElement('div');
        content.id = 'cursor-content';
        content.style.cssText = 'flex-grow:1; display:flex; flex-direction:column; overflow:hidden;';

        win.append(header, content);
        document.body.appendChild(win);
        renderMain();

        window.PCMC_UI.makeDraggable(win, header);
        window.PCMC_UI.bringWindowToFront(win);
    }

    function injectButton() {
        if (document.getElementById('cursor-mod-btn')) return;
        const btn = document.createElement('button'); 
        btn.id = 'cursor-mod-btn'; 
        btn.title = t('title');
        btn.innerHTML = ICONS.main_cursor;
        btn.onclick = showWindow;
        document.body.appendChild(btn);
    }

    function init() {
        loadTranslations();
        loadData();
        applyCursor();
        injectButton();
        console.log('%c[PCMC] %c[CustomCursors] V7 Loaded.', 'color: #8b5cf6; font-weight: bold;', 'color: white;');

        let lastThemeColor = '';
        setInterval(() => {
            if (state.enabled && state.activePackName === t('pack_default') && state.internalSettings.useThemeColor) {
                const c = getThemeColor();
                if (c !== lastThemeColor) {
                    lastThemeColor = c;
                    applyCursor();
                }
            }
        }, 2000);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

})();