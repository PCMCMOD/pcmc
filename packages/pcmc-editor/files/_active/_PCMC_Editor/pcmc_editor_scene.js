// PCMC Editor — Scene Module
// Сцена, документ, debug dump
(function () {
    var B = window.PCMC_Editor;
    if (!B) { console.error('[pcmc_editor_scene] Bridge not found'); return; }

    B._registerModule('scene', {
        mount: function (Bridge) {

            Bridge.getVisible = function () {
                try { return Bridge._editor.scene._visible; } catch (e) { return null; }
            };

            Bridge.getSelectable = function () {
                try { return Bridge._editor.scene._selectable; } catch (e) { return null; }
            };

            Bridge.getFilename = function () {
                try {
                    var doc = Bridge.document;
                    return doc ? doc._filename : null;
                } catch (e) { return null; }
            };

            Bridge.getUUID = function () {
                try {
                    var doc = Bridge.document;
                    return doc ? doc._uuid : null;
                } catch (e) { return null; }
            };

            Bridge.dump = function () {
                if (!Bridge._editor) { console.log('[PCMC_Bridge] No editor'); return; }
                console.log('=== PCMC_Editor dump ===');
                console.log('file:     ', Bridge.getFilename());
                console.log('uuid:     ', Bridge.getUUID());
                console.log('bodies:   ', Bridge.getBodyCount());
                console.log('sel types:', Bridge.getSelectionTypes());
                console.log('sel ids:  ', Bridge.getSelectedIds());
                console.log('mode:     ', Bridge.getSelectionMode());
                console.log('undo:     ', Bridge._editor.history._undoStack.length);
                console.log('redo:     ', Bridge._editor.history._redoStack.length);
                console.log('modules:  ', Object.keys(Bridge._modules));
            };
        }
    });
})();
