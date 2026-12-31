/**
 * PCMC Selection Core
 * Unified infrastructure for monitoring and parsing selection state.
 */
(function() {
    'use strict';

    const api = window.__plasticity_mods_api;
    if (!api) return;

    const SELECTION_SCHEMA = {
        categories: ['control_points', 'vertices', 'curves', 'edges', 'faces', 'sheets', 'solids'],
        groups: {
            vertex_cv: ['control_points', 'vertices'],
            edge_curve: ['curves', 'edges'],
            face: ['faces'],
            solid_sheet: ['sheets', 'solids'],
            empty: ['empty']
        },
        groupLabels: {
            vertex_cv: 'Vertex & CV',
            edge_curve: 'Curve & Edge',
            face: 'Face',
            solid_sheet: 'Solid & Sheet',
            empty: 'Empty Space'
        },
        subgroups: {
            vertex_cv: [
                { id: 'control_points:1', label: '1 CV', match: { control_points: 1 } },
                { id: 'control_points:2', label: '2 CVs', match: { control_points: 2 } },
                { id: 'control_points:3+', label: '3+ CVs', match: { control_points: (c) => c >= 3 } },
                { id: 'vertices:1', label: '1 Vertex', match: { vertices: 1 } },
                { id: 'vertices:2', label: '2 Vertices', match: { vertices: 2 } },
                { id: 'vertices:3+', label: '3+ Vertices', match: { vertices: (c) => c >= 3 } },
                { id: 'control_points:1+,vertices:1+', label: '1+ CV and 1+ Vertices', match: { control_points: (c) => c >= 1, vertices: (c) => c >= 1 } }
            ],
            edge_curve: [
                { id: 'edges:1', label: '1 Edge', match: { edges: 1 } },
                { id: 'edges:2', label: '2 Edges', match: { edges: 2 } },
                { id: 'edges:3+', label: '3+ Edges', match: { edges: (c) => c >= 3 } },
                { id: 'curves:1', label: '1 Curve', match: { curves: 1 } },
                { id: 'curves:2', label: '2 Curves', match: { curves: 2 } },
                { id: 'curves:3+', label: '3+ Curves', match: { curves: (c) => c >= 3 } },
                { id: 'curves:1,edges:1', label: '1 Edge + 1 Curve', match: { curves: 1, edges: 1 } },
                { id: 'curves:2+,edges:2+', label: '2+ Edges & 2+ Curves', match: { curves: (c) => c >= 2, edges: (c) => c >= 2 } }
            ],
            face: [
                { id: 'faces:1', label: '1 Face', match: { faces: 1 } },
                { id: 'faces:2', label: '2 Faces', match: { faces: 2 } },
                { id: 'faces:3+', label: '3+ Faces', match: { faces: (c) => c >= 3 } }
            ],
            solid_sheet: [
                { id: 'solids:1', label: '1 Solid', match: { solids: 1 } },
                { id: 'solids:2+', label: '2+ Solids', match: { solids: (c) => c >= 2 } },
                { id: 'sheets:1', label: '1 Sheet', match: { sheets: 1 } },
                { id: 'sheets:2+', label: '2+ Sheets', match: { sheets: (c) => c >= 2 } },
                { id: 'sheets:1+,solids:1+', label: '1+ Solid and 1+ Sheets', match: { sheets: (c) => c >= 1, solids: (c) => c >= 1 } }
            ],
            empty: [
                { id: 'empty', label: 'Empty (Viewport)', match: { empty: true } }
            ]
        }
    };

    const TYPE_COMPOSITION = {
        empty: ['empty'],
        vertices: ['points_cv_shared', 'points_only'],
        control_points: ['points_cv_shared', 'cv_only'],
        curves: ['curves_edges_shared', 'curves'],
        edges: ['curves_edges_shared', 'edges'],
        faces: ['faces'],
        sheets: ['sheets_solids_shared', 'sheets'],
        solids: ['sheets_solids_shared', 'solids']
    };

    const PRIORITIES = [
        { id: 'solids', weight: 6, tabIndex: 3 },
        { id: 'sheets', weight: 5, tabIndex: 3 },
        { id: 'faces', weight: 4, tabIndex: 2 },
        { id: 'edges', weight: 3, tabIndex: 1 },
        { id: 'curves', weight: 2, tabIndex: 1 },
        { id: 'control_points', weight: 1.1, tabIndex: 0 },
        { id: 'vertices', weight: 1.0, tabIndex: 0 }
    ];

    let cachedState = {
        counts: { control_points: 0, vertices: 0, curves: 0, edges: 0, faces: 0, sheets: 0, solids: 0, empty: true },
        subgroupId: 'empty',
        type: 'empty',
        isFallback: false,
        tabIndex: 4
    };

    function matchSubgroup(subgroup, counts) {
        if (subgroup.match.empty) {
            return counts.empty === true;
        }
        if (counts.empty) return false;

        const keys = Object.keys(subgroup.match);
        if (keys.length === 0) return false;

        for (const cat of keys) {
            const rule = subgroup.match[cat];
            const val = counts[cat] || 0;
            if (typeof rule === 'function') {
                if (!rule(val)) return false;
            } else {
                if (val !== rule) return false;
            }
        }

        for (const cat of SELECTION_SCHEMA.categories) {
            if (subgroup.match[cat] === undefined && (counts[cat] || 0) > 0) {
                return false;
            }
        }

        return true;
    }

    function getActiveSubgroupId(counts) {
        if (counts.empty) return 'empty';
        for (const groupName of Object.keys(SELECTION_SCHEMA.subgroups)) {
            for (const sub of SELECTION_SCHEMA.subgroups[groupName]) {
                if (matchSubgroup(sub, counts)) {
                    return sub.id;
                }
            }
        }
        const parts = [];
        for (const cat of SELECTION_SCHEMA.categories) {
            const count = counts[cat] || 0;
            if (count > 0) {
                parts.push(`${cat}:${count >= 3 ? '3+' : count}`);
            }
        }
        if (parts.length === 0) return 'empty';
        return parts.sort().join(',');
    }

    // Mod windows can contain the same phrases (help texts, notes), so their subtrees are skipped.
    const MOD_UI_SELECTOR = '.pcmc-window, .pcmc-dialog-overlay, #pcmc-tooltip, #pcmc-toast-container';
    // Word boundary keeps "10 selected" / "20 selected" from reading as empty.
    const EMPTY_MARKER_RE = /no items selected|ничего не выбрано|(^|[^\d])0 selected/;

    /** Returns true when an empty-selection marker is shown by native Plasticity UI. */
    function hasNativeEmptyMarker() {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    return node.matches(MOD_UI_SELECTOR) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (EMPTY_MARKER_RE.test(n.nodeValue.toLowerCase())) return true;
        }
        return false;
    }

    /** Builds the canonical empty state. */
    function emptyState(counts) {
        counts.empty = true;
        return { counts, subgroupId: 'empty', type: 'empty', isFallback: false, tabIndex: 4 };
    }

    /** Finds the native Selection panel. */
    function findSelectionPanel() {
        const panels = document.querySelectorAll('.group.rounded-lg.bg-black-800-alpha.p-2.contain-style');
        for (let i = 0; i < panels.length; i++) {
            const header = panels[i].querySelector('.text-overline');
            if (header && /selection|выделение/i.test(header.textContent)) return panels[i];
        }
        return null;
    }

    function parseState() {
        const counts = {};
        for (const cat of SELECTION_SCHEMA.categories) counts[cat] = 0;
        counts.empty = false;

        if (hasNativeEmptyMarker()) return emptyState(counts);

        const panel = findSelectionPanel();

        let isFallback = false;
        if (!panel) {
            isFallback = true;
        } else {
            const contentContainer = panel.querySelector('.flex.min-h-0.flex-col');
            if (contentContainer && contentContainer.classList.contains('max-h-0')) {
                isFallback = true;
            }
        }

        if (isFallback) {
            const activeBtns = Array.from(
                document.querySelectorAll('button.bg-accent-600[value="control-point"], button.bg-accent-600[value="edge"], button.bg-accent-600[value="face"], button.bg-accent-600[value="solid"]')
            ).map(btn => btn.value);

            let type = 'empty';
            let tabIndex = 4;
            if (activeBtns.includes('solid')) { type = 'solids'; counts.solids = 1; tabIndex = 3; }
            else if (activeBtns.includes('face')) { type = 'faces'; counts.faces = 1; tabIndex = 2; }
            else if (activeBtns.includes('edge')) { type = 'edges'; counts.edges = 1; tabIndex = 1; }
            else if (activeBtns.includes('control-point')) { type = 'control_points'; counts.control_points = 1; tabIndex = 0; }
            else { counts.empty = true; }

            return {
                counts,
                subgroupId: counts.empty ? 'empty' : type + ':1',
                type,
                isFallback: true,
                tabIndex
            };
        }

        if (EMPTY_MARKER_RE.test(panel.textContent.toLowerCase())) return emptyState(counts);

        const headers = panel.querySelectorAll('.text-base-emphasized');
        let parsedAny = false;
        if (headers.length > 0) {
            for (const header of headers) {
                const headerText = header.textContent.toLowerCase().trim();
                const countMatch = headerText.match(/^(\d+)/);
                if (!countMatch) continue;
                const count = parseInt(countMatch[1], 10);
                
                let type = null;
                if (headerText.includes('control point') || headerText.includes('cv') || headerText.includes('упр')) {
                    type = 'control_points';
                } else if (headerText.includes('vertex') || headerText.includes('vertices') || headerText.includes('point') || headerText.includes('точк') || headerText.includes('вершин')) {
                    type = 'vertices';
                } else if (headerText.includes('curve') || headerText.includes('крив')) {
                    type = 'curves';
                } else if (headerText.includes('edge') || headerText.includes('ребр')) {
                    type = 'edges';
                } else if (headerText.includes('face') || headerText.includes('гран')) {
                    type = 'faces';
                } else if (headerText.includes('sheet') || headerText.includes('лист') || headerText.includes('поверхност')) {
                    type = 'sheets';
                } else if (headerText.includes('solid') || headerText.includes('тел')) {
                    type = 'solids';
                }

                if (type) {
                    counts[type] = count;
                    parsedAny = true;
                }
            }
        }

        if (!parsedAny) {
            const headerEl = panel.querySelector('.text-overline');
            if (headerEl) {
                const headerText = headerEl.textContent.toLowerCase();
                const numbersMatch = headerText.match(/\d+/);
                if (numbersMatch) {
                    const parts = headerText.split(/,|\(|\)/);
                    parts.forEach(part => {
                        const trimmed = part.trim();
                        const match = trimmed.match(/(\d+)\s+(.*)/);
                        if (match) {
                            const count = parseInt(match[1], 10);
                            const label = match[2];
                            let type = null;
                            if (label.includes('control point') || label.includes('cv') || label.includes('упр')) {
                                type = 'control_points';
                            } else if (label.includes('vertex') || label.includes('vertices') || label.includes('вершин') || label.includes('точк')) {
                                type = 'vertices';
                            } else if (label.includes('curve') || label.includes('крив')) {
                                type = 'curves';
                            } else if (label.includes('edge') || label.includes('ребр')) {
                                type = 'edges';
                            } else if (label.includes('face') || label.includes('гран')) {
                                type = 'faces';
                            } else if (label.includes('sheet') || label.includes('лист') || label.includes('поверхн')) {
                                type = 'sheets';
                            } else if (label.includes('solid') || label.includes('тел')) {
                                type = 'solids';
                            }

                            if (type) {
                                counts[type] = count;
                                parsedAny = true;
                            }
                        }
                    });
                }
            }
        }

        if (!parsedAny) {
            // Fallback to active mode buttons if no counts parsed from panel
            const activeBtns = Array.from(
                document.querySelectorAll('button.bg-accent-600[value="control-point"], button.bg-accent-600[value="edge"], button.bg-accent-600[value="face"], button.bg-accent-600[value="solid"]')
            ).map(btn => btn.value);

            if (activeBtns.includes('solid')) { counts.solids = 1; parsedAny = true; }
            else if (activeBtns.includes('face')) { counts.faces = 1; parsedAny = true; }
            else if (activeBtns.includes('edge')) { counts.edges = 1; parsedAny = true; }
            else if (activeBtns.includes('control-point')) { counts.control_points = 1; parsedAny = true; }
        }

        if (!parsedAny) {
            counts.empty = true;
            return {
                counts,
                subgroupId: 'empty',
                type: 'empty',
                isFallback: false,
                tabIndex: 4
            };
        }

        // Determine dominant type based on parsed counts & PRIORITIES
        let dominantType = 'empty';
        let highestWeight = 0;
        let tabIndex = 4;
        for (const p of PRIORITIES) {
            if ((counts[p.id] || 0) > 0 && p.weight > highestWeight) {
                highestWeight = p.weight;
                dominantType = p.id;
                tabIndex = p.tabIndex;
            }
        }

        return {
            counts,
            subgroupId: getActiveSubgroupId(counts),
            type: dominantType,
            isFallback: false,
            tabIndex
        };
    }

    function checkAndUpdateState() {
        const nextState = parseState();
        const countsChanged = SELECTION_SCHEMA.categories.some(
            cat => cachedState.counts[cat] !== nextState.counts[cat]
        ) || cachedState.counts.empty !== nextState.counts.empty;

        if (countsChanged || cachedState.subgroupId !== nextState.subgroupId || cachedState.type !== nextState.type) {
            cachedState = nextState;
            window.dispatchEvent(new CustomEvent('pcmc:selection-changed', { detail: cachedState }));
        }
    }

    // Hot reload: the previous instance's observers must not keep firing.
    if (window.__pcmc_selection_observers) {
        window.__pcmc_selection_observers.forEach(o => { try { o.disconnect(); } catch (_) { } });
    }

    let activeSelectionPanel = null;
    let localObserver = null;
    let scanScheduled = false;

    function scanPanels() {
        scanScheduled = false;
        const panel = findSelectionPanel();
        if (panel !== activeSelectionPanel) {
            activeSelectionPanel = panel;
            if (localObserver) localObserver.disconnect();
            if (activeSelectionPanel) {
                localObserver = new MutationObserver(checkAndUpdateState);
                localObserver.observe(activeSelectionPanel, { childList: true, subtree: true, characterData: true });
                window.__pcmc_selection_observers = [globalObserver, localObserver];
            }
            checkAndUpdateState();
        } else if (!activeSelectionPanel) {
            checkAndUpdateState();
        }
    }

    // Any DOM mutation in the app fires this; coalesce to one scan per frame.
    const globalObserver = new MutationObserver(() => {
        if (scanScheduled) return;
        scanScheduled = true;
        requestAnimationFrame(scanPanels);
    });

    globalObserver.observe(document.body, { childList: true, subtree: true });
    window.__pcmc_selection_observers = [globalObserver];

    // Expose Public API
    window.PCMC_Selection = {
        getState: function() {
            return cachedState;
        },
        parseCounts: function() {
            cachedState = parseState();
            return cachedState;
        },
        getSchema: function() {
            return SELECTION_SCHEMA;
        },
        getTypeComposition: function() {
            return TYPE_COMPOSITION;
        }
    };

    // Perform initial parse
    checkAndUpdateState();

    if (localStorage.getItem('pcmc_ghost_mode') !== '1') {
        console.log('%c[PCMC] %cSelection Core Initialized.', 'color: #3b82f6; font-weight: bold;', 'color: white;');
    }
})();
