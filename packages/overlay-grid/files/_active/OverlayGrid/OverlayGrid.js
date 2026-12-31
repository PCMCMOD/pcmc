(function() {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    const fs = api.fs;
    const path = api.path;
    const CONFIG_FILE = path.join(api.env.storage, 'overlay_grid.json');

    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';
    const ICONS = {
        grid: window.PCMC_IconManager ? window.PCMC_IconManager.getIcon('grid', modDir, '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="1" x2="8" y2="23"/><line x1="16" y1="1" x2="16" y2="23"/><line x1="1" y1="8" x2="23" y2="8"/><line x1="1" y1="16" x2="23" y2="16"/></svg>') : '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="1" x2="8" y2="23"/><line x1="16" y1="1" x2="16" y2="23"/><line x1="1" y1="8" x2="23" y2="8"/><line x1="1" y1="16" x2="23" y2="16"/></svg>',
        cross: window.PCMC_IconManager ? window.PCMC_IconManager.getIcon('cross', modDir, '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>') : '✕'
    };

    const langData = {
        "title": "Grid Overlay",
        "lbl_type": "Grid Type",
        "lbl_color": "Color",
        "lbl_opacity": "Opacity",
        "lbl_width": "Thickness",
        "opt_thirds": "Rule of Thirds",
        "opt_grid4": "Grid 4x4",
        "opt_phi": "Golden Ratio",
        "opt_center": "Center + Diagonals"
    };

    function loadTranslations() {
        if (typeof api === 'undefined' || !api) return;
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
        if (currentLang === 'en') return;

        const MOD_NAME = 'OverlayGrid'; // имя JS-файла мода без расширения

        try {
            const baseDir = (typeof __dirname !== 'undefined') ? __dirname : (api.env && api.env.mods);
            if (!baseDir) return;

            const fileName = `${MOD_NAME}_lang_${currentLang}.json`;
            const candidates = [
                path.join(baseDir, fileName),                                    // 1. Папка мода (приоритет)
                path.join(path.dirname(baseDir), 'localization', fileName),      // 2. Общая папка (запасной)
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
    const t = (k) => langData[k] || k;

    let STATE = {
        visible: false,
        type: 'thirds',
        color: '#00FFFF',
        opacity: 0.6,
        width: 1.0
    };

    function loadConfig() {
        try {
            if (fs.existsSync(CONFIG_FILE)) {
                const saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
                STATE = { ...STATE, ...saved };
            }
        } catch (e) { console.log('%c[PCMC] %cOverlayGrid.', 'color: #8b5cf6; font-weight: bold;', 'color: white;', 'Grid Config Load Error:', e); }
    }

    function saveConfig() {
        try {
            fs.writeFileSync(CONFIG_FILE, JSON.stringify(STATE, null, 2));
        } catch (e) { console.log('%c[PCMC] %cOverlayGrid.', 'color: #8b5cf6; font-weight: bold;', 'color: white;', 'Grid Config Save Error:', e); }
    }

    const ELS = {
        container: null, svg: null, window: null, 
        typeSelect: null, colorPicker: null, opacityInput: null, widthInput: null, 
        toggleBtn: null
    };

    function injectStyles() {
        if (document.getElementById('grid-overlay-styles')) return;
        const styles = `
            #grid-overlay-container {
                position: absolute; top: 0; left: 0; width: 100%; height: 100%;
                z-index: 9000; pointer-events: none; display: none;
            }
            #grid-overlay-container.visible { display: block; }
            
            #grid-svg * { fill: none !important; vector-effect: non-scaling-stroke; }

            #grid-overlay-button {
                position: absolute; right: 80px; bottom: 4px; z-index: 9995;
                background: rgb(var(--neutral-800) / var(--pcmc-bg-opacity, 1)); 
                border: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); 
                border-radius: 4px; 
                min-width: 32px !important; height: 32px !important; padding: 0 !important;
                display: flex !important; align-items: center !important; justify-content: center !important;
                color: rgb(var(--neutral-400)); cursor: pointer; transition: all 0.2s;
            }
            #grid-overlay-button:hover { 
                background: rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1)); 
                color: rgb(var(--neutral-50)); 
                border-color: rgb(var(--neutral-500) / var(--pcmc-neutral-500-opacity, 1));
            }
            #grid-overlay-button .pcmc-icon-mask, #grid-overlay-button svg {
                width: 20px; height: 20px; display: block; flex-shrink: 0;
            }
        `;
        const styleSheet = document.createElement("style");
        styleSheet.id = 'grid-overlay-styles';
        styleSheet.innerText = styles;
        document.head.appendChild(styleSheet);
    }

    function updateUI() {
        if (STATE.visible) {
            ELS.container.classList.add('visible');
            draw();
        } else {
            ELS.container.classList.remove('visible');
        }
        
        if(ELS.typeSelect) ELS.typeSelect.value = STATE.type;
        if(ELS.colorPicker && ELS.colorPicker.updateValues) ELS.colorPicker.updateValues({ color: STATE.color });
        if(ELS.opacityInput) ELS.opacityInput.value = STATE.opacity;
        if(ELS.widthInput) ELS.widthInput.value = STATE.width;
        if(ELS.toggleBtn) ELS.toggleBtn.checked = STATE.visible;
    }

    function updateSetting(key, value) {
        STATE[key] = value;
        if (key !== 'visible') saveConfig(); 
        updateUI();
    }

    function draw() {
        if (!ELS.svg || !STATE.visible) return;
        while (ELS.svg.firstChild) ELS.svg.removeChild(ELS.svg.firstChild);

        const w = window.innerWidth;
        const h = window.innerHeight;
        const col = STATE.color;
        const sw = STATE.width;
        ELS.svg.style.opacity = STATE.opacity;

        const line = (x1, y1, x2, y2) => {
            const l = document.createElementNS("http://www.w3.org/2000/svg", "line");
            l.setAttribute("x1", x1); l.setAttribute("y1", y1);
            l.setAttribute("x2", x2); l.setAttribute("y2", y2);
            l.setAttribute("stroke", col); l.setAttribute("stroke-width", sw);
            ELS.svg.appendChild(l);
        };

        if (STATE.type === 'thirds') {
            line(w * 0.333, 0, w * 0.333, h); line(w * 0.666, 0, w * 0.666, h);
            line(0, h * 0.333, w, h * 0.333); line(0, h * 0.666, w, h * 0.666);
        } 
        else if (STATE.type === 'grid4x4') {
            line(w * 0.25, 0, w * 0.25, h); line(w * 0.50, 0, w * 0.50, h); line(w * 0.75, 0, w * 0.75, h);
            line(0, h * 0.25, w, h * 0.25); line(0, h * 0.50, w, h * 0.50); line(0, h * 0.75, w, h * 0.75);
        }
        else if (STATE.type === 'phi') {
            const phi = 0.618, inv = 1 - phi;
            line(w * inv, 0, w * inv, h); line(w * phi, 0, w * phi, h);
            line(0, h * inv, w, h * inv); line(0, h * phi, w, h * phi);
        }
        else if (STATE.type === 'center') {
            line(w/2, 0, w/2, h); line(0, h/2, w, h/2);
            line(0, 0, w, h); line(0, h, w, 0);
        }
    }

    function createDOM() {
        if (document.getElementById('grid-overlay-container')) return;

        const container = document.createElement('div');
        container.id = 'grid-overlay-container';
        container.innerHTML = `<svg id="grid-svg" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg"></svg>`;
        document.body.appendChild(container);
        ELS.container = container;
        ELS.svg = document.getElementById('grid-svg');

        // Window
        const win = document.createElement('div');
        win.className = 'pcmc-window';
        win.style.cssText = 'width: 300px; top: 150px; left: 150px; display: none;';
        ELS.window = win;

        // Header
        const header = document.createElement('div');
        header.className = 'pcmc-window-header';
        
        const titleGroup = document.createElement('div');
        titleGroup.style.cssText = 'display:flex; align-items:center; gap:12px; font-weight:bold; font-size:13px;';
        titleGroup.innerHTML = `<span>${t('title')}</span>`;

        const toggleLbl = document.createElement('label');
        toggleLbl.className = 'pcmc-switch pcmc-switch-sm';
        const toggleInp = document.createElement('input');
        toggleInp.type = 'checkbox';
        const toggleSl = document.createElement('span');
        toggleSl.className = 'pcmc-switch-slider';
        toggleLbl.append(toggleInp, toggleSl);
        titleGroup.appendChild(toggleLbl);
        ELS.toggleBtn = toggleInp;

        const closeBtn = document.createElement('button');
        closeBtn.className = 'pcmc-icon-btn';
        closeBtn.innerHTML = ICONS.cross;
        
        header.append(titleGroup, closeBtn);

        // Content
        const content = document.createElement('div');
        content.className = 'pcmc-scroll-area';
        content.style.padding = '12px 15px';
        content.style.display = 'flex';
        content.style.flexDirection = 'column';

        // Type Row
        const rowType = document.createElement('div');
        rowType.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; padding:4px 0; border-bottom:1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));';
        rowType.innerHTML = `<span style="font-size:12px; color:rgb(var(--neutral-400)); font-weight:500;">${t('lbl_type')}</span>`;
        const selectType = document.createElement('select');
        selectType.className = 'pcmc-select';
        selectType.style.width = '140px';
        selectType.innerHTML = `
            <option value="thirds">${t('opt_thirds')}</option>
            <option value="grid4x4">${t('opt_grid4')}</option>
            <option value="phi">${t('opt_phi')}</option>
            <option value="center">${t('opt_center')}</option>
        `;
        rowType.appendChild(selectType);
        ELS.typeSelect = selectType;
        content.appendChild(rowType);

        if (window.PCMC_UI && window.PCMC_UI.convertSelect) {
            setTimeout(() => {
                window.PCMC_UI.convertSelect(selectType);
                const wrapper = selectType.parentNode;
                if (wrapper && wrapper.classList.contains('pcmc-custom-select-wrapper')) {
                    wrapper.style.width = '140px';
                    wrapper.style.flexShrink = '0';
                }
            }, 0);
        }

        // Color Row (PCMC_UI)
        const colorPicker = window.PCMC_UI.createColorPicker({
            label: t('lbl_color'),
            color: STATE.color,
            hasGlass: false,
            onChange: (data) => {
                STATE.color = data.color;
                saveConfig();
                updateUI();
            }
        });
        ELS.colorPicker = colorPicker;
        content.appendChild(colorPicker);

        // Range Generator
        const createRange = (labelTxt, min, max, step, elKey) => {
            const row = document.createElement('div');
            row.style.cssText = 'display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; padding:4px 0; border-bottom:1px solid rgb(var(--neutral-700) / var(--pcmc-neutral-700-opacity, 1));';
            const lbl = document.createElement('span');
            lbl.style.cssText = 'font-size:12px; color:rgb(var(--neutral-400)); font-weight:500;';
            lbl.textContent = labelTxt;
            const inp = document.createElement('input');
            inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step;
            inp.style.width = '120px';
            ELS[elKey] = inp;
            row.append(lbl, inp);
            return row;
        };

        content.appendChild(createRange(t('lbl_opacity'), 0.1, 1, 0.1, 'opacityInput'));
        const wRow = createRange(t('lbl_width'), 0.5, 5, 0.5, 'widthInput');
        wRow.style.borderBottom = 'none'; // remove last border
        content.appendChild(wRow);

        win.append(header, content);
        document.body.appendChild(win);
        
        if (window.PCMC_UI) window.PCMC_UI.makeDraggable(win, header);

        const btn = document.createElement('button');
        btn.id = 'grid-overlay-button';
        btn.title = t('title');
        btn.innerHTML = ICONS.grid;
        document.body.appendChild(btn);

        btn.addEventListener('click', () => {
            win.style.display = 'flex';
            if (window.PCMC_UI) window.PCMC_UI.bringWindowToFront(win);
        });
        closeBtn.addEventListener('click', () => win.style.display = 'none');

        ELS.typeSelect.addEventListener('change', (e) => updateSetting('type', e.target.value));
        ELS.opacityInput.addEventListener('input', (e) => updateSetting('opacity', parseFloat(e.target.value)));
        ELS.widthInput.addEventListener('input', (e) => updateSetting('width', parseFloat(e.target.value)));
        
        ELS.toggleBtn.addEventListener('change', (e) => {
            STATE.visible = e.target.checked;
            saveConfig();
            updateUI();
        });

        updateUI();
    }

    function initialize() {
        if (window.overlayGridLoaded) return;
        window.overlayGridLoaded = true;

        loadTranslations();
        loadConfig();
        
        if (window.PCMC_UI && window.PCMC_UI.injectColorPalette) {
            window.PCMC_UI.injectColorPalette();
        }
        
        injectStyles();
        createDOM();

        window.addEventListener('resize', () => { if(STATE.visible) draw(); });
        
        const obs = new MutationObserver(() => { if(STATE.visible) draw(); });
        obs.observe(document.body, {childList:true});
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize); else initialize();

})();