// PCMC Editor — Native Three.js Bridge
// Универсальный мост для бесшовного рендеринга Three.js объектов
// прямо внутри нативного WebGL конвейера Plasticity (Pass [2] Pre-Render Hook)
//
// Возможности:
// 1. Аппаратный Z-буфер (взаимное перекрытие B-Rep телами с 60 FPS)
// 2. Корректный порядок: Hover-подсветка (#facc15), X-Ray ребра (#a2a2a2) и Gizmo рисуются поверх
// 3. Менеджер каналов (Channel Manager): изолированные группы для любых модов
// 4. Динамический захват активного маткапа сцены из VRAM (Zero-Copy)

(function () {
    'use strict';

    var B = window.PCMC_Editor;
    if (!B) {
        console.error('[pcmc_editor_native_threejs] Bridge (PCMC_Editor) не найден!');
        return;
    }

    B._registerModule('nativeThree', {
        mount: function (Bridge) {

            var _rootScene = null;
            var _renderCam = null;
            var _channels = new Map(); // name -> THREE.Group
            var _isHooked = false;
            var _activeMatcap = null;
            var _activeMaterial = null;
            var _matcapListeners = new Set();
            var _pass2Ref = null;
            var _hiddenFaceVersionIds = new Set();
            var _pendingRestoreVersionIds = new Set();
            var _hiddenFaceSources = new Map(); // versionId -> Set<string>
            var _suppressNegativeTempFaces = false;
            // Restoring counters walks the whole scene; with nothing suppressed it is wasted work every frame.
            var _hasSuppressedNegatives = false;
            var _preRenderCallbacks = [];

            /**
             * True for the material Plasticity uses to draw faces. Shader modes such as faceDirection are
             * ShaderMaterial, so a type filter alone (matcap/standard) misses them and the active material
             * stays stuck on the previous matcap (AdvancedShader then hides its controls).
             */
            function _isNativeFaceMaterial(obj, m) {
                if (!m) return false;
                if (obj && obj.constructor && obj.constructor.name === 'FaceBatch_BatchedMesh') return true;
                return !!(m.matcap || m.isMeshMatcapMaterial || m.isMeshStandardMaterial ||
                    m.isMeshPhysicalMaterial || m.name === 'faceDirection');
            }

            function _scanSceneForMaterial(scene) {
                if (!scene || typeof scene.traverse !== 'function') return null;
                var foundMat = null;
                scene.traverse(function (obj) {
                    if (foundMat) return;
                    if (obj.isMesh && obj.material) {
                        foundMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
                    }
                });
                if (foundMat) {
                    _activeMaterial = foundMat;
                    _activeMatcap = foundMat.matcap || null;
                }
                return foundMat;
            }

            function _detectMatcapFromScenes() {
                if (_activeMaterial) return _activeMatcap;
                var vp = Bridge.getViewport ? Bridge.getViewport() : null;
                var scenes = [
                    _pass2Ref?.scene,
                    vp?.scene,
                    window.__editor?.scene,
                    window.__editor?.viewports?.[0]?.scene
                ];
                for (var i = 0; i < scenes.length; i++) {
                    var s = scenes[i];
                    if (s && typeof s.traverse === 'function') {
                        var res = _scanSceneForMaterial(s);
                        if (res) return _activeMatcap;
                    }
                }
                return null;
            }

            // ── THREE.JS ИНИЦИАЛИЗАЦИЯ И ПАТЧИ ──────────────────────────────

            function _ensureThree(customTHREE) {
                var T = customTHREE || window.THREE;
                if (!T) return null;

                // Патчим прототип Material, чтобы WebGLRenderer Plasticity не падал на onBeforeRender
                if (T.Material && T.Material.prototype) {
                    if (!T.Material.prototype.onBeforeRender) {
                        T.Material.prototype.onBeforeRender = function () {};
                    }
                    if (!T.Material.prototype.onAfterRender) {
                        T.Material.prototype.onAfterRender = function () {};
                    }
                }

                if (!_rootScene) {
                    _rootScene = new T.Scene();
                    _rootScene.name = 'PCMC_NativeThree_Root';
                    _rootScene.environmentRotation = new T.Euler();
                }

                if (!_renderCam) {
                    _renderCam = new T.PerspectiveCamera(45, 1, 0.01, 2000);
                    _renderCam.matrixAutoUpdate = false;
                    _renderCam.layers.enableAll();
                }

                return T;
            }

            // ── СИНХРОНИЗАЦИЯ КАМЕРЫ (ZERO-ALLOCATION) ─────────────────────

            function _syncCamera(srcCam) {
                if (!srcCam || !_renderCam) return;
                if (srcCam.matrixWorld) _renderCam.matrixWorld.copy(srcCam.matrixWorld);
                if (srcCam.matrixWorldInverse) _renderCam.matrixWorldInverse.copy(srcCam.matrixWorldInverse);
                if (srcCam.projectionMatrix) _renderCam.projectionMatrix.copy(srcCam.projectionMatrix);
                if (srcCam.position) _renderCam.position.copy(srcCam.position);
            }

            // ── ПРОВЕРКА АКТИВНОСТИ КАНАЛОВ ────────────────────────────────

            function _hasVisibleContent() {
                if (!_rootScene || _channels.size === 0) return false;
                var hasVisible = false;
                _channels.forEach(function (grp) {
                    if (grp.visible && grp.children.length > 0) {
                        hasVisible = true;
                    }
                });
                return hasVisible;
            }

            function _isPostChannel(obj) {
                var node = obj;
                while (node && node !== _rootScene) {
                    if (node.userData && node.userData.pcmcPhase === 'post') return true;
                    node = node.parent;
                }
                return false;
            }

            function _isPostObject(obj) {
                if (_isPostChannel(obj)) return true;
                if (!obj.isMesh) return false;
                var m = Array.isArray(obj.material) ? obj.material[0] : obj.material;
                return !!(m && m.transparent && m.opacity < 0.999);
            }

            function _hasVisiblePost(scene) {
                var has = false;
                if (!scene) return false;
                scene.traverse(function (o) {
                    if (has) return;
                    if ((o.isMesh || o.isLine || o.isPoints) && o.visible && o.material && _isPostObject(o)) has = true;
                });
                return has;
            }

            function _filterPhaseVisibility(scene, postOnly) {
                var saved = new Map();
                if (!scene) return function () {};
                scene.traverse(function (o) {
                    if ((o.isMesh || o.isLine || o.isPoints) && o.material) {
                        var isPost = _isPostObject(o);
                        saved.set(o, o.visible);
                        if (postOnly && !isPost) o.visible = false;
                        else if (!postOnly && isPost) o.visible = false;
                    }
                });
                return function restore() {
                    saved.forEach(function (vis, obj) { obj.visible = vis; });
                };
            }

            // ── PRE-RENDER HOOK В PASS [2] ─────────────────────────────────

            function _installHook() {
                if (_isHooked) return true;

                var vp = Bridge.getViewport ? Bridge.getViewport() : null;
                var composer = vp?.composer?.composer;
                var pass2 = composer?.passes?.[2];

                if (!pass2) return false;

                _pass2Ref = pass2;
                _detectMatcapFromScenes();

                if (!pass2.__origRender) {
                    pass2.__origRender = pass2.render;
                }

                pass2.render = function (rnd, writeBuffer, readBuffer, deltaTime, maskActive) {
                    var T = _ensureThree();

                    // Pre-render callbacks (Zero-allocation live updates)
                    for (var pci = 0; pci < _preRenderCallbacks.length; pci++) {
                        try { _preRenderCallbacks[pci](T, pass2); } catch (e) {}
                    }

                    // 1. Автоматический перехват живого материала/маткапа из VRAM нативного FaceBatch
                    var sceneToScan = pass2.scene;
                    if (!sceneToScan || sceneToScan.children.length === 0) {
                        var vp = Bridge.getViewport ? Bridge.getViewport() : null;
                        sceneToScan = vp?.scene || sceneToScan;
                    }
                    if (sceneToScan) {
                        var nativeMat = null;
                        sceneToScan.traverse(function (obj) {
                            if (!nativeMat && obj.isMesh && obj.material) {
                                var m = Array.isArray(obj.material) ? obj.material[0] : obj.material;
                                if (_isNativeFaceMaterial(obj, m)) nativeMat = m;
                            }
                        });

                        if (nativeMat && (nativeMat !== _activeMaterial || (nativeMat.matcap && nativeMat.matcap !== _activeMatcap))) {
                            _activeMaterial = nativeMat;
                            _activeMatcap = nativeMat.matcap || null;
                            _matcapListeners.forEach(function (listener) {
                                try { listener(_activeMatcap, _activeMaterial); } catch (e) {
                                    console.warn('[PCMC] [NativeThree] Ошибка в material listener:', e);
                                }
                            });
                        }

                        // Синхронизация HDRI окружения и вращения из нативной сцены
                        var env = pass2.scene.environment;
                        var rot = pass2.scene.environmentRotation;
                        if (_rootScene) {
                            if (env && _rootScene.environment !== env) {
                                _rootScene.environment = env;
                            }
                            if (rot) {
                                if (!_rootScene.environmentRotation) _rootScene.environmentRotation = new T.Euler();
                                _rootScene.environmentRotation.copy(rot);
                            }
                        }

                        // 2. Восстановление граней для тел, вышедших из скрытого режима
                        if (_pendingRestoreVersionIds.size > 0) {
                            pass2.scene.traverse(function (o) {
                                if (o.constructor?.name === 'FaceBatch_BatchedMesh' && o.job?.versionId2allocation) {
                                    _pendingRestoreVersionIds.forEach(function (vId) {
                                        var alloc = o.job.versionId2allocation.get(vId) ||
                                                    (!isNaN(Number(vId)) ? o.job.versionId2allocation.get(Number(vId)) : null) ||
                                                    o.job.versionId2allocation.get(String(vId));
                                        if (alloc && alloc.userData_origCount !== undefined) {
                                            alloc.indexCount = alloc.userData_origCount;
                                            if (o._multiDrawCounts && alloc.index !== undefined) {
                                                o._multiDrawCounts[alloc.index] = alloc.userData_origCount;
                                            }
                                            delete alloc.userData_origCount;
                                        }
                                    });
                                }
                            });
                            _pendingRestoreVersionIds.clear();
                        }

                        // 3. Локальное скрытие граней конкретных тел через MultiDraw
                        if (_hiddenFaceVersionIds.size > 0) {
                            pass2.scene.traverse(function (o) {
                                if (o.constructor?.name === 'FaceBatch_BatchedMesh' && o.job?.versionId2allocation) {
                                    _hiddenFaceVersionIds.forEach(function (vId) {
                                        var alloc = o.job.versionId2allocation.get(vId) ||
                                                    (!isNaN(Number(vId)) ? o.job.versionId2allocation.get(Number(vId)) : null) ||
                                                    o.job.versionId2allocation.get(String(vId));
                                        if (alloc) {
                                            if (alloc.userData_origCount === undefined && alloc.indexCount > 0) {
                                                alloc.userData_origCount = alloc.indexCount;
                                            }
                                            alloc.indexCount = 0;
                                            if (o._multiDrawCounts && alloc.index !== undefined) {
                                                o._multiDrawCounts[alloc.index] = 0;
                                            }
                                        }
                                    });
                                }
                            });
                        }

                        // 3.1. Локальное скрытие временных отрицательных слотов (vId < 0) при жестких трансформациях
                        if (_suppressNegativeTempFaces) {
                            _hasSuppressedNegatives = true;
                            pass2.scene.traverse(function (o) {
                                if (o.constructor?.name === 'FaceBatch_BatchedMesh' && o.job?.versionId2allocation) {
                                    o.job.versionId2allocation.forEach(function (alloc, vKey) {
                                        if (Number(vKey) < 0 && alloc) {
                                            if (alloc.userData_origCount === undefined && alloc.indexCount > 0) {
                                                alloc.userData_origCount = alloc.indexCount;
                                            }
                                            alloc.indexCount = 0;
                                            if (o._multiDrawCounts && alloc.index !== undefined) {
                                                o._multiDrawCounts[alloc.index] = 0;
                                            }
                                        }
                                    });
                                }
                            });
                        } else if (_hasSuppressedNegatives) {
                            _hasSuppressedNegatives = false;
                            pass2.scene.traverse(function (o) {
                                if (o.constructor?.name === 'FaceBatch_BatchedMesh' && o.job?.versionId2allocation) {
                                    o.job.versionId2allocation.forEach(function (alloc, vKey) {
                                        if (Number(vKey) < 0 && alloc && alloc.userData_origCount !== undefined) {
                                            alloc.indexCount = alloc.userData_origCount;
                                            if (o._multiDrawCounts && alloc.index !== undefined) {
                                                o._multiDrawCounts[alloc.index] = alloc.userData_origCount;
                                            }
                                            delete alloc.userData_origCount;
                                        }
                                    });
                                }
                            });
                        }
                    }

                    // 4. Синхронизация видимости и изоляции для всех каналов и модификаторов
                    if (_rootScene) {
                        _rootScene.traverse(function (child) {
                            var k = child.userData && child.userData.dbKey;
                            if (k !== undefined && k !== null) {
                                var isVis = Bridge.isBodyVisible ? Bridge.isBodyVisible(k) : true;
                                if (!isVis) {
                                    if (!child._isoHidden) {
                                        child._isoSavedVisible = child.visible;
                                        child.visible = false;
                                        child._isoHidden = true;
                                    }
                                } else if (child._isoHidden) {
                                    child.visible = (child._isoSavedVisible !== undefined) ? child._isoSavedVisible : true;
                                    child._isoHidden = false;
                                }
                            }
                        });
                    }

                    // 5. Раздельный Pre/Post-Render для каналов
                    var shouldRender = T && _hasVisibleContent();

                    if (shouldRender) {
                        var hasPost = _hasVisiblePost(_rootScene);
                        var hasPre = true;

                        // Гарантируем, что меши в каналах синхронизируют маткап или HDRI envMap
                        if (_rootScene) {
                            _rootScene.traverse(function (child) {
                                if (child.isMesh && child.material) {
                                    if (child.material.isMeshMatcapMaterial && _activeMatcap && !child.material.matcap) {
                                        child.material.matcap = _activeMatcap;
                                        child.material.needsUpdate = true;
                                    } else if (child.material.isMeshPhysicalMaterial || child.material.isMeshStandardMaterial) {
                                        if (pass2.scene?.environment && child.material.envMap !== pass2.scene.environment) {
                                            child.material.envMap = pass2.scene.environment;
                                            child.material.needsUpdate = true;
                                        }
                                        if (pass2.scene?.environmentRotation) {
                                            if (!child.material.envMapRotation) child.material.envMapRotation = new T.Euler();
                                            child.material.envMapRotation.copy(pass2.scene.environmentRotation);
                                        }
                                    }
                                }
                            });
                        }

                        var prevAutoClear = rnd.autoClear;
                        rnd.autoClear = false;

                        // 1. Pre-Render Hook: Opaque / pre-phase геометрия пишет глубину в Z-буфер ДО нативной сцены
                        if (hasPre) {
                            var restorePre = hasPost ? _filterPhaseVisibility(_rootScene, false) : null;
                            try {
                                _syncCamera(pass2.camera || vp.camera);
                                rnd.render(_rootScene, _renderCam);
                            } catch (renderErr) {
                                console.error('[PCMC] [NativeThree] Ошибка рендера в Pre-Render Hook:', renderErr);
                            } finally {
                                if (restorePre) restorePre();
                            }
                        }

                        // Запрещаем Pass [2] очищать только что нарисованную геометрию
                        var prevClear = pass2.clear;
                        var prevClearDepth = pass2.clearDepth;
                        var prevClearColor = pass2.clearColor;

                        pass2.clear = false;
                        pass2.clearDepth = false;
                        pass2.clearColor = false;

                        try {
                            // Запуск нативного рендера Plasticity:
                            // Грани B-Rep проходят Z-тест, а рёбра, Hover и X-Ray рисуются ПОВЕРХ граней!
                            pass2.__origRender.apply(this, arguments);
                        } finally {
                            pass2.clear = prevClear;
                            pass2.clearDepth = prevClearDepth;
                            pass2.clearColor = prevClearColor;
                        }

                        // 2. Post-Render Hook: post-phase каналы и прозрачная геометрия рендерятся ПОСЛЕ нативной сцены
                        // Теперь Z-буфер содержит глубины всех нативных тел Plasticity.
                        if (hasPost) {
                            var restorePost = _filterPhaseVisibility(_rootScene, true);
                            try {
                                _syncCamera(pass2.camera || vp.camera);
                                rnd.render(_rootScene, _renderCam);
                            } catch (renderErr) {
                                console.error('[PCMC] [NativeThree] Ошибка рендера в Post-Render Hook:', renderErr);
                            } finally {
                                if (restorePost) restorePost();
                            }
                        }

                        rnd.autoClear = prevAutoClear;
                    } else {
                        // Обычный нативный проход без сторонней геометрии
                        pass2.__origRender.apply(this, arguments);
                    }
                };

                _isHooked = true;

                // Немедленная перерисовка оверлеев при переключении видимости слоев/тел (глаз, солнышко)
                try {
                    var ed = Bridge._editor || window.__editor;
                    if (ed && ed.signals && ed.signals.visibleLayersChanged && !ed.signals.visibleLayersChanged.__pcmcNativeThreeHooked) {
                        ed.signals.visibleLayersChanged.add(function () {
                            Bridge.nativeThree?.requestRender?.();
                        });
                        ed.signals.visibleLayersChanged.__pcmcNativeThreeHooked = true;
                    }
                } catch (e) {}

                console.log('[PCMC] [NativeThree] Pre-Render Hook успешно установлен в Pass [2].');
                return true;
            }

            function _uninstallHook() {
                if (!_isHooked || !_pass2Ref) return;
                if (_pass2Ref.__origRender) {
                    _pass2Ref.render = _pass2Ref.__origRender;
                    delete _pass2Ref.__origRender;
                }
                _isHooked = false;
                _pass2Ref = null;
                console.log('[PCMC] [NativeThree] Hook снят.');
            }

            // ── PUBLIC API ──────────────────────────────────────────────────

            Bridge.nativeThree = {
                // Инициализация Three.js и хука
                init: function (THREE) {
                    _ensureThree(THREE);
                    return _installHook();
                },

                // ── Управление каналами ─────────────────────────────────────

                createChannel: function (name, customTHREE, options) {
                    var T = _ensureThree(customTHREE);
                    if (!T) {
                        console.warn('[PCMC] [NativeThree] THREE не доступен для createChannel(' + name + ')');
                        return null;
                    }

                    _ensureHook();

                    var hasExplicitPhase = options && (options.phase === 'post' || options.phase === 'pre');
                    if (_channels.has(name)) {
                        var existing = _channels.get(name);
                        if (hasExplicitPhase) existing.userData.pcmcPhase = options.phase;
                        return existing;
                    }

                    var group = new T.Group();
                    group.name = 'PCMC_Channel_' + name;
                    group.userData.pcmcPhase = hasExplicitPhase ? options.phase : 'pre';
                    _rootScene.add(group);
                    _channels.set(name, group);
                    return group;
                },

                getChannel: function (name) {
                    _ensureHook();
                    return _channels.get(name) || null;
                },

                setChannelVisible: function (name, visible) {
                    var grp = _channels.get(name);
                    if (grp) {
                        grp.visible = !!visible;
                        this.requestRender();
                    }
                },

                clearChannel: function (name) {
                    var grp = _channels.get(name);
                    if (!grp) return;

                    while (grp.children.length > 0) {
                        var child = grp.children[0];
                        grp.remove(child);
                        if (child.geometry && typeof child.geometry.dispose === 'function') {
                            child.geometry.dispose();
                        }
                        if (child.material) {
                            if (Array.isArray(child.material)) {
                                child.material.forEach(function (m) { m.dispose && m.dispose(); });
                            } else if (typeof child.material.dispose === 'function') {
                                child.material.dispose();
                            }
                        }
                    }
                    this.requestRender();
                },

                removeChannel: function (name) {
                    this.clearChannel(name);
                    var grp = _channels.get(name);
                    if (grp && grp.parent) {
                        grp.parent.remove(grp);
                    }
                    _channels.delete(name);
                    this.requestRender();
                },

                // ── Работа с Маткапами и шейдерами ──────────────────────────

                getActiveMatcap: function () {
                    return _activeMatcap || _detectMatcapFromScenes();
                },

                getActiveMaterial: function () {
                    if (!_activeMaterial) _detectMatcapFromScenes();
                    return _activeMaterial;
                },

                getActiveEnvironment: function () {
                    return _pass2Ref?.scene?.environment || null;
                },

                getActiveEnvironmentRotation: function () {
                    return _pass2Ref?.scene?.environmentRotation || null;
                },

                onMatcapChanged: function (callback) {
                    if (typeof callback !== 'function') return function () {};
                    _matcapListeners.add(callback);
                    var matcap = _activeMatcap || _detectMatcapFromScenes();
                    if (matcap || _activeMaterial) {
                        try { callback(matcap, _activeMaterial); } catch (e) {}
                    }
                    return function () {
                        _matcapListeners.delete(callback);
                    };
                },

                // ── Выборочное скрытие B-Rep граней для тел (MultiDraw) ────

                hideBodyFaces: function (versionId, source) {
                    if (versionId === undefined || versionId === null) return;
                    var MSM = window.PCMC_Outliner?.ModifierStackManager || window.__PCMC_Outliner?.ModifierStackManager;
                    if (MSM?.isGlobalPaused && (source === 'wireframe' || source === 'subd')) {
                        return;
                    }
                    _ensureHook();
                    var src = source || 'default';
                    var srcSet = _hiddenFaceSources.get(versionId);
                    if (!srcSet) {
                        srcSet = new Set();
                        _hiddenFaceSources.set(versionId, srcSet);
                    }
                    srcSet.add(src);
                    _hiddenFaceVersionIds.add(versionId);
                    _pendingRestoreVersionIds.delete(versionId);
                    this.requestRender();
                },

                showBodyFaces: function (versionId, source) {
                    if (versionId === undefined || versionId === null) return;
                    var src = source || 'default';
                    var srcSet = _hiddenFaceSources.get(versionId);
                    if (srcSet) {
                        srcSet.delete(src);
                        if (srcSet.size > 0) {
                            // Другой источник всё еще требует скрытия граней
                            return;
                        }
                        _hiddenFaceSources.delete(versionId);
                    }
                    _hiddenFaceVersionIds.delete(versionId);
                    _pendingRestoreVersionIds.add(versionId);
                    this.requestRender();
                },

                isBodyFacesHidden: function (versionId, source) {
                    if (versionId === undefined || versionId === null) return false;
                    if (source) {
                        var srcSet = _hiddenFaceSources.get(versionId);
                        return !!(srcSet && srcSet.has(source));
                    }
                    return _hiddenFaceVersionIds.has(versionId);
                },

                clearHiddenBodyFaces: function () {
                    _hiddenFaceSources.clear();
                    _hiddenFaceVersionIds.forEach(function (vId) {
                        _pendingRestoreVersionIds.add(vId);
                    });
                    _hiddenFaceVersionIds.clear();
                    this.requestRender();
                },

                setSuppressNegativeTempFaces: function (flag) {
                    _suppressNegativeTempFaces = !!flag;
                },

                isSuppressingNegativeTempFaces: function () {
                    return _suppressNegativeTempFaces;
                },

                onBeforePreRender: function (fn) {
                    if (typeof fn === 'function' && !_preRenderCallbacks.includes(fn)) {
                        _preRenderCallbacks.push(fn);
                    }
                },

                offBeforePreRender: function (fn) {
                    var idx = _preRenderCallbacks.indexOf(fn);
                    if (idx !== -1) _preRenderCallbacks.splice(idx, 1);
                },

                // ── Вспомогательные методы ──────────────────────────────────

                ensureHook: function () {
                    return _ensureHook();
                },

                requestRender: function () {
                    _ensureHook();
                    var vp = Bridge.getViewport ? Bridge.getViewport() : null;
                    if (vp) {
                        vp.needsRender = true;
                        vp.dirty = true;
                        if (typeof vp.invalidate === 'function') vp.invalidate();
                        if (typeof vp.render === 'function') vp.render();
                    }
                    var ed = Bridge._editor || window.__editor;
                    if (ed?.viewports) {
                        ed.viewports.forEach(function (v) {
                            v.needsRender = true;
                            v.dirty = true;
                            if (typeof v.invalidate === 'function') v.invalidate();
                            if (typeof v.render === 'function') v.render();
                        });
                    }
                    if (ed?.signals?.invalidate?.dispatch) {
                        try { ed.signals.invalidate.dispatch(); } catch (e) {}
                    }
                    try {
                        var c = document.querySelector('canvas');
                        if (c) {
                            var r = c.getBoundingClientRect();
                            c.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
                        }
                    } catch (e) {}
                },

                getRootScene: function () {
                    return _rootScene;
                },

                getCamera: function () {
                    return _renderCam;
                },

                isHooked: function () {
                    return _isHooked;
                },

                destroy: function () {
                    if (_hiddenFaceVersionIds.size > 0 && _pass2Ref?.scene) {
                        _pass2Ref.scene.traverse(function (o) {
                            if (o.constructor?.name === 'FaceBatch_BatchedMesh' && o.job?.versionId2allocation) {
                                _hiddenFaceVersionIds.forEach(function (vId) {
                                    var alloc = o.job.versionId2allocation.get(vId) ||
                                                (!isNaN(Number(vId)) ? o.job.versionId2allocation.get(Number(vId)) : null) ||
                                                o.job.versionId2allocation.get(String(vId));
                                    if (alloc && alloc.userData_origCount !== undefined) {
                                        alloc.indexCount = alloc.userData_origCount;
                                        if (o._multiDrawCounts && alloc.index !== undefined) {
                                            o._multiDrawCounts[alloc.index] = alloc.userData_origCount;
                                        }
                                        delete alloc.userData_origCount;
                                    }
                                });
                            }
                        });
                        _hiddenFaceVersionIds.clear();
                        _pendingRestoreVersionIds.clear();
                    }
                    _uninstallHook();
                    _channels.forEach(function (grp, name) {
                        Bridge.nativeThree.clearChannel(name);
                    });
                    _channels.clear();
                    _matcapListeners.clear();
                }
            };

            function _ensureHook() {
                if (!_isHooked) {
                    _installHook();
                }
            }
        },

        postInit: function (Bridge) {
            // Пробуем установить хук при готовности editor
            setTimeout(function () {
                if (Bridge.nativeThree) {
                    Bridge.nativeThree.init(window.THREE);
                }
            }, 500);
        }
    });
})();

