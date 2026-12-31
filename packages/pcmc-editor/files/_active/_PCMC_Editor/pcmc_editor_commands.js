// PCMC Editor — Commands Module
// Signals (on*/off), exec*, undo/redo, deleteById
(function () {
    var B = window.PCMC_Editor;
    if (!B) { console.error('[pcmc_editor_commands] Bridge not found'); return; }

    B._registerModule('commands', {
        mount: function (Bridge) {

            // ── SIGNALS ──────────────────────────────────────────────────────

            Bridge.onSelectionChanged = function (cb) {
                try {
                    var compat = Bridge._modules.compatibility;
                    var sig = compat
                        ? compat.resolveSelectionSignal(Bridge._editor.signals)
                        : (Bridge._editor.signals.selectionDelta || Bridge._editor.signals.selectionChanged);
                    sig.add(cb);
                    return true;
                } catch (e) { return false; }
            };

            Bridge.onDatabaseChanged = function (cb) {
                try { Bridge._editor.signals.databaseChanged.add(cb); return true; } catch (e) { return false; }
            };

            Bridge.onCommandStarted = function (cb) {
                try { Bridge._editor.signals.commandStarted.add(cb); return true; } catch (e) { return false; }
            };

            Bridge.onCommandEnded = function (cb) {
                try { Bridge._editor.signals.commandEnded.add(cb); return true; } catch (e) { return false; }
            };

            Bridge.onHistoryChanged = function (cb) {
                try { Bridge._editor.signals.historyChanged.add(cb); return true; } catch (e) { return false; }
            };

            Bridge.offSignal = function (signalName, cb) {
                try {
                    var name = signalName;
                    if (name === 'selectionChanged' && !Bridge._editor.signals.selectionChanged) {
                        name = 'selectionDelta';
                    }
                    Bridge._editor.signals[name].remove(cb);
                    return true;
                } catch (e) { return false; }
            };

            // ── HISTORY ──────────────────────────────────────────────────────

            Bridge.undo = function () { try { return Bridge._editor.undo(); } catch (e) { } };
            Bridge.redo = function () { try { return Bridge._editor.redo(); } catch (e) { } };

            // ── COMMANDS ─────────────────────────────────────────────────────

            Bridge.enqueue = function (cmd) { try { return Bridge._editor.enqueue(cmd); } catch (e) { } };
            Bridge.exec = function (cmd) { try { return Bridge._editor.exec(cmd); } catch (e) { } };

            Bridge.execCommand = function (name) {
                try {
                    var canvas = document.querySelector('canvas');
                    var evt = new CustomEvent(name, { bubbles: true });
                    Object.defineProperty(evt, 'target', { value: canvas });
                    Bridge._editor.registry.handleCommandEvent(evt);
                    return true;
                } catch (e) { return false; }
            };

            Bridge.deleteById = function (versionId) {
                try {
                    var item = Bridge.lookupItem(versionId);
                    if (!item) return false;
                    var s = Bridge._editor.selection.selected;
                    s.removeAll();
                    var cname = item.view.constructor.name;
                    if (cname === 'Solid') s.addSolid(item.view);
                    else if (cname === 'Sheet') s.addSheet(item.view);
                    else if (cname === 'Wire' || cname === 'Curve') s.addCurve(item.view);
                    else return false;
                    var canvas = document.querySelector('canvas');
                    var evt = new CustomEvent('command:delete', { bubbles: true });
                    Object.defineProperty(evt, 'target', { value: canvas });
                    Bridge._editor.registry.handleCommandEvent(evt);
                    return true;
                } catch (e) { return false; }
            };
        }
    });
})();
