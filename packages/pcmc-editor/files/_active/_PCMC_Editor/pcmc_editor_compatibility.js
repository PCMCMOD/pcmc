// PCMC Editor — Compatibility Module
// Адаптеры версий: детекция beta/stable, prefix-маппинг, resolve-пути
(function () {
    var B = window.PCMC_Editor;
    if (!B) { console.error('[pcmc_editor_compatibility] Bridge not found'); return; }

    B._registerModule('compatibility', {
        // Детекция beta-версии Plasticity
        detectBeta: function (Bridge) {
            var geo = Bridge.geo;
            return !!(geo && geo.read && geo.read.geometryModel);
        },

        // Маппинг ID-префиксов по версии
        // Карта: 4:Solid 5:Sheet 6:Shell 2:Face 3:Region 0:Edge 7:Segment 8:CurveVertex 9:CurveCV 10:ShellCV
        prefixes: function (isBeta) {
            return {
                face: ['2', '3'],
                edge: isBeta ? ['0'] : ['0', '7'],
                vertex: isBeta ? ['7'] : ['8'],
                cv: isBeta ? ['8', '9'] : ['9', '10']
            };
        },

        // Проверка типа по префиксу
        isFacePrefix: function (prefix) {
            return prefix === '2' || prefix === '3';
        },
        isEdgePrefix: function (prefix, isBeta) {
            return isBeta ? (prefix === '0') : (prefix === '0' || prefix === '7');
        },
        isVertexPrefix: function (prefix, isBeta) {
            return isBeta ? (prefix === '7') : (prefix === '8');
        },
        isCVPrefix: function (prefix, isBeta) {
            return isBeta ? (prefix === '8' || prefix === '9') : (prefix === '9' || prefix === '10');
        },

        // Пути резолвинга с fallback (beta: editor.X; stable: db.X)
        resolveGeo: function (editor) {
            return editor && (editor.geo || (editor.db && editor.db.geo));
        },
        resolveDocument: function (editor) {
            return editor && (editor.document || (editor.db && editor.db.document));
        },
        resolveGroups: function (editor) {
            return editor && (editor.groups || (editor.db && editor.db.groups));
        },
        resolveNodes: function (editor) {
            return editor && (editor.nodes || (editor.db && editor.db.nodes));
        },

        // Lookup с fallback (beta: geo.read.geometryModel.get; stable: db.lookupItemById)
        lookupItem: function (Bridge, versionId) {
            var geo = Bridge.geo;
            if (geo && geo.read && geo.read.geometryModel) return geo.read.geometryModel.get(versionId);
            return Bridge._editor.db.lookupItemById(versionId);
        },

        // Сигнал selection (beta: selectionDelta; stable: selectionChanged)
        resolveSelectionSignal: function (signals) {
            return signals.selectionDelta || signals.selectionChanged;
        },

        mount: function (Bridge) {
            // compatibility не навешивает публичные методы — используется другими модулями
        }
    });
})();
