/**
 * Decorative drawing of the building on offer: a four-storey town house with
 * balconies, a tree and the sun, so the listing has a picture without loading
 * an image. Hidden from assistive technology; the title and facts carry the
 * content. Colours come from the page's custom properties.
 */
export function FlatIllustration() {
  return (
    <svg
      className="flat-illustration"
      viewBox="0 0 480 320"
      preserveAspectRatio="xMidYMid slice"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="480" height="320" fill="var(--color-sky)" />
      <circle cx="400" cy="64" r="30" fill="var(--color-accent)" opacity="0.9" />
      <path d="M0 262c80-22 160-22 240-8s160 14 240-6v72H0z" fill="var(--color-meadow)" />

      <g>
        <rect x="140" y="70" width="200" height="214" rx="4" fill="var(--color-facade)" />
        <path d="M128 76 240 30l112 46z" fill="var(--color-primary)" />
        <rect x="140" y="76" width="200" height="8" fill="var(--color-primary-dark)" opacity="0.35" />

        {[100, 150, 200].map((y) => (
          <g key={y}>
            {[162, 222, 282].map((x) => (
              <rect key={x} x={x} y={y} width="36" height="32" rx="3" fill="var(--color-window)" />
            ))}
          </g>
        ))}

        <rect x="214" y="130" width="52" height="8" rx="2" fill="var(--color-primary)" />
        <rect x="214" y="180" width="52" height="8" rx="2" fill="var(--color-primary)" />

        <rect x="222" y="238" width="36" height="46" rx="3" fill="var(--color-primary)" />
        <circle cx="250" cy="262" r="2.5" fill="var(--color-accent)" />
        <rect x="162" y="246" width="36" height="28" rx="3" fill="var(--color-window)" />
        <rect x="282" y="246" width="36" height="28" rx="3" fill="var(--color-window)" />
      </g>

      <g>
        <rect x="70" y="222" width="10" height="62" rx="3" fill="var(--color-trunk)" />
        <circle cx="75" cy="206" r="36" fill="var(--color-tree)" />
        <circle cx="54" cy="226" r="22" fill="var(--color-tree)" />
        <circle cx="98" cy="224" r="24" fill="var(--color-tree)" />
      </g>
      <g>
        <rect x="398" y="240" width="8" height="46" rx="3" fill="var(--color-trunk)" />
        <circle cx="402" cy="226" r="26" fill="var(--color-tree)" />
      </g>
      <rect x="0" y="284" width="480" height="36" fill="var(--color-path)" />
    </svg>
  );
}
