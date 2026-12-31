/**
 * Workflow Analytics — Markov Chain Engine & Classification Helpers
 * Pure model logic: tracking filters, backoff prediction, decay/pruning,
 * command remapping, and count-aware offline evaluation.
 */
return (function () {
    'use strict';

    const CHAIN_BLACKLIST = new Set([
        'command:abort', 'command:finish',
        'view:context-menu:suggested', 'view:modal:preferences'
    ]);

    function isTrackable(cmd, opts) {
        if (!cmd || typeof cmd !== 'string') return false;
        const prefixes = (opts && Array.isArray(opts.track_prefixes)) ? opts.track_prefixes : ['command:'];
        if (!prefixes.some(p => cmd.startsWith(p))) return false;
        return !CHAIN_BLACKLIST.has(cmd);
    }

    function getGroupKeyForSubgroup(subgroupId) {
        if (!subgroupId) return 'empty';
        if (subgroupId.includes('control_points') || subgroupId.includes('vertices')) return 'vertex_cv';
        if (subgroupId.includes('edges') || subgroupId.includes('curves')) return 'edge_curve';
        if (subgroupId.includes('faces')) return 'face';
        if (subgroupId.includes('solids') || subgroupId.includes('sheets')) return 'solid_sheet';
        return 'empty';
    }

    function getSelectionMainGroup(selState) {
        if (!selState) return 'empty';
        const type = selState.type || 'empty';
        if (type === 'control_points' || type === 'vertices') return 'vertex_cv';
        if (type === 'curves' || type === 'edges') return 'edge_curve';
        if (type === 'faces') return 'face';
        if (type === 'sheets' || type === 'solids') return 'solid_sheet';
        return 'empty';
    }

    function getLimitForSubgroup(subgroupId, opts) {
        const o = opts || {};
        const key = getGroupKeyForSubgroup(subgroupId);
        const map = {
            vertex_cv: o.limit_vertex_cv,
            edge_curve: o.limit_edge_curve,
            face: o.limit_face,
            solid_sheet: o.limit_solid_sheet,
            empty: o.limit_empty
        };
        const val = map[key] || o.limit_general || 6;
        return Number.isFinite(Number(val)) && Number(val) > 0 ? Math.floor(Number(val)) : 6;
    }

    function heuristicClassifyCommand(cmd) {
        if (!cmd || typeof cmd !== 'string') return [];
        const lower = cmd.toLowerCase();

        if (lower.includes('-vertex') || lower.includes('-cv') || lower.includes('vertices') || lower.includes('control-point')) return ['vertex_cv'];
        if (lower.includes('-curve') || lower.includes('-edge') || lower.includes('curves') || lower.includes('edges')) return ['edge_curve'];
        if (lower.includes('-face') || lower.includes('faces')) return ['face'];
        if (lower.includes('-sheet') || lower.includes('-solid') || lower.includes('sheets') || lower.includes('solids') || lower.includes('hollow') || lower.includes('shell')) return ['solid_sheet'];

        const emptyKeywords = ['box', 'cylinder', 'sphere', 'cone', 'torus', 'plane', 'sketch', 'circle', 'rectangle', 'polygon', 'line', 'arc', 'spiral', 'text'];
        if (emptyKeywords.some(kw => lower.includes(kw))) return ['empty'];

        if (['command:move', 'command:rotate', 'command:scale', 'command:delete', 'command:duplicate', 'command:mirror'].includes(lower)) {
            return ['vertex_cv', 'edge_curve', 'face', 'solid_sheet'];
        }
        if (lower === 'command:loft') return ['edge_curve', 'face'];
        if (lower === 'command:sweep' || lower === 'command:revolve') return ['edge_curve', 'face', 'solid_sheet'];
        if (lower === 'command:boolean') return ['solid_sheet', 'face'];
        if (lower.startsWith('selection:')) return ['vertex_cv', 'edge_curve', 'face', 'solid_sheet'];
        if (['viewport:', 'orbit:', 'snaps:', 'file:', 'edit:'].some(p => lower.startsWith(p))) {
            return ['vertex_cv', 'edge_curve', 'face', 'solid_sheet', 'empty'];
        }
        return [];
    }

    function bumpWeight(table, key, next, delta) {
        if (!table[key]) table[key] = {};
        const v = (table[key][next] || 0) + delta;
        if (v <= 0) {
            delete table[key][next];
            if (Object.keys(table[key]).length === 0) delete table[key];
            return;
        }
        table[key][next] = Math.round(v * 1000) / 1000;
    }

    function learnInto(model, grp, p1, p2, next, useContext) {
        if (!p1 || !next) return null;
        const ops = [[model.pairs, p1, next]];
        if (p2) ops.push([model.triples, p2 + '|' + p1, next]);
        if (useContext !== false) {
            ops.push([model.ctxPairs, grp + '|' + p1, next]);
            if (p2) ops.push([model.ctxTriples, grp + '|' + p2 + '|' + p1, next]);
        }
        ops.forEach(([tbl, k, n]) => bumpWeight(tbl, k, n, 1));
        return ops;
    }

    /** Caps a transition table size so journals stay bounded even when half-life decay is disabled (0). */
    function pruneTable(tbl, maxKeys) {
        if (!tbl || !maxKeys || maxKeys <= 0) return false;
        const keys = Object.keys(tbl);
        if (keys.length <= maxKeys) return false;

        const ranked = keys.map(k => {
            let total = 0;
            const row = tbl[k];
            for (const n in row) total += row[n] || 0;
            return { k, total };
        });
        ranked.sort((a, b) => a.total - b.total);
        const dropCount = keys.length - maxKeys;
        for (let i = 0; i < dropCount; i++) {
            delete tbl[ranked[i].k];
        }
        return true;
    }

    /** Enforces table size caps across all four Markov tables. */
    function pruneModel(model, opts) {
        const o = opts || {};
        const maxPairs = Number(o.markov_max_pair_keys) || 2000;
        const maxTriples = Number(o.markov_max_triple_keys) || 4000;
        const p = pruneTable(model.pairs, maxPairs);
        const t = pruneTable(model.triples, maxTriples);
        const cp = pruneTable(model.ctxPairs, maxPairs);
        const ct = pruneTable(model.ctxTriples, maxTriples);
        return p || t || cp || ct;
    }

    /** Applies exponential forgetting decay and enforces hard size limits. Returns true if data changed. */
    function applyDecayAndPrune(model, ctxMeta, opts, now) {
        const o = opts || {};
        const pruned = pruneModel(model, o);
        const hlDays = Number(o.markov_half_life_days);
        if (!hlDays || hlDays <= 0) return pruned;

        const last = ctxMeta.last_decay_ts || 0;
        if (!last) {
            ctxMeta.last_decay_ts = now;
            return true;
        }
        if ((now - last) < 6 * 3600000) return pruned;

        const factor = Math.pow(0.5, (now - last) / (hlDays * 86400000));
        if (!Number.isFinite(factor) || factor > 0.999) return pruned;

        const minW = Number(o.markov_min_weight) || 0.05;
        const decayTable = (tbl) => {
            for (const k in tbl) {
                for (const n in tbl[k]) {
                    const v = tbl[k][n] * factor;
                    if (v < minW) delete tbl[k][n];
                    else tbl[k][n] = Math.round(v * 1000) / 1000;
                }
                if (Object.keys(tbl[k]).length === 0) delete tbl[k];
            }
        };
        decayTable(model.pairs);
        decayTable(model.triples);
        decayTable(model.ctxPairs);
        decayTable(model.ctxTriples);
        ctxMeta.last_decay_ts = now;
        pruneModel(model, o);
        return true;
    }

    function predictNext(state, model, opts) {
        const { p1, p2, grp, sub } = state;
        const gamma = opts.gamma || 3;
        const depth = opts.depth === undefined ? 2 : opts.depth;

        const statsGrp = {};
        for (const sid in model.stats) {
            if (getGroupKeyForSubgroup(sid) !== grp) continue;
            const bucket = model.stats[sid];
            for (const c in bucket) statsGrp[c] = (statsGrp[c] || 0) + bucket[c];
        }

        const levels = [statsGrp, (sub && model.stats[sub]) || {}];
        if (p1 && depth >= 1) levels.push(model.pairs[p1] || {});
        if (p1 && p2 && depth >= 2) levels.push(model.triples[p2 + '|' + p1] || {});
        if (opts.useContext && p1 && depth >= 1) levels.push(model.ctxPairs[grp + '|' + p1] || {});
        if (opts.useContext && p1 && p2 && depth >= 2) levels.push(model.ctxTriples[grp + '|' + p2 + '|' + p1] || {});

        const candSet = new Set();
        levels.forEach(tbl => { for (const c in tbl) candSet.add(c); });
        const candidates = Array.from(candSet).filter(c =>
            c && c.trim() !== '' &&
            isTrackable(c, opts.trackOpts) &&
            (opts.allowRepeat || c !== p1) &&
            (!opts.filterFn || opts.filterFn(c))
        );
        if (candidates.length === 0) return [];

        const sums = levels.map(tbl => { let s = 0; for (const c in tbl) s += tbl[c]; return s; });
        const uniform = 1 / candidates.length;

        const scored = candidates.map(c => {
            let p = uniform;
            for (let i = 0; i < levels.length; i++) {
                p = ((levels[i][c] || 0) + gamma * p) / (sums[i] + gamma);
            }
            return { command: c, score: p };
        });
        scored.sort((a, b) => b.score - a.score);
        return scored.slice(0, opts.limit || 3);
    }

    function purgeTable(tbl, keyParts, isBad) {
        if (!tbl) return;
        for (const k in tbl) {
            if (k.split('|').slice(-keyParts).some(isBad)) { delete tbl[k]; continue; }
            for (const n in tbl[k]) if (isBad(n)) delete tbl[k][n];
            if (Object.keys(tbl[k]).length === 0) delete tbl[k];
        }
    }

    function purgeUntrackedData(model, trained, opts) {
        const isBad = (c) => !isTrackable(c, opts);
        if (model.stats) {
            for (const sid in model.stats) {
                for (const c in model.stats[sid]) if (isBad(c)) delete model.stats[sid][c];
                if (Object.keys(model.stats[sid]).length === 0) delete model.stats[sid];
            }
        }
        purgeTable(model.pairs, 1, isBad);
        purgeTable(model.triples, 2, isBad);
        purgeTable(model.ctxPairs, 1, isBad);
        purgeTable(model.ctxTriples, 2, isBad);
        const filteredJournal = Array.isArray(model.journal) ? model.journal.filter(e => e && !isBad(e.command)) : [];
        if (trained) {
            for (const sid in trained) {
                if (sid === 'options' || !Array.isArray(trained[sid])) continue;
                trained[sid] = trained[sid].filter(it => it && !isBad(it.command));
            }
        }
        return filteredJournal;
    }

    function remapWeightTable(tbl, fromCmd, toCmd) {
        if (!tbl) return false;
        let changed = false;
        const snapshot = Object.keys(tbl);
        for (const k of snapshot) {
            const row = tbl[k];
            if (!row) continue;
            const newKey = k.split('|').map(part => part === fromCmd ? toCmd : part).join('|');
            const keyChanged = newKey !== k;
            const hasTarget = Object.prototype.hasOwnProperty.call(row, fromCmd);
            if (!keyChanged && !hasTarget) continue;

            changed = true;
            const target = (newKey === k) ? row : (tbl[newKey] || (tbl[newKey] = {}));
            for (const next of Object.keys(row)) {
                const newNext = next === fromCmd ? toCmd : next;
                if (newKey === k && newNext === next) continue;
                const w = row[next];
                delete row[next];
                target[newNext] = Math.round(((target[newNext] || 0) + w) * 1000) / 1000;
            }
            if (Object.keys(row).length === 0) delete tbl[k];
        }
        return changed;
    }

    /** Remaps a resolved command alias across stats, Markov transition tables, and history journal. */
    function remapCommandInModel(model, fromCmd, toCmd) {
        if (!fromCmd || !toCmd || fromCmd === toCmd) return false;
        let changed = false;
        if (model.stats) {
            for (const sub of Object.keys(model.stats)) {
                const bucket = model.stats[sub];
                if (!bucket || !bucket[fromCmd]) continue;
                const count = bucket[fromCmd];
                delete bucket[fromCmd];
                bucket[toCmd] = (bucket[toCmd] || 0) + count;
                changed = true;
            }
        }
        if (remapWeightTable(model.pairs, fromCmd, toCmd)) changed = true;
        if (remapWeightTable(model.triples, fromCmd, toCmd)) changed = true;
        if (remapWeightTable(model.ctxPairs, fromCmd, toCmd)) changed = true;
        if (remapWeightTable(model.ctxTriples, fromCmd, toCmd)) changed = true;
        if (Array.isArray(model.journal)) {
            model.journal.forEach(entry => {
                if (entry && entry.command === fromCmd) {
                    entry.command = toCmd;
                    changed = true;
                }
            });
        }
        return changed;
    }

    /** Rebuilds the top-N trained preset list for one or all subgroups from statsDB while keeping hub presets. */
    function buildTrainedLists(stats, trainedConfig, humanizeCommand, onlySubgroupId) {
        const opts = (trainedConfig && trainedConfig.options) || {};
        const keys = onlySubgroupId ? [onlySubgroupId] : Object.keys(stats || {});
        const result = {};
        keys.forEach(subgroupId => {
            const counts = (stats && stats[subgroupId]) || {};
            const limit = getLimitForSubgroup(subgroupId, opts);
            const sorted = Object.entries(counts)
                .filter(([cmd]) => cmd && cmd.trim() !== '')
                .sort((a, b) => b[1] - a[1])
                .slice(0, limit);
            const oldList = (trainedConfig && Array.isArray(trainedConfig[subgroupId])) ? trainedConfig[subgroupId] : [];
            result[subgroupId] = sorted.map(([command]) => {
                const existing = oldList.find(item => item && item.command === command);
                return {
                    label: humanizeCommand(command),
                    command,
                    preset: existing && existing.preset ? existing.preset : null
                };
            });
        });
        return result;
    }

    /** Expands journal entries respecting entry.count so self-repeats are evaluated accurately. */
    function expandJournalSteps(journal) {
        const steps = [];
        for (const entry of journal || []) {
            if (!entry || !entry.command) continue;
            const repeats = Math.min(Math.max(1, Math.floor(Number(entry.count) || 1)), 50);
            for (let r = 0; r < repeats; r++) {
                steps.push({ command: entry.command, ts: entry.ts || 0, sub: entry.sub || 'empty', grp: entry.grp || 'empty' });
            }
        }
        return steps;
    }

    /** Runs retrospective top-K accuracy evaluation using backoff simulation. */
    async function evaluateOffline(journal, opts, kList, onProgress) {
        const ks = Array.isArray(kList) && kList.length > 0 ? kList : [1, 3, 5];
        const steps = expandJournalSteps(journal);
        if (steps.length < 3) {
            const emptyAcc = {};
            ks.forEach(k => { emptyAcc[k] = 0; });
            return { totalEvaluated: 0, accuracy: emptyAcc };
        }

        const testModel = { stats: {}, pairs: {}, triples: {}, ctxPairs: {}, ctxTriples: {} };
        const maxK = Math.max(...ks);
        const hits = {};
        ks.forEach(k => { hits[k] = 0; });
        let total = 0;

        const o = opts || {};
        const depth = o.markov_depth === undefined ? 2 : o.markov_depth;
        const useContext = o.markov_context !== false;
        const allowRepeat = o.markov_allow_repeat === true;
        const gapMs = (Number(o.markov_session_gap_sec) || 300) * 1000;
        const BATCH = 100;

        for (let i = 0; i < steps.length; i++) {
            const entry = steps[i];
            let p1 = null;
            let p2 = null;
            if (i > 0) {
                const prev = steps[i - 1];
                if (!gapMs || !entry.ts || !prev.ts || (entry.ts - prev.ts) <= gapMs) {
                    p1 = prev.command;
                    if (i > 1) {
                        const prev2 = steps[i - 2];
                        if (!prev.ts || !prev2.ts || (prev.ts - prev2.ts) <= gapMs) p2 = prev2.command;
                    }
                }
            }

            if (p1 && i >= 2) {
                const preds = predictNext({ p1, p2, grp: entry.grp, sub: entry.sub }, testModel, {
                    depth, useContext, allowRepeat, limit: maxK, gamma: 3, trackOpts: o
                });
                total++;
                ks.forEach(k => {
                    if (preds.slice(0, k).some(p => p.command === entry.command)) hits[k]++;
                });
            }

            if (!testModel.stats[entry.sub]) testModel.stats[entry.sub] = {};
            testModel.stats[entry.sub][entry.command] = (testModel.stats[entry.sub][entry.command] || 0) + 1;
            if (p1 && (allowRepeat || p1 !== entry.command)) {
                learnInto(testModel, entry.grp, p1, p2, entry.command, useContext);
            }

            if (i > 0 && i % BATCH === 0) {
                if (onProgress) onProgress(i / steps.length);
                await new Promise(r => setTimeout(r, 0));
            }
        }

        if (onProgress) onProgress(1);
        const accuracy = {};
        ks.forEach(k => { accuracy[k] = total > 0 ? hits[k] / total : 0; });
        return { totalEvaluated: total, accuracy };
    }

    return {
        CHAIN_BLACKLIST,
        isTrackable,
        getGroupKeyForSubgroup,
        getSelectionMainGroup,
        getLimitForSubgroup,
        heuristicClassifyCommand,
        bumpWeight,
        learnInto,
        pruneTable,
        pruneModel,
        applyDecayAndPrune,
        predictNext,
        purgeUntrackedData,
        remapCommandInModel,
        buildTrainedLists,
        evaluateOffline
    };
})();
