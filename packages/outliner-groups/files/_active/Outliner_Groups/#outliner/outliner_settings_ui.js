// #outliner/outliner_settings_ui.js
// Панель настроек цвета, синхронизация с материалами и SVG, инъекция кнопки-шестеренки
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};
    // Colors apply to the Outliner tab only, so the settings window lists only its rows.
    const OUTLINER_TAB_ROWS = `.plasticity-outliner ${S.SELECTORS.OUTLINER_ROW}`;

    function rgbToHex(rgb) {
        if (!rgb) return '#ffffff';
        const m = rgb.match(/\d+/g);
        if (!m || m.length < 3) return '#ffffff';
        const [r, g, b] = m.map(Number);
        const h = (c) => ('0' + c.toString(16)).slice(-2);
        return `#${h(r)}${h(g)}${h(b)}`;
    }

    function addInputFocusProtection(input) {
        if (!input) return;
        if (window.PCMC_UI && typeof window.PCMC_UI.preventGlobalHotkeys === 'function') {
            window.PCMC_UI.preventGlobalHotkeys(input);
        }
        const events = ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'click'];
        const stop = (e) => { if (document.activeElement === input) e.stopPropagation(); };
        events.forEach(eName => input.addEventListener(eName, stop, true));
    }

    const SVG_STORAGE_KEYS = ['style_svg', 'svg_toolbar', 'svg_toolbar_settings', 'Toolbar_Colors', 'plasticityCustomUISettings'];
    const SVG_CATEGORY_KEYWORDS = {
        'solid': ['Solid', 'Solids', 'Box', 'Cylinder', 'Sphere', 'Extruded', 'Boolean', 'Revolve', 'Loft', 'Sweep', 'Offset', 'Sheet', 'Sheets', 'Patch'],
        'curve': ['Curve', 'Curves', 'Circle', 'Arc', 'Spiral', 'Ellipse', 'Fillet'],
        'curve-ops': ['Bridge'],
        'line': ['Line', 'Polyline'],
        'polygon': ['Polygon'],
        'rectangle': ['Rectangle'],
        'measure': ['Distance', 'Radius', 'Angle', 'Length', 'Continuity', 'Curvature']
    };

    /** Icon_Colorizer owns this file, so it is read past our cache, which would keep the colors from startup. */
    function readSvgSettings() {
        const stored = SVG_STORAGE_KEYS.map((key) => S.Storage.getFresh(key)).find((item) => item?.colors);
        if (stored) return stored;
        try {
            return JSON.parse(localStorage.getItem('plasticityCustomUISettings'));
        } catch (e) {
            return null;
        }
    }

    /** Takes category colors from Icon_Colorizer. When its colors are switched off, the default rules return. */
    function importColorsFromSVG() {
        const settings = readSvgSettings();
        Object.keys(S.AUTO_COLOR_RULES).forEach((key) => delete S.AUTO_COLOR_RULES[key]);
        Object.assign(S.AUTO_COLOR_RULES, S.DEFAULT_COLOR_RULES);
        if (!settings?.colors || settings.colorsEnabled === false) return;

        Object.entries(SVG_CATEGORY_KEYWORDS).forEach(([category, keywords]) => {
            const color = settings.colors[category];
            if (typeof color !== 'string' || !color) return;
            keywords.forEach((keyword) => { S.AUTO_COLOR_RULES[keyword] = color; });
        });
    }

    function getIcon(name, fallback = '') {
        if (window.PCMC_IconManager) {
            return window.PCMC_IconManager.getIcon(name, '', fallback);
        }
        return fallback;
    }

    function parseOutlinerStructure() {
        const root = { name: 'Root', isFolder: true, children: [], level: -1, rootCategory: null };
        const path = [root];
        document.querySelectorAll(OUTLINER_TAB_ROWS).forEach(row => {
            const nameSpan = row.querySelector(S.SELECTORS.ITEM_NAME);
            if (!nameSpan) return;
            const name = nameSpan.textContent.trim();
            const level = row.querySelectorAll(S.SELECTORS.INDENTATION_GUIDE).length;

            while (path.length > 1 && level <= path[path.length - 1].level) {
                path.pop();
            }

            const parent = path[path.length - 1];
            const svgHtml = row.innerHTML;

            const isExpanded = svgHtml.includes('M8 10.3672');
            const isCollapsed = svgHtml.includes('M10.5703 8.17969');
            const hasFolderIcon = svgHtml.includes('M3.22461 13.2305') || svgHtml.includes('M6.63281 8') || svgHtml.includes('M6 9l6 6-6 6');

            const isFolder = isExpanded || isCollapsed || hasFolderIcon;

            let rootCat = parent.rootCategory;
            if (level === 0) {
                const n = name.toLowerCase();
                if (n === 'solids' || n === 'твердые тела' || n === 'cuerpos') rootCat = 'solid';
                else if (n === 'sheets' || n === 'листы' || n === 'superficies') rootCat = 'sheet';
                else if (n === 'curves' || n === 'кривые' || n === 'curvas') rootCat = 'curve';
                else if (n === 'images' || n === 'изображения') rootCat = 'image';
                else if (n === 'instances' || n === 'экземпляры') rootCat = 'instances';
                else rootCat = null;
            }

            let type = 'solid';
            if (isFolder) {
                type = (isExpanded || isCollapsed) ? 'folder' : 'folder_empty';
            } else {
                if (rootCat) {
                    type = rootCat;
                } else {
                    if (svgHtml.includes('M6.38343 11.9239')) type = 'curve';
                    else if (svgHtml.includes('M9.19835 6.0858')) type = 'sheet';
                    else if (svgHtml.includes('M4.5001 4.5')) type = 'image';
                    else if (name.toLowerCase().includes('sheet') || name.toLowerCase().includes('лист')) type = 'sheet';
                    else if (name.toLowerCase().includes('curve') || name.toLowerCase().includes('крив')) type = 'curve';
                    else if (name.toLowerCase().includes('instance') || name.toLowerCase().includes('экземпляр')) type = 'instances';
                }
            }

            const node = { name, isFolder, type, level, isExpanded, isCollapsed, rowElement: row, children: [], rootCategory: rootCat };
            parent.children.push(node);
            if (isFolder) path.push(node);
        });
        return root;
    }

    function renderNodeToDOM(node, container) {
        const iconMap = {
            'folder': getIcon('outliner-folder', '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M2 4h4l2 2h6v6H2z"/></svg>'),
            'folder_empty': getIcon('outliner-folder_empty', '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 4h4l2 2h6v6H2z"/></svg>'),
            'solid': getIcon('outliner-solid', '<svg viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="3" width="10" height="10"/></svg>'),
            'sheet': getIcon('outliner-sheet', '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M3 3h10v2H3z"/></svg>'),
            'curve': getIcon('outliner-curve', '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 13C6 13 6 3 13 3"/></svg>'),
            'image': getIcon('outliner-image', '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2" width="12" height="12" rx="1"/><circle cx="5" cy="5" r="1.5"/><path d="M14 11l-4-4-6 6"/></svg>'),
            'instances': getIcon('outliner-instances', '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2" width="8" height="8"/><rect x="6" y="6" width="8" height="8"/></svg>')
        };

        const t = S.t || ((k) => k);

        node.children.forEach(child => {
            const row = document.createElement('div');
            row.className = 'pcmc-tree-row';
            row.__pcmcSourceRow = child.rowElement;
            row.style.paddingLeft = `${child.level * 16 + 8}px`;
            row.dataset.name = child.name;
            row.dataset.isCollapsed = child.isCollapsed ? 'true' : 'false';

            // Шеврон
            const chevron = document.createElement('div');
            chevron.className = 'pcmc-tree-chevron';
            if (child.isFolder && (child.isExpanded || child.isCollapsed)) {
                chevron.innerHTML = getIcon('chevron-right', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"></polyline></svg>');
                if (child.isCollapsed) chevron.classList.add('collapsed');
            } else {
                chevron.style.visibility = 'hidden';
            }
            row.appendChild(chevron);

            // Иконка типа
            const icon = document.createElement('div');
            icon.className = 'pcmc-tree-icon';
            let finalType = child.type;
            if (child.isFolder && !child.isExpanded && !child.isCollapsed) finalType = 'folder_empty';
            icon.innerHTML = iconMap[finalType] || iconMap['solid'];
            row.appendChild(icon);

            // Имя элемента
            const nameSpan = document.createElement('div');
            nameSpan.className = 'pcmc-tree-name';
            nameSpan.textContent = child.name;
            nameSpan.title = child.name;
            row.appendChild(nameSpan);

            // Groups get a picker too: a color saved for a group must be visible and resettable.
            const actions = document.createElement('div');
            actions.className = 'pcmc-tree-actions';

            // A shared name would paint every object that has it, so such an object keeps its color under its own key.
            const objectKey = S.getObjectColorKey(child.rowElement);
            row.__pcmcObjectKey = objectKey;
            const getColorKey = () => (objectKey && S.isNameShared(child.name) ? objectKey : child.name);
            let colorValue = S.resolveItemColor(child.name, S.canAutoColor(child.isFolder, child.level, child.rootCategory), objectKey).color || '#ffffff';
            if (typeof colorValue === 'string' && colorValue.includes('gradient')) colorValue = '#ffffff';

            if (window.PCMC_UI && window.PCMC_UI.createColorPicker) {
                const picker = window.PCMC_UI.createColorPicker({
                    label: '',
                    color: colorValue.startsWith('rgb') ? rgbToHex(colorValue) : colorValue,
                    onChange: (data) => {
                        S.STATE.settings.colors[getColorKey()] = data.color;
                        S.saveSettings();
                        if (S.updateAllOutlinerColors) S.updateAllOutlinerColors();
                    }
                });

                const rightWrap = picker.lastElementChild;
                const hexSpan = rightWrap ? rightWrap.querySelector('span') : null;
                if (hexSpan) hexSpan.style.display = 'none';

                const btnReset = document.createElement('button');
                btnReset.className = 'pcmc-icon-btn';
                btnReset.innerHTML = getIcon('cross', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>');
                btnReset.style.color = '#ef4444';
                btnReset.style.marginLeft = '4px';
                btnReset.title = t('tip_reset_color');
                btnReset.onclick = (e) => {
                    e.stopPropagation();
                    // The own color goes first; a color by name, shared with others, goes only when there is no own one.
                    const colors = S.STATE.settings.colors;
                    if (objectKey && Object.hasOwn(colors, objectKey)) delete colors[objectKey];
                    else delete colors[child.name];
                    S.saveSettings();
                    if (S.updateAllOutlinerColors) S.updateAllOutlinerColors();
                    populateSettingsPanel();
                };

                if (rightWrap) {
                    rightWrap.appendChild(btnReset);
                    actions.appendChild(rightWrap);
                }
            }

            row.appendChild(actions);

            container.appendChild(row);

            // Контейнер детей
            if (child.isFolder && child.children.length > 0) {
                const childrenDiv = document.createElement('div');
                childrenDiv.className = 'pcmc-tree-children';
                if (child.isCollapsed) childrenDiv.classList.add('collapsed');

                renderNodeToDOM(child, childrenDiv);
                container.appendChild(childrenDiv);
            }

            // Клик по строке папки
            if (child.isExpanded || child.isCollapsed) {
                row.onclick = (e) => {
                    if (e.target.closest('.pcmc-tree-actions')) return;

                    if (child.rowElement) {
                        const svgs = child.rowElement.querySelectorAll('svg');
                        for (let s of svgs) {
                            if (s.innerHTML.includes('10.3672') || s.innerHTML.includes('8.17969')) {
                                const target = s.parentElement;
                                ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(evName => {
                                    const EvtClass = evName.startsWith('pointer') ? PointerEvent : MouseEvent;
                                    target.dispatchEvent(new EvtClass(evName, { bubbles: true, cancelable: true, view: window }));
                                });

                                const childrenDiv = row.nextElementSibling;
                                if (chevron.classList.contains('collapsed')) {
                                    chevron.classList.remove('collapsed');
                                    if (childrenDiv && childrenDiv.classList.contains('pcmc-tree-children')) {
                                        childrenDiv.classList.remove('collapsed');
                                    }
                                } else {
                                    chevron.classList.add('collapsed');
                                    if (childrenDiv && childrenDiv.classList.contains('pcmc-tree-children')) {
                                        childrenDiv.classList.add('collapsed');
                                    }
                                }

                                setTimeout(() => {
                                    populateSettingsPanel();
                                }, 50);

                                break;
                            }
                        }
                    }
                };
            }
        });
    }

    function filterItems() {
        const searchInput = document.getElementById('colorizer-search');
        const searchTerm = searchInput ? searchInput.value.toLowerCase().trim() : '';
        const allRows = document.querySelectorAll('#colorizer-tree-container .pcmc-tree-row');

        if (!searchTerm) {
            allRows.forEach(row => {
                row.style.display = '';
                const chevron = row.querySelector('.pcmc-tree-chevron');
                const childrenDiv = row.nextElementSibling;
                if (chevron && childrenDiv && childrenDiv.classList.contains('pcmc-tree-children')) {
                    const isCol = row.dataset.isCollapsed === 'true';
                    if (isCol) {
                        chevron.classList.add('collapsed');
                        childrenDiv.classList.add('collapsed');
                    } else {
                        chevron.classList.remove('collapsed');
                        childrenDiv.classList.remove('collapsed');
                    }
                }
            });
            return;
        }

        allRows.forEach(row => {
            const name = (row.dataset.name || '').toLowerCase();
            const isMatch = name.includes(searchTerm);

            if (isMatch) {
                row.style.display = '';
                let parent = row.parentElement;
                while (parent && parent.classList.contains('pcmc-tree-children')) {
                    parent.classList.remove('collapsed');
                    const parentRow = parent.previousElementSibling;
                    if (parentRow && parentRow.classList.contains('pcmc-tree-row')) {
                        parentRow.style.display = '';
                        const chevron = parentRow.querySelector('.pcmc-tree-chevron');
                        if (chevron) chevron.classList.remove('collapsed');
                    }
                    parent = parent.parentElement;
                }
            } else {
                row.style.display = 'none';
            }
        });
    }

    let shownTreeKey = null;

    const getTreeKey = () => Array.from(document.querySelectorAll(OUTLINER_TAB_ROWS), (row) => {
        const name = row.querySelector(S.SELECTORS.ITEM_NAME)?.textContent;
        return `${row.querySelectorAll(S.SELECTORS.INDENTATION_GUIDE).length}:${row.innerHTML.includes('M10.5703 8.17969')}:${name}`;
    }).join('\n');

    const getTreeRows = () => Array.from(document.querySelectorAll('#colorizer-tree-container .pcmc-tree-row'));

    /** Highlights the selected objects. Every window row keeps its outliner row, because names may repeat. */
    function syncSelection() {
        const selectedKeys = S.getSelectedBodyKeys();
        let firstNew = null;
        getTreeRows().forEach((row) => {
            const isSelected = S.isOutlinerRowSelected(row.__pcmcSourceRow, selectedKeys);
            if (isSelected === row.classList.contains('pcmc-outliner-selected')) return;
            row.classList.toggle('pcmc-outliner-selected', isSelected);
            if (isSelected && !firstNew) firstNew = row;
        });
        firstNew?.scrollIntoView({ block: 'nearest' });
    }

    /** Rebuilds the open window only when the list itself changed, so color pickers are not recreated on every repaint. */
    function refreshSettingsPanel() {
        const panel = document.getElementById('colorizer-panel');
        if (!panel || panel.style.display === 'none') return;
        // A reused outliner row may show another object under the same name, and the colors of objects follow that.
        const isStale = getTreeKey() !== shownTreeKey || getTreeRows().some((row) => !row.__pcmcSourceRow.isConnected
            || row.__pcmcObjectKey !== S.getObjectColorKey(row.__pcmcSourceRow));
        // An open color popup belongs to a row of the current tree, so the tree waits for it.
        if (isStale && !document.querySelector('.pcmc-color-popup')) populateSettingsPanel();
        else syncSelection();
    }

    function populateSettingsPanel() {
        // Colors of single objects need rows bound to objects, and after a fold in this window the rows are new.
        S.updateModifierRows?.();
        shownTreeKey = getTreeKey();
        const treeContainer = document.getElementById('colorizer-tree-container');
        const content = document.getElementById('colorizer-panel-content');
        if (treeContainer && content) {
            const scrollTop = content.scrollTop;
            treeContainer.innerHTML = '';
            const tree = parseOutlinerStructure();
            renderNodeToDOM(tree, treeContainer);

            const searchInput = document.getElementById('colorizer-search');
            const searchTerm = searchInput ? searchInput.value.toLowerCase().trim() : '';
            if (searchTerm) filterItems();

            content.scrollTop = scrollTop;
            syncSelection();
        }
    }

    function syncColorsFromMaterials() {
        const t = S.t || ((k) => k);
        let count = 0;
        document.querySelectorAll(OUTLINER_TAB_ROWS).forEach(row => {
            const nameSpan = row.querySelector(S.SELECTORS.ITEM_NAME);
            const materialSwatch = row.querySelector(S.SELECTORS.MATERIAL_SWATCH);
            // A group color is only ever set by hand.
            if (nameSpan && materialSwatch && materialSwatch.style.color && !S.isFolderRow(row)) {
                S.STATE.settings.colors[nameSpan.textContent.trim()] = materialSwatch.style.color;
                count++;
            }
        });
        if (count > 0) {
            if (window.PCMC_UI && window.PCMC_UI.showToast) {
                window.PCMC_UI.showToast(t('msg_sync_success').replace('{n}', count), 'success');
            }
            S.saveSettings();
            if (S.updateAllOutlinerColors) S.updateAllOutlinerColors();
            const panel = document.getElementById('colorizer-panel');
            if (panel && panel.style.display !== 'none') populateSettingsPanel();
        } else {
            if (window.PCMC_UI && window.PCMC_UI.showToast) {
                window.PCMC_UI.showToast(t('msg_no_materials'), 'info');
            }
        }
    }

    // ---------- Settings window ----------

    const CROSS_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    const TRASH_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';

    // `group` names the switch that shows or hides the row.
    const OPTION_ROWS = [
        { type: 'switch', key: 'colorText', id: 'colorizer-option-color-text', label: 'opt_color_text' },
        { type: 'switch', key: 'autoColoringEnabled', id: 'colorizer-option-auto-color', label: 'opt_auto_color' },
        { type: 'switch', key: 'stickyHeader', id: 'colorizer-option-sticky-header', label: 'opt_sticky_header' },
        { type: 'range', key: 'stickyBgOpacity', id: 'colorizer-option-sticky-opacity', label: 'lbl_sticky_opacity', max: 100, group: 'stickyHeader' },
        { type: 'range', key: 'stickyBgBlur', id: 'colorizer-option-sticky-blur', label: 'lbl_sticky_blur', max: 20, group: 'stickyHeader' },
        { type: 'separator', group: 'stickyHeader' },
        { type: 'switch', key: 'overrideBg', id: 'colorizer-option-override-bg', label: 'opt_override_bg' },
        { type: 'range', key: 'bgOpacity', id: 'colorizer-option-bg-opacity', label: 'lbl_bg_opacity', max: 100, group: 'overrideBg' },
        { type: 'range', key: 'bgBlur', id: 'colorizer-option-bg-blur', label: 'lbl_bg_blur', max: 20, group: 'overrideBg' },
        { type: 'separator', group: 'overrideBg' },
        { type: 'color', key: 'borderColor', label: 'lbl_border_color', group: 'overrideBg' },
        { type: 'range', key: 'borderOpacity', id: 'colorizer-option-border-opacity', label: 'lbl_border_opacity', max: 100, group: 'overrideBg' }
    ];

    const notify = (key, type) => window.PCMC_UI?.showToast?.(S.t(key), type);

    /** Saves the settings and repaints the outliner. */
    function commitSettings() {
        S.saveSettings();
        S.updateAllOutlinerColors();
    }

    function setOption(key, value) {
        S.STATE.settings.options[key] = value;
        commitSettings();
    }

    function createLabeledRow(label, control) {
        const row = document.createElement('div');
        row.style.cssText = 'display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: rgb(var(--neutral-300));';
        const span = document.createElement('span');
        span.textContent = label;
        row.append(span, control);
        return row;
    }

    function createSwitchRow({ key, id, label }) {
        const control = document.createElement('label');
        control.className = 'pcmc-switch pcmc-switch-sm';
        const input = Object.assign(document.createElement('input'), { type: 'checkbox', id, checked: !!S.STATE.settings.options[key] });
        addInputFocusProtection(input);
        input.addEventListener('change', () => {
            setOption(key, input.checked);
            updateOptionRows(control.closest('[data-options]'));
        });
        const slider = document.createElement('span');
        slider.className = 'pcmc-switch-slider';
        control.append(input, slider);
        return createLabeledRow(S.t(label), control);
    }

    function createRangeRow({ key, id, label, max }) {
        const input = Object.assign(document.createElement('input'), { type: 'range', id, min: 0, max, value: S.STATE.settings.options[key] });
        input.style.width = '100px';
        input.addEventListener('input', () => setOption(key, parseInt(input.value, 10)));
        return createLabeledRow(S.t(label), input);
    }

    function createSeparatorRow() {
        const row = document.createElement('div');
        row.style.cssText = 'border-top: 1px dashed rgb(var(--neutral-700)); margin: 4px 0;';
        return row;
    }

    const createColorRow = ({ key, label }) => window.PCMC_UI?.createColorPicker?.({
        label: S.t(label),
        color: S.STATE.settings.options[key],
        onChange: (data) => setOption(key, data.color)
    }) || null;

    const ROW_BUILDERS = { switch: createSwitchRow, range: createRangeRow, separator: createSeparatorRow, color: createColorRow };

    function updateOptionRows(wrapper) {
        wrapper?.querySelectorAll(':scope > [data-group]').forEach((row) => {
            const shown = row.dataset.kind === 'separator' ? 'block' : 'flex';
            row.style.display = S.STATE.settings.options[row.dataset.group] ? shown : 'none';
        });
    }

    function createOptions() {
        const wrapper = document.createElement('div');
        wrapper.dataset.options = '';
        wrapper.style.cssText = 'display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; padding-bottom: 12px; border-bottom: 1px dashed rgb(var(--neutral-700)); user-select: none; background: transparent !important;';
        OPTION_ROWS.forEach((option) => {
            const row = ROW_BUILDERS[option.type](option);
            if (!row) return;
            if (option.group) Object.assign(row.dataset, { group: option.group, kind: option.type });
            wrapper.appendChild(row);
        });
        updateOptionRows(wrapper);
        return wrapper;
    }

    function createHeader(panel) {
        const header = document.createElement('div');
        header.className = 'pcmc-window-header';
        const title = document.createElement('span');
        title.style.cssText = 'font-weight:bold; font-size:14px;';
        title.textContent = S.t('panel_title');
        const closeBtn = document.createElement('button');
        closeBtn.className = 'pcmc-icon-btn';
        closeBtn.title = S.t('tip_close');
        closeBtn.innerHTML = getIcon('cross', CROSS_SVG);
        closeBtn.onclick = () => { panel.style.display = 'none'; };
        header.append(title, closeBtn);
        return header;
    }

    function createSearch() {
        const controls = document.createElement('div');
        controls.style.cssText = 'padding: 10px 15px; border-bottom: 1px solid rgb(var(--neutral-600) / var(--pcmc-neutral-600-opacity, 1)); flex-shrink: 0;';
        const input = Object.assign(document.createElement('input'), {
            type: 'text', id: 'colorizer-search', className: 'pcmc-input', placeholder: S.t('search_placeholder')
        });
        input.style.width = '100%';
        input.addEventListener('input', filterItems);
        addInputFocusProtection(input);
        controls.appendChild(input);
        return controls;
    }

    function createContent() {
        const content = document.createElement('div');
        content.id = 'colorizer-panel-content';
        content.className = 'pcmc-scroll-area';
        content.style.cssText = 'padding: 10px 15px; flex: 1 1 auto; min-height: 0; overflow-y: auto;';
        const tree = document.createElement('div');
        tree.id = 'colorizer-tree-container';
        content.append(createOptions(), tree);
        return content;
    }

    function exportSettings() {
        const url = URL.createObjectURL(new Blob([JSON.stringify(S.STATE.settings, null, 2)], { type: 'application/json' }));
        Object.assign(document.createElement('a'), { href: url, download: 'plasticity_colors.json' }).click();
        URL.revokeObjectURL(url);
        notify('msg_export_success', 'success');
    }

    /** Replaces the option controls, so they show the imported values. */
    function refreshOptions() {
        document.querySelector('#colorizer-panel-content > [data-options]')?.replaceWith(createOptions());
    }

    async function importSettingsFile(file) {
        if (!file) return;
        try {
            S.mergeSettings(JSON.parse(await file.text()));
        } catch (e) {
            notify('msg_import_error', 'error');
            return;
        }
        commitSettings();
        refreshOptions();
        populateSettingsPanel();
        notify('msg_import_success', 'success');
    }

    function askImportFile() {
        const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
        input.onchange = () => importSettingsFile(input.files[0]);
        input.click();
    }

    function resetColors() {
        S.STATE.settings.colors = {};
        commitSettings();
        populateSettingsPanel();
    }

    function confirmReset() {
        if (!window.PCMC_UI?.showDialog) {
            if (confirm(S.t('msg_confirm_reset'))) resetColors();
            return;
        }
        window.PCMC_UI.showDialog(S.t('panel_title'), S.t('msg_confirm_reset'), [
            { label: S.t('btn_yes'), primary: true, danger: true, action: resetColors },
            { label: S.t('btn_cancel') }
        ]);
    }

    function syncFromSvg() {
        importColorsFromSVG();
        S.updateAllOutlinerColors();
        populateSettingsPanel();
        notify('msg_sync_svg_ok', 'success');
    }

    function createFooterButton(key, onclick) {
        const button = Object.assign(document.createElement('button'), { textContent: S.t(key), className: 'pcmc-btn', onclick });
        button.style.cssText = 'flex: 1; padding: 6px 8px; font-size: 11px; white-space: nowrap;';
        return button;
    }

    function createResetButton() {
        const button = Object.assign(document.createElement('button'), {
            className: 'pcmc-btn pcmc-btn-danger', title: S.t('tip_reset_all'), onclick: confirmReset
        });
        button.innerHTML = getIcon('trash', TRASH_SVG);
        return button;
    }

    function createFooter() {
        const footer = document.createElement('div');
        footer.className = 'pcmc-window-footer';
        footer.style.flexDirection = 'column';
        const syncRow = document.createElement('div');
        syncRow.style.cssText = 'display: flex; gap: 8px;';
        syncRow.append(createFooterButton('btn_refresh', populateSettingsPanel), createFooterButton('btn_sync_svg', syncFromSvg),
            createFooterButton('btn_sync', syncColorsFromMaterials), createResetButton());
        const fileRow = document.createElement('div');
        fileRow.style.cssText = 'display: flex; gap: 8px; margin-top: 8px;';
        fileRow.append(createFooterButton('btn_export', exportSettings), createFooterButton('btn_import', askImportFile));
        footer.append(syncRow, fileRow);
        return footer;
    }

    function toggleSettingsPanel(panel) {
        if (panel.style.display !== 'none') {
            panel.style.display = 'none';
            return;
        }
        if (S.STATE.isPanelFirstTimeOpened) {
            panel.style.left = `${(window.innerWidth - 420) / 2}px`;
            panel.style.top = `${(window.innerHeight - 500) / 2}px`;
            S.STATE.isPanelFirstTimeOpened = false;
        }
        window.PCMC_UI?.bringWindowToFront?.(panel);
        // Shown first: a hidden window cannot scroll to the selected object.
        panel.style.display = 'flex';
        populateSettingsPanel();
    }

    /** @param {AbortSignal} signal Ends the listeners when the mod is loaded again. */
    function createSettingsPanel(signal) {
        document.getElementById('colorizer-panel')?.remove();
        const panel = document.createElement('div');
        panel.id = 'colorizer-panel';
        panel.className = 'pcmc-window';
        panel.style.cssText = 'width: 420px; height: 70vh; min-width: 350px; min-height: 260px; max-width: 95vw; max-height: 92vh; resize: both; overflow: hidden; transition: none; display: none; z-index: 10050;';
        const header = createHeader(panel);
        panel.append(header, createSearch(), createContent(), createFooter());
        document.body.appendChild(panel);
        window.PCMC_UI?.makeDraggable?.(panel, header);

        document.addEventListener('click', (e) => {
            if (!e.target.closest?.('#colorizer-settings-btn')) return;
            e.preventDefault();
            e.stopPropagation();
            toggleSettingsPanel(panel);
        }, { capture: true, signal });
    }

    // ---------- Header buttons ----------

    /** Modifiers belong to bodies, so the pause button is hidden on Assets and Materials. */
    function updateGlobalButtonVisibility() {
        const button = document.getElementById('pcmc-global-modifiers-btn');
        if (!button) return;
        const isForeignTab = !document.querySelector('.plasticity-outliner') && !!document.querySelector('.plasticity-assets, .plasticity-materials');
        S.safeSetStyle(button, 'display', isForeignTab ? 'none' : '');
    }

    function injectUIButton() {
        updateGlobalButtonVisibility();
        const t = S.t || ((k) => k);
        const wrapper = document.querySelector('button[value="outliner"]')?.closest('.contain-size');
        if (!wrapper) return false;

        const targetContainer = wrapper.querySelector('.ml-auto.flex.gap-1.items-center');
        if (!targetContainer) return false;

        const MSM = S.ModifierStackManager || window.PCMC_Outliner?.ModifierStackManager;

        let globalBtn = document.getElementById('pcmc-global-modifiers-btn');
        let settingsButton = document.getElementById('colorizer-settings-btn');

        // Ранний выход: если обе кнопки уже находятся в контейнере в верном порядке, ничего не трогаем
        if (globalBtn && settingsButton &&
            globalBtn.parentElement === targetContainer &&
            settingsButton.parentElement === targetContainer &&
            globalBtn.nextElementSibling === settingsButton) {
            return true;
        }

        // 1. Кнопка глобальной паузы/возобновления модификаторов (#pcmc-global-modifiers-btn)
        if (globalBtn && globalBtn.parentElement !== targetContainer) {
            globalBtn.remove();
            globalBtn = null;
        }

        if (!globalBtn) {
            globalBtn = document.createElement('button');
            globalBtn.id = 'pcmc-global-modifiers-btn';
            globalBtn.className = "inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 h-6 w-auto";
            globalBtn.style.cssText = "margin-right: 0px; position: relative; z-index: 50; pointer-events: auto; cursor: pointer; color: rgb(var(--accent-500, 234 179 8));";
            const originalModSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3H5.6C5.26863 3 5 3.26863 5 3.6V20.4C5 20.7314 5.26863 21 5.6 21H10"/><path d="M11 7H13M11 12H13M11 17H13"/><path d="M14 3H18.4C18.7314 3 19 3.26863 19 3.6V20.4C19 20.7314 18.7314 21 18.4 21H14"/></svg>';
            globalBtn.innerHTML = `<span class="pcmc-icon-wrap" style="display:inline-flex; width:15px; height:15px; align-items:center; justify-content:center;">${getIcon('modifier', originalModSvg)}</span>`;

            globalBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (MSM && typeof MSM.toggleGlobalPause === 'function') {
                    MSM.toggleGlobalPause();
                }
            };

            globalBtn.oncontextmenu = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (MSM && typeof MSM.showGlobalContextMenu === 'function') {
                    MSM.showGlobalContextMenu(e);
                }
            };

            globalBtn.onmouseenter = () => {
                globalBtn.style.filter = "brightness(1.25)";
            };
            globalBtn.onmouseleave = () => {
                globalBtn.style.filter = "";
            };
        }

        // 2. Кнопка настроек стилей (#colorizer-settings-btn)
        if (settingsButton && settingsButton.parentElement !== targetContainer) {
            settingsButton.remove();
            settingsButton = null;
        }

        if (!settingsButton) {
            settingsButton = document.createElement('button');
            settingsButton.id = 'colorizer-settings-btn';
            settingsButton.className = "inline-flex shrink-0 items-center justify-center gap-2 rounded active:bg-black-200-alpha hover:bg-black-100-alpha bg-transparent px-1 text-black-400 h-6 w-auto";
            settingsButton.style.cssText = "margin-right: 0px; position: relative; z-index: 50; pointer-events: auto;";
            settingsButton.title = t('tip_settings');
            const originalSettingsSvg = `<svg viewBox="1 1 22 22" style="width:16px;height:16px;fill:currentColor;transition:transform 0.3s;overflow:visible;"><path d="M19.14,12.94c0.04-0.3,0.06-0.61,0.06-0.94c0-0.32-0.02-0.64-0.07-0.94l2.03-1.58c0.18-0.14,0.23-0.41,0.12-0.61 l-1.92-3.32c-0.12-0.22-0.37-0.29-0.59-0.22l-2.39,0.96c-0.5-0.38-1.03-0.7-1.62-0.94L14.4,2.81c-0.04-0.24-0.24-0.41-0.48-0.41 h-3.84c-0.24,0-0.43,0.17-0.47,0.41L9.25,5.35C8.66,5.59,8.12,5.92,7.63,6.29L5.24,5.33c-0.22-0.08-0.47,0-0.59,0.22L2.74,8.87 C2.62,9.08,2.66,9.34,2.86,9.48l2.03,1.58C4.84,11.36,4.8,11.69,4.8,12s0.02,0.64,0.07,0.94l-2.03,1.58 c-0.18,0.14-0.23,0.41-0.12,0.61l1.92,3.32c0.12,0.22,0.37,0.29,0.59,0.22l2.39-0.96c0.5,0.38,1.03,0.7,1.62,0.94l0.36,2.54 c0.05,0.24,0.24,0.41,0.48,0.41h3.84c0.24,0,0.44-0.17,0.47-0.41l0.36-2.54c0.59-0.24,1.13-0.56,1.62-0.94l2.39,0.96 c0.22,0.08,0.47,0,0.59-0.22l1.92-3.32c0.12-0.22,0.07-0.47-0.12-0.61L19.14,12.94z M12,15.6c-1.98,0-3.6-1.62-3.6-3.6 s1.62-3.6,3.6-3.6s3.6,1.62,3.6,3.6S13.98,15.6,12,15.6z"></path></svg>`;
            settingsButton.innerHTML = getIcon('gear', originalSettingsSvg);

            settingsButton.onmouseenter = () => {
                const icon = settingsButton.querySelector('.pcmc-icon-mask') || settingsButton.querySelector('svg');
                if (icon) { icon.style.transition = "transform 0.3s"; icon.style.transform = "rotate(45deg)"; }
                settingsButton.style.color = "rgb(var(--neutral-50))";
            };
            settingsButton.onmouseleave = () => {
                const icon = settingsButton.querySelector('.pcmc-icon-mask') || settingsButton.querySelector('svg');
                if (icon) icon.style.transform = "rotate(0deg)";
                settingsButton.style.color = "";
            };
        }

        // Вставляем сначала settingsButton в начало, затем globalBtn перед settingsButton
        if (!targetContainer.contains(settingsButton)) {
            targetContainer.insertBefore(settingsButton, targetContainer.firstChild);
        }
        if (!targetContainer.contains(globalBtn) || globalBtn.nextElementSibling !== settingsButton) {
            targetContainer.insertBefore(globalBtn, settingsButton);
        }

        MSM?.updateGlobalBtnUI?.();
        updateGlobalButtonVisibility();

        return true;
    }

    S.SettingsUI = {
        rgbToHex,
        addInputFocusProtection,
        renderNodeToDOM,
        parseOutlinerStructure,
        populateSettingsPanel,
        filterItems,
        syncColorsFromMaterials,
        createSettingsPanel,
        injectUIButton,
        importColorsFromSVG
    };

    S.importColorsFromSVG = importColorsFromSVG;
    S.createSettingsPanel = createSettingsPanel;
    S.populateSettingsPanel = populateSettingsPanel;
    S.refreshSettingsPanel = refreshSettingsPanel;
    S.injectUIButton = injectUIButton;
})();

