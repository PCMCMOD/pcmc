// PCMC Style Radial Menu Mod
// Adds Theme Engine support (transparency, blur, accents) to the radial menus.
// Selectors depend on Plasticity's Tailwind classes (.bg-white/5, .text-black-*),
// so a Plasticity update may silently change the look.
;(function () {
    'use strict';

    var VERSION = '2.4.0';
    var STYLE_ID = 'pcmc-style-radial-menu';

    /**
     * Builds the radial menu stylesheet.
     * All theme variables have fallbacks so the menu stays readable without Theme Engine.
     * @returns {string} CSS text.
     */
    function buildCss() {
        return `
            /* Wrapper. --pcmc-radial-hole is the radius of the center hole; override it if Plasticity changes the menu size.
               --pcmc-radial-ring-rest is the ring opacity away from the hovered slice */
            div.z-radial-menu {
                --pcmc-radial-hole: 74px;
                --pcmc-radial-ring-rest: 0.25;
                filter: drop-shadow(0 10px 25px rgba(0,0,0,0.5));
            }

            /* Outer Gradient Ring. Plasticity paints the resting ring with "from" and the arc over the hovered slice with "to",
               so the bright accent goes to "to" to highlight the hovered direction */
            div.z-radial-menu > div:first-of-type {
                --tw-gradient-from: rgb(var(--accent-500-rgb, 59 130 246) / var(--pcmc-radial-ring-rest)) !important;
                --tw-gradient-to: rgb(var(--accent-500-rgb, 59 130 246)) !important;
                /* Cut out the center of the gradient ring so we only see a 7px border */
                -webkit-mask: radial-gradient(closest-side, transparent calc(100% - 8px), black calc(100% - 7px));
                mask: radial-gradient(closest-side, transparent calc(100% - 8px), black calc(100% - 7px));
                box-shadow: none !important;
            }
            /* Hide the solid mask pseudo-element */
            div.z-radial-menu > div:first-of-type::after {
                display: none !important;
            }

            /* Slices Container (ul) */
            div.z-radial-menu > ul {
                background-color: rgb(var(--neutral-800-rgb, 30 30 30) / var(--pcmc-neutral-800-opacity, 0.7)) !important;
                backdrop-filter: blur(var(--pcmc-neutral-800-blur, 10px)) !important;
                -webkit-backdrop-filter: blur(var(--pcmc-neutral-800-blur, 10px)) !important;
                /* Mask the center hole so the glass blurs don't overlap */
                -webkit-mask: radial-gradient(closest-side, transparent var(--pcmc-radial-hole), black calc(var(--pcmc-radial-hole) + 1px));
                mask: radial-gradient(closest-side, transparent var(--pcmc-radial-hole), black calc(var(--pcmc-radial-hole) + 1px));
            }

            /* Slices (li). The hovered slice has no !important background: an !important value would block
               the pulse animation. The selector is more specific than Plasticity's utility classes, so it still wins */
            div.z-radial-menu > ul > li {
                border-color: rgb(var(--neutral-600, 82 82 82) / 0.3) !important;
                transition: background-color 0.15s ease-out !important;
            }
            div.z-radial-menu > ul > li:not(:hover):not(.bg-white\\/5) {
                background-color: transparent !important;
            }
            div.z-radial-menu > ul > li:hover,
            div.z-radial-menu > ul > li.bg-white\\/5 {
                background-color: rgb(var(--accent-600-rgb, 37 99 235) / 0.4);
            }

            /* Center Hole */
            div.z-radial-menu > div:last-of-type {
                background-color: rgb(var(--neutral-900-rgb, 15 15 15) / var(--pcmc-neutral-900-opacity, 0.8)) !important;
                backdrop-filter: blur(var(--pcmc-neutral-900-blur, 10px)) !important;
                -webkit-backdrop-filter: blur(var(--pcmc-neutral-900-blur, 10px)) !important;
                /* No !important: it would block the accent flash on open; the selector already beats utility classes */
                border: 1px solid rgb(var(--neutral-600, 82 82 82) / var(--pcmc-neutral-600-opacity, 1));
            }
            div.z-radial-menu > div:last-of-type > div {
                border: none !important;
            }

            /* Text & Icons Contrast Fixes */
            div.z-radial-menu .text-black-100 { color: rgb(var(--neutral-100, 240 240 240)) !important; }
            div.z-radial-menu .text-black-600, div.z-radial-menu .text-black-500-alpha, div.z-radial-menu .text-black-400-alpha { color: rgb(var(--neutral-400, 160 160 160)) !important; }
            div.z-radial-menu > ul > li:hover i, div.z-radial-menu > ul > li.bg-white\\/5 i { color: rgb(var(--neutral-50, 255 255 255)) !important; }
        `;
    }

    /**
     * Builds the open and hover animations.
     * Uses the standalone `scale`/`translate` properties instead of `transform`,
     * so Plasticity's own transforms on menu parts (positioning, rotation) are not overridden.
     * Disabled when the system asks for reduced motion.
     * @returns {string} CSS text.
     */
    function buildAnimationCss() {
        return `
            /* --pcmc-radial-anim is the base duration; set it to 0ms to turn the animation off */
            div.z-radial-menu {
                --pcmc-radial-anim: 220ms;
                --pcmc-radial-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
                --pcmc-radial-ease: cubic-bezier(0.22, 1, 0.36, 1);
            }

            @keyframes pcmc-radial-slices-in {
                from { opacity: 0; scale: 0.82; }
                to   { opacity: 1; scale: 1; }
            }
            @keyframes pcmc-radial-ring-in {
                0%   { opacity: 0; scale: 1.14; }
                60%  { opacity: 1; }
                100% { opacity: 1; scale: 1; }
            }
            @keyframes pcmc-radial-center-in {
                from { opacity: 0; scale: 0.6; }
                to   { opacity: 1; scale: 1; }
            }
            @keyframes pcmc-radial-icon-in {
                from { opacity: 0; translate: 0 6px; scale: 0.7; }
                to   { opacity: 1; translate: 0 0; scale: 1; }
            }

            /* Open: slices pop out, the ring settles in from outside, the center grows, icons follow one by one */
            div.z-radial-menu > ul {
                animation: pcmc-radial-slices-in var(--pcmc-radial-anim) var(--pcmc-radial-spring) both;
            }
            div.z-radial-menu > div:first-of-type {
                animation: pcmc-radial-ring-in calc(var(--pcmc-radial-anim) * 1.5) var(--pcmc-radial-ease) both;
            }
            div.z-radial-menu > div:last-of-type {
                animation: pcmc-radial-center-in var(--pcmc-radial-anim) var(--pcmc-radial-spring) calc(var(--pcmc-radial-anim) * 0.2) both;
            }
            div.z-radial-menu > ul > li i {
                animation: pcmc-radial-icon-in calc(var(--pcmc-radial-anim) * 0.9) var(--pcmc-radial-spring) both;
                animation-delay: calc(var(--pcmc-radial-anim) * 0.35);
                transition: color 0.15s ease-out, filter 0.2s ease-out;
            }
            div.z-radial-menu > ul > li:nth-child(2) i { animation-delay: calc(var(--pcmc-radial-anim) * 0.35 + 30ms); }
            div.z-radial-menu > ul > li:nth-child(3) i { animation-delay: calc(var(--pcmc-radial-anim) * 0.35 + 60ms); }
            div.z-radial-menu > ul > li:nth-child(4) i { animation-delay: calc(var(--pcmc-radial-anim) * 0.35 + 90ms); }
            div.z-radial-menu > ul > li:nth-child(5) i { animation-delay: calc(var(--pcmc-radial-anim) * 0.35 + 120ms); }
            div.z-radial-menu > ul > li:nth-child(6) i { animation-delay: calc(var(--pcmc-radial-anim) * 0.35 + 150ms); }
            div.z-radial-menu > ul > li:nth-child(7) i { animation-delay: calc(var(--pcmc-radial-anim) * 0.35 + 180ms); }
            div.z-radial-menu > ul > li:nth-child(n+8) i { animation-delay: calc(var(--pcmc-radial-anim) * 0.35 + 210ms); }

            /* Hover: the icon glows in the accent color.
               A glow, not a scale, because the icon's own animation already holds "scale" after opening */
            div.z-radial-menu > ul > li:hover i,
            div.z-radial-menu > ul > li.bg-white\\/5 i {
                filter: drop-shadow(0 0 6px rgb(var(--accent-500-rgb, 59 130 246) / 0.9));
            }

            @media (prefers-reduced-motion: reduce) {
                div.z-radial-menu > ul,
                div.z-radial-menu > div:first-of-type,
                div.z-radial-menu > div:last-of-type,
                div.z-radial-menu > ul > li i {
                    animation: none !important;
                }
            }
        `;
    }

    /**
     * Builds the decorative effects: a comet orbiting the ring, an opening shockwave and a hovered slice pulse.
     * Effects live in pseudo-elements so they never replace Plasticity's own styles of the menu parts.
     * The comet is clipped to the ring rim by its own mask, so it stays a thin ring even if its box differs.
     * @returns {string} CSS text.
     */
    function buildEffectsCss() {
        return `
            /* --pcmc-radial-comet: comet brightness (0 hides it), --pcmc-radial-orbit: one lap duration */
            div.z-radial-menu {
                --pcmc-radial-comet: 1;
                --pcmc-radial-orbit: 2.6s;
            }

            @keyframes pcmc-radial-orbit {
                from { rotate: 0deg; }
                to   { rotate: 360deg; }
            }
            @keyframes pcmc-radial-comet-in {
                from { opacity: 0; }
                to   { opacity: var(--pcmc-radial-comet); }
            }
            @keyframes pcmc-radial-shockwave {
                0%   { opacity: 0.9; scale: 0.92; border-width: 3px; }
                35%  { opacity: 0.7; }
                100% { opacity: 0;   scale: 1.35; border-width: 1px; }
            }
            @keyframes pcmc-radial-slice-pulse {
                0%, 100% { background-color: rgb(var(--accent-600-rgb, 37 99 235) / 0.32); }
                50%      { background-color: rgb(var(--accent-500-rgb, 59 130 246) / 0.5); }
            }
            @keyframes pcmc-radial-center-flash {
                from { border-color: rgb(var(--accent-500-rgb, 59 130 246)); }
            }

            /* Comet: a bright head with a fading tail running around the ring rim */
            div.z-radial-menu > div:first-of-type::before {
                content: '' !important;
                position: absolute !important;
                inset: 0 !important;
                border-radius: 50% !important;
                pointer-events: none !important;
                background: conic-gradient(from 0deg,
                    transparent 0deg 250deg,
                    rgb(var(--accent-400-rgb, 96 165 250) / 0.15) 290deg,
                    rgb(var(--accent-300-rgb, 147 197 253) / 0.8) 352deg,
                    rgb(255 255 255) 358deg,
                    transparent 360deg) !important;
                -webkit-mask: radial-gradient(closest-side, transparent calc(100% - 8px), black calc(100% - 7px));
                mask: radial-gradient(closest-side, transparent calc(100% - 8px), black calc(100% - 7px));
                animation:
                    pcmc-radial-orbit var(--pcmc-radial-orbit) linear infinite,
                    pcmc-radial-comet-in calc(var(--pcmc-radial-anim) * 2) ease-out calc(var(--pcmc-radial-anim) * 0.5) both;
            }

            /* Shockwave: a thin accent ring bursts out once when the menu opens */
            div.z-radial-menu::after {
                content: '';
                position: absolute;
                inset: 0;
                border-radius: 50%;
                border: 2px solid rgb(var(--accent-500-rgb, 59 130 246));
                pointer-events: none;
                animation: pcmc-radial-shockwave calc(var(--pcmc-radial-anim) * 3) cubic-bezier(0.25, 0.8, 0.4, 1) both;
            }

            /* Hovered slice breathes instead of a flat fill */
            div.z-radial-menu > ul > li:hover,
            div.z-radial-menu > ul > li.bg-white\\/5 {
                animation: pcmc-radial-slice-pulse 1.4s ease-in-out infinite;
            }

            /* Center border flashes in the accent color on open, then fades to the theme border */
            div.z-radial-menu > div:last-of-type {
                animation:
                    pcmc-radial-center-in var(--pcmc-radial-anim) var(--pcmc-radial-spring) calc(var(--pcmc-radial-anim) * 0.2) both,
                    pcmc-radial-center-flash calc(var(--pcmc-radial-anim) * 3) ease-out calc(var(--pcmc-radial-anim) * 0.2) both;
            }

            @media (prefers-reduced-motion: reduce) {
                div.z-radial-menu > div:first-of-type::before,
                div.z-radial-menu::after,
                div.z-radial-menu > ul > li:hover,
                div.z-radial-menu > ul > li.bg-white\\/5,
                div.z-radial-menu > div:last-of-type {
                    animation: none !important;
                }
                div.z-radial-menu::after { display: none; }
            }
        `;
    }

    /**
     * Creates the style tag or refreshes its content.
     * Refreshing (instead of returning early) lets a reloaded newer version replace old rules without a restart.
     */
    function injectStyles() {
        var style = document.getElementById(STYLE_ID);
        if (!style) {
            style = document.createElement('style');
            style.id = STYLE_ID;
            document.head.appendChild(style);
        }
        style.dataset.version = VERSION;
        style.textContent = buildCss() + buildAnimationCss() + buildEffectsCss();
        console.log('[PCMC] Radial_FX ' + VERSION + ' loaded.');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectStyles);
        return;
    }
    injectStyles();
})();
