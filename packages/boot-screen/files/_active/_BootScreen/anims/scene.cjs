/**
 * _BootScreen scene helpers: Plasticity camera, world-to-screen projection, CSS 3D orientation, UI targets.
 * CommonJS factory loaded by _BootScreen.js; the .cjs extension keeps injector.js from running it as a mod.
 *
 * Coordinate frames:
 * - world: Plasticity, Z up;
 * - camera: three.js view space (x right, y up, z towards the viewer);
 * - CSS: x right, y down, z towards the viewer.
 * A CSS object whose local axes encode world axes through `localBasis` (columns = local vectors of world X, Y, Z)
 * is shown exactly as the camera sees the world with transform = S * R * L^T, where S flips y and R = world->camera.
 */
module.exports = function createScene(options) {
    'use strict';

    const opts = options || {};
    const log = typeof opts.log === 'function' ? opts.log : () => {};
    const SCREEN_FLIP = [[1, 0, 0], [0, -1, 0], [0, 0, 1]];
    const DEFAULT_EYE = [1, -1.25, 0.85];
    const ORTHO_PERSPECTIVE_PX = 100000;
    const KNOWN_TARGETS = [
        '.plasticity-outliner', 'command-log .w-command-dialog', '.plasticity-assets',
        '.plasticity-materials', 'plasticity-prompt', '.plasticity-panel-segment'
    ];
    // Plasticity's DOM is large and the right panel comes late in it, so the scan must reach far.
    const HEURISTIC_LIMIT = 20000;
    // A face stretched over the whole viewport reads as a flash, not as a panel: targets stay below this share
    // of the window. That also keeps the window-wide viewport from hiding the panels floating over it.
    const MAX_TARGET_SHARE = 0.4;

    // ---------- Linear algebra (3x3 as row arrays) ----------

    const mul3 = (a, b) => a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
    const transpose = (m) => [0, 1, 2].map((i) => [0, 1, 2].map((j) => m[j][i]));
    const normalize = (v) => {
        const len = Math.hypot(v[0], v[1], v[2]) || 1;
        return v.map((x) => x / len);
    };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

    /** World->camera rotation for a camera looking at the origin from direction `eye`, Z up. */
    function lookRotation(eye) {
        const z = normalize(eye);
        const x = normalize(cross([0, 0, 1], z));
        return [x, cross(z, x), z];
    }

    /** CSS rotation that shows an object with the given local basis as the camera sees the world. */
    const cssRotation = (worldToCamera, localBasis) => mul3(mul3(SCREEN_FLIP, worldToCamera), transpose(localBasis));

    /** Default orientation: Plasticity-like perspective view from front-right-top. */
    const defaultRotation = (localBasis) => cssRotation(lookRotation(DEFAULT_EYE), localBasis);

    /** Formats a 3x3 rotation (optionally scaled) as a CSS matrix3d (column-major). */
    function toMatrix3d(m, scale) {
        const s = scale || 1;
        const col = (j) => [m[0][j] * s, m[1][j] * s, m[2][j] * s, 0];
        const values = [...col(0), ...col(1), ...col(2), 0, 0, 0, 1];
        return `matrix3d(${values.map((v) => +v.toFixed(6)).join(',')})`;
    }

    // ---------- Plasticity camera ----------

    /** First Plasticity viewport via PCMC_Editor (same lookup as CameraBookmarks). */
    function getViewport() {
        const bridge = window.PCMC_Editor;
        try {
            const vp = bridge && typeof bridge.getViewport === 'function' && bridge.getViewport();
            if (vp) return vp;
        } catch (e) { /* bridge not mounted yet */ }
        const editor = (bridge && bridge.editor) || window.__editor;
        try { return editor && editor.viewports ? [...editor.viewports][0] || null : null; } catch (e) { return null; }
    }

    /**
     * Column-major world->camera matrix from the camera's position and quaternion, or null.
     * Preferred over matrixWorldInverse: three.js refreshes that one only on render, and right after start-up
     * it can still hold the initial pose (origin "inside" the camera), which sent landings to their fallback.
     */
    function viewFromPose(cam) {
        const p = cam.position;
        const q = cam.quaternion;
        if (!p || !q || ![p.x, p.y, p.z, q.x, q.y, q.z, q.w].every(Number.isFinite)) return null;
        const { x, y, z, w } = q;
        const axes = [
            [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
            [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
            [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]
        ];
        const t = axes.map((a) => -(a[0] * p.x + a[1] * p.y + a[2] * p.z));
        return [0, 1, 2].flatMap((c) => [axes[0][c], axes[1][c], axes[2][c], 0]).concat([t[0], t[1], t[2], 1]);
    }

    /** Copies the camera matrices; null if the camera is missing or holds NaN. */
    function readCamera() {
        const cam = (getViewport() || {}).camera;
        const view = (cam && viewFromPose(cam)) || (cam && cam.matrixWorldInverse && cam.matrixWorldInverse.elements);
        const proj = cam && cam.projectionMatrix && cam.projectionMatrix.elements;
        if (!view || !proj || view.length !== 16 || proj.length !== 16) return null;
        const values = [...view, ...proj];
        if (!values.every(Number.isFinite)) return null;
        const ortho = !!(cam.isOrthographicCamera || cam.mode === 'orthographic');
        return { view: [...view], proj: [...proj], ortho };
    }

    const usable = (rect) => (rect && rect.width > 50 && rect.height > 50 ? rect : null);

    /** Rect the camera projects into: the largest canvas of the viewport when present, else the viewport element. */
    function viewportRect() {
        const host = document.querySelector('plasticity-viewport') || document.querySelector('.viewport-canvas, canvas[data-engine]');
        if (!host) return null;
        const canvases = [...host.querySelectorAll('canvas')].map((c) => c.getBoundingClientRect()).filter(usable);
        const largest = canvases.sort((a, b) => b.width * b.height - a.width * a.height)[0];
        return largest || usable(host.getBoundingClientRect());
    }

    const transform4 = (e, v) => [0, 1, 2, 3].map((r) => e[r] * v[0] + e[4 + r] * v[1] + e[8 + r] * v[2] + e[12 + r] * v[3]);

    /** World->camera rotation from the column-major view matrix, re-orthonormalized. */
    function viewRotation(view) {
        const x = normalize([view[0], view[4], view[8]]);
        const z = normalize([view[2], view[6], view[10]]);
        return [x, cross(z, x), z];
    }

    const isReady = () => !!(readCamera() && viewportRect());

    /**
     * Snapshot of what the landing animations need: camera rotation, screen point of the world origin
     * and a CSS perspective equal to the camera's focal length.
     */
    function readSnapshot() {
        const cam = readCamera();
        const rect = viewportRect();
        if (!cam || !rect) {
            log('snapshot failed', { camera: !!cam, viewport: !!rect });
            return null;
        }
        const clip = transform4(cam.proj, transform4(cam.view, [0, 0, 0, 1]));
        if (!(clip[3] > 1e-6)) {
            log('snapshot failed', { reason: 'origin behind camera', w: clip[3] });
            return null;
        }
        const focalPx = cam.proj[5] * rect.height / 2;
        const origin = { x: rect.left + (clip[0] / clip[3] + 1) / 2 * rect.width, y: rect.top + (1 - clip[1] / clip[3]) / 2 * rect.height };
        const onScreen = origin.x >= rect.left && origin.x <= rect.right && origin.y >= rect.top && origin.y <= rect.bottom;
        log('snapshot', { origin: roundPoint(origin), rect: roundRect(rect), onScreen });
        return {
            worldToCamera: viewRotation(cam.view),
            origin,
            perspective: cam.ortho ? ORTHO_PERSPECTIVE_PX : focalPx,
            center: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
            onScreen
        };
    }

    const roundPoint = (p) => ({ x: Math.round(p.x), y: Math.round(p.y) });
    const roundRect = (r) => ({ left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) });

    /**
     * Keyframes that move a perspective stage onto the world origin and give it the camera's projection:
     * perspective = focal length, perspective-origin = viewport centre. With that a CSS object at z=0
     * is foreshortened the same way as the world plane through the origin.
     */
    function stageLanding(stage, snap) {
        const r = stage.getBoundingClientRect();
        const cs = getComputedStyle(stage);
        const dx = snap.origin.x - (r.left + r.width / 2);
        const dy = snap.origin.y - (r.top + r.height / 2);
        const ox = snap.center.x - (r.left + dx);
        const oy = snap.center.y - (r.top + dy);
        return [
            { transform: 'translate(0px, 0px)', perspective: cs.perspective, perspectiveOrigin: cs.perspectiveOrigin },
            { transform: `translate(${dx}px, ${dy}px)`, perspective: `${snap.perspective}px`, perspectiveOrigin: `${ox}px ${oy}px` }
        ];
    }

    // ---------- Camera sweep: a small orbit of the real viewport camera during the exit ----------

    // Positive start angle: the camera returns clockwise (seen from +Z), so the scene turns counter-clockwise,
    // the same way the splash heroes spin (their front side moves to the right).
    const SWEEP = Object.freeze({ angleDeg: 14, radiusScale: 1.08 });
    const ORBIT_QUATERNIONS = ['quaternion', 'quaternionEnd', 'snaplessQuaternion', 'snappedQuaternion'];
    // Plasticity re-derives the orbit state every frame, so "the user moved the camera" is detected from
    // real input, not from comparing quaternions (that stopped the sweep on its first frame).
    const USER_INPUT_EVENTS = ['pointerdown', 'wheel', 'keydown'];

    /** Plasticity orbit controls (same lookup as CameraBookmarks), or null. */
    function getControls(vp) {
        const ctrl = vp && (vp.orbitControls || vp.controls);
        return ctrl && ctrl.quaternion && typeof ctrl.quaternion.set === 'function' ? ctrl : null;
    }

    const qMul = (a, b) => [
        a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
        a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
    ];
    const qAboutZ = (deg) => [0, 0, Math.sin(deg * Math.PI / 360), Math.cos(deg * Math.PI / 360)];
    /** Angle between two orientations in degrees; inputs are normalized because Plasticity's may drift off unit length. */
    function qAngleDeg(a, b) {
        const len = (q) => Math.hypot(q[0], q[1], q[2], q[3]) || 1;
        const dot = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) / (len(a) * len(b));
        return 2 * Math.acos(Math.min(1, Math.abs(dot))) * 180 / Math.PI;
    }
    const readQ = (q) => [q.x, q.y, q.z, q.w];
    const readV = (v) => [v.x, v.y, v.z];
    const settable = (v) => !!(v && typeof v.set === 'function');
    const rotateZ = (v, deg) => {
        const a = deg * Math.PI / 180;
        return [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
    };

    /** Controls and camera pose before the sweep; the sweep always ends by writing exactly these values. */
    function captureHome(vp, ctrl) {
        const cam = vp.camera || {};
        return {
            q: readQ(ctrl.quaternion),
            radius: ctrl.radius,
            target: settable(ctrl.target) ? readV(ctrl.target) : [0, 0, 0],
            camPos: settable(cam.position) ? readV(cam.position) : null,
            camQ: settable(cam.quaternion) ? readQ(cam.quaternion) : null
        };
    }

    /** Pose at sweep amount k (1 = fully offset, 0 = the user's own view): rotation about world Z through the target. */
    function sweepPose(home, k) {
        if (k === 0) return home;
        const deg = SWEEP.angleDeg * k;
        const scale = 1 + (SWEEP.radiusScale - 1) * k;
        const qz = qAboutZ(deg);
        const rel = home.camPos && rotateZ(home.camPos.map((v, i) => v - home.target[i]), deg);
        return {
            q: qMul(qz, home.q),
            radius: Number.isFinite(home.radius) ? home.radius * scale : NaN,
            camPos: rel && rel.map((v, i) => home.target[i] + v * scale),
            camQ: home.camQ && qMul(qz, home.camQ)
        };
    }

    /** Orbit orientation and radius, including the *End copies so native damping does not pull back. */
    function applyControls(ctrl, pose) {
        ORBIT_QUATERNIONS.forEach((key) => { if (settable(ctrl[key])) ctrl[key].set(...pose.q); });
        if (!Number.isFinite(pose.radius)) return;
        ctrl.radius = pose.radius;
        if ('radiusEnd' in ctrl) ctrl.radiusEnd = pose.radius;
    }

    /** Writes a pose to the controls and to the camera itself, as CameraBookmarks does, and requests a redraw. */
    function applyPose(vp, ctrl, pose) {
        applyControls(ctrl, pose);
        if (typeof ctrl.update === 'function') ctrl.update();
        const cam = vp.camera;
        if (cam && pose.camPos) cam.position.set(...pose.camPos);
        if (cam && pose.camQ) cam.quaternion.set(...pose.camQ);
        if (cam && typeof cam.updateMatrixWorld === 'function') cam.updateMatrixWorld(true);
        if (typeof ctrl.setNeedsUpdate === 'function') ctrl.setNeedsUpdate();
        vp.needsRender = true;
    }

    /** Calls onInput on the first pointer, wheel or key input; returns the unsubscribe function. */
    function watchUserInput(onInput) {
        const handler = () => onInput();
        USER_INPUT_EVENTS.forEach((type) => window.addEventListener(type, handler, true));
        return () => USER_INPUT_EVENTS.forEach((type) => window.removeEventListener(type, handler, true));
    }

    /** What the log needs to tell why a sweep did or did not move the camera in a given Plasticity build. */
    const CONTROL_KEYS = [...ORBIT_QUATERNIONS, 'radiusEnd', 'update', 'setNeedsUpdate', 'target'];
    const describeControls = (vp, ctrl) => ({
        controls: CONTROL_KEYS.filter((key) => key in ctrl),
        cameraPose: !!(vp.camera && settable(vp.camera.position) && settable(vp.camera.quaternion)),
        mode: vp.camera && vp.camera.mode
    });

    /** Runs the eased return to the home pose frame by frame; logs how far Plasticity moved our first write. */
    function runSweep(vp, ctrl, home, timing) {
        let stopped = false;
        const unwatch = watchUserInput(() => { stopped = true; log('sweep stopped by user input'); });
        const start = performance.now() + timing.delay;
        let written = readQ(ctrl.quaternion);
        let frame = 0;
        const tick = () => {
            if (stopped) return unwatch();
            if (frame++ === 1) log('sweep first frame', { driftDeg: +qAngleDeg(written, readQ(ctrl.quaternion)).toFixed(4) });
            const t = Math.min(1, Math.max(0, (performance.now() - start) / timing.duration));
            applyPose(vp, ctrl, sweepPose(home, t >= 1 ? 0 : Math.pow(1 - t, 3)));
            written = readQ(ctrl.quaternion);
            if (t < 1) return requestAnimationFrame(tick);
            unwatch();
            log('sweep finished', { offFromHomeDeg: +qAngleDeg(home.q, readQ(ctrl.quaternion)).toFixed(4) });
        };
        requestAnimationFrame(tick);
    }

    /**
     * Jumps the camera to a slightly rotated pose now (the veil still hides it) and eases it back to the
     * user's exact pose over `duration` after `delay`. Rotation is around world Z through the orbit target.
     * Stops as soon as the user touches the mouse or keyboard. Perspective only, like CameraBookmarks.
     */
    function sweepCamera(timing) {
        const vp = getViewport();
        const ctrl = getControls(vp);
        const cam = readCamera();
        if (!ctrl || !cam || cam.ortho) {
            log('sweep skipped', { viewport: !!vp, controls: !!ctrl, camera: !!cam, ortho: !!(cam && cam.ortho) });
            return false;
        }
        const home = captureHome(vp, ctrl);
        if (!home.q.every(Number.isFinite)) return false;
        applyPose(vp, ctrl, sweepPose(home, 1));
        log('sweep started', { ...describeControls(vp, ctrl), offsetDeg: +qAngleDeg(home.q, readQ(ctrl.quaternion)).toFixed(3) });
        runSweep(vp, ctrl, home, timing);
        return true;
    }

    // ---------- UI targets for the assembly animation ----------

    const area = (r) => r.width * r.height;
    function intersection(a, b) {
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        return w > 0 && h > 0 ? w * h : 0;
    }
    const iou = (a, b) => intersection(a, b) / (area(a) + area(b) - intersection(a, b));
    const nestRatio = (a, b) => intersection(a, b) / Math.min(area(a), area(b));

    /** Visible, on-screen, panel-sized rect of a node (at most MAX_TARGET_SHARE of the window), or null. */
    function usableRect(node, minArea) {
        if (opts.ownRoot && opts.ownRoot.contains(node)) return null;
        const r = node.getBoundingClientRect();
        const screen = innerWidth * innerHeight;
        if (r.width < 80 || r.height < 28 || area(r) < minArea || area(r) > screen * MAX_TARGET_SHARE) return null;
        if (r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) return null;
        const cs = getComputedStyle(node);
        return cs.visibility === 'hidden' || Number(cs.opacity) < 0.1 ? null : r;
    }

    /** Known Plasticity panels first (may nest), then the largest distinct panel-sized layout blocks. */
    function findUiTargets(limit) {
        const picked = [];
        KNOWN_TARGETS.flatMap((sel) => [...document.querySelectorAll(sel)]).forEach((node) => {
            const r = picked.length < limit && usableRect(node, 2500);
            if (r && !picked.some((p) => iou(p, r) > 0.4)) picked.push(r);
        });
        const rest = [...document.body.querySelectorAll('*')].slice(0, HEURISTIC_LIMIT)
            .map((node) => ({ node, r: node.getBoundingClientRect() }))
            .filter(({ r }) => area(r) >= 6000)
            .sort((a, b) => area(b.r) - area(a.r));
        for (const { node } of rest) {
            if (picked.length >= limit) break;
            const r = usableRect(node, 6000);
            if (r && !picked.some((p) => nestRatio(p, r) > 0.35)) picked.push(r);
        }
        return picked;
    }

    return Object.freeze({
        isReady, readSnapshot, stageLanding, sweepCamera, defaultRotation, cssRotation, toMatrix3d, findUiTargets
    });
};
