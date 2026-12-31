// PCMC Editor — Executor Module
// Программное выполнение команд с аргументами через Factory interception
// API: Bridge.execWithArgs(ctorName, args) → Promise
//      Bridge.inspectFactory(ctorName) → { factory, props }
(function () {
    var B = window.PCMC_Editor;
    if (!B) { console.error('[pcmc_editor_exec] Bridge not found'); return; }

    B._registerModule('exec', {
        mount: function (Bridge) {

            // ── REGISTRY ↔ CONSTRUCTOR маппинг ──────────────────────────
            // Кеш: строится лениво при первом вызове
            var _ctorCache = null;

            function _getCtorMap() {
                if (_ctorCache) return _ctorCache;
                _ctorCache = {};
                var editor = Bridge._editor;
                if (!editor || !editor.commands) return _ctorCache;
                for (var key in editor.commands) {
                    if (typeof editor.commands[key] === 'function') {
                        _ctorCache[key] = editor.commands[key];
                    }
                }
                return _ctorCache;
            }

            // ── УТИЛИТЫ ────────────────────────────────────────────────

            function _activateViewport(editor) {
                try {
                    var vp = editor._activeViewport || [...editor.viewports][0];
                    editor._activeViewport = vp;
                    editor.signals.viewportActivated.dispatch(vp);
                    return vp;
                } catch (e) { return null; }
            }

            function _findFactory(cmd) {
                if (!cmd.resources) return null;
                for (var i = 0; i < cmd.resources.length; i++) {
                    var r = cmd.resources[i];
                    if (r && r.constructor && r.constructor.name &&
                        r.constructor.name.includes('Factory')) {
                        return r;
                    }
                }
                // Fallback: ищем объект с changed.dispatch (Signal)
                for (var i = 0; i < cmd.resources.length; i++) {
                    var r = cmd.resources[i];
                    if (r && r.changed && typeof r.changed.dispatch === 'function') {
                        return r;
                    }
                }
                return null;
            }

            function _applyArgs(factory, args) {
                if (!factory || !args) return 0;
                var applied = 0;
                for (var key in args) {
                    if (!args.hasOwnProperty(key)) continue;
                    var val = args[key];
                    try {
                        var current = factory[key];

                        // Vector3-like: объект с .set(x,y,z)
                        if (Array.isArray(val) && val.length >= 3 &&
                            current && typeof current === 'object' &&
                            typeof current.set === 'function') {
                            current.set(val[0], val[1], val[2]);
                            applied++;
                        }
                        // Vector3-like: передан как {x,y,z}
                        else if (val && typeof val === 'object' && !Array.isArray(val) &&
                                 'x' in val && 'y' in val && 'z' in val &&
                                 current && typeof current === 'object' &&
                                 typeof current.set === 'function') {
                            current.set(val.x, val.y, val.z);
                            applied++;
                        }
                        // Простые типы: number, boolean, string, enum
                        else if (typeof val === 'number' || typeof val === 'boolean' || typeof val === 'string') {
                            factory[key] = val;
                            applied++;
                        }
                        else {
                            console.warn('[pcmc_exec] Unknown arg type for', key, ':', typeof val, val);
                        }
                    } catch (e) {
                        console.warn('[pcmc_exec] Failed to set', key, ':', e.message);
                    }
                }
                return applied;
            }

            function _commitViaEnter() {
                var canvas = document.querySelector('canvas');
                if (!canvas) return;
                canvas.dispatchEvent(new KeyboardEvent('keydown', {
                    key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true
                }));
            }

            function _cancelViaEscape() {
                var canvas = document.querySelector('canvas');
                if (!canvas) return;
                canvas.dispatchEvent(new KeyboardEvent('keydown', {
                    key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true
                }));
            }

            // ── ОСНОВНОЙ МЕТОД ──────────────────────────────────────────

            /**
             * Выполнить команду с аргументами.
             *
             * @param {string} ctorName — имя конструктора (напр. 'MoveItemCommand', 'FilletShellCommand')
             * @param {Object} [args] — объект с аргументами фабрики:
             *   - number:  factory[key] = value
             *   - boolean: factory[key] = value
             *   - string:  factory[key] = value (mode, operationType)
             *   - Vector3: factory[key].set(x,y,z) — передавать как [x,y,z] или {x,y,z}
             * @param {Object} [opts] — опции:
             *   - delay {number}:  задержка перед commit (мс), по умолчанию 150
             *   - dryRun {boolean}: если true — не коммитить, оставить команду активной (для дебага)
             * @returns {Promise<{ok: boolean, factory: string, applied: number, error?: string}>}
             *
             * Примеры:
             *   await PCMC_Editor.execWithArgs('MoveItemCommand', { move: [1, 0, 0] })
             *   await PCMC_Editor.execWithArgs('FilletShellCommand', { distance: 0.5 })
             *   await PCMC_Editor.execWithArgs('ExtrudeCommand', { distance1: 0.3, distance2: 0 })
             *   await PCMC_Editor.execWithArgs('MirrorCommand', { normal: [0,1,0], shouldCut: true })
             *   await PCMC_Editor.execWithArgs('CornerBoxCommand', { p1: [0,0,0], p2: [1,1,0], width: 1, length: 1 })
             *   await PCMC_Editor.execWithArgs('OffsetFaceCommand', { distance: 0.1 })
             *   await PCMC_Editor.execWithArgs('CurveArrayCommand', { num: 5, twist: 45 })
             */
            Bridge.execWithArgs = function (ctorName, args, opts) {
                var editor = Bridge._editor;
                if (!editor) return Promise.resolve({ ok: false, error: 'no editor' });

                var ctorMap = _getCtorMap();
                var Ctor = ctorMap[ctorName];
                if (!Ctor) return Promise.resolve({ ok: false, error: 'constructor not found: ' + ctorName });

                var delay = (opts && opts.delay !== undefined) ? opts.delay : 150;
                var dryRun = opts && opts.dryRun;

                return new Promise(function (resolve) {
                    try {
                        _activateViewport(editor);

                        var cmd = new Ctor(editor);
                        var factoryResolved = false;
                        var result = { ok: false, factory: null, applied: 0 };

                        // Перехват фабрики через commandStarted
                        var onStarted = function () {
                            setTimeout(function () {
                                var factory = _findFactory(cmd);
                                if (!factory) {
                                    // Immediate-команда без фабрики
                                    result.ok = true;
                                    result.factory = null;
                                    result.applied = 0;
                                    factoryResolved = true;
                                    return;
                                }

                                result.factory = factory.constructor.name;

                                // Применяем аргументы
                                if (args) {
                                    result.applied = _applyArgs(factory, args);
                                    // Уведомляем фабрику об изменениях
                                    if (result.applied > 0 && factory.changed &&
                                        typeof factory.changed.dispatch === 'function') {
                                        factory.changed.dispatch();
                                    }
                                }

                                factoryResolved = true;

                                if (dryRun) {
                                    result.ok = true;
                                    result.dryRun = true;
                                    resolve(result);
                                    return;
                                }

                                // Ждём delay перед commit (даём preview отрисоваться)
                                setTimeout(function () {
                                    _commitViaEnter();
                                }, delay);
                            }, 100);
                        };

                        editor.signals.commandStarted.addOnce(onStarted);

                        // Запускаем команду
                        var execPromise = editor.executor.exec(cmd);

                        execPromise.then(function () {
                            if (!dryRun) {
                                result.ok = true;
                                resolve(result);
                            }
                        }).catch(function (e) {
                            result.error = e.message || String(e);
                            resolve(result);
                        });

                        // Таймаут на случай если команда не стартует (нет нужного выделения)
                        setTimeout(function () {
                            if (!factoryResolved) {
                                editor.signals.commandStarted.remove(onStarted);
                                result.error = 'timeout: command did not start (check selection)';
                                _cancelViaEscape();
                                resolve(result);
                            }
                        }, 5000);

                    } catch (e) {
                        resolve({ ok: false, error: e.message || String(e) });
                    }
                });
            };

            // ── ИНСПЕКЦИЯ ФАБРИКИ ───────────────────────────────────────

            /**
             * Запустить команду в dryRun-режиме и вернуть свойства фабрики.
             * Команда НЕ коммитится — автоматически отменяется.
             *
             * @param {string} ctorName — имя конструктора
             * @returns {Promise<{factory: string, props: Object}>}
             */
            Bridge.inspectFactory = function (ctorName) {
                var editor = Bridge._editor;
                if (!editor) return Promise.resolve({ error: 'no editor' });

                var ctorMap = _getCtorMap();
                var Ctor = ctorMap[ctorName];
                if (!Ctor) return Promise.resolve({ error: 'constructor not found: ' + ctorName });

                return new Promise(function (resolve) {
                    try {
                        _activateViewport(editor);
                        var cmd = new Ctor(editor);

                        var onStarted = function () {
                            setTimeout(function () {
                                var factory = _findFactory(cmd);
                                var info = { factory: null, props: {} };

                                if (factory) {
                                    info.factory = factory.constructor.name;

                                    var keys = new Set();
                                    Object.getOwnPropertyNames(factory).forEach(function (k) { keys.add(k); });
                                    var proto = Object.getPrototypeOf(factory);
                                    if (proto && proto !== Object.prototype) {
                                        Object.getOwnPropertyNames(proto).forEach(function (k) { keys.add(k); });
                                    }

                                    keys.forEach(function (k) {
                                        if (k.startsWith('_') || k === 'constructor' || k === 'changed' ||
                                            k === 'dispose' || k === 'update' || k === 'commit' ||
                                            k === 'cancel' || k === 'calculate' || k === 'originalItem' ||
                                            k === 'db' || k === 'materials' || k === 'resource' ||
                                            k === 'editor') return;
                                        try {
                                            var v = factory[k];
                                            if (typeof v === 'function') return;
                                            var propType = 'unknown';
                                            var propVal = null;
                                            if (typeof v === 'number') {
                                                propType = 'number';
                                                propVal = v;
                                            } else if (typeof v === 'boolean') {
                                                propType = 'boolean';
                                                propVal = v;
                                            } else if (typeof v === 'string') {
                                                propType = 'string';
                                                propVal = v;
                                            } else if (v && typeof v === 'object' &&
                                                     typeof v.x === 'number' && typeof v.y === 'number') {
                                                propType = 'Vector3';
                                                propVal = [+v.x.toFixed(6), +v.y.toFixed(6), +(v.z || 0).toFixed(6)];
                                            }
                                            if (propType !== 'unknown') {
                                                info.props[k] = { type: propType, value: propVal };
                                            }
                                        } catch (e) { }
                                    });

                                    // Автоматический вывод в консоль
                                    var tableData = {};
                                    for (var pk in info.props) {
                                        var p = info.props[pk];
                                        tableData[pk] = {
                                            type: p.type,
                                            value: Array.isArray(p.value) ? '[' + p.value.join(', ') + ']' : p.value
                                        };
                                    }
                                    console.log('%c[inspectFactory] ' + info.factory, 'color:#00ffcc;font-weight:bold');
                                    console.table(tableData);
                                }

                                // Отменяем команду
                                _cancelViaEscape();
                                setTimeout(function () { resolve(info); }, 200);
                            }, 200);
                        };

                        editor.signals.commandStarted.addOnce(onStarted);
                        editor.executor.exec(cmd).catch(function () { });

                        setTimeout(function () {
                            editor.signals.commandStarted.remove(onStarted);
                            _cancelViaEscape();
                            resolve({ error: 'timeout' });
                        }, 5000);

                    } catch (e) {
                        resolve({ error: e.message });
                    }
                });
            };

            // ── СПИСОК ДОСТУПНЫХ КОНСТРУКТОРОВ ──────────────────────────

            /**
             * Получить список всех доступных конструкторов команд.
             * @returns {string[]}
             */
            Bridge.getCommandConstructors = function () {
                return Object.keys(_getCtorMap()).sort();
            };
        }
    });
})();
