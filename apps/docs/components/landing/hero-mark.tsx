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
      </defs>
      <path className={styles.heroMarkFarEcho} d={LOGO_MARK_PATH} />
      <path className={styles.heroMarkMiddleEcho} d={LOGO_MARK_PATH} />
      <path className={styles.heroMarkNearEcho} d={LOGO_MARK_PATH} />
      <path d={LOGO_MARK_PATH} fill="url(#polyph-hero-mark-gradient)" />
    </svg>
  );
}
