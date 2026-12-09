export default function DirectorChairIcon({ className, label }) {
  return (
    <svg
      className={className}
      viewBox="0 0 96 64"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : "true"}
      focusable="false"
    >
      <g
        fill="none"
        stroke="#fff"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="3"
      >
        <path d="M27 8 19 57M69 8 77 57M30 28 24 57M66 28 72 57M18 32 31 32M65 32 79 32M22 41 74 57M75 41 25 57" />
      </g>
      <path d="m29 7 39 0 6 20H24zM28 31h41l-4 7H32z" fill="#fff" />
      <text
        x="49"
        y="20"
        fill="#0b2117"
        fontFamily="system-ui, sans-serif"
        fontSize="9"
        fontWeight="700"
        textAnchor="middle"
      >
        Director
      </text>
    </svg>
  );
}
