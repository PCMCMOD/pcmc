// PCMC Editor — Modifiers Module (Unified Store v2 & Reactive Reconciliation Engine)
// Единое хранилище модификаторов (SubD, Wireframe, Mesh Preview) в Mods_data/Storage/pcmc_modifiers.json
(function () {
    'use strict';

    var B = window.PCMC_Editor;
    if (!B) {
        console.error('[pcmc_editor_modifiers] Bridge not found');
        return;
    }

    var api = window.__plasticity_mods_api;
    var fs = api ? api.fs : null;
    var path = api ? api.path : null;

    var storageDir = null;
    function getStorageDir() {
        if (storageDir) return storageDir;
        // api.env.storage is the injector's canonical Storage dir; the rest are fallbacks for older injectors.
        if (api && api.env && api.env.storage) {
            storageDir = api.env.storage;
        } else if (api && api.env && api.env.data) {
            storageDir = path.join(api.env.data, 'Storage');
        } else if (typeof __dirname !== 'undefined' && path) {
            var cur = path.normalize(__dirname);
            while (cur && !cur.toLowerCase().endsWith('community_mods_collection')) {
                var parent = path.dirname(cur);
                if (parent === cur) break;
                cur = parent;
            }
            storageDir = path.resolve(cur, 'Mods_data', 'Storage');
        }
        if (storageDir && fs && !fs.existsSync(storageDir)) {
            try { fs.mkdirSync(storageDir, { recursive: true }); } catch (e) { }
        }
        return storageDir;
    }

    var UNIFIED_FILE = 'pcmc_modifiers.json';
    var storeState = {
        version: 2,
        documents: {}
    };

    var writeTimer = null;
    var parentCache = new Map();

    function safeClone(obj) {
        if (obj === null || obj === undefined) return obj;
        try {
            return typeof structuredClone === 'function' ? structuredClone(obj) : JSON.parse(JSON.stringify(obj));
        } catch (_) {
            return obj;
        }
    }

    function getDocUUID() {
        var id = (B.getUUID ? B.getUUID() : null) || (B._editor?.document?._uuid) || 'default';
        return String(id);
    }

    function ensureDoc(docId) {
        docId = docId || getDocUUID();
        if (!storeState.documents[docId]) {
            storeState.documents[docId] = {
                bodies: {},
                groups: {}
            };
        }
        return storeState.documents[docId];
    }

    // ── DISK I/O & MIGRATION ──────────────────────────────────────────

    function loadFromDisk() {
        var dir = getStorageDir();
        if (!dir || !fs || !path) return;

        var unifiedPath = path.join(dir, UNIFIED_FILE);
        if (fs.existsSync(unifiedPath)) {
            try {
                var raw = fs.readFileSync(unifiedPath, 'utf-8');
                var parsed = JSON.parse(raw);
                if (parsed && parsed.version === 2 && parsed.documents) {
                    storeState = parsed;
                    return;
                }
            } catch (e) {
                console.error('[PCMC_Modifiers] Error reading pcmc_modifiers.json:', e);
            }
        }

        // Если единого файла нет — запускаем миграцию старых 4 файлов
        migrateLegacyFiles(dir);
    }

    function flushSync() {
        if (writeTimer) {
            clearTimeout(writeTimer);
            writeTimer = null;
        }
        var dir = getStorageDir();
        if (!dir || !fs || !path) return;

        var unifiedPath = path.join(dir, UNIFIED_FILE);
        try {
            fs.writeFileSync(unifiedPath, JSON.stringify(storeState, null, 2), 'utf-8');
        } catch (e) {
            console.error('[PCMC_Modifiers] Error writing pcmc_modifiers.json:', e);
        }
    }

    function scheduleFlush() {
        clearTimeout(writeTimer);
        writeTimer = setTimeout(function () {
            flushSync();
        }, 150);
    }

    function migrateLegacyFiles(dir) {
        var stackFile = path.join(dir, 'modifiers_stack.json');
        var subdFile = path.join(dir, 'subd_data.json');
        var wireFile = path.join(dir, 'wireframe_data.json');
        var meshFile = path.join(dir, 'mesh_preview_data.json');

        if (!fs.existsSync(stackFile) && !fs.existsSync(subdFile)) {
            return;
        }

        console.log('[PCMC_Modifiers] Performing Zero-Data-Loss Migration to pcmc_modifiers.json...');

        var stackData = {};
        var subdData = { modifiers: {}, creases: {} };
        var wireData = { modifiers: {} };
        var meshData = { modifiers: {} };

        try { if (fs.existsSync(stackFile)) stackData = JSON.parse(fs.readFileSync(stackFile, 'utf-8')); } catch (_) { }
        try { if (fs.existsSync(subdFile)) subdData = JSON.parse(fs.readFileSync(subdFile, 'utf-8')); } catch (_) { }
        try { if (fs.existsSync(wireFile)) wireData = JSON.parse(fs.readFileSync(wireFile, 'utf-8')); } catch (_) { }
        try { if (fs.existsSync(meshFile)) meshData = JSON.parse(fs.readFileSync(meshFile, 'utf-8')); } catch (_) { }

        var migratedCount = 0;

        // Перенос групп
        Object.keys(stackData).forEach(function (k) {
            if (!k.includes(':group:id:')) return;
            var parts = k.split(':group:id:');
            var docId = parts[0];
            var pId = parseInt(parts[1], 10);
            if (!pId) return;

            var doc = ensureDoc(docId);
            doc.groups[pId] = {
                stack: Array.isArray(stackData[k]) ? [...stackData[k]] : [],
                modifiers: {}
            };
            if (subdData.modifiers && subdData.modifiers[k]) {
                doc.groups[pId].modifiers.subd = safeClone(subdData.modifiers[k]);
            }
            migratedCount++;
        });

        // Перенос тел
        Object.keys(stackData).forEach(function (k) {
            if (k.includes(':group:')) return;
            var colonIdx = k.indexOf(':');
            if (colonIdx === -1) return;
            var docId = k.substring(0, colonIdx);
            var dbKey = k.substring(colonIdx + 1);

            var doc = ensureDoc(docId);
            var sItem = (subdData.modifiers && subdData.modifiers[k]) || null;
            var wItem = (wireData.modifiers && wireData.modifiers[k]) || null;
            var mItem = (meshData.modifiers && meshData.modifiers[k]) || null;
            var cItem = (subdData.creases && subdData.creases[k]) || null;

            var isIndep = sItem ? !!sItem.isIndependent : true;

            doc.bodies[dbKey] = {
                stack: Array.isArray(stackData[k]) ? [...stackData[k]] : [],
                isIndependent: isIndep,
                modifiers: {}
            };

            if (sItem) {
                var sCopy = Object.assign({}, sItem);
                if (cItem) sCopy.creases = safeClone(cItem);
                doc.bodies[dbKey].modifiers.subd = sCopy;
            }
            if (wItem) doc.bodies[dbKey].modifiers.wireframe = safeClone(wItem);
            if (mItem) doc.bodies[dbKey].modifiers.mesh_preview = safeClone(mItem);
            migratedCount++;
        });

        flushSync();

        // Безопасное переименование старых файлов в .migrated.bak
        [stackFile, subdFile, wireFile, meshFile].forEach(function (f) {
            if (fs.existsSync(f)) {
                try { fs.renameSync(f, f + '.migrated.bak'); } catch (_) { }
            }
        });

        console.log('[PCMC_Modifiers] Migration complete. Entities migrated:', migratedCount);
    }

    // ── PUBLIC API FOR MODIFIERS ──────────────────────────────────────

    var ModifiersAPI = {
        init: function () {
            loadFromDisk();
        },

        getStore: function () {
            return safeClone(storeState);
        },

        // --- Работа с телами ---
        getBody: function (dbKey, docId) {
            var doc = ensureDoc(docId);
            return safeClone(doc.bodies[String(dbKey)] || null);
        },

        setBody: function (dbKey, data, docId) {
            var doc = ensureDoc(docId);
            doc.bodies[String(dbKey)] = safeClone(data);
            scheduleFlush();
        },

        deleteBody: function (dbKey, docId) {
            var doc = ensureDoc(docId);
            var keyStr = String(dbKey);
            if (doc.bodies[keyStr]) {
                delete doc.bodies[keyStr];
                scheduleFlush();
                return true;
            }
            return false;
        },

        getStack: function (dbKey, docId) {
            var doc = ensureDoc(docId);
            var b = doc.bodies[String(dbKey)];
            return b && Array.isArray(b.stack) ? [...b.stack] : [];
        },

        setStack: function (dbKey, stack, docId) {
            var doc = ensureDoc(docId);
            var keyStr = String(dbKey);
            if (!doc.bodies[keyStr]) {
                doc.bodies[keyStr] = { stack: [], isIndependent: true, modifiers: {} };
            }
            doc.bodies[keyStr].stack = Array.isArray(stack) ? [...stack] : [];
            scheduleFlush();
        },

        getModifier: function (dbKey, modId, docId) {
            var doc = ensureDoc(docId);
            var b = doc.bodies[String(dbKey)];
            return b && b.modifiers && b.modifiers[modId] ? safeClone(b.modifiers[modId]) : null;
        },

        setModifier: function (dbKey, modId, modData, docId) {
            var doc = ensureDoc(docId);
            var keyStr = String(dbKey);
            if (!doc.bodies[keyStr]) {
                doc.bodies[keyStr] = { stack: [], isIndependent: true, modifiers: {} };
            }
            if (!doc.bodies[keyStr].modifiers) doc.bodies[keyStr].modifiers = {};
            doc.bodies[keyStr].modifiers[modId] = safeClone(modData);
            if (!doc.bodies[keyStr].stack.includes(modId)) {
                doc.bodies[keyStr].stack.unshift(modId);
            }
            scheduleFlush();
        },

        removeModifier: function (dbKey, modId, docId) {
            var doc = ensureDoc(docId);
            var keyStr = String(dbKey);
            var b = doc.bodies[keyStr];
            if (!b) return;

            if (b.modifiers && b.modifiers[modId]) {
                delete b.modifiers[modId];
            }
            if (Array.isArray(b.stack)) {
                b.stack = b.stack.filter(id => id !== modId);
            }
            if (b.stack.length === 0 && Object.keys(b.modifiers || {}).length === 0) {
                delete doc.bodies[keyStr];
            }
            scheduleFlush();
        },

        // --- Работа с группами ---
        getGroup: function (pId, docId) {
            var doc = ensureDoc(docId);
            return safeClone(doc.groups[String(pId)] || null);
        },

        setGroup: function (pId, data, docId) {
            var doc = ensureDoc(docId);
            doc.groups[String(pId)] = safeClone(data);
            scheduleFlush();
        },

        deleteGroup: function (pId, docId) {
            var doc = ensureDoc(docId);
            var idStr = String(pId);
            if (doc.groups[idStr]) {
                delete doc.groups[idStr];
                scheduleFlush();
                return true;
            }
            return false;
        },

        getGroupStack: function (pId, docId) {
            var doc = ensureDoc(docId);
            var g = doc.groups[String(pId)];
            return g && Array.isArray(g.stack) ? [...g.stack] : [];
        },

        setGroupStack: function (pId, stack, docId) {
            var doc = ensureDoc(docId);
            var idStr = String(pId);
            if (!doc.groups[idStr]) {
                doc.groups[idStr] = { stack: [], modifiers: {} };
            }
            doc.groups[idStr].stack = Array.isArray(stack) ? [...stack] : [];
            scheduleFlush();
        },

        getGroupModifier: function (pId, modId, docId) {
            var doc = ensureDoc(docId);
            var g = doc.groups[String(pId)];
            return g && g.modifiers && g.modifiers[modId] ? safeClone(g.modifiers[modId]) : null;
        },

        setGroupModifier: function (pId, modId, modData, docId) {
            var doc = ensureDoc(docId);
            var idStr = String(pId);
            if (!doc.groups[idStr]) {
                doc.groups[idStr] = { stack: [], modifiers: {} };
            }
            if (!doc.groups[idStr].modifiers) doc.groups[idStr].modifiers = {};
            doc.groups[idStr].modifiers[modId] = safeClone(modData);
            if (!doc.groups[idStr].stack.includes(modId)) {
                doc.groups[idStr].stack.unshift(modId);
            }
            scheduleFlush();
        },

        removeGroupModifier: function (pId, modId, docId) {
            var doc = ensureDoc(docId);
            var idStr = String(pId);
            var g = doc.groups[idStr];
            if (!g) return;

            if (g.modifiers && g.modifiers[modId]) delete g.modifiers[modId];
            if (Array.isArray(g.stack)) g.stack = g.stack.filter(id => id !== modId);
            if (g.stack.length === 0 && Object.keys(g.modifiers || {}).length === 0) {
                delete doc.groups[idStr];
            }
            scheduleFlush();
        },

        // ── RECONCILIATION ENGINE ─────────────────────────────────────

        reconcileWithScene: function (force) {
            var g = B.groups;
            if (!g || !B.getAllBodies) return;

            var docId = getDocUUID();
            var doc = ensureDoc(docId);

            // 1. O(K) Живые группы ядра через BFS дерева
            var liveGroupIds = new Set();
            var queue = [0];
            var visited = new Set();
            while (queue.length > 0) {
                var cur = queue.shift();
                if (visited.has(cur)) continue;
                visited.add(cur);
                var children = g.getChildren(cur) || [];
                for (var i = 0; i < children.length; i++) {
                    var chKey = children[i];
                    if (chKey > 0 && chKey % 256 === 0) {
                        var gid = chKey / 256;
                        liveGroupIds.add(gid);
                        queue.push(gid);
                    }
                }
            }

            // 2. O(N) Живые тела ядра
            var allBodies = B.getAllBodies();
            var liveBodyKeys = new Set();
            allBodies.forEach(function (b) {
                var v = b.view || b;
                var k = B.nodes?.item2key ? B.nodes.item2key(v) : v.userData?.dbKey;
                if (k) liveBodyKeys.add(String(k));
            });

            if (B.getAllMeshes) {
                var allMeshes = B.getAllMeshes();
                allMeshes.forEach(function (m) {
                    if (m && m.dbKey) liveBodyKeys.add(String(m.dbKey));
                });
            }

            var stateDirty = false;

            // 3. Атомарное удаление зомби-групп (ABA Fix)
            Object.keys(doc.groups).forEach(function (pIdStr) {
                var pId = parseInt(pIdStr, 10);
                if (!liveGroupIds.has(pId)) {
                    delete doc.groups[pIdStr];
                    stateDirty = true;
                }
            });

            // 4. Атомарное удаление мертвых тел
            Object.keys(doc.bodies).forEach(function (bKeyStr) {
                if (!liveBodyKeys.has(bKeyStr)) {
                    delete doc.bodies[bKeyStr];
                    stateDirty = true;
                }
            });

            function getGroupStackHierarchy(pId) {
                var stack = [];
                var curId = pId;
                var visited = new Set();
                var depth = 0;
                while (curId && curId > 0 && !visited.has(curId) && depth++ < 30) {
                    visited.add(curId);
                    var grp = doc.groups[String(curId)];
                    if (grp && Array.isArray(grp.stack)) {
                        grp.stack.forEach(function (mId) {
                            if (!stack.includes(mId)) stack.push(mId);
                        });
                    }
                    curId = g.getParentId(curId * 256) || 0;
                }
                return stack;
            }

            // 5. Проверка Reparenting (перемещение между группами)
            allBodies.forEach(function (item) {
                var v = item.view || item;
                var k = B.nodes?.item2key ? B.nodes.item2key(v) : v.userData?.dbKey;
                if (!k) return;

                var currentP = g.getParentId(k) || 0;
                var lastP = parentCache.get(k);
                parentCache.set(k, currentP);

                if (lastP !== undefined && lastP !== currentP) {
                    var bRecord = doc.bodies[String(k)];
                    if (!bRecord || !bRecord.isIndependent) {
                        var oldStack = getGroupStackHierarchy(lastP);
                        var newStack = getGroupStackHierarchy(currentP);

                        // SubD: переход из группы с SubD в группу без SubD
                        if (oldStack.includes('subd') && !newStack.includes('subd')) {
                            if (window.PCMC_SubD?.removeModifier) window.PCMC_SubD.removeModifier(k);
                            if (window.PCMC_SubD_Renderer?.removeMesh) window.PCMC_SubD_Renderer.removeMesh(k);
                            var vId = v.userData?.versionId;
                            if (vId !== undefined && B.nativeThree) B.nativeThree.showBodyFaces(vId, 'subd');
                            if (bRecord && bRecord.modifiers) delete bRecord.modifiers.subd;
                            stateDirty = true;
                        }

                        // Wireframe: переход из группы с Wireframe в группу без него
                        if (oldStack.includes('wireframe') && !newStack.includes('wireframe')) {
                            var vIdW = v.userData?.versionId;
                            if (window.PCMC_Wireframe?.setActive) window.PCMC_Wireframe.setActive(k, vIdW, false);
                            if (bRecord && bRecord.modifiers) delete bRecord.modifiers.wireframe;
                            stateDirty = true;
                        }

                        // Mesh Preview: переход из группы с превью в группу без него
                        if (oldStack.includes('mesh_preview') && !newStack.includes('mesh_preview')) {
                            var vIdM = v.userData?.versionId;
                            if (window.PCMC_MeshPreview?.setActive) window.PCMC_MeshPreview.setActive(k, vIdM, false);
                            if (bRecord && bRecord.modifiers) delete bRecord.modifiers.mesh_preview;
                            stateDirty = true;
                        }
                    }
                }
            });

            if (stateDirty || force) {
                scheduleFlush();
            }
        },

        // ── LEGACY BACKWARD COMPATIBILITY ADAPTER ─────────────────────

        getLegacy: function (fileKey, defaultValue) {
            var docId = getDocUUID();
            var doc = ensureDoc(docId);

            if (fileKey === 'modifiers_stack') {
                var resStack = {};
                Object.keys(doc.groups).forEach(function (pId) {
                    resStack[docId + ':group:id:' + pId] = [...doc.groups[pId].stack];
                });
                Object.keys(doc.bodies).forEach(function (bKey) {
                    resStack[docId + ':' + bKey] = [...doc.bodies[bKey].stack];
                });
                return resStack;
            }

            if (fileKey === 'subd_data') {
                var resSubd = { modifiers: {}, creases: {} };
                Object.keys(doc.groups).forEach(function (pId) {
                    if (doc.groups[pId].modifiers?.subd) {
                        resSubd.modifiers[docId + ':group:id:' + pId] = safeClone(doc.groups[pId].modifiers.subd);
                    }
                });
                Object.keys(doc.bodies).forEach(function (bKey) {
                    var s = doc.bodies[bKey].modifiers?.subd;
                    if (s) {
                        var copy = Object.assign({}, s);
                        if (copy.creases) {
                            resSubd.creases[docId + ':' + bKey] = safeClone(copy.creases);
                            delete copy.creases;
                        }
                        resSubd.modifiers[docId + ':' + bKey] = copy;
                    }
                });
                return resSubd;
            }

            if (fileKey === 'wireframe_data') {
                var resWire = { modifiers: {} };
                Object.keys(doc.bodies).forEach(function (bKey) {
                    if (doc.bodies[bKey].modifiers?.wireframe) {
                        resWire.modifiers[docId + ':' + bKey] = safeClone(doc.bodies[bKey].modifiers.wireframe);
                    }
                });
                return resWire;
            }

            if (fileKey === 'mesh_preview_data') {
                var resMesh = { modifiers: {} };
                Object.keys(doc.bodies).forEach(function (bKey) {
                    if (doc.bodies[bKey].modifiers?.mesh_preview) {
                        resMesh.modifiers[docId + ':' + bKey] = safeClone(doc.bodies[bKey].modifiers.mesh_preview);
                    }
                });
                return resMesh;
            }

            return defaultValue;
        },

        setLegacy: function (fileKey, data) {
            var docId = getDocUUID();
            var doc = ensureDoc(docId);
            var prefix = docId + ':';

            if (fileKey === 'modifiers_stack' && data) {
                var activeBodies = new Set();
                var activeGroups = new Set();

                Object.keys(data).forEach(function (k) {
                    if (!k.startsWith(prefix)) return;
                    if (k.includes(':group:id:')) {
                        var pId = parseInt(k.split(':group:id:')[1], 10);
                        if (pId) {
                            if (!doc.groups[pId]) doc.groups[pId] = { stack: [], modifiers: {} };
                            doc.groups[pId].stack = Array.isArray(data[k]) ? [...data[k]] : [];
                            activeGroups.add(String(pId));
                        }
                    } else if (!k.includes(':group:')) {
                        var bKey = k.substring(prefix.length);
                        if (!doc.bodies[bKey]) doc.bodies[bKey] = { stack: [], isIndependent: true, modifiers: {} };
                        doc.bodies[bKey].stack = Array.isArray(data[k]) ? [...data[k]] : [];
                        activeBodies.add(String(bKey));
                    }
                });

                // Очищаем стек у тех сущностей, которые были удалены из legacy data
                Object.keys(doc.groups).forEach(function (pId) {
                    if (!activeGroups.has(pId)) doc.groups[pId].stack = [];
                });
                Object.keys(doc.bodies).forEach(function (bKey) {
                    if (!activeBodies.has(bKey)) doc.bodies[bKey].stack = [];
                });

                // Чистим пустые записи
                Object.keys(doc.bodies).forEach(function (bKey) {
                    var b = doc.bodies[bKey];
                    if ((!b.stack || b.stack.length === 0) && (!b.modifiers || Object.keys(b.modifiers).length === 0)) {
                        delete doc.bodies[bKey];
                    }
                });
                Object.keys(doc.groups).forEach(function (pId) {
                    var g = doc.groups[pId];
                    if ((!g.stack || g.stack.length === 0) && (!g.modifiers || Object.keys(g.modifiers).length === 0)) {
                        delete doc.groups[pId];
                    }
                });

                scheduleFlush();
                return;
            }

            if (fileKey === 'subd_data' && data) {
                var activeSubdGroups = new Set();
                var activeSubdBodies = new Set();

                if (data.modifiers) {
                    Object.keys(data.modifiers).forEach(function (k) {
                        if (!k.startsWith(prefix)) return;
                        var val = data.modifiers[k];
                        if (k.includes(':group:id:')) {
                            var pId = parseInt(k.split(':group:id:')[1], 10);
                            if (pId) {
                                if (!doc.groups[pId]) doc.groups[pId] = { stack: [], modifiers: {} };
                                doc.groups[pId].modifiers.subd = safeClone(val);
                                activeSubdGroups.add(String(pId));
                            }
                        } else if (!k.includes(':group:')) {
                            var bKey = k.substring(prefix.length);
                            if (!doc.bodies[bKey]) doc.bodies[bKey] = { stack: [], isIndependent: true, modifiers: {} };
                            if (!doc.bodies[bKey].modifiers) doc.bodies[bKey].modifiers = {};
                            doc.bodies[bKey].modifiers.subd = safeClone(val);
                            activeSubdBodies.add(String(bKey));
                        }
                    });
                }

                // Удаляем subd у тех, у кого он пропал из data.modifiers
                Object.keys(doc.groups).forEach(function (pId) {
                    if (!activeSubdGroups.has(pId) && doc.groups[pId].modifiers) {
                        delete doc.groups[pId].modifiers.subd;
                    }
                });
                Object.keys(doc.bodies).forEach(function (bKey) {
                    if (!activeSubdBodies.has(bKey) && doc.bodies[bKey].modifiers) {
                        delete doc.bodies[bKey].modifiers.subd;
                    }
                });

                if (data.creases) {
                    Object.keys(data.creases).forEach(function (k) {
                        if (!k.startsWith(prefix) || k.includes(':group:')) return;
                        var bKey = k.substring(prefix.length);
                        if (doc.bodies[bKey] && doc.bodies[bKey].modifiers && doc.bodies[bKey].modifiers.subd) {
                            doc.bodies[bKey].modifiers.subd.creases = safeClone(data.creases[k]);
                        }
                    });
                }
                scheduleFlush();
                return;
            }

            if (fileKey === 'wireframe_data' && data) {
                var activeWireBodies = new Set();
                if (data.modifiers) {
                    Object.keys(data.modifiers).forEach(function (k) {
                        if (!k.startsWith(prefix) || k.includes(':group:')) return;
                        var bKey = k.substring(prefix.length);
                        if (!doc.bodies[bKey]) doc.bodies[bKey] = { stack: [], isIndependent: true, modifiers: {} };
                        if (!doc.bodies[bKey].modifiers) doc.bodies[bKey].modifiers = {};
                        doc.bodies[bKey].modifiers.wireframe = safeClone(data.modifiers[k]);
                        activeWireBodies.add(String(bKey));
                    });
                }
                Object.keys(doc.bodies).forEach(function (bKey) {
                    if (!activeWireBodies.has(bKey) && doc.bodies[bKey].modifiers) {
                        delete doc.bodies[bKey].modifiers.wireframe;
                    }
                });
                scheduleFlush();
                return;
            }

            if (fileKey === 'mesh_preview_data' && data) {
                var activeMeshBodies = new Set();
                if (data.modifiers) {
                    Object.keys(data.modifiers).forEach(function (k) {
                        if (!k.startsWith(prefix) || k.includes(':group:')) return;
                        var bKey = k.substring(prefix.length);
                        if (!doc.bodies[bKey]) doc.bodies[bKey] = { stack: [], isIndependent: true, modifiers: {} };
                        if (!doc.bodies[bKey].modifiers) doc.bodies[bKey].modifiers = {};
                        doc.bodies[bKey].modifiers.mesh_preview = safeClone(data.modifiers[k]);
                        activeMeshBodies.add(String(bKey));
                    });
                }
                Object.keys(doc.bodies).forEach(function (bKey) {
                    if (!activeMeshBodies.has(bKey) && doc.bodies[bKey].modifiers) {
                        delete doc.bodies[bKey].modifiers.mesh_preview;
                    }
                });
                scheduleFlush();
            }
        }
    };

    // ── РЕГИСТРАЦИЯ МОДУЛЯ В BRIDGE ───────────────────────────────────

    var ModifiersModule = Object.assign({
        mount: function (Bridge) {
            ModifiersAPI.init();
        },
        postInit: function (Bridge) {
            var ed = Bridge._editor;
            if (!ed || !ed.signals) return;

            var recDebounceTimer = null;
            function triggerReconcile() {
                clearTimeout(recDebounceTimer);
                recDebounceTimer = setTimeout(function () {
                    ModifiersAPI.reconcileWithScene();
                }, 50);
            }

            if (ed.signals.databaseChanged) {
                ed.signals.databaseChanged.add(triggerReconcile);
            }
            if (ed.signals.historyChanged) {
                ed.signals.historyChanged.add(triggerReconcile);
            }
            if (ed.signals.commandEnded) {
                ed.signals.commandEnded.add(triggerReconcile);
            }

            // Разовая первоначальная сверка
            setTimeout(function () {
                ModifiersAPI.reconcileWithScene(true);
            }, 600);
        }
    }, ModifiersAPI);

    B._registerModule('modifiers', ModifiersModule);
    if (typeof window !== 'undefined') {
        window.PCMC_Modifiers = ModifiersModule;
    }

    if (typeof window !== 'undefined') {
        window.addEventListener('beforeunload', function () {
            try { flushSync(); } catch (_) { }
        });
    }
})();
