// #outliner/outliner_modifier_rules.js
// The single place that decides which modifier a body has and whether it is on.
//
//  1. A modifier on a group acts on every body below it, at any depth.
//  2. If several groups above have the same modifier, the outermost one rules ("the governor").
//  3. A body's own modifier (added to the body, or detached with the lock) obeys nobody:
//     group actions neither change nor delete it. Attaching it back returns it to the governor.
//  4. On/off belongs to the group itself. It is never guessed from neighbouring bodies,
//     except once, for groups saved before version 2.5.0.
//  5. A body that leaves the group loses what the group gave and keeps what is its own.
//  6. A body that passes to another group (moved, or the governor changed) takes that group's settings.
(function () {
    'use strict';

    const S = window.__PCMC_Outliner = window.__PCMC_Outliner || {};

    const MODIFIERS = {
        subd: {
            fileKey: 'SUBD_DATA_FILE', file: 'subd_data', types: ['solid', 'sheet'],
            defaults: { level: 3, isWireframeOn: false, isCageWireframeOn: false, cageMode: 'cage-transparent', previewOpacity: 1.0, bakeMode: 'trash' }
        },
        wireframe: { fileKey: 'WIREFRAME_DATA_FILE', file: 'wireframe_data', types: ['solid', 'sheet', 'curve'], defaults: {} },
        mesh_preview: {
            fileKey: 'MESH_PREVIEW_DATA_FILE', file: 'mesh_preview_data', types: ['solid', 'sheet'],
            defaults: { color: '#00ff88', opacity: 0.95, isAdvanced: false, meshType: 'quads', chordTol: 0.01, angleTol: 25 }
        }
    };
    const IDS = Object.keys(MODIFIERS);

    // Used only when the editor mod's store is missing.
    const sessionGroupStates = new Map();

    const isManaged = (modId) => Object.hasOwn(MODIFIERS, modId);
    const stacks = () => S.ModifierStackManager;

    // ---------- Body records ----------

    const readFile = (modId) => {
        const { fileKey, file } = MODIFIERS[modId];
        const name = S.CONFIG[fileKey] || file;
        const data = S.Storage.get(name, { modifiers: {} }) || {};
        data.modifiers = data.modifiers || {};
        return { name, data };
    };
    const recordKey = (dbKey) => `${S.getDocKey()}:${dbKey}`;

    function getRecord(dbKey, modId) {
        return isManaged(modId) ? (readFile(modId).data.modifiers[recordKey(dbKey)] || null) : null;
    }

    function setRecord(dbKey, modId, record) {
        const { name, data } = readFile(modId);
        if (record) data.modifiers[recordKey(dbKey)] = record;
        else delete data.modifiers[recordKey(dbKey)];
        S.Storage.set(name, data);
    }

    const isDetached = (dbKey, modId) => !!getRecord(dbKey, modId)?.isIndependent;

    function getBodyType(body) {
        if (body.type) return body.type;
        const name = body.model?.constructor?.name || body.item?.model?.constructor?.name || '';
        if (/Sheet/.test(name)) return 'sheet';
        return /Wire|Curve/.test(name) ? 'curve' : 'solid';
    }

    const accepts = (body, modId) => isManaged(modId) && MODIFIERS[modId].types.includes(getBodyType(body));

    // ---------- Groups ----------

    /** The outermost group above that has this modifier, or null. */
    function getGovernor(info, modId, ancestors = S.getAncestorGroups(info)) {
        return ancestors.findLast((group) => stacks().getDirectGroupStack(group).includes(modId)) || null;
    }

    /** The SubD file also carries the group's record, and writing the file without it would erase the record. */
    function mirrorSubdState(group, modId, state) {
        if (modId !== 'subd') return;
        const { name, data } = readFile(modId);
        const key = `${S.getDocKey()}:group:id:${group.id}`;
        if (state) data.modifiers[key] = state;
        else delete data.modifiers[key];
        S.Storage.set(name, data);
    }

    const stateKey = (groupId, modId) => `${S.getDocKey()}:${groupId}:${modId}`;

    function inferGroupEnabled(group, modId) {
        const records = S.getGroupBodies(group, MODIFIERS[modId].types)
            .map((body) => getRecord(body.dbKey, modId))
            .filter((record) => record && !record.isIndependent);
        return records.length === 0 || records.some((record) => record.enabled);
    }

    function isGroupEnabled(group, modId) {
        const store = window.PCMC_Modifiers;
        const state = store?.getGroupModifier ? store.getGroupModifier(group.id, modId) : sessionGroupStates.get(stateKey(group.id, modId));
        if (typeof state?.groupEnabled === 'boolean') return state.groupEnabled;
        const enabled = inferGroupEnabled(group, modId);
        setGroupState(group, modId, enabled);
        return enabled;
    }

    function setGroupState(group, modId, enabled) {
        if (!group.id || !isManaged(modId)) return;
        const store = window.PCMC_Modifiers;
        if (store?.setGroupModifier) store.setGroupModifier(group.id, modId, { groupEnabled: enabled });
        else sessionGroupStates.set(stateKey(group.id, modId), { groupEnabled: enabled });
        if (store?.setGroupModifier) mirrorSubdState(group, modId, { groupEnabled: enabled });
    }

    function clearGroupState(group, modId) {
        sessionGroupStates.delete(stateKey(group.id, modId));
        if (!group.id) return;
        window.PCMC_Modifiers?.removeGroupModifier?.(group.id, modId);
        mirrorSubdState(group, modId, null);
    }

    /** Switches a modifier of the group for all bodies that obey it. Ignored when a group above governs it. */
    function setGroupEnabled(group, modId, enabled) {
        if (!group.id || getGovernor(group, modId)) return;
        setGroupState(group, modId, enabled);
    }

    // ---------- Engines ----------

    /** SubD keeps a live mesh per body, the other two are drawn by applyVisibility from the records. */
    function driveSubd(body, record) {
        const engine = window.PCMC_SubD;
        if (!engine) return;
        const { dbKey } = body;
        if (!record?.enabled) {
            if (engine.hasModifier?.(dbKey)) engine.removeModifier?.(dbKey);
            return;
        }
        // During the global pause nothing new is drawn, syncEngines does it on resume.
        if (stacks().isGlobalPaused) return;
        engine.applyBody?.(dbKey);
        engine.setLevel?.(record.level, dbKey);
        engine.setWireframe?.(!!record.isWireframeOn, dbKey);
        engine.setCageWireframe?.(!!record.isCageWireframeOn, dbKey);
        engine.setCageMode?.(record.cageMode, dbKey);
        engine.setOpacity?.(record.previewOpacity, dbKey);
        engine.setBakeMode?.(record.bakeMode, dbKey);
    }

    function writeRecord(body, modId, record) {
        setRecord(body.dbKey, modId, record);
        if (modId !== 'subd') return;
        driveSubd(body, record);
        // The engine reports every step back and those reports rewrite the record.
        setRecord(body.dbKey, modId, record);
    }

    /** Draws what was added or switched during the pause and drops what was removed. */
    function syncEngines(bodies) {
        bodies.forEach((body) => {
            const record = getRecord(body.dbKey, 'subd');
            if (!!window.PCMC_SubD?.hasModifier?.(body.dbKey) !== !!record?.enabled) driveSubd(body, record);
        });
    }

    // ---------- Own stack of a body ----------

    function getOwnStack(body) {
        const stack = stacks().readStacks()[recordKey(body.dbKey)];
        return Array.isArray(stack) ? stack : [];
    }

    function setInOwnStack(body, modId, isIn) {
        const own = getOwnStack(body);
        if (own.includes(modId) === isIn) return;
        stacks().setStack({ dbKey: body.dbKey }, isIn ? [modId, ...own] : own.filter((id) => id !== modId));
    }

    // ---------- Transitions ----------

    /**
     * Settings for a body that starts obeying the group: the same as its neighbours that obey this group.
     * Neighbours ruled by an inner group are skipped, their settings belong to that group.
     */
    function getGroupSettings(group, modId, dbKey) {
        const neighbour = S.Storage.memoize(`settings:${group.id}:${modId}`, () => S.getGroupBodies(group, MODIFIERS[modId].types)
            .filter((body) => String(body.dbKey) !== String(dbKey))
            .map((body) => getRecord(body.dbKey, modId))
            .find((record) => record && !record.isIndependent && record.governorId === group.id));
        const { governorId, ...settings } = neighbour || {};
        return { ...MODIFIERS[modId].defaults, ...settings };
    }

    /** Records before 2.5.1 and records rewritten by a module carry no governor, so they are taken as the current one. */
    const isFromOtherGovernor = (record, governor) => record.governorId !== undefined && record.governorId !== governor.id;

    function obey(body, modId, governor, hasMoved) {
        const record = getRecord(body.dbKey, modId);
        const enabled = isGroupEnabled(governor, modId);
        // A body that was ruled by another group takes the settings of the new one, as if it moved.
        const isNewToGovernor = hasMoved || !record || isFromOtherGovernor(record, governor);
        if (!isNewToGovernor && !!record.enabled === enabled) {
            if (record.governorId !== governor.id) setRecord(body.dbKey, modId, { ...record, governorId: governor.id });
            return false;
        }
        const settings = isNewToGovernor ? getGroupSettings(governor, modId, body.dbKey) : record;
        writeRecord(body, modId, {
            ...MODIFIERS[modId].defaults, ...settings,
            versionId: body.versionId ?? null, enabled, isIndependent: false, governorId: governor.id
        });
        return true;
    }

    /** Brings one modifier of one body in line with the rules. @returns {boolean} Whether anything changed. */
    function settle(body, modId, ancestors, hasMoved) {
        if (!accepts(body, modId)) return false;
        const record = getRecord(body.dbKey, modId);
        if (record?.isIndependent) {
            setInOwnStack(body, modId, true);
            return false;
        }
        const governor = getGovernor(body, modId, ancestors);
        if (governor) return obey(body, modId, governor, hasMoved);
        if (record) {
            setInOwnStack(body, modId, false);
            writeRecord(body, modId, null);
            return true;
        }
        if (!getOwnStack(body).includes(modId)) return false;
        // Versions before 2.5.0 lost the record of an own modifier when it was switched off.
        setRecord(body.dbKey, modId, { ...MODIFIERS[modId].defaults, enabled: false, isIndependent: true });
        return true;
    }

    function settleBody(body, ancestors, hasMoved) {
        return IDS.filter((modId) => settle(body, modId, ancestors, hasMoved)).length > 0;
    }

    /** Makes the modifier the body's own. Without `enabled` the body keeps looking as it does now. */
    function detach(body, modId, enabled) {
        const record = getRecord(body.dbKey, modId);
        const { governorId, ...own } = record || {};
        const next = { ...MODIFIERS[modId].defaults, ...own, versionId: body.versionId ?? null, isIndependent: true };
        next.enabled = enabled ?? !!record?.enabled;
        setInOwnStack(body, modId, true);
        if (!!record?.enabled === next.enabled) setRecord(body.dbKey, modId, next);
        else writeRecord(body, modId, next);
    }

    /** Gives the body back to its group. The group's settings replace the body's. */
    function attach(body, modId) {
        setInOwnStack(body, modId, false);
        setRecord(body.dbKey, modId, null);
        settle(body, modId, S.getAncestorGroups(body), true);
    }

    function removeOwn(body, modId) {
        setInOwnStack(body, modId, false);
        writeRecord(body, modId, null);
    }

    /** Switches a modifier the body owns. */
    function setOwnEnabled(body, modId, enabled) {
        const record = getRecord(body.dbKey, modId);
        if (record?.isIndependent && !!record.enabled !== enabled) writeRecord(body, modId, { ...record, enabled });
    }

    S.ModifierRules = {
        IDS, isManaged, accepts, getRecord, isDetached, getGovernor,
        isGroupEnabled, setGroupEnabled, setGroupState, clearGroupState,
        settleBody, detach, attach, removeOwn, setOwnEnabled, syncEngines
    };
})();
