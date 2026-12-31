// PCMC Editor — Geometry Module
(function () {
    var B = window.PCMC_Editor;
    if (!B) { console.error('[pcmc_editor_geometry] Bridge not found'); return; }

    function dbgLog() {
        if (localStorage.getItem('pcmc_debug') === 'true') {
            console.log.apply(console, arguments);
        }
    }

    B._registerModule('geometry', {
        mount: function (Bridge) {

            // Публичные обёртки safeGet
            Bridge.safeGetFaces = function (model) {
                return Bridge._modules.utils.safeGetFaces(model);
            };
            Bridge.safeGetEdges = function (model) {
                return Bridge._modules.utils.safeGetEdges(model);
            };
            Bridge.safeGetVertices = function (model) {
                return Bridge._modules.utils.safeGetVertices(model);
            };

            Bridge.getBodySubGeometry = function (versionId) {
                var _util = Bridge._modules.utils;
                var item = Bridge.lookupItem(versionId);
                if (!item || !item.model) return null;

                var model = item.model;
                var faces = [];
                var edges = [];
                var vertices = [];
                var cvs = [];

                // Резолвим тип тела
                var cname = item.view?.constructor?.name;
                var isCurve = cname === 'Wire' || cname === 'Curve' || model.constructor?.name === 'WireBody';
                var isSolidOrSheet = cname === 'Solid' || cname === 'Sheet' || model.constructor?.name === 'SolidBody' || model.constructor?.name === 'SheetBody';

                // Резолвим LOD для беты/стабильной
                var lod = null;
                if (item.view && item.view._lods) {
                    var lodsArr = Bridge.getGroupItems(item.view._lods);
                    if (lodsArr.length > 0) lod = lodsArr[0];
                }

                // 1. Faces (только для Solids и Sheets)
                if (isSolidOrSheet) {
                    try {
                        var pkFaces = _util.safeGetFaces(model);
                        pkFaces.forEach(function (f) {
                            var pId = typeof f.GetIdentifier === 'function' ? f.GetIdentifier() : null;
                            faces.push({ id: f.Id(), type: 'face', persistentId: pId });
                        });
                    } catch (e) { }
                }

                // 2. Edges/Segments (только для Solids и Sheets)
                if (isSolidOrSheet) {
                    try {
                        var pkEdges = _util.safeGetEdges(model);
                        pkEdges.forEach(function (e) {
                            var pId = typeof e.GetIdentifier === 'function' ? e.GetIdentifier() : null;
                            edges.push({ id: e.Id(), type: 'edge', persistentId: pId });
                        });
                    } catch (e) { }
                }

                // 3. Vertices (только для Curves)
                if (isCurve) {
                    try {
                        var pkVerts = _util.safeGetVertices(model);
                        pkVerts.forEach(function (v) {
                            vertices.push({ id: v.Id(), type: 'vertex' });
                        });
                    } catch (e) { }
                }

                // 4. CVs (для Solids, Sheets и Curves)
                var rawCvs = [];
                var cvsCol = _util.resolveCVs(item, lod);
                if (cvsCol) {
                    try {
                        if (typeof cvsCol.GetIds === 'function') {
                            var rawIds = cvsCol.GetIds();
                            var idSize = typeof rawIds.Size === 'function' ? rawIds.Size() : (rawIds.length || 0);
                            for (var j = 0; j < idSize; j++) {
                                var cvId = typeof rawIds.Get === 'function' ? rawIds.Get(j) : rawIds[j];
                                rawCvs.push({ id: cvId, type: 'cv' });
                            }
                        } else {
                            var len = cvsCol.length;
                            if (len === undefined && typeof cvsCol.Size === 'function') {
                                len = cvsCol.Size();
                            }
                            if (len !== undefined) {
                                for (var j = 0; j < len; j++) {
                                    rawCvs.push({ id: j, type: 'cv' });
                                }
                            }
                        }

                        // Фильтрация CV применяется ТОЛЬКО для Curves
                        if (isCurve) {
                            var vertexPositions = [];
                            try {
                                var pkVerts = _util.safeGetVertices(model);
                                pkVerts.forEach(function (v) {
                                    vertexPositions.push(_util.formatPt(v.GetPoint()));
                                });
                            } catch (e) { }

                            var rawPoints = typeof cvsCol.GetPoints === 'function' ? cvsCol.GetPoints() : null;
                            var filteredCvs = [];

                            for (var i = 0; i < rawCvs.length; i++) {
                                var cvItem = rawCvs[i];
                                var pt = rawPoints ? (typeof rawPoints.Get === 'function' ? rawPoints.Get(i) : rawPoints[i]) : null;
                                if (pt) {
                                    var formattedPt = _util.formatPt(pt);
                                    
                                    // Совпадение с вершиной
                                    var isCloseToVertex = vertexPositions.some(function (vPt) {
                                        var dx = formattedPt.x - vPt.x;
                                        var dy = formattedPt.y - vPt.y;
                                        var dz = formattedPt.z - vPt.z;
                                        return Math.sqrt(dx * dx + dy * dy + dz * dz) < 1e-5;
                                    });

                                    // Дублирование координат среди уже добавленных
                                    var isDuplicate = filteredCvs.some(function (existingCv) {
                                        var dx = formattedPt.x - existingCv.pos.x;
                                        var dy = formattedPt.y - existingCv.pos.y;
                                        var dz = formattedPt.z - existingCv.pos.z;
                                        return Math.sqrt(dx * dx + dy * dy + dz * dz) < 1e-5;
                                    });

                                    if (!isCloseToVertex && !isDuplicate) {
                                        filteredCvs.push({ id: cvItem.id, type: 'cv', pos: formattedPt });
                                    }
                                } else {
                                    filteredCvs.push(cvItem);
                                }
                            }

                            cvs = filteredCvs.map(function (c) { return { id: c.id, type: 'cv' }; });
                        } else {
                            cvs = rawCvs;
                        }

                    } catch (e) {
                        cvs = rawCvs;
                    }
                }

                return {
                    faces: faces,
                    edges: edges,
                    vertices: vertices,
                    cvs: cvs
                };
            };

            Bridge.getGeometryDetails = async function (fullId) {
                var _util = Bridge._modules.utils;
                var compat = Bridge._modules.compatibility;

                dbgLog('[PCMC_Bridge] getGeometryDetails CALLED:', fullId);
                var pk = window.PK_STOLEN;
                if (!pk) { console.warn('[PCMC_Bridge] PK_STOLEN not found'); return null; }

                var ctx = pk.Context.Get();
                var evaluator = new pk.Eval(ctx);

                var [prefix, idStr] = fullId.split(':');
                var match = idStr.match(/^(\d+)([fevc])(\d+)$/i);

                var parentId = null;
                var entityId = null;

                if (prefix === '4' || prefix === '5' || prefix === '6') {
                    parentId = parseInt(idStr, 10);
                } else if (match) {
                    parentId = parseInt(match[1], 10);
                    entityId = parseInt(match[3], 10);
                } else {
                    if (!/[efvc]/i.test(idStr)) {
                        parentId = parseInt(idStr, 10);
                        entityId = null;
                    } else {
                        for (var len = idStr.length - 1; len >= 1; len--) {
                            var testParentId = parseInt(idStr.substring(0, len), 10);
                            var letter = idStr[len];
                            if (/[efvc]/i.test(letter) && Bridge.lookupItem(testParentId)) {
                                parentId = testParentId;
                                entityId = parseInt(idStr.substring(len + 1), 10);
                                break;
                            }
                        }
                        if (parentId === null) {
                            parentId = parseInt(idStr, 10);
                            entityId = null;
                        }
                    }
                }

                var item = Bridge.lookupItem(parentId);
                dbgLog('[PCMC_Bridge] lookupItem:', parentId, '→', item ? { hasModel: !!item.model, hasView: !!item.view } : null);
                if (!item || !item.model) return null;

                var modelObj = item.model;
                var dbKey = Bridge.nodes.item2key(item.view);
                var parentName = "Scene";
                var folderPath = "";

                if (dbKey !== undefined && dbKey !== null && dbKey >= 0) {
                    parentName = Bridge.nodes.getName(dbKey) || Bridge.getFolderName(Math.floor(dbKey / 256)) || "Unnamed";
                    folderPath = Bridge.getParentFolderPath(dbKey);
                }

                var result = {
                    type: prefix,
                    parentId: parentId,
                    parentName: parentName,
                    folderPath: folderPath,
                    entityId: entityId
                };

                // Двухверсионные префиксы суб-геометрии
                var isBeta = Bridge.isBeta;
                var isFace = compat ? compat.isFacePrefix(prefix) : (prefix === '2' || prefix === '3');
                var isEdge = compat ? compat.isEdgePrefix(prefix, isBeta) : (isBeta ? (prefix === '0') : (prefix === '0' || prefix === '7'));
                var isVertex = compat ? compat.isVertexPrefix(prefix, isBeta) : (isBeta ? (prefix === '7') : (prefix === '8'));
                var isCV = compat ? compat.isCVPrefix(prefix, isBeta) : (isBeta ? (prefix === '8' || prefix === '9') : (prefix === '9' || prefix === '10'));

                // Резолвим LOD
                var lod = null;
                if (item.view && item.view._lods) {
                    var lodsArr = Bridge.getGroupItems(item.view._lods);
                    if (lodsArr.length > 0) lod = lodsArr[0];
                }

                // Локальные алиасы утилит
                var parseCentroid = _util.parseCentroid;
                var toJSArray = _util.toJSArray;
                var formatPt = _util.formatPt;
                var safeFormat = _util.safeFormat;
                var getEdgeVertices = _util.getEdgeVertices;

                // Анализируем тип тела
                var resolvedType = prefix;
                try {
                    var bodyClass = modelObj.constructor?.name;
                    if (bodyClass === 'WireBody' || bodyClass === 'Curve' || prefix === '6') {
                        resolvedType = '6';
                    }
                } catch (e) { }

                result.resolvedType = resolvedType;

                dbgLog('[PCMC_Bridge] branch flags:', {
                    prefix: prefix,
                    resolvedType: resolvedType,
                    isBeta: isBeta,
                    isFace: isFace,
                    isEdge: isEdge,
                    isVertex: isVertex,
                    isCV: isCV,
                    entityId: entityId,
                    bodyClass: (function () { try { return modelObj.Class ? modelObj.Class() : modelObj.constructor?.name; } catch (e) { return '?'; } })()
                });

                // 0. Solids & Sheets (Тела целиком)
                if (prefix === '4' || prefix === '5') {
                    try {
                        var bodyId = modelObj.Id();
                        var mass = await evaluator.MassProperties_async(new Int32Array([bodyId]));
                        var ctr = parseCentroid(mass);
                        if (ctr) result.centroid = ctr;

                        if (prefix === '4') {
                            result.volume = mass.amountSum;
                        } else {
                            result.area = mass.amountSum;
                        }

                        var faces = _util.safeGetFaces(modelObj);
                        var totalSurfaceArea = 0;
                        for (var i = 0; i < faces.length; i++) {
                            var fMass = await evaluator.MassProperties_async(new Int32Array([faces[i].Id()]));
                            totalSurfaceArea += fMass.amountSum;
                        }
                        result.surfaceArea = totalSurfaceArea;

                        if (prefix === '5') {
                            var edges = _util.safeGetEdges(modelObj);
                            var perimeter = 0;
                            for (var i = 0; i < edges.length; i++) {
                                var edge = edges[i];
                                if (typeof edge.IsLaminar === 'function' && edge.IsLaminar()) {
                                    var eMass = await evaluator.MassProperties_async(new Int32Array([edge.Id()]));
                                    perimeter += eMass.amountSum;
                                }
                            }
                            result.perimeter = perimeter;
                        }
                    } catch (e) { }
                }
                // 1. Faces & Regions
                else if (isFace) {
                    var faces = _util.safeGetFaces(modelObj);
                    var face = faces.find(function (f) { return f.Id() === entityId; }) || faces[0];

                    if (face) {
                        try { result.identifier = typeof face.GetIdentifier === 'function' ? face.GetIdentifier() : null; } catch (e) { }
                        var evalId = face.Id();
                        var mass = await evaluator.MassProperties_async(new Int32Array([evalId]));
                        result.area = mass.amountSum;

                        var ctr = parseCentroid(mass);
                        if (ctr) result.centroid = ctr;

                        var mid = face.FindMidpoint();
                        result.normal = formatPt(mid.normal || mid);

                        // Периметр грани
                        try {
                            var faceEdges = _util.safeGetEdges(face);
                            var facePerimeter = 0;
                            for (var j = 0; j < faceEdges.length; j++) {
                                var eMass = await evaluator.MassProperties_async(new Int32Array([faceEdges[j].Id()]));
                                facePerimeter += eMass.amountSum;
                            }
                            result.perimeter = facePerimeter;
                        } catch (e) { }

                        try {
                            var surfWrapper = face.GetSurface();
                            if (surfWrapper) {
                                var surf = surfWrapper.surface || surfWrapper;
                                result.geometryType = surf.constructor?.name || surf.Class?.() || "Unknown";
                                if (result.geometryType === 'Cylinder') {
                                    result.radius = typeof face.GetRadius === 'function' ? face.GetRadius() : null;
                                }
                                if (typeof surf.GetInfo === 'function') {
                                    var sInfo = surf.GetInfo();
                                    if (sInfo && sInfo.degreeU !== undefined) {
                                        result.nurbs = {
                                            degreeU: sInfo.degreeU,
                                            degreeV: sInfo.degreeV,
                                            spansU: sInfo.numSpansU,
                                            spansV: sInfo.numSpansV,
                                            vertsU: sInfo.numVertsU,
                                            vertsV: sInfo.numVertsV,
                                            isRational: sInfo.isRational,
                                            controlPointsCount: sInfo.vertCoords ? (sInfo.vertCoords.length / sInfo.vertDim) : 0
                                        };
                                    }
                                }
                            }
                        } catch (e) { }

                        // Поиск явных CV
                        try {
                            var bodyCVs = _util.resolveCVs(item, null);
                            if (bodyCVs) {
                                var size = typeof bodyCVs.Size === 'function' ? bodyCVs.Size() : 0;
                                var topoIds = toJSArray(bodyCVs.GetTopologyIds());
                                var count = 0;
                                for (var j = 0; j < size; j++) {
                                    if (topoIds[j] === entityId) count++;
                                }
                                result.explicitCVsCount = count;
                            }
                        } catch (e) { }
                    }
                }
                // 2. Edges, Curves & Curve Segments
                else if (isEdge || prefix === '6') {
                    var edges = _util.safeGetEdges(modelObj);
                    var edge = entityId !== null ? edges.find(function (e) { return e.Id() === entityId; }) : edges[0];
                    if (edge) {
                        try { result.identifier = typeof edge.GetIdentifier === 'function' ? edge.GetIdentifier() : null; } catch (e) { }
                        try { result.bodyClass = modelObj.Class ? modelObj.Class() : modelObj.constructor?.name; } catch (e) { }
                        try { result.facesCount = _util.safeGetFaces(edge).length; } catch (e) { }
                        try { result.loopsCount = toJSArray(edge.GetLoops()?.GetLoops() || edge.GetLoops()).length; } catch (e) { }
                        try { result.isLaminar = typeof edge.IsLaminar === 'function' ? edge.IsLaminar() : null; } catch (e) { }
                        try { result.isTrimmed = typeof edge.IsTrimmed === 'function' ? edge.IsTrimmed() : null; } catch (e) { }
                        var isClosedWire = false;
                        if (resolvedType === '6' && edges.length > 0) {
                            try {
                                var bodyVerts = _util.safeGetVertices(modelObj);
                                var nVerts = bodyVerts.length;
                                var nEdges = edges.length;
                                if (nVerts === 0) {
                                    isClosedWire = true;
                                } else {
                                    isClosedWire = (nVerts === nEdges);
                                }
                                dbgLog('[PCMC_Bridge] isClosedWire DEBUG:', {
                                    bodyId: modelObj.Id ? modelObj.Id() : '?',
                                    bodyClass: modelObj.Class ? modelObj.Class() : '?',
                                    nEdges: nEdges,
                                    nVerts: nVerts,
                                    isClosedWire: isClosedWire,
                                    bodyVertsIds: bodyVerts.map(function (v) { try { return v.Id(); } catch (e) { return '?'; } }),
                                    edgesIds: edges.map(function (e) { try { return e.Id(); } catch (err) { return '?'; } })
                                });
                            } catch (err) {
                                console.warn('[PCMC_Bridge] isClosedWire ERROR:', err);
                                isClosedWire = false;
                            }
                        }
                        try { result.isPeriodic = resolvedType === '6' ? isClosedWire : (typeof edge.IsPeriodic === 'function' ? edge.IsPeriodic() : null); } catch (e) { }

                        if (prefix === '6') {
                            var totalLen = 0;
                            for (var i = 0; i < edges.length; i++) {
                                var mass = await evaluator.MassProperties_async(new Int32Array([edges[i].Id()]));
                                totalLen += mass.amountSum;
                            }
                            result.length = totalLen;
                        } else {
                            var edgeId = edge.Id();
                            var mass = await evaluator.MassProperties_async(new Int32Array([edgeId]));
                            result.length = mass.amountSum;
                        }

                        var tMin = 0, tMax = 1;
                        try {
                            var interval = edge.GetInterval();
                            if (interval) {
                                if (typeof interval.Get === 'function') {
                                    tMin = interval.Get(0); tMax = interval.Get(1);
                                } else if (typeof interval.start === 'number') {
                                    tMin = interval.start; tMax = interval.end;
                                } else if (typeof interval.min === 'number') {
                                    tMin = interval.min; tMax = interval.max;
                                }
                                result.interval = { min: tMin, max: tMax };
                            }
                        } catch (e) { }

                        try {
                            var tMid = (tMin + tMax) / 2;
                            var ptAndTangent = edge.GetPointAndTangent(tMid);
                            if (ptAndTangent) {
                                result.centroid = formatPt(ptAndTangent.position || ptAndTangent);
                                if (ptAndTangent.tangent) {
                                    result.tangent = formatPt(ptAndTangent.tangent);
                                }
                            } else {
                                result.centroid = formatPt(edge.GetPoint(tMid));
                            }
                        } catch (e) {
                            try { result.centroid = formatPt(edge.GetPoint((tMin + tMax) / 2)); } catch (err) { }
                        }

                        // Сбор вершин
                        try {
                            var targetEdgeForVerts = (resolvedType === '6') ? edges : [edge];
                            var uniqueVertsList = new Map();
                            targetEdgeForVerts.forEach(function (e) {
                                var ev = getEdgeVertices(e, modelObj);
                                ev.forEach(function (v) {
                                    if (v && typeof v.Id === 'function') {
                                        uniqueVertsList.set(v.Id(), { id: v.Id(), coords: formatPt(v.GetPoint()) });
                                    }
                                });
                            });
                            result.resolvedVertices = Array.from(uniqueVertsList.values());
                        } catch (e) { }

                        try {
                            var curveWrapper = edge.GetCurve();
                            if (curveWrapper) {
                                var geom = curveWrapper.curve || curveWrapper;
                                result.geometryType = geom.constructor?.name || geom.Class?.() || "Unknown";

                                var parseCurveGeometry = function (g) {
                                    if (!g) return null;
                                    var res = { classId: g.Class ? g.Class() : null, className: g.constructor?.name };
                                    var info = null;
                                    try { if (typeof g.GetInfo === 'function') info = g.GetInfo(); } catch (err) { }
                                    if (info) {
                                        res.rawInfo = {};
                                        for (var k in info) res.rawInfo[k] = safeFormat(info[k]);
                                        if (info.vertCoords && info.vertDim) {
                                            var coords = Array.from(info.vertCoords);
                                            var dim = info.vertDim;
                                            var pts = [];
                                            for (var i = 0; i < coords.length; i += dim) {
                                                if (dim === 2) pts.push({ u: coords[i], v: coords[i + 1] });
                                                else pts.push({ x: coords[i], y: coords[i + 1], z: coords[i + 2] });
                                            }
                                            res.controlPoints = pts;
                                        }
                                    }
                                    var innerCurve = g.curve || info?.curve;
                                    var surface = g.surface || info?.surface;
                                    try {
                                        if (innerCurve && typeof innerCurve === 'object') res.innerCurve = parseCurveGeometry(innerCurve);
                                        if (surface && typeof surface === 'object') {
                                            res.surfaceClass = surface.Class ? surface.Class() : surface.constructor?.name;
                                            if (res.innerCurve && res.innerCurve.controlPoints && typeof surface.GetPoint === 'function') {
                                                res.controlPoints3D = res.innerCurve.controlPoints.map(function (pt) {
                                                    if (pt.u !== undefined && pt.v !== undefined) {
                                                        try { return formatPt(surface.GetPoint(pt.u, pt.v)); } catch (err) { return null; }
                                                    }
                                                    return null;
                                                }).filter(Boolean);
                                            }
                                        }
                                    } catch (err) { }
                                    return res;
                                };

                                var curveDetails = parseCurveGeometry(geom);
                                if (curveDetails) {
                                    result.curveDetails = curveDetails;
                                    result.nurbs = {
                                        degree: curveDetails.rawInfo?.degree,
                                        spans: curveDetails.rawInfo?.spans || curveDetails.rawInfo?.numSpans || 0,
                                        periodic: curveDetails.rawInfo?.periodic || curveDetails.rawInfo?.isPeriodic,
                                        rational: curveDetails.rawInfo?.rational || curveDetails.rawInfo?.isRational,
                                        controlPointsCount: curveDetails.controlPoints ? curveDetails.controlPoints.length : 0,
                                        hasControlPoints3D: !!curveDetails.controlPoints3D,
                                        controlPoints3DCount: curveDetails.controlPoints3D ? curveDetails.controlPoints3D.length : 0
                                    };
                                }
                            }
                        } catch (e) { }
                    }
                }
                // 3. Curve Vertices / Vertex
                else if (isVertex) {
                    var vertices = _util.safeGetVertices(modelObj);
                    var vertex = null;
                    if (entityId >= 0 && entityId < vertices.length) {
                        vertex = vertices[entityId];
                    } else {
                        vertex = vertices.find(function (v) { return v.Id() === entityId; });
                    }

                    if (vertex) {
                        result.centroid = formatPt(vertex.GetPoint());

                        try {
                            var edgesObj = vertex.GetEdges();
                            var tangents = [];
                            if (edgesObj) {
                                if (edgesObj.in) {
                                    var inEdges = toJSArray(edgesObj.in.GetEdges ? edgesObj.in.GetEdges() : edgesObj.in);
                                    for (var i = 0; i < inEdges.length; i++) {
                                        var t = inEdges[i].GetPointAndTangent(1.0)?.tangent;
                                        if (t) tangents.push({ vector: formatPt(t), type: 'in' });
                                    }
                                }
                                if (edgesObj.out) {
                                    var outEdges = toJSArray(edgesObj.out.GetEdges ? edgesObj.out.GetEdges() : edgesObj.out);
                                    for (var i = 0; i < outEdges.length; i++) {
                                        var t = outEdges[i].GetPointAndTangent(0.0)?.tangent;
                                        if (t) tangents.push({ vector: formatPt(t), type: 'out' });
                                    }
                                }
                            }
                            if (tangents.length > 0) {
                                result.tangents = tangents;
                            }
                        } catch (e) { }
                    }
                }
                // 4. CVs (управляющие точки)
                else if (isCV) {
                    var cvsCol = _util.resolveCVs(item, lod);
                    var foundPt = null;

                    if (cvsCol) {
                        try {
                            if (typeof cvsCol.GetIds === 'function') {
                                var cvIds = [];
                                var rawIds = cvsCol.GetIds();
                                var idSize = typeof rawIds.Size === 'function' ? rawIds.Size() : (rawIds.length || 0);
                                for (var j = 0; j < idSize; j++) {
                                    cvIds.push(typeof rawIds.Get === 'function' ? rawIds.Get(j) : rawIds[j]);
                                }

                                var idx = cvIds.indexOf(entityId);
                                if (idx !== -1) {
                                    var rawPoints = cvsCol.GetPoints();
                                    var pt = typeof rawPoints.Get === 'function' ? rawPoints.Get(idx) : rawPoints[idx];
                                    if (pt) {
                                        foundPt = formatPt(pt);
                                    }
                                }
                            } else {
                                var cvObj = null;
                                if (typeof cvsCol.get === 'function' && entityId >= 0 && entityId < cvsCol.length) {
                                    cvObj = cvsCol.get(entityId);
                                } else if (typeof cvsCol.lookup === 'function') {
                                    cvObj = cvsCol.lookup(entityId);
                                }

                                if (cvObj && cvObj.position) {
                                    foundPt = formatPt(cvObj.position);
                                } else {
                                    var rawPoints = cvsCol.GetPoints();
                                    var pt = typeof rawPoints.Get === 'function' ? rawPoints.Get(entityId) : rawPoints[entityId];
                                    if (pt) {
                                        foundPt = formatPt(pt);
                                    }
                                }
                            }
                        } catch (e) { }
                    }

                    // Фоллбэк для бета-версии
                    if (!foundPt && modelObj && typeof modelObj.GetVertices === 'function') {
                        try {
                            var vertices = _util.safeGetVertices(modelObj);
                            var vertex = vertices.find(function (v) { return v.Id() === entityId; });
                            if (vertex) {
                                foundPt = formatPt(vertex.GetPoint());
                            }
                        } catch (e) { }
                    }

                    if (foundPt) {
                        result.centroid = foundPt;
                    }
                }

                // Анализ N-угольника (N-Gon)
                try {
                    var bodyFaces = _util.safeGetFaces(modelObj);
                    var isWireBody = bodyFaces.length === 0;
                    var targetEdges = [];
                    var titleStr = "";

                    if (resolvedType === '2' || resolvedType === '3') {
                        var faces = _util.safeGetFaces(modelObj);
                        var face = faces.find(function (f) { return f.Id() === entityId; }) || faces[0];
                        if (face) {
                            targetEdges = _util.safeGetEdges(face);
                            titleStr = "Грань ID: " + face.Id();
                        }
                    } else if (isWireBody || resolvedType === '6') {
                        targetEdges = _util.safeGetEdges(modelObj);
                        titleStr = "WireBody ID: " + modelObj.Id();
                    } else {
                        var edges = _util.safeGetEdges(modelObj);
                        var edge = (entityId !== null) ? edges.find(function (e) { return e.Id() === entityId; }) : edges[0];
                        if (edge) {
                            var edgeFaces = _util.safeGetFaces(edge);
                            if (edgeFaces.length > 0) {
                                targetEdges = _util.safeGetEdges(edgeFaces[0]);
                                titleStr = "Грань ребра ID: " + edgeFaces[0].Id();
                            } else {
                                targetEdges = edges;
                                titleStr = "Ребра WireBody ID: " + modelObj.Id();
                            }
                        }
                    }

                    if (targetEdges.length > 0) {
                        var uniqueVerts = new Map();
                        targetEdges.forEach(function (e) {
                            var ev = getEdgeVertices(e, modelObj);
                            ev.forEach(function (v) {
                                uniqueVerts.set(v.Id(), formatPt(v.GetPoint()));
                            });
                        });

                        result.ngonDetails = {
                            objectType: titleStr,
                            sidesCount: targetEdges.length,
                            verticesCount: uniqueVerts.size,
                            vertices: Array.from(uniqueVerts.values())
                        };
                    }
                } catch (e) { }

                return result;
            };

            // ── НОВЫЕ МАТЕМАТИЧЕСКИЕ И ТОПОЛОГИЧЕСКИЕ МЕТОДЫ ──────────────────────

            Bridge.evalMass = async function (idsArray) {
                var pk = window.PK || window.PK_STOLEN;
                if (!pk) throw new Error('[PCMC_Bridge] PK engine not found');
                if (!Array.isArray(idsArray)) idsArray = [idsArray];

                var ctx = pk.Context.Get();
                var evaluator = new pk.Eval(ctx);

                // Важно: WASM ядро требует жесткой типизации (Int32Array)
                var typedArray = new Int32Array(idsArray);
                var mass = await evaluator.MassProperties_async(typedArray);

                return {
                    amountSum: mass.amountSum,
                    centroid: Bridge._modules.utils.parseCentroid(mass)
                };
            };

            Bridge.getEdgePoints = function (edge, steps, qualityMultiplier) {
                steps = steps || 25;
                try {
                    // Оптимизация прямых ребер: не требуются промежуточные точки
                    var isLine = false;
                    if (typeof edge.IsLine === 'function') {
                        isLine = edge.IsLine();
                    } else if (typeof edge.GetCurve === 'function') {
                        var curve = edge.GetCurve();
                        if (curve && typeof curve.IsLine === 'function') {
                            isLine = curve.IsLine();
                        }
                    }

                    var readEdgeInterval = function (e) {
                        var iv = typeof e.GetInterval === 'function' ? e.GetInterval() : null;
                        if (!iv) return { tMin: 0, tMax: 1 };
                        if (typeof iv.Get === 'function') return { tMin: iv.Get(0), tMax: iv.Get(1) };
                        if (typeof iv.start === 'number') return { tMin: iv.start, tMax: iv.end };
                        if (typeof iv.min === 'number') return { tMin: iv.min, tMax: iv.max };
                        return { tMin: 0, tMax: 1 };
                    };

                    if (isLine) {
                        var vc = edge.GetVertices();
                        var vs = [];
                        if (vc.left && vc.right) vs = [vc.left, vc.right];
                        else vs = typeof vc.GetVertices === 'function' ? vc.GetVertices() : [...vc];

                        if (vs.length >= 2) {
                            var p1 = vs[0].GetPoint();
                            var p2 = vs[1].GetPoint();
                            // edge.GetVertices() order is arbitrary; align [p1, p2] with the curve direction (tMin -> tMax).
                            if (typeof edge.GetPoint === 'function') {
                                try {
                                    var startPt = edge.GetPoint(readEdgeInterval(edge).tMin);
                                    if (startPt) {
                                        var d1 = (p1.x - startPt.x) * (p1.x - startPt.x) + (p1.y - startPt.y) * (p1.y - startPt.y) + (p1.z - startPt.z) * (p1.z - startPt.z);
                                        var d2 = (p2.x - startPt.x) * (p2.x - startPt.x) + (p2.y - startPt.y) * (p2.y - startPt.y) + (p2.z - startPt.z) * (p2.z - startPt.z);
                                        if (d2 < d1) { var tmp = p1; p1 = p2; p2 = tmp; }
                                    }
                                } catch (err) { }
                            }
                            var points = new Float32Array(6);
                            points[0] = p1.x; points[1] = p1.y; points[2] = p1.z;
                            points[3] = p2.x; points[4] = p2.y; points[5] = p2.z;
                            return points;
                        }
                    }

                    // Проверка на окружность / дугу
                    var isCircle = false;
                    if (typeof edge.IsCircle === 'function') {
                        isCircle = edge.IsCircle();
                    } else if (typeof edge.GetCurve === 'function') {
                        var curve = edge.GetCurve();
                        if (curve && typeof curve.IsCircle === 'function') {
                            isCircle = curve.IsCircle();
                        }
                    }

                    // Адаптивное сегментирование с учетом типа кривизны
                    var actualSteps = steps;
                    var len = -1;
                    if (typeof edge.GetLength === 'function') {
                        len = edge.GetLength() * 1000.0;
                    } else if (typeof edge.FindLength === 'function') {
                        len = edge.FindLength() * 1000.0;
                    }

                    var isSpline = !isCircle && !isLine;

                    if (len >= 0) {
                        if (len < 5.0) {
                            actualSteps = isCircle ? 48 : (isSpline ? 64 : 16);
                        } else if (len < 20.0) {
                            actualSteps = isCircle ? 72 : (isSpline ? 96 : 24);
                        } else if (len < 100.0) {
                            actualSteps = isCircle ? 96 : (isSpline ? 128 : 32);
                        } else {
                            actualSteps = isCircle ? 120 : (isSpline ? 160 : 48);
                        }
                    } else {
                        actualSteps = isCircle ? 96 : (isSpline ? 128 : 32);
                    }

                    // Адаптивный расчет шагов на основе сложности B-сплайна
                    if (isSpline) {
                        var info = null;
                        try {
                            var curveWrapper = edge.GetCurve();
                            if (curveWrapper) {
                                var geom = curveWrapper.curve || curveWrapper;
                                if (geom && typeof geom.GetInfo === 'function') {
                                    info = geom.GetInfo();
                                }
                            }
                        } catch (err) {}

                        if (info) {
                            var spans = info.spans || info.numSpans || 0;
                            var controlPointsCount = (info.vertCoords && info.vertDim) ? (info.vertCoords.length / info.vertDim) : 0;
                            var complexity = Math.max(spans, controlPointsCount);
                            if (complexity > 0) {
                                var complexitySteps = complexity * 12;
                                actualSteps = Math.max(actualSteps, complexitySteps);
                            }
                        }
                    }

                    // Применение глобального или индивидуального множителя качества
                    var mult = typeof qualityMultiplier === 'number' 
                        ? qualityMultiplier 
                        : (Bridge.overlay && Bridge.overlay.settings && Bridge.overlay.settings.qualityMultiplier) || 1.0;
                    
                    actualSteps = Math.round(actualSteps * mult);
                    if (actualSteps < 2) actualSteps = 2;

                    var iv = readEdgeInterval(edge);
                    var tMin = iv.tMin, tMax = iv.tMax;
                    var points = new Float32Array((actualSteps + 1) * 3);
                    for (var i = 0; i <= actualSteps; i++) {
                        var t = tMin + (tMax - tMin) * (i / actualSteps);
                        var p = edge.GetPoint(t);
                        var idx = i * 3;
                        points[idx] = p.x; points[idx + 1] = p.y; points[idx + 2] = p.z;
                    }
                    return points;
                } catch (e) {
                    try {
                        var vc = edge.GetVertices();
                        var vs = vc.left && vc.right ? [vc.left, vc.right] : [...vc];
                        var points = new Float32Array(vs.length * 3);
                        vs.forEach(function (v, idx) {
                            var pt = v.GetPoint();
                            var i3 = idx * 3;
                            points[i3] = pt.x; points[i3 + 1] = pt.y; points[i3 + 2] = pt.z;
                        });
                        return points;
                    } catch (err) { }
                }
                return new Float32Array(0);
            };

            Bridge.findSplitPoints = function (versionId) {
                var item = Bridge.lookupItem(versionId);
                if (!item || !item.model) return [];
                var modelObj = item.model;
                var matrix = item.view?.matrixWorld;
                var _util = Bridge._modules.utils;

                var allVerts = _util.safeGetVertices(modelObj);
                var allEdges = _util.safeGetEdges(modelObj);

                function getInterval(e) {
                    var iv = e.GetInterval();
                    var tMin = iv.tmin ?? iv.start ?? iv.min ?? iv.Get?.(0);
                    var tMax = iv.tmax ?? iv.end ?? iv.max ?? iv.Get?.(1);
                    return { tMin: tMin, tMax: tMax };
                }

                function getEdgeVertsIds(e) {
                    try {
                        var vs = _util.getEdgeVertices(e, modelObj);
                        return vs.map(function (v) { return v.Id(); });
                    } catch (err) { return []; }
                }

                function getEdgeFacesIds(e) {
                    try {
                        var faces = _util.safeGetFaces(e);
                        return faces.map(function (f) { return f.Id(); }).sort();
                    } catch (err) { return []; }
                }

                function hasSameAdjacentFaces(e1, e2) {
                    var f1 = getEdgeFacesIds(e1);
                    var f2 = getEdgeFacesIds(e2);
                    if (f1.length !== f2.length) return false;
                    for (var i = 0; i < f1.length; i++) {
                        if (f1[i] !== f2[i]) return false;
                    }
                    return true;
                }

                function localToWorld(pt, matrix) {
                    if (!matrix || !matrix.elements) return pt;
                    var m = matrix.elements;
                    var x = pt.x, y = pt.y, z = pt.z;
                    return {
                        x: m[0] * x + m[4] * y + m[8] * z + m[12],
                        y: m[1] * x + m[5] * y + m[9] * z + m[13],
                        z: m[2] * x + m[6] * y + m[10] * z + m[14]
                    };
                }

                function transformVector(vec, matrix) {
                    if (!vec || !matrix || !matrix.elements) return vec;
                    var m = matrix.elements;
                    var x = vec.x, y = vec.y, z = vec.z;
                    return {
                        x: m[0] * x + m[4] * y + m[8] * z,
                        y: m[1] * x + m[5] * y + m[9] * z,
                        z: m[2] * x + m[6] * y + m[10] * z
                    };
                }

                function norm(v) {
                    var l = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
                    return l > 1e-9 ? { x: v.x / l, y: v.y / l, z: v.z / l } : { x: 0, y: 0, z: 0 };
                }

                function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }

                function getVector(obj) {
                    if (!obj) return null;
                    if (typeof obj.x === 'number') return obj;
                    if (obj.tangent && typeof obj.tangent.x === 'number') return obj.tangent;
                    if (obj.direction && typeof obj.direction.x === 'number') return obj.direction;
                    if (obj.position && typeof obj.position.x === 'number') return obj.position;
                    return null;
                }

                function tangentNear(e, point, vId) {
                    try {
                        var t = 0.0;
                        var resolved = false;
                        var methodUsed = "none";
                        
                        var vs = _util.getEdgeVertices(e, modelObj);
                        if (vs && vs.length > 0) {
                            if (vs.length === 1) {
                                t = 0.0;
                                resolved = true;
                                methodUsed = "topological (1 vertex)";
                            } else {
                                if (vId === vs[0].Id()) {
                                    t = 0.0;
                                    resolved = true;
                                    methodUsed = "topological (start)";
                                } else if (vs[1] && vId === vs[1].Id()) {
                                    t = 1.0;
                                    resolved = true;
                                    methodUsed = "topological (end)";
                                }
                            }
                        }
                        
                        if (!resolved) {
                            var pStart = localToWorld(e.GetPoint(0.0), matrix);
                            var pEnd = localToWorld(e.GetPoint(1.0), matrix);
                            var distStart = Math.hypot(pStart.x - point.x, pStart.y - point.y, pStart.z - point.z);
                            var distEnd = Math.hypot(pEnd.x - point.x, pEnd.y - point.y, pEnd.z - point.z);
                            t = distStart < distEnd ? 0.0 : 1.0;
                            methodUsed = "geometric (distance)";
                        }
                        
                        var r = e.GetPointAndTangent(t);
                        var vec = getVector(r);
                        var worldVec = vec ? transformVector(vec, matrix) : null;
                        
                        dbgLog("[tangentNear] Edge ID:", e.Id(), 
                                    "vId:", vId,
                                    "method:", methodUsed,
                                    "vsIds:", JSON.stringify(vs ? vs.map(function(v){return v.Id();}) : []),
                                    "eval t:", t,
                                    "localVec:", vec ? (vec.x.toFixed(4) + "," + vec.y.toFixed(4) + "," + vec.z.toFixed(4)) : "null",
                                    "worldVec:", worldVec ? (worldVec.x.toFixed(4) + "," + worldVec.y.toFixed(4) + "," + worldVec.z.toFixed(4)) : "null"
                                   );
                                   
                        return worldVec ? norm(worldVec) : null;
                    } catch (err) { 
                        dbgLog("[tangentNear] Edge ID:", e.Id(), "FAILED with error:", err.message || err);
                        return null; 
                    }
                }

                var ANGLE_THRESHOLD = 3; // Градусы
                var splitPoints = [];

                dbgLog("[findSplitPoints] Scanning body subgeometry: Vertices count =", allVerts.length, ", Edges count =", allEdges.length);

                allVerts.forEach(function (v) {
                    var vId = v.Id();
                    var incident = allEdges.filter(function (e) { 
                        var ids = getEdgeVertsIds(e);
                        return ids.includes(vId); 
                    });

                    dbgLog("[findSplitPoints] Vertex ID:", vId, 
                                "Incident edges count:", incident.length, 
                                "Incident IDs:", JSON.stringify(incident.map(function(e){ return e.Id(); }))
                               );

                    if (incident.length < 2) return;

                    // Check all unique pairs of incident edges
                    for (var i = 0; i < incident.length; i++) {
                        for (var j = i + 1; j < incident.length; j++) {
                            var e1 = incident[i], e2 = incident[j];
                            var t1 = tangentNear(e1, v.GetPoint(), vId);
                            var t2 = tangentNear(e2, v.GetPoint(), vId);

                            if (!t1 || !t2) {
                                dbgLog("[findSplitPoints] Vertex ID:", vId, "tangents calculation failed for pair:", e1.Id(), e2.Id(), "t1:", t1, "t2:", t2);
                                continue;
                            }

                            var cosAngle = dot(t1, t2);
                            var angleDeg = Math.acos(Math.max(-1, Math.min(1, cosAngle))) * 180 / Math.PI;
                            var isCollinear = angleDeg < ANGLE_THRESHOLD || angleDeg > (180 - ANGLE_THRESHOLD);
                            var sameFaces = hasSameAdjacentFaces(e1, e2);

                            dbgLog("[findSplitPoints] Vertex ID:", vId, "Pair:", e1.Id(), e2.Id(),
                                        "Angle:", angleDeg.toFixed(4), 
                                        "isCollinear:", isCollinear, 
                                        "sameFaces:", sameFaces, 
                                        "f1:", JSON.stringify(getEdgeFacesIds(e1)),
                                        "f2:", JSON.stringify(getEdgeFacesIds(e2))
                                       );

                            if (isCollinear && sameFaces) {
                                splitPoints.push({ vertex: v, edges: [e1, e2], angle: angleDeg });
                                dbgLog("[findSplitPoints] Found split pair at Vertex ID:", vId, "Edges:", e1.Id(), e2.Id());
                                break; // We found the split pair for this vertex, stop checking other pairs
                            }
                        }
                    }
                });

                dbgLog("[findSplitPoints] Scan completed. Found split points:", splitPoints.length);
                return splitPoints;
            };

            Bridge.selectSubGeometryByPersistentId = async function (type, bodyVersionId, persistentId, append) {
                var item = Bridge.lookupItem(bodyVersionId);
                if (!item || !item.model) return false;
                var entities = (type === 'face') ? Bridge.safeGetFaces(item.model) : Bridge.safeGetEdges(item.model);
                var found = entities.find(function (ent) {
                    return typeof ent.GetIdentifier === 'function' && ent.GetIdentifier() === persistentId;
                });
                if (found) {
                    return await Bridge.selectSubGeometry(type, bodyVersionId, found.Id(), append);
                }
                return false;
            };
        }
    });
})();
