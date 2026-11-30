// Monochrome pictograms for low-literacy meaning (dose timing, food, tablets, follow-up, 108, sex, consent).
// One stroke weight, currentColor only, so they print crisp on thermal paper and render the same on every OS.
// Never emoji (spec §3.4). Each has an accessible name via <title>.
import type { ReactNode, SVGProps } from 'react';

export type PictogramProps = { size?: number | string; title: string; className?: string } & Omit<SVGProps<SVGSVGElement>, 'children'>;

function Pictogram({ size = 32, title, className, children, ...rest }: PictogramProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      role="img"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...rest}
    >
      <title>{title}</title>
      {children}
    </svg>
  );
}

const rays = (cx: number, cy: number, r1: number, r2: number, angles: number[]) =>
  angles.map((a) => {
    const rad = (a * Math.PI) / 180;
    return <line key={a} x1={cx + r1 * Math.cos(rad)} y1={cy - r1 * Math.sin(rad)} x2={cx + r2 * Math.cos(rad)} y2={cy - r2 * Math.sin(rad)} />;
  });

export const Morning = (p: PictogramProps) => (
  <Pictogram {...p}>
    <line x1="4" y1="34" x2="44" y2="34" />
    <path d="M14 34a10 10 0 0 1 20 0" />
    {rays(24, 34, 14, 19, [30, 60, 90, 120, 150])}
    <line x1="12" y1="41" x2="36" y2="41" />
  </Pictogram>
);

export const Afternoon = (p: PictogramProps) => (
  <Pictogram {...p}>
    <circle cx="24" cy="24" r="8" />
    {rays(24, 24, 13, 19, [0, 45, 90, 135, 180, 225, 270, 315])}
  </Pictogram>
);

export const Night = (p: PictogramProps) => (
  <Pictogram {...p}>
    <path d="M30 8a16 16 0 1 0 10 26A13 13 0 0 1 30 8Z" />
    <path d="M37 11l1.2 2.6L41 15l-2.8 1.4L37 19l-1.2-2.6L33 15l2.8-1.4Z" strokeWidth={1.8} />
  </Pictogram>
);

/** Empty plate: take before eating. */
export const BeforeFood = (p: PictogramProps) => (
  <Pictogram {...p}>
    <circle cx="24" cy="26" r="14" />
    <circle cx="24" cy="26" r="8" strokeDasharray="3 3" />
    <path d="M8 8v8M5 8v5a3 3 0 0 0 6 0V8M40 8c-3 2-3 8 0 9v-9Zm0 9v0" />
  </Pictogram>
);

/** Plate with food: take after eating. */
export const AfterFood = (p: PictogramProps) => (
  <Pictogram {...p}>
    <circle cx="24" cy="26" r="14" />
    <path d="M17 27c2-5 5-6 7-6s5 1 7 6Z" fill="currentColor" stroke="none" />
    <path d="M8 8v8M5 8v5a3 3 0 0 0 6 0V8M40 8c-3 2-3 8 0 9v-9Z" />
  </Pictogram>
);

/** Capsule (half filled) + round tablet: reads as "medicine", never as a "no" sign. */
export const Tablet = (p: PictogramProps) => (
  <Pictogram {...p}>
    <g transform="rotate(-35 20 22)">
      <rect x="6" y="15" width="28" height="14" rx="7" />
      <path d="M20 15h-7a7 7 0 0 0 0 14h7Z" fill="currentColor" stroke="none" />
    </g>
    <circle cx="35" cy="35" r="7" />
    <line x1="31" y1="35" x2="39" y2="35" strokeWidth={2} />
  </Pictogram>
);

export const FollowUp = (p: PictogramProps) => (
  <Pictogram {...p}>
    <rect x="7" y="10" width="34" height="30" rx="3" />
    <line x1="7" y1="18" x2="41" y2="18" />
    <line x1="16" y1="6" x2="16" y2="13" />
    <line x1="32" y1="6" x2="32" y2="13" />
    <path d="M17 29l5 5 9-10" />
  </Pictogram>
);

export const Call108 = (p: PictogramProps) => (
  <Pictogram {...p}>
    <path d="M10 6h7l3 8-4 3a20 20 0 0 0 9 9l3-4 8 3v7a3 3 0 0 1-3 3A30 30 0 0 1 7 9a3 3 0 0 1 3-3Z" />
    <text x="30" y="16" fontSize="11" fontWeight="700" fill="currentColor" stroke="none" fontFamily="Noto Sans, sans-serif">
      108
    </text>
  </Pictogram>
);

export const Male = (p: PictogramProps) => (
  <Pictogram {...p}>
    <circle cx="24" cy="10" r="5" />
    <path d="M16 20h16v13h-4v11h-8V33h-4Z" />
  </Pictogram>
);

export const Female = (p: PictogramProps) => (
  <Pictogram {...p}>
    <circle cx="24" cy="10" r="5" />
    <path d="M24 18l-10 18h6v8h8v-8h6Z" />
  </Pictogram>
);

export const OtherSex = (p: PictogramProps) => (
  <Pictogram {...p}>
    <circle cx="24" cy="10" r="5" />
    <path d="M16 22a8 6 0 0 1 16 0v11h-4v11h-8V33h-4Z" />
  </Pictogram>
);

export const ConsentData = (p: PictogramProps) => (
  <Pictogram {...p}>
    <path d="M12 5h17l8 8v30H12Z" />
    <path d="M29 5v8h8M18 22h13M18 29h13M18 36h8" />
  </Pictogram>
);

export const ConsentDoctor = (p: PictogramProps) => (
  <Pictogram {...p}>
    <circle cx="24" cy="12" r="6" />
    <path d="M10 43c0-9 6-15 14-15s14 6 14 15" />
    <path d="M24 32v7M20.5 35.5h7" />
  </Pictogram>
);

export const ConsentCalls = (p: PictogramProps) => (
  <Pictogram {...p}>
    <rect x="14" y="4" width="20" height="40" rx="3" />
    <line x1="21" y1="38" x2="27" y2="38" />
    <path d="M38 14a8 8 0 0 1 0 12M42 10a14 14 0 0 1 0 20" strokeWidth={2} />
  </Pictogram>
);

export const ConsentMap = (p: PictogramProps) => (
  <Pictogram {...p}>
    <path d="M24 44s13-13 13-24a13 13 0 0 0-26 0c0 11 13 24 13 24Z" />
    <circle cx="24" cy="20" r="5" />
  </Pictogram>
);
