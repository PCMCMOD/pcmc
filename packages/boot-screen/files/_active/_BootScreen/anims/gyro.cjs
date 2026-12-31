/**
 * _BootScreen animation "gyro": a transform gizmo (X/Y/Z axes, Z up as in Plasticity) inside three spinning
 * rotation arcs. Exit: the arcs collapse, the spin settles and the gizmo turns to the real camera orientation
 * while flying towards the world origin; it dissolves before touching down, so a small miss is never visible.
 */
module.exports = function createGyro(kit) {
    'use strict';

    // Local CSS vectors of world X, Y, Z: X right, Y away from the viewer, Z up (columns of the basis).
    const BASIS = [[1, 0, 0], [0, 0, -1], [0, -1, 0]];
    const SPIN_MS = 9000;
    const LAND = Object.freeze({ duration: 1050, easing: 'cubic-bezier(.45,0,.2,1)' });
    // Share of the landing at which the gizmo starts / finishes dissolving.
    const FADE = Object.freeze({ from: 0.4, to: 0.85 });
    const AXES = [['x', 'none', '#e5484d'], ['y', 'rotateY(90deg)', '#46a758'], ['z', 'rotateZ(-90deg)', '#3e7bfa']];
    // Rotation ring of each world axis lies in the plane orthogonal to it (ring element is drawn in local xy).
    const RINGS = [['a1', 'rotateY(90deg)', 190], ['a2', 'none', 156], ['a3', 'rotateX(90deg)', 122]];
    const state = { spin: null, defaultMatrix: null };

    function css() {
        return `
            .bsg-orient, .bsg-spin, .bsg-ring, .bsg-ring-in, .bsg-axis, .bsg-axis-in { position: absolute; transform-style: preserve-3d; }
            .bsg-orient { left: 50%; top: 50%; width: 0; height: 0; }
            .bsg-spin, .bsg-ring, .bsg-ring-in, .bsg-axis { left: 0; top: 0; width: 0; height: 0; }
            .bsg-ring-in { animation: bsg-pop .8s cubic-bezier(.2,.9,.3,1.3) both; }
            @keyframes bsg-pop { from { transform: scale(0); } to { transform: scale(1); } }
            .bsg-arc, .bsg-track { position: absolute; border-radius: 50%; }
            .bsg-track { border: 1px solid color-mix(in srgb, var(--pv-accent) 22%, transparent); }
            .bsg-arc { border: 3px solid var(--pv-accent); border-right-color: transparent;
                filter: drop-shadow(0 0 6px color-mix(in srgb, var(--pv-accent) 60%, transparent));
                animation: bsg-arc 2.4s cubic-bezier(.55,.15,.45,.85) infinite; }
            .bsg-a2 .bsg-arc { opacity: .75; animation-duration: 2s; animation-direction: reverse; }
            .bsg-a3 .bsg-arc { opacity: .5; animation-duration: 1.6s; }
            @keyframes bsg-arc { from { transform: rotate(0); } to { transform: rotate(360deg); } }
            .bsg-axis-in { left: 0; top: -1px; width: 66px; height: 2px; transform-origin: 0 50%; animation: bsg-grow .6s cubic-bezier(.2,.9,.3,1.2) both; }
            @keyframes bsg-grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
            .bsg-shaft { position: absolute; inset: 0; background: var(--bsg-ax); }
            .bsg-head { position: absolute; left: 62px; top: -6px; width: 16px; height: 14px; background: var(--bsg-ax); clip-path: polygon(0 0, 100% 50%, 0 100%); }
            .bsg-head.bsg-h2 { transform: rotateX(90deg); }
            .bsg-hub { position: absolute; left: 50%; top: 50%; width: 16px; height: 16px; margin: -8px; border-radius: 50%;
                background: radial-gradient(circle at 35% 35%, var(--pv-title), var(--pv-accent)); box-shadow: 0 0 18px var(--pv-accent); }
            .bsg-pulse { position: absolute; left: 50%; top: 50%; width: 16px; height: 16px; margin: -8px; border-radius: 50%;
                border: 1.5px solid var(--pv-accent); animation: bsg-pulse 1.8s ease-out infinite; }
            @keyframes bsg-pulse { from { transform: scale(1); opacity: .9; } to { transform: scale(5); opacity: 0; } }
        `;
    }

    function ring([cls, rot, size], index) {
        const node = kit.el('div', `bsg-ring bsg-${cls}`);
        node.style.transform = rot;
        const inner = node.appendChild(kit.el('div', 'bsg-ring-in'));
        inner.style.animationDelay = `${0.15 + index * 0.15}s`;
        ['bsg-track', 'bsg-arc'].forEach((c) => {
            const arc = inner.appendChild(kit.el('div', c));
            Object.assign(arc.style, { width: `${size}px`, height: `${size}px`, left: `${-size / 2}px`, top: `${-size / 2}px` });
        });
        return node;
    }

    function axis([id, rot, color], index) {
        const node = kit.el('div', `bsg-axis bsg-ax-${id}`);
        node.style.transform = rot;
        node.style.setProperty('--bsg-ax', color);
        const inner = node.appendChild(kit.el('div', 'bsg-axis-in'));
        inner.style.animationDelay = `${0.6 + index * 0.12}s`;
        inner.append(kit.el('span', 'bsg-shaft'), kit.el('span', 'bsg-head'), kit.el('span', 'bsg-head bsg-h2'));
        return node;
    }

    /** Builds the gizmo in the default view orientation and starts spinning it around world Z. */
    function mount(stage) {
        const orient = kit.el('div', 'bsg-orient');
        state.defaultMatrix = kit.scene ? kit.scene.toMatrix3d(kit.scene.defaultRotation(BASIS)) : 'rotateX(-22deg) rotateY(20deg)';
        orient.style.transform = state.defaultMatrix;
        const spin = orient.appendChild(kit.el('div', 'bsg-spin'));
        RINGS.forEach((r, i) => spin.appendChild(ring(r, i)));
        AXES.forEach((a, i) => spin.appendChild(axis(a, i)));
        stage.append(orient, kit.el('div', 'bsg-pulse'), kit.el('div', 'bsg-hub'));
        // WAAPI instead of CSS keyframes: currentTime gives the exact angle to settle from on exit.
        state.spin = spin.animate([{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(360deg)' }], { duration: SPIN_MS, iterations: Infinity });
    }

    /** Stops the endless spin by finishing the current turn smoothly. */
    function settleSpin(stage) {
        const spin = stage.querySelector('.bsg-spin');
        const t = Number(state.spin && state.spin.currentTime) || 0;
        const angle = (t % SPIN_MS) / SPIN_MS * 360;
        if (state.spin) state.spin.cancel();
        spin.animate([{ transform: `rotateY(${angle}deg)` }, { transform: 'rotateY(360deg)' }],
            { duration: LAND.duration, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' });
    }

    function collapseRings(stage) {
        stage.querySelectorAll('.bsg-ring-in').forEach((node, i) => node.animate(
            [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(0)', opacity: 0 }],
            { duration: 420, delay: i * 60, easing: 'cubic-bezier(.5,0,.8,.4)', fill: 'forwards' }));
        stage.querySelectorAll('.bsg-pulse').forEach((node) => node.remove());
    }

    /** Settles, turns to the camera and lands on the world origin; without a camera zooms out in place. */
    function exit(ctx) {
        const snap = kit.scene && kit.scene.readSnapshot();
        const orient = ctx.stage.querySelector('.bsg-orient');
        settleSpin(ctx.stage);
        collapseRings(ctx.stage);
        if (!snap || !snap.onScreen) {
            ctx.stage.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(2.4)' }],
                { duration: 700, delay: 250, easing: 'cubic-bezier(.5,0,.75,0)', fill: 'forwards' });
            // The camera sweep does not need the origin on screen, so it runs in the fallback too.
            return { bgDelay: 250, duration: 950, sweep: { delay: 0, duration: 950 } };
        }
        const target = kit.scene.toMatrix3d(kit.scene.cssRotation(snap.worldToCamera, BASIS));
        const timing = { duration: LAND.duration, easing: LAND.easing, fill: 'forwards' };
        orient.animate([{ transform: state.defaultMatrix }, { transform: target }], timing);
        ctx.stage.animate(kit.scene.stageLanding(ctx.stage, snap), timing);
        ctx.stage.animate([{ opacity: 1 }, { opacity: 0 }],
            { duration: LAND.duration * (FADE.to - FADE.from), delay: LAND.duration * FADE.from, easing: 'ease-in', fill: 'forwards' });
        return { bgDelay: 380, duration: LAND.duration, sweep: { delay: 0, duration: LAND.duration } };
    }

    return Object.freeze({
        id: 'gyro', css, mount, exit,
        isReady: () => !kit.scene || kit.scene.isReady()
    });
};
