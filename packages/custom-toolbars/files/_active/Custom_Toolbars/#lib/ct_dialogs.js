// #lib/ct_dialogs.js
// Custom Toolbars: Settings Dialogs (Panel Settings, Button Settings, Command Picker)
;(function() {
    'use strict';
    const CT = window.PCMC_CT = window.PCMC_CT || {};
    const { t, icon, el, iconButton, newId, getInteract, panelDisplayName, ICONS } = CT.ui;

    const OWNER = 'custom_toolbars';
    const LABEL_STYLE = 'color:rgb(var(--neutral-200));';
    const ROW_STYLE = 'display:flex; justify-content:space-between; align-items:center; font-size:13px;';
    const HR_STYLE = 'border:none; border-top:1px solid rgb(var(--neutral-700)); margin:5px 0;';
    const PERCENT_KEYS = ['shadowIntensity', 'sepLength'];
    const GROUP_DEFAULTS = { groupBg: '#2a2a2a', groupBgOpacity: 0.3, groupBlur: 0 };
    const GROUP_FIELDS = ['groupId', 'groupName', 'groupBg', 'groupBgOpacity', 'groupBlur'];

    const save = () => CT.savePanelsToStorage();
    const hr = () => el('hr', { style: HR_STYLE });

    // ==========================================
    // 1. COMMAND PICKER
    // ==========================================
    function pushCommand(panel, buttons, commandId, preset, onComplete) {
        buttons.push({ id: newId(), command: commandId, preset: preset || '', type: 'command' });
        panel.rerender();
        save();
        if (onComplete) onComplete();
    }

    function toastCommandAdded(commandId, presetName) {
        if (!window.PCMC_UI?.showToast) return;
        const prefix = presetName ? `[${presetName}] ` : '';
        window.PCMC_UI.showToast(`${t('lbl_command_added')}: ${prefix}${CT.commandToKey(commandId)}`, 'success');
    }

    /**
     * Opens CommandHub picker when available, or the core command picker otherwise.
     * @param {string} title
     * @param {Function} onPick Receives { commandId, presetName }.
     */
    function openCommandPicker(title, onPick) {
        if (typeof window.CommandHub?.openPicker === 'function') {
            window.CommandHub.openPicker({
                mode: 'command',
                includePresets: true,
                title,
                onSelect: ({ commandId, presetName }) => onPick({ commandId, presetName: presetName || '' })
            });
            return;
        }
        window.PCMC_UI?.createCommandPicker?.({
            title,
            onSelect: (cmd) => onPick({ commandId: cmd.id || cmd.command, presetName: cmd.preset || '' })
        });
    }

    /**
     * Opens the command picker (CommandHub when available, core picker otherwise) and appends the choice.
     * @param {object} panel PanelInstance.
     * @param {object[]} [targetArray] Items array to append to (a group's children or the panel root).
     * @param {Function} [onComplete]
     */
    function openPickerForNewButton(panel, targetArray, onComplete) {
        if (!panel) return;
        const buttons = targetArray || panel._items;
        const title = t('lbl_add_command') || 'Add Command';
        openCommandPicker(title, ({ commandId, presetName }) => {
            pushCommand(panel, buttons, commandId, presetName, onComplete);
            if (typeof window.CommandHub?.openPicker === 'function') toastCommandAdded(commandId, presetName);
        });
    }

    // ==========================================
    // 2. SHARED CONTROLS
    // ==========================================
    /**
     * Creates a draggable dialog window with header, scroll area and footer.
     * @returns {{win: HTMLElement, content: HTMLElement, footer: HTMLElement}}
     */
    function createDialogWindow({ width, left, top, title, onClose, gap }) {
        const closeBtn = el('button', { className: 'pcmc-icon-btn', title: t('lbl_close') || 'Close', html: ICONS.cross.replace('width="16" height="16"', 'width="14" height="14"') });
        closeBtn.onclick = onClose;
        const header = el('div', { className: 'pcmc-window-header' }, [
            el('div', { text: title, style: 'font-weight:bold; font-size:14px; margin:0; cursor:move;' }),
            closeBtn
        ]);
        const content = el('div', { className: 'pcmc-scroll-area', style: `flex-grow:1; overflow-y:auto; padding:15px; display:flex; flex-direction:column; gap:${gap}px;` });
        const footer = el('div', { className: 'pcmc-window-footer' });
        const win = el('div', { className: 'pcmc-window', style: `position:absolute; width:${width}px; display:flex; flex-direction:column; max-height:80vh; z-index:10050; left:${left}; top:${top};` }, [header, content, footer]);
        window.PCMC_UI?.makeDraggable?.(win, header);
        return { win, content, footer };
    }

    function showDialogWindow(win) {
        document.body.appendChild(win);
        window.PCMC_UI?.bringWindowToFront?.(win);
    }

    function footerButtons(footer, onCancel, onSave) {
        const cancel = el('button', { className: 'pcmc-btn', text: t('lbl_cancel') || 'Cancel' });
        cancel.onclick = onCancel;
        const ok = el('button', { className: 'pcmc-btn pcmc-btn-primary', text: t('lbl_save') || 'Save' });
        ok.onclick = onSave;
        footer.append(cancel, ok);
    }

    /**
     * Collapsible section with a rotating chevron.
     * @returns {{details: HTMLDetailsElement, body: HTMLElement}}
     */
    function createAccordion(title, open = false) {
        const summary = el('summary', { style: 'padding:10px 0; cursor:pointer; font-weight:bold; font-size:13px; user-select:none; display:flex; justify-content:space-between; align-items:center; outline:none; color:rgb(var(--neutral-100));' }, [
            el('span', { text: title }),
            el('span', { style: 'display:flex;', html: ICONS.chevron })
        ]);
        const body = el('div', { style: 'padding:5px 0 15px 0; display:flex; flex-direction:column; gap:12px;' });
        const details = el('details', { style: 'border-bottom:1px solid rgb(var(--neutral-700)); margin-bottom:5px;' }, [summary, body]);
        const syncChevron = () => {
            summary.querySelector('svg').style.transform = details.open ? 'rotate(90deg)' : 'rotate(0deg)';
        };
        details.addEventListener('toggle', syncChevron);
        details.open = open;
        syncChevron();
        return { details, body };
    }

    /**
     * Labelled range slider.
     * @param {{label: string, min: number, max: number, value: number, unit: string, onInput: Function}} opts
     * @returns {HTMLElement}
     */
    function createSlider({ label, min, max, value, unit, onInput }) {
        const num = el('span', { text: `${value}${unit}`, style: 'font-size:12px; color:rgb(var(--neutral-400)); font-weight:bold;' });
        const input = el('input', { className: 'pcmc-slider', style: 'width:100%;' });
        Object.assign(input, { type: 'range', min, max, value });
        input.oninput = () => {
            num.textContent = `${input.value}${unit}`;
            onInput(parseInt(input.value, 10));
        };
        return el('div', { style: 'display:flex; flex-direction:column; gap:5px; font-size:13px;' }, [
            el('div', { style: 'display:flex; justify-content:space-between; align-items:center;' }, [el('span', { text: label, style: LABEL_STYLE }), num]),
            input
        ]);
    }

    function buildSelect(options, value) {
        const select = el('select', { className: 'pcmc-select' });
        options.forEach(opt => {
            const option = el('option', { text: opt.label });
            option.value = opt.value;
            option.selected = opt.value === value;
            select.appendChild(option);
        });
        return select;
    }

    // Core convertSelect replaces the native select with a styled one after it is in the DOM.
    function convertSelectLater(select, wrapperWidth) {
        if (!window.PCMC_UI?.convertSelect) return;
        setTimeout(() => {
            window.PCMC_UI.convertSelect(select);
            const wrapper = select.parentNode;
            if (!wrapperWidth || !wrapper?.classList.contains('pcmc-custom-select-wrapper')) return;
            wrapper.style.width = wrapperWidth;
            wrapper.style.flexShrink = '0';
        }, 0);
    }

    /**
     * Labelled select in a row; the converted dropdown is fixed to 220px so rows line up.
     * @returns {HTMLElement}
     */
    function createSelectRow({ label, options, value, onChange }) {
        const select = buildSelect(options, value);
        select.onchange = () => onChange(select.value);
        convertSelectLater(select, '220px');
        return el('div', { style: ROW_STYLE }, [el('span', { text: label }), select]);
    }

    /**
     * Labelled toggle switch.
     * @returns {{row: HTMLElement, cb: HTMLInputElement}}
     */
    function createSwitchRow(label, checked, onChange) {
        const cb = el('input');
        cb.type = 'checkbox';
        cb.checked = !!checked;
        cb.onchange = () => onChange(cb.checked);
        const row = el('div', { style: ROW_STYLE }, [
            el('span', { text: label, style: LABEL_STYLE }),
            el('label', { className: 'pcmc-switch pcmc-switch-sm' }, [cb, el('span', { className: 'pcmc-switch-slider' })])
        ]);
        return { row, cb };
    }

    function createNativeColorInput(label, color, opacity, onChange) {
        const hexText = el('span', { text: color, style: 'font-family:monospace; font-size:12px; color:rgb(var(--neutral-400));' });
        const colorInput = el('input', { style: 'width:20px; height:20px; padding:0; border:none; cursor:pointer; background:none; border-radius:4px;' });
        Object.assign(colorInput, { type: 'color', value: color });
        const opInput = el('input', { className: 'pcmc-slider', style: 'flex-grow:1;' });
        Object.assign(opInput, { type: 'range', min: '0', max: '1', step: '0.05', value: opacity });
        const opNum = el('span', { text: `${Math.round(opacity * 100)}%`, style: 'width:35px; text-align:right; font-size:12px; color:rgb(var(--neutral-400));' });
        const update = () => {
            hexText.textContent = colorInput.value;
            opNum.textContent = `${Math.round(opInput.value * 100)}%`;
            onChange({ color: colorInput.value, opacity: parseFloat(opInput.value) });
        };
        colorInput.oninput = update;
        opInput.oninput = update;
        return el('div', { style: 'display:flex; flex-direction:column; gap:10px; width:100%;' }, [
            el('div', { style: ROW_STYLE }, [el('span', { text: label }), el('div', { style: 'display:flex; align-items:center; gap:8px;' }, [hexText, colorInput])]),
            el('div', { style: 'display:flex; align-items:center; gap:8px; width:100%;' }, [opInput, opNum])
        ]);
    }

    /**
     * Color + opacity (+ glass/blur) editor bound to four style keys.
     * @param {object} style Panel style object to mutate.
     * @param {string} label
     * @param {{hex: string, op: string, glass: string, blur: string}} keys
     * @param {{color: string, opacity: number}} defaults
     * @param {Function} onChange
     * @returns {HTMLElement}
     */
    function createColorField(style, label, keys, defaults, onChange) {
        const color = style[keys.hex] || defaults.color;
        const opacity = style[keys.op] !== undefined ? style[keys.op] : defaults.opacity;
        const apply = (opt) => {
            style[keys.hex] = opt.color;
            style[keys.op] = opt.opacity;
            if (opt.isGlass !== undefined) style[keys.glass] = opt.isGlass;
            if (opt.blur !== undefined) style[keys.blur] = opt.blur;
            onChange();
        };
        if (!window.PCMC_UI?.createColorPicker) return createNativeColorInput(label, color, opacity, apply);
        return window.PCMC_UI.createColorPicker({
            label, color, opacity, hasGlass: true,
            isGlass: !!style[keys.glass],
            blur: style[keys.blur] || 10,
            onChange: apply
        });
    }

    const colorKeys = (prefix, hex = `${prefix}Color`, op = `${prefix}Opacity`) =>
        ({ hex, op, glass: `${prefix}IsGlass`, blur: `${prefix}Blur` });

    function setDimmed(node, dimmed) {
        node.style.opacity = dimmed ? '0.3' : '1';
        node.style.pointerEvents = dimmed ? 'none' : 'auto';
    }

    // ==========================================
    // 3. PANEL SETTINGS: STATE
    // ==========================================
    function snapshotGeometry(panel) {
        return { alignX: panel._alignX, alignY: panel._alignY, distX: panel._distX, distY: panel._distY, x: panel._x, y: panel._y };
    }

    // Object.assign alone cannot restore keys the dialog deleted (attachment anchors), so the object is rebuilt.
    function restoreObject(target, backup) {
        Object.keys(target).forEach(key => { delete target[key]; });
        Object.assign(target, backup);
    }

    function createPanelBackup(panel) {
        return {
            name: panel.name,
            style: Object.assign({}, panel._style),
            behavior: Object.assign({}, panel._behavior),
            geometry: snapshotGeometry(panel)
        };
    }

    function restorePanelBackup(panel, backup) {
        panel.name = backup.name;
        Object.assign(panel._style, backup.style);
        restoreObject(panel._behavior, backup.behavior);
        // Changing the attachment re-anchors geometry, so Cancel has to roll it back as well.
        panel._applyGeometry(backup.geometry);
        panel.rerender();
        getInteract()?.updateAllPanelsTransforms?.();
        save();
    }

    function slider(ctx, label, key, min, max, fallback) {
        const value = ctx.style[key] !== undefined ? ctx.style[key] : fallback;
        const unit = PERCENT_KEYS.includes(key) ? '%' : 'px';
        return createSlider({ label, min, max, value, unit, onInput: (v) => { ctx.style[key] = v; ctx.updateUI(); } });
    }

    // ==========================================
    // 4. PANEL SETTINGS: SECTIONS
    // ==========================================
    function buildMasterToggle(ctx) {
        return createSwitchRow(t('lbl_make_master') || 'Make master panel', ctx.style.isMaster, (checked) => {
            ctx.style.isMaster = checked;
            // Only one master may exist, otherwise "Import style from master" would be ambiguous.
            if (checked) ctx.ownPanels.filter(p => p.id !== ctx.panel.id).forEach(p => { p._style.isMaster = false; });
            save();
        }).row;
    }

    function animateIconOnHover(btn) {
        const iconEl = () => btn.querySelector('.pcmc-icon-mask, svg');
        if (iconEl()) iconEl().style.transition = 'transform 0.3s ease';
        btn.onmouseenter = () => {
            btn.style.backgroundColor = 'rgb(var(--neutral-600))';
            if (iconEl()) iconEl().style.transform = 'rotate(180deg)';
        };
        btn.onmouseleave = () => {
            btn.style.backgroundColor = 'rgb(var(--neutral-700))';
            if (iconEl()) iconEl().style.transform = 'rotate(0deg)';
        };
    }

    function importMasterStyle(ctx, master) {
        Object.assign(ctx.style, master._style);
        ctx.style.isMaster = false;
        save();
        ctx.updateUI();
        const rect = ctx.win.getBoundingClientRect();
        ctx.win.remove();
        showSettingsDialog(ctx.panel, rect.left, rect.top);
        window.PCMC_UI?.showToast?.(t('lbl_style_copied') || 'Style successfully copied from master panel', 'success');
    }

    function buildMasterSync(ctx) {
        const master = ctx.ownPanels.find(p => p._style.isMaster && p.id !== ctx.panel.id);
        if (!master) return null;
        const btn = el('button', {
            className: 'pcmc-btn',
            style: 'display:flex; align-items:center; gap:6px; padding:4px 10px; font-size:12px; height:28px; cursor:pointer; background:rgb(var(--neutral-700)); border:1px solid rgb(var(--neutral-600)); border-radius:4px; color:#fff;',
            html: icon('restart.svg', 'restart')
        }, [el('span', { text: t('lbl_sync') || 'Sync' })]);
        animateIconOnHover(btn);
        btn.onclick = () => importMasterStyle(ctx, master);
        return el('div', { style: `${ROW_STYLE} margin-top:5px; margin-bottom:5px;` }, [el('span', { text: t('lbl_import_master') || 'Import style from master', style: LABEL_STYLE }), btn]);
    }

    function inheritableColor(ctx, inheritKey, label, field) {
        setDimmed(field, ctx.style[inheritKey]);
        const toggle = createSwitchRow(label, ctx.style[inheritKey], (checked) => {
            ctx.style[inheritKey] = checked;
            setDimmed(field, checked);
            ctx.updateUI();
        });
        return [toggle.row, field];
    }

    function buildCustomColors(ctx) {
        const { style, updateUI } = ctx;
        const color = (label, keys, defaults) => createColorField(style, label, keys, defaults, updateUI);
        return el('div', { style: 'display:flex; flex-direction:column; gap:15px; margin-top:5px; padding-top:15px; border-top:1px solid rgb(var(--neutral-700));' }, [
            ...inheritableColor(ctx, 'inheritPanelTheme', t('lbl_inherit_panel_bg') || 'Inherit theme (panel background):',
                color(t('lbl_panel_bg') || 'Panel background:', colorKeys('panel'), { color: '#232323', opacity: 1 })),
            color(t('lbl_panel_border_color') || 'Panel border color', colorKeys('panelBorder'), { color: '#666666', opacity: 1 }),
            slider(ctx, t('lbl_panel_border_width') || 'Panel border width', 'borderWidth', 0, 10, 1),
            hr(),
            ...inheritableColor(ctx, 'inheritBtnTheme', t('lbl_inherit_btn_bg') || 'Inherit theme (button background):',
                color(t('lbl_btn_bg_color') || 'Button background color', colorKeys('btn', 'btnBgColor', 'btnBgOpacity'), { color: '#ffffff', opacity: 0 })),
            ...inheritableColor(ctx, 'inheritIconTheme', t('lbl_inherit_icon_color') || 'Inherit theme (icon color):',
                color(t('lbl_icon_color_colon') || 'Icon color:', colorKeys('icon'), { color: '#ffffff', opacity: 1 })),
            color(t('lbl_btn_border_color') || 'Button border color', colorKeys('border'), { color: '#666666', opacity: 1 })
        ]);
    }

    const STYLE_MODES = () => [
        { value: 'native-glass', label: t('lbl_style_native') || 'Default' },
        { value: 'solid-dark', label: t('lbl_style_solid') || 'Solid Dark' },
        { value: 'ghost', label: t('lbl_style_ghost') || 'Minimalist (Ghost)' },
        { value: 'custom', label: t('lbl_style_custom') || 'Custom Colors' }
    ];

    function buildStyleSection(ctx) {
        const { style } = ctx;
        const section = createAccordion(t('lbl_appearance_style') || 'Appearance (Style)', true);
        const hideBtnBg = createSwitchRow(t('lbl_hide_btn_bg') || 'Hide button background:', style.hideBtnBgInNative, (checked) => {
            style.hideBtnBgInNative = checked;
            save();
            ctx.updateUI();
        });
        const customColors = buildCustomColors(ctx);
        const applyMode = (mode) => {
            style.mode = mode;
            style.styleMode = mode;
            customColors.style.display = mode === 'custom' ? 'flex' : 'none';
            hideBtnBg.row.style.display = mode === 'native-glass' ? 'flex' : 'none';
        };
        const currentMode = style.mode || style.styleMode || 'native-glass';
        applyMode(currentMode);
        const modeSelect = createSelectRow({
            label: t('lbl_style_mode') || 'Style mode', options: STYLE_MODES(), value: currentMode,
            onChange: (mode) => { applyMode(mode); ctx.updateUI(); }
        });
        [buildMasterToggle(ctx), buildMasterSync(ctx), hr(), modeSelect, hideBtnBg.row, customColors]
            .filter(Boolean).forEach(node => section.body.appendChild(node));
        return section.details;
    }

    function buildGeometrySection(ctx) {
        const section = createAccordion(t('lbl_geometry_corners') || 'Geometry & Corners');
        section.body.append(
            slider(ctx, t('lbl_panel_radius') || 'Panel corner radius', 'panelRadius', 0, 50, 6),
            slider(ctx, t('lbl_btn_radius') || 'Button corner radius', 'btnRadius', 0, 32, 6),
            slider(ctx, t('lbl_shadow_intensity') || 'Shadow intensity', 'shadowIntensity', 0, 100, 50)
        );
        return section.details;
    }

    // Switching orientation resets the explicit width, which otherwise overrides the layout resolver.
    function applyOrientation(ctx, orientation) {
        const { panel, style } = ctx;
        style.orientation = orientation;
        if (orientation === 'horizontal') panel._width = 0;
        if (orientation === 'vertical') panel._width = (style.btnSize || 32) + (style.padding !== undefined ? style.padding : 4) * 2;
        ctx.updateUI();
        panel.emit('style-change', panel.getData());
    }

    function buildSizeSection(ctx) {
        const { style } = ctx;
        const section = createAccordion(t('lbl_grid_sizes') || 'Grid sizes');
        const orientation = createSelectRow({
            label: t('lbl_orientation') || 'Orientation:',
            options: [
                { value: 'auto', label: t('lbl_orient_auto') || 'Auto (by shape)' },
                { value: 'horizontal', label: t('lbl_orient_horizontal') || 'Horizontal' },
                { value: 'vertical', label: t('lbl_orient_vertical') || 'Vertical' }
            ],
            value: style.orientation || 'auto',
            onChange: (value) => applyOrientation(ctx, value)
        });
        const gapFallback = style.gap !== undefined ? style.gap : 4;
        section.body.append(
            orientation,
            slider(ctx, t('lbl_btn_size') || 'Button size', 'btnSize', 20, 64, 32),
            slider(ctx, t('lbl_icon_size') || 'Icon size', 'iconSize', 10, 48, 20),
            slider(ctx, t('lbl_gap') || 'Gap', 'gap', 0, 16, 4),
            slider(ctx, t('lbl_padding') || 'Padding', 'padding', 0, 32, gapFallback)
        );
        return section.details;
    }

    function buildSeparatorSection(ctx) {
        const section = createAccordion(t('lbl_separators') || 'Separators');
        section.body.append(
            slider(ctx, t('lbl_sep_length') || 'Separator length (%)', 'sepLength', 10, 100, 80),
            slider(ctx, t('lbl_sep_thickness') || 'Separator thickness', 'sepThickness', 1, 10, 2),
            createColorField(ctx.style, t('lbl_sep_color') || 'Separator color', colorKeys('sep'), { color: '#808080', opacity: 0.5 }, ctx.updateUI)
        );
        return section.details;
    }

    function buildAttachOptions(ctx) {
        const interact = getInteract();
        const options = [
            { value: 'none', label: t('lbl_attach_none') || 'None' },
            { value: 'left', label: t('lbl_attach_left') || 'Left Sidebar' },
            { value: 'right', label: t('lbl_attach_right') || 'Right Sidebar' }
        ];
        // A panel that (indirectly) follows this one cannot become its parent: the chain would loop.
        const canParent = (p) => p.id !== ctx.panel.id && !interact?.wouldCreateCycle?.(ctx.panel.id, p.id);
        ctx.ownPanels.filter(canParent).forEach(p => {
            options.push({ value: `panel:${p.id}`, label: `${t('lbl_to_panel') || 'To panel'}: ${panelDisplayName(p)}` });
        });
        return options;
    }

    function changeAttachment(ctx, value) {
        const interact = getInteract();
        if (interact?.attachPanel) {
            interact.attachPanel(ctx.panel, value);
        } else {
            ctx.behavior.attachSidebar = value;
            console.warn('[CustomToolbars] _PCMC_Core is older than this mod: attachment anchors were not updated.');
        }
        save();
    }

    function buildBehaviorSection(ctx) {
        const { behavior } = ctx;
        const section = createAccordion(t('lbl_behavior') || 'Behavior');
        const attach = createSelectRow({
            label: t('lbl_attach_to') || 'Attach to',
            options: buildAttachOptions(ctx),
            value: behavior.attachSidebar || 'none',
            onChange: (value) => changeAttachment(ctx, value)
        });
        const autoClose = createSwitchRow(t('lbl_auto_close_groups') || 'Auto-close groups on click', behavior.autoCloseGroups !== false, (checked) => {
            behavior.autoCloseGroups = checked;
            save();
            ctx.updateUI();
        });
        section.body.append(attach, autoClose.row);
        return section.details;
    }

    // ==========================================
    // 5. PANEL SETTINGS DIALOG
    // ==========================================
    const SETTINGS_WIDTH = 450;
    const SETTINGS_SECTIONS = [buildStyleSection, buildGeometrySection, buildSizeSection, buildSeparatorSection, buildBehaviorSection];

    function createSettingsContext(panel, win) {
        return {
            panel,
            win,
            style: panel._style,
            behavior: panel._behavior,
            ownPanels: window.PCMC_UI.Toolbars.listPanels({ owner: OWNER }),
            updateUI: () => { panel.update(); panel.rerender(); }
        };
    }

    /**
     * Opens the panel settings window; changes apply live, Cancel/close restores the state at opening.
     * @param {object} panel PanelInstance.
     * @param {number} [restoreX] Window position when reopened (e.g. after importing master style).
     * @param {number} [restoreY]
     */
    function showSettingsDialog(panel, restoreX, restoreY) {
        if (!panel) return;
        const backup = createPanelBackup(panel);
        const hasPos = restoreX !== undefined;
        let dialog = null;
        const revert = () => {
            restorePanelBackup(panel, backup);
            dialog.win.remove();
        };
        dialog = createDialogWindow({
            width: SETTINGS_WIDTH,
            left: hasPos ? `${restoreX}px` : `${(window.innerWidth - SETTINGS_WIDTH) / 2}px`,
            top: hasPos ? `${restoreY}px` : '10vh',
            title: `${t('lbl_panel_settings') || 'Panel Settings'} (${panelDisplayName(panel)})`,
            onClose: revert,
            gap: 8
        });
        const ctx = createSettingsContext(panel, dialog.win);
        SETTINGS_SECTIONS.forEach(build => dialog.content.appendChild(build(ctx)));
        footerButtons(dialog.footer, revert, () => { save(); dialog.win.remove(); });
        showDialogWindow(dialog.win);
    }

    // ==========================================
    // 6. BUTTON SETTINGS: FIELDS
    // ==========================================
    function labelledField(label, control) {
        return el('div', { style: 'display:flex; flex-direction:column; gap:5px; font-size:13px;' }, [
            el('label', { text: `${label}:`, style: LABEL_STYLE }),
            control
        ]);
    }

    function textInput(value) {
        const input = el('input', { className: 'pcmc-input', style: 'padding:6px; font-size:12px;' });
        input.type = 'text';
        input.value = value || '';
        return input;
    }

    const isCommandItem = (item) => item.type === 'command' || !item.type;
    const findDropdownGroup = (panel, itemId) =>
        panel._items.find(b => b.type === 'group' && b.children?.some(child => child.id === itemId)) || null;

    function dropdownGroupLabel(group) {
        const children = group.children || [];
        if (children.length === 0) return `${t('lbl_group') || 'Group'} [${t('lbl_none') || 'empty'}]`;
        const first = children[0].text || children[0].command || '';
        return `${t('lbl_group') || 'Group'} (${first}... [${children.length}])`;
    }

    function buildDropdownGroupSelect(panel, currentGroup) {
        const options = [{ value: '', label: t('lbl_none') || 'None' }];
        panel._items.filter(item => item.type === 'group').forEach(group => {
            options.push({ value: group.id, label: dropdownGroupLabel(group) });
        });
        const select = buildSelect(options, currentGroup ? currentGroup.id : '');
        convertSelectLater(select);
        return select;
    }

    function listVisualGroups(panel) {
        const seen = new Map();
        panel._items.forEach(b => {
            if (b.groupId && !seen.has(b.groupId)) seen.set(b.groupId, b.groupName || b.groupId);
        });
        return Array.from(seen, ([id, name]) => ({ value: id, label: name }));
    }

    const NEW_GROUP = 'new_group';

    function buildVisualGroupSelect(panel, item) {
        const options = [{ value: '', label: t('lbl_none') || 'None' }, ...listVisualGroups(panel), { value: NEW_GROUP, label: t('lbl_new_group') || '+ New Group...' }];
        const select = buildSelect(options, item.groupId || '');
        convertSelectLater(select);
        return select;
    }

    // ==========================================
    // 7. BUTTON SETTINGS: VISUAL GROUP STYLING
    // ==========================================
    function copyGroupStyle(target, source) {
        target.groupBg = source.groupBg;
        target.groupBgOpacity = source.groupBgOpacity;
        target.groupBlur = source.groupBlur;
    }

    function pickerValues(item) {
        const isGlass = item.groupBlur !== undefined && item.groupBlur > 0;
        return { color: item.groupBg || GROUP_DEFAULTS.groupBg, opacity: item.groupBgOpacity !== undefined ? item.groupBgOpacity : GROUP_DEFAULTS.groupBgOpacity, isGlass, blur: isGlass ? item.groupBlur : 10 };
    }

    // Every item of a visual group shares one background, so a change is propagated to all of them.
    function createGroupPicker(panel, item) {
        if (!window.PCMC_UI?.createColorPicker) return null;
        const values = pickerValues(item);
        return window.PCMC_UI.createColorPicker(Object.assign({ label: t('lbl_group_styling') || 'Background styling:', hasGlass: true }, values, {
            onChange: (opt) => {
                item.groupBg = opt.color;
                item.groupBgOpacity = opt.isGlass ? opt.opacity : 1.0;
                item.groupBlur = opt.isGlass ? opt.blur : 0;
                if (item.groupId) panel._items.filter(b => b.groupId === item.groupId).forEach(b => copyGroupStyle(b, item));
                panel.rerender();
            }
        }));
    }

    function showGroupPicker(state, visible) {
        state.pickerBox.style.display = visible ? 'block' : 'none';
        if (visible) state.picker?.updateValues?.(pickerValues(state.item));
    }

    function createNewVisualGroup(state, select) {
        window.PCMC_UI?.showPrompt?.(t('lbl_enter_group_name') || 'Enter group name:', '', (name) => {
            if (!name) {
                select.value = state.item.groupId || '';
                return;
            }
            const id = newId('group_');
            const option = el('option', { text: name });
            option.value = id;
            select.insertBefore(option, select.querySelector(`option[value="${NEW_GROUP}"]`));
            select.value = id;
            Object.assign(state.item, { groupId: id, groupName: name }, GROUP_DEFAULTS);
            showGroupPicker(state, true);
            state.panel.rerender();
        });
    }

    function joinVisualGroup(state, groupId) {
        const { item, panel } = state;
        item.groupId = groupId;
        const member = panel._items.find(b => b.groupId === groupId && b.id !== item.id);
        if (member) {
            item.groupName = member.groupName;
            copyGroupStyle(item, member);
        } else {
            Object.assign(item, GROUP_DEFAULTS);
        }
        showGroupPicker(state, true);
        panel.rerender();
    }

    function leaveVisualGroup(state) {
        GROUP_FIELDS.forEach(key => { state.item[key] = undefined; });
        showGroupPicker(state, false);
        state.panel.rerender();
    }

    function onVisualGroupChange(state, select) {
        const value = select.value;
        if (value === NEW_GROUP) createNewVisualGroup(state, select);
        else if (value === '') leaveVisualGroup(state);
        else joinVisualGroup(state, value);
    }

    // ==========================================
    // 8. BUTTON SETTINGS: SAVE
    // ==========================================
    function detachItem(panel, item, currentGroup) {
        const source = currentGroup ? currentGroup.children : panel._items;
        const index = source.findIndex(b => b.id === item.id);
        return index === -1 ? null : source.splice(index, 1)[0];
    }

    // Leaving a dropdown group puts the item right after that group, so it stays where the user saw it.
    function insertItem(panel, moved, targetGroupId, previousGroup) {
        if (targetGroupId) {
            panel._items.find(b => b.id === targetGroupId)?.children?.push(moved);
            return;
        }
        const groupIndex = previousGroup ? panel._items.findIndex(b => b.id === previousGroup.id) : -1;
        if (groupIndex === -1) panel._items.push(moved);
        else panel._items.splice(groupIndex + 1, 0, moved);
    }

    function moveBetweenDropdownGroups(panel, item, currentGroup, targetGroupId) {
        if (targetGroupId === (currentGroup ? currentGroup.id : '')) return;
        const moved = detachItem(panel, item, currentGroup);
        if (!moved) return;
        // Dropdown members are rendered inside a flyout, where visual-group backgrounds do not apply.
        GROUP_FIELDS.forEach(key => { moved[key] = undefined; });
        insertItem(panel, moved, targetGroupId, currentGroup);
    }

    function stopInputKeys(input) {
        // Plasticity hotkeys would fire while typing label text otherwise.
        ['keydown', 'keyup', 'keypress'].forEach(type => input.addEventListener(type, e => e.stopPropagation()));
    }

    function isTextOnlyItems(items) {
        const engineCheck = window.PCMC_UI?.Toolbars?.isTextOnlyPanel;
        if (typeof engineCheck === 'function') return engineCheck(items);
        return Array.isArray(items) && items.length > 0 && items.every(b => b && b.type === 'label');
    }

    /**
     * Whether a label is bound to panel collapse/expand and must remain clickable.
     * @param {object} panel
     * @param {object} item
     * @param {string} [targetGroupId] Current selection in the dropdown group select.
     * @returns {boolean}
     */
    function isLabelCollapseLocked(panel, item, targetGroupId) {
        if (!panel || !item) return false;
        if (panel._behavior?.isCollapsed && item.id === panel._behavior?.collapsedBy) return true;
        if (targetGroupId) return false;
        const engineCheck = window.PCMC_UI?.Toolbars?.isEdgeLabel;
        if (typeof engineCheck === 'function') return engineCheck(panel._items, item);
        if (isTextOnlyItems(panel._items)) return false;
        const items = panel._items || [];
        const idx = items.findIndex(b => b && b.id === item.id);
        return idx === 0 || (idx !== -1 && idx === items.length - 1);
    }

    function createLabelCommandRow(fields) {
        fields.command.style.flexGrow = '1';
        fields.command.style.minWidth = '0';
        const pickBtn = iconButton('pcmc-btn pcmc-btn-secondary', icon('plus.svg', 'plus'), t('lbl_pick_command') || 'Pick command', () => {
            openCommandPicker(t('lbl_pick_command') || 'Pick command', ({ commandId, presetName }) => {
                fields.command.value = commandId || '';
                fields.preset.value = presetName || '';
            });
        });
        const clearBtn = iconButton('pcmc-icon-btn', icon('cross.svg', 'cross'), t('lbl_clear_command') || 'Clear command', () => {
            fields.command.value = '';
            fields.preset.value = '';
        });
        const btnStyle = 'width:28px; height:28px; padding:0; display:flex; align-items:center; justify-content:center; flex-shrink:0;';
        pickBtn.style.cssText = btnStyle;
        clearBtn.style.cssText = btnStyle;
        return el('div', { style: 'display:flex; align-items:center; gap:6px;' }, [fields.command, pickBtn, clearBtn]);
    }

    function appendLabelControls(container, state, fields) {
        const defaultClickable = state.currentGroup ? true : !isTextOnlyItems(state.panel._items);
        let userClickable = state.item.clickable !== undefined ? state.item.clickable : defaultClickable;
        const toggle = createSwitchRow(t('lbl_label_clickable') || 'Clickable', userClickable, (checked) => {
            userClickable = checked;
            sync();
        });
        const switchLabel = toggle.row.querySelector('label');
        const edgeNote = el('div', {
            text: t('lbl_label_edge_collapse_note') || 'Locked: edge label is used to collapse/expand the panel',
            style: 'font-size:11px; color:rgb(var(--neutral-400)); margin-top:-4px; display:none;'
        });
        const commandBox = el('div', { style: 'display:flex; flex-direction:column; gap:10px;' }, [
            labelledField(t('lbl_command') || 'Command', createLabelCommandRow(fields)),
            labelledField(t('lbl_preset') || 'Preset', fields.preset)
        ]);
        const isLocked = () => isLabelCollapseLocked(state.panel, state.item, state.dropdownSelect ? state.dropdownSelect.value : (state.currentGroup?.id || ''));
        const sync = () => {
            const locked = isLocked();
            toggle.cb.checked = locked ? true : userClickable;
            toggle.cb.disabled = locked;
            if (switchLabel) setDimmed(switchLabel, locked);
            edgeNote.style.display = locked ? 'block' : 'none';
            commandBox.style.display = !locked && userClickable ? 'flex' : 'none';
        };
        if (state.dropdownSelect) state.dropdownSelect.onchange = sync;
        container.append(toggle.row, edgeNote, commandBox);
        state.labelState = { isLocked, getUserClickable: () => userClickable, sync };
        sync();
    }

    function applyButtonFields(item, fields, state) {
        if (isCommandItem(item)) {
            item.command = fields.command ? fields.command.value : item.command;
            item.preset = fields.preset?.value || undefined;
            return;
        }
        if (item.type !== 'label') return;
        item.text = fields.text ? fields.text.value : item.text;
        if (!state?.labelState || state.labelState.isLocked()) return;
        item.clickable = state.labelState.getUserClickable();
        const cmdVal = fields.command?.value.trim() || '';
        const presetVal = fields.preset?.value.trim() || '';
        item.command = cmdVal || undefined;
        item.preset = cmdVal && presetVal ? presetVal : undefined;
    }

    function buildButtonFields(item) {
        if (isCommandItem(item)) return { command: textInput(item.command), preset: textInput(item.preset) };
        if (item.type === 'label') {
            const text = textInput(item.text);
            const command = textInput(item.command);
            const preset = textInput(item.preset);
            [text, command, preset].forEach(stopInputKeys);
            return { text, command, preset };
        }
        return {};
    }

    function appendButtonFields(content, fields, item) {
        if (isCommandItem(item)) {
            if (fields.command) content.appendChild(labelledField(t('lbl_command') || 'Command', fields.command));
            if (fields.preset) content.appendChild(labelledField(t('lbl_preset') || 'Preset', fields.preset));
            return;
        }
        if (fields.text) content.appendChild(labelledField(t('lbl_text') || 'Text', fields.text));
    }

    const canJoinDropdown = (item) => !['group', 'separator', 'spacer'].includes(item.type);

    function appendGroupControls(content, state) {
        if (canJoinDropdown(state.item)) {
            state.dropdownSelect = buildDropdownGroupSelect(state.panel, state.currentGroup);
            content.appendChild(labelledField(t('lbl_group') || 'Group', state.dropdownSelect));
        }
        const visualSelect = buildVisualGroupSelect(state.panel, state.item);
        visualSelect.onchange = () => onVisualGroupChange(state, visualSelect);
        content.appendChild(labelledField(t('lbl_visual_group') || 'Visual Group', visualSelect));
        state.pickerBox = el('div', { style: 'margin-top:5px; padding-top:10px; border-top:1px solid rgb(var(--neutral-700));' });
        state.picker = createGroupPicker(state.panel, state.item);
        if (state.picker) state.pickerBox.appendChild(state.picker);
        state.pickerBox.style.display = state.item.groupId ? 'block' : 'none';
        content.appendChild(state.pickerBox);
    }

    function saveButtonSettings(state, fields, win) {
        const { panel, item } = state;
        applyButtonFields(item, fields, state);
        if (state.dropdownSelect) moveBetweenDropdownGroups(panel, item, state.currentGroup, state.dropdownSelect.value);
        panel.rerender();
        save();
        document.getElementById('pcmc-group-flyout')?.remove();
        win.remove();
    }

    // ==========================================
    // 9. BUTTON SETTINGS & LABEL CREATION DIALOGS
    // ==========================================
    const BUTTON_SETTINGS_WIDTH = 380;
    const CREATE_LABEL_WIDTH = 320;

    /**
     * Opens the settings window of one panel item; group changes preview live and Cancel restores all items.
     * @param {object} item Panel item.
     * @param {object} panel PanelInstance.
     */
    function showButtonSettingsDialog(item, panel) {
        if (!item || !panel) return;
        const backupItems = JSON.parse(JSON.stringify(panel._items));
        let dialog = null;
        const revert = () => {
            panel.setItems(backupItems);
            save();
            dialog.win.remove();
        };
        dialog = createDialogWindow({
            width: BUTTON_SETTINGS_WIDTH,
            left: `${(window.innerWidth - BUTTON_SETTINGS_WIDTH) / 2}px`,
            top: '15vh',
            title: t('lbl_button_settings') || 'Button Settings',
            onClose: revert,
            gap: 12
        });
        const fields = buildButtonFields(item);
        const state = { panel, item, currentGroup: findDropdownGroup(panel, item.id), dropdownSelect: null, pickerBox: null, picker: null, labelState: null };
        appendButtonFields(dialog.content, fields, item);
        const labelBox = item.type === 'label' ? el('div', { style: 'display:flex; flex-direction:column; gap:10px;' }) : null;
        if (labelBox) dialog.content.appendChild(labelBox);
        appendGroupControls(dialog.content, state);
        if (labelBox) appendLabelControls(labelBox, state, fields);
        footerButtons(dialog.footer, revert, () => saveButtonSettings(state, fields, dialog.win));
        showDialogWindow(dialog.win);
    }

    /**
     * Opens the creation dialog for a new text label with an initial clickable toggle.
     * @param {object} panel PanelInstance.
     * @param {Function} onCreate Called with (text, clickable).
     */
    function showCreateLabelDialog(panel, onCreate) {
        if (!panel || typeof onCreate !== 'function') return;
        const items = panel._items || [];
        let clickable = items.length > 0 && !isTextOnlyItems(items);
        let dialog = null;
        const close = () => dialog?.win.remove();
        dialog = createDialogWindow({
            width: CREATE_LABEL_WIDTH,
            left: `${(window.innerWidth - CREATE_LABEL_WIDTH) / 2}px`,
            top: '25vh',
            title: t('lbl_add_label') || 'Add text label',
            onClose: close,
            gap: 12
        });
        const input = textInput(t('lbl_text') || 'Text');
        stopInputKeys(input);
        const submit = () => {
            const text = input.value.trim();
            if (!text) return;
            close();
            onCreate(text, clickable);
        };
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') submit();
            else if (e.key === 'Escape') close();
        });
        const toggle = createSwitchRow(t('lbl_label_clickable') || 'Clickable', clickable, (checked) => { clickable = checked; });
        dialog.content.append(labelledField(t('lbl_text') || 'Text', input), toggle.row);
        footerButtons(dialog.footer, close, submit);
        showDialogWindow(dialog.win);
        setTimeout(() => { input.focus(); input.select(); }, 30);
    }

    Object.assign(CT, { openPickerForNewButton, showSettingsDialog, showButtonSettingsDialog, showCreateLabelDialog });
})();
