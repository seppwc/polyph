export function LogoWatermark() {
  return (
    <div className="polyph-bg-watermark" aria-hidden="true">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="90 60 236 285"
        fill="none"
      >
        <path
          d="M108 300.461C125.988 314.593 147.043 325 170 330.518V173C170 152.013 187.013 135 208 135C228.987 135 246 152.013 246 173C246 193.987 228.987 211 208 211C195.204 211 183.886 204.676 177 194.983V268.102C186.76 271.281 197.179 273 208 273C263.228 273 308 228.228 308 173C308 117.772 263.228 73 208 73C153.105 73 108.541 117.232 108.005 172H108V300.461Z"
          fill="url(#polyph-watermark-grad)"
        />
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
