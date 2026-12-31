// #outliner/outliner_edit_mode.js
// Дерево саб-геометрии (Edit Mode) и хуки для элементов
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};
    const P = window.PCMC_Outliner = window.PCMC_Outliner || {};

    const svgIcon = (path) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="${path}"/></svg>`;
    const SAVE_SVG = svgIcon('M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7');
    const REFRESH_SVG = svgIcon('M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7');
    const TRASH_SVG = svgIcon('M3 6h18M19 6l-1 15H6L5 6M9 6V3h6v3');

    let editTreeViewInstance = null;
    let lastClickedItem = null;
    let editModeUpdateTimeout = null;

    function isEditModeActive() {
        return P.isCustomTabActive ? P.isCustomTabActive('edit_mode') : false;
    }

    /** Edit Mode shows bodies in the same colors as the Outliner tab. */
    function updateEditModeColors() {
        const container = document.getElementById('pcmc-edit-mode-container');
        if (!container || !isEditModeActive()) return;

        container.querySelectorAll('.pcmc-tree-row[data-level="1"]').forEach(row => {
            const nameSpan = row.querySelector('.pcmc-tree-name');
            if (!nameSpan) return;
            const iconDiv = row.querySelector('.pcmc-tree-icon > span') || row.querySelector('.pcmc-tree-icon');
            const { color, keyword } = S.resolveItemColor(row.dataset.bodyName || nameSpan.textContent.trim());
            S.paintIcon(iconDiv, color, keyword, false);
            S.paintText(nameSpan, S.STATE.settings.options.colorText ? color : null, false);
        });
    }

    function getSelectedBodyVersionIds() {
        const ids = new Set();
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return [];
        const selected = Bridge.getSelected ? Bridge.getSelected() : null;
        if (!selected) return [];

        if (selected.solids) {
            [...selected.solids].forEach(s => { if (s.userData?.versionId) ids.add(s.userData.versionId); });
        }
        if (selected.sheets) {
            [...selected.sheets].forEach(s => { if (s.userData?.versionId) ids.add(s.userData.versionId); });
        }
        if (selected.curves) {
            [...selected.curves].forEach(s => { if (s.userData?.versionId) ids.add(s.userData.versionId); });
        }
        if (selected.ids) {
            [...selected.ids].forEach(id => {
                const parts = id.split(':');
                if (parts.length >= 2) {
                    const match = parts[1].match(/^(\d+)/);
                    if (match) ids.add(parseInt(match[1], 10));
                }
            });
        }
        return Array.from(ids);
    }

    function parseSelectedId(id) {
        const parts = id.split(':');
        if (parts.length < 2) return null;
        const match = parts[1].match(/^(\d+)([fevc])(\d+)$/i);
        if (match) {
            return {
                versionId: parseInt(match[1], 10),
                letter: match[2].toLowerCase(),
                entityId: parseInt(match[3], 10)
            };
        }
        return null;
    }

    function getTypeKeyFromLetter(letter, vId) {
        if (letter === 'f') return 'face';
        if (letter === 'e') return 'edge';
        if (letter === 'v') return 'vertex';
        if (letter === 'c') {
            const body = window.PCMC_Editor.lookupItem(vId);
            const isCurve = body?.view?.constructor?.name === 'Curve' || body?.model?.constructor?.name === 'WireBody';
            return isCurve ? 'curveCV' : 'shellCV';
        }
        return null;
    }

    async function selectTreeItem(node, e) {
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return;

        const typeKey = node.subType;
        const versionId = node.vId;
        const entityId = node.itemId;

        syncExpandedNodesFromDOM();

        const rawIds = Bridge.getSelectedIds();
        const selectedKeys = new Set();
        rawIds.forEach(id => {
            const parsed = parseSelectedId(id);
            if (parsed) selectedKeys.add(parsed.versionId + ':' + parsed.entityId);
        });
        const isSelected = selectedKeys.has(versionId + ':' + entityId);

        try {
            if (e.shiftKey && lastClickedItem && editTreeViewInstance) {
                const flatRows = editTreeViewInstance.getFlatData().filter(node => node.type === 'item');
                const lastIdx = flatRows.findIndex(node => node.itemId === lastClickedItem.itemId && node.vId === lastClickedItem.vId);
                const currIdx = flatRows.findIndex(node => node.itemId === entityId && node.vId === versionId);

                if (lastIdx !== -1 && currIdx !== -1) {
                    const start = Math.min(lastIdx, currIdx);
                    const end = Math.max(lastIdx, currIdx);
                    const targets = [];
                    for (let i = start; i <= end; i++) {
                        targets.push({
                            type: flatRows[i].subType,
                            bodyVersionId: flatRows[i].vId,
                            entityId: flatRows[i].itemId
                        });
                    }
                    if (Bridge.selectSubGeometryBatch) {
                        await Bridge.selectSubGeometryBatch(targets, false);
                    } else {
                        for (let j = 0; j < targets.length; j++) {
                            await Bridge.selectSubGeometry(targets[j].type, targets[j].bodyVersionId, targets[j].entityId, j > 0);
                        }
                    }
                } else {
                    await Bridge.selectSubGeometry(typeKey, versionId, entityId, false);
                }
            } else if (isSelected && (e.ctrlKey || e.metaKey)) {
                const remaining = [];
                rawIds.forEach(id => {
                    const parsed = parseSelectedId(id);
                    if (parsed) {
                        if (parsed.versionId === versionId && parsed.entityId === entityId) return;
                        const tKey = getTypeKeyFromLetter(parsed.letter, parsed.versionId);
                        if (tKey) remaining.push({ type: tKey, bodyVersionId: parsed.versionId, entityId: parsed.entityId });
                    }
                });
                if (remaining.length > 0) {
                    if (Bridge.selectSubGeometryBatch) {
                        await Bridge.selectSubGeometryBatch(remaining, false);
                    } else {
                        window.__editor.selection.selected.removeAll();
                        for (let j = 0; j < remaining.length; j++) {
                            await Bridge.selectSubGeometry(remaining[j].type, remaining[j].bodyVersionId, remaining[j].entityId, j > 0);
                        }
                    }
                } else {
                    window.__editor.selection.selected.removeAll();
                    if (Bridge.selectedViaInspector) Bridge.selectedViaInspector.clear();
                }
            } else if (e.ctrlKey || e.metaKey) {
                await Bridge.selectSubGeometry(typeKey, versionId, entityId, true);
            } else {
                await Bridge.selectSubGeometry(typeKey, versionId, entityId, false);
            }

            if (!e.shiftKey) {
                lastClickedItem = { vId: versionId, subType: typeKey, itemId: entityId };
            }
        } catch (err) {
            console.error('[Outliner_Groups Selection Error]', err);
        }

        if (document.activeElement) document.activeElement.blur();
    }

    function syncExpandedNodesFromDOM() {
        if (!editTreeViewInstance) return;
        const flatData = typeof editTreeViewInstance.getFlatData === 'function' ? editTreeViewInstance.getFlatData() : [];
        flatData.forEach(node => {
            if (!node._isFolder) return;
            const isCollapsed = node.isCollapsed;
            const key = getNodeKey(node);

            if (node.type === 'presets_root') {
                if (isCollapsed) S.STATE.expandedNodes.delete('presets_root');
                else S.STATE.expandedNodes.add('presets_root');
            } else if (node.type === 'presets_subcategory') {
                const subcatKey = 'presets_category:' + node.subType;
                if (isCollapsed) S.STATE.expandedNodes.delete(subcatKey);
                else S.STATE.expandedNodes.add(subcatKey);
            } else if (node.level === 2) {
                const subcatKey = 'subcategory:' + node.vId + ':' + node.subType;
                if (isCollapsed) S.STATE.expandedNodes.delete(subcatKey);
                else S.STATE.expandedNodes.add(subcatKey);
            } else {
                if (isCollapsed) {
                    S.STATE.collapsedNodes.add(key);
                } else {
                    S.STATE.collapsedNodes.delete(key);
                }
            }
        });
    }

    function scheduleEditModeUpdate() {
        if (!isEditModeActive()) return;
        if (editModeUpdateTimeout) clearTimeout(editModeUpdateTimeout);
        editModeUpdateTimeout = setTimeout(() => updateEditModeContent(), 150);
    }

    function getNodeKey(node) {
        if (node.type === 'category') return 'category:' + node.name.split(' ')[0];
        if (node.type === 'body') return 'body:' + node.vId;
        if (node.type === 'subcategory') return 'subcategory:' + node.vId + ':' + node.subType;
        return '';
    }

    function updateEditModeContent(bypassSync = false) {
        const container = document.getElementById('pcmc-edit-mode-container');
        if (!container || !isEditModeActive()) return;

        if (container.querySelector('.pcmc-tree-name input')) {
            return;
        }

        const Bridge = window.PCMC_Editor;
        if (Bridge && Bridge.overlay && Bridge.overlay.clearChannel) {
            Bridge.overlay.clearChannel('outliner_hover');
            Bridge.overlay.clearChannel('outliner_preset_hover');
        }

        if (!bypassSync) {
            syncExpandedNodesFromDOM();
        }

        if (!Bridge) {
            container.innerHTML = '<div style="color:rgb(var(--neutral-500));font-size:11px;text-align:center;margin-top:40px;">Bridge not ready</div>';
            return;
        }

        const versionIds = getSelectedBodyVersionIds();

        const selectedKeys = new Set();
        const rawIds = Bridge.getSelectedIds();
        rawIds.forEach(id => {
            const parts = id.split(':');
            if (parts.length >= 2) {
                const match = parts[1].match(/^(\d+)[fevc](\d+)$/i);
                if (match) {
                    selectedKeys.add(match[1] + ':' + match[2]);
                }
            }
        });

        const solidsList = [];
        const sheetsList = [];
        const curvesList = [];

        versionIds.forEach(vId => {
            const item = Bridge.lookupItem(vId);
            if (!item || !item.view) return;
            const cname = item.view.constructor?.name;
            const subgeo = Bridge.getBodySubGeometry(vId);
            if (!subgeo) return;

            const dbKey = (Bridge.nodes && item.view) ? Bridge.nodes.item2key(item.view) : (item.view?.userData?.dbKey || null);
            const bodyName = (dbKey !== null && Bridge.nodes)
                ? (Bridge.nodes.getName(dbKey) || Bridge.getFolderName(dbKey / 256) || 'Unnamed')
                : 'Body ' + vId;
            const bType = (cname === 'Solid') ? 'solid' : ((cname === 'Sheet') ? 'sheet' : ((cname === 'Wire' || cname === 'Curve') ? 'curve' : 'solid'));

            const bodyKey = 'body:' + vId;
            const bodyNode = {
                name: bodyName,
                isFolder: true,
                level: 1,
                type: "body",
                bodyType: bType,
                cname: cname,
                vId: vId,
                dbKey: dbKey,
                view: item.view,
                item: item,
                isCollapsed: S.STATE.collapsedNodes.has(bodyKey),
                children: [],
                className: 'pcmc-tree-folder hover:bg-black-200-alpha hover:rounded-t hover:rounded-b'
            };

            // Faces
            if (subgeo.faces && subgeo.faces.length > 0) {
                const subKey = 'subcategory:' + vId + ':face';
                bodyNode.children.push({
                    name: `Faces (${subgeo.faces.length})`,
                    isFolder: true,
                    level: 2,
                    type: "subcategory",
                    subType: "face",
                    vId: vId,
                    isCollapsed: !S.STATE.expandedNodes.has(subKey),
                    className: 'pcmc-tree-folder hover:bg-black-200-alpha hover:rounded-t hover:rounded-b',
                    children: subgeo.faces.map(f => {
                        const itemKey = vId + ':' + f.id;
                        const isSelected = selectedKeys.has(itemKey);
                        return {
                            name: `Face.` + String(f.persistentId !== null && f.persistentId !== undefined ? f.persistentId : f.id).padStart(3, '0'),
                            isFolder: false,
                            level: 3,
                            type: "item",
                            subType: "face",
                            itemId: f.id,
                            persistentId: f.persistentId,
                            vId: vId,
                            className: 'pcmc-tree-item' + (isSelected ? ' selected bg-black-200-alpha hover:bg-black-200-alpha rounded-t rounded-b hover:rounded-t hover:rounded-b' : ' hover:bg-black-200-alpha hover:rounded-t hover:rounded-b')
                        };
                    })
                });
            }

            // Edges
            if (subgeo.edges && subgeo.edges.length > 0) {
                const subKey = 'subcategory:' + vId + ':edge';
                bodyNode.children.push({
                    name: `Edges (${subgeo.edges.length})`,
                    isFolder: true,
                    level: 2,
                    type: "subcategory",
                    subType: "edge",
                    vId: vId,
                    isCollapsed: !S.STATE.expandedNodes.has(subKey),
                    className: 'pcmc-tree-folder hover:bg-black-200-alpha hover:rounded-t hover:rounded-b',
                    children: subgeo.edges.map(e => {
                        const itemKey = vId + ':' + e.id;
                        const isSelected = selectedKeys.has(itemKey);
                        return {
                            name: `Edge.` + String(e.persistentId !== null && e.persistentId !== undefined ? e.persistentId : e.id).padStart(3, '0'),
                            isFolder: false,
                            level: 3,
                            type: "item",
                            subType: "edge",
                            itemId: e.id,
                            persistentId: e.persistentId,
                            vId: vId,
                            dbKey: dbKey,
                            className: 'pcmc-tree-item' + (isSelected ? ' selected bg-black-200-alpha hover:bg-black-200-alpha rounded-t rounded-b hover:rounded-t hover:rounded-b' : ' hover:bg-black-200-alpha hover:rounded-t hover:rounded-b')
                        };
                    })
                });
            }

            // Vertices
            if (subgeo.vertices && subgeo.vertices.length > 0) {
                const subKey = 'subcategory:' + vId + ':vertex';
                bodyNode.children.push({
                    name: `Vertices (${subgeo.vertices.length})`,
                    isFolder: true,
                    level: 2,
                    type: "subcategory",
                    subType: "vertex",
                    vId: vId,
                    isCollapsed: !S.STATE.expandedNodes.has(subKey),
                    className: 'pcmc-tree-folder hover:bg-black-200-alpha hover:rounded-t hover:rounded-b',
                    children: subgeo.vertices.map((vt, i) => {
                        const itemKey = vId + ':' + vt.id;
                        const isSelected = selectedKeys.has(itemKey);
                        return {
                            name: `Vertex.${String(i + 1).padStart(3, '0')}` + (vt.persistentId !== null && vt.persistentId !== undefined ? `.${vt.persistentId}` : ''),
                            isFolder: false,
                            level: 3,
                            type: "item",
                            subType: "vertex",
                            itemId: vt.id,
                            persistentId: vt.persistentId,
                            vId: vId,
                            className: 'pcmc-tree-item' + (isSelected ? ' selected bg-black-200-alpha hover:bg-black-200-alpha rounded-t rounded-b hover:rounded-t hover:rounded-b' : ' hover:bg-black-200-alpha hover:rounded-t hover:rounded-b')
                        };
                    })
                });
            }

            // CVs
            if (subgeo.cvs && subgeo.cvs.length > 0) {
                const isCurveType = cname === 'Wire' || cname === 'Curve';
                const subTypeName = isCurveType ? "curveCV" : "shellCV";
                const subKey = 'subcategory:' + vId + ':' + subTypeName;
                bodyNode.children.push({
                    name: `${isCurveType ? 'CurveCVs' : 'ShellCVs'} (${subgeo.cvs.length})`,
                    isFolder: true,
                    level: 2,
                    type: "subcategory",
                    subType: subTypeName,
                    vId: vId,
                    isCollapsed: !S.STATE.expandedNodes.has(subKey),
                    className: 'pcmc-tree-folder hover:bg-black-200-alpha hover:rounded-t hover:rounded-b',
                    children: subgeo.cvs.map((cv, i) => {
                        const itemKey = vId + ':' + cv.id;
                        const isSelected = selectedKeys.has(itemKey);
                        return {
                            name: `${isCurveType ? 'CurveCV' : 'ShellCV'}.${String(i + 1).padStart(3, '0')}` + (cv.persistentId !== null && cv.persistentId !== undefined ? `.${cv.persistentId}` : ''),
                            isFolder: false,
                            level: 3,
                            type: "item",
                            subType: subTypeName,
                            itemId: cv.id,
                            persistentId: cv.persistentId,
                            vId: vId,
                            className: 'pcmc-tree-item' + (isSelected ? ' selected bg-black-200-alpha hover:bg-black-200-alpha rounded-t rounded-b hover:rounded-t hover:rounded-b' : ' hover:bg-black-200-alpha hover:rounded-t hover:rounded-b')
                        };
                    })
                });
            }

            if (cname === 'Solid') solidsList.push(bodyNode);
            else if (cname === 'Sheet') sheetsList.push(bodyNode);
            else if (cname === 'Wire' || cname === 'Curve') curvesList.push(bodyNode);
        });

        const treeData = [];
        const presetsNode = S.buildPresetsTree ? S.buildPresetsTree() : null;
        if (presetsNode) {
            treeData.push(presetsNode);
        }
        if (solidsList.length > 0) {
            const catKey = 'category:Solids';
            treeData.push({
                name: `Solids (${solidsList.length})`,
                isFolder: true,
                level: 0,
                type: "category",
                isCollapsed: S.STATE.collapsedNodes.has(catKey),
                children: solidsList,
                className: 'pcmc-tree-folder hover:bg-black-200-alpha hover:rounded-t hover:rounded-b'
            });
        }
        if (sheetsList.length > 0) {
            const catKey = 'category:Sheets';
            treeData.push({
                name: `Sheets (${sheetsList.length})`,
                isFolder: true,
                level: 0,
                type: "category",
                isCollapsed: S.STATE.collapsedNodes.has(catKey),
                children: sheetsList,
                className: 'pcmc-tree-folder hover:bg-black-200-alpha hover:rounded-t hover:rounded-b'
            });
        }
        if (curvesList.length > 0) {
            const catKey = 'category:Curves';
            treeData.push({
                name: `Curves (${curvesList.length})`,
                isFolder: true,
                level: 0,
                type: "category",
                isCollapsed: S.STATE.collapsedNodes.has(catKey),
                children: curvesList,
                className: 'pcmc-tree-folder hover:bg-black-200-alpha hover:rounded-t hover:rounded-b'
            });
        }

        const savedTop = S.STATE.editModeScrollTop || 0;
        const currentTop = container.scrollTop;
        const targetScrollTop = (currentTop > 0) ? currentTop : savedTop;

        if (!editTreeViewInstance) {
            editTreeViewInstance = window.PCMC_UI.createVirtualTreeView({
                container: container,
                data: treeData,
                onRenderSlice: () => {
                    if (typeof updateEditModeColors === 'function') {
                        updateEditModeColors();
                    }
                },
                renderPrefix: () => null,
                renderIcon: (node) => {
                    if (node.type === 'presets_root') {
                        const icon = S.getIcon ? S.getIcon('folder', '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M2 4h4l2 2h6v6H2z"/></svg>') : '';
                        return `<span class="text-supporting" style="display:inline-flex;align-items:center;justify-content:center;">${icon}</span>`;
                    }
                    if (node.type === 'presets_subcategory') {
                        return S.getIcon ? S.getIcon('folder', '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M2 4h4l2 2h6v6H2z"/></svg>') : '';
                    }
                    if (node.type === 'preset_item') {
                        let iconName = 'face-icon';
                        if (node.subType === 'edge') iconName = 'edge-icon';
                        else if (node.subType === 'vertex') iconName = 'point-icon';
                        else if (node.subType === 'shellCV' || node.subType === 'curveCV') iconName = 'cv-icon';
                        return S.getIcon ? S.getIcon(iconName, '') : '';
                    }
                    if (node.level === 1) {
                        let iconName = 'solid-icon';
                        if (node.cname === 'Sheet') { iconName = 'sheet-icon'; }
                        else if (node.cname === 'Wire' || node.cname === 'Curve') { iconName = 'outliner-curve'; }
                        const iconHtml = window.PCMC_IconManager ? window.PCMC_IconManager.getIcon(iconName, '') : '';
                        return `<span>${iconHtml}</span>`;
                    }
                    if (node.level === 3) {
                        let iconName = 'face-icon';
                        if (node.subType === 'edge') iconName = 'edge-icon';
                        else if (node.subType === 'vertex') iconName = 'point-icon';
                        else if (node.subType === 'shellCV' || node.subType === 'curveCV') iconName = 'cv-icon';
                        return window.PCMC_IconManager ? window.PCMC_IconManager.getIcon(iconName, '') : '';
                    }
                    return '';
                },
                renderActions: (node, rowEl) => {
                    if (node.type === 'presets_root') {
                        rowEl.dataset.type = 'presets_root';
                        const btnSave = document.createElement('button');
                        btnSave.className = 'pcmc-icon-btn pcmc-save-preset-btn';
                        btnSave.innerHTML = S.getIcon('save', SAVE_SVG);
                        btnSave.title = 'Save Preset';
                        btnSave.style.cssText = 'opacity: 0; transition: opacity 0.15s; margin-left: auto;';
                        btnSave.onclick = (e) => {
                            e.stopPropagation();
                            if (S.initiateSavePreset) S.initiateSavePreset();
                        };
                        return btnSave;
                    }

                    if (node.type === 'presets_subcategory') {
                        rowEl.dataset.type = 'presets_subcategory';
                        rowEl.dataset.subType = node.subType;
                    }

                    if (node.type === 'preset_item') {
                        rowEl.dataset.type = 'preset_item';
                        rowEl.dataset.subType = node.subType;
                        rowEl.dataset.presetName = node.presetName;

                        rowEl.ondblclick = (e) => {
                            e.stopPropagation();
                            if (S.initiateRenamePreset) S.initiateRenamePreset(node.presetName, rowEl);
                        };

                        if (window.PCMC_Editor) {
                            rowEl.addEventListener('mouseenter', () => {
                                const Bridge = window.PCMC_Editor;
                                if (!Bridge || !Bridge.overlay || !Bridge.overlay.setChannel) return;

                                const docKey = S.getDocKey();
                                const allPresets = S.getStoredPresets ? S.getStoredPresets() : {};
                                const docPresets = allPresets[docKey] || {};
                                const presetData = docPresets[node.presetName];
                                if (!presetData) return;

                                const bodies = Bridge.getAllBodies ? Bridge.getAllBodies() : [];
                                const findBody = (targetDbKey) => {
                                    for (let k = 0; k < bodies.length; k++) {
                                        const b = bodies[k];
                                        if (b && b.view && Bridge.nodes.item2key(b.view) === targetDbKey) return b;
                                    }
                                    return null;
                                };

                                const paths = [];
                                Object.keys(presetData).forEach(dbKeyStr => {
                                    const dbKey = parseInt(dbKeyStr, 10);
                                    const savedItems = presetData[dbKey];
                                    const body = findBody(dbKey);
                                    if (!body || !body.view || !body.model) return;

                                    const versionId = body.view.userData.versionId;
                                    let faces = null;
                                    let edges = null;

                                    savedItems.forEach(target => {
                                        let foundEntity = null;
                                        if (target.type === 'face') {
                                            if (!faces) faces = Bridge.safeGetFaces(body.model);
                                            foundEntity = faces.find(f => typeof f.GetIdentifier === 'function' ? f.GetIdentifier() === target.pid : f.Id() === target.pid);
                                        } else if (target.type === 'edge') {
                                            if (!edges) edges = Bridge.safeGetEdges(body.model);
                                            foundEntity = edges.find(e => typeof e.GetIdentifier === 'function' ? e.GetIdentifier() === target.pid : e.Id() === target.pid);
                                        }

                                        let targetPaths = [];
                                        if (foundEntity) {
                                            targetPaths = S.getSubGeometryPaths(target.type, versionId, foundEntity.Id());
                                        } else if (target.type !== 'face' && target.type !== 'edge') {
                                            targetPaths = S.getSubGeometryPaths(target.type, versionId, target.pid);
                                        }
                                        if (targetPaths && targetPaths.length > 0) {
                                            paths.push(...targetPaths);
                                        }
                                    });
                                });

                                if (paths.length > 0) {
                                    Bridge.overlay.setChannel('outliner_preset_hover', { typeKey: 'preset', paths, isDimmer: false });
                                }
                            });

                            rowEl.addEventListener('mouseleave', () => {
                                const Bridge = window.PCMC_Editor;
                                if (Bridge && Bridge.overlay && Bridge.overlay.clearChannel) {
                                    Bridge.overlay.clearChannel('outliner_preset_hover');
                                }
                            });
                        }

                        const btnContainer = document.createElement('div');
                        btnContainer.style.cssText = 'display: flex; gap: 6px; margin-left: auto; align-items: center;';

                        const btnUpdate = document.createElement('button');
                        btnUpdate.className = 'pcmc-icon-btn pcmc-update-preset-btn';
                        btnUpdate.innerHTML = S.getIcon('refresh', REFRESH_SVG);
                        btnUpdate.title = 'Update Preset';
                        btnUpdate.style.cssText = 'opacity: 0; transition: opacity 0.15s;';
                        btnUpdate.onclick = (e) => {
                            e.stopPropagation();
                            if (S.updatePresetByName) S.updatePresetByName(node.presetName);
                        };

                        const btnDelete = document.createElement('button');
                        btnDelete.className = 'pcmc-icon-btn pcmc-delete-preset-btn';
                        btnDelete.style.color = '#ef4444';
                        btnDelete.innerHTML = S.getIcon('trash', TRASH_SVG);
                        btnDelete.title = 'Delete Preset';
                        btnDelete.style.cssText = 'opacity: 0; transition: opacity 0.15s;';
                        btnDelete.onclick = (e) => {
                            e.stopPropagation();
                            const Bridge = window.PCMC_Editor;
                            if (Bridge && Bridge.overlay && Bridge.overlay.clearChannel) {
                                Bridge.overlay.clearChannel('outliner_preset_hover');
                            }
                            const docKey = S.getDocKey();
                            const allPresets = S.getStoredPresets ? S.getStoredPresets() : {};
                            if (allPresets[docKey] && allPresets[docKey][node.presetName]) {
                                delete allPresets[docKey][node.presetName];
                                if (Object.keys(allPresets[docKey]).length === 0) {
                                    delete allPresets[docKey];
                                }
                                if (S.saveStoredPresets) S.saveStoredPresets(allPresets);
                                updateEditModeContent();
                            }
                        };

                        btnContainer.appendChild(btnUpdate);
                        btnContainer.appendChild(btnDelete);
                        return btnContainer;
                    }

                    if (node.level === 1) {
                        rowEl.dataset.vId = node.vId;
                        rowEl.dataset.level = 1;
                        rowEl.dataset.bodyName = node.name;
                        if (node.dbKey) rowEl.dataset.dbKey = node.dbKey;

                        if (S.ModuleSystem && typeof S.ModuleSystem.ensureModifierButton === 'function') {
                            const bodyInfo = {
                                row: rowEl,
                                name: node.name,
                                dbKey: node.dbKey,
                                versionId: node.vId,
                                cname: node.cname,
                                type: node.bodyType || (node.cname === 'Solid' ? 'solid' : (node.cname === 'Sheet' ? 'sheet' : 'curve')),
                                view: node.view,
                                item: node.item
                            };
                            S.ModuleSystem.ensureModifierButton(rowEl, bodyInfo);
                        }
                    }
                    if (node.level === 3) {
                        rowEl.dataset.vId = node.vId;
                        rowEl.dataset.subType = node.subType;
                        rowEl.dataset.id = node.itemId;
                        if (node.persistentId !== null && node.persistentId !== undefined) {
                            rowEl.dataset.persistentId = node.persistentId;
                        }
                        if (node.dbKey !== null && node.dbKey !== undefined) {
                            rowEl.dataset.dbKey = node.dbKey;
                        }
                    }
                    if (node.level === 2) {
                        rowEl.dataset.vId = node.vId;
                        rowEl.dataset.subType = node.subType;
                    }

                    if (node.level === 3 && window.PCMC_Editor) {
                        rowEl.addEventListener('mouseenter', () => {
                            const Bridge = window.PCMC_Editor;
                            if (Bridge.overlay && Bridge.overlay.setChannel) {
                                const paths = S.getSubGeometryPaths ? S.getSubGeometryPaths(node.subType, node.vId, node.itemId) : [];
                                if (paths.length > 0) {
                                    Bridge.overlay.setChannel('outliner_hover', { typeKey: node.subType, paths, isDimmer: false });
                                }
                            }
                        });
                        rowEl.addEventListener('mouseleave', () => {
                            const Bridge = window.PCMC_Editor;
                            if (Bridge.overlay && Bridge.overlay.clearChannel) {
                                Bridge.overlay.clearChannel('outliner_hover');
                            }
                        });
                    }

                    // Хук для модулей (например, SubD Crease для ребер)
                    if (S.ModuleSystem && typeof S.ModuleSystem.notifyEditModeRow === 'function') {
                        S.ModuleSystem.notifyEditModeRow(rowEl, node);
                    }

                    return null;
                },
                onRowClick: (node, e, toggleFn, rowEl) => {
                    if (e.target && typeof e.target.closest === 'function' && e.target.closest('input, button')) {
                        return true;
                    }
                    if (node.type === 'preset_item') {
                        if (S.applyPresetByName) S.applyPresetByName(node.presetName);
                        return true;
                    }
                    if (node.type === 'subcategory' && (e.ctrlKey || e.metaKey)) {
                        if (node.children && node.children.length > 0 && window.PCMC_Editor) {
                            const targets = node.children.map(child => ({
                                type: child.subType,
                                bodyVersionId: child.vId,
                                entityId: child.itemId
                            }));
                            const Bridge = window.PCMC_Editor;
                            if (Bridge.selectSubGeometryBatch) {
                                Bridge.selectSubGeometryBatch(targets, true);
                            }
                        }
                        return true;
                    }
                    if (node.type === 'item') {
                        selectTreeItem(node, e);
                        return true;
                    }

                    toggleFn();

                    const isNowCollapsed = node.isCollapsed;
                    const key = getNodeKey(node);

                    if (node.type === 'presets_root') {
                        if (isNowCollapsed) S.STATE.expandedNodes.delete('presets_root');
                        else S.STATE.expandedNodes.add('presets_root');
                    } else if (node.type === 'presets_subcategory') {
                        const subcatKey = 'presets_category:' + node.subType;
                        if (isNowCollapsed) S.STATE.expandedNodes.delete(subcatKey);
                        else S.STATE.expandedNodes.add(subcatKey);
                    } else if (node.level === 2) {
                        const subcatKey = 'subcategory:' + node.vId + ':' + node.subType;
                        if (isNowCollapsed) S.STATE.expandedNodes.delete(subcatKey);
                        else S.STATE.expandedNodes.add(subcatKey);
                    } else {
                        if (isNowCollapsed) {
                            S.STATE.collapsedNodes.add(key);
                        } else {
                            S.STATE.collapsedNodes.delete(key);
                        }
                    }
                    return true;
                },
                defaultExpanded: true
            });
        } else {
            editTreeViewInstance.render(treeData);
        }

        if (targetScrollTop > 0 && container.scrollTop !== targetScrollTop) {
            container.scrollTop = targetScrollTop;
        }
        if (container.scrollTop > 0) {
            S.STATE.editModeScrollTop = container.scrollTop;
        }

        if (typeof updateEditModeColors === 'function') {
            updateEditModeColors();
        }
    }

    // Регистрация вкладки Edit Mode в Tab Manager
    if (P.registerTab) {
        P.registerTab({
            id: 'edit_mode',
            title: S.t('lbl_modifiers') || 'Modifiers',
            icon: 'Outliner-edit',
            order: 10,
            isAvailable: () => Boolean(window.PCMC_Editor || (P.hasActiveModifiers && P.hasActiveModifiers())),
            mount: function (container) {
                container.id = 'pcmc-edit-mode-container';
                container.style.minHeight = '0';
                container.style.height = '100%';
                container.style.overscrollBehavior = 'contain';
                container.addEventListener('scroll', () => {
                    if (container.scrollTop > 0) S.STATE.editModeScrollTop = container.scrollTop;
                }, { passive: true });
            },
            onActivate: function (container) {
                const Bridge = window.PCMC_Editor;
                if (Bridge && Bridge.overlay && typeof Bridge.overlay.init === 'function') {
                    Bridge.overlay.init();
                }
                updateEditModeContent();
                if (container && S.STATE.editModeScrollTop > 0 && container.scrollTop !== S.STATE.editModeScrollTop) {
                    container.scrollTop = S.STATE.editModeScrollTop;
                }
            },
            onDeactivate: function (container) {
                if (container && container.scrollTop > 0) {
                    S.STATE.editModeScrollTop = container.scrollTop;
                }
                const Bridge = window.PCMC_Editor;
                if (Bridge && Bridge.overlay && Bridge.overlay.clearChannel) {
                    Bridge.overlay.clearChannel('outliner_hover');
                    Bridge.overlay.clearChannel('outliner_preset_hover');
                }
            }
        });
    }

    S.updateEditModeColors = updateEditModeColors;
    S.scheduleEditModeUpdate = scheduleEditModeUpdate;
    S.updateEditModeContent = updateEditModeContent;
    S.getTypeKeyFromLetter = getTypeKeyFromLetter;
    S.syncExpandedNodesFromDOM = syncExpandedNodesFromDOM;
})();

