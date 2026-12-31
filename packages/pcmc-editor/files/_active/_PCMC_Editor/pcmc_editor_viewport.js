// PCMC Editor — Viewport Module
// Камера, FOV, тени, AO, перспектива, X-Ray, навигация, фокус
(function () {
    var B = window.PCMC_Editor;
    if (!B) { console.error('[pcmc_editor_viewport] Bridge not found'); return; }

    B._registerModule('viewport', {
        mount: function (Bridge) {

            // Внутреннее состояние shadow hijacking
            var _shadowState = {
                coords: null,
                originalSet: null,
                originalCopy: null
            };

            // ── VIEWPORT / CAMERA ────────────────────────────────────────────

            Bridge.getViewport = function () {
                try { return [...Bridge._editor.viewports][0]; } catch (e) { return null; }
            };

            Bridge.saveCameraState = function () {
                try { return Bridge.getViewport().saveToMemento(); } catch (e) { return null; }
            };

            Bridge.restoreCameraState = function (memento) {
                try {
                    var vp = Bridge.getViewport();
                    vp.restoreFromMemento(memento);
                    vp.needsRender = true;
                    return true;
                } catch (e) { return false; }
            };

            Bridge.navigateToOrientation = function (orientation) {
                try { Bridge.getViewport().navigateToOrientation(orientation); return true; } catch (e) { return false; }
            };

            Bridge.focus = function () {
                try { Bridge.getViewport().focus(); return true; } catch (e) { return false; }
            };

            Bridge.getFov = function () {
                try { return Bridge.getViewport().fov; } catch (e) { return null; }
            };

            Bridge.setFov = function (fov) {
                try {
                    var vp = Bridge.getViewport();
                    vp.fov = fov;
                    vp.needsRender = true;
                    return true;
                } catch (e) { return false; }
            };

            Bridge.togglePerspective = function () {
                try { Bridge.getViewport().togglePerspective(); return true; } catch (e) { return false; }
            };

            Bridge.toggleXRay = function () {
                try { Bridge.getViewport().toggleXRay(); return true; } catch (e) { return false; }
            };

            // ── RENDERING / VISUALS ──────────────────────────────────────────

            Bridge.setShadow = function (x, y, z) {
                try {
                    var vp = Bridge.getViewport();
                    var light = vp.composer && vp.composer.shadowLight;
                    if (!light) return false;

                    if (!_shadowState.coords) {
                        _shadowState.coords = { x: light.position.x, y: light.position.y, z: light.position.z };

                        Object.defineProperty(light.position, 'x', {
                            get: function () { return _shadowState.coords.x; },
                            set: function (val) { },
                            configurable: true
                        });
                        Object.defineProperty(light.position, 'y', {
                            get: function () { return _shadowState.coords.y; },
                            set: function (val) { },
                            configurable: true
                        });
                        Object.defineProperty(light.position, 'z', {
                            get: function () { return _shadowState.coords.z; },
                            set: function (val) { },
                            configurable: true
                        });

                        if (!_shadowState.originalSet) {
                            _shadowState.originalSet = light.position.set;
                            _shadowState.originalCopy = light.position.copy;
                        }
                        light.position.set = function () { return this; };
                        light.position.copy = function () { return this; };
                    }

                    _shadowState.coords.x = x;
                    _shadowState.coords.y = y;
                    _shadowState.coords.z = z;

                    if (typeof vp.setNeedsShadowUpdate === 'function') {
                        vp.setNeedsShadowUpdate();
                    }
                    vp.needsRender = true;
                    return true;
                } catch (e) { return false; }
            };

            Bridge.resetShadow = function () {
                try {
                    var vp = Bridge.getViewport();
                    var light = vp.composer && vp.composer.shadowLight;
                    if (!light) return false;

                    if (_shadowState.coords) {
                        delete light.position.x;
                        delete light.position.y;
                        delete light.position.z;

                        if (_shadowState.originalSet) {
                            light.position.set = _shadowState.originalSet;
                            light.position.copy = _shadowState.originalCopy;
                        }

                        _shadowState.coords = null;
                        _shadowState.originalSet = null;
                        _shadowState.originalCopy = null;
                    }

                    if (typeof vp.setNeedsShadowUpdate === 'function') {
                        vp.setNeedsShadowUpdate();
                    }
                    vp.needsRender = true;
                    return true;
                } catch (e) { return false; }
            };

            Bridge.setAO = function (intensity, radius) {
                try {
                    var vp = Bridge.getViewport();
                    var aoPass = null;
                    if (vp.composer && vp.composer.composer && vp.composer.composer.passes) {
                        vp.composer.composer.passes.forEach(function (p) {
                            var className = p.constructor.name;
                            if (className.includes('AO') || className.includes('AmbientOcclusion')) {
                                aoPass = p;
                            }
                        });
                    }
                    if (!aoPass) return false;

                    if (aoPass.configuration) {
                        if (intensity !== undefined) aoPass.configuration.intensity = intensity;
                        if (radius !== undefined) aoPass.configuration.aoRadius = radius;
                    } else {
                        if (intensity !== undefined) aoPass.intensity = intensity;
                        if (radius !== undefined) aoPass.aoRadius = radius;
                    }
                    vp.needsRender = true;
                    return true;
                } catch (e) { return false; }
            };
        }
    });
})();
