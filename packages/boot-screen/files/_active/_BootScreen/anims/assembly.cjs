/**
 * _BootScreen animation "assembly": a drilled block assembles from an exploded view, a section plane sweeps
 * through it. Exit: the six faces fly to the real Plasticity panels (viewport, outliner, command dialog...)
 * over the still opaque veil and outline the layout; only then the interface is revealed inside the outlines
 * and the faces dissolve. All motion is transform/opacity, so it keeps running while mods block the thread.
 */
module.exports = function createAssembly(kit) {
    'use strict';

    const HALF = 50;
    const FACES = [['f', 'rotateY(0deg)'], ['b', 'rotateY(180deg)'], ['r', 'rotateY(90deg)'],
                   ['l', 'rotateY(-90deg)'], ['t', 'rotateX(90deg)'], ['d', 'rotateX(-90deg)']];
    const FLY = Object.freeze({ duration: 760, stagger: 70, easing: 'cubic-bezier(.65,0,.25,1)', appear: 60 });
    // After the last face lands: hold the outlined layout, reveal the app, then dissolve the outlines.
    const REVEAL = Object.freeze({ hold: 160, ghostDelay: 380, ghostFade: 450, cameraSweep: 1000 });
    const EDGE_PX = 2;
    const SIDES = ['fill', 'top', 'bottom', 'left', 'right'];

    // Keyframes are written out per face instead of var() inside @keyframes: static values stay compositor-friendly.
    function faceCss([id, rot], k) {
        const tilt = k % 2 ? 32 : -32;
        return `@keyframes bsa-in-${id}{from{transform:${rot} translateZ(${HALF + 160}px) rotate(${tilt}deg);opacity:0}`
            + `to{transform:${rot} translateZ(${HALF}px);opacity:1}}`
            + `.bsa-face-${id}{animation:bsa-in-${id} .95s cubic-bezier(.16,.84,.24,1) ${(0.15 + k * 0.09).toFixed(2)}s both}`
            + `.bsa-cface-${id}{transform:${rot} translateZ(15px)}`;
    }

    function css() {
        return `
            .bsa-root, .bsa-core, .bsa-core-spin { position: absolute; left: 50%; top: 50%; width: 0; height: 0; transform-style: preserve-3d; }
            .bsa-root { animation: bsa-spin 16s linear infinite; }
            @keyframes bsa-spin { from { transform: rotateX(-26deg) rotateY(35deg); } to { transform: rotateX(-26deg) rotateY(395deg); } }
            .bsa-face { position: absolute; width: ${HALF * 2}px; height: ${HALF * 2}px; left: -${HALF}px; top: -${HALF}px;
                border: 1.5px solid var(--pv-accent); background: color-mix(in srgb, var(--pv-accent) 13%, transparent);
                box-shadow: 0 0 22px color-mix(in srgb, var(--pv-accent) 30%, transparent), inset 0 0 18px color-mix(in srgb, var(--pv-accent) 22%, transparent); }
            .bsa-face::after { content: ""; position: absolute; inset: 31%; border-radius: 50%; border: 1.5px solid color-mix(in srgb, var(--pv-accent) 75%, transparent); }
            .bsa-core, .bsa-core-spin { left: 0; top: 0; }
            .bsa-core { animation: bsa-pop .5s 1.05s cubic-bezier(.2,.9,.3,1.5) both; }
            .bsa-core-spin { animation: bsa-core-spin 4.5s 1.05s linear infinite; }
            .bsa-cface { position: absolute; width: 30px; height: 30px; left: -15px; top: -15px; background: color-mix(in srgb, var(--pv-accent) 70%, transparent); border: 1px solid var(--pv-title); }
            @keyframes bsa-pop { from { transform: scale(0); } to { transform: scale(1); } }
            @keyframes bsa-core-spin { from { transform: rotateX(0) rotateY(0); } to { transform: rotateX(360deg) rotateY(720deg); } }
            .bsa-plane { position: absolute; width: 176px; height: 176px; left: -88px; top: -88px; opacity: 0;
                border: 1px solid color-mix(in srgb, var(--pv-accent) 80%, transparent);
                background: linear-gradient(135deg, color-mix(in srgb, var(--pv-accent) 20%, transparent), color-mix(in srgb, var(--pv-accent) 4%, transparent));
                animation: bsa-fade-in .5s 1.35s ease-out forwards, bsa-sweep 3.8s 1.35s ease-in-out infinite; }
            @keyframes bsa-fade-in { to { opacity: 1; } }
            @keyframes bsa-sweep { 0%, 100% { transform: translateY(-62px) rotateX(90deg); } 50% { transform: translateY(62px) rotateX(90deg); } }
            .bsa-glow { position: absolute; left: 50%; bottom: 4px; width: 220px; height: 34px; margin-left: -110px; border-radius: 50%;
                background: radial-gradient(closest-side, color-mix(in srgb, var(--pv-accent) 45%, transparent), transparent);
                animation: bsa-glow 3.8s 1.35s ease-in-out infinite; opacity: .6; }
            @keyframes bsa-glow { 0%, 100% { transform: scale(.85); opacity: .45; } 50% { transform: scale(1.1); opacity: .85; } }
            .bsa-ghost { position: absolute; pointer-events: none; }
            .bsa-ghost > div { position: absolute; transform-origin: 0 0; }
            .bsa-g-fill { inset: 0; background: color-mix(in srgb, var(--pv-accent) 16%, transparent); }
            .bsa-g-top, .bsa-g-bottom, .bsa-g-left, .bsa-g-right { background: var(--pv-accent); box-shadow: 0 0 10px var(--pv-accent); }
            .bsa-g-top { left: 0; top: 0; width: 100%; height: ${EDGE_PX}px; }
            .bsa-g-bottom { left: 0; bottom: 0; width: 100%; height: ${EDGE_PX}px; }
            .bsa-g-left { left: 0; top: 0; width: ${EDGE_PX}px; height: 100%; }
            .bsa-g-right { right: 0; top: 0; width: ${EDGE_PX}px; height: 100%; }
            ${FACES.map(faceCss).join('\n')}
        `;
    }

    /** Builds the block, its spinning core, the section plane and the floor glow inside the hero stage. */
    function mount(stage) {
        const root = kit.el('div', 'bsa-root');
        FACES.forEach(([id]) => root.appendChild(kit.el('div', `bsa-face bsa-face-${id}`)));
        const core = kit.el('div', 'bsa-core');
        const spin = core.appendChild(kit.el('div', 'bsa-core-spin'));
        FACES.forEach(([id]) => spin.appendChild(kit.el('div', `bsa-cface bsa-cface-${id}`)));
        root.append(core, kit.el('div', 'bsa-plane'));
        stage.append(kit.el('div', 'bsa-glow'), root);
    }

    const center = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    const distance = (a, b) => Math.hypot(center(a).x - center(b).x, center(a).y - center(b).y);

    /** Greedy nearest pairing so faces do not cross each other on the way to their panels. */
    function assignTargets(froms, targets) {
        const free = targets.slice();
        return froms.map((from) => {
            if (!free.length) return { from, to: null };
            const best = free.reduce((a, b) => (distance(from, a) <= distance(from, b) ? a : b));
            free.splice(free.indexOf(best), 1);
            return { from, to: best };
        });
    }

    /** A face without a panel flies straight out of the screen centre. */
    function outwardRect(from) {
        const c = center(from);
        const dx = c.x - innerWidth / 2 || 1;
        const dy = c.y - innerHeight / 2 || 1;
        const k = Math.max(innerWidth, innerHeight) / Math.hypot(dx, dy);
        return { left: from.left + dx * k, top: from.top + dy * k, width: from.width, height: from.height };
    }

    /** Start transform of a ghost part that sits at rect T and must start looking like rect F. */
    function partFrom(side, F, T) {
        const sx = F.width / T.width;
        const sy = F.height / T.height;
        const x0 = F.left - T.left;
        const y0 = F.top - T.top;
        const x1 = F.left + F.width - (T.left + T.width);
        const y1 = F.top + F.height - (T.top + T.height);
        const by = { fill: [x0, y0, `scale(${sx}, ${sy})`], top: [x0, y0, `scaleX(${sx})`], bottom: [x0, y1, `scaleX(${sx})`],
                     left: [x0, y0, `scaleY(${sy})`], right: [x1, y0, `scaleY(${sy})`] }[side];
        return `translate(${by[0]}px, ${by[1]}px) ${by[2]}`;
    }

    /** Ghost opacity: appear at take-off, stay through landing and reveal, fade at `fadeAt` (ms from exit start). */
    function ghostOpacity(delay, fadeAt) {
        const total = fadeAt + REVEAL.ghostFade - delay;
        return [{ opacity: 0 }, { opacity: 1, offset: FLY.appear / total }, { opacity: 1, offset: (fadeAt - delay) / total }, { opacity: 0 }];
    }

    // Edges are separate bars scaled along their length only, so the border stays crisp while the face grows.
    function flyGhost(layer, pair, index, fadeAt) {
        const to = pair.to || outwardRect(pair.from);
        const ghost = kit.el('div', 'bsa-ghost');
        Object.assign(ghost.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` });
        const parts = SIDES.map((side) => ghost.appendChild(kit.el('div', `bsa-g-${side}`)));
        layer.appendChild(ghost);
        const delay = index * FLY.stagger;
        parts.forEach((part, k) => part.animate(
            [{ transform: partFrom(SIDES[k], pair.from, to) }, { transform: 'none' }],
            { duration: FLY.duration, delay, easing: FLY.easing, fill: 'both' }));
        ghost.animate(ghostOpacity(delay, fadeAt), { duration: fadeAt + REVEAL.ghostFade - delay, delay, fill: 'both' });
    }

    /**
     * Swaps the 3D faces for flat ghosts at the same screen spots and sends them to the panels.
     * The veil background stays until every face has landed; the camera sweep plays during the reveal.
     */
    function exit(ctx) {
        const faces = [...ctx.stage.querySelectorAll('.bsa-face')];
        const froms = faces.map((face) => face.getBoundingClientRect());
        const targets = kit.scene ? kit.scene.findUiTargets(faces.length) : [];
        const reveal = (faces.length - 1) * FLY.stagger + FLY.duration + REVEAL.hold;
        const fadeAt = reveal + REVEAL.ghostDelay;
        ctx.stage.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' });
        assignTargets(froms, targets).forEach((pair, i) => flyGhost(ctx.layer, pair, i, fadeAt));
        return {
            bgDelay: reveal,
            duration: fadeAt + REVEAL.ghostFade,
            sweep: { delay: reveal, duration: REVEAL.cameraSweep }
        };
    }

    return Object.freeze({ id: 'assembly', css, mount, exit, isReady: () => true });
};
