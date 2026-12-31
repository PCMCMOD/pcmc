// PCMC Editor — Database Module
// Доступ к DB: lookupItem, getModel, getAllBodies, getBodyCount
(function () {
    var B = window.PCMC_Editor;
    if (!B) { console.error('[pcmc_editor_database] Bridge not found'); return; }

    B._registerModule('database', {
        mount: function (Bridge) {

            Bridge.getEmptyDbKey = function (emptyOrId) {
                try {
                    if (typeof emptyOrId === 'number') return emptyOrId * 256 + 2;
                    if (!emptyOrId || typeof emptyOrId !== 'object') return null;
                    if (Bridge.nodes && typeof Bridge.nodes.item2key === 'function') {
                        try {
                            var nk = Bridge.nodes.item2key(emptyOrId);
                            if (typeof nk === 'number' && nk > 0) return nk;
                        } catch (e) {}
                    }
                    if (emptyOrId.userData && typeof emptyOrId.userData.dbKey === 'number' && (emptyOrId.userData.dbKey & 255) === 2) {
                        return emptyOrId.userData.dbKey;
                    }
                    var ed = Bridge._editor || window.__editor;
                    var state = ed && ed.db && ed.db.empties && ed.db.empties.store && ed.db.empties.store.active && ed.db.empties.store.active.state;
                    var emptyId = (emptyOrId.simpleId !== undefined) ? emptyOrId.simpleId : emptyOrId.emptyId;
                    if (emptyId === undefined && state && state.id2empty) {
                        state.id2empty.forEach(function (val, k) {
                            if (val === emptyOrId) emptyId = k;
                        });
                    }
                    if (typeof emptyId === 'number') {
                        var dbK = emptyId * 256 + 2;
                        emptyOrId.userData = emptyOrId.userData || {};
                        emptyOrId.userData.dbKey = dbK;
                        emptyOrId.userData.versionId = dbK;
                        emptyOrId.userData.emptyId = emptyId;
                        emptyOrId.userData.isMesh = true;
                        return dbK;
                    }
                } catch (e) {}
                return null;
            };

            Bridge.getItemKey = function (itemOrView) {
                if (!itemOrView) return null;
                var v = itemOrView.view || itemOrView;
                if (v.constructor?.name === 'Empties_ObjectEmpty' || v.userData?.isMesh || itemOrView.isMesh) {
                    return Bridge.getEmptyDbKey(v);
                }
                try {
                    return (Bridge.nodes && Bridge.nodes.item2key) ? Bridge.nodes.item2key(v) : (v.userData?.dbKey || null);
                } catch (e) {
                    return v.userData?.dbKey || null;
                }
            };

            Bridge.getAllMeshes = function () {
                try {
                    var ed = Bridge._editor || window.__editor;
                    var empties = ed && ed.db && ed.db.empties;
                    var state = empties && empties.store && empties.store.active && empties.store.active.state;
                    if (!state || !state.id2empty) return [];
                    var res = [];
                    state.id2empty.forEach(function (emptyObj, emptyId) {
                        if (!emptyObj) return;
                        var cName = emptyObj.constructor ? emptyObj.constructor.name : '';
                        var info = state.id2info ? state.id2info.get(emptyId) : null;
                        if (cName !== 'Empties_ObjectEmpty' && !emptyObj.mesh && (!info || info.tag !== 'Object')) return;
                        var dbKey = emptyId * 256 + 2;
                        try {
                            if (Bridge.nodes && typeof Bridge.nodes.item2key === 'function') {
                                var nk = Bridge.nodes.item2key(emptyObj);
                                if (typeof nk === 'number' && nk > 0) dbKey = nk;
                            }
                        } catch (e) {}
                        var explicitName = null;
                        try {
                            if (Bridge.nodes && typeof Bridge.nodes.getName === 'function') {
                                explicitName = Bridge.nodes.getName(dbKey);
                            }
                        } catch (e) {}
                        var fileBase = (info && info.path)
                            ? String(info.path).split(/[\\/]/).pop()
                            : null;
                        var fileStem = fileBase
                            ? fileBase.replace(/\.[^.]+$/, '')
                            : null;
                        var rawUdName = (emptyObj.userData && typeof emptyObj.userData.name === 'string')
                            ? emptyObj.userData.name.replace(/\.\$\$\$$/, '')
                            : null;
                        var name = explicitName || fileBase || rawUdName || fileStem || ('Mesh ' + emptyId);
                        emptyObj.userData = emptyObj.userData || {};
                        emptyObj.userData.dbKey = dbKey;
                        emptyObj.userData.versionId = dbKey;
                        emptyObj.userData.emptyId = emptyId;
                        emptyObj.userData.isMesh = true;
                        emptyObj.userData.pcmcName = name;
                        if (info) emptyObj.userData.emptyInfo = info;
                        res.push({
                            view: emptyObj,
                            model: emptyObj,
                            isMesh: true,
                            emptyId: emptyId,
                            dbKey: dbKey,
                            versionId: dbKey,
                            name: name,
                            explicitName: explicitName,
                            fileBase: fileBase,
                            fileStem: fileStem,
                            info: info
                        });
                    });
                    return res;
                } catch (e) { return []; }
            };

            Bridge.lookupEmpty = function (idOrKey) {
                try {
                    var num = Number(idOrKey);
                    if (isNaN(num)) return null;
                    var meshes = Bridge.getAllMeshes();
                    for (var i = 0; i < meshes.length; i++) {
                        var m = meshes[i];
                        if (m.dbKey === num || m.versionId === num || m.emptyId === num) return m;
                    }
                    if ((num & 255) === 2 || (num & 255) === 11) {
                        var eid = Math.floor(num / 256);
                        for (var j = 0; j < meshes.length; j++) {
                            if (meshes[j].emptyId === eid) return meshes[j];
                        }
                    }
                } catch (e) {}
                return null;
            };

            Bridge.lookupItem = function (versionId) {
                try {
                    var compat = Bridge._modules.compatibility;
                    var bRepItem = null;
                    if (compat) {
                        bRepItem = compat.lookupItem(Bridge, versionId);
                    } else {
                        var geo = Bridge.geo;
                        if (geo && geo.read && geo.read.geometryModel) bRepItem = geo.read.geometryModel.get(versionId);
                        else if (Bridge._editor?.db?.lookupItemById) bRepItem = Bridge._editor.db.lookupItemById(versionId);
                    }
                    if (bRepItem) return bRepItem;

                    var numId = Number(versionId);
                    if (!isNaN(numId) && numId >= 2 && ((numId & 255) === 2 || (numId & 255) === 11)) {
                        var emptyMatch = Bridge.lookupEmpty(numId);
                        if (emptyMatch) return emptyMatch;
                    }
                    return null;
                } catch (e) { return null; }
            };

            Bridge.getModel = function (versionId) {
                try {
                    var item = Bridge.lookupItem(versionId);
                    return item ? item.model : null;
                } catch (e) { return null; }
            };

            Bridge.getAllBodies = function () {
                try {
                    var geo = Bridge.geo;
                    if (geo && geo.read && geo.read.geometryModel) return [...geo.read.geometryModel.values()];
                    if (geo && geo.geometryModel) return [...geo.geometryModel.values()];
                    return [];
                } catch (e) { return []; }
            };

            Bridge.getBodyCount = function () {
                try {
                    var geo = Bridge.geo;
                    if (geo && geo.read && geo.read.geometryModel) return geo.read.geometryModel.size;
                    if (geo && geo.geometryModel) return geo.geometryModel.size;
                    return 0;
                } catch (e) { return 0; }
            };

            // ── УНИВЕРСАЛЬНЫЙ СРЕЗ ИЗОЛЯЦИИ И ВИДИМОСТИ ТЕЛ ───────────────
            Bridge.getIsolationLevel = function () {
                try {
                    return (Bridge.nodes && typeof Bridge.nodes.isolationLevel === 'number')
                        ? Bridge.nodes.isolationLevel
                        : 0;
                } catch (e) { return 0; }
            };

            Bridge.isIsolated = function (dbKey) {
                try {
                    if (!Bridge.nodes || typeof Bridge.nodes.isIsolated !== 'function') return false;
                    var numKey = Number(dbKey);
                    return Bridge.nodes.isIsolated(isNaN(numKey) ? dbKey : numKey);
                } catch (e) { return false; }
            };

            Bridge.isBodyVisible = function (bodyOrDbKey, explicitDbKey) {
                try {
                    var nodes = Bridge.nodes;
                    var isoLevel = Bridge.getIsolationLevel();
                    var dbKey = explicitDbKey;
                    var body = null;

                    if (bodyOrDbKey && (bodyOrDbKey.view || bodyOrDbKey.isObject3D)) {
                        body = bodyOrDbKey;
                        if (dbKey === undefined || dbKey === null) {
                            var v = body.view || body;
                            dbKey = Bridge.getItemKey
                                ? Bridge.getItemKey(v)
                                : ((nodes && nodes.item2key) ? nodes.item2key(v) : (v.userData && v.userData.dbKey));
                        }
                    } else if (typeof bodyOrDbKey === 'number' || typeof bodyOrDbKey === 'string') {
                        dbKey = bodyOrDbKey;
                    }

                    var numKey = (dbKey !== undefined && dbKey !== null) ? Number(dbKey) : NaN;
                    var k = !isNaN(numKey) ? numKey : dbKey;
                    var isMeshKey = (typeof k === 'number' && k >= 2 && ((k & 255) === 2 || (k & 255) === 11));

                    if (dbKey !== undefined && dbKey !== null && nodes) {
                        // 1. Изоляция Plasticity
                        if (isoLevel > 0 && typeof nodes.isIsolated === 'function' && !nodes.isIsolated(k)) {
                            return false;
                        }

                        // 2. Скрытие тел (H / Глаз в Outliner)
                        if (typeof nodes.isHidden === 'function' && nodes.isHidden(k)) {
                            return false;
                        }

                        // 3. Отключение тел (Солнышко / Лампочка через ToggleVisibilityCommand)
                        if (typeof nodes.isVisible === 'function' && !nodes.isVisible(k)) {
                            return false;
                        }
                    }

                    // 4. Проверка иерархической видимости в Three.js
                    if (body) {
                        var view = body.view || body;
                        if (view.visible === false && !view._isoHidden && !isMeshKey) return false;
                        var p = view.parent;
                        while (p) {
                            if (p.visible === false && !p._isoHidden) return false;
                            p = p.parent;
                        }
                    }

                    return true;
                } catch (e) { return true; }
            };
        }
    });
})();
