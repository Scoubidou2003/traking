/**
 * Animated hero illustration: a route drawn between hubs, a parcel travelling
 * along it, pulsing delivery point. Pure SVG + CSS (no image asset).
 */
export function HeroScene() {
  const route = 'M40 300 C 140 300, 150 180, 250 180 S 360 70, 460 90';
  return (
    <div className="relative mx-auto aspect-[5/4] w-full max-w-lg" aria-hidden="true">
      <div className="ht-blob absolute -left-6 top-6 h-48 w-48 rounded-full bg-brand/20 blur-3xl" />
      <div
        className="ht-blob absolute bottom-0 right-0 h-56 w-56 rounded-full bg-info/20 blur-3xl"
        style={{ animationDelay: '-6s' }}
      />
      <svg viewBox="0 0 500 380" className="relative h-full w-full">
        <defs>
          <pattern id="ht-grid" width="28" height="28" patternUnits="userSpaceOnUse">
            <path d="M28 0H0V28" fill="none" stroke="var(--border)" strokeWidth="1" />
          </pattern>
          <linearGradient id="ht-route-grad" x1="0" x2="1">
            <stop offset="0" stopColor="var(--primary)" />
            <stop offset="1" stopColor="var(--brand-accent)" />
          </linearGradient>
        </defs>
        <rect
          x="10"
          y="20"
          width="480"
          height="340"
          rx="28"
          fill="var(--card)"
          stroke="var(--border)"
        />
        <rect x="10" y="20" width="480" height="340" rx="28" fill="url(#ht-grid)" opacity="0.6" />

        <path d={route} fill="none" stroke="var(--border)" strokeWidth="10" strokeLinecap="round" />
        <path
          className="ht-route"
          d={route}
          fill="none"
          stroke="url(#ht-route-grad)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray="1 14"
        />
        <path
          className="ht-route"
          d={route}
          fill="none"
          stroke="url(#ht-route-grad)"
          strokeWidth="4"
          strokeLinecap="round"
        />

        {/* Hubs */}
        {[
          [40, 300],
          [250, 180],
        ].map(([x, y]) => (
          <g key={`${x}-${y}`}>
            <circle cx={x} cy={y} r="14" fill="var(--primary)" />
            <circle cx={x} cy={y} r="5" fill="var(--card)" />
          </g>
        ))}

        {/* Destination with pulse */}
        <g transform="translate(460 90)">
          <circle r="22" fill="var(--brand-accent)" opacity="0.18">
            <animate attributeName="r" values="14;30;14" dur="2.4s" repeatCount="indefinite" />
            <animate
              attributeName="opacity"
              values="0.35;0;0.35"
              dur="2.4s"
              repeatCount="indefinite"
            />
          </circle>
          <path
            d="M0-22a14 14 0 0 1 14 14c0 11-14 24-14 24S-14 3-14-8A14 14 0 0 1 0-22z"
            fill="var(--brand-accent)"
          />
          <circle cy="-8" r="5" fill="var(--card)" />
        </g>

        {/* Parcel travelling along the route */}
        <g>
          <animateMotion
            dur="7s"
            repeatCount="indefinite"
            rotate="0"
            path={route}
            keyPoints="0;1;1"
            keyTimes="0;0.85;1"
            calcMode="spline"
            keySplines="0.4 0 0.2 1;0 0 1 1"
          />
          <g transform="translate(-16 -30)">
            <rect width="32" height="26" rx="5" fill="hsl(35 70% 58%)" />
            <path d="M0 9h32M16 0v26" stroke="hsl(35 55% 42%)" strokeWidth="2" />
          </g>
        </g>

        {/* Status card */}
        <g className="ht-float" style={{ transformOrigin: 'center' }}>
          <rect
            x="285"
            y="245"
            width="185"
            height="78"
            rx="14"
            fill="var(--card)"
            stroke="var(--border)"
          />
          <circle cx="310" cy="272" r="7" fill="var(--success)" />
          <rect
            x="324"
            y="266"
            width="110"
            height="10"
            rx="5"
            fill="var(--foreground)"
            opacity="0.8"
          />
          <rect
            x="304"
            y="292"
            width="140"
            height="8"
            rx="4"
            fill="var(--muted-foreground)"
            opacity="0.5"
          />
          <rect
            x="304"
            y="306"
            width="90"
            height="8"
            rx="4"
            fill="var(--muted-foreground)"
            opacity="0.35"
          />
        </g>
      </svg>
    </div>
  );
}
