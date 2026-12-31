/**
 * Workflow Analytics — Storage & Validation Module
 * Manages analytics journals in Mods_data/Storage/Workflow_Analytics/
 * with corrupt-file quarantine, compact journal serialization, and debounced flushing.
 */
return (function () {
    'use strict';

    const DEFAULT_JOURNAL_OPTIONS = {
        journal_reset_interval: 'month',
        journal_max_entries: 5000,
        ram_buffer_delay: 10000,
        last_journal_reset_time: 0,
        markov_context: true,
        markov_half_life_days: 30,
        markov_session_gap_sec: 300,
        markov_gamma: 3,
        markov_allow_repeat: true,
        markov_min_weight: 0.05,
        markov_max_pair_keys: 2000,
        markov_max_triple_keys: 4000,
        track_prefixes: ['command:']
    };

    const MODEL_VERSION = 2;

    function createEmptyCtxJournal() {
        return {
            version: 1,
            pairs: {},
            triples: {},
            meta: { last_decay_ts: 0, rec_shown: 0, rec_used: 0, rec_by_rank: {} }
        };
    }

    function createEmptyUnresolved() {
        return { unresolved: {}, matches: {} };
    }

    /** Creates a debounced saver registered for flush/cancel lifecycle calls. */
    function createDebouncedSaver(saveFn, getDelayMs, registry) {
        let timer = null;
        const entry = {
            schedule() {
                if (timer) clearTimeout(timer);
                const delay = getDelayMs();
                if (delay <= 0) {
                    timer = null;
                    saveFn();
                    return;
                }
                timer = setTimeout(() => {
                    timer = null;
                    saveFn();
                }, delay);
            },
            flush() {
                if (!timer) return;
                clearTimeout(timer);
                timer = null;
                saveFn();
            },
            cancel() {
                if (!timer) return;
                clearTimeout(timer);
                timer = null;
            }
        };
        registry.push(entry);
        return entry;
    }

    /** Validates imported stats DB: subgroup -> { command: finite non-negative number }. */
    function sanitizeStatsDB(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        const out = {};
        for (const sub of Object.keys(raw)) {
            const bucket = raw[sub];
            if (!bucket || typeof bucket !== 'object' || Array.isArray(bucket)) continue;
            const cleanBucket = {};
            for (const cmd of Object.keys(bucket)) {
                const count = Number(bucket[cmd]);
                if (cmd && Number.isFinite(count) && count >= 0) {
                    cleanBucket[cmd] = count;
                }
            }
            if (Object.keys(cleanBucket).length > 0) out[sub] = cleanBucket;
        }
        return out;
    }

    /** Validates a transition weight table: key -> { nextCmd: positive number }. */
    function sanitizeWeightTable(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
        const out = {};
        for (const key of Object.keys(raw)) {
            const row = raw[key];
            if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
            const cleanRow = {};
            for (const next of Object.keys(row)) {
                const w = Number(row[next]);
                if (next && Number.isFinite(w) && w > 0) cleanRow[next] = w;
            }
            if (Object.keys(cleanRow).length > 0) out[key] = cleanRow;
        }
        return out;
    }

    /** Validates imported commands journal array entries. */
    function sanitizeJournal(raw) {
        if (!Array.isArray(raw)) return [];
        const out = [];
        for (const e of raw) {
            if (!e || typeof e !== 'object' || typeof e.command !== 'string' || !e.command) continue;
            out.push({
                command: e.command,
                count: Number.isFinite(Number(e.count)) && Number(e.count) > 0 ? Math.floor(Number(e.count)) : 1,
                ts: Number.isFinite(Number(e.ts)) ? Number(e.ts) : 0,
                sub: typeof e.sub === 'string' && e.sub ? e.sub : 'empty',
                grp: typeof e.grp === 'string' && e.grp ? e.grp : 'empty'
            });
        }
        return out;
    }

    /** Validates imported Markov bundle (pairs, triples, optional ctx and journal). */
    function sanitizeMarkovBundle(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
        if (!raw.pairs || typeof raw.pairs !== 'object' || Array.isArray(raw.pairs)) return null;
        if (!raw.triples || typeof raw.triples !== 'object' || Array.isArray(raw.triples)) return null;
        const rawCtx = (raw.ctx && typeof raw.ctx === 'object' && !Array.isArray(raw.ctx)) ? raw.ctx : {};
        const rawMeta = (rawCtx.meta && typeof rawCtx.meta === 'object' && !Array.isArray(rawCtx.meta)) ? rawCtx.meta : {};
        return {
            pairs: sanitizeWeightTable(raw.pairs),
            triples: sanitizeWeightTable(raw.triples),
            ctx: {
                version: 1,
                pairs: sanitizeWeightTable(rawCtx.pairs),
                triples: sanitizeWeightTable(rawCtx.triples),
                meta: {
                    last_decay_ts: Number.isFinite(Number(rawMeta.last_decay_ts)) ? Number(rawMeta.last_decay_ts) : 0,
                    rec_shown: Number.isFinite(Number(rawMeta.rec_shown)) ? Math.max(0, Math.floor(Number(rawMeta.rec_shown))) : 0,
                    rec_used: Number.isFinite(Number(rawMeta.rec_used)) ? Math.max(0, Math.floor(Number(rawMeta.rec_used))) : 0,
                    rec_by_rank: (rawMeta.rec_by_rank && typeof rawMeta.rec_by_rank === 'object' && !Array.isArray(rawMeta.rec_by_rank))
                        ? Object.assign({}, rawMeta.rec_by_rank)
                        : {}
                }
            },
            journal: sanitizeJournal(raw.journal)
        };
    }

    /** Validates imported trained config using the host item sanitizer. */
    function sanitizeTrainedBundle(raw, sanitizeItems, isPlainObject) {
        if (!isPlainObject(raw)) return null;
        const out = { options: isPlainObject(raw.options) ? Object.assign({}, raw.options) : {} };
        for (const key of Object.keys(raw)) {
            if (key === 'options' || !Array.isArray(raw[key])) continue;
            out[key] = sanitizeItems(raw[key]);
        }
        return out;
    }

    /** Creates the storage manager bound to Smart Context Menu's filesystem helpers and trained config. */
    function createAnalyticsStorage(ctx) {
        const { api, storageDir, analyticsDir, trainedConfigFile, readJsonObject, quarantineBroken, isPlainObject, sanitizeItems } = ctx;

        if (!api.fs.existsSync(analyticsDir)) {
            try { api.fs.mkdirSync(analyticsDir, { recursive: true }); }
            catch (e) { console.error('[PCMC] [SCM:Analytics] Error creating storage folder:', e); }
        }

        const files = {
            stats: api.path.join(analyticsDir, 'workflow_analytics_data.json'),
            commandsJournal: api.path.join(analyticsDir, 'workflow_commands_journal.json'),
            pairsJournal: api.path.join(analyticsDir, 'workflow_pairs_journal.json'),
            triplesJournal: api.path.join(analyticsDir, 'workflow_triples_journal.json'),
            contextJournal: api.path.join(analyticsDir, 'workflow_context_journal.json'),
            unresolved: api.path.join(analyticsDir, 'workflow_unresolved_commands.json'),
            commandGroups: api.path.join(analyticsDir, 'workflow_commands_groups.json')
        };

        // Files that failed to parse are kept intact so a later save never erases recoverable user data.
        const brokenFiles = new Set();
        const savers = [];

        const data = {
            statsDB: {},
            commandsJournal: [],
            pairsJournal: {},
            triplesJournal: {},
            ctxJournal: createEmptyCtxJournal(),
            unresolvedCommands: createEmptyUnresolved(),
            commandGroups: {}
        };

        function readSafeObject(filePath) {
            const res = readJsonObject(filePath);
            if (res.broken) {
                brokenFiles.add(filePath);
                quarantineBroken(filePath);
                return null;
            }
            return res.data;
        }

        function readSafeArray(filePath) {
            try {
                if (!api.fs.existsSync(filePath)) return [];
                const parsed = JSON.parse(api.fs.readFileSync(filePath, 'utf-8'));
                if (!Array.isArray(parsed)) {
                    brokenFiles.add(filePath);
                    quarantineBroken(filePath);
                    return [];
                }
                return sanitizeJournal(parsed);
            } catch (e) {
                brokenFiles.add(filePath);
                quarantineBroken(filePath);
                return [];
            }
        }

        function writeSafe(filePath, payload, pretty) {
            if (brokenFiles.has(filePath)) return false;
            try {
                const text = pretty ? JSON.stringify(payload, null, 2) : JSON.stringify(payload);
                api.fs.writeFileSync(filePath, text, 'utf-8');
                return true;
            } catch (e) {
                console.error('[PCMC] [SCM:Analytics] Error writing ' + api.path.basename(filePath) + ':', e);
                return false;
            }
        }

        function backupStorageOnce() {
            try {
                const dir = api.path.join(analyticsDir, 'backup_v' + MODEL_VERSION);
                if (api.fs.existsSync(dir)) return;
                api.fs.mkdirSync(dir, { recursive: true });
                api.fs.readdirSync(analyticsDir)
                    .filter(f => /^workflow_.*\.json$/.test(f))
                    .forEach(f => api.fs.copyFileSync(api.path.join(analyticsDir, f), api.path.join(dir, f)));
                if (api.fs.existsSync(trainedConfigFile)) {
                    api.fs.copyFileSync(trainedConfigFile, api.path.join(dir, 'smart_context_menu_trained_config.json'));
                }
            } catch (e) {
                console.error('[PCMC] [SCM:Analytics] Backup failed:', e);
            }
        }

        function getDelayMs() {
            const opts = (ctx.getTrainedConfig() && ctx.getTrainedConfig().options) || {};
            const delay = opts.ram_buffer_delay;
            return Number.isFinite(Number(delay)) && Number(delay) >= 0 ? Number(delay) : DEFAULT_JOURNAL_OPTIONS.ram_buffer_delay;
        }

        function saveStats() { return writeSafe(files.stats, data.statsDB, true); }
        function saveCommandsJournal() { return writeSafe(files.commandsJournal, data.commandsJournal, false); }
        function savePairsJournal() { return writeSafe(files.pairsJournal, data.pairsJournal, false); }
        function saveTriplesJournal() { return writeSafe(files.triplesJournal, data.triplesJournal, false); }
        function saveCtxJournal() { return writeSafe(files.contextJournal, data.ctxJournal, false); }
        function saveUnresolved() { return writeSafe(files.unresolved, data.unresolvedCommands, true); }
        function saveCommandGroups() { return writeSafe(files.commandGroups, data.commandGroups, false); }

        const saversMap = {
            stats: createDebouncedSaver(saveStats, getDelayMs, savers),
            logs: createDebouncedSaver(() => { saveCommandsJournal(); savePairsJournal(); }, getDelayMs, savers),
            triples: createDebouncedSaver(saveTriplesJournal, getDelayMs, savers),
            ctx: createDebouncedSaver(saveCtxJournal, getDelayMs, savers),
            unresolved: createDebouncedSaver(saveUnresolved, getDelayMs, savers),
            commandGroups: createDebouncedSaver(saveCommandGroups, getDelayMs, savers),
            trained: createDebouncedSaver(() => ctx.saveTrainedConfig(), getDelayMs, savers)
        };

        function ensureTrainedDefaults() {
            const tc = ctx.getTrainedConfig();
            if (!isPlainObject(tc.options)) tc.options = {};
            Object.keys(DEFAULT_JOURNAL_OPTIONS).forEach(k => {
                if (tc.options[k] === undefined) tc.options[k] = DEFAULT_JOURNAL_OPTIONS[k];
            });
            return tc.options;
        }

        function shouldResetJournal(opts, now) {
            const interval = opts.journal_reset_interval || 'month';
            const lastReset = opts.last_journal_reset_time || 0;
            if (interval === 'session') return true;
            const diff = now - lastReset;
            if (interval === 'hour') return diff >= 3600000;
            if (interval === 'day') return diff >= 86400000;
            if (interval === 'week') return diff >= 604800000;
            if (interval === 'month') return diff >= 2592000000;
            return false;
        }

        function loadAll() {
            const opts = ensureTrainedDefaults();

            const groups = readSafeObject(files.commandGroups);
            if (groups) {
                Object.keys(groups).forEach(cmd => {
                    if (Array.isArray(groups[cmd])) data.commandGroups[cmd] = groups[cmd].filter(g => typeof g === 'string');
                });
            }

            const stats = readSafeObject(files.stats);
            if (stats) data.statsDB = sanitizeStatsDB(stats) || {};

            const pairs = readSafeObject(files.pairsJournal);
            if (pairs) data.pairsJournal = sanitizeWeightTable(pairs);

            const triples = readSafeObject(files.triplesJournal);
            if (triples) data.triplesJournal = sanitizeWeightTable(triples);

            const rawCtx = readSafeObject(files.contextJournal);
            if (rawCtx) {
                data.ctxJournal = {
                    version: 1,
                    pairs: sanitizeWeightTable(rawCtx.pairs),
                    triples: sanitizeWeightTable(rawCtx.triples),
                    meta: Object.assign(createEmptyCtxJournal().meta, isPlainObject(rawCtx.meta) ? rawCtx.meta : {})
                };
            }

            const rawUnres = readSafeObject(files.unresolved);
            if (rawUnres) {
                if (isPlainObject(rawUnres.unresolved) || isPlainObject(rawUnres.matches)) {
                    data.unresolvedCommands = {
                        unresolved: isPlainObject(rawUnres.unresolved) ? rawUnres.unresolved : {},
                        matches: isPlainObject(rawUnres.matches) ? rawUnres.matches : {}
                    };
                } else {
                    data.unresolvedCommands = { unresolved: rawUnres, matches: {} };
                }
            }

            const now = Date.now();
            if (shouldResetJournal(opts, now)) {
                data.commandsJournal = [];
                opts.last_journal_reset_time = now;
                saveCommandsJournal();
                ctx.saveTrainedConfig();
            } else {
                data.commandsJournal = readSafeArray(files.commandsJournal);
            }
        }

        function liveModel() {
            return {
                pairs: data.pairsJournal,
                triples: data.triplesJournal,
                ctxPairs: data.ctxJournal.pairs,
                ctxTriples: data.ctxJournal.triples,
                stats: data.statsDB,
                journal: data.commandsJournal
            };
        }

        function flushAll() { savers.forEach(s => s.flush()); }
        function cancelAll() { savers.forEach(s => s.cancel()); }

        return {
            MODEL_VERSION,
            DEFAULT_JOURNAL_OPTIONS,
            data,
            files,
            brokenFiles,
            liveModel,
            loadAll,
            backupStorageOnce,
            ensureTrainedDefaults,
            saveStats,
            saveCommandsJournal,
            savePairsJournal,
            saveTriplesJournal,
            saveCtxJournal,
            saveUnresolved,
            saveCommandGroups,
            scheduleStats: () => saversMap.stats.schedule(),
            scheduleLogs: () => saversMap.logs.schedule(),
            scheduleTriples: () => saversMap.triples.schedule(),
            scheduleCtx: () => saversMap.ctx.schedule(),
            scheduleUnresolved: () => saversMap.unresolved.schedule(),
            scheduleCommandGroups: () => saversMap.commandGroups.schedule(),
            scheduleTrained: () => saversMap.trained.schedule(),
            flushAll,
            cancelAll,
            createEmptyCtxJournal,
            createEmptyUnresolved,
            sanitizeStatsDB,
            sanitizeMarkovBundle,
            sanitizeTrainedBundle: (raw) => sanitizeTrainedBundle(raw, sanitizeItems, isPlainObject)
        };
    }

    return {
        MODEL_VERSION,
        DEFAULT_JOURNAL_OPTIONS,
        createEmptyCtxJournal,
        createEmptyUnresolved,
        createAnalyticsStorage,
        sanitizeStatsDB,
        sanitizeMarkovBundle
    };
})();
