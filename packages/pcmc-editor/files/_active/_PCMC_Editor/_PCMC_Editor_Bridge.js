// _PCMC_Editor_Bridge.js — v4.1 (Modular Architecture), PCMC Editor 2.2.4
// Оркестратор: findEditor, init, геттеры, _registerModule, автостарт
//
// Модули подключаются через mount() паттерн:
//   window.PCMC_Editor._registerModule('name', { mount(Bridge) { ... } })
//
// Порядок загрузки:
//   [PRIORITY]  _PCMC_Editor_Bridge.js  → публикует window.PCMC_Editor (скелет)
//   [PRIORITY]  _pcmc_editor_utils.js   → регистрирует utils
//   [NORMAL]    pcmc_editor_*.js        → регистрируют остальные модули через mount()
//   [t=1500ms]  Bridge.init()           → findEditor, postInit всех модулей
//   Модуль, зарегистрированный после init(), получает postInit сразу. Готовность: Bridge.ready / событие pcmc:editor-ready
//
// Карта id префиксов:
//   4: Solid    5: Sheet    6: Shell
//   2: Face     3: Region
//   0: Edge     7: Segment
//   8: CurveVertex
//   9: CurveCV  10: ShellCV
//   11: unknown (empty/measurement?)
//
// selection.mode цифры (UI фильтры):
//   [4,5,6]        — тела (Solid/Sheet/Shell)
//   [2,3]          — грани
//   [0,7]          — кривые + рёбра (UI не различает)
//   [8,9,10]       — точки + CV
//   [0,2,3,4,5,6,7,8,9,10,11] — всё
//
// Geometry access chain:
//   sel.solids[0].userData.versionId          → числовой PK id
//   sel.solids[0]._lods[0]                    → ShellLevel {edges: ShellEdgeGroup, faces, cvs}
//   db.lookupItemById(versionId)              → {view: Solid|Sheet, model: SolidBody|SheetBody, cvs}
//     model proto (130 методов)               → полный PK API
//   db.lookupItemById — правильный путь (db.lookup НЕ работает с versionId)
//

