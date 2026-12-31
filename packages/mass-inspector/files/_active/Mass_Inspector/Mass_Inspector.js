
(function() {
    'use strict';

    const api = window.__plasticity_mods_api;
    const modDir = typeof __dirname !== 'undefined' ? __dirname : '';
    
    const langData = {
        "title": "Mass Calculator",
        "lbl_volume": "Volume",
        "lbl_surface": "Surface",
        "lbl_mass": "Mass",
        "lbl_density": "Density",
        "btn_cancel": "Cancel",
        "btn_export": "Export JSON",
        "grp_metals": "Metals",
        "grp_plastics": "Plastics",
        "grp_woods": "Woods",
        "grp_other": "Other",
        "mat_none": "-",
        "err_no_panel": "Selection panel not found. Select an object.",
        "err_no_items": "Please select an object to calculate mass.",
        "err_parse": "Failed to parse volume or area from Selection panel.",
        "err_units": "Script supports only mm, cm, m.",
        "title_close": "Close"
    };

    function loadTranslations() {
        if (typeof api === 'undefined' || !api) return;
        const sysLang = (navigator.language || 'en').split('-')[0].toLowerCase();
        const currentLang = localStorage.getItem('pls_boot_lang') || sysLang;
        if (currentLang === 'en') return;

        const MOD_NAME = 'Mass_Inspector'; // имя JS-файла мода без расширения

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
    loadTranslations();
    const t = (k) => langData[k] || k;

    function initMassCalculator() {
        if (document.getElementById('mass-calc-button')) return;

        const styles = `
            #mass-calc-window table { width: 100%; border-spacing: 0 12px; font-size: 13px; }
            #mass-calc-window td { vertical-align: middle; }
        #mass-calc-window input { width: 100%; box-sizing: border-box; text-align: right; }
            #mass-calc-window input[readonly] { 
            background: rgb(var(--neutral-800) / var(--pcmc-neutral-800-opacity, 1)); 
            backdrop-filter: blur(var(--pcmc-neutral-800-blur, 0px));
            -webkit-backdrop-filter: blur(var(--pcmc-neutral-800-blur, 0px));
                border-color: transparent; 
                color: rgb(var(--accent-400, 167 139 250)); 
            font-weight: bold;
            }
            #mass-calc-window .units { padding-left: 8px; color: rgb(var(--neutral-400, 153 153 153)); font-size: 11px; width: 40px; }
        `;
        const styleSheet = document.createElement("style");
        styleSheet.innerText = styles;
        document.head.appendChild(styleSheet);

        const windowHTML = `
            <div id="mass-calc-window" class="pcmc-window" style="width: 380px; display: none; top: 20%; left: 50%; transform: translateX(-50%);">
                <div class="pcmc-window-header">
                    <h3 style="margin: 0; font-size: 14px; font-weight: 600;">${t('title')}</h3>
                    <button class="pcmc-icon-btn mc-close-btn" title="${t('title_close')}">✕</button>
                </div>
                <div class="pcmc-scroll-area" style="padding: 16px 20px;">
                    <table>
                        <tr><td style="width: 25%;">${t('lbl_volume')}</td><td><input type="text" id="mc-volume" class="pcmc-input" readonly></td><td class="units">cm³</td></tr>
                        <tr><td>${t('lbl_surface')}</td><td><input type="text" id="mc-surface" class="pcmc-input" readonly></td><td class="units">cm²</td></tr>
                        <tr><td>${t('lbl_mass')}</td><td><input type="text" id="mc-mass" class="pcmc-input" readonly></td><td class="units" id="mc-mass-units">kg</td></tr>
                        <tr><td>${t('lbl_density')}</td><td><input type="number" id="mc-density" class="pcmc-input"></td><td class="units">kg/m³</td></tr>
                        <tr><td colspan="3"><select id="mc-database" class="pcmc-select" style="width: 100%;"></select></td></tr>
                    </table>
                </div>
                <div class="pcmc-window-footer" style="justify-content: flex-end; gap: 10px;">
                    <button id="mass-calc-cancel" class="pcmc-btn">${t('btn_cancel')}</button>
                    <button id="mass-calc-done" class="pcmc-btn pcmc-btn-primary">${t('btn_export')}</button>
                </div>
            </div>
        `;
        document.body.insertAdjacentHTML('beforeend', windowHTML);

        const materialSelect = document.getElementById('mc-database');
        materialSelect.innerHTML = `
            <optgroup label="${t('grp_metals')}">
                <option selected value="2768">Aluminum</option><option value="1868">Beryllium</option><option value="8500">Brass</option><option value="6975">Cast Iron</option><option value="7197">Chromium</option><option value="8940">Copper</option><option value="18878">Gold</option><option value="11349">Lead</option><option value="1743">Magnesium</option><option value="10214">Molybdenum</option><option value="8553">Nickel</option><option value="8858">Phosphor Bronze</option><option value="21452">Platinum</option><option value="10491">Silver</option><option value="7861">Steel</option><option value="7308">Tin</option><option value="4512">Titanium</option><option value="19293">Tungsten</option><option value="7141">Zinc</option>
            </optgroup>
            <optgroup label="${t('grp_plastics')}">
                <option value="1052">ABS</option><option value="1356">Acetal (Delrin)</option><option value="1163">Acrylic</option><option value="1384">Neoprene</option><option value="1100">Polyamide (Nylon)</option><option value="1190">Polycarbonate</option><option value="913">Low-Density Polyethylene</option><option value="941">High-Density Polyethylene</option><option value="913">Polypropylene</option><option value="1467">PVC</option><option value="2159">Teflon</option>
            </optgroup>
            <optgroup label="${t('grp_woods')}">
                <option value="660">Acacia Blackwood</option><option value="660">Ash, White</option><option value="160">Balsa</option><option value="420">Basswood</option><option value="720">Beech, European</option><option value="700">Birch</option><option value="960">Bloodwood</option><option value="800">Bocote</option><option value="1280">Brazilwood</option><option value="880">Bubinga</option><option value="450">Butternut</option><option value="370">Cedar, Western Red</option><option value="640">Chakte Kok</option><option value="850">Chechen</option><option value="580">Cherry, Black</option><option value="1040">Cocobolo</option><option value="520">Douglas Fir</option><option value="1002">Ebony, African</option><option value="1193">Ebony, Gaboon</option><option value="1090">Ebony, Macassar</option><option value="560">Elm, American</option><option value="940">Goncalo Alves</option><option value="820">Hickory</option><option value="800">Holly</option><option value="800">Jarrah</option><option value="900">Jatoba</option><option value="700">Kiaat</option><option value="1200">Kingwood</option><option value="660">Koa</option><option value="963">Kwila</option><option value="820">Lemonwood</option><option value="1310">Lignum Vitae (Ironwood)</option><option value="640">Mahogany, Honduran</option><option value="382">Mahogany, Philippine</option><option value="620">Makore</option><option value="570">Mango</option><option value="720">Maple, Hard</option><option value="620">Maple, Soft</option><option value="770">Oak, Red</option><option value="770">Oak, White</option><option value="720">Padauk</option><option value="930">Panga Panga</option><option value="990">Pink Ivory</option><option value="450">Poplar</option><option value="930">Purpleheart</option><option value="420">Redwood</option><option value="850">Rosewood, Brazilian</option><option value="830">Rosewood, East Indian</option><option value="940">Rosewood, Honduran</option><option value="620">Sapele</option><option value="748">Shedua</option><option value="1295">Snakewood</option><option value="420">Spruce, Sitka</option><option value="640">Teak</option><option value="960">Tulipwood</option><option value="1218">Verawood</option><option value="640">Walnut, Black</option><option value="880">Wenge</option><option value="860">Yellowheart</option><option value="740">Zebrawood</option><option value="880">Ziricote</option>
            </optgroup>
            <optgroup label="${t('grp_other')}">
                <option value="1850">FR4</option><option value="2600">Glass</option><option value="3500">Diamond</option><option value="1743">Carbon Fiber</option><option value="1000">Water</option><option value="0">${t('mat_none')}</option>
            </optgroup>
        `;

        if (window.PCMC_UI && window.PCMC_UI.convertSelect) {
            window.PCMC_UI.convertSelect(materialSelect);
        }

        const calcButton = document.createElement('button');
        calcButton.id = 'mass-calc-button';
        calcButton.title = t('title');
        
        const fallbackMassIcon = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="8" width="12" height="13" rx="2" /><path d="M9 8V5a3 3 0 1 1 6 0v3" /><text x="12" y="16.5" text-anchor="middle" font-size="7" font-weight="bold" stroke="none" fill="currentColor" style="pointer-events: none;">kg</text></svg>`;
        calcButton.innerHTML = window.PCMC_IconManager ? window.PCMC_IconManager.getIcon('mass_calc', modDir, fallbackMassIcon) : fallbackMassIcon;

        Object.assign(calcButton.style, {
            position: 'absolute', bottom: '10px', right: '150px', zIndex: '9998',
            background: 'rgb(var(--neutral-800, 51 51 51))', 
            color: 'rgb(var(--neutral-400, 150 150 150))',
            padding: '6px', 
            borderRadius: '6px', 
            border: '1px solid rgb(var(--neutral-600, 85 85 85))',
            cursor: 'pointer', transition: '0.2s',
            display: 'flex', alignItems: 'center', justifyContent: 'center'
        });
        
        calcButton.onmouseenter = () => { 
            calcButton.style.borderColor = 'rgb(var(--accent-600))'; 
            calcButton.style.color = 'rgb(var(--neutral-50))';
            calcButton.style.background = 'rgb(var(--neutral-700))';
        };
        calcButton.onmouseleave = () => { 
            calcButton.style.borderColor = 'rgb(var(--neutral-600))'; 
            calcButton.style.color = 'rgb(var(--neutral-400))'; 
            calcButton.style.background = 'rgb(var(--neutral-800))';
        };

        document.body.appendChild(calcButton);

        const calcWindow = document.getElementById('mass-calc-window');
        if (window.PCMC_UI) {
            window.PCMC_UI.makeDraggable(calcWindow, calcWindow.querySelector('.pcmc-window-header'));
        }
        const closeWindow = () => { 
            calcWindow.style.display = 'none';
            if (materialSelect._pcmc_dropdown_close) materialSelect._pcmc_dropdown_close();
        };
        

        function parseFlexibleNumber(str) {
            if (!str) return NaN;
            let s = String(str).trim().replace(/\s/g, '');
            const hasComma = s.includes(',');
            const hasDot = s.includes('.');
            if (hasComma && hasDot) s = s.replace(/\./g, '').replace(',', '.');
            else if (hasComma) s = s.replace(',', '.');
            return parseFloat(s);
        }

        function parseAndDisplayData(panel) {
            try {
                let volumeInfo = null;
                let surfaceInfo = null;

                const getConversionFactor = (unitStr) => {
                    const unit = unitStr.toLowerCase();
                    if (unit.startsWith('in') || unit.startsWith('дюйм') || unit.startsWith('ft') || unit.startsWith('фт')) {
                        if (window.PCMC_UI) window.PCMC_UI.showToast(t('err_units'), 'error');
                        return null;
                    }
                    if (unit.startsWith('mm') || unit.startsWith('мм')) return 0.1;
                    if (unit.startsWith('m') || unit.startsWith('м')) return 100;
                    return 1; 
                };

                const pills = panel.querySelectorAll('.bg-black-100-alpha');
                for (const pill of pills) {
                    const text = (pill.innerText || pill.textContent || '').trim();
                    if (!text) continue;

                    const match = text.match(/([\d\s.,+-]+)\s*(mm|мм|cm|см|m|м|in|дюйм\.?|ft|фт\.?)/i);
                    if (!match) continue;

                    const value = parseFlexibleNumber(match[1]);
                    const unit = match[2];
                    const normalizedText = text.toLowerCase();
                    const isVolumePill =
                        /(volume|об.?ем)/i.test(normalizedText) ||
                        /(mm|мм|cm|см|m|м)\s*(?:³|\^?3)/i.test(text);
                    const isSurfacePill =
                        /(surface|площад)/i.test(normalizedText) ||
                        /(mm|мм|cm|см|m|м)\s*(?:²|\^?2)/i.test(text);

                    if (isVolumePill) {
                        volumeInfo = { value, unit };
                    } else if (isSurfacePill) {
                        surfaceInfo = { value, unit };
                    }
                }

                if (!volumeInfo || !surfaceInfo) {
                    throw new Error(t('err_parse'));
                }

                const volumeConvFactor = getConversionFactor(volumeInfo.unit);
                const surfaceConvFactor = getConversionFactor(surfaceInfo.unit);

                if (volumeConvFactor === null || surfaceConvFactor === null) return false;

                const volumeCm3 = volumeInfo.value * Math.pow(volumeConvFactor, 3);
                const surfaceCm2 = surfaceInfo.value * Math.pow(surfaceConvFactor, 2);

                document.getElementById('mc-volume').value = volumeCm3.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 4 });
                document.getElementById('mc-surface').value = surfaceCm2.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                
                updateFromMaterial();
                calcWindow.style.display = 'flex';
                if (window.PCMC_UI) window.PCMC_UI.bringWindowToFront(calcWindow);
                return true;

            } catch (e) {
                if (window.PCMC_UI) window.PCMC_UI.showToast(e.message, 'error');
                return false;
            }
        }

        function calculateMass() {
            const density = parseFloat(document.getElementById('mc-density').value);
            const volumeStr = document.getElementById('mc-volume').value;
            const volume = parseFloat(volumeStr.replace(/\s/g, '').replace(',', '.'));
            
            if (isNaN(density) || isNaN(volume)) return;

            const volumeInM3 = volume / 1000000;
            let mass = density * volumeInM3;

            const massInput = document.getElementById('mc-mass');
            const massUnits = document.getElementById('mc-mass-units');

            if (mass < 1) {
                massInput.value = (mass * 1000).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                massUnits.innerText = 'g';
            } else {
                massInput.value = mass.toLocaleString(undefined, { minimumFractionDigits: 4, maximumFractionDigits: 4 });
                massUnits.innerText = 'kg';
            }
        }

        function updateFromMaterial() {
            const selectedOption = materialSelect.options[materialSelect.selectedIndex];
            if (selectedOption && selectedOption.value > 0) {
                document.getElementById('mc-density').value = selectedOption.value;
            }
            calculateMass();
        }

        calcButton.addEventListener('click', () => {
            const allPanels = document.querySelectorAll('.group.rounded-lg.bg-black-800-alpha.p-2.contain-style');
            let selectionPanel = null;

            for (const panel of allPanels) {
                const titleEl = panel.querySelector('.select-none.text-overline.text-black-400');
                if (titleEl && /selection/i.test(titleEl.textContent || '')) {
                    selectionPanel = panel;
                    break;
                }
            }

            if (!selectionPanel) {
                for (const panel of allPanels) {
                    if (panel.innerText.includes('SELECTION') || panel.innerText.includes('Selection')) {
                        selectionPanel = panel;
                        break;
                    }
                }
            }

            if (!selectionPanel) {
                if (window.PCMC_UI) window.PCMC_UI.showToast(t('err_no_panel'), 'error');
                return;
            }
            
            if (selectionPanel.innerText.includes('No items') || selectionPanel.innerText.includes('Не выбраны')) {
                if (window.PCMC_UI) window.PCMC_UI.showToast(t('err_no_items'), 'error');
                return;
            }
            parseAndDisplayData(selectionPanel);
        });

        document.getElementById('mc-database').addEventListener('change', updateFromMaterial);
        document.getElementById('mc-density').addEventListener('input', calculateMass);
        document.getElementById('mass-calc-cancel').addEventListener('click', closeWindow);
        document.querySelector('.mc-close-btn').addEventListener('click', closeWindow);
        
        document.getElementById('mass-calc-done').addEventListener('click', () => {
            const data = {
                volume: { value: parseFlexibleNumber(document.getElementById('mc-volume').value), unit: "cm³" },
                surface_area: { value: parseFlexibleNumber(document.getElementById('mc-surface').value), unit: "cm²" },
                mass: { value: parseFlexibleNumber(document.getElementById('mc-mass').value), unit: document.getElementById('mc-mass-units').innerText },
                density: { value: parseFloat(document.getElementById('mc-density').value), unit: "kg/m³" },
                material: document.getElementById('mc-database').options[document.getElementById('mc-database').selectedIndex].text
            };
            const jsonString = JSON.stringify(data, null, 4);
            const blob = new Blob([jsonString], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `mass_data_${new Date().toISOString().slice(0, 10)}.json`;
            a.click();
            URL.revokeObjectURL(url);
        });

        console.log('%c[PCMC] %cMass_Inspector Initialized (I18N).', 'color: #ebffff; font-weight: bold;', 'color: white;');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initMassCalculator);
    } else {
        initMassCalculator();
    }
})();