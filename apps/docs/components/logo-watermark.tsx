import { LOGO_MARK_PATH } from "./logo";

export function LogoWatermark() {
  return (
    <div className="polyph-bg-watermark" aria-hidden="true">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="90 60 236 285"
        fill="none"
      >
        <path d={LOGO_MARK_PATH} fill="url(#polyph-watermark-grad)" />
        <defs>
          <linearGradient
            id="polyph-watermark-grad"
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
      </svg>
    </div>
  );
}