(function () {
    if (window.PCMC_Editor && window.PCMC_Editor._editor && !window.__pcmc_force_reload) {
        console.log('[PCMC_Bridge] Bridge уже загружен. Для принудительного обновления: window.__pcmc_force_reload = true');
        return;
    }

    function isEditor(obj) {
        return obj && typeof obj === 'object' &&
            obj.db && obj.scene && obj.selection &&
            obj.signals && obj.executor && obj.history && obj.document;
    }

    function findEditor() {
        // Путь 1: Прямой — DIV.__k.__k[0].__k[0].__c.props.value (подтверждён)
        try {
            var divs = document.querySelectorAll('div');
            for (var i = 0; i < divs.length; i++) {
                var el = divs[i];
                try {
                    var v = el.__k.__k[0].__k[0].__c.props.value;
                    if (isEditor(v)) return v;
                } catch (e) { }
                try {
                    var k = el.__k;
                    if (!k) continue;
                    var kk = k.__k || k.ch;
                    if (!kk || !Array.isArray(kk)) continue;
                    for (var a = 0; a < Math.min(kk.length, 5); a++) {
                        var node_a = kk[a];
                        if (!node_a) continue;
                        var kk2 = node_a.__k || node_a.ch;
                        if (!kk2 || !Array.isArray(kk2)) continue;
                        for (var b = 0; b < Math.min(kk2.length, 5); b++) {
                            try {
                                var node_b = kk2[b];
                                if (!node_b || !node_b.__c) continue;
                                var pv = node_b.__c.props && node_b.__c.props.value;
                                if (isEditor(pv)) return pv;
                            } catch (e) { }
                        }
                    }
                } catch (e) { }
            }
        } catch (e) { }

        // Путь 2: Полный обход vnode — fallback
        var found = null;
        var visited = new WeakSet();

        function checkObj(obj) {
            if (!obj || typeof obj !== 'object' || visited.has(obj)) return false;
            visited.add(obj);
            if (isEditor(obj)) { found = obj; return true; }
            return false;
        }

        function walkVNode(vnode, depth) {
            if (!vnode || depth > 60 || typeof vnode !== 'object') return;
            if (visited.has(vnode)) return;
            visited.add(vnode);
            if (found) return;

            try {
                if (vnode.__c) {
                    var inst = vnode.__c;
                    if (inst.props) {
                        if (checkObj(inst.props.value)) return;
                        if (checkObj(inst.props.editor)) return;
                        if (checkObj(inst.props)) return;
                    }
                    if (checkObj(inst.context)) return;
                    if (checkObj(inst.state)) return;
                    try {
                        if (inst.__H && inst.__H.__) {
                            inst.__H.__.forEach(function (h) {
                                if (found || !h) return;
                                checkObj(h.__);
                                checkObj(h.value);
                                checkObj(h.s);
                            });
                        }
                    } catch (e) { }
                }
            } catch (e) { }

            try { if (vnode.__k) { if (Array.isArray(vnode.__k)) vnode.__k.forEach(function (c) { if (!found) walkVNode(c, depth + 1); }); else walkVNode(vnode.__k, depth + 1); } } catch (e) { }
            try { if (vnode.ch) { if (Array.isArray(vnode.ch)) vnode.ch.forEach(function (c) { if (!found) walkVNode(c, depth + 1); }); else walkVNode(vnode.ch, depth + 1); } } catch (e) { }
            try { if (vnode.__c && vnode.__c.__v) walkVNode(vnode.__c.__v, depth + 1); } catch (e) { }
        }

        document.querySelectorAll('*').forEach(function (el) {
            if (found) return;
            try { if (el.__k) walkVNode(el.__k, 0); } catch (e) { }
        });

        return found;
    }

    var INIT_FIRST_RETRY_MS = 2000;
    var INIT_MAX_RETRY_MS = 30000;

    /** Runs a module hook; one broken module must not stop the others or the bridge init. */
    function runHook(name, mod, hook, bridge) {
        if (!mod || typeof mod[hook] !== 'function') return;
        try {
            mod[hook](bridge);
        } catch (e) {
            console.error('[PCMC_Bridge] Module "' + name + '" ' + hook + ' failed:', e);
        }
    }

    /** Captures the ClickChangeSelectionCommand constructor once per executor instance. */
    function patchExecutor(bridge) {
        var executor = bridge._editor.executor;
        // The flag lives on the executor: a reloaded Bridge object would otherwise wrap exec a second time.
        if (!executor || executor.__pcmcExecPatched) {
            bridge._executorPatched = !!(executor && executor.__pcmcExecPatched);
            return;
        }
        var origExec = executor.exec;
        executor.exec = function (cmd, ...args) {
            if (cmd && cmd.constructor && cmd.constructor.name === 'ClickChangeSelectionCommand') {
                bridge._ClickChangeSelectionCommand = cmd.constructor;
                window.dispatchEvent(new CustomEvent('pcmc-click-command-captured', { detail: { command: cmd.constructor } }));
            }
            return origExec.apply(this, [cmd, ...args]);
        };
        executor.__pcmcExecPatched = true;
        bridge._executorPatched = true;
    }

    var Bridge = {
        version: '2.2.4',
        ready: false,
        _editor: null,
        _isBeta: null,
        _executorPatched: false,
        _ClickChangeSelectionCommand: null,
        _modules: {},
        _postInitDone: {},
        _initAttempts: 0,

        // ── MODULE REGISTRATION ──────────────────────────────────────────

        /**
         * Registers a module: mount() runs now, postInit() runs once the editor is found.
         * Modules from the second injector wave can register after init(), so postInit runs immediately then.
         * @param {string} name
         * @param {object} mod
         */
        _registerModule: function (name, mod) {
            this._modules[name] = mod;
            runHook(name, mod, 'mount', this);
            if (this._editor) this._runPostInit(name);
        },

        _runPostInit: function (name) {
            if (this._postInitDone[name]) return;
            this._postInitDone[name] = true;
            runHook(name, this._modules[name], 'postInit', this);
        },

        // ── INIT ─────────────────────────────────────────────────────────

        /**
         * Finds the editor and finishes module setup. Retries with backoff while the editor is absent
         * (start screen, licence window), because each attempt walks the whole DOM.
         * @returns {boolean}
         */
        init: function () {
            if (this.ready) return true;
            this._editor = findEditor();
            if (!this._editor) {
                var delay = Math.min(INIT_FIRST_RETRY_MS * Math.pow(2, this._initAttempts), INIT_MAX_RETRY_MS);
                if (this._initAttempts === 0) console.warn('[PCMC_Bridge] Editor not found. Retrying with backoff (max ' + (INIT_MAX_RETRY_MS / 1000) + 's)...');
                this._initAttempts++;
                setTimeout(function () { Bridge.init(); }, delay);
                return false;
            }

            var compat = this._modules.compatibility;
            this._isBeta = compat
                ? compat.detectBeta(this)
                : !!(this.geo && this.geo.read && this.geo.read.geometryModel);

            var self = this;
            Object.keys(this._modules).forEach(function (name) { self._runPostInit(name); });

            patchExecutor(this);

            console.log('[PCMC_Bridge] Editor found. Bodies:', typeof this.getBodyCount === 'function' ? this.getBodyCount() : 'unknown', '| Modules:', Object.keys(this._modules).join(', '));
            window.__editor = this._editor;
            this.ready = true;
            window.dispatchEvent(new CustomEvent('pcmc:editor-ready', { detail: { version: this.version } }));
            return true;
        },

        // ── GETTERS ──────────────────────────────────────────────────────

        get isBeta() { return this._isBeta; },
        get editor() { return this._editor; },
        get db() { return this._editor && this._editor.db; },
        get geo() {
            var compat = this._modules.compatibility;
            return compat
                ? compat.resolveGeo(this._editor)
                : (this._editor && (this._editor.geo || (this._editor.db && this._editor.db.geo)));
        },
        get scene() { return this._editor && this._editor.scene; },
        get selection() { return this._editor && this._editor.selection; },
        get signals() { return this._editor && this._editor.signals; },
        get history() { return this._editor && this._editor.history; },
        get executor() { return this._editor && this._editor.executor; },
        get document() {
            var compat = this._modules.compatibility;
            return compat
                ? compat.resolveDocument(this._editor)
                : (this._editor && (this._editor.document || (this._editor.db && this._editor.db.document)));
        },
        get groups() {
            var compat = this._modules.compatibility;
            return compat
                ? compat.resolveGroups(this._editor)
                : (this._editor && (this._editor.groups || (this._editor.db && this._editor.db.groups)));
        },
        get nodes() {
            var compat = this._modules.compatibility;
            return compat
                ? compat.resolveNodes(this._editor)
                : (this._editor && (this._editor.nodes || (this._editor.db && this._editor.db.nodes)));
        },
        get modifiers() {
            return this._modules.modifiers;
        }
    };

    window.PCMC_Editor = Bridge;

    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        setTimeout(function () { Bridge.init(); }, 1500);
    } else {
        window.addEventListener('DOMContentLoaded', function () {
            setTimeout(function () { Bridge.init(); }, 1500);
        });
    }
})();
