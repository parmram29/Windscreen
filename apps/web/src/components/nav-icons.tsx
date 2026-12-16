/** Plain line icons for the tabs. Decorative: every tab also has a text label. */
const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  className: 'size-6',
} as const;

export const SearchIcon = () => (
  <svg {...base}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="M16 16 L21 21" />
  </svg>
);

export const BusIcon = () => (
  <svg {...base}>
    <rect x="4" y="3.5" width="16" height="14" rx="3" />
    <path d="M4 11 H20" />
    <path d="M7 17.5 V20.5 M17 17.5 V20.5" />
    <circle cx="8" cy="14.2" r=".6" fill="currentColor" />
    <circle cx="16" cy="14.2" r=".6" fill="currentColor" />
  </svg>
);

export const WheelIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="2" />
    <path d="M12 14 V20.5 M10.2 11 L3.8 9.5 M13.8 11 L20.2 9.5" />
  </svg>
);

export const CarIcon = () => (
  <svg {...base}>
    <path d="M4 15 L5.5 9.5 Q6 8 7.5 8 H16.5 Q18 8 18.5 9.5 L20 15" />
    <rect x="3" y="15" width="18" height="4.5" rx="2" />
    <path d="M6.5 19.5 V21 M17.5 19.5 V21" />
  </svg>
);

export const PersonIcon = () => (
  <svg {...base}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 20 Q5.5 14 12 14 Q18.5 14 19 20" />
  </svg>
);
