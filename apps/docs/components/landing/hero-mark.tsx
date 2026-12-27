import { LOGO_MARK_PATH } from "../logo";
import styles from "./landing-page.module.css";

/** The Polyph symbol with outlined copies of itself fanned out behind it. */
export function HeroMark() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={styles.heroMark}
      viewBox="90 60 236 285"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="polyph-hero-mark-gradient"
          x1="132.5"
          y1="63"
          x2="295"
          y2="360.5"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#FFEC43" />
          <stop offset="1" stopColor="#FFA132" />
        </linearGradient>
        {/* Finds the solid blue blocks, grows them by a pixel to cover soft edges, and cuts them out. */}
        <filter
          id="polyph-hero-cutout"
          x="-10%"
          y="-50%"
          width="120%"
          height="220%"
          colorInterpolationFilters="sRGB"
        >
          <feColorMatrix
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 4 4 -5.6"
            result="blocks"
          />
          <feMorphology in="blocks" operator="dilate" radius="1" result="gap" />
          <feComposite in="SourceGraphic" in2="gap" operator="out" />
        </filter>
      </defs>
      <path className={styles.heroMarkFarEcho} d={LOGO_MARK_PATH} />
      <path className={styles.heroMarkMiddleEcho} d={LOGO_MARK_PATH} />
      <path className={styles.heroMarkNearEcho} d={LOGO_MARK_PATH} />
      <path d={LOGO_MARK_PATH} fill="url(#polyph-hero-mark-gradient)" />
    </svg>
  );
}

/**
 * A copy of the symbol that fades out to the left. It lies under `HeroMark` and
 * shows only through the notch that the headline cuts out of it. The fade runs
 * across the stem, whose left and right edges are at x 108 and x 170.
 */
export function HeroMarkFade() {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={`${styles.heroMark} ${styles.heroMarkFade}`}
      viewBox="90 60 236 285"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="polyph-hero-fade-gradient"
          x1="110"
          y1="0"
          x2="170"
          y2="0"
          gradientUnits="userSpaceOnUse"
        >
          {/* Eased at both ends, so that the fade has no visible start or stop. */}
          <stop stopColor="#fff" stopOpacity="0" />
          <stop offset=".2" stopColor="#fff" stopOpacity=".07" />
          <stop offset=".4" stopColor="#fff" stopOpacity=".3" />
          <stop offset=".6" stopColor="#fff" stopOpacity=".65" />
          <stop offset=".8" stopColor="#fff" stopOpacity=".92" />
          <stop offset="1" stopColor="#fff" />
        </linearGradient>
        <mask
          id="polyph-hero-fade-mask"
          maskUnits="userSpaceOnUse"
          x="90"
          y="60"
          width="236"
          height="285"
        >
          <rect
            x="90"
            y="60"
            width="236"
            height="285"
            fill="url(#polyph-hero-fade-gradient)"
          />
        </mask>
      </defs>
      <path
        d={LOGO_MARK_PATH}
        fill="url(#polyph-hero-mark-gradient)"
        mask="url(#polyph-hero-fade-mask)"
      />
    </svg>
  );
}
