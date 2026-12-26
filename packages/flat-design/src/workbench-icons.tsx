import type { FlatShape } from "./scene-types";

const paths = {
  select: <path d="M5 3l14 8-6.5 1.5L10 19z" />,
  hand: (
    <path d="M8 12V5.5a1.5 1.5 0 013 0V11V4.500a1.500 1.500 0 013 0V11V6a1.500 1.500 0 013 0v8a6 6 0 01-6 6h-1a6 6 0 01-5-3l-2.500-4a1.500 1.500 0 012.500-1.500z" />
  ),
  rect: <rect x="4" y="6" width="16" height="12" rx="1" />,
  circle: <circle cx="12" cy="12" r="8" />,
  ellipse: <ellipse cx="12" cy="12" rx="9" ry="6" />,
  line: <path d="M5 19L19 5" />,
  polygon: <path d="M12 5l8 14H4z" />,
  path: <path d="M4 14C4 5 14 3 19 9s-1 11-7 10-8-2-8-5z" />,
  group: (
    <>
      <rect x="4" y="4" width="10" height="10" rx="1" />
      <rect x="10" y="10" width="10" height="10" rx="1" />
    </>
  ),
  ungroup: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="1" />
      <rect x="13" y="13" width="8" height="8" rx="1" />
    </>
  ),
  undo: <path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" />,
  redo: <path d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3" />,
  duplicate: <path d="M9 9h11v11H9zM5 15H4V4h11v1" />,
  delete: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />,
  forward: <path d="M12 19V5M6 11l6-6 6 6" />,
  backward: <path d="M12 5v14M6 13l6 6 6-6" />,
  several: <path d="M4 7l2 2 4-4M4 17l2 2 4-4M14 7h6M14 17h6" />,
  show: (
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  hide: (
    <path d="M3 3l18 18M10 5.300A9 9 0 0112 5c6 0 10 7 10 7a18 18 0 01-3 3.700M6 7.500A17 17 0 002 12s4 7 10 7a9 9 0 004-1" />
  ),
  lock: <path d="M6 11h12v9H6zM8 11V8a4 4 0 018 0v3" />,
  unlock: <path d="M6 11h12v9H6zM8 11V8a4 4 0 017.500-2" />,
  open: <path d="M6 9l6 6 6-6" />,
  closed: <path d="M9 6l6 6-6 6" />,
  layer: <path d="M12 4l9 5-9 5-9-5zM3 14l9 5 9-5" />,
  play: <path d="M7 4l13 8-13 8z" fill="currentColor" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="4" />,
  start: <path d="M6 5v14M19 5l-10 7 10 7z" />,
  record: <circle cx="12" cy="12" r="6" fill="currentColor" />,
  add: <path d="M12 5v14M5 12h14" />,
  fit: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
} as const;

export type WorkbenchIconName = keyof typeof paths;

export function Icon({ name, className }: { name: WorkbenchIconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ?? "size-4 shrink-0"}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

export function shapeIcon(kind: FlatShape["kind"]): WorkbenchIconName {
  return kind;
}
