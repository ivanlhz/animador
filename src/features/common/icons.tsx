// Iconos de trazo simple (24x24) para la barra de herramientas.
const PATHS = {
  select: 'M5 3l13 8-6 1.5L9 19z',
  translate: 'M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3',
  rotate: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4',
  scale: 'M4 20h7v-7H4zM10 14l9-9M14 5h5v5',
  rectangle: 'M4 6h16v12H4z',
  ellipse: 'M12 5c4.4 0 8 3.1 8 7s-3.6 7-8 7-8-3.1-8-7 3.6-7 8-7z',
  polygon: 'M12 3l8.5 6.2-3.2 10H6.7L3.5 9.2z',
  star: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z',
  pen: 'M12 22L6 14l2-9h8l2 9zM12 22v-8.4M10.4 12a1.6 1.6 0 1 0 3.2 0 1.6 1.6 0 1 0-3.2 0M8 5V2h8v3',
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  artboard: 'M7 3v18M17 3v18M3 7h18M3 17h18',
  image: 'M3.5 5h17v14h-17zM3.5 16l5-5 4 4 3-3 5 5M15.5 9.2a.7.7 0 1 0 1.4 0 .7.7 0 1 0-1.4 0',
  group: 'M2.5 6V2.5H6M18 2.5h3.5V6M21.5 18v3.5H18M6 21.5H2.5V18M6 6h5v5H6zM13 13h5v5h-5z',
  bone: 'M5 19l3-9 3-3 9-3-3 9-3 3z M5 19l5-1',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  play: 'M7 4l13 8-13 8z',
  pause: 'M7 4h4v16H7zM14 4h4v16h-4z',
  toStart: 'M6 4v16M20 4L9 12l11 8z',
  toEnd: 'M18 4v16M4 4l11 8-11 8z',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeOff: 'M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.1 6.2A17 17 0 0 0 2 12s4 7 10 7a9.6 9.6 0 0 0 4.2-.9',
  eyedropper: 'M4 20l1-4 9.5-9.5 3 3L8 19zM13 8l3 3M15.5 5.5l1.8-1.8a2.1 2.1 0 0 1 3 3L18.5 8.5',
  screen: 'M3 5h18v11H3zM8 20h8M12 16v4',
  chevronRight: 'M9 6l6 6-6 6',
  chevronDown: 'M6 9l6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  alignLeft: 'M4 3v18M8 7h12M8 14h7',
  alignCenterH: 'M12 3v18M6 7h12M8.5 14h7',
  alignRight: 'M20 3v18M4 7h12M9 14h7',
  alignTop: 'M3 4h18M7 8v12M14 8v7',
  alignMiddleV: 'M3 12h18M7 6v12M14 8.5v7',
  alignBottom: 'M3 20h18M7 4v12M14 9v7',
  distributeH: 'M4 3v18M20 3v18M10 7h4v10h-4z',
  distributeV: 'M3 4h18M3 20h18M7 10h10v4H7z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  monitor: 'M3 4h18v12H3zM8 20h8M12 16v4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  unlink: 'M9 15l-1.2 1.2a4 4 0 0 1-5.7-5.7l3-3A4 4 0 0 1 11 7.4M15 9l1.2-1.2a4 4 0 0 1 5.7 5.7l-3 3A4 4 0 0 1 13 16.6M8 3v2M3 8h2M16 21v-2M21 16h-2',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.6-1.6',
  timeline: 'M4 6h16M4 12h10M4 18h13M17 10l3 2-3 2',
  stateMachine: 'M3 5h7v5H3zM14 14h7v5h-7zM10 7.5h4a2 2 0 0 1 2 2V14M14 12l2 2 2-2',
  arrowUp: 'M12 19V5M6 11l6-6 6 6',
  arrowDown: 'M12 5v14M6 13l6 6 6-6',
  arrowLeft: 'M19 12H5M11 6l-6 6 6 6',
  arrowRight: 'M5 12h14M13 6l6 6-6 6',
  stop: 'M6 6h12v12H6z',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  listener: 'M9 9l10 4-4 2-2 4zM4 4l2 2M9 3v3M3 9h3',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
