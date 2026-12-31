/**
 * Workflow Analytics — Command Tracker Module
 * Hooks window.dispatchEvent and command dialogs with clean dispose() support.
 */
return (function () {
    'use strict';

    const COMMAND_ALIASES = {
        'command:box': 'command:center-box',
        'command:rectangle': 'command:center-rectangle',
        'command:circle': 'command:center-circle',
        'command:arc': 'command:center-point-arc',
        'command:x-nurbs': 'command:xnurbs'
    };

    function getCommandNameFromTag(tagName) {
        if (!tagName || !tagName.endsWith('-DIALOG')) return null;
        return 'command:' + tagName.replace(/-\d+/g, '').replace(/-DIALOG$/i, '').toLowerCase();
    }

    function resolveDynamicCommand(commandId, matches) {
        if (!commandId || typeof commandId !== 'string') return null;
        let resolved = (matches && Object.prototype.hasOwnProperty.call(matches, commandId)) ? matches[commandId] : commandId;
        resolved = COMMAND_ALIASES[resolved] || resolved;

        const selState = window.PCMC_Selection ? window.PCMC_Selection.getState() : null;
        const counts = selState && selState.counts ? selState.counts : null;

        if (resolved === 'command:offset' && counts) {
            if (counts.faces > 0) return 'command:offset-face';
            if (counts.vertices > 0 || counts.control_points > 0) return 'command:offset-vertex';
            return 'command:offset-curve';
        }
        if (resolved === 'command:fillet' && counts) {
            if (counts.curves > 0) return 'command:fillet-curve';
            if (counts.vertices > 0 || counts.control_points > 0) return 'command:fillet-vertex';
        }
        return resolved;
    }

    function getPrevContext(journal, now, gapMs) {
        const len = journal.length;
        if (len === 0) return { p1: null, p2: null };
        const last = journal[len - 1];
        if (!last.ts || (now - last.ts) > gapMs) return { p1: null, p2: null };
        let p2 = null;
        if (len > 1) {
            const prev = journal[len - 2];
            if (prev.ts && last.ts && (last.ts - prev.ts) <= gapMs) p2 = prev.command;
        }
        return { p1: last.command, p2 };
    }

    /** Creates the live command tracker attached to storage and Markov helpers. */
    function createAnalyticsTracker(ctx) {
        const { storage, markov, getTrainedConfig, humanizeCommand, listen } = ctx;
        const timers = new Set();
        let lastRecord = { cmd: null, ts: 0, source: null };
        let lastLearned = null;
        let sessionShown = 0;
        let sessionUsed = 0;
        let isDisposed = false;

        function getOpts() {
            const tc = getTrainedConfig();
            return (tc && tc.options) || {};
        }

        function isPaused() {
            return !!getOpts().is_paused;
        }

        function trackTimer(fn, delay) {
            const id = setTimeout(() => {
                timers.delete(id);
                if (!isDisposed) fn();
            }, delay);
            timers.add(id);
            return id;
        }

        function rebuildTrainedTop(onlySubgroupId) {
            const tc = getTrainedConfig();
            const lists = markov.buildTrainedLists(storage.data.statsDB, tc, humanizeCommand, onlySubgroupId);
            Object.keys(lists).forEach(sub => { tc[sub] = lists[sub]; });
            storage.scheduleTrained();
        }

        function migrateIfNeeded() {
            const opts = getOpts();
            const v = opts.model_version || 1;
            if (v >= storage.MODEL_VERSION) return;
            storage.backupStorageOnce();
            const tc = getTrainedConfig();
            storage.data.commandsJournal = markov.purgeUntrackedData(storage.liveModel(), tc, opts);
            if (opts.journal_reset_interval === 'session') opts.journal_reset_interval = 'month';
            if ((opts.journal_max_entries || 1000) < 5000) opts.journal_max_entries = 5000;
            opts.model_version = storage.MODEL_VERSION;
            rebuildTrainedTop();
            storage.saveStats();
            storage.savePairsJournal();
            storage.saveTriplesJournal();
            storage.saveCtxJournal();
            storage.saveCommandsJournal();
            ctx.saveTrainedConfig();
        }

        function penalizeLastAction(keepFactor, maxAgeMs) {
            if (!lastLearned || (Date.now() - lastLearned.ts) > maxAgeMs) return;
            lastLearned.ops.forEach(([tbl, k, n]) => markov.bumpWeight(tbl, k, n, -(1 - keepFactor)));
            lastLearned = null;
            storage.scheduleLogs();
            storage.scheduleTriples();
            storage.scheduleCtx();
        }

        function recordCommandTrigger(commandId, source) {
            if (isPaused() || isDisposed) return;
            const opts = getOpts();
            const resolved = resolveDynamicCommand(commandId, storage.data.unresolvedCommands.matches);
            if (!resolved || !markov.isTrackable(resolved, opts)) return;

            const now = Date.now();
            // Command dialogs echo dispatch events within ~50-300ms; ignore duplicates.
            if (source === 'dialog' && lastRecord.source === 'dispatch' && (now - lastRecord.ts) < 800) return;
            if (resolved === lastRecord.cmd && source === lastRecord.source && (now - lastRecord.ts) < 400) return;
            lastRecord = { cmd: resolved, ts: now, source };

            if (window.PCMC_Commands && typeof window.PCMC_Commands.getAvailableCommands === 'function') {
                const available = window.PCMC_Commands.getAvailableCommands();
                if (Array.isArray(available) && available.length > 0 && !available.includes(resolved)) {
                    const unres = storage.data.unresolvedCommands;
                    if (!unres.unresolved) unres.unresolved = {};
                    unres.unresolved[resolved] = (unres.unresolved[resolved] || 0) + 1;
                    storage.scheduleUnresolved();
                }
            }

            const selState = window.PCMC_Selection ? window.PCMC_Selection.getState() : { counts: { empty: true }, subgroupId: 'empty', type: 'empty' };
            const subgroupId = selState.subgroupId || 'empty';
            const activeGroup = markov.getSelectionMainGroup(selState);

            const groups = storage.data.commandGroups;
            if (!Array.isArray(groups[resolved])) groups[resolved] = markov.heuristicClassifyCommand(resolved);
            if (!groups[resolved].includes(activeGroup)) {
                groups[resolved].push(activeGroup);
                storage.scheduleCommandGroups();
            }

            if (!storage.data.statsDB[subgroupId]) storage.data.statsDB[subgroupId] = {};
            storage.data.statsDB[subgroupId][resolved] = (storage.data.statsDB[subgroupId][resolved] || 0) + 1;

            const gapMs = (Number(opts.markov_session_gap_sec) || 300) * 1000;
            const { p1, p2 } = getPrevContext(storage.data.commandsJournal, now, gapMs);

            const journal = storage.data.commandsJournal;
            const last = journal.length > 0 ? journal[journal.length - 1] : null;
            if (last && last.command === resolved && p1) {
                last.count = (last.count || 1) + 1;
                last.ts = now;
            } else {
                journal.push({ command: resolved, count: 1, ts: now, sub: subgroupId, grp: activeGroup });
            }

            const maxEntries = Number(opts.journal_max_entries) || storage.DEFAULT_JOURNAL_OPTIONS.journal_max_entries;
            if (journal.length > maxEntries) journal.splice(0, journal.length - maxEntries);

            const allowRepeat = opts.markov_allow_repeat !== false;
            if (p1 && (allowRepeat || p1 !== resolved)) {
                const ops = markov.learnInto(storage.liveModel(), activeGroup, p1, p2, resolved, opts.markov_context !== false);
                lastLearned = ops ? { ops, ts: now } : null;
                markov.pruneModel(storage.liveModel(), opts);
                storage.scheduleTriples();
                storage.scheduleCtx();
            } else {
                lastLearned = null;
            }

            storage.scheduleStats();
            storage.scheduleLogs();
            rebuildTrainedTop(subgroupId);
        }

        function runBackgroundCategorization() {
            if (!window.PCMC_Commands || typeof window.PCMC_Commands.getAvailableCommands !== 'function') return;
            const allCmds = window.PCMC_Commands.getAvailableCommands();
            if (!Array.isArray(allCmds)) return;
            let changed = false;
            allCmds.forEach(cmd => {
                if (Array.isArray(storage.data.commandGroups[cmd])) return;
                const heur = markov.heuristicClassifyCommand(cmd);
                if (heur.length > 0) {
                    storage.data.commandGroups[cmd] = heur;
                    changed = true;
                }
            });
            if (changed) storage.saveCommandGroups();
        }

        function computeRecommendations(limit, contextOverride) {
            if (!limit || limit <= 0) return [];
            const opts = getOpts();
            const depth = opts.markov_depth === undefined ? 2 : opts.markov_depth;
            const useContext = opts.markov_context !== false;
            const allowRepeat = opts.markov_allow_repeat === true;
            const selState = window.PCMC_Selection ? window.PCMC_Selection.getState() : { type: 'empty', subgroupId: 'empty' };
            const activeGroup = markov.getSelectionMainGroup(selState);
            const subgroupId = selState.subgroupId || 'empty';

            const state = contextOverride ? {
                p1: contextOverride.p1 || null,
                p2: contextOverride.p2 || null,
                grp: contextOverride.grp || activeGroup,
                sub: contextOverride.sub || subgroupId
            } : Object.assign(
                getPrevContext(storage.data.commandsJournal, Date.now(), (Number(opts.markov_session_gap_sec) || 300) * 1000),
                { grp: activeGroup, sub: subgroupId }
            );

            const filterFn = (cmd) => {
                const allowed = storage.data.commandGroups[cmd];
                if (!Array.isArray(allowed) || allowed.length === 0) {
                    const heur = markov.heuristicClassifyCommand(cmd);
                    return heur.length === 0 || heur.includes(state.grp);
                }
                return allowed.includes(state.grp);
            };

            return markov.predictNext(state, storage.liveModel(), {
                depth, useContext, allowRepeat, filterFn, limit, gamma: 3, trackOpts: opts
            }).map((item, idx) => ({
                command: item.command,
                score: Math.round(item.score * 1000) / 1000,
                rank: idx + 1
            }));
        }

        function notifyRecommendationShown() {
            sessionShown++;
            storage.data.ctxJournal.meta.rec_shown = (storage.data.ctxJournal.meta.rec_shown || 0) + 1;
            storage.scheduleCtx();
        }

        function notifyRecommendationUsed(meta) {
            sessionUsed++;
            const m = storage.data.ctxJournal.meta;
            m.rec_used = (m.rec_used || 0) + 1;
            if (meta && meta.rank) {
                if (!m.rec_by_rank || typeof m.rec_by_rank !== 'object') m.rec_by_rank = {};
                m.rec_by_rank[meta.rank] = (m.rec_by_rank[meta.rank] || 0) + 1;
            }
            storage.scheduleCtx();
        }

        function getAccuracy() {
            const m = storage.data.ctxJournal.meta;
            const lifeShown = m.rec_shown || 0;
            const lifeUsed = m.rec_used || 0;
            return {
                session: { shown: sessionShown, used: sessionUsed, ctr: sessionShown > 0 ? sessionUsed / sessionShown : 0 },
                lifetime: {
                    shown: lifeShown,
                    used: lifeUsed,
                    ctr: lifeShown > 0 ? lifeUsed / lifeShown : 0,
                    byRank: Object.assign({}, m.rec_by_rank || {})
                }
            };
        }

        function resetSessionMetrics() {
            sessionShown = 0;
            sessionUsed = 0;
        }

        // Hook window.dispatchEvent (restored on dispose so hot reloads never stack wrappers).
        const originalDispatchEvent = window.dispatchEvent;
        const wrappedDispatchEvent = function (event) {
            if (event && typeof event.type === 'string') {
                const type = event.type;
                if (type === 'command:abort') penalizeLastAction(0.7, 8000);
                else if (type === 'edit:undo' || type === 'command:undo') penalizeLastAction(0.5, 20000);
                else if (markov.isTrackable(type, getOpts())) recordCommandTrigger(type, 'dispatch');
            }
            return originalDispatchEvent.apply(this, arguments);
        };
        window.dispatchEvent = wrappedDispatchEvent;

        const observer = new MutationObserver((mutations) => {
            for (const m of mutations) {
                if (m.type !== 'childList' || !m.addedNodes.length) continue;
                m.addedNodes.forEach(node => {
                    if (node.nodeType !== 1 || !node.tagName || !node.tagName.endsWith('-DIALOG')) return;
                    const cmd = getCommandNameFromTag(node.tagName);
                    if (cmd) trackTimer(() => recordCommandTrigger(cmd, 'dialog'), 50);
                });
            }
        });
        if (document.body) observer.observe(document.body, { childList: true, subtree: true });

        listen(window, 'beforeunload', () => storage.flushAll());

        migrateIfNeeded();
        if (markov.applyDecayAndPrune(storage.liveModel(), storage.data.ctxJournal.meta, getOpts(), Date.now())) {
            storage.savePairsJournal();
            storage.saveTriplesJournal();
            storage.saveCtxJournal();
        }
        trackTimer(runBackgroundCategorization, 3000);

        function dispose() {
            isDisposed = true;
            observer.disconnect();
            timers.forEach(id => clearTimeout(id));
            timers.clear();
            if (window.dispatchEvent === wrappedDispatchEvent) {
                window.dispatchEvent = originalDispatchEvent;
            }
            storage.flushAll();
        }

        return {
            isPaused,
            rebuildTrainedTop,
            computeRecommendations,
            notifyRecommendationShown,
            notifyRecommendationUsed,
            getAccuracy,
            resetSessionMetrics,
            evaluate: (kList, onProgress) => markov.evaluateOffline(storage.data.commandsJournal, getOpts(), kList, onProgress),
            dispose
        };
    }

    return { createAnalyticsTracker };
})();
