// PCMC Editor — Overlay Engine
// Движок для Zero-Allocation 2D рендеринга поверх 3D вьюпорта Plasticity
(function () {
    var B = window.PCMC_Editor;
    if (!B) { console.error('[pcmc_editor_overlay] Bridge not found'); return; }

    B._registerModule('overlay', {
        mount: function (Bridge) {

            Bridge.overlay = {
                canvasStatic: null,
                canvasDynamic: null,
                ctxStatic: null,
                ctxDynamic: null,
                width: 0,
                height: 0,
                resizeObserver: null,
                cameraCache: null,
                
                channels: new Map(),
                isSuspended: false,
                wasSuspended: false,
                isRendering: false,
                lastChangeTime: 0,
                isLoopRunning: false,
                cameraInterval: null,
                
                staticDirty: true,
                dynamicDirty: true,
                
                lastCameraMatrixWorldInverse: new Float32Array(16),
                lastCameraProjectionMatrix: new Float32Array(16),
                cameraMoved: true,
                
                // Настройки качества оверлея
                settings: {
                    qualityMultiplier: 1.0,      // Множитель шагов (0.5 - низкий, 1.0 - норм, 2.0 - ультра)
                    lodEnabled: true,            // Включение динамического LOD (Downsampling)
                    lodThresholdLow: 30,         // Порог мелких элементов (CSS px)
                    lodThresholdMedium: 80       // Порог средних элементов (CSS px)
                },

                getLoadFactor: function () {
                    if (!this.settings.lodEnabled) return 1.0;
                    
                    var totalPoints = 0;
                    this.channels.forEach(function (data) {
                        if (data.paths) {
                            for (var i = 0; i < data.paths.length; i++) {
                                var path = data.paths[i];
                                totalPoints += (path instanceof Float32Array) ? (path.length / 3) : path.length;
                            }
                        }
                    });
                    
                    if (totalPoints < 3000) return 1.0;
                    if (totalPoints < 10000) return 2.0;
                    if (totalPoints < 25000) return 4.0;
                    return 8.0;
                },
                
                // Настройки кисти
                styles: {
                    faceFill: 'rgba(230, 200, 255, 0.4)',
                    faceStroke: 'rgba(230, 200, 255, 0.8)',
                    edgeNormal: 'rgba(255, 200, 255, 1)',
                    edgeDimmer: 'rgba(255, 200, 255, 0.3)',
                    vertexFill: 'rgba(255, 255, 255, 1)',
                    vertexStroke: 'rgba(255, 200, 255, 1)'
                },

                init: function () {
                    if (this.canvasStatic) return;
                    
                    var editorObj = window.__editor || (Bridge && Bridge._editor);
                    if (!editorObj) return;
                    
                    var vp = [...editorObj.viewports][0];
                    if (!vp || !vp.renderer || !vp.renderer.domElement) return;
                    
                    this.canvas3d = vp.renderer.domElement;
                    var container = this.canvas3d.parentElement;
                    
                    // Static layer
                    this.canvasStatic = document.createElement('canvas');
                    this.canvasStatic.style.position = 'absolute';
                    this.canvasStatic.style.top = '0';
                    this.canvasStatic.style.left = '0';
                    this.canvasStatic.style.width = '100%';
                    this.canvasStatic.style.height = '100%';
                    this.canvasStatic.style.pointerEvents = 'none';
                    this.canvasStatic.style.zIndex = '1';
                    this.canvasStatic.id = 'pcmc-overlay-static';
                    container.appendChild(this.canvasStatic);
                    
                    this.ctxStatic = this.canvasStatic.getContext('2d', { alpha: true });
 
                    // Dynamic layer
                    this.canvasDynamic = document.createElement('canvas');
                    this.canvasDynamic.style.position = 'absolute';
                    this.canvasDynamic.style.top = '0';
                    this.canvasDynamic.style.left = '0';
                    this.canvasDynamic.style.width = '100%';
                    this.canvasDynamic.style.height = '100%';
                    this.canvasDynamic.style.pointerEvents = 'none';
                    this.canvasDynamic.style.zIndex = '2';
                    this.canvasDynamic.id = 'pcmc-overlay-dynamic';
                    container.appendChild(this.canvasDynamic);
                    
                    this.ctxDynamic = this.canvasDynamic.getContext('2d', { alpha: true });
                    
                    this.resizeObserver = new ResizeObserver(this.resizeCanvas.bind(this));
                    this.resizeObserver.observe(this.canvas3d);
                    this.resizeCanvas();
                    
                    // Signal handlers cannot be removed through Bridge helpers, so bind them once per session.
                    if (Bridge.onCommandStarted && !this._commandHooksBound) {
                        this._commandHooksBound = true;
                        Bridge.onCommandStarted(function () { Bridge.overlay.isSuspended = true; });
                        Bridge.onCommandEnded(function () {
                            Bridge.overlay.isSuspended = false;
                            Bridge.overlay.triggerRender();
                        });
                    }
                    
                    this.startRenderLoop();
                    console.log('[PCMC_Bridge] Overlay Engine Initialized');
                },

                destroy: function () {
                    if (this.cameraInterval) {
                        clearInterval(this.cameraInterval);
                        this.cameraInterval = null;
                    }
                    if (this.resizeObserver) {
                        this.resizeObserver.disconnect();
                        this.resizeObserver = null;
                    }
                    this.unbindInteraction();
                    this.isRendering = false;
                    if (this.canvasStatic && this.canvasStatic.parentNode) {
                        this.canvasStatic.parentNode.removeChild(this.canvasStatic);
                    }
                    if (this.canvasDynamic && this.canvasDynamic.parentNode) {
                        this.canvasDynamic.parentNode.removeChild(this.canvasDynamic);
                    }
                    this.canvasStatic = null;
                    this.canvasDynamic = null;
                    this.ctxStatic = null;
                    this.ctxDynamic = null;
                },

                resizeCanvas: function () {
                    if (!this.canvasStatic || !this.canvasDynamic || !this.canvas3d) return;
                    var dpr = window.devicePixelRatio || 1;
                    this.width = this.canvas3d.clientWidth;
                    this.height = this.canvas3d.clientHeight;
                    
                    this.canvasStatic.width = this.width * dpr;
                    this.canvasStatic.height = this.height * dpr;
                    if (this.ctxStatic) {
                        this.ctxStatic.resetTransform();
                        this.ctxStatic.scale(dpr, dpr);
                    }

                    this.canvasDynamic.width = this.width * dpr;
                    this.canvasDynamic.height = this.height * dpr;
                    if (this.ctxDynamic) {
                        this.ctxDynamic.resetTransform();
                        this.ctxDynamic.scale(dpr, dpr);
                    }
                    this.staticDirty = true;
                    this.dynamicDirty = true;
                    this.triggerRender();
                },

                clear: function () {
                    if (this.ctxStatic && this.width > 0) {
                        this.ctxStatic.clearRect(0, 0, this.width, this.height);
                    }
                    if (this.ctxDynamic && this.width > 0) {
                        this.ctxDynamic.clearRect(0, 0, this.width, this.height);
                    }
                },

                projResult: { x: 0, y: 0, z: 0 },
                projViewMatrix: null,
                
                updateMatrix: function () {
                    if (!this.cameraCache) {
                        var editorObj = window.__editor || (Bridge && Bridge._editor);
                        if (editorObj && editorObj.viewports) {
                            var vp = [...editorObj.viewports][0];
                            if (vp && vp.camera) {
                                this.cameraCache = vp.camera;
                                this.Vector3Cache = vp.camera.position.constructor;
                                this.Matrix4Cache = vp.camera.projectionMatrix.constructor;
                            }
                        }
                    }
                    if (!this.cameraCache) return false;
                    if (!this.projViewMatrix) this.projViewMatrix = new this.Matrix4Cache();
                    
                    var moved = false;
                    var elementsProj = this.cameraCache.projectionMatrix.elements;
                    var elementsWorld = this.cameraCache.matrixWorldInverse.elements;
                    for (var i = 0; i < 16; i++) {
                        if (Math.abs(this.lastCameraProjectionMatrix[i] - elementsProj[i]) > 0.0001 ||
                            Math.abs(this.lastCameraMatrixWorldInverse[i] - elementsWorld[i]) > 0.0001) {
                            moved = true;
                            break;
                        }
                    }
                    if (moved) {
                        for (var i = 0; i < 16; i++) {
                            this.lastCameraProjectionMatrix[i] = elementsProj[i];
                            this.lastCameraMatrixWorldInverse[i] = elementsWorld[i];
                        }
                        this.cameraMoved = true;
                        this.staticDirty = true;
                        this.dynamicDirty = true;
                    } else {
                        this.cameraMoved = false;
                    }

                    this.projViewMatrix.multiplyMatrices(this.cameraCache.projectionMatrix, this.cameraCache.matrixWorldInverse);
                    return true;
                },

                project3dTo2dMutate: function (pt) {
                    if (!this.projViewMatrix) {
                        if (!this.updateMatrix()) return null;
                    }
                    
                    var e = this.projViewMatrix.elements;
                    var x = pt.x, y = pt.y, z = pt.z;
                    
                    var w = x * e[3] + y * e[7] + z * e[11] + e[15];
                    if (w === 0) return null;
                    var d = 1.0 / w;
                    
                    var projX = (x * e[0] + y * e[4] + z * e[8] + e[12]) * d;
                    var projY = (x * e[1] + y * e[5] + z * e[9] + e[13]) * d;
                    var projZ = (x * e[2] + y * e[6] + z * e[10] + e[14]) * d;
                    
                    this.projResult.x = (projX * 0.5 + 0.5) * this.width;
                    this.projResult.y = (-projY * 0.5 + 0.5) * this.height;
                    this.projResult.z = projZ;
                    
                    return this.projResult;
                },

                projectPath: function (path, isTyped, numPoints) {
                    var cache = path._screenCache;
                    var cacheLen = numPoints * 3;
                    if (!cache || cache.length !== cacheLen) {
                        cache = new Float32Array(cacheLen);
                        path._screenCache = cache;
                    }
                    
                    if (!this.projViewMatrix) {
                        if (!this.updateMatrix()) return;
                    }
                    
                    var e = this.projViewMatrix.elements;
                    for (var j = 0; j < numPoints; j++) {
                        var x, y, z;
                        if (isTyped) {
                            var idx = j * 3;
                            x = path[idx]; y = path[idx + 1]; z = path[idx + 2];
                        } else {
                            var pt = path[j];
                            x = pt.x; y = pt.y; z = pt.z;
                        }
                        
                        var w = x * e[3] + y * e[7] + z * e[11] + e[15];
                        if (w === 0) {
                            cache[j * 3] = 0;
                            cache[j * 3 + 1] = 0;
                            cache[j * 3 + 2] = -999;
                        } else {
                            var d = 1.0 / w;
                            var projX = (x * e[0] + y * e[4] + z * e[8] + e[12]) * d;
                            var projY = (x * e[1] + y * e[5] + z * e[9] + e[13]) * d;
                            var projZ = (x * e[2] + y * e[6] + z * e[10] + e[14]) * d;
                            
                            cache[j * 3] = (projX * 0.5 + 0.5) * this.width;
                            cache[j * 3 + 1] = (-projY * 0.5 + 0.5) * this.height;
                            cache[j * 3 + 2] = projZ;
                        }
                    }
                },

                _parseColorRgb: function (color) {
                    if (!color || typeof color !== 'string') return null;
                    var s = color.trim();
                    var hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
                    if (hex) {
                        var h = hex[1];
                        if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
                        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
                    }
                    var rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);
                    if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
                    return null;
                },

                _interpolateColor: function (startRgb, endRgb, t) {
                    var k = t < 0 ? 0 : (t > 1 ? 1 : t);
                    var r = Math.round(startRgb[0] + (endRgb[0] - startRgb[0]) * k);
                    var g = Math.round(startRgb[1] + (endRgb[1] - startRgb[1]) * k);
                    var b = Math.round(startRgb[2] + (endRgb[2] - startRgb[2]) * k);
                    return 'rgb(' + r + ',' + g + ',' + b + ')';
                },

                _resolveGlow: function (channelData, isDimmer) {
                    var raw = channelData?.glow;
                    if (typeof raw === 'number' && Number.isFinite(raw)) {
                        return Math.max(0, Math.min(40, raw));
                    }
                    return isDimmer ? 1 : 4;
                },

                _computePathStride: function (cache, numPoints, lodEnabled, lodThresholdLow, lodThresholdMedium, loadFactor) {
                    var baseStride = 1;
                    if (lodEnabled) {
                        var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                        for (var j = 0; j < numPoints; j++) {
                            var sx = cache[j * 3], sy = cache[j * 3 + 1];
                            if (sx < minX) minX = sx;
                            if (sx > maxX) maxX = sx;
                            if (sy < minY) minY = sy;
                            if (sy > maxY) maxY = sy;
                        }
                        var size = Math.max(maxX - minX, maxY - minY);
                        if (size < lodThresholdLow) baseStride = 4;
                        else if (size < lodThresholdMedium) baseStride = 2;
                    }
                    return Math.min(Math.max(1, Math.round(baseStride * loadFactor)), 16);
                },

                _appendBucketSegment: function (ctx, cache, numPoints, stride, segIdx, segCount) {
                    if (numPoints === 2) {
                        if (cache[2] < -1.0 || cache[2] > 1.0 || cache[5] < -1.0 || cache[5] > 1.0) return false;
                        var x0 = cache[0], y0 = cache[1], dx = cache[3] - x0, dy = cache[4] - y0;
                        var t0 = segIdx / segCount, t1 = (segIdx + 1) / segCount;
                        ctx.moveTo(x0 + dx * t0, y0 + dy * t0);
                        ctx.lineTo(x0 + dx * t1, y0 + dy * t1);
                        return true;
                    }
                    var edges = numPoints - 1;
                    if (edges < segCount) {
                        var drew = false;
                        for (var k = 0; k < edges; k++) {
                            var bucket = Math.min(segCount - 1, Math.floor(((k + 0.5) / edges) * segCount));
                            if (bucket !== segIdx) continue;
                            var a = k * 3, b = a + 3;
                            if (cache[a + 2] >= -1.0 && cache[a + 2] <= 1.0 && cache[b + 2] >= -1.0 && cache[b + 2] <= 1.0) {
                                ctx.moveTo(cache[a], cache[a + 1]);
                                ctx.lineTo(cache[b], cache[b + 1]);
                                drew = true;
                            }
                        }
                        return drew;
                    }
                    var i0 = Math.floor(segIdx * edges / segCount);
                    var i1 = Math.floor((segIdx + 1) * edges / segCount);
                    var started = false;
                    for (var j = i0; j <= i1; j += stride) {
                        var ci = j * 3;
                        if (cache[ci + 2] >= -1.0 && cache[ci + 2] <= 1.0) {
                            if (!started) { ctx.moveTo(cache[ci], cache[ci + 1]); started = true; }
                            else ctx.lineTo(cache[ci], cache[ci + 1]);
                        }
                    }
                    if ((i1 - i0) % stride !== 0) {
                        var lastCi = i1 * 3;
                        if (cache[lastCi + 2] >= -1.0 && cache[lastCi + 2] <= 1.0) {
                            if (!started) { ctx.moveTo(cache[lastCi], cache[lastCi + 1]); started = true; }
                            else ctx.lineTo(cache[lastCi], cache[lastCi + 1]);
                        }
                    }
                    return started;
                },

                _drawGradientBatch: function (ctx, lines, startRgb, endRgb, steps, glow, lodCfg) {
                    var segCount = Math.max(1, Math.min(64, Math.round(Number(steps) || 24)));
                    var prepared = [];
                    for (var i = 0; i < lines.length; i++) {
                        var path = lines[i];
                        var isTyped = (path instanceof Float32Array);
                        var numPoints = isTyped ? (path.length / 3) : path.length;
                        if (numPoints <= 1) continue;
                        if (this.cameraMoved || !path._screenCache) this.projectPath(path, isTyped, numPoints);
                        var cache = path._screenCache;
                        var stride = this._computePathStride(cache, numPoints, lodCfg.lodEnabled, lodCfg.lodThresholdLow, lodCfg.lodThresholdMedium, lodCfg.loadFactor);
                        prepared.push({ cache: cache, numPoints: numPoints, stride: stride });
                    }
                    for (var s = 0; s < segCount; s++) {
                        var hasSegments = false;
                        ctx.beginPath();
                        for (var p = 0; p < prepared.length; p++) {
                            var item = prepared[p];
                            if (this._appendBucketSegment(ctx, item.cache, item.numPoints, item.stride, s, segCount)) {
                                hasSegments = true;
                            }
                        }
                        if (!hasSegments) continue;
                        var col = this._interpolateColor(startRgb, endRgb, (s + 0.5) / segCount);
                        ctx.strokeStyle = col;
                        ctx.shadowColor = glow > 0 ? col : 'transparent';
                        ctx.stroke();
                    }
                },

                // Массовая отрисовка путей
                drawPathsGroup: function (ctx, typeKey, paths, isDimmer, channelQuality, channelData) {
                    if (!ctx || !paths || paths.length === 0) return;
                    
                    const customColor = channelData?.color;
                    const customLineWidth = channelData?.lineWidth;
                    const customLineDash = channelData?.lineDash;
                    const customPointSize = channelData?.pointSize;

                    // 1. Resolve colors
                    let accentColor = customColor;
                    let supportingColor = customColor;

                    if (!customColor) {
                        accentColor = this.styles.edgeNormal;
                        supportingColor = this.styles.faceStroke;

                        // Check if they are default values or null
                        const isDefaultAccent = !accentColor || accentColor === 'rgba(255, 200, 255, 1)' || accentColor === 'rgba(255, 200, 255, 0.3)';
                        const isDefaultSupporting = !supportingColor || supportingColor === 'rgba(230, 200, 255, 0.8)' || supportingColor === 'rgba(230, 200, 255, 0.4)';

                        if (isDefaultAccent || isDefaultSupporting) {
                            const docStyle = getComputedStyle(document.documentElement);
                            let themeAccent = '';
                            let themeSupporting = '';

                            let valAccent = docStyle.getPropertyValue('--accent-500').trim() || docStyle.getPropertyValue('--color-accent-500').trim();
                            if (valAccent) {
                                if (!valAccent.startsWith('#') && !valAccent.startsWith('rgb')) {
                                    const parts = valAccent.split(/[\s,]+/);
                                    if (parts.length === 3) valAccent = `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`;
                                }
                                themeAccent = valAccent;
                            }

                            let valSupport = docStyle.getPropertyValue('--supporting').trim() || docStyle.getPropertyValue('--color-supporting').trim();
                            if (valSupport) {
                                if (!valSupport.startsWith('#') && !valSupport.startsWith('rgb')) {
                                    const parts = valSupport.split(/[\s,]+/);
                                    if (parts.length === 3) valSupport = `rgb(${parts[0]}, ${parts[1]}, ${parts[2]})`;
                                }
                                themeSupporting = valSupport;
                            }

                            if (isDefaultAccent) {
                                accentColor = themeAccent || '#eab308';
                            }
                            if (isDefaultSupporting) {
                                supportingColor = themeSupporting || '#db2777';
                            }
                        }
                    }

                    // 2. Resolve thicknesses and sizes
                    var drawColor = accentColor;
                    var lineWidth = isDimmer ? 1.0 : 2.0;
                    var isDashed = false;
                    var pointSize = isDimmer ? 1.8 : 3.0;

                    if (typeKey === 'face' || typeKey === '7') {
                        drawColor = supportingColor;
                        lineWidth = isDimmer ? 0.8 : 1.6;
                        isDashed = false;
                    } else if (typeKey === 'edge' || typeKey === '3') {
                        drawColor = accentColor;
                        lineWidth = isDimmer ? 1.0 : 2.0;
                    } else if (typeKey === 'vertex' || typeKey === '8') {
                        drawColor = supportingColor;
                        pointSize = isDimmer ? 2.4 : 4.0;
                    } else if (typeKey === 'curveCV' || typeKey === 'shellCV' || typeKey === '9' || typeKey === '10') {
                        drawColor = accentColor;
                        pointSize = isDimmer ? 1.8 : 3.0;
                    }

                    // Override with custom styles if provided in channelData
                    if (customLineWidth !== undefined && customLineWidth !== null) {
                        lineWidth = customLineWidth;
                    }
                    if (customPointSize !== undefined && customPointSize !== null) {
                        pointSize = customPointSize;
                    }

                    var strokeColor = drawColor;
                    var alpha = isDimmer ? 0.5 : 1.0;
                    var glow = this._resolveGlow(channelData, isDimmer);
                    var gradStart = channelData?.gradient ? this._parseColorRgb(channelData.gradient.start) : null;
                    var gradEnd = channelData?.gradient ? this._parseColorRgb(channelData.gradient.end) : null;
                    var useGradient = !!(gradStart && gradEnd);

                    var points = [];
                    var lines = [];
                    for (var i = 0; i < paths.length; i++) {
                        var path = paths[i];
                        var isTyped = (path instanceof Float32Array);
                        var numPoints = isTyped ? (path.length / 3) : path.length;
                        if (numPoints === 1) points.push(path);
                        else if (numPoints > 1) lines.push(path);
                    }

                    ctx.save();

                    // Разрешение настроек качества (слияние локальных и глобальных настроек)
                    var quality = channelQuality || {};
                    var lodEnabled = typeof quality.lodEnabled === 'boolean' ? quality.lodEnabled : this.settings.lodEnabled;
                    var lodThresholdLow = typeof quality.lodThresholdLow === 'number' ? quality.lodThresholdLow : this.settings.lodThresholdLow;
                    var lodThresholdMedium = typeof quality.lodThresholdMedium === 'number' ? quality.lodThresholdMedium : this.settings.lodThresholdMedium;

                    // 1. Рисуем линии (батч градиента по цветам или единым stroke)
                    if (lines.length > 0) {
                        var loadFactor = this.getLoadFactor();
                        ctx.globalAlpha = alpha;
                        ctx.shadowColor = glow > 0 ? drawColor : 'transparent';
                        ctx.shadowBlur = glow;
                        ctx.strokeStyle = strokeColor;
                        ctx.lineWidth = lineWidth;
                        ctx.lineCap = 'round';
                        ctx.lineJoin = 'round';
                        if (ctx.setLineDash) {
                            if (customLineDash !== undefined && customLineDash !== null) {
                                ctx.setLineDash(customLineDash);
                            } else {
                                ctx.setLineDash(isDashed ? (isDimmer ? [6, 4] : [10, 6]) : []);
                            }
                        }

                        if (useGradient) {
                            var lodCfg = {
                                lodEnabled: lodEnabled,
                                lodThresholdLow: lodThresholdLow,
                                lodThresholdMedium: lodThresholdMedium,
                                loadFactor: loadFactor
                            };
                            this._drawGradientBatch(ctx, lines, gradStart, gradEnd, channelData.gradient.steps, glow, lodCfg);
                        } else {
                            ctx.beginPath();
                            for (var i = 0; i < lines.length; i++) {
                                var path = lines[i];
                                var isTyped = (path instanceof Float32Array);
                                var numPoints = isTyped ? (path.length / 3) : path.length;
                                if (numPoints <= 1) continue;

                                if (this.cameraMoved || !path._screenCache) {
                                    this.projectPath(path, isTyped, numPoints);
                                }
                                var cache = path._screenCache;
                                var stride = this._computePathStride(cache, numPoints, lodEnabled, lodThresholdLow, lodThresholdMedium, loadFactor);

                                var started = false;
                                for (var j = 0; j < numPoints; j += stride) {
                                    var cacheIdx = j * 3;
                                    var sx = cache[cacheIdx];
                                    var sy = cache[cacheIdx + 1];
                                    var sz = cache[cacheIdx + 2];

                                    if (sz >= -1.0 && sz <= 1.0) {
                                        if (!started) {
                                            ctx.moveTo(sx, sy);
                                            started = true;
                                        } else {
                                            ctx.lineTo(sx, sy);
                                        }
                                    }
                                }
                                var lastIdx = numPoints - 1;
                                if ((lastIdx % stride) !== 0) {
                                    var cacheIdx = lastIdx * 3;
                                    var sx = cache[cacheIdx];
                                    var sy = cache[cacheIdx + 1];
                                    var sz = cache[cacheIdx + 2];
                                    if (sz >= -1.0 && sz <= 1.0) {
                                        if (!started) {
                                            ctx.moveTo(sx, sy);
                                        } else {
                                            ctx.lineTo(sx, sy);
                                        }
                                    }
                                }
                            }
                            ctx.stroke();
                        }
                        ctx.shadowBlur = 0;
                        ctx.globalAlpha = 1.0;
                    }

                    // 2. Рисуем все точки единым путем (один fill)
                    if (points.length > 0) {
                        ctx.beginPath();
                        ctx.globalAlpha = alpha;
                        ctx.shadowColor = glow > 0 ? drawColor : 'transparent';
                        ctx.shadowBlur = glow;
                        ctx.fillStyle = strokeColor;

                        for (var i = 0; i < points.length; i++) {
                            var path = points[i];
                            var isTyped = (path instanceof Float32Array);
                            var numPoints = isTyped ? (path.length / 3) : path.length;
                            if (numPoints === 0) continue;

                            if (this.cameraMoved || !path._screenCache) {
                                this.projectPath(path, isTyped, numPoints);
                            }
                            var cache = path._screenCache;

                            var sx = cache[0];
                            var sy = cache[1];
                            var sz = cache[2];

                            if (sz >= -1.0 && sz <= 1.0) {
                                ctx.moveTo(sx + pointSize, sy);
                                ctx.arc(sx, sy, pointSize, 0, Math.PI * 2);
                            }
                        }
                        ctx.fill();
                        ctx.shadowBlur = 0;
                        ctx.globalAlpha = 1.0;
                    }

                    ctx.restore();
                },

                triggerRender: function () {
                    if (!this.channels || this.channels.size === 0) {
                        this.clear();
                        this.isLoopRunning = false;
                        return;
                    }
                    this.lastChangeTime = Date.now();
                    if (!this.isLoopRunning && this.isRendering) {
                        this.startLoop();
                    }
                },

                setChannel: function (name, data) {
                    this.channels.set(name, data);
                    if (name === 'inspector_hover') {
                        this.dynamicDirty = true;
                    } else {
                        this.staticDirty = true;
                    }
                    this.triggerRender();
                },

                clearChannel: function (name) {
                    if (this.channels.has(name)) {
                        this.channels.delete(name);
                        if (name === 'inspector_hover') {
                            this.dynamicDirty = true;
                        } else {
                            this.staticDirty = true;
                        }
                        this.triggerRender();
                    }
                },

                startRenderLoop: function () {
                    this.isRendering = true;
                    this.triggerRender();
                    
                    // Low-frequency camera checking to catch programmatic movement
                    if (this.cameraInterval) clearInterval(this.cameraInterval);
                    this.cameraInterval = setInterval(() => {
                        if (this.isSuspended) return;
                        if (this.updateMatrix()) {
                            if (this.cameraMoved) {
                                this.triggerRender();
                            }
                        }
                    }, 150);

                    this.bindInteraction();
                },

                /** Interaction listeners that wake the render loop; kept so re-init and destroy can remove them. */
                bindInteraction: function () {
                    this.unbindInteraction();
                    if (!this.canvas3d) return;
                    var target = this.canvas3d;
                    var trigger = () => this.triggerRender();
                    var events = ['mousedown', 'mousemove', 'wheel', 'touchstart', 'touchmove'];
                    events.forEach(function (ev) { target.addEventListener(ev, trigger, { passive: true }); });
                    this._interaction = { target: target, trigger: trigger, events: events };
                },

                unbindInteraction: function () {
                    var it = this._interaction;
                    if (!it) return;
                    it.events.forEach(function (ev) { it.target.removeEventListener(ev, it.trigger); });
                    this._interaction = null;
                },

                startLoop: function () {
                    if (this.isLoopRunning) return;
                    this.isLoopRunning = true;
                    
                    var renderFn = () => {
                        if (!this.isRendering || !this.isLoopRunning) return;
                        
                        var now = Date.now();
                        var idleTime = now - this.lastChangeTime;
                        
                        if (this.isSuspended) {
                            if (!this.wasSuspended) {
                                this.clear();
                                this.wasSuspended = true;
                            }
                        } else {
                            if (this.wasSuspended) {
                                this.staticDirty = true;
                                this.dynamicDirty = true;
                                this.wasSuspended = false;
                            }
                            
                            this.updateMatrix();
                            
                            if (this.cameraMoved) {
                                this.lastChangeTime = now;
                            }
                            
                            if (this.staticDirty) {
                                if (this.ctxStatic) {
                                    this.ctxStatic.clearRect(0, 0, this.width, this.height);
                                    this.channels.forEach((data, name) => {
                                        if (name !== 'inspector_hover' && data.paths) {
                                            this.drawPathsGroup(this.ctxStatic, data.typeKey, data.paths, data.isDimmer, data.quality, data);
                                        }
                                    });
                                }
                                this.staticDirty = false;
                            }
                            
                            if (this.dynamicDirty) {
                                if (this.ctxDynamic) {
                                    this.ctxDynamic.clearRect(0, 0, this.width, this.height);
                                    var hoverData = this.channels.get('inspector_hover');
                                    if (hoverData && hoverData.paths) {
                                        this.drawPathsGroup(this.ctxDynamic, hoverData.typeKey, hoverData.paths, hoverData.isDimmer, hoverData.quality, hoverData);
                                    }
                                }
                                this.dynamicDirty = false;
                            }
                        }
                        
                        // Stop running if idle for more than 2 seconds
                        if (idleTime > 2000) {
                            this.isLoopRunning = false;
                        } else {
                            requestAnimationFrame(renderFn);
                        }
                    };
                    
                    requestAnimationFrame(renderFn);
                }
            };
        },
        postInit: function (Bridge) {
            setTimeout(function () {
                if (Bridge.overlay && typeof Bridge.overlay.init === 'function') {
                    try {
                        Bridge.overlay.init();
                    } catch (e) {
                        console.warn('[pcmc_editor_overlay] Auto-init failed:', e);
                    }
                }
            }, 1000);
        }
    });
})();
