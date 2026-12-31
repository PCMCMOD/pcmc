// PCMC Editor — Selection Module
// Выделение: getSelected*, selectSubGeometry, mode/types, hovered, selectedViaInspector
(function () {
    var B = window.PCMC_Editor;
    if (!B) { console.error('[pcmc_editor_selection] Bridge not found'); return; }

    B._registerModule('selection', {
        mount: function (Bridge) {

            Bridge.selectedViaInspector = new Set();

            // ── SELECTION STATE ──────────────────────────────────────────────

            Bridge.getSelected = function () {
                try { return Bridge._editor.selection.selected; } catch (e) { return null; }
            };

            Bridge.getSelectedIds = function () {
                try { return [...Bridge._editor.selection.selected.ids]; } catch (e) { return []; }
            };

            Bridge.setSelectionMode = function (modeName) {
                try {
                    var canvas = document.querySelector('canvas') || document.body;
                    var mockEvt = { preventDefault: function () { }, stopPropagation: function () { } };
                    Bridge._editor.keymaps.dispatchCommandEvent(modeName, canvas, mockEvt);
                } catch (e) {
                    console.error('[PCMC_Bridge] Failed to set selection mode:', e);
                }
            };

            Bridge.getHovered = function () {
                try { return Bridge._editor.selection.hovered; } catch (e) { return null; }
            };

            Bridge.getSelectionMode = function () {
                try { return [...Bridge._editor.selection.mode]; } catch (e) { return []; }
            };

            Bridge.getSelectionTypes = function () {
                try {
                    var s = Bridge._editor.selection.selected;
                    var types = [];
                    if ([...s.solidIds].length) types.push('solid');
                    if ([...s.sheetIds].length) types.push('sheet');
                    if ([...s.faceIds].length) types.push('face');
                    if ([...s.edgeIds].length) types.push('edge');
                    if ([...s.curveIds].length) types.push('curve');
                    if ([...s.segmentIds].length) types.push('segment');
                    if ([...s.curveVertexIds].length) types.push('curveVertex');
                    if ([...s.curveCvIds].length) types.push('curveCV');
                    if ([...s.shellCvIds].length) types.push('shellCV');
                    if ((s.emptyIds && [...s.emptyIds].length) || (s.empties && [...s.empties].length)) types.push('mesh');
                    return types;
                } catch (e) { return []; }
            };

            Bridge.getSelectedSolids = function () { try { return [...Bridge._editor.selection.selected.solids]; } catch (e) { return []; } };
            Bridge.getSelectedSheets = function () { try { return [...Bridge._editor.selection.selected.sheets]; } catch (e) { return []; } };
            Bridge.getSelectedFaces = function () { try { return [...Bridge._editor.selection.selected.faces]; } catch (e) { return []; } };
            Bridge.getSelectedEdges = function () { try { return [...Bridge._editor.selection.selected.edges]; } catch (e) { return []; } };
            Bridge.getSelectedCurves = function () { try { return [...Bridge._editor.selection.selected.curves]; } catch (e) { return []; } };
            Bridge.getSelectedMeshes = function () {
                try {
                    var s = Bridge._editor.selection.selected;
                    if (!s) return [];
                    var res = [];
                    var seen = new Set();
                    if (s.empties) {
                        [...s.empties].forEach(function (e) {
                            if (e && (e.constructor?.name === 'Empties_ObjectEmpty' || e.mesh || e.userData?.isMesh)) {
                                seen.add(e);
                                res.push(e);
                            }
                        });
                    }
                    if (s.emptyIds && Bridge.lookupEmpty) {
                        [...s.emptyIds].forEach(function (id) {
                            var found = Bridge.lookupEmpty(id);
                            if (found && found.view && !seen.has(found.view)) {
                                seen.add(found.view);
                                res.push(found.view);
                            }
                        });
                    }
                    return res;
                } catch (e) { return []; }
            };

            // ── PROGRAMMATIC SELECTION ───────────────────────────────────────

            Bridge.selectSubGeometry = async function (type, bodyVersionId, entityId, append) {
                var _util = Bridge._modules.utils;

                // Резолвим конструктор команды из реестра команд
                var ClickCmd = Bridge._ClickChangeSelectionCommand;
                if (!ClickCmd) {
                    try {
                        var registry = Bridge._editor.registry;
                        if (registry && registry.registeredCommands) {
                            ClickCmd = registry.registeredCommands.get('ClickChangeSelectionCommand');
                            if (!ClickCmd) {
                                for (var cmdVal of registry.registeredCommands.values()) {
                                    if (cmdVal && cmdVal.name === 'ClickChangeSelectionCommand') {
                                        ClickCmd = cmdVal;
                                        break;
                                    }
                                }
                            }
                        }
                    } catch (e) { }
                    if (ClickCmd) {
                        Bridge._ClickChangeSelectionCommand = ClickCmd;
                    }
                }

                if (!ClickCmd) {
                    console.warn("[PCMC_Bridge] ClickChangeSelectionCommand constructor not captured yet. Click manually once.");
                    return false;
                }

                var item = Bridge.lookupItem(bodyVersionId);
                if (!item || !item.view) return false;

                var view = item.view;
                var targetViewObj = null;
                var activeGroup = null;

                // Управляем selectedViaInspector для отслеживания источника выбора
                var letter = '';
                if (type === 'face') letter = 'f';
                else if (type === 'edge') letter = 'e';
                else if (type === 'vertex') letter = 'v';
                else if (type === 'curveCV' || type === 'shellCV') letter = 'c';
                var idStr = bodyVersionId + letter + entityId;

                if (!append) {
                    Bridge.selectedViaInspector.clear();
                    Bridge.selectedViaInspector.add(idStr);
                } else {
                    var selectedIds = Bridge.getSelectedIds();
                    var isAlreadySelected = selectedIds.some(function (id) {
                        var parts = id.split(':');
                        return parts.length >= 2 && parts[1] === idStr;
                    });
                    if (isAlreadySelected) {
                        Bridge.selectedViaInspector.delete(idStr);
                    } else {
                        Bridge.selectedViaInspector.add(idStr);
                    }
                }

                if (type === 'face' || type === 'edge') {
                    // 1. Ищем в LOD-группах
                    if (view._lods) {
                        var lodsArr = Bridge.getGroupItems(view._lods);
                        for (var i = 0; i < lodsArr.length; i++) {
                            var l = lodsArr[i];
                            var group = type === 'face' ? l.faces : l.edges;
                            if (!group) continue;
                            var items = Bridge.getGroupItems(group);
                            var found = items.find(function (it) { return it.entityId === entityId; });
                            if (found) {
                                targetViewObj = found;
                                activeGroup = group;
                                if (l.visible) break;
                            }
                        }
                    }

                    // 2. Если LOD-групп нет (или не нашли), ищем напрямую в view.faces / view.edges
                    if (!targetViewObj) {
                        var group = type === 'face' ? view.faces : view.edges;
                        if (group) {
                            var items = Bridge.getGroupItems(group);
                            targetViewObj = items.find(function (it) { return it.entityId === entityId; });
                            activeGroup = group;
                        }
                    }

                    var currentModes = Bridge.getSelectionMode();
                    var modeChanged = false;
                    if (type === 'face') {
                        if (!currentModes.includes(2) && !currentModes.includes(3)) {
                            Bridge.setSelectionMode("selection:mode:set:face");
                            modeChanged = true;
                        }
                    } else {
                        if (!currentModes.includes(0) && !currentModes.includes(7)) {
                            Bridge.setSelectionMode("selection:mode:set:edge");
                            modeChanged = true;
                        }
                    }
                } else if (type === 'curve') {
                    var segments = Bridge.getGroupItems(view.segments);
                    if (segments.length === 0) return false;
                    targetViewObj = segments[0];
                    var currentModes = Bridge.getSelectionMode();
                    var modeChanged = false;
                    if (!currentModes.includes(0) && !currentModes.includes(7)) {
                        Bridge.setSelectionMode("selection:mode:set:edge");
                        modeChanged = true;
                    }
                } else if (type === 'vertex' || type === 'curveCV' || type === 'shellCV') {
                    var group = null;
                    var lod = null;
                    if (view._lods) {
                        var lodsArr = Bridge.getGroupItems(view._lods);
                        lod = lodsArr.find(function (l) { return l.visible; }) || lodsArr[0];
                    }

                    if (type === 'vertex') {
                        group = view._vertices || (lod && lod.vertices);
                    } else if (type === 'curveCV' || type === 'shellCV') {
                        group = view.cvs || view._cvs || (lod && lod.cvs);
                    }

                    if (group) {
                        var items = Bridge.getGroupItems(group);
                        targetViewObj = items.find(function (item) {
                            return item.entityId === entityId || item.id === entityId;
                        });
                    }

                    if (!targetViewObj && item.model) {
                        if (type === 'vertex' && typeof item.model.GetVertices === 'function') {
                            var vertices = _util.safeGetVertices(item.model);
                            targetViewObj = vertices.find(function (v) { return v.Id() === entityId; });
                        } else if (type === 'curveCV' || type === 'shellCV') {
                            var cvsCol = view.cvs || view._cvs || (lod && lod.cvs);
                            if (cvsCol) {
                                try {
                                    targetViewObj = typeof cvsCol.lookup === 'function' ? cvsCol.lookup(entityId) : cvsCol.get(entityId);
                                } catch (e) { }
                            }
                        }
                    }

                    var currentModes = Bridge.getSelectionMode();
                    var modeChanged = false;
                    if (!currentModes.includes(8) && !currentModes.includes(9) && !currentModes.includes(10)) {
                        Bridge.setSelectionMode("selection:mode:set:control-point");
                        modeChanged = true;
                    }
                }

                if (modeChanged) {
                    await new Promise(function (resolve) { setTimeout(resolve, 80); });
                }

                if (!targetViewObj) return false;

                var isBeta = Bridge.isBeta;

                // На бете привязываем родительское тело
                if (isBeta && targetViewObj && !targetViewObj.parent) {
                    targetViewObj.parent = view;
                }


                // На стабильной версии реконструируем ThreeJS-иерархию
                var parentGroup = targetViewObj.parent;
                if (!isBeta) {
                    if (type === 'face' || type === 'edge' || type === 'curve') {
                        if (parentGroup) {
                            parentGroup.parent = view;
                            try { parentGroup.parentItem = view; } catch (_) {}
                            targetViewObj.parent = parentGroup;
                        }
                        try { targetViewObj.parentItem = view; } catch (_) {}
                    } else {
                        try { targetViewObj.parentItem = view; } catch (_) {}
                        targetViewObj.parent = undefined;
                    }
                }

                // Создаем и запускаем команду
                var cmd = new ClickCmd(Bridge._editor);
                var vp = Bridge.getViewport();
                var Vector3Constructor = vp.camera.position.constructor;

                // Вычисляем 3D-центр/midpoint для точной проекции клика в WASM
                var midPoint = null;
                if (item.model) {
                    try {
                        if (type === 'face') {
                            var faces = _util.safeGetFaces(item.model);
                            var face = faces.find(function (f) { return f.Id() === entityId; });
                            if (face) {
                                var mid = face.FindMidpoint();
                                var rawPt = mid.position || mid;
                                midPoint = _util.formatPt(rawPt);
                            }
                        } else if (type === 'edge') {
                            var edges = _util.safeGetEdges(item.model);
                            var edge = edges.find(function (e) { return e.Id() === entityId; });
                            if (edge) {
                                midPoint = _util.formatPt(edge.GetPoint(0.5));
                            }
                        } else if (type === 'vertex') {
                            var vertices = _util.safeGetVertices(item.model);
                            var vertex = vertices.find(function (v) { return v.Id() === entityId; });
                            if (vertex) {
                                midPoint = _util.formatPt(vertex.GetPoint());
                            }
                        }
                    } catch (e) { }
                }

                if (!midPoint && targetViewObj) {
                    try {
                        var rawPt = targetViewObj.position || (typeof targetViewObj.GetPoint === 'function' && targetViewObj.GetPoint());
                        if (rawPt) {
                            midPoint = _util.formatPt(rawPt);
                        }
                    } catch (e) { }
                }

                var clickPoint = new Vector3Constructor(0, 0, 0);
                if (midPoint) {
                    clickPoint.set(midPoint.x, midPoint.y, midPoint.z);
                }

                var interObj = {
                    distance: 5.7069,
                    distance2d: 3.0e-8,
                    point: clickPoint,
                    object: targetViewObj,
                    topologyItem: targetViewObj
                };

                // Для беты дополняем свойства пересечения
                if (isBeta) {
                    interObj.pointOnLine = clickPoint.clone();
                    interObj.distanceToPoint = 0.0;
                }

                cmd.intersection = [interObj];
                cmd.modifier = append ? 1 : 0;
                cmd.option = 0;

                try {
                    await Bridge._editor.executor.exec(cmd);
                    vp.needsRender = true;
                    return true;
                } catch (e) {
                    console.error("[PCMC_Bridge] Programmatic selection failed:", e);
                    return false;
                }
            };

            Bridge.selectSubGeometryBatch = async function (targets, append) {
                if (!targets || targets.length === 0) return false;

                if (targets.length === 1) {
                    var t = targets[0];
                    return await Bridge.selectSubGeometry(t.type, t.bodyVersionId, t.entityId, append);
                }

                var selected = Bridge._editor.selection.selected;
                if (!selected) return false;

                if (!append) {
                    selected.removeAll();
                    Bridge.selectedViaInspector.clear();
                }

                var isBeta = Bridge.isBeta;

                for (var idx = 0; idx < targets.length - 1; idx++) {
                    var target = targets[idx];
                    var item = Bridge.lookupItem(target.bodyVersionId);
                    if (!item || !item.view) continue;

                    var view = item.view;
                    var targetViewObj = null;

                    if (target.type === 'face' || target.type === 'edge') {
                        if (view._lods) {
                            var lodsArr = Bridge.getGroupItems(view._lods);
                            for (var i = 0; i < lodsArr.length; i++) {
                                var l = lodsArr[i];
                                var group = target.type === 'face' ? l.faces : l.edges;
                                if (!group) continue;
                                var items = Bridge.getGroupItems(group);
                                var found = items.find(function (it) { return it.entityId === target.entityId; });
                                if (found) {
                                    targetViewObj = found;
                                    if (l.visible) break;
                                }
                            }
                        }
                        if (!targetViewObj) {
                            var group = target.type === 'face' ? view.faces : view.edges;
                            if (group) {
                                var items = Bridge.getGroupItems(group);
                                targetViewObj = items.find(function (it) { return it.entityId === target.entityId; });
                            }
                        }
                    } else if (target.type === 'vertex' || target.type === 'curveCV' || target.type === 'shellCV') {
                        var group = null;
                        var lod = null;
                        if (view._lods) {
                            var lodsArr = Bridge.getGroupItems(view._lods);
                            lod = lodsArr.find(function (l) { return l.visible; }) || lodsArr[0];
                        }
                        group = (target.type === 'vertex') ? (view._vertices || (lod && lod.vertices)) : (view.cvs || view._cvs || (lod && lod.cvs));
                        if (group) {
                            var items = Bridge.getGroupItems(group);
                            targetViewObj = items.find(function (it) {
                                return it.entityId === target.entityId || it.id === target.entityId;
                            });
                        }
                    }

                    if (!targetViewObj) continue;

                    var parentGroup = targetViewObj.parent;
                    if (isBeta) {
                        if (!targetViewObj.parent) targetViewObj.parent = view;
                    } else {
                        if (target.type === 'face' || target.type === 'edge' || target.type === 'curve') {
                            if (parentGroup) {
                                parentGroup.parent = view;
                                try { parentGroup.parentItem = view; } catch (_) {}
                                targetViewObj.parent = parentGroup;
                            }
                            try { targetViewObj.parentItem = view; } catch (_) {}
                        } else {
                            try { targetViewObj.parentItem = view; } catch (_) {}
                            targetViewObj.parent = undefined;
                        }
                    }

                    var letter = (target.type === 'face') ? 'f' : (target.type === 'edge' ? 'e' : (target.type === 'vertex' ? 'v' : 'c'));
                    var idStr = target.bodyVersionId + letter + target.entityId;
                    Bridge.selectedViaInspector.add(idStr);

                    try {
                        selected.add(targetViewObj);
                    } catch (e) { }
                }

                var last = targets[targets.length - 1];
                return await Bridge.selectSubGeometry(last.type, last.bodyVersionId, last.entityId, true);
            };
        }
    });
})();
