// #lib/ct_manager.js
// Custom Toolbars: Panels Manager, Floating Edit Bar & Panel Operations
;(function() {
    'use strict';
    const CT = window.PCMC_CT = window.PCMC_CT || {};
    const { t, icon, el, iconButton, newId, panelDisplayName, ICONS } = CT.ui;

    const OWNER = 'custom_toolbars';
    const MANAGER_PANE_ID = 'pcmc-custom-panels-manager-pane';
    const DUPLICATE_OFFSET_PX = 20;

    const save = () => CT.savePanelsToStorage();
    const isOwnPanel = (panel) => !panel.owner || panel.owner === OWNER;

    // Panels of other mods are persisted by their owners, which listen to 'style-change'.
    function persistPanel(panel) {
        if (isOwnPanel(panel)) save();
        else panel.emit('style-change', panel.getData());
    }

    function refreshManagerPane() {
        const pane = document.getElementById(MANAGER_PANE_ID);
        if (pane) buildPanelsManager(pane);
    }

    // ==========================================
    // 1. FLOATING EDIT BAR
    // ==========================================
    function addItem(panel, item) {
        panel._items.push(Object.assign({ id: newId() }, item));
        panel.rerender();
        save();
    }

    function promptLabel(panel) {
        if (typeof CT.showCreateLabelDialog === 'function') {
            CT.showCreateLabelDialog(panel, (text, clickable) => {
                addItem(panel, { type: 'label', text, clickable });
            });
            return;
        }
        if (!window.PCMC_UI?.showPrompt) return;
        window.PCMC_UI.showPrompt(t('lbl_enter_label_text') || 'Enter label text:', t('lbl_text') || 'Text', (text) => {
            if (text !== null && text.trim() !== '') addItem(panel, { type: 'label', text: text.trim() });
        });
    }

    function cancelEdit(panel) {
        if (panel._backupButtons) {
            panel.setItems(panel._backupButtons);
            delete panel._backupButtons;
            save();
        }
        togglePanelEditMode(panel, false);
    }

    function finishEdit(panel) {
        delete panel._backupButtons;
        togglePanelEditMode(panel, false);
    }

    function createDragHandle(panel) {
        const handle = el('div', {
            className: 'custom-toolbar-drag-handle',
            html: ICONS.grip,
            title: t('lbl_drag_tip') || 'Drag this area to move the panel',
            style: 'width:32px; height:32px; cursor:grab; display:flex; align-items:center; justify-content:center; opacity:0.5; color:white; user-select:none;'
        });
        handle.onmousedown = (e) => {
            e.preventDefault();
            panel.element?._startDrag?.(e);
        };
        return handle;
    }

    const floatingDivider = () => el('div', { style: 'width:1px; height:20px; background:rgba(255,255,255,0.15); margin:0 4px; align-self:center;' });

    function createFloatingButtons(panel) {
        const btn = (iconFile, iconKey, title, onClick, primary) =>
            iconButton(`custom-toolbar-floating-btn${primary ? ' primary' : ''}`, icon(iconFile, iconKey), title, onClick);
        return [
            createDragHandle(panel),
            btn('plus.svg', 'plus', t('lbl_add_command') || 'Add Command', () => CT.openPickerForNewButton?.(panel), true),
            btn('code-brackets.svg', 'spacer', t('lbl_spacer_tip') || 'Invisible spacer cell', () => addItem(panel, { type: 'spacer', command: '' })),
            btn('Slim_separator.svg', 'separator', t('lbl_separator_tip') || 'Thin separator line', () => addItem(panel, { type: 'separator', command: '' })),
            btn('text-field.svg', 'text', t('lbl_add_label') || 'Add text label', () => promptLabel(panel)),
            btn('folder.svg', 'folder', t('lbl_add_group') || 'Add dropdown group', () => addItem(panel, { type: 'group', children: [] })),
            floatingDivider(),
            btn('gear.svg', 'gear', t('lbl_settings') || 'Settings', () => CT.showSettingsDialog?.(panel)),
            floatingDivider(),
            btn('cross.svg', 'cross', t('lbl_cancel') || 'Cancel', () => cancelEdit(panel)),
            btn('check.svg', 'check', t('lbl_done') || 'Done', () => finishEdit(panel), true)
        ];
    }

    // The bar sits above the panel, or below it when the panel touches the top edge.
    function positionFloatingBar(bar, panelEl) {
        const rect = panelEl.getBoundingClientRect();
        bar.style.left = `${rect.left + rect.width / 2}px`;
        const below = rect.top < 60;
        bar.style.top = below ? `${rect.bottom + 8}px` : 'auto';
        bar.style.bottom = below ? 'auto' : `${window.innerHeight - rect.top + 8}px`;
    }

    /**
     * Shows the floating edit bar above a panel and keeps it attached while the panel moves.
     * @param {object} panel PanelInstance.
     */
    function showFloatingBar(panel) {
        if (!panel?.element) return;
        const barId = `floating-bar-${panel.id}`;
        if (!document.getElementById(barId)) {
            const bar = el('div', { className: 'custom-toolbar-floating-bar' }, createFloatingButtons(panel));
            bar.id = barId;
            document.body.appendChild(bar);
        }
        const update = () => {
            const bar = document.getElementById(barId);
            if (bar && panel.element) positionFloatingBar(bar, panel.element);
        };
        requestAnimationFrame(update);
        panel.element._updateFloatingPos = update;
    }

    /**
     * Removes the floating edit bar of a panel.
     * @param {object} panel PanelInstance.
     */
    function hideFloatingBar(panel) {
        if (!panel) return;
        document.getElementById(`floating-bar-${panel.id}`)?.remove();
        if (panel.element) delete panel.element._updateFloatingPos;
    }

    /**
     * Switches edit mode; entering it snapshots items so Cancel can restore them.
     * @param {object} panel PanelInstance.
     * @param {boolean} [forceState]
     */
    function togglePanelEditMode(panel, forceState) {
        if (!panel) return;
        const isEditing = panel._behavior.isEditing;
        const nextState = forceState !== undefined ? forceState : !isEditing;
        if (nextState && !isEditing) panel._backupButtons = JSON.parse(JSON.stringify(panel._items));
        panel.setEditing(nextState);
        if (nextState) showFloatingBar(panel);
        else hideFloatingBar(panel);
        save();
        refreshManagerPane();
    }

    // ==========================================
    // 2. PANEL OPERATIONS
    // ==========================================
    function resolveItemType(item) {
        if (item.type) return item.type;
        if (item.command === 'spacer' || item.isSpacer) return 'spacer';
        if (item.command === 'separator' || item.isSeparator) return 'separator';
        return item.children ? 'group' : 'command';
    }

    /**
     * Counts commands, labels and groups (recursively), skipping spacers and separators.
     * @param {object[]} items
     * @returns {number}
     */
    function countActualButtons(items) {
        return (items || []).reduce((count, item) => {
            const type = resolveItemType(item);
            if (type === 'group') return count + 1 + countActualButtons(item.children);
            return type === 'command' || type === 'label' ? count + 1 : count;
        }, 0);
    }

    const DEFAULT_STYLE = { mode: 'native-glass', btnSize: 32, iconSize: 20, gap: 4, padding: 4, btnRadius: 6, panelRadius: 6 };

    /**
     * Creates an empty panel in the middle of the screen and opens it in edit mode.
     * @returns {object|null} PanelInstance.
     */
    function createNewPanel() {
        const id = Date.now().toString();
        const panel = window.PCMC_UI.Toolbars.createPanel({
            id,
            owner: OWNER,
            name: `Panel ${id.substring(id.length - 4)}`,
            x: Math.round(window.innerWidth / 2 - 80),
            y: Math.round(window.innerHeight / 2 - 40),
            width: 160,
            items: [],
            style: Object.assign({}, DEFAULT_STYLE),
            behavior: { isEditing: true, isLocked: false, isHidden: false, attachSidebar: 'none', autoCloseGroups: true }
        });
        if (!panel) return null;
        CT.bindPanelEvents(panel);
        togglePanelEditMode(panel, true);
        save();
        return panel;
    }

    function cloneItemsWithNewIds(items) {
        return JSON.parse(JSON.stringify(items || [])).map(function regenerate(item) {
            item.id = newId();
            if (item.type === 'group' && item.children) item.children = item.children.map(regenerate);
            return item;
        });
    }

    // Position lives in alignX/distX, so the offset direction depends on which edge the panel is anchored to.
    function shiftedGeometry(data) {
        const shift = (align, end, dist) => (align === end ? dist - DUPLICATE_OFFSET_PX : dist + DUPLICATE_OFFSET_PX);
        return {
            alignX: data.alignX,
            alignY: data.alignY,
            distX: shift(data.alignX, 'right', data.distX ?? data.x ?? 100),
            distY: shift(data.alignY, 'bottom', data.distY ?? data.y ?? 100)
        };
    }

    /**
     * Copies a panel next to the original; the copy is unattached and never a master panel.
     * @param {object} original PanelInstance.
     * @returns {object|null}
     */
    function duplicatePanel(original) {
        if (!original) return null;
        const data = original.getData();
        const style = Object.assign({}, original._style);
        delete style.isMaster;
        const copy = window.PCMC_UI.Toolbars.createPanel(Object.assign(shiftedGeometry(data), {
            id: newId(),
            owner: OWNER,
            name: `${data.name || 'Panel'} (Copy)`,
            width: data.width || 160,
            items: cloneItemsWithNewIds(original._items),
            style,
            behavior: { isEditing: false, isLocked: false, isHidden: false, attachSidebar: 'none', autoCloseGroups: data.behavior?.autoCloseGroups !== false }
        }));
        if (!copy) return null;
        CT.bindPanelEvents(copy);
        save();
        return copy;
    }

    function deletePanel(panel) {
        hideFloatingBar(panel);
        // The engine detaches child panels first, so they stay where they are.
        window.PCMC_UI.Toolbars.destroyPanel(panel.id);
        save();
        refreshManagerPane();
    }

    function confirmDeletePanel(panel) {
        if (!window.PCMC_UI?.showDialog) return;
        window.PCMC_UI.showDialog(t('lbl_delete_confirm_title'), `${t('lbl_delete_confirm_msg')} ${panelDisplayName(panel)}?`, [
            { label: t('lbl_yes_delete'), primary: true, danger: true, action: () => deletePanel(panel) },
            { label: t('lbl_cancel') }
        ]);
    }

    // ==========================================
    // 3. MANAGER PANE
    // ==========================================
    const SQUARE_BTN_STYLE = 'display:flex; align-items:center; justify-content:center; width:28px; height:28px; padding:0;';
    const ROW_STYLE = 'display:flex; justify-content:space-between; align-items:center; background:rgb(var(--neutral-800-rgb, var(--neutral-800)) / var(--pcmc-neutral-800-opacity, 1)); backdrop-filter:blur(var(--pcmc-neutral-800-blur, 0px)); -webkit-backdrop-filter:blur(var(--pcmc-neutral-800-blur, 0px)); padding:10px; border-radius:6px; border:1px solid rgb(var(--neutral-700-rgb, var(--neutral-700)) / var(--pcmc-neutral-700-opacity, 1));';

    function buildManagerHeader(container) {
        const refreshBtn = iconButton('pcmc-btn pcmc-btn-secondary', icon('restart.svg', 'restart'), t('lbl_cleanup') || 'Cleanup', () => {
            cleanupDeadButtonsGlobally();
            buildPanelsManager(container);
        });
        const addBtn = iconButton('pcmc-btn pcmc-btn-primary', icon('plus.svg', 'plus'), t('lbl_create_panel') || 'Create Panel', () => {
            createNewPanel();
            buildPanelsManager(container);
        });
        [refreshBtn, addBtn].forEach(btn => { btn.style.cssText = SQUARE_BTN_STYLE; });
        return el('div', { style: 'display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;' }, [
            el('div', { style: 'font-weight:bold; font-size:14px;', text: t('lbl_manage_panels') || 'Manage Panels' }),
            el('div', { style: 'display:flex; gap:10px; align-items:center;' }, [refreshBtn, addBtn])
        ]);
    }

    function stopKeys(input) {
        if (!input) return;
        // Plasticity hotkeys would fire while typing a panel or preset name otherwise.
        ['keydown', 'keyup', 'keypress'].forEach(type => input.addEventListener(type, e => e.stopPropagation()));
    }

    // ==========================================
    // 2.5 VISIBILITY PRESETS
    // ==========================================
    const tf = (key, vars = {}) => Object.entries(vars).reduce(
        (str, [k, v]) => str.replace(`{${k}}`, String(v)),
        t(key) || ''
    );
    const toast = (msg, type = 'info') => { if (msg) window.PCMC_UI?.showToast?.(msg, type); };
    const listAllPanels = () => (window.PCMC_UI?.Toolbars ? window.PCMC_UI.Toolbars.listPanels() : []);
    const presetLabel = (p) => (p.id === CT.presets?.DEFAULT_PRESET_ID ? (t('lbl_preset_default') || 'Default') : p.name);

    function openDialog(title, lines, buttons, contentNode = null) {
        if (!window.PCMC_UI?.showDialog) return null;
        const cleanLines = (lines || []).filter(Boolean);
        window.PCMC_UI.showDialog(title, cleanLines.join('\n\n'), buttons);
        const overlay = document.body.lastElementChild;
        stopKeys(overlay);
        const p = overlay && overlay.querySelector('p');
        if (!p) return overlay;
        p.style.whiteSpace = 'pre-line';
        if (contentNode) {
            if (!cleanLines.length) p.style.display = 'none';
            p.insertAdjacentElement('afterend', contentNode);
        }
        return overlay;
    }

    function loadPresetsStore() {
        return CT.presets ? CT.presets.loadStore(CT.api?.storage, listAllPanels()) : null;
    }

    function persistPresetsStore(store) {
        if (!CT.presets || !CT.presets.saveStore(CT.api?.storage, store)) {
            toast(t('lbl_preset_err_save') || 'Failed to save panel presets.', 'error');
            return false;
        }
        CT.syncPresetCommands?.();
        return true;
    }

    /** Returns a copy of all saved visibility presets. */
    function listPresets() {
        const store = loadPresetsStore();
        return store ? store.presets.map((p) => Object.assign({}, p, { panels: [...p.panels] })) : [];
    }

    /** Returns the active visibility preset ID. */
    function getActivePresetId() {
        const store = loadPresetsStore();
        return store ? store.activePresetId : null;
    }

    /** Applies a visibility preset live to all panels (custom and mod panels) without restarting Plasticity. */
    function applyPreset(idOrName, { silent = false } = {}) {
        const store = loadPresetsStore();
        if (!store || !CT.presets) return false;
        const preset = CT.presets.findPreset(store, idOrName);
        if (!preset) return false;

        const panels = listAllPanels();
        const visibility = CT.presets.resolvePanelVisibility(preset, panels.map((p) => p.id));
        let touchedOwn = false;

        panels.forEach((panel) => {
            if (!panel || !panel.id || !panel._behavior) return;
            const shouldHide = !visibility[panel.id];
            if (shouldHide && panel._behavior.isEditing) {
                hideFloatingBar(panel);
                panel.setEditing(false);
            }
            if (panel._behavior.isHidden === shouldHide) return;
            panel._behavior.isHidden = shouldHide;
            panel.update();
            if (isOwnPanel(panel)) touchedOwn = true;
            else panel.emit('style-change', panel.getData());
        });

        if (touchedOwn) save();
        persistPresetsStore(CT.presets.setActivePreset(store, preset.id));
        refreshManagerPane();
        if (!silent) toast(tf('lbl_preset_msg_applied', { name: presetLabel(preset) }), 'info');
        return true;
    }

    /** Switches to the next visibility preset in cyclic order. */
    function cyclePreset(opts = {}) {
        const store = loadPresetsStore();
        if (!store || !CT.presets) return false;
        const next = CT.presets.nextPreset(store, store.activePresetId);
        return next ? applyPreset(next.id, opts) : false;
    }

    function promptPresetDialog({ title, initialName = '', showMode = false, defaultStrict = true, submitLabel, onSubmit }) {
        const nameInput = el('input', { className: 'ct-preset-input' });
        nameInput.type = 'text';
        nameInput.value = initialName;
        nameInput.placeholder = t('lbl_preset_name_placeholder') || 'e.g. Training';
        nameInput.maxLength = 64;
        stopKeys(nameInput);

        const strictCb = showMode ? el('input') : null;
        if (strictCb) {
            strictCb.type = 'checkbox';
            strictCb.checked = defaultStrict;
            stopKeys(strictCb);
        }

        const fields = [nameInput];
        if (strictCb) {
            fields.push(
                el('label', { className: 'ct-preset-check' }, [strictCb, el('span', { text: t('lbl_preset_strict_mode') || 'Strict mode (only currently visible panels)' })]),
                el('div', { className: 'ct-preset-hint', text: t('lbl_preset_strict_hint') || 'Newly created panels will stay hidden when this preset is applied.' })
            );
        }

        let overlay = null;
        const submit = () => onSubmit({ name: nameInput.value, mode: strictCb && !strictCb.checked ? 'blacklist' : 'whitelist' });
        nameInput.addEventListener('keydown', (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
                e.preventDefault();
                overlay?.querySelector('.pcmc-btn-primary')?.click();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                const cancel = overlay?.querySelector('.pcmc-btn:not(.pcmc-btn-primary)');
                if (cancel) cancel.click();
                else overlay?.remove();
            }
        });

        overlay = openDialog(
            title,
            [],
            [{ label: t('lbl_cancel') || 'Cancel' }, { label: submitLabel, primary: true, action: submit }],
            el('div', { className: 'ct-preset-dialog' }, fields)
        );
        setTimeout(() => { nameInput.focus(); nameInput.select(); }, 20);
    }

    function buildPresetBar(container) {
        const apiP = CT.presets;
        const store = loadPresetsStore();
        if (!apiP || !store) return null;

        const panels = listAllPanels();
        const active = store.presets.find((p) => p.id === store.activePresetId) || store.presets[0];
        const isDefault = active.id === apiP.DEFAULT_PRESET_ID;
        const dirty = !apiP.isVisibilityMatchingPreset(panels, active);

        const select = el('select', { className: 'ct-preset-select', title: t('lbl_preset_tip_select') || 'Select panel visibility preset' });
        store.presets.forEach((p) => {
            const opt = el('option', { text: `${presetLabel(p)}${p.id === active.id && dirty ? ' *' : ''}` });
            opt.value = p.id;
            select.appendChild(opt);
        });
        select.value = active.id;
        select.onchange = () => applyPreset(select.value);

        const onCreate = () => promptPresetDialog({
            title: t('lbl_preset_new_title') || 'New Panel Preset',
            showMode: true,
            defaultStrict: true,
            submitLabel: t('lbl_preset_act_create') || 'Create',
            onSubmit: ({ name, mode }) => {
                const live = listAllPanels();
                const res = apiP.createPreset(store, { name, mode, panels: apiP.buildPresetPanelIds(live, mode) });
                if (!res.ok) { toast(t(res.errorKey), 'error'); return; }
                if (persistPresetsStore(res.store)) {
                    toast(tf('lbl_preset_msg_created', { name: res.preset.name }), 'success');
                    buildPanelsManager(container);
                }
            }
        });

        const commitSave = () => {
            const live = listAllPanels();
            const res = apiP.updatePreset(store, active.id, { panels: apiP.buildPresetPanelIds(live, active.mode) });
            if (!res.ok) { toast(t(res.errorKey), 'error'); return; }
            if (persistPresetsStore(apiP.setActivePreset(res.store, active.id))) {
                toast(tf('lbl_preset_msg_saved', { name: presetLabel(res.preset) }), 'success');
                buildPanelsManager(container);
            }
        };

        const onSave = () => {
            if (!isDefault) { commitSave(); return; }
            openDialog(
                t('lbl_preset_overwrite_default_title') || 'Overwrite Default Preset',
                [t('lbl_preset_overwrite_default_text') || 'Overwrite the base "Default" preset with current panel visibility?'],
                [
                    { label: t('lbl_cancel') || 'Cancel' },
                    { label: t('lbl_preset_btn_new') || 'New', action: onCreate },
                    { label: t('lbl_preset_act_overwrite') || 'Overwrite', primary: true, action: commitSave }
                ]
            );
        };

        const onRename = () => {
            if (isDefault) return;
            promptPresetDialog({
                title: t('lbl_preset_rename_title') || 'Rename Preset',
                initialName: active.name,
                submitLabel: t('lbl_preset_act_rename') || 'Rename',
                onSubmit: ({ name }) => {
                    const res = apiP.updatePreset(store, active.id, { name });
                    if (!res.ok) { toast(t(res.errorKey), 'error'); return; }
                    if (persistPresetsStore(res.store)) {
                        toast(tf('lbl_preset_msg_renamed', { name: res.preset.name }), 'success');
                        buildPanelsManager(container);
                    }
                }
            });
        };

        const onDelete = () => {
            if (isDefault) return;
            openDialog(
                t('lbl_preset_delete_title') || 'Delete Preset',
                [tf('lbl_preset_delete_text', { name: active.name })],
                [
                    { label: t('lbl_cancel') || 'Cancel' },
                    {
                        label: t('lbl_delete') || 'Delete',
                        danger: true,
                        action: () => {
                            const res = apiP.deletePreset(store, active.id);
                            if (!res.ok) { toast(t(res.errorKey), 'error'); return; }
                            if (persistPresetsStore(res.store)) {
                                toast(tf('lbl_preset_msg_deleted', { name: active.name }), 'success');
                                applyPreset(res.store.activePresetId, { silent: true });
                            }
                        }
                    }
                ]
            );
        };

        const newBtn = el('button', {
            className: 'ct-preset-new-btn',
            title: t('lbl_preset_tip_new') || 'Create new preset from current panel visibility'
        }, [el('span', { html: ICONS.plus, style: 'display:inline-flex;' }), el('span', { text: t('lbl_preset_btn_new') || 'New' })]);
        newBtn.onclick = onCreate;

        const saveBtn = iconButton(`pcmc-icon-btn ct-preset-btn${dirty ? ' is-dirty' : ''}`, ICONS.save, t('lbl_preset_tip_save') || 'Save', onSave);
        saveBtn.disabled = !dirty;
        const renameBtn = iconButton('pcmc-icon-btn ct-preset-btn', icon('edit.svg', 'edit'), t('lbl_preset_tip_rename') || 'Rename', onRename);
        renameBtn.disabled = isDefault;
        const delBtn = iconButton('pcmc-icon-btn ct-preset-btn ct-preset-btn-danger', icon('trash.svg', 'trash'), t('lbl_preset_tip_delete') || 'Delete', onDelete);
        delBtn.disabled = isDefault;

        return el('div', { className: 'ct-preset-bar' }, [select, newBtn, saveBtn, renameBtn, delBtn]);
    }

    function smallIconButton(iconHtml, onClick) {
        const btn = iconButton('pcmc-icon-btn', iconHtml, '', onClick);
        btn.style.cssText = 'padding:2px; display:flex; align-items:center; justify-content:center;';
        return btn;
    }

    function commitPanelName(panel, name) {
        if (!name) return;
        panel.name = name;
        persistPanel(panel);
        panel.update();
    }

    function buildNameEditor(panel, container) {
        const input = el('input', { className: 'pcmc-input', style: 'flex-grow:1; font-size:13px; padding:4px 8px; height:24px; box-sizing:border-box;' });
        input.type = 'text';
        input.value = panelDisplayName(panel);
        stopKeys(input);
        const close = () => {
            CT.editingPanelNameId = null;
            buildPanelsManager(container);
        };
        const commit = () => {
            commitPanelName(panel, input.value.trim());
            close();
        };
        input.onkeydown = (e) => {
            if (e.key === 'Enter') commit();
            else if (e.key === 'Escape') close();
        };
        setTimeout(() => input.focus(), 50);
        return el('div', { style: 'display:flex; align-items:center; gap:6px; flex-grow:1;' }, [
            input, smallIconButton(icon('check.svg', 'check'), commit), smallIconButton(icon('cross.svg', 'cross'), close)
        ]);
    }

    function buildNameLabel(panel, container, isModPanel) {
        const name = el('span', { style: 'font-weight:bold; cursor:text; user-select:none;', text: panelDisplayName(panel), title: t('lbl_rename_tip') || 'Double-click to rename' });
        name.ondblclick = (e) => {
            e.stopPropagation();
            CT.editingPanelNameId = panel.id;
            buildPanelsManager(container);
        };
        const count = el('span', { style: 'color:rgb(var(--neutral-400)); margin-left:8px; font-size:12px;', text: `(${t('lbl_buttons_count') || 'Buttons:'} ${countActualButtons(panel._items)})` });
        const owner = panel.getData().owner;
        const badge = isModPanel && el('span', {
            style: 'font-size:10px; padding:2px 6px; border-radius:3px; background:rgba(var(--accent-500-rgb, 59 130 246), 0.15); color:rgb(var(--accent-400, 96 165 250)); margin-left:8px; font-weight:500;',
            text: owner === 'SmartContextMenu' ? 'Smart Context Menu' : owner
        });
        return [name, count, badge];
    }

    function buildRowInfo(panel, container, isModPanel) {
        const info = el('div', { style: 'font-size:13px; display:flex; align-items:center; flex-grow:1; margin-right:15px;' });
        const isEditingName = CT.editingPanelNameId === panel.id;
        const children = isEditingName ? [buildNameEditor(panel, container)] : buildNameLabel(panel, container, isModPanel);
        children.filter(Boolean).forEach(child => info.appendChild(child));
        return info;
    }

    function toggleButton(isOn, iconOn, iconOff, titleOn, titleOff, onClick) {
        const btn = iconButton('pcmc-icon-btn', isOn ? iconOn : iconOff, isOn ? titleOn : titleOff, onClick);
        if (isOn) btn.classList.add('active');
        return btn;
    }

    function buildRowActions(panel, container, isModPanel) {
        const rebuild = () => buildPanelsManager(container);
        const { isLocked, isHidden, isEditing } = panel._behavior;
        const actions = [
            toggleButton(isLocked, icon('lock-closed.svg', 'lockClosed'), icon('lock-open.svg', 'lockOpen'), t('lbl_unlock'), t('lbl_lock'), () => {
                panel._behavior.isLocked = !isLocked;
                persistPanel(panel);
                rebuild();
            }),
            toggleButton(isHidden, icon('eye-closed.svg', 'eyeOff'), icon('eye.svg', 'eye'), t('lbl_show') || 'Show', t('lbl_hide') || 'Hide', () => {
                panel._behavior.isHidden = !isHidden;
                panel.update();
                persistPanel(panel);
                rebuild();
            }),
            iconButton('pcmc-icon-btn', icon('gear.svg', 'gear'), t('lbl_panel_settings') || 'Panel Settings', () => CT.showSettingsDialog?.(panel)),
            toggleButton(isEditing, icon('edit.svg', 'edit'), icon('edit.svg', 'edit'), t('lbl_stop_edit'), t('lbl_edit'), () => {
                togglePanelEditMode(panel);
                rebuild();
            })
        ];
        if (!isModPanel) actions.push(...buildOwnPanelActions(panel, rebuild));
        return el('div', { style: 'display:flex; gap:6px; align-items:center;' }, actions);
    }

    function buildOwnPanelActions(panel, rebuild) {
        const dupBtn = iconButton('pcmc-icon-btn', icon('copy.svg', 'copy'), t('lbl_duplicate_panel') || 'Duplicate', () => {
            duplicatePanel(panel);
            rebuild();
        });
        const delBtn = iconButton('pcmc-icon-btn', icon('trash.svg', 'trash'), t('lbl_delete'), () => confirmDeletePanel(panel));
        delBtn.style.color = 'rgb(var(--danger-500, #ff4444))';
        return [dupBtn, delBtn];
    }

    function renderPanelRow(panel, container, isModPanel) {
        return el('div', { style: ROW_STYLE }, [
            buildRowInfo(panel, container, isModPanel),
            buildRowActions(panel, container, isModPanel)
        ]);
    }

    function createSubcatHeader(text, count) {
        return el('div', { style: 'font-size:11px; font-weight:700; color:rgb(var(--neutral-400)); text-transform:uppercase; letter-spacing:0.8px; margin:10px 0 4px 4px; display:flex; align-items:center; justify-content:space-between;' }, [
            el('span', { text }),
            el('span', { style: 'opacity:0.6; font-size:10px;', text: String(count) })
        ]);
    }

    function appendPanelGroup(list, container, title, panels, isModPanel) {
        if (panels.length === 0) return;
        list.appendChild(createSubcatHeader(title, panels.length));
        panels.forEach(panel => list.appendChild(renderPanelRow(panel, container, isModPanel)));
    }

    /**
     * Renders the manager pane: own panels first, then panels created by other mods.
     * @param {HTMLElement} container
     */
    function buildPanelsManager(container) {
        if (!container) return;
        const presetBar = buildPresetBar(container);
        container.replaceChildren(...[buildManagerHeader(container), presetBar].filter(Boolean));
        const allPanels = window.PCMC_UI.Toolbars.listPanels();
        if (allPanels.length === 0) {
            container.appendChild(el('div', { style: 'color:rgb(var(--neutral-400)); font-style:italic; text-align:center; padding:20px;', text: t('lbl_no_panels') || "You haven't created any panels yet." }));
            return;
        }
        const list = el('div', { style: 'display:flex; flex-direction:column; gap:6px;' });
        appendPanelGroup(list, container, t('lbl_custom_panels_subtitle') || 'Custom Panels', allPanels.filter(isOwnPanel), false);
        appendPanelGroup(list, container, t('lbl_mod_panels_subtitle') || 'Mod Panels', allPanels.filter(p => !isOwnPanel(p)), true);
        container.appendChild(list);
    }

    // ==========================================
    // 4. MANAGER WINDOW
    // ==========================================
    let managerWindowEl = null;
    const MANAGER_STORAGE_KEY = 'pcmc_ct_manager_window';
    const MIN_SAVED_W = 350;
    const MIN_SAVED_H = 300;
    const DEFAULT_W = 520;
    const DEFAULT_H = 560;

    function saveManagerGeometry() {
        if (!managerWindowEl || managerWindowEl.style.display === 'none') return;
        const rect = managerWindowEl.getBoundingClientRect();
        if (rect.width < MIN_SAVED_W || rect.height < MIN_SAVED_H) return;
        const data = { x: Math.round(rect.left), y: Math.round(rect.top), width: Math.round(rect.width), height: Math.round(rect.height) };
        try {
            localStorage.setItem(MANAGER_STORAGE_KEY, JSON.stringify(data));
        } catch (e) {
            console.warn('[CustomToolbars] Could not save manager window geometry:', e);
        }
    }

    function loadManagerGeometry() {
        try {
            const parsed = JSON.parse(localStorage.getItem(MANAGER_STORAGE_KEY) || 'null');
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (e) {
            return {};
        }
    }

    function resolveManagerRect() {
        const geom = loadManagerGeometry();
        const num = (value, min, fallback) => (typeof value === 'number' && value >= min ? value : fallback);
        const w = num(geom.width, MIN_SAVED_W, DEFAULT_W);
        const h = num(geom.height, MIN_SAVED_H, DEFAULT_H);
        const x = typeof geom.x === 'number' ? geom.x : Math.round((window.innerWidth - DEFAULT_W) / 2);
        const y = typeof geom.y === 'number' ? geom.y : Math.round((window.innerHeight - DEFAULT_H) / 2);
        // Keep at least a grabbable part of the window on screen after a monitor or resolution change.
        return { x: Math.max(10, Math.min(x, window.innerWidth - 100)), y: Math.max(10, Math.min(y, window.innerHeight - 100)), w, h };
    }

    function buildManagerTitle() {
        const iconHtml = window.PCMC_IconManager?.getIcon('Custom_toolbars.svg', CT.modDir || '') || ICONS.toolbars;
        return el('div', { style: 'display:flex; align-items:center; gap:8px; font-weight:bold; font-size:13px; color:rgb(var(--neutral-100));' }, [
            el('span', { style: 'display:flex; align-items:center; width:18px; height:18px;', html: iconHtml }),
            el('span', { text: t('lbl_manage_panels') || 'Custom Toolbars Manager' })
        ]);
    }

    function enableWindowDragResize(win, header) {
        if (typeof window.PCMC_UI?.makeDraggable === 'function') {
            window.PCMC_UI.makeDraggable(win, header);
            header.addEventListener('mouseup', () => setTimeout(saveManagerGeometry, 50));
        }
        if (typeof window.PCMC_UI?.makeResizable === 'function') {
            window.PCMC_UI.makeResizable(win, { minWidth: 380, minHeight: 320, onResizeEnd: saveManagerGeometry });
        }
    }

    function createManagerWindow() {
        const { x, y, w, h } = resolveManagerRect();
        const header = el('div', { className: 'pcmc-window-header', style: 'display:flex; align-items:center; justify-content:space-between; padding:10px 14px; user-select:none; cursor:move;' }, [
            buildManagerTitle(),
            iconButton('pcmc-icon-btn', icon('cross.svg', 'cross'), t('lbl_close') || 'Close', () => closeManager())
        ]);
        const content = el('div', { className: 'pcmc-ct-manager-content pcmc-scroll-area', style: 'flex-grow:1; min-height:0; overflow-y:auto; padding:14px; display:flex; flex-direction:column; gap:10px;' });
        content.id = MANAGER_PANE_ID;
        const win = el('div', { className: 'pcmc-window', style: `position:fixed; left:${x}px; top:${y}px; width:${w}px; height:${h}px; min-width:380px; min-height:320px; display:flex; flex-direction:column; z-index:10050; box-sizing:border-box; transition:none;` }, [header, content]);
        win.id = 'pcmc-ct-manager-window';
        document.body.appendChild(win);
        enableWindowDragResize(win, header);
        buildPanelsManager(content);
        return win;
    }

    /** Opens the manager window, creating it on first use. */
    function openManager() {
        if (!managerWindowEl) {
            managerWindowEl = createManagerWindow();
            return;
        }
        if (managerWindowEl.style.display === 'none') {
            managerWindowEl.style.display = 'flex';
            buildPanelsManager(managerWindowEl.querySelector('.pcmc-ct-manager-content'));
        }
        managerWindowEl.style.zIndex = '10050';
    }

    /** Hides the manager window and prunes buttons whose commands or presets no longer exist. */
    function closeManager() {
        if (!managerWindowEl) return;
        saveManagerGeometry();
        managerWindowEl.style.display = 'none';
        cleanupDeadButtonsGlobally();
    }

    /** Opens the manager if hidden, closes it otherwise. */
    function toggleManager() {
        const isOpen = managerWindowEl && managerWindowEl.style.display !== 'none';
        if (isOpen) closeManager();
        else openManager();
    }

    // ==========================================
    // 5. DEAD COMMAND / PRESET CLEANUP
    // ==========================================
    const normalizeCommand = (cmd) => cmd.replace(/^(command:)?(macro:)?/i, '').replace(/[-_:]/g, '').toUpperCase();

    function listKnownCommands() {
        const commands = window.PCMC_Commands;
        if (typeof commands.getAll === 'function') return commands.getAll();
        return typeof commands.getAvailableCommands === 'function' ? commands.getAvailableCommands() : [];
    }

    function isDeadPreset(item) {
        if (typeof window.PCMC_Commands.hasPreset !== 'function') return false;
        try {
            return !window.PCMC_Commands.hasPreset(item.command, item.preset);
        } catch (e) {
            console.warn('[CustomToolbars] Preset check error:', e);
            return false;
        }
    }

    function isDeadMacro(item) {
        const upper = item.command.toUpperCase();
        if (!upper.startsWith('MACRO') && !upper.startsWith('COMMAND:MACRO')) return false;
        const target = normalizeCommand(item.command);
        return !listKnownCommands().some(cmd => normalizeCommand(cmd) === target);
    }

    // Only presets and macros can disappear; built-in commands are always kept.
    function isDeadItem(item) {
        if (resolveItemType(item) !== 'command' || !item.command) return false;
        if (item.preset) return isDeadPreset(item);
        return isDeadMacro(item);
    }

    function pruneItems(items) {
        let removed = 0;
        const kept = items.filter(item => {
            if (resolveItemType(item) === 'group' && item.children) {
                const result = pruneItems(item.children);
                item.children = result.kept;
                removed += result.removed;
                return true;
            }
            if (!isDeadItem(item)) return true;
            console.log(`[CustomToolbars] Removing dead item: cmd=${item.command}, preset="${item.preset || ''}"`);
            removed++;
            return false;
        });
        return { kept, removed };
    }

    /** Removes buttons whose preset or macro no longer exists, across all own panels. */
    function cleanupDeadButtonsGlobally() {
        if (!window.PCMC_Commands || !window.PCMC_UI?.Toolbars) return;
        const removedTotal = window.PCMC_UI.Toolbars.listPanels({ owner: OWNER }).reduce((total, panel) => {
            if (!panel._items) return total;
            const { kept, removed } = pruneItems(panel._items);
            if (removed === 0) return total;
            panel._items = kept;
            panel.rerender();
            return total + removed;
        }, 0);
        if (removedTotal === 0) return;
        save();
        console.log('[CustomToolbars] Cleaned up dead macros/presets.');
    }

    Object.assign(CT, {
        showFloatingBar,
        hideFloatingBar,
        togglePanelEditMode,
        createNewPanel,
        duplicatePanel,
        buildPanelsManager,
        openManager,
        closeManager,
        toggleManager,
        cleanupDeadButtonsGlobally,
        countActualButtons,
        listPresets,
        getActivePresetId,
        applyPreset,
        cyclePreset
    });
})();
