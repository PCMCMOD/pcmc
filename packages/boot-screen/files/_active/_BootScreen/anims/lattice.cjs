/**
 * _BootScreen animation "lattice": 11 x 11 control points over the construction plane in the default view,
 * a wave runs through them like through a NURBS patch while the lattice slowly turns counter-clockwise around
 * world Z (same direction as the other heroes and the camera sweep). Exit: the wave flattens, the turn settles,
 * the lattice turns to the camera and moves onto the world origin of the viewport; on the way its own grid
 * dissolves and the points shrink away, so it melts into the real grid instead of covering it.
 */
module.exports = function createLattice(kit) {
    'use strict';

    // World XY plane is the local xy plane; world Y points up on screen in a top view, Z towards the viewer.
    const BASIS = [[1, 0, 0], [0, -1, 0], [0, 0, 1]];
    const COUNT = 11;
    const STEP = 18;
    const TURN_MS = 40000;
    // The lattice is square: settling to the next quarter turn looks identical to a full turn and keeps the direction.
    const SETTLE_DEG = 90;
    const LAND = Object.freeze({ duration: 1150, easing: 'cubic-bezier(.45,0,.2,1)' });
    // Shares of the landing: the lattice grid is gone by GRID_GONE, points are flat by POINTS_FLAT and gone at 1.
    const PHASE = Object.freeze({ gridGone: 0.5, pointsFlat: 0.35 });
    const state = { turn: null, defaultMatrix: null };

    function css() {
        const extent = (COUNT - 1) * STEP + STEP * 2;
        return `
            .bsl-orient, .bsl-turn { position: absolute; width: 0; height: 0; transform-style: preserve-3d; }
            .bsl-orient { left: 50%; top: 50%; }
            .bsl-turn { left: 0; top: 0; }
            .bsl-grid { position: absolute; width: ${extent}px; height: ${extent}px; left: ${-extent / 2}px; top: ${-extent / 2}px; opacity: 0;
                border: 1px solid color-mix(in srgb, var(--pv-text) 35%, transparent);
                background-image: linear-gradient(color-mix(in srgb, var(--pv-text) 24%, transparent) 1px, transparent 1px),
                                  linear-gradient(90deg, color-mix(in srgb, var(--pv-text) 24%, transparent) 1px, transparent 1px);
                background-size: ${STEP}px ${STEP}px; background-position: -0.5px -0.5px; animation: bsl-fade .8s .1s ease-out forwards; }
            @keyframes bsl-fade { to { opacity: 1; } }
            .bsl-pt { position: absolute; width: 7px; height: 7px; margin: -3.5px; transform-style: preserve-3d; animation: bsl-pop .5s cubic-bezier(.2,.9,.3,1.6) both; }
            .bsl-dot { width: 100%; height: 100%; border-radius: 50%; background: var(--pv-accent);
                box-shadow: 0 0 8px color-mix(in srgb, var(--pv-accent) 70%, transparent); animation: bsl-wave 1.15s ease-in-out infinite alternate; }
            @keyframes bsl-pop { from { transform: scale(0); } to { transform: scale(1); } }
            @keyframes bsl-wave { from { transform: translateZ(-14px); opacity: .3; } to { transform: translateZ(20px); opacity: 1; } }
        `;
    }

    /** One control point; delays depend on the distance from the centre, so the wave is radial. */
    function point(i, j) {
        const c = (COUNT - 1) / 2;
        const d = Math.hypot(i - c, j - c);
        const pt = kit.el('div', 'bsl-pt');
        Object.assign(pt.style, { left: `${(i - c) * STEP}px`, top: `${(j - c) * STEP}px`, animationDelay: `${(0.15 + d * 0.06).toFixed(2)}s` });
        const dot = pt.appendChild(kit.el('div', 'bsl-dot'));
        dot.style.animationDelay = `-${(d * 0.17).toFixed(2)}s`;
        return pt;
    }

    /** Builds the lattice in the default view and starts a slow counter-clockwise turn around world Z. */
    function mount(stage) {
        const orient = kit.el('div', 'bsl-orient');
        state.defaultMatrix = kit.scene ? kit.scene.toMatrix3d(kit.scene.defaultRotation(BASIS)) : 'rotateX(60deg) rotateZ(45deg)';
        orient.style.transform = state.defaultMatrix;
        const turn = orient.appendChild(kit.el('div', 'bsl-turn'));
        turn.appendChild(kit.el('div', 'bsl-grid'));
        for (let i = 0; i < COUNT; i++) {
            for (let j = 0; j < COUNT; j++) turn.appendChild(point(i, j));
        }
        stage.appendChild(orient);
        // Local y is world -Y, so a negative CSS rotate() is counter-clockwise around world Z.
        state.turn = turn.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(-360deg)' }], { duration: TURN_MS, iterations: Infinity });
    }

    /** Continues the turn forward to the next quarter turn, so it never reverses direction. */
    function settleTurn(stage, duration) {
        const node = stage.querySelector('.bsl-turn');
        const t = Number(state.turn && state.turn.currentTime) || 0;
        const angle = -((t % TURN_MS) / TURN_MS) * 360;
        const target = -Math.ceil(-angle / SETTLE_DEG) * SETTLE_DEG;
        if (state.turn) state.turn.cancel();
        node.animate([{ transform: `rotate(${angle}deg)` }, { transform: `rotate(${target}deg)` }], { duration, easing: LAND.easing, fill: 'forwards' });
    }

    /** Freezes the wave, settles the turn; points flatten onto the plane, then shrink away; the grid dissolves early. */
    function dissolve(stage, duration) {
        settleTurn(stage, duration);
        stage.querySelector('.bsl-grid').animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration * PHASE.gridGone, easing: 'ease-out', fill: 'forwards' });
        stage.querySelectorAll('.bsl-dot').forEach((dot) => {
            const cs = getComputedStyle(dot);
            const from = { transform: cs.transform === 'none' ? 'translateZ(0px) scale(1)' : cs.transform, opacity: cs.opacity };
            dot.style.animation = 'none';
            dot.animate([from, { transform: 'translateZ(0px) scale(1)', opacity: 1, offset: PHASE.pointsFlat }, { transform: 'translateZ(0px) scale(0)', opacity: 0 }],
                { duration, easing: 'ease-in-out', fill: 'forwards' });
        });
    }

    /** Without a camera: points fall through the plane and the stage fades. */
    function drop(stage) {
        stage.querySelectorAll('.bsl-pt').forEach((pt, i) => pt.animate(
            [{ transform: 'translateZ(0px) scale(1)' }, { transform: 'translateZ(-140px) scale(.2)' }],
            { duration: 550, delay: (i % COUNT) * 12, easing: 'cubic-bezier(.5,0,.9,.5)', fill: 'forwards' }));
        stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, delay: 300, fill: 'forwards' });
        // The camera sweep does not need the origin on screen, so it runs in the fallback too.
        return { bgDelay: 200, duration: 800, sweep: { delay: 0, duration: 800 } };
    }

    /**
     * Turns the lattice to the camera and moves it onto the world origin at its own size (the viewport grid step
     * is not known reliably: Grid size in Plasticity is the grid extent), dissolving it on the way.
     */
    function exit(ctx) {
        const snap = kit.scene && kit.scene.readSnapshot();
        if (!snap || !snap.onScreen) return drop(ctx.stage);
        dissolve(ctx.stage, LAND.duration);
        const target = kit.scene.toMatrix3d(kit.scene.cssRotation(snap.worldToCamera, BASIS));
        const timing = { duration: LAND.duration, easing: LAND.easing, fill: 'forwards' };
        ctx.stage.querySelector('.bsl-orient').animate([{ transform: state.defaultMatrix }, { transform: target }], timing);
        ctx.stage.animate(kit.scene.stageLanding(ctx.stage, snap), timing);
        return { bgDelay: 450, duration: LAND.duration, sweep: { delay: 0, duration: LAND.duration } };
    }

    return Object.freeze({
        id: 'lattice', css, mount, exit,
        isReady: () => !kit.scene || kit.scene.isReady()
    });
};
