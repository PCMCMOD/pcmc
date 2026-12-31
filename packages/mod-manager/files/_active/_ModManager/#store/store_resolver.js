/**
 * @fileoverview Pure dependency, conflict, and batch-update resolver for PCMC Store.
 * Handles topological installation order, cycle detection, symmetric conflict checks,
 * reverse-dependency uninstall guards, and pinned-package filtering.
 */
'use strict';

const INSTALLED_STATUSES = new Set(['installed', 'installed_local', 'update_available', 'modified', 'local_diff', 'local_only']);

/** True when a computed package status means the package is present on disk. */
function isInstalledStatus(info) {
    return !!(info && INSTALLED_STATUSES.has(info.status));
}

/** Normalizes hard package dependency IDs from a package manifest. */
function getRequiredIds(pkg) {
    if (!pkg || !pkg.requires) return [];
    const raw = pkg.requires.packages;
    if (Array.isArray(raw)) return raw.filter((x) => typeof x === 'string' && x.trim());
    if (raw && typeof raw === 'object') return Object.keys(raw);
    return [];
}

/** Normalizes soft recommended package IDs from a package manifest. */
function getRecommendedIds(pkg) {
    return Array.isArray(pkg && pkg.recommends)
        ? pkg.recommends.filter((x) => typeof x === 'string' && x.trim())
        : [];
}

/** Normalizes conflicting package IDs from a package manifest. */
function getConflictIds(pkg) {
    return Array.isArray(pkg && pkg.conflicts)
        ? pkg.conflicts.filter((x) => typeof x === 'string' && x.trim())
        : [];
}

/** Checks symmetric conflicts between a candidate package set and currently installed packages. */
function findConflicts(plannedIds, pkgMap, statusMap) {
    const plannedSet = new Set(plannedIds);
    const conflicts = [];
    const seen = new Set();

    const record = (pkgId, conflictId) => {
        const key = [pkgId, conflictId].sort().join('::');
        if (seen.has(key)) return;
        seen.add(key);
        conflicts.push({
            pkgId,
            conflictId,
            conflictPkg: pkgMap.get(conflictId) || null,
        });
    };

    for (const id of plannedIds) {
        const pkg = pkgMap.get(id);
        if (!pkg) continue;
        getConflictIds(pkg).forEach((cid) => {
            if (plannedSet.has(cid) || isInstalledStatus(statusMap.get(cid))) {
                record(id, cid);
            }
        });
    }

    for (const [otherId, otherPkg] of pkgMap.entries()) {
        if (plannedSet.has(otherId) || !isInstalledStatus(statusMap.get(otherId))) continue;
        getConflictIds(otherPkg).forEach((cid) => {
            if (plannedSet.has(cid)) record(cid, otherId);
        });
    }

    return conflicts;
}

/**
 * Resolves the full installation plan for `targetId`:
 * - `orderedInstall`: packages to install/update in dependency-first order
 * - `missingFromCatalog`: required IDs absent from all enabled repositories
 * - `conflicts`: symmetric conflicts with already installed or planned packages
 * - `recommends`: uninstalled soft-recommended packages
 */
function resolveInstallPlan(targetId, pkgMap, statusMap) {
    const target = pkgMap.get(targetId);
    if (!target) {
        return { orderedInstall: [], missingFromCatalog: [targetId], conflicts: [], recommends: [] };
    }

    const ordered = [];
    const missingFromCatalog = [];
    const visiting = new Set();
    const visited = new Set();

    function visit(id, isRoot) {
        if (visited.has(id) || visiting.has(id)) return;
        const pkg = pkgMap.get(id);
        if (!pkg) {
            if (!missingFromCatalog.includes(id)) missingFromCatalog.push(id);
            return;
        }
        visiting.add(id);
        getRequiredIds(pkg).forEach((depId) => {
            const depStatus = statusMap.get(depId);
            if (!isInstalledStatus(depStatus)) visit(depId, false);
        });
        visiting.delete(id);
        visited.add(id);
        if (isRoot || !isInstalledStatus(statusMap.get(id))) {
            ordered.push(pkg);
        }
    }

    visit(targetId, true);

    const plannedIds = ordered.map((p) => p.id);
    const conflicts = findConflicts(plannedIds, pkgMap, statusMap);
    const recommends = getRecommendedIds(target)
        .filter((rid) => !isInstalledStatus(statusMap.get(rid)) && !plannedIds.includes(rid))
        .map((rid) => pkgMap.get(rid))
        .filter(Boolean);

    return { orderedInstall: ordered, missingFromCatalog, conflicts, recommends };
}

