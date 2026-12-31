// #outliner/modules/mesh_preview_module.js
// Модификатор Mesh Preview: отображение полигональной сетки поверх нативных CAD-тел
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};
    const P = window.PCMC_Outliner = window.PCMC_Outliner || {};

    const t = (k, fb) => (window.PCMC_SubD_t ? window.PCMC_SubD_t(k, fb) : (fb !== undefined ? fb : k));

    const MESH_PREVIEW_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>';
    const REFRESH_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.1679 8C19.6247 4.46819 16.1006 2 11.9999 2C6.81459 2 2.55104 5.94668 2.04932 11"/><path d="M17 8H21.4V3"/><path d="M2.88146 16C4.42458 19.5318 7.94874 22 12.0494 22C17.2347 22 21.4983 18.0533 22 13"/><path d="M7.04932 16H2.64932V21"/></svg>';
    const TRI_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 3 22 21 2 21"/></svg>';
    const QUAD_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="12" y1="3" x2="12" y2="21"/></svg>';
    const NGON_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 21 7 21 17 12 22 3 17 3 7"/></svg>';

    const TOPOLOGY_MODES = [
        { id: 'tris', name: 'Tris', icon: 'mesh-type-tri', fallbackSvg: TRI_ICON_SVG },
        { id: 'quads', name: 'Quads', icon: 'mesh-type-quad', fallbackSvg: QUAD_ICON_SVG },
        { id: 'ngons', name: 'N-gons', icon: 'mesh-type-ngon', fallbackSvg: NGON_ICON_SVG }
    ];

    function getNextTopology(currentId) {
        const idx = TOPOLOGY_MODES.findIndex(m => m.id === currentId);
        const nextIdx = (idx + 1) % TOPOLOGY_MODES.length;
        return TOPOLOGY_MODES[nextIdx];
    }

    function getTopologyInfo(id) {
        return TOPOLOGY_MODES.find(m => m.id === id) || TOPOLOGY_MODES[1];
    }

    function getDocKey() {
        return S.getDocKey ? S.getDocKey() : 'default';
    }

    function getStorage() {
        if (!S.Storage) return { modifiers: {} };
        const fileKey = S.CONFIG?.MESH_PREVIEW_DATA_FILE || 'mesh_preview_data';
        return S.Storage.get(fileKey, { modifiers: {} }) || { modifiers: {} };
    }

    function saveStorage(data) {
        if (S.Storage) {
            const fileKey = S.CONFIG?.MESH_PREVIEW_DATA_FILE || 'mesh_preview_data';
            S.Storage.set(fileKey, data);
        }
    }

    function getModifierState(dbKey) {
        if (!dbKey) return null;
        const data = getStorage();
        const key = `${getDocKey()}:${dbKey}`;
        return data.modifiers ? (data.modifiers[key] || null) : null;
    }

    function isMeshPreviewActive(dbKey) {
        const state = getModifierState(dbKey);
        return !!(state && state.enabled);
    }

    function getIcon(name, fallbackSvg) {
        if (window.PCMC_IconManager && typeof window.PCMC_IconManager.getIcon === 'function') {
            return window.PCMC_IconManager.getIcon(name, S.MOD_DIR || '', fallbackSvg || '');
        }
        return fallbackSvg || '';
    }

    // ── 0. СИНГЛТОН WS-КЛИЕНТА К ЯДРУ 8980 (ADVANCED MODE) ───────────────────
    const WsBridge = {
        ws: null,
        status: 'disconnected', // 'disconnected' | 'connecting' | 'ready'
        msgId: 1,
        catalog: new Map(), // version_id -> { object_id, version_id, name }
        filename: '',
        pendingRequests: new Map(), // reqId -> { resolve, reject, type }
        reconnectTimer: null,

        init: function () {
            if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
                return;
            }
            this.setStatus('connecting');
            try {
                this.ws = new WebSocket('ws://127.0.0.1:8980');
                this.ws.binaryType = 'arraybuffer';

                this.ws.onopen = () => {
                    this.sendHandshake();
                };

                this.ws.onmessage = (e) => {
                    this.handleMessage(e.data);
                };

                this.ws.onerror = () => {
                    this.setStatus('disconnected');
                };

                this.ws.onclose = () => {
                    this.setStatus('disconnected');
                    this.scheduleReconnect();
                };
            } catch (err) {
                this.setStatus('disconnected');
                this.scheduleReconnect();
            }
        },

        setStatus: function (s) {
            if (this.status !== s) {
                this.status = s;
                window.dispatchEvent(new CustomEvent('pcmc-bridge-status-changed', {
                    detail: { status: s }
                }));
            }
        },

        scheduleReconnect: function () {
            if (this.reconnectTimer) return;
            this.reconnectTimer = setTimeout(() => {
                this.reconnectTimer = null;
                const hasAdv = Array.from(Engine.active.values()).some(e => e.isAdvanced);
                if (hasAdv) {
                    this.init();
                }
            }, 3000);
        },

        sendHandshake: function () {
            const buf = new Uint32Array([100, this.msgId++]).buffer;
            this.ws.send(buf);
        },

        requestCatalog: function () {
            return new Promise((resolve, reject) => {
                if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
                    return reject(new Error('WebSocket not connected'));
                }
                const reqId = this.msgId++;
                this.pendingRequests.set(reqId, { resolve, reject, type: 'catalog' });
                this.ws.send(new Uint32Array([22, reqId]).buffer);
                setTimeout(() => {
                    if (this.pendingRequests.has(reqId)) {
                        this.pendingRequests.delete(reqId);
                        reject(new Error('Catalog request timeout'));
                    }
                }, 3000);
            });
        },

        handleMessage: function (buf) {
            const view = new DataView(buf);
            const msgType = view.getUint32(0, true);

            // Handshake response
            if (msgType === 100) {
                this.setStatus('ready');
                this.requestCatalog().catch(() => {});
                return;
            }

            // Object Catalog (LIST_VISIBLE_1 = 22 or 20)
            if (msgType === 22 || msgType === 20) {
                let off = 4;
                const respMsgId = view.getUint32(off, true); off += 4;
                const code = view.getUint32(off, true); off += 4;

                const fnLen = view.getUint32(off, true); off += 4;
                this.filename = new TextDecoder().decode(new Uint8Array(buf, off, fnLen)); off += fnLen;
                off += (4 - (fnLen % 4)) % 4 + 4; // padding + file_version

                const numMsgs = view.getUint32(off, true); off += 4;
                this.catalog.clear();

                for (let m = 0; m < numMsgs; m++) {
                    const itemLen = view.getUint32(off, true); off += 4;
                    const subType = view.getUint32(off, true);
                    if (subType === 1 || subType === 2) {
                        const numObjs = view.getUint32(off + 4, true);
                        let oOff = off + 8;
                        for (let o = 0; o < numObjs; o++) {
                            const oType = view.getUint32(oOff, true); oOff += 4;
                            const oId = view.getUint32(oOff, true); oOff += 4;
                            const vId = view.getUint32(oOff, true); oOff += 4;
                            oOff += 12; // skip parent, material, flags
                            const nLen = view.getUint32(oOff, true); oOff += 4;
                            const name = new TextDecoder().decode(new Uint8Array(buf, oOff, nLen)); oOff += nLen;
                            oOff += (4 - (nLen % 4)) % 4;

                            if (oType === 0 || oType === 1) {
                                this.catalog.set(vId, { object_id: oId, version_id: vId, name: name });
                                const nV = view.getUint32(oOff, true); oOff += 4 + nV * 12;
                                const nF = view.getUint32(oOff, true); oOff += 4 + nF * 12;
                                const nN = view.getUint32(oOff, true); oOff += 4 + nN * 12;
                                const nG = view.getUint32(oOff, true); oOff += 4 + nG * 4;
                                const nFID = view.getUint32(oOff, true); oOff += 4 + nFID * 4;
                            }
                        }
                    }
                    off += itemLen;
                }

                if (this.pendingRequests.has(respMsgId)) {
                    const req = this.pendingRequests.get(respMsgId);
                    this.pendingRequests.delete(respMsgId);
                    req.resolve(this.catalog);
                }
                return;
            }

            // Tessellation response (REFACET_SOME_1 = 26)
            if (msgType === 26) {
                let off = 4;
                const respMsgId = view.getUint32(off, true); off += 4;
                const code = view.getUint32(off, true); off += 4;

                const rFnLen = view.getUint32(off, true); off += 4;
                off += rFnLen + ((4 - (rFnLen % 4)) % 4) + 4; // padding + file_version

                const numItems = view.getUint32(off, true); off += 4;
                const items = [];

                for (let it = 0; it < numItems; it++) {
                    const pId = view.getUint32(off, true); off += 4;
                    const ver = view.getUint32(off, true); off += 4;

                    const numFaceFacets = view.getUint32(off, true); off += 4;
                    const faces = new Int32Array(buf.slice(off, off + numFaceFacets * 4)); off += numFaceFacets * 4;

                    const numPositions = view.getUint32(off, true); off += 4;
                    const positions = new Float32Array(buf.slice(off, off + numPositions * 4)); off += numPositions * 4;

                    const numIndex = view.getUint32(off, true); off += 4;
                    const indices = new Int32Array(buf.slice(off, off + numIndex * 4)); off += numIndex * 4;

                    items.push({ pId, ver, faces, positions, indices });
                }

                if (this.pendingRequests.has(respMsgId)) {
                    const req = this.pendingRequests.get(respMsgId);
                    this.pendingRequests.delete(respMsgId);
                    req.resolve(items);
                }
                return;
            }
        },

        async requestMesh(versionId, opts) {
            if (this.status !== 'ready') {
                this.init();
                await new Promise((resolve, reject) => {
                    let waited = 0;
                    const check = setInterval(() => {
                        if (this.status === 'ready') { clearInterval(check); resolve(); }
                        waited += 100;
                        if (waited > 3000) { clearInterval(check); reject(new Error('WebSocket 8980 not connected')); }
                    }, 100);
                });
            }

            if (!this.catalog.has(versionId)) {
                await this.requestCatalog();
            }

            let match = this.catalog.get(versionId);
            if (!match) {
                await this.requestCatalog();
                match = this.catalog.get(versionId);
            }

            if (!match) {
                throw new Error(`Body with versionId ${versionId} not found in 8980 catalog`);
            }

            const meshType = opts?.meshType || 'quads';
            let maxSides = 4;
            let planeAngle = 0.0;
            if (meshType === 'tris') {
                maxSides = 3;
                planeAngle = 0.0;
            } else if (meshType === 'ngons') {
                maxSides = 128;
                planeAngle = Math.PI / 4.0;
            }

            const chordTol = opts?.chordTol !== undefined ? Number(opts.chordTol) : 0.01;
            let angleRad = 0.44;
            if (opts?.angleTol !== undefined) {
                const a = Number(opts.angleTol);
                angleRad = a > 2.0 ? (a * Math.PI / 180.0) : a;
            }

            const parts = [];
            const pU32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); parts.push(b); };
            const pF32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setFloat32(0, v, true); parts.push(b); };
            const pStr = (s) => {
                const enc = new TextEncoder().encode(s);
                const p = (4 - (enc.length % 4)) % 4;
                const res = new Uint8Array(4 + enc.length + p);
                new DataView(res.buffer).setUint32(0, enc.length, true);
                res.set(enc, 4);
                parts.push(res);
            };

            const reqId = this.msgId++;
            pU32(26); // opcode REFACET_SOME_1
            pU32(reqId);
            pStr(this.filename || "");
            pU32(1); // num_ids
            pU32(match.object_id);
            pU32(1); // relative_to_bbox
            pF32(chordTol); // curve_chord_tolerance
            pF32(angleRad); // curve_chord_angle
            pF32(chordTol); // surface_plane_tolerance
            pF32(angleRad); // surface_plane_angle
            pU32(1); // match_topology
            pU32(maxSides); // max_sides: 3, 4, or 128
            pF32(planeAngle); // plane_angle
            pF32(0.0); // min_width
            pF32(0.0); // max_width
            pF32(0.0); // curve_chord_max
            pU32(20501); // shape: FacetShapeType.CUT

            const totalLen = parts.reduce((a, b) => a + b.byteLength, 0);
            const payload = new Uint8Array(totalLen);
            let poff = 0;
            parts.forEach(p => { payload.set(p, poff); poff += p.byteLength; });

            return new Promise((resolve, reject) => {
                this.pendingRequests.set(reqId, { resolve, reject, type: 'refacet' });
                this.ws.send(payload.buffer);
                setTimeout(() => {
                    if (this.pendingRequests.has(reqId)) {
                        this.pendingRequests.delete(reqId);
                        reject(new Error('Tessellation request timeout'));
                    }
                }, 5000);
            });
        }
    };

    // Извлечение рёбер полигонов из contiguous runs граней (без внутренних диагоналей триангуляции)
    // Извлечение рёбер полигонов: для tris — треугольники по 3 индекса, для quads/ngons — границы полигонов
    function buildPolygonLineIndices(indices, faces, meshType) {
        const lineIdxList = [];
        const edgeSet = new Set();

        if (meshType === 'tris' || !faces || faces.length === 0) {
            for (let i = 0; i < indices.length; i += 3) {
                const a = indices[i];
                const b = indices[i + 1];
                const c = indices[i + 2];

                const e1 = a < b ? (a + '_' + b) : (b + '_' + a);
                if (!edgeSet.has(e1)) { edgeSet.add(e1); lineIdxList.push(a, b); }

                const e2 = b < c ? (b + '_' + c) : (c + '_' + b);
                if (!edgeSet.has(e2)) { edgeSet.add(e2); lineIdxList.push(b, c); }

                const e3 = c < a ? (c + '_' + a) : (a + '_' + c);
                if (!edgeSet.has(e3)) { edgeSet.add(e3); lineIdxList.push(c, a); }
            }
        } else {
            let start = 0;
            const len = faces.length;

            while (start < len) {
                let end = start + 1;
                while (end < len && faces[end] === faces[start]) end++;
                const polyLen = end - start;

                for (let e = 0; e < polyLen; e++) {
                    const a = indices[start + e];
                    const b = indices[start + ((e + 1) % polyLen)];
                    const ek = a < b ? (a + '_' + b) : (b + '_' + a);
                    if (!edgeSet.has(ek)) {
                        edgeSet.add(ek);
                        lineIdxList.push(a, b);
                    }
                }
                start = end;
            }
        }

        let maxIdx = 0;
        for (let i = 0; i < lineIdxList.length; i++) {
            if (lineIdxList[i] > maxIdx) maxIdx = lineIdxList[i];
        }
        return maxIdx < 65535 ? new Uint16Array(lineIdxList) : new Uint32Array(lineIdxList);
    }

    // Всплывающее окно выбора цвета на базе палитры _PCMC_UI_CORE
    function openColorPickerPopup(anchorEl, curColor, onSelect) {
        document.querySelectorAll('.pcmc-color-popup').forEach(p => p.remove());

        const popup = document.createElement('div');
        popup.className = 'pcmc-color-popup';
        popup.style.cssText = `
            position: fixed;
            z-index: 100100;
            width: 216px;
            padding: 10px;
            background: rgb(var(--neutral-900, 24 24 27) / 0.96);
            backdrop-filter: blur(16px);
            -webkit-backdrop-filter: blur(16px);
            border: 1px solid rgb(var(--neutral-700, 63 63 70) / 0.8);
            border-radius: 8px;
            box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.6), 0 8px 10px -6px rgba(0, 0, 0, 0.6);
            display: flex;
            flex-direction: column;
            gap: 8px;
            cursor: default;
        `;
        document.body.appendChild(popup);

        const rect = anchorEl.getBoundingClientRect();
        let top = rect.bottom + 5;
        if (top + 260 > window.innerHeight) top = Math.max(10, rect.top - 260 - 5);
        let left = rect.left;
        if (left + 220 > window.innerWidth) left = window.innerWidth - 225;
        popup.style.top = `${top}px`;
        popup.style.left = `${left}px`;

        const iRow = document.createElement('div');
        iRow.style.cssText = 'display:flex; gap:6px; align-items:center;';

        const hInp = document.createElement('input');
        hInp.type = 'text';
        hInp.className = 'pcmc-input';
        hInp.value = curColor || '#00ff88';
        hInp.style.cssText = 'flex:1; height:24px; font-family:monospace; font-size:11px; padding:2px 6px;';
        const stopP = (ev) => ev.stopPropagation();
        hInp.addEventListener('keydown', stopP);
        hInp.addEventListener('keyup', stopP);
        hInp.addEventListener('keypress', stopP);

        const cInp = document.createElement('input');
        cInp.type = 'color';
        cInp.value = (curColor && curColor.startsWith('#') && curColor.length === 7) ? curColor : '#00ff88';
        cInp.style.cssText = 'width:24px; height:24px; padding:0; border:none; background:none; cursor:pointer; border-radius:4px;';

        hInp.oninput = () => {
            const val = hInp.value.trim();
            if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                cInp.value = val;
                onSelect(val);
            }
        };
        cInp.oninput = () => {
            hInp.value = cInp.value;
            onSelect(cInp.value);
        };
        iRow.append(hInp, cInp);
        popup.appendChild(iRow);

        const pal = document.createElement('div');
        pal.style.cssText = 'display:grid; grid-template-columns: repeat(9, 1fr); gap:4px; max-height:140px; overflow-y:auto; padding:2px;';

        const paletteColors = (window.PCMC_UI && window.PCMC_UI.colors) || [
            '#ef4444', '#b91c1c', '#f97316', '#c2410c', '#ed593d',
            '#facc15', '#a16207', '#eab308', '#84cc16', '#15803d', '#22c55e', '#10b981', '#3ded7d',
            '#14b8a6', '#0f766e', '#06b6d4', '#0ea5e9', '#3b82f6', '#1d4ed8', '#3dc5ed',
            '#6366f1', '#4338ca', '#8b5cf6', '#7c3aed', '#a855f7',
            '#d946ef', '#a21caf', '#ec4899', '#be123c',
            '#ffffff', '#fafafa', '#f5f5f5', '#eeeeee', '#e5e5e5',
            '#dcdcdc', '#d2d2d2', '#cccccc', '#999999', '#666666',
            '#444444', '#262626', '#1e1e1e', '#171717', '#0f0f0f', '#000000'
        ];

        paletteColors.forEach(c => {
            const sq = document.createElement('div');
            sq.style.cssText = `width:16px; height:16px; border-radius:3px; background-color:${c}; cursor:pointer; border:1px solid rgba(255,255,255,0.15); transition:transform 0.1s;`;
            sq.title = c;
            sq.onmouseenter = () => { sq.style.transform = 'scale(1.2)'; };
            sq.onmouseleave = () => { sq.style.transform = 'scale(1.0)'; };
            sq.onclick = (e) => {
                e.stopPropagation();
                hInp.value = c;
                cInp.value = c;
                onSelect(c);
                popup.remove();
            };
            pal.appendChild(sq);
        });
        popup.appendChild(pal);

        const closePop = (ev) => {
            if (!popup.contains(ev.target) && !anchorEl.contains(ev.target)) {
                popup.remove();
                document.removeEventListener('pointerdown', closePop, true);
            }
        };
        setTimeout(() => {
            document.addEventListener('pointerdown', closePop, true);
        }, 50);
    }

    // Кэш сгенерированных сеток: key -> { positions, lineIndices }
    const meshCache = new Map();

    function getCacheKey(versionId, opts) {
        const type = opts?.meshType || 'quads';
        const chord = opts?.chordTol !== undefined ? Number(opts.chordTol) : 0.01;
        const angle = opts?.angleTol !== undefined ? Number(opts.angleTol) : 25;
        return `${versionId}_${type}_${chord.toFixed(4)}_${angle.toFixed(1)}`;
    }

    function createLineSegmentsObject(posAttrOrArray, lineIndices, opts, matrixWorld, dbKey) {
        const T = window.THREE;
        if (!T || !posAttrOrArray) return null;

        const lineGeom = new T.BufferGeometry();
        if (posAttrOrArray.isBufferAttribute || posAttrOrArray.array) {
            lineGeom.setAttribute('position', posAttrOrArray);
        } else {
            lineGeom.setAttribute('position', new T.BufferAttribute(posAttrOrArray, 3));
        }
        lineGeom.setIndex(new T.BufferAttribute(lineIndices, 1));
        lineGeom.boundingSphere = new T.Sphere(new T.Vector3(0, 0, 0), Infinity);

        const colorHex = opts?.color || '#00ff88';
        const opacityVal = opts?.opacity !== undefined ? Number(opts.opacity) : 0.95;

        const lineMat = new T.LineBasicMaterial({
            color: new T.Color(colorHex),
            depthTest: true,
            depthWrite: false,
            transparent: true,
            opacity: opacityVal
        });

        // Смещение в вершинном шейдере для устранения z-fighting и компенсации сагитты на криволинейных поверхностях (сферах)
        lineMat.onBeforeCompile = function (shader) {
            if (shader.vertexShader.indexOf('#include <project_vertex>') !== -1) {
                shader.vertexShader = shader.vertexShader.replace(
                    '#include <project_vertex>',
                    '#include <project_vertex>\n gl_Position.z -= 0.004 * gl_Position.w;'
                );
            }
        };

        const lineMesh = new T.LineSegments(lineGeom, lineMat);
        lineMesh.renderOrder = 999;
        lineMesh.frustumCulled = false;
        lineMesh.matrixAutoUpdate = false;
        if (dbKey !== undefined && dbKey !== null) {
            lineMesh.userData = { isMeshPreview: true, dbKey: String(dbKey) };
        }

        if (matrixWorld) {
            lineMesh.matrix.copy(matrixWorld);
            lineMesh.matrixWorld.copy(matrixWorld);
        }

        return { lineMesh, geom: lineGeom, mat: lineMat };
    }

    // ── 1. ВЫСОКОПРОИЗВОДИТЕЛЬНЫЙ POST-RENDER ДВИЖОК ──────────────────────────
    const Engine = {
        active: new Map(), // dbKey (String) -> { lineMesh, geom, mat, body, vId, color, opacity }
        postScene: null,
        postCam: null,
        isHooked: false,
        origRender: null,

        cleanPostSceneForBody: function (keyStr) {
            if (!this.postScene) return;
            const targetStr = String(keyStr);
            const toRemove = [];
            for (let i = 0; i < this.postScene.children.length; i++) {
                const ch = this.postScene.children[i];
                if (ch.userData && ch.userData.dbKey === targetStr) {
                    toRemove.push(ch);
                }
            }
            toRemove.forEach(ch => {
                this.postScene.remove(ch);
                if (ch.geometry) ch.geometry.dispose();
                if (ch.material) ch.material.dispose();
            });
        },

        init: function () {
            const T = window.THREE;
            if (!T) return;

            // Защита WebGLRenderer Plasticity от отсутствующих хуков жизненного цикла Three.js
            if (T.Material && T.Material.prototype) {
                if (!T.Material.prototype.onBeforeRender) T.Material.prototype.onBeforeRender = function () {};
                if (!T.Material.prototype.onAfterRender) T.Material.prototype.onAfterRender = function () {};
            }
            if (T.Object3D && T.Object3D.prototype) {
                if (!T.Object3D.prototype.onBeforeRender) T.Object3D.prototype.onBeforeRender = function () {};
                if (!T.Object3D.prototype.onAfterRender) T.Object3D.prototype.onAfterRender = function () {};
            }

            if (!this.postScene) {
                this.postScene = new T.Scene();
                this.postScene.name = 'PCMC_MeshPreview_PostScene';

                this.postCam = new T.PerspectiveCamera();
                this.postCam.matrixAutoUpdate = false;
            }

            if (!this.isHooked) {
                this.installHook();
            }
        },

        installHook: function () {
            if (this.isHooked) return;
            const Bridge = window.PCMC_Editor;
            const vp = Bridge?.getViewport?.();
            const pass2 = vp?.composer?.composer?.passes?.[2];
            if (!pass2) return;

            this.origRender = pass2.render;
            const self = this;

            pass2.render = function (rnd, writeBuffer, readBuffer, deltaTime, maskActive) {
                const res = self.origRender.apply(this, arguments);

                if (self.active.size > 0) {
                    self.checkAndRebuildModifiedBodies();
                }

                if (self.postScene && self.postScene.children.length > 0) {
                    const cam = pass2.camera || vp.camera;
                    if (cam) {
                        if (cam.matrixWorld) self.postCam.matrixWorld.copy(cam.matrixWorld);
                        if (cam.matrixWorldInverse) self.postCam.matrixWorldInverse.copy(cam.matrixWorldInverse);
                        if (cam.projectionMatrix) self.postCam.projectionMatrix.copy(cam.projectionMatrix);
                        if (cam.position) self.postCam.position.copy(cam.position);
                    }

                    const prevAutoClear = rnd.autoClear;
                    rnd.autoClear = false;

                    try {
                        rnd.render(self.postScene, self.postCam);
                    } catch (e) {
                        console.error('[PCMC] [MeshPreview] Render error:', e);
                    } finally {
                        rnd.autoClear = prevAutoClear;
                    }
                }

                return res;
            };

            // Подписка на системные сигналы Plasticity для немедленного обновления при завершении команд
            const cmdSignalHandler = () => {
                if (self.active.size === 0) return;
                self.checkAndRebuildModifiedBodies();
                self.requestRender();
            };

            if (window.__editor?.signals?.commandFinishedSuccessfully) {
                window.__editor.signals.commandFinishedSuccessfully.add(cmdSignalHandler);
            }
            if (Bridge?.onCommandEnded) Bridge.onCommandEnded(cmdSignalHandler);
            if (Bridge?.onHistoryChanged) Bridge.onHistoryChanged(cmdSignalHandler);
            if (Bridge?.onDatabaseChanged) Bridge.onDatabaseChanged(cmdSignalHandler);

            this.isHooked = true;
        },

        checkAndRebuildModifiedBodies: function () {
            if (this.active.size === 0) return;
            const Bridge = window.PCMC_Editor;
            const all = Bridge?.getAllBodies ? Bridge.getAllBodies() : [];
            const deadKeys = [];

            this.active.forEach((entry, dbKey) => {
                let freshBody = null;
                const targetKeyStr = String(dbKey);
                for (let i = 0; i < all.length; i++) {
                    const it = all[i];
                    const v = it.view || it;
                    const k = (v && Bridge.nodes?.item2key)
                        ? Bridge.nodes.item2key(v)
                        : (v?.userData?.dbKey || it.dbKey);
                    if (k !== undefined && k !== null && String(k) === targetKeyStr) {
                        freshBody = it;
                        break;
                    }
                }

                // Тело удалено из базы данных Plasticity
                if (!freshBody || !freshBody.view || freshBody.view.isDisposed) {
                    deadKeys.push(dbKey);
                    return;
                }

                const b = freshBody;
                entry.body = b;

                // Проверка видимости тела (изоляция Plasticity + иерархия Three.js)
                let isVis = true;
                if (Bridge?.isBodyVisible) {
                    isVis = Bridge.isBodyVisible(b, dbKey);
                } else {
                    const nodes = Bridge?.nodes;
                    if (nodes && typeof nodes.isolationLevel === 'number' && nodes.isolationLevel > 0) {
                        const numKey = Number(dbKey);
                        if (typeof nodes.isIsolated === 'function' && !nodes.isIsolated(isNaN(numKey) ? dbKey : numKey)) {
                            isVis = false;
                        }
                    }
                    if (isVis) {
                        isVis = b.view ? (b.view.visible !== false) : true;
                        let parentNode = b.view ? b.view.parent : null;
                        while (parentNode && isVis) {
                            if (parentNode.visible === false) {
                                isVis = false;
                                break;
                            }
                            parentNode = parentNode.parent;
                        }
                    }
                }

                if (entry.lineMesh) {
                    const MSM = window.PCMC_Outliner?.ModifierStackManager || window.__PCMC_Outliner?.ModifierStackManager;
                    const isPaused = !!MSM?.isGlobalPaused;
                    if (isPaused) {
                        entry.lineMesh.visible = false;
                        if (this.postScene?.children?.includes(entry.lineMesh)) {
                            this.postScene.remove(entry.lineMesh);
                        }
                        entry._paused = true;
                    } else {
                        entry.lineMesh.visible = isVis;
                    }
                }

                const curVId = b.view?.userData?.versionId ?? b.versionId;
                const lod0 = b.view?._lods?.[0];
                const curGeom = lod0?.faces?.mesh?.geometry;
                const curPos = curGeom?.attributes?.position;
                const curPosVer = curPos ? (curPos.version || 0) : 0;

                // Детекция изменений: версия ядра, подмена geometry или изменение вершин
                if (curVId !== entry.vId || (!entry.isAdvanced && (curGeom !== entry.sourceGeom || curPosVer !== entry.posVersion))) {
                    if (entry.isAdvanced) {
                        entry.vId = curVId;
                        const state = getModifierState(targetKeyStr) || {};
                        this.fetchAndApplyAdvancedMesh(targetKeyStr, curVId, b, {
                            ...state,
                            color: entry.color,
                            opacity: entry.opacity,
                            meshType: entry.meshType,
                            chordTol: entry.chordTol,
                            angleTol: entry.angleTol
                        });
                    } else {
                        this.rebuildBody(targetKeyStr, b);
                    }
                } else if (b.view?.matrixWorld && entry.lineMesh) {
                    entry.lineMesh.matrix.copy(b.view.matrixWorld);
                    entry.lineMesh.matrixWorld.copy(b.view.matrixWorld);
                }
            });

            // Немедленная очистка удалённых тел из сцены и хранилища
            if (deadKeys.length > 0) {
                deadKeys.forEach(k => {
                    this.disable(k);
                    const data = getStorage();
                    const sKey = `${getDocKey()}:${k}`;
                    if (data.modifiers && data.modifiers[sKey]) {
                        delete data.modifiers[sKey];
                        saveStorage(data);
                    }
                });
                this.requestRender();
            }
        },

        safeAddToPostScene: function (lineMesh, entry) {
            if (!lineMesh || !this.postScene) return;
            const MSM = window.PCMC_Outliner?.ModifierStackManager || window.__PCMC_Outliner?.ModifierStackManager;
            const isPaused = !!MSM?.isGlobalPaused;
            if (isPaused) {
                if (entry) entry._paused = true;
                if (this.postScene.children.includes(lineMesh)) {
                    this.postScene.remove(lineMesh);
                }
                return;
            }
            if (!this.postScene.children.includes(lineMesh)) {
                this.postScene.add(lineMesh);
            }
            if (entry) entry._paused = false;
        },

        rebuildBody: function (dbKey, freshBody, newOpts) {
            const keyStr = String(dbKey);
            const found = this.getEntry(keyStr);
            if (!found) return;
            const entry = found.entry;

            const body = freshBody || entry.body;
            const curVId = body.view?.userData?.versionId ?? body.versionId;
            const isAdv = newOpts?.isAdvanced !== undefined ? newOpts.isAdvanced : entry.isAdvanced;
            const opts = {
                color: newOpts?.color || entry.color,
                opacity: newOpts?.opacity !== undefined ? newOpts.opacity : entry.opacity,
                isAdvanced: isAdv,
                meshType: newOpts?.meshType || entry.meshType || 'quads',
                chordTol: newOpts?.chordTol !== undefined ? Number(newOpts.chordTol) : entry.chordTol,
                angleTol: newOpts?.angleTol !== undefined ? Number(newOpts.angleTol) : entry.angleTol
            };

            entry.isAdvanced = isAdv;
            entry.meshType = opts.meshType;
            entry.chordTol = opts.chordTol;
            entry.angleTol = opts.angleTol;
            entry.color = opts.color;
            entry.opacity = opts.opacity;

            if (isAdv) {
                const cacheKey = getCacheKey(curVId, opts);
                const cached = meshCache.get(cacheKey);
                if (cached) {
                    this.cleanPostSceneForBody(keyStr);
                    if (entry.geom) entry.geom.dispose();
                    if (entry.mat) entry.mat.dispose();

                    const built = createLineSegmentsObject(cached.positions, cached.lineIndices, opts, body.view?.matrixWorld, keyStr);
                    if (built && this.postScene) {
                        this.safeAddToPostScene(built.lineMesh, built);
                        if (found.actualKey !== keyStr) this.active.delete(found.actualKey);
                        this.active.set(keyStr, {
                            ...built,
                            body: body,
                            vId: curVId,
                            color: entry.color,
                            opacity: entry.opacity,
                            isAdvanced: true,
                            meshType: entry.meshType,
                            chordTol: entry.chordTol,
                            angleTol: entry.angleTol
                        });
                        this.requestRender();
                    }
                } else {
                    this.fetchAndApplyAdvancedMesh(keyStr, curVId, body, opts);
                }
            } else {
                this.cleanPostSceneForBody(keyStr);
                if (entry.geom) entry.geom.dispose();
                if (entry.mat) entry.mat.dispose();

                const built = this.buildForBody(body, opts, keyStr);
                if (built && this.postScene) {
                    this.safeAddToPostScene(built.lineMesh, built);
                    const lod0 = body.view?._lods?.[0];
                    const curGeom = lod0?.faces?.mesh?.geometry;
                    const curPos = curGeom?.attributes?.position;
                    if (found.actualKey !== keyStr) this.active.delete(found.actualKey);
                    this.active.set(keyStr, {
                        ...built,
                        body: body,
                        vId: curVId,
                        sourceGeom: curGeom,
                        posVersion: curPos ? (curPos.version || 0) : 0,
                        color: opts.color,
                        opacity: opts.opacity,
                        isAdvanced: false
                    });
                    this.requestRender();
                } else {
                    this.active.delete(keyStr);
                    if (found.actualKey !== keyStr) this.active.delete(found.actualKey);
                }
            }
        },

        buildForBody: function (item, opts, explicitKey) {
            const T = window.THREE;
            if (!T || !item) return null;

            const lod0 = item.view?._lods?.[0];
            const fMesh = lod0?.faces?.mesh;
            if (!fMesh || !fMesh.geometry) return null;

            const geom = fMesh.geometry;
            const pos = geom.attributes.position;
            const idx = geom.index;
            if (!pos || !pos.array || !idx || !idx.array) return null;

            const indices = idx.array;
            const lineIndices = new Uint16Array(indices.length * 2);
            let ptr = 0;
            for (let i = 0; i < indices.length; i += 3) {
                const a = indices[i];
                const b = indices[i + 1];
                const c = indices[i + 2];
                lineIndices[ptr++] = a; lineIndices[ptr++] = b;
                lineIndices[ptr++] = b; lineIndices[ptr++] = c;
                lineIndices[ptr++] = c; lineIndices[ptr++] = a;
            }

            const k = explicitKey !== undefined ? explicitKey : (item.view?.userData?.dbKey || item.dbKey);
            return createLineSegmentsObject(pos, lineIndices, opts, item.view?.matrixWorld, k);
        },

        enableAdvanced: function (dbKey, curVId, item, opts) {
            const keyStr = String(dbKey);
            this.cleanPostSceneForBody(keyStr);

            const cacheKey = getCacheKey(curVId, opts);
            const cached = meshCache.get(cacheKey);

            if (cached) {
                const built = createLineSegmentsObject(cached.positions, cached.lineIndices, opts, item.view?.matrixWorld, keyStr);
                if (built && this.postScene) {
                    this.safeAddToPostScene(built.lineMesh, built);
                    this.active.set(keyStr, {
                        ...built,
                        body: item,
                        vId: curVId,
                        color: opts?.color || '#00ff88',
                        opacity: opts?.opacity !== undefined ? opts.opacity : 0.95,
                        isAdvanced: true,
                        meshType: opts?.meshType || 'quads',
                        chordTol: opts?.chordTol !== undefined ? Number(opts.chordTol) : 0.01,
                        angleTol: opts?.angleTol !== undefined ? Number(opts.angleTol) : 25
                    });
                    this.requestRender();
                    return;
                }
            }

            // Пока ожидается ответ из 8980, временно отображаем нативную сетку во избежание мерцания
            const tempNative = this.buildForBody(item, opts, keyStr);
            if (tempNative && this.postScene) {
                this.safeAddToPostScene(tempNative.lineMesh, tempNative);
                this.active.set(keyStr, {
                    ...tempNative,
                    body: item,
                    vId: curVId,
                    color: opts?.color || '#00ff88',
                    opacity: opts?.opacity !== undefined ? opts.opacity : 0.95,
                    isAdvanced: true,
                    meshType: opts?.meshType || 'quads',
                    chordTol: opts?.chordTol !== undefined ? Number(opts.chordTol) : 0.01,
                    angleTol: opts?.angleTol !== undefined ? Number(opts.angleTol) : 25
                });
                this.requestRender();
            }

            this.fetchAndApplyAdvancedMesh(keyStr, curVId, item, opts);
        },

        fetchAndApplyAdvancedMesh: function (dbKey, curVId, item, opts) {
            const keyStr = String(dbKey);
            WsBridge.init();
            WsBridge.requestMesh(curVId, opts).then(items => {
                if (!items || items.length === 0) return;
                const meshItem = items[0];
                const lineIndices = buildPolygonLineIndices(meshItem.indices, meshItem.faces, opts?.meshType || 'quads');

                // Сохраняем в кэш
                const cacheKey = getCacheKey(curVId, opts);
                meshCache.set(cacheKey, { positions: meshItem.positions, lineIndices });

                // Проверяем, активно ли еще это тело
                const found = this.getEntry(keyStr);
                if (!found || !found.entry.isAdvanced) return;
                const { entry, actualKey } = found;

                // Бесшовное удаление старого меша из вьюпорта
                this.cleanPostSceneForBody(keyStr);
                if (actualKey !== keyStr) this.cleanPostSceneForBody(actualKey);
                if (entry.geom) entry.geom.dispose();
                if (entry.mat) entry.mat.dispose();

                const built = createLineSegmentsObject(meshItem.positions, lineIndices, opts, item.view?.matrixWorld, keyStr);
                if (built && this.postScene) {
                    this.safeAddToPostScene(built.lineMesh, built);
                    if (actualKey !== keyStr) this.active.delete(actualKey);
                    this.active.set(keyStr, {
                        ...built,
                        body: item,
                        vId: curVId,
                        color: entry.color,
                        opacity: entry.opacity,
                        isAdvanced: true,
                        meshType: opts?.meshType || entry.meshType || 'quads',
                        chordTol: opts?.chordTol !== undefined ? Number(opts.chordTol) : entry.chordTol,
                        angleTol: opts?.angleTol !== undefined ? Number(opts.angleTol) : entry.angleTol
                    });
                    this.requestRender();
                }
            }).catch(err => {
                console.warn('[PCMC] [MeshPreview] WsBridge requestMesh error:', err.message);
            });
        },

        enable: function (dbKey, versionId, opts) {
            if (!dbKey) return;
            const keyStr = String(dbKey);
            this.init();

            const Bridge = window.PCMC_Editor;
            const all = Bridge?.getAllBodies ? Bridge.getAllBodies() : [];
            let item = null;

            // Поиск тела по постоянному dbKey в первую очередь (с приведением к String)
            item = all.find(b => {
                const v = b.view || b;
                const k = (v && Bridge.nodes?.item2key) ? Bridge.nodes.item2key(v) : (v?.userData?.dbKey ?? b.dbKey);
                return k !== undefined && k !== null && String(k) === keyStr;
            });
            if (!item && versionId !== undefined) {
                item = all.find(b => (b.view?.userData?.versionId === versionId || b.versionId === versionId));
            }
            if (!item && typeof Bridge.lookupItem === 'function' && versionId !== undefined) {
                item = Bridge.lookupItem(versionId);
            }
            if (!item) return;

            const curVId = item.view?.userData?.versionId ?? item.versionId ?? versionId;
            const isAdv = !!opts?.isAdvanced;

            // Если уже активно:
            const found = this.getEntry(keyStr);
            if (found) {
                const { entry, actualKey } = found;
                if (actualKey !== keyStr) {
                    this.active.delete(actualKey);
                    this.active.set(keyStr, entry);
                }
                if (entry.isAdvanced !== isAdv || entry.meshType !== opts?.meshType || entry.chordTol !== opts?.chordTol || entry.angleTol !== opts?.angleTol) {
                    this.rebuildBody(keyStr, item, opts);
                    return;
                }
                this.updateOptions(keyStr, opts);
                return;
            }

            if (isAdv) {
                this.enableAdvanced(keyStr, curVId, item, opts);
            } else {
                this.cleanPostSceneForBody(keyStr);
                const built = this.buildForBody(item, opts, keyStr);
                if (!built) return;

                const lod0 = item.view?._lods?.[0];
                const curGeom = lod0?.faces?.mesh?.geometry;
                const curPos = curGeom?.attributes?.position;

                this.safeAddToPostScene(built.lineMesh, built);
                this.active.set(keyStr, {
                    ...built,
                    body: item,
                    vId: curVId,
                    sourceGeom: curGeom,
                    posVersion: curPos ? (curPos.version || 0) : 0,
                    color: opts?.color || '#00ff88',
                    opacity: opts?.opacity !== undefined ? opts.opacity : 0.95,
                    isAdvanced: false
                });

                this.requestRender();
            }
        },

        getEntry: function (dbKey) {
            if (!dbKey) return null;
            const keyStr = String(dbKey);
            if (this.active.has(keyStr)) return { entry: this.active.get(keyStr), actualKey: keyStr };
            const numKey = Number(dbKey);
            if (!isNaN(numKey) && this.active.has(numKey)) return { entry: this.active.get(numKey), actualKey: numKey };
            for (const [k, v] of this.active.entries()) {
                if (String(k) === keyStr) return { entry: v, actualKey: k };
            }
            return null;
        },

        disable: function (dbKey) {
            if (!dbKey) return;
            const keyStr = String(dbKey);
            this.cleanPostSceneForBody(keyStr);

            const found = this.getEntry(keyStr);
            if (found) {
                const { entry, actualKey } = found;
                if (this.postScene && entry.lineMesh) this.postScene.remove(entry.lineMesh);
                if (entry.geom) entry.geom.dispose();
                if (entry.mat) entry.mat.dispose();
                this.active.delete(actualKey);
            }
            this.active.delete(keyStr);

            this.requestRender();
        },

        updateOptions: function (dbKey, opts) {
            const keyStr = String(dbKey);
            const found = this.getEntry(keyStr);
            if (!found || !opts) return;
            const { entry, actualKey } = found;

            let needRebuild = false;
            if (opts.meshType !== undefined && opts.meshType !== entry.meshType) needRebuild = true;
            if (opts.chordTol !== undefined && opts.chordTol !== entry.chordTol) needRebuild = true;
            if (opts.angleTol !== undefined && opts.angleTol !== entry.angleTol) needRebuild = true;
            if (opts.isAdvanced !== undefined && opts.isAdvanced !== entry.isAdvanced) needRebuild = true;

            const T = window.THREE;
            if (opts.color && T && entry.mat) {
                try {
                    entry.mat.color.set(opts.color);
                } catch (e) {
                    entry.mat.color.setStyle(opts.color);
                }
                entry.mat.needsUpdate = true;
                entry.color = opts.color;
            }
            if (opts.opacity !== undefined && entry.mat) {
                entry.mat.opacity = Number(opts.opacity);
                entry.mat.transparent = true;
                entry.mat.needsUpdate = true;
                entry.opacity = Number(opts.opacity);
            }

            if (needRebuild) {
                this.rebuildBody(keyStr, entry.body, opts);
            } else {
                this.requestRender();
            }
        },

        requestRender: function () {
            if (!this.isHooked) this.installHook();
            const Bridge = window.PCMC_Editor;
            if (Bridge?.nativeThree?.requestRender) {
                Bridge.nativeThree.requestRender();
            }
            const vp = Bridge?.getViewport?.();
            if (vp) vp.needsRender = true;
        }
    };

    // ── 2. СОХРАНЕНИЕ И СИНХРОНИЗАЦИЯ МОДИФИКАТОРА ─────────────────────────────
    function setMeshPreviewActive(dbKey, versionId, enabled, opts) {
        if (!dbKey) return;
        const data = getStorage();
        if (!data.modifiers) data.modifiers = {};
        const key = `${getDocKey()}:${dbKey}`;

        if (!enabled) {
            const stack = P.ModifierStackManager ? P.ModifierStackManager.getStack({ dbKey }) : [];
            if (stack.includes('mesh_preview')) {
                const current = data.modifiers[key] || {};
                data.modifiers[key] = {
                    ...current,
                    enabled: false,
                    versionId: versionId || current.versionId || null
                };
            } else {
                delete data.modifiers[key];
            }
            Engine.disable(dbKey);
        } else {
            const current = data.modifiers[key] || {};
            data.modifiers[key] = {
                enabled: true,
                versionId: versionId || current.versionId || null,
                color: opts?.color || current.color || '#00ff88',
                opacity: opts?.opacity !== undefined ? opts.opacity : (current.opacity !== undefined ? current.opacity : 0.95),
                isAdvanced: opts?.isAdvanced !== undefined ? opts.isAdvanced : (current.isAdvanced ?? false),
                meshType: opts?.meshType || current.meshType || 'quads',
                chordTol: opts?.chordTol !== undefined ? Number(opts.chordTol) : (current.chordTol !== undefined ? Number(current.chordTol) : 0.01),
                angleTol: opts?.angleTol !== undefined ? Number(opts.angleTol) : (current.angleTol !== undefined ? Number(current.angleTol) : 25),
                isIndependent: opts?.isIndependent !== undefined ? opts.isIndependent : (current.isIndependent ?? false)
            };
            // AUDIT 2026-12-04 (2.5.1): the rules note which group gave the record, see outliner_modifier_rules.js.
            if (current.governorId !== undefined && !data.modifiers[key].isIndependent) data.modifiers[key].governorId = current.governorId;
            Engine.enable(dbKey, versionId, data.modifiers[key]);
        }

        saveStorage(data);

        window.dispatchEvent(new CustomEvent('pcmc-mesh-preview-modifier-changed', {
            detail: { dbKey, versionId, enabled, opts }
        }));
    }

    function getGroupBodies(groupInfo) {
        if (S.getGroupBodies) return S.getGroupBodies(groupInfo);
        const Bridge = window.PCMC_Editor;
        if (!Bridge || !Bridge.getAllBodies) return [];

        const allBodies = Bridge.getAllBodies();
        const result = [];
        const groupName = (groupInfo.name || '').trim().toLowerCase();

        for (const item of allBodies) {
            const mName = item?.model?.constructor?.name;
            if (mName !== 'SolidBody' && mName !== 'SheetBody') continue;

            const view = item.view || item;
            const dbKey = (Bridge.nodes?.item2key) ? Bridge.nodes.item2key(view) : (view.userData?.dbKey || null);
            if (!dbKey) continue;

            const bName = ((Bridge.nodes?.getName ? Bridge.nodes.getName(dbKey) : '') || '').toLowerCase();
            if (groupName && (bName.includes(groupName) || groupName === 'solids' || groupName === 'sheets')) {
                result.push({ dbKey, versionId: view.userData?.versionId || item.versionId, view });
            }
        }
        return result;
    }

    function toggleForSelection() {
        const Bridge = window.PCMC_Editor;
        const selected = (Bridge?.getSelected && Bridge.getSelected()) || window.__editor?.selection?.selected;
        const allBodies = Bridge?.getAllBodies ? Bridge.getAllBodies() : [];
        const vIds = new Set();

        if (selected) {
            if (selected.solids) {
                for (const s of selected.solids) { if (s.userData?.versionId) vIds.add(s.userData.versionId); }
            }
            if (selected.sheets) {
                for (const sh of selected.sheets) { if (sh.userData?.versionId) vIds.add(sh.userData.versionId); }
            }
            if (selected.ids) {
                for (const id of selected.ids) {
                    if (typeof id === 'string' && !id.startsWith('4:') && !id.startsWith('5:')) {
                        const parts = id.split(':');
                        if (parts.length >= 2) {
                            const m = parts[1].match(/^(\d+)/);
                            if (m) vIds.add(parseInt(m[1], 10));
                        }
                    } else if (typeof id === 'number') {
                        vIds.add(id);
                    }
                }
            }
        }

        const selectedBodies = [];
        for (const vId of vIds) {
            for (const b of allBodies) {
                const curV = (b.view && b.view.userData) ? b.view.userData.versionId : b.versionId;
                if (curV === vId) {
                    const dbK = (b.view && Bridge.nodes && Bridge.nodes.item2key)
                        ? Bridge.nodes.item2key(b.view)
                        : (b.view?.userData?.dbKey || b.dbKey || String(vId));
                    selectedBodies.push({ dbKey: dbK, versionId: vId, view: b.view || b });
                    break;
                }
            }
        }

        if (selectedBodies.length === 0) return;

        const allActive = selectedBodies.every(b => isMeshPreviewActive(b.dbKey));
        const newActive = !allActive;

        selectedBodies.forEach(b => {
            setMeshPreviewActive(b.dbKey, b.versionId, newActive);
            if (P.ModifierStackManager) {
                if (newActive) P.ModifierStackManager.addModifier(b, 'mesh_preview');
                else P.ModifierStackManager.removeModifier(b, 'mesh_preview');
            }
        });
    }

    // Восстановление сохраненных модификаторов при старте (с автоповтором до готовности тел)
    let isRestorationComplete = false;
    function restorePersistedModifiers() {
        const Bridge = window.PCMC_Editor;
        const all = Bridge?.getAllBodies ? Bridge.getAllBodies() : [];
        const data = getStorage();
        if (!data.modifiers) return true;
        const docK = getDocKey();

        if (!all || all.length === 0) {
            return false;
        }

        let restoredAny = false;
        Object.keys(data.modifiers).forEach(k => {
            if (k.startsWith(`${docK}:`)) {
                const dbKey = k.slice(docK.length + 1);
                const state = data.modifiers[k];
                if (state && state.enabled) {
                    const found = all.find(b => {
                        const v = b.view || b;
                        const key = (v && Bridge.nodes?.item2key) ? Bridge.nodes.item2key(v) : (v?.userData?.dbKey ?? b.dbKey);
                        return key !== undefined && key !== null && String(key) === String(dbKey);
                    });
                    const curVId = found?.view?.userData?.versionId ?? found?.versionId ?? state.versionId;
                    Engine.enable(dbKey, curVId, state);
                    restoredAny = true;
                }
            }
        });

        if (restoredAny) {
            Engine.requestRender();
        }
        isRestorationComplete = true;
        return true;
    }

    function setupAutoRestoration() {
        let attempts = 0;
        const tryRestore = () => {
            if (isRestorationComplete) return;
            const ok = restorePersistedModifiers();
            if (!ok && attempts < 12) {
                attempts++;
                setTimeout(tryRestore, 250 * Math.min(attempts, 4));
            }
        };

        setTimeout(tryRestore, 150);

        const Bridge = window.PCMC_Editor;
        if (Bridge?.onDatabaseChanged) {
            Bridge.onDatabaseChanged(() => {
                if (!isRestorationComplete) tryRestore();
            });
        }

        const onFirstInteraction = () => {
            cleanup();
            if (!isRestorationComplete) tryRestore();
        };
        const cleanup = () => {
            window.removeEventListener('pointerdown', onFirstInteraction, true);
            window.removeEventListener('keydown', onFirstInteraction, true);
        };
        window.addEventListener('pointerdown', onFirstInteraction, true);
        window.addEventListener('keydown', onFirstInteraction, true);
    }

    // ── 3. РЕГИСТРАЦИЯ МОДУЛЯ В OUTLINER ──────────────────────────────────────
    P.registerModule('mesh_preview', {
        id: 'mesh_preview',
        name: 'Mesh Preview',
        icon: 'mesh-preview-modifier',
        targetTypes: ['solid', 'sheet'],
        isAvailable: () => Boolean(window.PCMC_Editor && window.THREE),

        init: function () {
            setupAutoRestoration();

            window.addEventListener('pcmc-mesh-preview-modifier-changed', (e) => {
                const { dbKey, enabled } = e.detail || {};
                if (dbKey !== undefined) {
                    if (P.ModifierStackManager?.updateButtonsUI) {
                        P.ModifierStackManager.updateButtonsUI({ dbKey });
                        document.querySelectorAll('.pcmc-outliner-mod-btn[data-is-group="true"]').forEach(gBtn => {
                            const gName = gBtn.dataset.groupName;
                            if (gName) P.ModifierStackManager.updateButtonsUI({ name: gName, isGroup: true });
                        });
                    } else {
                        document.querySelectorAll(`.pcmc-outliner-mod-btn[data-db-key="${dbKey}"]`).forEach(btn => {
                            const hasAny = P.isBodyModified ? P.isBodyModified(dbKey) : enabled;
                            btn.classList.toggle('has-modifier', !!hasAny);
                        });
                    }
                }
            });
        },

        hasModifier: function (dbKey) {
            return isMeshPreviewActive(dbKey);
        },

        hasGroupModifier: function (groupInfo) {
            const gStack = P.ModifierStackManager ? P.ModifierStackManager.getDirectGroupStack(groupInfo) : [];
            return gStack.includes('mesh_preview');
        },

        renderModifiersPopup: function (container, bodyInfo) {
            return renderIndividualModifiersPopup(container, bodyInfo);
        }
    });

    function getParentGroup(bodyInfo) {
        if (!bodyInfo || bodyInfo.isGroup) return null;
        if (S.getParentGroup) return S.getParentGroup(bodyInfo);
        const Bridge = window.PCMC_Editor;
        const dbKey = bodyInfo.dbKey;
        if (!dbKey || !Bridge) return null;
        if (Bridge.getParentFolderPath) {
            const folderPath = Bridge.getParentFolderPath(dbKey);
            if (folderPath) {
                const parts = folderPath.split(' > ').map(s => s.trim());
                if (parts.length > 0) return { name: parts[parts.length - 1], isGroup: true };
            }
        } else if (Bridge.groups && typeof Bridge.groups.getParentId === 'function') {
            const pId = Bridge.groups.getParentId(dbKey);
            if (pId !== undefined && pId !== 0) {
                const fName = Bridge.getFolderName ? Bridge.getFolderName(pId) : '';
                if (fName) return { name: fName, id: pId, isGroup: true };
            }
        }
        return null;
    }

    function createBridgeStatusRow() {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:2px 0; font-size:10px;';

        const label = document.createElement('span');
        label.style.color = 'rgb(var(--neutral-400, 150 150 150))';
        label.textContent = 'Bridge (8980)';

        const badge = document.createElement('span');
        badge.style.cssText = 'display:flex; align-items:center; gap:4px; font-weight:600;';

        const dot = document.createElement('span');
        dot.style.cssText = 'width:6px; height:6px; border-radius:50%; background:currentColor;';

        const statusText = document.createElement('span');
        badge.appendChild(dot);
        badge.appendChild(statusText);
        row.appendChild(label);
        row.appendChild(badge);

        function update(s) {
            if (s === 'ready') {
                badge.style.color = '#00ff88';
                statusText.textContent = 'Ready';
            } else if (s === 'connecting') {
                badge.style.color = '#facc15';
                statusText.textContent = 'Connecting...';
            } else {
                badge.style.color = '#ef4444';
                statusText.textContent = 'Offline';
            }
        }
        update(WsBridge.status);

        const onStatusChange = (e) => {
            if (e.detail?.status) update(e.detail.status);
        };
        window.addEventListener('pcmc-bridge-status-changed', onStatusChange);

        return row;
    }

    function createTopologyCycleBtn(initialType, onChange) {
        let currentType = initialType || 'quads';
        const btn = document.createElement('button');
        btn.className = 'pcmc-btn pcmc-btn-primary';
        btn.style.cssText = 'width:28px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; cursor:pointer;';
        
        function updateBtn() {
            const info = getTopologyInfo(currentType);
            btn.title = `Topology: ${info.name} (click to cycle Tris / Quads / N-gons)`;
            btn.innerHTML = getIcon(info.icon, info.fallbackSvg);
        }
        updateBtn();

        btn.onclick = (e) => {
            e.stopPropagation();
            const next = getNextTopology(currentType);
            currentType = next.id;
            updateBtn();
            if (onChange) onChange(currentType);
        };

        return {
            element: btn,
            getType: () => currentType,
            setType: (t) => { currentType = t; updateBtn(); }
        };
    }

    // Попап для группы тел
    function renderGroupModifiersPopup(container, groupInfo) {
        const groupBodies = typeof groupInfo.getBodies === 'function' ? groupInfo.getBodies() : getGroupBodies(groupInfo);
        const totalCount = groupBodies.length;
        const activeBodies = groupBodies.filter(b => isMeshPreviewActive(b.dbKey));
        const activeCount = activeBodies.length;
        const hasAnyMod = activeCount > 0;
        const allMod = totalCount > 0 && activeCount === totalCount;

        const data = getStorage();
        let curColor = '#00ff88';
        let curOpacity = 0.95;
        let curMeshType = 'quads';
        let curChordTol = 0.01;
        let curAngleTol = 25;

        for (const b of groupBodies) {
            const st = data.modifiers ? data.modifiers[`${getDocKey()}:${b.dbKey}`] : null;
            if (st) {
                if (st.color) curColor = st.color;
                if (st.opacity !== undefined) curOpacity = st.opacity;
                if (st.meshType) curMeshType = st.meshType;
                if (st.chordTol !== undefined) curChordTol = Number(st.chordTol);
                if (st.angleTol !== undefined) curAngleTol = Number(st.angleTol);
                break;
            }
        }

        let isAdv = false;
        for (const b of groupBodies) {
            const st = data.modifiers ? data.modifiers[`${getDocKey()}:${b.dbKey}`] : null;
            if (st && st.isAdvanced) {
                isAdv = true;
                break;
            }
        }

        let isExpanded = false;

        const card = document.createElement('div');
        card.className = `pcmc-mod-card ${hasAnyMod ? 'active' : ''}`;
        card.dataset.modId = 'mesh_preview';

        // Header
        const cardHeader = document.createElement('div');
        cardHeader.className = 'pcmc-mod-card-header';

        const headerLeft = document.createElement('div');
        headerLeft.style.cssText = 'display:flex; align-items:center; gap:6px; flex:1; overflow:hidden;';

        const iconSpan = document.createElement('span');
        iconSpan.className = 'pcmc-mod-card-icon';
        iconSpan.style.cssText = 'display:inline-flex; align-items:center; width:14px; height:14px; color:rgb(var(--accent-500, 234 179 8)); flex-shrink:0;';
        iconSpan.innerHTML = getIcon('mesh-preview-modifier', MESH_PREVIEW_ICON_SVG);

        const titleSpan = document.createElement('span');
        titleSpan.className = 'pcmc-mod-card-title';
        titleSpan.style.cssText = 'font-weight:600; font-size:11px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;';
        const updateTitle = () => {
            const curActive = groupBodies.filter(b => isMeshPreviewActive(b.dbKey)).length;
            titleSpan.textContent = `Mesh Preview: ${groupInfo.name || 'Group'} (${curActive}/${totalCount})`;
        };
        updateTitle();

        const switchLabel = document.createElement('label');
        switchLabel.className = 'pcmc-switch pcmc-switch-sm';
        switchLabel.title = t('tip_group_mesh_preview', 'Enable / Disable Mesh Preview for all bodies in group');
        switchLabel.style.margin = '0';
        switchLabel.style.flexShrink = '0';

        const switchInput = document.createElement('input');
        switchInput.type = 'checkbox';
        switchInput.checked = allMod || hasAnyMod;
        switchInput.indeterminate = hasAnyMod && !allMod;

        const switchSlider = document.createElement('span');
        switchSlider.className = 'pcmc-switch-slider';
        switchLabel.appendChild(switchInput);
        switchLabel.appendChild(switchSlider);

        headerLeft.appendChild(iconSpan);
        headerLeft.appendChild(titleSpan);
        headerLeft.appendChild(switchLabel);

        const chevron = document.createElement('span');
        chevron.className = `pcmc-mod-chevron ${isExpanded ? 'expanded' : ''}`;
        chevron.title = isExpanded ? 'Collapse' : 'Expand';
        chevron.innerHTML = getIcon('nav-arrow-right', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>');

        cardHeader.appendChild(headerLeft);
        cardHeader.appendChild(chevron);
        card.appendChild(cardHeader);

        // Body
        const cardBody = document.createElement('div');
        cardBody.className = 'pcmc-mod-card-body';
        cardBody.style.display = isExpanded ? 'flex' : 'none';

        function toggleExpand(e) {
            if (e) e.stopPropagation();
            isExpanded = !isExpanded;
            cardBody.style.display = isExpanded ? 'flex' : 'none';
            chevron.classList.toggle('expanded', isExpanded);
            chevron.title = isExpanded ? 'Collapse' : 'Expand';
        }
        chevron.onclick = toggleExpand;

        // Строка 1: Advanced Mode
        const advRow = document.createElement('div');
        advRow.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:2px 2px;';
        advRow.innerHTML = `
            <span style="font-size:11px; color:rgb(var(--neutral-400, 150 150 150)); user-select:none;">${t('lbl_advanced_mode', 'Advanced mode')}</span>
            <label class="pcmc-switch pcmc-switch-sm" title="${t('tip_advanced_mode', 'Toggle between Native and Advanced mode')}" style="margin:0;">
                <input type="checkbox" ${isAdv ? 'checked' : ''}>
                <span class="pcmc-switch-slider"></span>
            </label>
        `;
        const advInput = advRow.querySelector('input');
        cardBody.appendChild(advRow);

        // Toolbar: Topology (cycle), Refresh, and Color picker buttons
        const toolbarRow = document.createElement('div');
        toolbarRow.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:2px 0;';

        const toolbarLeft = document.createElement('div');
        toolbarLeft.style.cssText = 'display:flex; align-items:center; gap:6px;';

        const colorLabel = document.createElement('span');
        colorLabel.style.cssText = `font-size:11px; color:rgb(var(--neutral-400, 150 150 150)); user-select:none; display:${isAdv ? 'none' : 'inline'};`;
        colorLabel.textContent = t('lbl_color', 'Color');

        const cycleBtn = createTopologyCycleBtn(curMeshType, (nextType) => {
            curMeshType = nextType;
            groupBodies.forEach(b => {
                const st = getModifierState(b.dbKey);
                if (st && st.isIndependent) return;
                if (switchInput.checked) {
                    setMeshPreviewActive(b.dbKey, b.versionId, true, {
                        color: curColor,
                        opacity: curOpacity,
                        isAdvanced: isAdv,
                        meshType: curMeshType,
                        chordTol: curChordTol,
                        angleTol: curAngleTol
                    });
                }
            });
        });
        cycleBtn.element.style.display = isAdv ? 'inline-flex' : 'none';

        const refreshBtn = document.createElement('button');
        refreshBtn.className = 'pcmc-btn';
        refreshBtn.style.cssText = `width:28px; height:24px; padding:0; display:${isAdv ? 'inline-flex' : 'none'}; align-items:center; justify-content:center; cursor:pointer;`;
        refreshBtn.title = t('tip_refresh_mesh', 'Refresh Bridge Mesh');
        refreshBtn.innerHTML = getIcon('refresh', REFRESH_ICON_SVG);
        refreshBtn.onclick = (e) => {
            e.stopPropagation();
            meshCache.clear();
            groupBodies.forEach(b => {
                const st = getModifierState(b.dbKey);
                if (st && st.isIndependent) return;
                if (switchInput.checked) {
                    Engine.disable(b.dbKey);
                    Engine.enable(b.dbKey, b.versionId, {
                        ...st,
                        color: curColor,
                        opacity: curOpacity,
                        isAdvanced: true,
                        meshType: curMeshType,
                        chordTol: curChordTol,
                        angleTol: curAngleTol
                    });
                }
            });
        };

        const colorBtn = document.createElement('button');
        colorBtn.className = 'pcmc-btn';
        colorBtn.style.cssText = 'width:28px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center; cursor:pointer;';
        colorBtn.title = t('tip_color_picker', 'Choose mesh preview color');
        const colorSwatch = document.createElement('span');
        colorSwatch.style.cssText = `width:14px; height:14px; border-radius:50%; background-color:${curColor}; border:1px solid rgba(255,255,255,0.4); pointer-events:none; transition:background-color 0.15s;`;
        colorBtn.appendChild(colorSwatch);

        colorBtn.onclick = (e) => {
            e.stopPropagation();
            openColorPickerPopup(colorBtn, curColor, (newColor) => {
                curColor = newColor;
                colorSwatch.style.backgroundColor = newColor;
                groupBodies.forEach(b => {
                    const st = getModifierState(b.dbKey);
                    if (st && st.isIndependent) return;
                    Engine.updateOptions(b.dbKey, { color: newColor });
                    if (switchInput.checked) {
                        setMeshPreviewActive(b.dbKey, b.versionId, true, {
                            color: newColor,
                            opacity: curOpacity,
                            isAdvanced: isAdv,
                            meshType: curMeshType,
                            chordTol: curChordTol,
                            angleTol: curAngleTol
                        });
                    }
                });
            });
        };

        toolbarLeft.appendChild(colorLabel);
        toolbarLeft.appendChild(cycleBtn.element);
        toolbarLeft.appendChild(refreshBtn);
        toolbarLeft.appendChild(colorBtn);
        toolbarRow.appendChild(toolbarLeft);
        cardBody.appendChild(toolbarRow);

        // Opacity Row (Always visible in both Native and Advanced modes)
        const opacRow = document.createElement('div');
        opacRow.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:8px; padding:2px 0;';
        opacRow.innerHTML = `
            <span style="font-size:11px; color:rgb(var(--neutral-400, 150 150 150)); user-select:none; flex-shrink:0;">${t('lbl_opacity', 'Opacity')}</span>
            <input type="range" min="0.1" max="1.0" step="0.05" value="${curOpacity}" style="flex:1; height:3px; accent-color:rgb(var(--accent-500, 234 179 8));">
            <span class="val-display" style="font-size:10px; font-family:monospace; color:rgb(var(--neutral-400, 150 150 150)); min-width:32px; text-align:right;">${Math.round(curOpacity * 100)}%</span>
        `;
        const opacInput = opacRow.querySelector('input');
        const opacValDisplay = opacRow.querySelector('.val-display');

        opacInput.oninput = (e) => {
            e.stopPropagation();
            curOpacity = parseFloat(opacInput.value);
            opacValDisplay.textContent = `${Math.round(curOpacity * 100)}%`;
            groupBodies.forEach(b => {
                const st = getModifierState(b.dbKey);
                if (st && st.isIndependent) return;
                Engine.updateOptions(b.dbKey, { opacity: curOpacity });
                const d = getStorage();
                const k = `${getDocKey()}:${b.dbKey}`;
                if (d.modifiers && d.modifiers[k]) {
                    d.modifiers[k].opacity = curOpacity;
                    saveStorage(d);
                }
            });
        };
        cardBody.appendChild(opacRow);

        // Adv Box
        const advBox = document.createElement('div');
        advBox.style.cssText = `display:${isAdv ? 'flex' : 'none'}; flex-direction:column; gap:6px;`;

        advBox.appendChild(createBridgeStatusRow());

        // Chord Tolerance Slider + Editable Input
        const chordRow = document.createElement('div');
        chordRow.style.cssText = 'display:flex; flex-direction:column; gap:3px; padding:2px 0;';
        chordRow.innerHTML = `
            <div style="display:flex; align-items:center; justify-content:space-between;">
                <span style="font-size:11px; color:rgb(var(--neutral-400, 150 150 150)); user-select:none;">Chord Tol</span>
                <input type="number" step="0.001" min="0.0001" max="1.0" value="${curChordTol}" class="pcmc-num-input" style="width:58px; height:18px; font-size:10px; font-family:monospace; text-align:right; padding:1px 4px; border-radius:4px; background:rgba(0,0,0,0.3); border:1px solid rgb(var(--neutral-700, 63 63 70) / 0.8); color:rgb(var(--neutral-200, 228 228 231)); outline:none;">
            </div>
            <input type="range" min="0.001" max="0.05" step="0.001" value="${curChordTol}" style="width:100%; height:3px; accent-color:rgb(var(--accent-500, 234 179 8));">
        `;
        const chordNumInput = chordRow.querySelector('input[type="number"]');
        const chordSlider = chordRow.querySelector('input[type="range"]');

        const stopProp = (ev) => ev.stopPropagation();
        chordNumInput.addEventListener('keydown', stopProp);
        chordNumInput.addEventListener('keyup', stopProp);
        chordNumInput.addEventListener('keypress', stopProp);

        // Angle Tolerance Slider + Editable Input
        const angleRow = document.createElement('div');
        angleRow.style.cssText = 'display:flex; flex-direction:column; gap:3px; padding:2px 0;';
        angleRow.innerHTML = `
            <div style="display:flex; align-items:center; justify-content:space-between;">
                <span style="font-size:11px; color:rgb(var(--neutral-400, 150 150 150)); user-select:none;">Angle Tol</span>
                <div style="display:flex; align-items:center; gap:2px;">
                    <input type="number" step="1" min="1" max="90" value="${curAngleTol}" class="pcmc-num-input" style="width:48px; height:18px; font-size:10px; font-family:monospace; text-align:right; padding:1px 4px; border-radius:4px; background:rgba(0,0,0,0.3); border:1px solid rgb(var(--neutral-700, 63 63 70) / 0.8); color:rgb(var(--neutral-200, 228 228 231)); outline:none;">
                    <span style="font-size:10px; color:rgb(var(--neutral-400, 150 150 150));">°</span>
                </div>
            </div>
            <input type="range" min="5" max="45" step="1" value="${curAngleTol}" style="width:100%; height:3px; accent-color:rgb(var(--accent-500, 234 179 8));">
        `;
        const angleNumInput = angleRow.querySelector('input[type="number"]');
        const angleSlider = angleRow.querySelector('input[type="range"]');

        angleNumInput.addEventListener('keydown', stopProp);
        angleNumInput.addEventListener('keyup', stopProp);
        angleNumInput.addEventListener('keypress', stopProp);

        let debounceTimer = null;
        const applyTessellationChange = () => {
            groupBodies.forEach(b => {
                const st = getModifierState(b.dbKey);
                if (st && st.isIndependent) return;
                if (switchInput.checked) {
                    setMeshPreviewActive(b.dbKey, b.versionId, true, {
                        color: curColor,
                        opacity: curOpacity,
                        isAdvanced: isAdv,
                        meshType: curMeshType,
                        chordTol: curChordTol,
                        angleTol: curAngleTol
                    });
                }
            });
        };

        chordSlider.oninput = (e) => {
            e.stopPropagation();
            curChordTol = parseFloat(chordSlider.value);
            chordNumInput.value = curChordTol.toFixed(3);
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(applyTessellationChange, 150);
        };

        chordNumInput.oninput = (e) => {
            e.stopPropagation();
            const val = parseFloat(chordNumInput.value);
            if (!isNaN(val) && val > 0) {
                curChordTol = val;
                chordSlider.value = val;
                clearTimeout(debounceTimer);
                debounceTimer = setTimeout(applyTessellationChange, 150);
            }
        };

        angleSlider.oninput = (e) => {
            e.stopPropagation();
            curAngleTol = parseInt(angleSlider.value, 10);
            angleNumInput.value = curAngleTol;
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(applyTessellationChange, 150);
        };

        angleNumInput.oninput = (e) => {
            e.stopPropagation();
            const val = parseInt(angleNumInput.value, 10);
            if (!isNaN(val) && val > 0) {
                curAngleTol = val;
                angleSlider.value = val;
                clearTimeout(debounceTimer);
                debounceTimer = setTimeout(applyTessellationChange, 150);
            }
        };

        advBox.appendChild(chordRow);
        advBox.appendChild(angleRow);
        cardBody.appendChild(advBox);

        advInput.onchange = (e) => {
            e.stopPropagation();
            isAdv = advInput.checked;
            colorLabel.style.display = isAdv ? 'none' : 'inline';
            cycleBtn.element.style.display = isAdv ? 'inline-flex' : 'none';
            refreshBtn.style.display = isAdv ? 'inline-flex' : 'none';
            advBox.style.display = isAdv ? 'flex' : 'none';
            if (switchInput.checked) {
                groupBodies.forEach(b => {
                    const st = getModifierState(b.dbKey);
                    if (st && st.isIndependent) return;
                    setMeshPreviewActive(b.dbKey, b.versionId, true, {
                        color: curColor,
                        opacity: curOpacity,
                        isAdvanced: isAdv,
                        meshType: curMeshType,
                        chordTol: curChordTol,
                        angleTol: curAngleTol
                    });
                });
            }
        };

        // Group master switch
        switchInput.onchange = (e) => {
            e.stopPropagation();
            const willBeActive = switchInput.checked;
            card.classList.toggle('active', willBeActive);
            switchInput.indeterminate = false;
            S.ModifierRules.setGroupEnabled(groupInfo, 'mesh_preview', willBeActive);

            groupBodies.forEach(b => {
                const st = getModifierState(b.dbKey);
                if (st && st.isIndependent) return;
                setMeshPreviewActive(b.dbKey, b.versionId, willBeActive, {
                    color: curColor,
                    opacity: curOpacity,
                    isAdvanced: isAdv,
                    meshType: curMeshType,
                    chordTol: curChordTol,
                    angleTol: curAngleTol
                });
                // The modifier stays on the group. Adding or removing it per body detached bodies from the group
                // and let the inheritance switch them back on.
                P.ModifierStackManager?.updateButtonsUI(b);
            });

            if (P.ModifierStackManager) {
                P.ModifierStackManager.applyVisibility(groupInfo);
                P.ModifierStackManager.updateButtonsUI(groupInfo);
            }
            updateTitle();
        };

        card.appendChild(cardBody);
        if (container && !container.contains(card)) {
            container.appendChild(card);
        }
        return card;
    }

    // Карточка в окне модификаторов Outliner
    function renderIndividualModifiersPopup(container, bodyInfo) {
        if (bodyInfo && bodyInfo.isGroup) {
            return renderGroupModifiersPopup(container, bodyInfo);
        }

        const dbKey = bodyInfo?.dbKey;
        const hasMod = isMeshPreviewActive(dbKey);
        const state = getModifierState(dbKey) || {
            color: '#00ff88',
            opacity: 0.95,
            isAdvanced: false,
            meshType: 'quads',
            chordTol: 0.01,
            angleTol: 25
        };

        if (state.meshType === undefined) state.meshType = 'quads';
        if (state.chordTol === undefined) state.chordTol = 0.01;
        if (state.angleTol === undefined) state.angleTol = 25;

        let isAdv = !!state.isAdvanced;

        let isExpanded = false;

        const card = document.createElement('div');
        card.className = `pcmc-mod-card ${hasMod ? 'active' : ''}`;
        card.dataset.modId = 'mesh_preview';

        // --- Шапка карточки ---
        const cardHeader = document.createElement('div');
        cardHeader.className = 'pcmc-mod-card-header';

        const headerLeft = document.createElement('div');
        headerLeft.style.cssText = 'display:flex; align-items:center; gap:6px; flex:1; overflow:hidden;';

        const iconSpan = document.createElement('span');
        iconSpan.className = 'pcmc-mod-card-icon';
        iconSpan.style.cssText = 'display:inline-flex; align-items:center; width:14px; height:14px; color:rgb(var(--accent-500, 234 179 8)); flex-shrink:0;';
        iconSpan.innerHTML = getIcon('mesh-preview-modifier', MESH_PREVIEW_ICON_SVG);

        const titleSpan = document.createElement('span');
        titleSpan.className = 'pcmc-mod-card-title';
        titleSpan.style.cssText = 'font-weight:600; font-size:11px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1;';
        titleSpan.textContent = 'Mesh Preview';

        const switchLabel = document.createElement('label');
        switchLabel.className = 'pcmc-switch pcmc-switch-sm';
        switchLabel.title = t('tip_toggle_mesh_preview', 'Toggle Mesh Preview');
        switchLabel.style.margin = '0';
        switchLabel.style.flexShrink = '0';

        const switchInput = document.createElement('input');
        switchInput.type = 'checkbox';
        switchInput.checked = hasMod;

        const switchSlider = document.createElement('span');
        switchSlider.className = 'pcmc-switch-slider';
        switchLabel.appendChild(switchInput);
        switchLabel.appendChild(switchSlider);

        headerLeft.appendChild(iconSpan);
        headerLeft.appendChild(titleSpan);
        headerLeft.appendChild(switchLabel);

        const chevron = document.createElement('span');
        chevron.className = `pcmc-mod-chevron ${isExpanded ? 'expanded' : ''}`;
        chevron.title = isExpanded ? 'Collapse' : 'Expand';
        chevron.innerHTML = getIcon('nav-arrow-right', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>');

        cardHeader.appendChild(headerLeft);
        cardHeader.appendChild(chevron);
        card.appendChild(cardHeader);

        // --- Тело карточки ---
        const cardBody = document.createElement('div');
        cardBody.className = 'pcmc-mod-card-body';
        cardBody.style.display = isExpanded ? 'flex' : 'none';

        function toggleExpand(e) {
            if (e) e.stopPropagation();
            isExpanded = !isExpanded;
            cardBody.style.display = isExpanded ? 'flex' : 'none';
            chevron.classList.toggle('expanded', isExpanded);
            chevron.title = isExpanded ? 'Collapse' : 'Expand';
        }
        chevron.onclick = toggleExpand;

        // --- Строка 1: Тумблер Advanced Mode ---
        const advRow = document.createElement('div');
        advRow.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:2px 2px;';
        advRow.innerHTML = `
            <span style="font-size:11px; color:rgb(var(--neutral-400, 150 150 150)); user-select:none;">${t('lbl_advanced_mode', 'Advanced mode')}</span>
            <label class="pcmc-switch pcmc-switch-sm" title="${t('tip_advanced_mode', 'Toggle between Native and Advanced Bridge mode')}" style="margin:0;">
                <input type="checkbox" ${isAdv ? 'checked' : ''}>
                <span class="pcmc-switch-slider"></span>
            </label>
        `;
        const advInput = advRow.querySelector('input');
        cardBody.appendChild(advRow);

        // Toolbar: Topology (cycle), Refresh, and Color picker buttons
        const toolbarRow = document.createElement('div');
        toolbarRow.style.cssText = 'display:flex; align-items:center; justify-content:space-between; padding:2px 0;';

        const toolbarLeft = document.createElement('div');
        toolbarLeft.style.cssText = 'display:flex; align-items:center; gap:6px;';

        const colorLabel = document.createElement('span');
        colorLabel.style.cssText = `font-size:11px; color:rgb(var(--neutral-400, 150 150 150)); user-select:none; display:${isAdv ? 'none' : 'inline'};`;
        colorLabel.textContent = t('lbl_color', 'Color');

        const cycleBtn = createTopologyCycleBtn(state.meshType, (nextType) => {
            state.meshType = nextType;
            if (switchInput.checked) {
                setMeshPreviewActive(dbKey, bodyInfo.versionId, true, state);
            }
        });
        cycleBtn.element.style.display = isAdv ? 'inline-flex' : 'none';

        const refreshBtn = document.createElement('button');
        refreshBtn.className = 'pcmc-btn';
        refreshBtn.style.cssText = `width:28px; height:24px; padding:0; display:${isAdv ? 'inline-flex' : 'none'}; align-items:center; justify-content:center; cursor:pointer;`;
        refreshBtn.title = t('tip_refresh_mesh', 'Refresh Bridge Mesh');
        refreshBtn.innerHTML = getIcon('refresh', REFRESH_ICON_SVG);
        refreshBtn.onclick = (e) => {
            e.stopPropagation();
            const vId = bodyInfo?.versionId;
            if (vId) {
                for (const k of meshCache.keys()) {
                    if (k.startsWith(`${vId}_`)) meshCache.delete(k);
                }
            }
            if (switchInput.checked) {
                Engine.disable(dbKey);
                Engine.enable(dbKey, bodyInfo.versionId, state);
            }
        };

        const colorBtn = document.createElement('button');
        colorBtn.className = 'pcmc-btn';
        colorBtn.style.cssText = 'width:28px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center; cursor:pointer;';
        colorBtn.title = t('tip_color_picker', 'Choose mesh preview color');
        const colorSwatch = document.createElement('span');
        colorSwatch.style.cssText = `width:14px; height:14px; border-radius:50%; background-color:${state.color || '#00ff88'}; border:1px solid rgba(255,255,255,0.4); pointer-events:none; transition:background-color 0.15s;`;
        colorBtn.appendChild(colorSwatch);

        colorBtn.onclick = (e) => {
            e.stopPropagation();
            openColorPickerPopup(colorBtn, state.color, (newColor) => {
                state.color = newColor;
                colorSwatch.style.backgroundColor = newColor;
                if (switchInput.checked) {
                    Engine.updateOptions(dbKey, { color: newColor });
                    setMeshPreviewActive(dbKey, bodyInfo.versionId, true, state);
                } else {
                    const d = getStorage();
                    const k = `${getDocKey()}:${dbKey}`;
                    if (d.modifiers && d.modifiers[k]) {
                        d.modifiers[k].color = newColor;
                        saveStorage(d);
                    }
                }
            });
        };

        toolbarLeft.appendChild(colorLabel);
        toolbarLeft.appendChild(cycleBtn.element);
        toolbarLeft.appendChild(refreshBtn);
        toolbarLeft.appendChild(colorBtn);
        toolbarRow.appendChild(toolbarLeft);
        cardBody.appendChild(toolbarRow);

        // Opacity Row (Always visible in both Native and Advanced modes)
        const opacRow = document.createElement('div');
        opacRow.style.cssText = 'display:flex; align-items:center; justify-content:space-between; gap:8px; padding:2px 0;';
        opacRow.innerHTML = `
            <span style="font-size:11px; color:rgb(var(--neutral-400, 150 150 150)); user-select:none; flex-shrink:0;">${t('lbl_opacity', 'Opacity')}</span>
            <input type="range" min="0.1" max="1.0" step="0.05" value="${state.opacity !== undefined ? state.opacity : 0.95}" style="flex:1; height:3px; accent-color:rgb(var(--accent-500, 234 179 8));">
            <span class="val-display" style="font-size:10px; font-family:monospace; color:rgb(var(--neutral-400, 150 150 150)); min-width:32px; text-align:right;">${Math.round((state.opacity !== undefined ? state.opacity : 0.95) * 100)}%</span>
        `;
        const opacInput = opacRow.querySelector('input');
        const opacValDisplay = opacRow.querySelector('.val-display');

        opacInput.oninput = (e) => {
            e.stopPropagation();
            state.opacity = parseFloat(opacInput.value);
            opacValDisplay.textContent = `${Math.round(state.opacity * 100)}%`;
            if (switchInput.checked) {
                Engine.updateOptions(dbKey, { opacity: state.opacity });
                const d = getStorage();
                const k = `${getDocKey()}:${dbKey}`;
                if (d.modifiers && d.modifiers[k]) {
                    d.modifiers[k].opacity = state.opacity;
                    saveStorage(d);
                }
            }
        };
        cardBody.appendChild(opacRow);

        // Adv Box
        const advBox = document.createElement('div');
        advBox.style.cssText = `display:${isAdv ? 'flex' : 'none'}; flex-direction:column; gap:6px;`;

        advBox.appendChild(createBridgeStatusRow());

        // Chord Tolerance Slider + Editable Input
        const chordRow = document.createElement('div');
        chordRow.style.cssText = 'display:flex; flex-direction:column; gap:3px; padding:2px 0;';
        chordRow.innerHTML = `
            <div style="display:flex; align-items:center; justify-content:space-between;">
                <span style="font-size:11px; color:rgb(var(--neutral-400, 150 150 150)); user-select:none;">Chord Tol</span>
                <input type="number" step="0.001" min="0.0001" max="1.0" value="${state.chordTol !== undefined ? state.chordTol : 0.01}" class="pcmc-num-input" style="width:58px; height:18px; font-size:10px; font-family:monospace; text-align:right; padding:1px 4px; border-radius:4px; background:rgba(0,0,0,0.3); border:1px solid rgb(var(--neutral-700, 63 63 70) / 0.8); color:rgb(var(--neutral-200, 228 228 231)); outline:none;">
            </div>
            <input type="range" min="0.001" max="0.05" step="0.001" value="${state.chordTol !== undefined ? state.chordTol : 0.01}" style="width:100%; height:3px; accent-color:rgb(var(--accent-500, 234 179 8));">
        `;
        const chordNumInput = chordRow.querySelector('input[type="number"]');
        const chordSlider = chordRow.querySelector('input[type="range"]');

        const indStopProp = (ev) => ev.stopPropagation();
        chordNumInput.addEventListener('keydown', indStopProp);
        chordNumInput.addEventListener('keyup', indStopProp);
        chordNumInput.addEventListener('keypress', indStopProp);

        // Angle Tolerance Slider + Editable Input
        const angleRow = document.createElement('div');
        angleRow.style.cssText = 'display:flex; flex-direction:column; gap:3px; padding:2px 0;';
        angleRow.innerHTML = `
            <div style="display:flex; align-items:center; justify-content:space-between;">
                <span style="font-size:11px; color:rgb(var(--neutral-400, 150 150 150)); user-select:none;">Angle Tol</span>
                <div style="display:flex; align-items:center; gap:2px;">
                    <input type="number" step="1" min="1" max="90" value="${state.angleTol !== undefined ? state.angleTol : 25}" class="pcmc-num-input" style="width:48px; height:18px; font-size:10px; font-family:monospace; text-align:right; padding:1px 4px; border-radius:4px; background:rgba(0,0,0,0.3); border:1px solid rgb(var(--neutral-700, 63 63 70) / 0.8); color:rgb(var(--neutral-200, 228 228 231)); outline:none;">
                    <span style="font-size:10px; color:rgb(var(--neutral-400, 150 150 150));">°</span>
                </div>
            </div>
            <input type="range" min="5" max="45" step="1" value="${state.angleTol !== undefined ? state.angleTol : 25}" style="width:100%; height:3px; accent-color:rgb(var(--accent-500, 234 179 8));">
        `;
        const angleNumInput = angleRow.querySelector('input[type="number"]');
        const angleSlider = angleRow.querySelector('input[type="range"]');

        angleNumInput.addEventListener('keydown', indStopProp);
        angleNumInput.addEventListener('keyup', indStopProp);
        angleNumInput.addEventListener('keypress', indStopProp);

        let indDebounceTimer = null;
        const applyIndTessellationChange = () => {
            if (switchInput.checked) {
                setMeshPreviewActive(dbKey, bodyInfo.versionId, true, state);
            } else {
                const d = getStorage();
                const k = `${getDocKey()}:${dbKey}`;
                if (d.modifiers && d.modifiers[k]) {
                    d.modifiers[k].chordTol = state.chordTol;
                    d.modifiers[k].angleTol = state.angleTol;
                    saveStorage(d);
                }
            }
        };

        chordSlider.oninput = (e) => {
            e.stopPropagation();
            state.chordTol = parseFloat(chordSlider.value);
            chordNumInput.value = state.chordTol.toFixed(3);
            clearTimeout(indDebounceTimer);
            indDebounceTimer = setTimeout(applyIndTessellationChange, 150);
        };

        chordNumInput.oninput = (e) => {
            e.stopPropagation();
            const val = parseFloat(chordNumInput.value);
            if (!isNaN(val) && val > 0) {
                state.chordTol = val;
                chordSlider.value = val;
                clearTimeout(indDebounceTimer);
                indDebounceTimer = setTimeout(applyIndTessellationChange, 150);
            }
        };

        angleSlider.oninput = (e) => {
            e.stopPropagation();
            state.angleTol = parseInt(angleSlider.value, 10);
            angleNumInput.value = state.angleTol;
            clearTimeout(indDebounceTimer);
            indDebounceTimer = setTimeout(applyIndTessellationChange, 150);
        };

        angleNumInput.oninput = (e) => {
            e.stopPropagation();
            const val = parseInt(angleNumInput.value, 10);
            if (!isNaN(val) && val > 0) {
                state.angleTol = val;
                angleSlider.value = val;
                clearTimeout(indDebounceTimer);
                indDebounceTimer = setTimeout(applyIndTessellationChange, 150);
            }
        };

        advBox.appendChild(chordRow);
        advBox.appendChild(angleRow);
        cardBody.appendChild(advBox);

        advInput.onchange = (e) => {
            e.stopPropagation();
            isAdv = advInput.checked;
            state.isAdvanced = isAdv;
            colorLabel.style.display = isAdv ? 'none' : 'inline';
            cycleBtn.element.style.display = isAdv ? 'inline-flex' : 'none';
            refreshBtn.style.display = isAdv ? 'inline-flex' : 'none';
            advBox.style.display = isAdv ? 'flex' : 'none';
            if (switchInput.checked) {
                setMeshPreviewActive(dbKey, bodyInfo.versionId, true, state);
            }
        };

        // Главный свитчер активности модификатора
        switchInput.onchange = (e) => {
            e.stopPropagation();
            const enabled = switchInput.checked;
            card.classList.toggle('active', enabled);
            // A switch only switches. Removing the card is the job of its trash button.
            setMeshPreviewActive(dbKey, bodyInfo.versionId, enabled, state);
            P.ModifierStackManager?.refreshBody(bodyInfo);
        };

        card.appendChild(cardBody);
        if (container && !container.contains(card)) {
            container.appendChild(card);
        }
        return card;
    }

    // ── 4. РЕГИСТРАЦИЯ КОМАНДЫ ДЛЯ COMMANDHUB ─────────────────────────────────
    function registerCommand() {
        if (!window.PCMC_Commands || typeof window.PCMC_Commands.registerCustomCommand !== 'function') return;

        window.PCMC_Commands.registerCustomCommand('command:pcmc-mod:mesh-preview', () => {
            toggleForSelection();
        }, {
            type: 'modifier',
            isModifier: true,
            title: t('cmd_mesh_preview_toggle', 'Mesh Preview: Modifier'),
            icon: MESH_PREVIEW_ICON_SVG,
            category: 'pcmc-modifiers'
        });
    }

    const tryRegister = () => {
        if (window.PCMC_Commands && window.PCMC_Commands.registerCustomCommand) {
            registerCommand();
        } else {
            setTimeout(tryRegister, 60);
        }
    };
    tryRegister();

    // Экспорт API
    window.PCMC_MeshPreview = {
        isActive: isMeshPreviewActive,
        setActive: setMeshPreviewActive,
        toggleForSelection: toggleForSelection,
        Engine: Engine
    };
})();
