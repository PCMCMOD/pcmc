// #outliner/outliner_storage.js
// Единый слой персистентного хранения в Mods_data/Storage
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};
    const api = window.__plasticity_mods_api;
    const fs = api ? api.fs : null;
    const path = api ? api.path : null;

    let storageDir = null;

    function getStorageDir() {
        if (storageDir) return storageDir;
        if (api && api.env && api.env.modsData) {
            storageDir = path.join(api.env.modsData, 'Storage');
        } else if (api && api.env && api.env.data) {
            storageDir = path.join(api.env.data, 'Storage');
        } else if (typeof __dirname !== 'undefined' && path) {
            var cur = path.normalize(__dirname);
            while (cur && !cur.toLowerCase().endsWith('community_mods_collection')) {
                var parent = path.dirname(cur);
                if (parent === cur) break;
                cur = parent;
            }
            storageDir = path.resolve(cur, 'Mods_data', 'Storage');
        }
        if (storageDir && fs && !fs.existsSync(storageDir)) {
            try { fs.mkdirSync(storageDir, { recursive: true }); } catch (e) {}
        }
        return storageDir;
    }

    const memoryCache = new Map();
    const pendingWrites = new Map();
    let writeTimer = null;

    function safeClone(obj) {
        if (obj === null || obj === undefined) return obj;
        try {
            return typeof structuredClone === 'function' ? structuredClone(obj) : JSON.parse(JSON.stringify(obj));
        } catch (_) {
            return obj;
        }
    }

    const MODIFIER_FILES = ['modifiers_stack', 'subd_data', 'wireframe_data', 'mesh_preview_data'];

    // The injector answers {} for a missing file, so an empty object means there is no data.
    const isEmpty = (value) => value === null || value === undefined
        || (typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0);

    // One working copy per modifier file while a transaction runs, see Storage.transaction.
    let transactionDepth = 0;
    const workingFiles = new Map(); // fileKey -> { data, isDirty }
    const memo = new Map();

    function flushTransaction() {
        const dirty = Array.from(workingFiles).filter(([, file]) => file.isDirty);
        workingFiles.clear();
        memo.clear();
        dirty.forEach(([fileKey, file]) => Storage.set(fileKey, file.data));
    }

    const Storage = {
        /**
         * Runs a synchronous operation on many bodies. The editor's store copies a whole file on every read and write,
         * which took seconds on large groups. Here all reads and writes share one copy, written once at the end.
         */
        transaction: function (operation) {
            transactionDepth++;
            try {
                return operation();
            } finally {
                transactionDepth--;
                if (transactionDepth === 0) flushTransaction();
            }
        },

        /** Remembers a value until the end of the transaction. Outside of one it is computed every time. */
        memoize: function (key, compute) {
            if (transactionDepth === 0) return compute();
            if (!memo.has(key)) memo.set(key, compute());
            return memo.get(key);
        },

        /** Reads a file that another mod may have changed since our last read. */
        getFresh: function (fileKey, defaultValue = null) {
            memoryCache.delete(fileKey);
            return this.get(fileKey, defaultValue);
        },

        get: function (fileKey, defaultValue = null) {
            if (transactionDepth > 0 && MODIFIER_FILES.includes(fileKey)) {
                if (!workingFiles.has(fileKey)) {
                    const data = window.PCMC_Editor?.modifiers?.getLegacy ? window.PCMC_Editor.modifiers.getLegacy(fileKey, {}) : this.read(fileKey, {});
                    workingFiles.set(fileKey, { data: data || {}, isDirty: false });
                }
                return workingFiles.get(fileKey).data;
            }
            return this.read(fileKey, defaultValue);
        },

        read: function (fileKey, defaultValue = null) {
            if (MODIFIER_FILES.includes(fileKey) && typeof window.PCMC_Editor?.modifiers?.getLegacy === 'function') {
                return window.PCMC_Editor.modifiers.getLegacy(fileKey, defaultValue);
            }

            if (memoryCache.has(fileKey)) {
                return safeClone(memoryCache.get(fileKey));
            }

            let loaded = null;

            // 1. Попытка через api.storage
            if (api && api.storage && typeof api.storage.get === 'function') {
                try {
                    const res = api.storage.get(fileKey, null);
                    if (!isEmpty(res)) loaded = res;
                } catch (e) {}
            }

            // 2. Fallback через fs в Mods_data/Storage
            if (loaded === null) {
                const dir = getStorageDir();
                if (dir && fs && path) {
                    const targetPath = path.join(dir, `${fileKey}.json`);
                    if (fs.existsSync(targetPath)) {
                        try {
                            const raw = fs.readFileSync(targetPath, 'utf-8');
                            loaded = JSON.parse(raw);
                        } catch (e) {
                            console.error(`[PCMC] [Outliner_Groups] Error reading ${fileKey}.json:`, e);
                        }
                    }
                }
            }

            const finalVal = loaded !== null ? loaded : defaultValue;
            memoryCache.set(fileKey, safeClone(finalVal));
            return safeClone(finalVal);
        },

        _flushSync: function (fileKey) {
            const data = pendingWrites.get(fileKey);
            if (data === undefined) return;
            pendingWrites.delete(fileKey);

            if (api && api.storage && typeof api.storage.set === 'function') {
                try {
                    // Older injectors return nothing, only an explicit false means the write failed.
                    if (api.storage.set(fileKey, data) !== false) return;
                } catch (e) {
                    console.error(`[PCMC] [Outliner_Groups] api.storage failed for ${fileKey}, writing directly:`, e);
                }
            }

            const dir = getStorageDir();
            if (dir && fs && path) {
                const targetPath = path.join(dir, `${fileKey}.json`);
                try {
                    fs.writeFileSync(targetPath, JSON.stringify(data, null, 2), 'utf-8');
                } catch (e) {
                    console.error(`[PCMC] [Outliner_Groups] Error writing ${fileKey}.json:`, e);
                }
            }
        },

        flushAll: function () {
            if (writeTimer) {
                clearTimeout(writeTimer);
                writeTimer = null;
            }
            const keys = Array.from(pendingWrites.keys());
            keys.forEach(k => this._flushSync(k));
        },

        set: function (fileKey, data) {
            if (transactionDepth > 0 && MODIFIER_FILES.includes(fileKey)) {
                workingFiles.set(fileKey, { data, isDirty: true });
                return;
            }
            if (MODIFIER_FILES.includes(fileKey) && typeof window.PCMC_Editor?.modifiers?.setLegacy === 'function') {
                memoryCache.set(fileKey, safeClone(data));
                window.PCMC_Editor.modifiers.setLegacy(fileKey, data);
                return;
            }

            // Мгновенное обновление кэша в памяти (изолированная копия)
            memoryCache.set(fileKey, safeClone(data));
            pendingWrites.set(fileKey, data);

            // Отложенный батчевый сброс на диск
            clearTimeout(writeTimer);
            writeTimer = setTimeout(() => {
                this.flushAll();
            }, 150);
        },

        // Миграция данных из localStorage (для плавного перехода без потери пресетов)
        migrateFromLocalStorage: function (localKey, storageFileKey) {
            try {
                if (isEmpty(this.get(storageFileKey, null))) {
                    const localRaw = localStorage.getItem(localKey);
                    if (localRaw) {
                        const parsed = JSON.parse(localRaw);
                        this.set(storageFileKey, parsed);
                        localStorage.removeItem(localKey);
                        console.log(`[PCMC] [Outliner_Groups] Migrated ${localKey} to Mods_data/Storage/${storageFileKey}.json`);
                    }
                }
            } catch (e) {
                console.error(`[PCMC] [Outliner_Groups] Migration of ${localKey} failed:`, e);
            }
        }
    };

    if (typeof window !== 'undefined') {
        window.addEventListener('beforeunload', () => {
            try { Storage.flushAll(); } catch (_) {}
        });
    }

    S.Storage = Storage;
})();

