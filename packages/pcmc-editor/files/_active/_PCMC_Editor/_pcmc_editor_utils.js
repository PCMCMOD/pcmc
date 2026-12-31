// PCMC Editor — Utils Module
// Утилиты: PK-конвертация, форматирование, безопасный доступ к геометрии
(function () {
    var B = window.PCMC_Editor;
    if (!B) { console.error('[pcmc_editor_utils] Bridge not found'); return; }

    var _util = {
        // Конвертация PK-коллекции (Size/Get) или array-like в JS-массив
        toJSArray: function (collection) {
            if (!collection) return [];
            var arr = [];
            try {
                var size = typeof collection.Size === 'function' ? collection.Size() : (typeof collection.length === 'number' ? collection.length : 0);
                for (var i = 0; i < size; i++) {
                    if (typeof collection.Get === 'function') arr.push(collection.Get(i));
                    else if (collection[i] !== undefined) arr.push(collection[i]);
                }
            } catch (e) { }
            return arr;
        },

        // Форматирует PK-точку/вектор в plain {x,y,z}
        formatPt: function (pt) {
            if (!pt) return null;
            return {
                x: typeof pt.x === 'function' ? pt.x() : (pt.x !== undefined ? pt.x : pt[0]),
                y: typeof pt.y === 'function' ? pt.y() : (pt.y !== undefined ? pt.y : pt[1]),
                z: typeof pt.z === 'function' ? pt.z() : (pt.z !== undefined ? pt.z : pt[2])
            };
        },

        // Форматирует произвольное PK-значение в сериализуемый тип
        safeFormat: function (val) {
            if (val === null || val === undefined) return val;
            if (typeof val === 'number' || typeof val === 'string' || typeof val === 'boolean') return val;
            if (val instanceof Float64Array || val instanceof Int32Array || Array.isArray(val)) return Array.from(val);
            var self = _util;
            var isVector = val.constructor?.name === 'Vector' ||
                (typeof val.Class === 'function' && val.Class() === 'Vector') ||
                (typeof val.x === 'function' && typeof val.y === 'function' && typeof val.z === 'function');
            if (isVector) return self.formatPt(val);
            var isBasis = val.constructor?.name === 'Basis' || (typeof val.Class === 'function' && val.Class() === 'Basis');
            if (isBasis) {
                return {
                    class: 'Basis',
                    location: self.safeFormat(typeof val.Location === 'function' ? val.Location() : val.location),
                    axis: self.safeFormat(typeof val.Axis === 'function' ? val.Axis() : val.axis),
                    ref: self.safeFormat(typeof val.Ref === 'function' ? val.Ref() : val.ref)
                };
            }
            try {
                if (typeof val.Class === 'function') return val.Class() + " (ID: " + (val.Id ? val.Id() : "?") + ")";
            } catch (e) { }
            return val.constructor?.name || String(val);
        },

        // Извлекает центроид из результата MassProperties
        parseCentroid: function (mass) {
            var c = mass.centroids || mass.centroidAvg;
            if (c) {
                return {
                    x: c[0] !== undefined ? c[0] : 0,
                    y: c[1] !== undefined ? c[1] : 0,
                    z: c[2] !== undefined ? c[2] : 0
                };
            }
            return null;
        },

        // Возвращает первый LOD из view._lods, или null
        getLod: function (view, getGroupItemsFn) {
            if (view && view._lods) {
                var arr = getGroupItemsFn(view._lods);
                if (arr.length > 0) return arr[0];
            }
            return null;
        },

        // Резолвинг CV-коллекции тела
        resolveCVs: function (item, lod) {
            return (item && item.cvs)
                || (item && item.view && (item.view.cvs || item.view._cvs))
                || (lod && lod.cvs)
                || null;
        },

        // Безопасное получение граней модели/объекта
        safeGetFaces: function (model) {
            if (!model) return [];
            try {
                var raw = typeof model.GetFaces === 'function' ? model.GetFaces() : null;
                return _util.toJSArray((raw && typeof raw.GetFaces === 'function') ? raw.GetFaces() : raw);
            } catch (e) { return []; }
        },

        // Безопасное получение ребер модели/объекта
        safeGetEdges: function (model) {
            if (!model) return [];
            try {
                var raw = typeof model.GetEdges === 'function' ? model.GetEdges() : null;
                return _util.toJSArray((raw && typeof raw.GetEdges === 'function') ? raw.GetEdges() : raw);
            } catch (e) { return []; }
        },

        // Безопасное получение вершин модели/объекта
        safeGetVertices: function (model) {
            if (!model) return [];
            try {
                var raw = typeof model.GetVertices === 'function' ? model.GetVertices() : null;
                return _util.toJSArray((raw && typeof raw.GetVertices === 'function') ? raw.GetVertices() : raw);
            } catch (e) { return []; }
        },

        // Получить вершины ребра с fallback через тело
        getEdgeVertices: function (edge, modelObj) {
            var self = _util;
            var verts = [];
            try {
                var vertsCol = edge.GetVertices();
                if (vertsCol) {
                    if (vertsCol.left && vertsCol.right) verts = [vertsCol.left, vertsCol.right];
                    else if (typeof vertsCol.GetVertices === 'function') verts = self.toJSArray(vertsCol.GetVertices());
                    else verts = self.toJSArray(vertsCol);
                }
            } catch (err) { }

            if (verts.length === 0) {
                try {
                    var allBodyVerts = self.safeGetVertices(modelObj);
                    for (var j = 0; j < allBodyVerts.length; j++) {
                        var v = allBodyVerts[j];
                        var vEdges = self.safeGetEdges(v);
                        if (vEdges.some(function (edgeObj) { return edgeObj.Id() === edge.Id(); })) {
                            verts.push(v);
                        }
                    }
                } catch (err) { }
            }
            return verts;
        },

        // Итерация по group-коллекциям (ThreeJS groups, PK collections, arrays)
        getGroupItems: function (group) {
            if (!group) return [];
            try {
                var arr = [...group];
                if (arr.length > 0) return arr;
            } catch (e) { }
            if (group.children && group.children.length > 0) {
                return group.children;
            }
            var arr2 = [];
            if (typeof group.length === 'number') {
                for (var i = 0; i < group.length; i++) {
                    var item = typeof group.get === 'function' ? group.get(i) : group[i];
                    if (item !== undefined && item !== null) arr2.push(item);
                }
            }
            return arr2;
        },

        // mount: навешивает публичные методы на Bridge
        mount: function (Bridge) {
            Bridge.getGroupItems = _util.getGroupItems;
        }
    };

    B._registerModule('utils', _util);
})();
