// #outliner/outliner_presets.js
// Управление пресетами саб-геометрии Outliner_Groups с хранением в Mods_data/Storage
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};

    // Миграция старых пресетов из localStorage (один раз)
    if (S.Storage) {
        S.Storage.migrateFromLocalStorage('pcmc_editor_presets_v1', S.CONFIG.PRESETS_FILE);
    }

    function getStoredPresets() {
        if (!S.Storage) return {};
        return S.Storage.get(S.CONFIG.PRESETS_FILE, {}) || {};
    }

    function saveStoredPresets(presets) {
        if (S.Storage) {
            S.Storage.set(S.CONFIG.PRESETS_FILE, presets);
        }
    }

    function getIcon(name, fallback = '') {
        if (window.PCMC_IconManager) {
            return window.PCMC_IconManager.getIcon(name, '', fallback);
        }
        return fallback;
    }

    function showInputDialog(title, text, defaultValue, callback) {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.5); z-index:100100; display:flex; justify-content:center; align-items:center;';

        const win = document.createElement('div');
        win.className = 'pcmc-window';
        win.style.cssText = 'width:350px; padding:20px; box-shadow:0 10px 40px rgba(0,0,0,0.8); display:flex; flex-direction:column; gap:12px;';

        const h3 = document.createElement('h3');
        h3.textContent = title;
        h3.style.margin = '0';

        const p = document.createElement('p');
        p.textContent = text;
        p.style.cssText = 'font-size:12px; color:rgb(var(--neutral-300)); margin:0;';

        const input = document.createElement('input');
        input.type = 'text';
        input.value = defaultValue;
        input.className = 'pcmc-input';
        input.style.width = '100%';
        if (window.PCMC_UI && window.PCMC_UI.preventGlobalHotkeys) {
            window.PCMC_UI.preventGlobalHotkeys(input);
        }

        const btnRow = document.createElement('div');
        btnRow.style.cssText = 'display:flex; justify-content:flex-end; gap:8px; margin-top:8px;';

        const btnCancel = document.createElement('button');
        btnCancel.textContent = S.t('btn_cancel') || 'Cancel';
        btnCancel.className = 'pcmc-btn';
        btnCancel.onclick = () => { overlay.remove(); };

        const btnOk = document.createElement('button');
        btnOk.textContent = S.t('btn_yes') || 'OK';
        btnOk.className = 'pcmc-btn pcmc-btn-primary';
        btnOk.onclick = () => {
            const val = input.value.trim();
            if (val) {
                overlay.remove();
                callback(val);
            }
        };

        input.onkeydown = (e) => {
            if (e.key === 'Enter') {
                btnOk.click();
            } else if (e.key === 'Escape') {
                btnCancel.click();
            }
        };

        btnRow.append(btnCancel, btnOk);
        win.append(h3, p, input, btnRow);
        overlay.appendChild(win);
        document.body.appendChild(overlay);
        setTimeout(() => input.focus(), 50);
    }

    function initiateRenamePreset(oldName, rowEl) {
        const nameEl = rowEl.querySelector('.pcmc-tree-name');
        if (!nameEl) return;

        nameEl.innerHTML = '';
        nameEl.style.display = 'flex';
        nameEl.style.alignItems = 'center';

        const input = document.createElement('input');
        input.type = 'text';
        input.value = oldName;
        input.className = 'pcmc-input';
        input.style.cssText = 'flex-grow: 1; min-width: 50px; font-size: 11px; padding: 2px 4px;';
        if (window.PCMC_UI && window.PCMC_UI.preventGlobalHotkeys) {
            window.PCMC_UI.preventGlobalHotkeys(input);
        }

        let hasFinished = false;

        const confirmRename = () => {
            if (hasFinished) return;
            hasFinished = true;

            const newName = input.value.trim();
            if (newName && newName !== oldName) {
                const docKey = S.getDocKey();
                const allPresets = getStoredPresets();
                if (allPresets[docKey] && allPresets[docKey][oldName]) {
                    allPresets[docKey][newName] = allPresets[docKey][oldName];
                    delete allPresets[docKey][oldName];
                    saveStoredPresets(allPresets);
                }
            }
            input.remove();
            if (S.updateEditModeContent) S.updateEditModeContent();
        };

        const cancelRename = () => {
            if (hasFinished) return;
            hasFinished = true;
            input.remove();
            if (S.updateEditModeContent) S.updateEditModeContent();
        };

        input.onkeydown = (e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
                confirmRename();
            } else if (e.key === 'Escape') {
                cancelRename();
            }
        };
        input.onkeyup = (e) => e.stopPropagation();
        input.onkeypress = (e) => e.stopPropagation();
        input.onblur = () => {
            confirmRename();
        };

        nameEl.appendChild(input);
        setTimeout(() => input.focus(), 50);

        const stopProp = (e) => e.stopPropagation();
        ['mousedown', 'mouseup', 'click', 'pointerdown', 'pointerup'].forEach(evName => {
            input.addEventListener(evName, stopProp);
        });

        const delBtn = rowEl.querySelector('.pcmc-delete-preset-btn');
        if (delBtn) delBtn.style.setProperty('display', 'none', 'important');
    }

    function getSubGeometryPaths(typeKey, versionId, itemId) {
        const paths = [];
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return paths;
        try {
            const item = Bridge.lookupItem(versionId);
            if (!item || !item.model) return paths;
            const modelObj = item.model;

            if (typeKey === 'face') {
                const faces = Bridge.safeGetFaces(modelObj);
                const face = faces.find(f => f.Id() === itemId);
                if (face) {
                    const faceEdges = Bridge.safeGetEdges(face);
                    faceEdges.forEach(edge => {
                        paths.push(Bridge.getEdgePoints(edge, 15));
                    });
                }
            } else if (typeKey === 'edge') {
                const edges = Bridge.safeGetEdges(modelObj);
                const edge = edges.find(e => e.Id() === itemId);
                if (edge) {
                    paths.push(Bridge.getEdgePoints(edge, 25));
                }
            } else if (typeKey === 'vertex') {
                const vertices = Bridge.safeGetVertices(modelObj);
                const vertex = vertices.find(v => v.Id() === itemId);
                if (vertex) {
                    const p = vertex.GetPoint();
                    const arr = new Float32Array(3);
                    arr[0] = p.x; arr[1] = p.y; arr[2] = p.z;
                    paths.push(arr);
                }
            } else if (typeKey === 'curveCV' || typeKey === 'shellCV') {
                const cvsCol = item.cvs || (item.view && (item.view.cvs || item.view._cvs));
                if (cvsCol) {
                    let pt = null;
                    if (typeof cvsCol.GetPoints === 'function') {
                        try {
                            if (typeof cvsCol.GetIds === 'function') {
                                const ids = Bridge.getGroupItems(cvsCol.GetIds());
                                const idx = ids.indexOf(itemId);
                                if (idx !== -1) {
                                    const pts = cvsCol.GetPoints();
                                    pt = typeof pts.Get === 'function' ? pts.Get(idx) : pts[idx];
                                }
                            }
                        } catch (e) { }
                    }
                    if (!pt) {
                        try {
                            const cvObj = typeof cvsCol.get === 'function' ? cvsCol.get(itemId) : (typeof cvsCol.lookup === 'function' ? cvsCol.lookup(itemId) : null);
                            if (cvObj && cvObj.position) pt = cvObj.position;
                        } catch (e) { }
                    }
                    if (pt) {
                        const arr = new Float32Array(3);
                        arr[0] = typeof pt.x === 'function' ? pt.x() : (pt.x !== undefined ? pt.x : pt[0]);
                        arr[1] = typeof pt.y === 'function' ? pt.y() : (pt.y !== undefined ? pt.y : pt[1]);
                        arr[2] = typeof pt.z === 'function' ? pt.z() : (pt.z !== undefined ? pt.z : pt[2]);
                        paths.push(arr);
                    }
                }
            }
        } catch (e) {
            console.error('[Outliner_Groups getSubGeometryPaths Error]', e);
        }
        return paths;
    }

    function buildPresetsTree() {
        const docKey = S.getDocKey();
        const allPresets = getStoredPresets();
        const docPresets = allPresets[docKey] || {};

        const subcategories = [
            { name: "Faces", type: "face" },
            { name: "Edges", type: "edge" },
            { name: "ShellCVs", type: "shellCV" },
            { name: "Vertices", type: "vertex" },
            { name: "CurveCVs", type: "curveCV" }
        ];

        const children = subcategories.map(sub => {
            const subKey = 'presets_category:' + sub.type;
            const subChildren = [];

            Object.keys(docPresets).forEach(name => {
                const presetData = docPresets[name];
                let belongs = false;
                Object.keys(presetData).forEach(dbKey => {
                    if (presetData[dbKey].some(item => item.type === sub.type)) {
                        belongs = true;
                    }
                });

                if (belongs) {
                    subChildren.push({
                        name: name,
                        isFolder: false,
                        level: 2,
                        type: "preset_item",
                        presetName: name,
                        subType: sub.type,
                        className: 'pcmc-tree-item hover:bg-black-200-alpha hover:rounded-t hover:rounded-b'
                    });
                }
            });

            return {
                name: `${sub.name} (${subChildren.length})`,
                isFolder: true,
                level: 1,
                type: "presets_subcategory",
                subType: sub.type,
                isCollapsed: !S.STATE.expandedNodes.has(subKey),
                children: subChildren,
                count: subChildren.length,
                className: 'pcmc-tree-folder hover:bg-black-200-alpha hover:rounded-t hover:rounded-b'
            };
        }).filter(node => node.count > 0);

        const rootKey = 'presets_root';
        return {
            name: "Presets",
            isFolder: true,
            level: 0,
            type: "presets_root",
            isCollapsed: !S.STATE.expandedNodes.has(rootKey),
            children: children,
            className: 'pcmc-tree-folder hover:bg-black-200-alpha hover:rounded-t hover:rounded-b'
        };
    }

    function initiateSavePreset() {
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return;
        const selectedIds = Bridge.getSelectedIds();
        if (selectedIds.length === 0) {
            if (window.PCMC_UI && window.PCMC_UI.showToast) {
                window.PCMC_UI.showToast("Selection is empty!", "warning");
            }
            return;
        }

        const types = new Set();
        selectedIds.forEach(id => {
            const parts = id.split(':');
            if (parts.length < 2) return;
            const match = parts[1].match(/^(\d+)([fevc])(\d+)$/i);
            if (!match) return;
            const versionId = parseInt(match[1], 10);
            const letter = match[2].toLowerCase();
            const typeKey = S.getTypeKeyFromLetter ? S.getTypeKeyFromLetter(letter, versionId) : null;
            if (typeKey) types.add(typeKey);
        });

        if (types.size === 0) {
            if (window.PCMC_UI && window.PCMC_UI.showToast) {
                window.PCMC_UI.showToast("No subgeometry selected!", "warning");
            }
            return;
        }

        const order = ["face", "edge", "shellCV", "vertex", "curveCV"];
        const topmostType = order.find(t => types.has(t));

        showInputDialog(
            S.t('prompt_preset_title') || "Save Preset",
            S.t('prompt_preset_text') || "Enter preset name:",
            "",
            (name) => {
                const presetData = {};
                let count = 0;

                selectedIds.forEach(fullId => {
                    const parts = fullId.split(':');
                    if (parts.length < 2) return;
                    const match = parts[1].match(/^(\d+)([fevc])(\d+)$/i);
                    if (!match) return;

                    const versionId = parseInt(match[1], 10);
                    const typeLetter = match[2].toLowerCase();
                    const entityId = parseInt(match[3], 10);

                    const item = Bridge.lookupItem(versionId);
                    if (!item || !item.model) return;

                    const dbKey = Bridge.nodes.item2key(item.view);
                    if (dbKey === undefined || dbKey === null) return;

                    const typeKey = S.getTypeKeyFromLetter ? S.getTypeKeyFromLetter(typeLetter, versionId) : null;
                    if (!typeKey) return;

                    let pid = null;
                    if (typeKey === 'face') {
                        const faces = Bridge.safeGetFaces(item.model);
                        const face = faces.find(f => f.Id() === entityId);
                        if (face && typeof face.GetIdentifier === 'function') pid = face.GetIdentifier();
                    } else if (typeKey === 'edge') {
                        const edges = Bridge.safeGetEdges(item.model);
                        const edge = edges.find(e => e.Id() === entityId);
                        if (edge && typeof edge.GetIdentifier === 'function') pid = edge.GetIdentifier();
                    }

                    if (pid === null) {
                        pid = entityId;
                    }

                    if (!presetData[dbKey]) presetData[dbKey] = [];
                    presetData[dbKey].push({
                        type: typeKey,
                        pid: pid
                    });
                    count++;
                });

                if (count > 0) {
                    const allPresets = getStoredPresets();
                    const docKey = S.getDocKey();
                    if (!allPresets[docKey]) allPresets[docKey] = {};
                    allPresets[docKey][name] = presetData;
                    saveStoredPresets(allPresets);

                    if (window.PCMC_UI && window.PCMC_UI.showToast) {
                        window.PCMC_UI.showToast(`Preset "${name}" saved!`, "success");
                    }

                    if (S.syncExpandedNodesFromDOM) S.syncExpandedNodesFromDOM();
                    S.STATE.expandedNodes.add('presets_root');
                    S.STATE.expandedNodes.add('presets_category:' + topmostType);
                    if (S.updateEditModeContent) S.updateEditModeContent(true);
                }
            }
        );
    }

    function updatePresetByName(name) {
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return;
        const selectedIds = Bridge.getSelectedIds();
        if (selectedIds.length === 0) {
            if (window.PCMC_UI && window.PCMC_UI.showToast) {
                window.PCMC_UI.showToast("Selection is empty!", "warning");
            }
            return;
        }

        const types = new Set();
        selectedIds.forEach(id => {
            const parts = id.split(':');
            if (parts.length < 2) return;
            const match = parts[1].match(/^(\d+)([fevc])(\d+)$/i);
            if (!match) return;
            const versionId = parseInt(match[1], 10);
            const letter = match[2].toLowerCase();
            const typeKey = S.getTypeKeyFromLetter ? S.getTypeKeyFromLetter(letter, versionId) : null;
            if (typeKey) types.add(typeKey);
        });

        if (types.size === 0) {
            if (window.PCMC_UI && window.PCMC_UI.showToast) {
                window.PCMC_UI.showToast("No subgeometry selected!", "warning");
            }
            return;
        }

        const order = ["face", "edge", "shellCV", "vertex", "curveCV"];
        const topmostType = order.find(t => types.has(t));

        const presetData = {};
        let count = 0;

        selectedIds.forEach(fullId => {
            const parts = fullId.split(':');
            if (parts.length < 2) return;
            const match = parts[1].match(/^(\d+)([fevc])(\d+)$/i);
            if (!match) return;

            const versionId = parseInt(match[1], 10);
            const typeLetter = match[2].toLowerCase();
            const entityId = parseInt(match[3], 10);

            const item = Bridge.lookupItem(versionId);
            if (!item || !item.model) return;

            const dbKey = Bridge.nodes.item2key(item.view);
            if (dbKey === undefined || dbKey === null) return;

            const typeKey = S.getTypeKeyFromLetter ? S.getTypeKeyFromLetter(typeLetter, versionId) : null;
            if (!typeKey) return;

            let pid = null;
            if (typeKey === 'face') {
                const faces = Bridge.safeGetFaces(item.model);
                const face = faces.find(f => f.Id() === entityId);
                if (face && typeof face.GetIdentifier === 'function') pid = face.GetIdentifier();
            } else if (typeKey === 'edge') {
                const edges = Bridge.safeGetEdges(item.model);
                const edge = edges.find(e => e.Id() === entityId);
                if (edge && typeof edge.GetIdentifier === 'function') pid = edge.GetIdentifier();
            }

            if (pid === null) {
                pid = entityId;
            }

            if (!presetData[dbKey]) presetData[dbKey] = [];
            presetData[dbKey].push({
                type: typeKey,
                pid: pid
            });
            count++;
        });

        if (count > 0) {
            const allPresets = getStoredPresets();
            const docKey = S.getDocKey();
            if (!allPresets[docKey]) allPresets[docKey] = {};
            allPresets[docKey][name] = presetData;
            saveStoredPresets(allPresets);

            if (window.PCMC_UI && window.PCMC_UI.showToast) {
                window.PCMC_UI.showToast(`Preset "${name}" updated!`, "success");
            }

            if (S.syncExpandedNodesFromDOM) S.syncExpandedNodesFromDOM();
            S.STATE.expandedNodes.add('presets_root');
            S.STATE.expandedNodes.add('presets_category:' + topmostType);
            if (S.updateEditModeContent) S.updateEditModeContent(true);
        }
    }

    async function applyPresetByName(name) {
        const Bridge = window.PCMC_Editor;
        if (!Bridge) return;

        const docKey = S.getDocKey();
        const allPresets = getStoredPresets();
        const docPresets = allPresets[docKey] || {};
        const presetData = docPresets[name];
        if (!presetData) return;

        const bodyDbKeys = Object.keys(presetData);
        if (bodyDbKeys.length === 0) return;

        const getActiveFilterGroups = (modes) => {
            return {
                solid: modes.some(m => [4, 5, 6].includes(m)),
                face: modes.some(m => [2, 3].includes(m)),
                edge: modes.some(m => [0, 7].includes(m)),
                cp: modes.some(m => [8, 9, 10].includes(m))
            };
        };

        const applyFilterGroups = (target) => {
            var base = null;
            if (target.solid) base = 'solid';
            else if (target.face) base = 'face';
            else if (target.edge) base = 'edge';
            else if (target.cp) base = 'control-point';

            if (!base) {
                Bridge.setSelectionMode("selection:mode:set:default");
                return;
            }

            Bridge.setSelectionMode("selection:mode:set:" + base);

            if (base !== 'solid' && target.solid) Bridge.setSelectionMode("selection:mode:toggle:solid");
            if (base !== 'face' && target.face) Bridge.setSelectionMode("selection:mode:toggle:face");
            if (base !== 'edge' && target.edge) Bridge.setSelectionMode("selection:mode:toggle:edge");
            if (base !== 'control-point' && target.cp) Bridge.setSelectionMode("selection:mode:toggle:control-point");
        };

        const originalModes = Bridge.getSelectionMode ? Bridge.getSelectionMode() : [];
        const originalGroups = getActiveFilterGroups(originalModes);

        applyFilterGroups({ solid: false, face: true, edge: true, cp: true });

        window.__editor.selection.selected.removeAll();
        if (Bridge.selectedViaInspector) Bridge.selectedViaInspector.clear();

        let selectCount = 0;
        const bodies = Bridge.getAllBodies ? Bridge.getAllBodies() : [];

        const findBody = (targetDbKey) => {
            for (let k = 0; k < bodies.length; k++) {
                const b = bodies[k];
                if (b && b.view && Bridge.nodes.item2key(b.view) === targetDbKey) return b;
            }
            return null;
        };

        const oldListener = window.__pcmc_panel_listener;
        if (oldListener) {
            try { Bridge.offSignal('selectionChanged', oldListener); } catch (err) { }
        }

        try {
            const targets = [];
            for (let k = 0; k < bodyDbKeys.length; k++) {
                const dbKey = parseInt(bodyDbKeys[k], 10);
                const savedItems = presetData[dbKey];
                const body = findBody(dbKey);

                if (!body || !body.view || !body.model) continue;

                const versionId = body.view.userData.versionId;
                let faces = null;
                let edges = null;

                for (let m = 0; m < savedItems.length; m++) {
                    const target = savedItems[m];
                    let foundEntity = null;

                    if (target.type === 'face') {
                        if (!faces) faces = Bridge.safeGetFaces(body.model);
                        foundEntity = faces.find(f => typeof f.GetIdentifier === 'function' ? f.GetIdentifier() === target.pid : f.Id() === target.pid);
                    } else if (target.type === 'edge') {
                        if (!edges) edges = Bridge.safeGetEdges(body.model);
                        foundEntity = edges.find(e => typeof e.GetIdentifier === 'function' ? e.GetIdentifier() === target.pid : e.Id() === target.pid);
                    } else {
                        targets.push({ type: target.type, bodyVersionId: versionId, entityId: target.pid });
                        selectCount++;
                        continue;
                    }

                    if (foundEntity) {
                        targets.push({ type: target.type, bodyVersionId: versionId, entityId: foundEntity.Id() });
                        selectCount++;
                    }
                }
            }
            if (targets.length > 0) {
                await Bridge.selectSubGeometryBatch(targets, false);
            }
        } finally {
            applyFilterGroups(originalGroups);
            if (oldListener) {
                try { Bridge.onSelectionChanged(oldListener); } catch (err) { }
                oldListener();
            }
        }
    }

    S.getStoredPresets = getStoredPresets;
    S.saveStoredPresets = saveStoredPresets;
    S.getIcon = getIcon;
    S.showInputDialog = showInputDialog;
    S.initiateRenamePreset = initiateRenamePreset;
    S.getSubGeometryPaths = getSubGeometryPaths;
    S.buildPresetsTree = buildPresetsTree;
    S.initiateSavePreset = initiateSavePreset;
    S.updatePresetByName = updatePresetByName;
    S.applyPresetByName = applyPresetByName;
})();