/** Returns installed packages that declare `targetId` as a hard requirement. */
function resolveReverseDeps(targetId, pkgMap, statusMap) {
    const dependents = [];
    for (const [id, pkg] of pkgMap.entries()) {
        if (id === targetId || !isInstalledStatus(statusMap.get(id))) continue;
        if (getRequiredIds(pkg).includes(targetId)) dependents.push(pkg);
    }
    return dependents;
}

/** Returns packages in `targetSet` sorted in topological dependency order (dependencies first). */
function topoOrderSubset(packages, pkgMap, targetSet) {
    const ordered = [];
    const visited = new Set();
    const visiting = new Set();

    function visit(id) {
        if (visited.has(id) || visiting.has(id) || !targetSet.has(id)) return;
        visiting.add(id);
        const pkg = pkgMap.get(id);
        if (pkg) getRequiredIds(pkg).forEach((depId) => visit(depId));
        visiting.delete(id);
        visited.add(id);
        if (pkg) ordered.push(pkg);
    }

    packages.forEach((p) => visit(p.id));
    return ordered;
}

/**
 * Collects all non-pinned packages with `update_available` in topological dependency order,
 * ensuring core/library packages update before mods that rely on them.
 */
function collectBatchUpdates(packages, statusMap, pinnedIds = new Set()) {
    const pkgMap = new Map(packages.map((p) => [p.id, p]));
    const outdatedSet = new Set(packages.filter((p) => {
        if (pinnedIds.has(p.id)) return false;
        const info = statusMap.get(p.id);
        return info && info.status === 'update_available';
    }).map((p) => p.id));

    return topoOrderSubset(packages, pkgMap, outdatedSet);
}

/**
 * Collects all non-pinned, uninstalled catalog packages that have no conflicts or missing
 * external dependencies, ordered topologically so dependencies install before dependents.
 */
function collectBatchInstalls(packages, statusMap, pinnedIds = new Set()) {
    const pkgMap = new Map(packages.map((p) => [p.id, p]));
    const candidates = packages.filter((p) => {
        if (!p || p._localOnly || pinnedIds.has(p.id)) return false;
        const info = statusMap.get(p.id);
        return info && info.status === 'not_installed';
    });

    const acceptedIds = new Set();
    const skipped = [];
    for (const pkg of candidates) {
        const plan = resolveInstallPlan(pkg.id, pkgMap, statusMap);
        if (plan.missingFromCatalog.length > 0 || plan.conflicts.length > 0) {
            skipped.push(pkg);
            continue;
        }
        const conflictsWithAccepted = findConflicts([pkg.id, ...acceptedIds], pkgMap, statusMap);
        if (conflictsWithAccepted.length > 0) {
            skipped.push(pkg);
            continue;
        }
        acceptedIds.add(pkg.id);
    }

    return {
        queue: topoOrderSubset(packages, pkgMap, acceptedIds),
        skipped,
    };
}

/** Returns IDs of required dependencies of `pkg` that are not currently installed. */
function getMissingRequiredIds(pkg, statusMap) {
    return getRequiredIds(pkg).filter((depId) => !isInstalledStatus(statusMap.get(depId)));
}

module.exports = {
    isInstalledStatus,
    getRequiredIds,
    getRecommendedIds,
    getConflictIds,
    getMissingRequiredIds,
    resolveInstallPlan,
    resolveReverseDeps,
    collectBatchUpdates,
    collectBatchInstalls,
};
