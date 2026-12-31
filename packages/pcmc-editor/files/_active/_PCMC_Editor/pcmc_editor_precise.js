// PCMC Editor — Precise Geometry Module
// Программное создание геометрии с точными координатами минуя UI point-picker
(function () {
    var B = window.PCMC_Editor;
    if (!B) return;

    B._registerModule('precise', {
        mount: function (Bridge) {

            function dispatchClickAt(canvas, x, y) {
                var rect = canvas.getBoundingClientRect();
                var opts = {
                    bubbles: true, cancelable: true, view: window,
                    clientX: rect.left + x, clientY: rect.top + y,
                    button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true
                };
                canvas.dispatchEvent(new PointerEvent('pointermove', opts));
                canvas.dispatchEvent(new PointerEvent('pointerdown', opts));
                canvas.dispatchEvent(new PointerEvent('pointerup', opts));
                canvas.dispatchEvent(new MouseEvent('click', opts));
            }

            /**
             * Программно создает кривую (линию) по точным координатам ("line sacrifice" pattern)
             * @param {Array<Array<number>>} points - массив точек, напр. [[0,0,0], [0,0,50]]
             * @returns {Promise<number>} - versionId созданной кривой
             */
            Bridge.createPreciseCurve = function (points) {
                var editor = Bridge._editor;
                var canvas = document.querySelector('canvas');
                if (!editor || !canvas) return Promise.reject('No editor/canvas');
                if (!points || points.length < 2) return Promise.reject('Need at least 2 points');

                var ctor = editor.commands['CurveCommand'];
                if (!ctor) return Promise.reject('CurveCommand not found');
                
                var cmd = new ctor(editor);
                
                return new Promise(function(resolve, reject) {
                    var preciseVersionId = null;
                    
                    var onStarted = function() {
                        setTimeout(async function() {
                            try {
                                var kf = cmd.resources.find(r => r && r.constructor && r.constructor.name === 'KnifeCurveWithPreviewFactory');
                                if (!kf) throw new Error('Factory not found');
                                
                                var poly = kf._poly;
                                var V3 = Bridge.getViewport().camera.position.constructor; // THREE.Vector3

                                // Линия A (точная)
                                for (var i = 0; i < points.length; i++) {
                                    var p = points[i];
                                    if (Array.isArray(p)) poly.push(new V3(p[0], p[1], p[2] || 0));
                                    else if (p.x !== undefined) poly.push(new V3(p.x, p.y, p.z || 0));
                                    else poly.push(new V3(0, 0, 0)); 
                                }
                                
                                var result = await poly.commit();
                                preciseVersionId = result.userData.versionId;
                                
                                // Линия B (сакрифайс)
                                var rect = canvas.getBoundingClientRect();
                                setTimeout(function() {
                                    dispatchClickAt(canvas, rect.width * 0.3, rect.height * 0.5);
                                    setTimeout(function() {
                                        dispatchClickAt(canvas, rect.width * 0.6, rect.height * 0.5);
                                        setTimeout(function() {
                                            canvas.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', code:'Enter', keyCode:13, bubbles:true}));
                                            
                                            // Удаление sacrifice body
                                            setTimeout(function() {
                                                var all = Bridge.getAllBodies();
                                                var sacrifice = all.find(b => 
                                                    (b.view.constructor.name === 'Wire' || b.view.constructor.name === 'Curve') && 
                                                    b.view.userData.versionId > preciseVersionId
                                                );
                                                if (sacrifice) {
                                                    Bridge.deleteById(sacrifice.view.userData.versionId);
                                                }
                                                resolve(preciseVersionId);
                                            }, 500);
                                        }, 300);
                                    }, 300);
                                }, 300);

                            } catch(e) {
                                reject(e);
                            }
                        }, 150);
                    };
                    
                    editor.signals.commandStarted.addOnce(onStarted);
                    
                    editor.executor.exec(cmd).catch(reject);
                });
            };

        }
    });
})();
