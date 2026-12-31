// PCMC Editor — Outliner Module
// Дерево проекта: getFolderName, getParentFolderPath, getOutlinerMap
(function () {
    var B = window.PCMC_Editor;
    if (!B) { console.error('[pcmc_editor_outliner] Bridge not found'); return; }

    B._registerModule('outliner', {
        mount: function (Bridge) {

            Bridge.getFolderName = function (groupId) {
                if (groupId <= 0 || isNaN(groupId) || !Number.isInteger(groupId)) return "Scene";
                var key = groupId * 256;
                var name = Bridge.nodes.getName(key);
                return name || ("Group " + groupId);
            };

            Bridge.getParentFolderPath = function (dbKey) {
                var path = [];
                var currentKey = dbKey;
                var groupsDb = Bridge.groups;
                while (true) {
                    var pId = groupsDb.getParentId(currentKey);
                    if (pId === undefined || pId === 0) break;
                    path.unshift(Bridge.getFolderName(pId));
                    currentKey = pId * 256;
                }
                return path.join(" > ");
            };

            Bridge.getOutlinerMap = function () {
                var container = document.querySelector('.plasticity-outliner') || document.querySelector('[class*="outliner"]');
                if (!container) return new Map();

                var rows = container.querySelectorAll('[class*="flex-row"][class*="h-"]');
                var map = new Map();

                function getPreactProps(el) {
                    if (!el) return null;
                    for (var key in el) {
                        if (key.startsWith('__') && el[key] !== null) {
                            return el[key];
                        }
                    }
                    return null;
                }

                function findViewObjectInProps(obj, depth, visited) {
                    if (!obj || depth > 8 || visited.has(obj)) return null;
                    visited.add(obj);

                    if (typeof obj === 'object') {
                        if (obj.object && obj.object.isObject3D) return obj.object;
                        if (obj.view && obj.view.isObject3D) return obj.view;
                    }

                    for (var key in obj) {
                        try {
                            var val = obj[key];
                            if (val && typeof val === 'object') {
                                var res = findViewObjectInProps(val, depth + 1, visited);
                                if (res) return res;
                            }
                        } catch (e) { }
                    }
                    return null;
                }

                for (var i = 0; i < rows.length; i++) {
                    var rowEl = rows[i];
                    var vnode = getPreactProps(rowEl);
                    if (!vnode) continue;

                    var viewObj = findViewObjectInProps(vnode, 0, new WeakSet());
                    if (viewObj && viewObj.userData && typeof viewObj.userData.versionId === 'number') {
                        var versionId = viewObj.userData.versionId;
                        var key = Bridge.nodes.item2key(viewObj);
                        var item = Bridge.lookupItem(versionId);

                        map.set(versionId, {
                            element: rowEl,
                            dbKey: key,
                            name: Bridge.nodes.getName(key) || Bridge.getFolderName(key / 256) || "Unnamed",
                            item: item,
                            model: item ? item.model : null,
                            folderPath: Bridge.getParentFolderPath(key)
                        });
                    }
                }
                return map;
            };
        }
    });
})();
