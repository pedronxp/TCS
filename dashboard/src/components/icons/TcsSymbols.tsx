/* eslint-disable react-refresh/only-export-components */
import { forwardRef, type ComponentType, type ReactNode, type SVGProps } from 'react';

// TCS Symbols — conjunto próprio de ícones do design aprovado (não são SF Symbols nem lucide).
// Grade 24, traço 1,75, pontas e junções arredondadas. Ativo: traço 1,9 com preenchimento suave (.18).
// Fonte: kit das pranchas (IC2). Mesmo desenho no app e no painel.
const PATHS = {
  home: <><path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.5h-6v5.5H5.5A1.5 1.5 0 0 1 4 19z"/></>,
  clipboard: <><rect x="5" y="4.5" width="14" height="16" rx="2.5"/><path d="M9 4.5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v.5"/><path d="M8.5 10h7M8.5 13.5h7M8.5 17h4"/></>,
  bell: <><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></>,
  grid: <><rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/></>,
  map: <><path d="M9 4.5 4 6.5v13l5-2 6 2 5-2v-13l-5 2z"/><path d="M9 4.5v13M15 6.5v13"/></>,
  person: <><circle cx="12" cy="8" r="3.75"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></>,
  person2: <><circle cx="9" cy="8.5" r="3.25"/><path d="M3 19.5a6 6 0 0 1 12 0"/><path d="M15.5 5.5a3.25 3.25 0 0 1 0 6"/><path d="M17.5 13.8a6 6 0 0 1 3.5 5.7"/></>,
  plus: <><path d="M12 5v14M5 12h14"/></>,
  plus_circle: <><circle cx="12" cy="12" r="8.5"/><path d="M12 8.5v7M8.5 12h7"/></>,
  search: <><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></>,
  filter: <><path d="M4 6.5h16M7 12h10M10 17.5h4"/></>,
  more: <><circle cx="6" cy="12" r="1.25" fill="currentColor"/><circle cx="12" cy="12" r="1.25" fill="currentColor"/><circle cx="18" cy="12" r="1.25" fill="currentColor"/></>,
  more_circle: <><circle cx="12" cy="12" r="8.5"/><circle cx="8.25" cy="12" r=".9" fill="currentColor"/><circle cx="12" cy="12" r=".9" fill="currentColor"/><circle cx="15.75" cy="12" r=".9" fill="currentColor"/></>,
  chev_l: <><path d="m15 5-7 7 7 7"/></>,
  chev_r: <><path d="m9 5 7 7-7 7"/></>,
  chev_d: <><path d="m5 9 7 7 7-7"/></>,
  chev_u: <><path d="m5 15 7-7 7 7"/></>,
  updown: <><path d="m8 9 4-4 4 4M8 15l4 4 4-4"/></>,
  xmark: <><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></>,
  check: <><path d="m5 12.5 4.5 4.5L19 7.5"/></>,
  check_circle: <><circle cx="12" cy="12" r="8.5"/><path d="m8.3 12.3 2.6 2.6 5-5.2"/></>,
  camera: <><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3l1.5-2.2h5.4L16.2 7h2.3A1.5 1.5 0 0 1 20 8.5V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18z"/><circle cx="12" cy="13" r="3.4"/></>,
  photo: <><rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4.5 3.5 3 3-2.5L20 17"/></>,
  pin: <><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></>,
  location: <><path d="M20 4 4 10.5l7 2.5 2.5 7z"/></>,
  calendar: <><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></>,
  clock: <><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></>,
  doc: <><path d="M7 3.5h6.5L18 8v11a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13.5 3.5V8H18"/><path d="M8.5 12.5h7M8.5 16h5"/></>,
  doc_check: <><path d="M7 3.5h6.5L18 8v11a1.5 1.5 0 0 1-1.5 1.5h-9.5A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13.5 3.5V8H18"/><path d="m9 14 2 2 4-4"/></>,
  signature: <><path d="M4 17.5c2-3 3.5-9 5.5-9 1.6 0 .2 6.5 2 6.5 1.3 0 2-2.5 3.2-2.5 1 0 .8 2 2 2 .8 0 1.5-.6 2.3-1.3"/><path d="M4 20.5h16"/></>,
  shield: <><path d="M12 3.5 5 6v5.5c0 4.5 3 7.7 7 9 4-1.3 7-4.5 7-9V6z"/></>,
  shield_check: <><path d="M12 3.5 5 6v5.5c0 4.5 3 7.7 7 9 4-1.3 7-4.5 7-9V6z"/><path d="m9 12 2.2 2.2L15.5 10"/></>,
  warn: <><path d="M10.3 4.6a2 2 0 0 1 3.4 0l7 12.1a2 2 0 0 1-1.7 3H5a2 2 0 0 1-1.7-3z"/><path d="M12 9.5v4"/><circle cx="12" cy="16.6" r=".9" fill="currentColor"/></>,
  info: <><circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.9" r=".9" fill="currentColor"/></>,
  house: <><path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5.5h4V20"/></>,
  house_crack: <><path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/><path d="m12 8-1.5 3.5 2.5 1.5-1.5 4"/></>,
  landslide: <><path d="M3 19.5h18"/><path d="M3 19.5 10 8l3.5 4.5 2-2.5 5.5 9.5"/><circle cx="16.5" cy="15.5" r="1" fill="currentColor"/><circle cx="13.5" cy="17" r=".8" fill="currentColor"/></>,
  flood: <><path d="M3 15c1.5 0 1.5-1.2 3-1.2s1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2"/><path d="M3 19c1.5 0 1.5-1.2 3-1.2s1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2 1.5-1.2 3-1.2 1.5 1.2 3 1.2"/><path d="M6.5 11V7.5L12 3.5l5.5 4V11"/></>,
  tree: <><path d="M12 20.5v-5"/><path d="M12 3.5c3.6 0 6 2.8 6 6 0 3.2-2.6 5.5-6 5.5s-6-2.3-6-5.5c0-3.2 2.4-6 6-6z"/></>,
  wifi_off: <><path d="M4 4l16 16"/><path d="M8.5 15.8a5 5 0 0 1 7 0"/><path d="M5.2 12.4A9.6 9.6 0 0 1 9 10.3M14.8 10.2a9.6 9.6 0 0 1 4 2.2"/><path d="M2.5 9a14 14 0 0 1 3.4-2.2M10 5.6a14 14 0 0 1 11.5 3.4"/><circle cx="12" cy="19" r=".9" fill="currentColor"/></>,
  sync: <><path d="M19.5 12a7.5 7.5 0 0 1-13 5.1"/><path d="M4.5 12a7.5 7.5 0 0 1 13-5.1"/><path d="M17.5 3.5v3.4h-3.4M6.5 20.5v-3.4h3.4"/></>,
  cloud_up: <><path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4 1.6A3.8 3.8 0 0 1 17.5 18.5"/><path d="M12 12v7.5M9.3 14.5 12 11.8l2.7 2.7"/></>,
  share: <><path d="M12 3.5v11"/><path d="M8.3 7.2 12 3.5l3.7 3.7"/><path d="M8 10.5H6.5A1.5 1.5 0 0 0 5 12v7a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-7a1.5 1.5 0 0 0-1.5-1.5H16"/></>,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2.2"/><path d="M15.5 8.5V6.2a1.7 1.7 0 0 0-1.7-1.7H6.2a1.7 1.7 0 0 0-1.7 1.7v7.6c0 .9.8 1.7 1.7 1.7h2.3"/></>,
  trash: <><path d="M4.5 7h15M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2"/><path d="M6.5 7 7.3 19a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7"/></>,
  archive: <><rect x="3.5" y="4.5" width="17" height="4.5" rx="1.5"/><path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9"/><path d="M10 13h4"/></>,
  pencil: <><path d="M15.5 4.5 19.5 8.5 8.5 19.5H4.5v-4z"/><path d="m13 7 4 4"/></>,
  send: <><path d="M20.5 3.5 10.5 13.5"/><path d="M20.5 3.5 14 20.5l-3.5-7-7-3.5z"/></>,
  paperclip: <><path d="m19 11.5-6.8 6.8a4.5 4.5 0 0 1-6.4-6.4l7.2-7.2a3 3 0 0 1 4.3 4.3l-7.2 7.2a1.5 1.5 0 0 1-2.1-2.1L14.6 7.5"/></>,
  chart: <><path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6.5" rx="1"/><rect x="10.5" y="6.5" width="3" height="11" rx="1"/><rect x="15.5" y="13.5" width="3" height="4" rx="1"/></>,
  gauge: <><path d="M4.2 17a8.5 8.5 0 1 1 15.6 0"/><path d="m12 13 3.5-4"/><circle cx="12" cy="13.5" r="1.3"/></>,
  checklist: <><path d="m4 6.5 1.5 1.5L8.5 5M4 12.5 5.5 14l3-3M4 18.5 5.5 20l3-3"/><path d="M11.5 6.5h8.5M11.5 12.5h8.5M11.5 18.5h8.5"/></>,
  qe: <><rect x="4" y="3.5" width="12" height="16" rx="2.5"/><path d="M7.5 8h5M7.5 11.5h3"/><circle cx="15.5" cy="15.5" r="3.5"/><path d="m18 18 2.5 2.5"/></>,
  sliders: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></>,
  gear: <><circle cx="12" cy="12" r="3"/><path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6"/></>,
  key: <><circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 7l2.5 2.5M14 9l2 2"/></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></>,
  card: <><rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 14.5h4"/></>,
  help: <><circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.6a2.5 2.5 0 1 1 3.3 2.4c-.6.2-.9.8-.9 1.4v.4"/><circle cx="12" cy="16.6" r=".9" fill="currentColor"/></>,
  chat: <><path d="M4.5 6.5A2 2 0 0 1 6.5 4.5h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4.5 3.5v-3.5a2 2 0 0 1-1-1.7z"/></>,
  book: <><path d="M12 6.5C10.5 5 8.3 4.5 4.5 4.5v14c3.8 0 6 .5 7.5 2 1.5-1.5 3.7-2 7.5-2v-14c-3.8 0-6 .5-7.5 2z"/><path d="M12 6.5v14"/></>,
  graduation: <><path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.3c1.5 1.4 3.5 2.2 5.5 2.2s4-.8 5.5-2.2v-4.3"/><path d="M21.5 9.5v5"/></>,
  building: <><path d="M4.5 20.5V6l7.5-2.5V20.5M12 8.5h7.5v12"/><path d="M3 20.5h18M7.5 9h1.5M7.5 12.5h1.5M7.5 16h1.5M15 12h1.5M15 15.5h1.5"/></>,
  layers: <><path d="M12 4 3.5 8.5 12 13l8.5-4.5z"/><path d="m3.5 12.5 8.5 4.5 8.5-4.5"/><path d="m3.5 16.5 8.5 4.5 8.5-4.5"/></>,
  flag: <><path d="M5.5 21V4.5"/><path d="M5.5 5c4-2 6.5 2 11 0v8.5c-4.5 2-7-2-11 0"/></>,
  bolt: <><path d="M13 3 5.5 13.5H12L11 21l7.5-10.5H12z"/></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></>,
  eye_off: <><path d="M4 4l16 16"/><path d="M9.9 6A9.5 9.5 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-2.7 3.4M6.3 7.6A17.7 17.7 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.3-1"/></>,
  qr: <><rect x="4" y="4" width="6" height="6" rx="1.2"/><rect x="14" y="4" width="6" height="6" rx="1.2"/><rect x="4" y="14" width="6" height="6" rx="1.2"/><path d="M14 14h2.5v2.5H14zM17.5 17.5H20V20h-2.5zM14 20h1M20 14v1"/></>,
  download: <><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4.5 16.5V19a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-2.5"/></>,
  arrow_r: <><path d="M4.5 12h15M13.5 6l6 6-6 6"/></>,
  arrow_l: <><path d="M19.5 12h-15M10.5 6l-6 6 6 6"/></>,
  undo: <><path d="M9 14 4.5 9.5 9 5"/><path d="M4.5 9.5h10a5 5 0 0 1 0 10H11"/></>,
  mic: <><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></>,
  moon: <><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/></>,
  sun: <><circle cx="12" cy="12" r="3.8"/><path d="M12 3v1.8M12 19.2V21M3 12h1.8M19.2 12H21M5.6 5.6l1.3 1.3M17.1 17.1l1.3 1.3M5.6 18.4l1.3-1.3M17.1 6.9l1.3-1.3"/></>,
  logout: <><path d="M14 4.5H6.5A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5H14"/><path d="M10.5 12h10M17 8.5l3.5 3.5-3.5 3.5"/></>,
  terminal: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="m7.5 9.5 3 2.5-3 2.5M12.5 15h4"/></>,
  list: <><path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="5" cy="6.5" r="1" fill="currentColor"/><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="5" cy="17.5" r="1" fill="currentColor"/></>,
  sort: <><path d="M7 4.5v15M3.8 16.3 7 19.5l3.2-3.2M17 19.5v-15M13.8 7.7 17 4.5l3.2 3.2"/></>,
  star: <><path d="m12 4 2.4 5 5.4.7-4 3.8 1 5.4L12 16.3 7.2 18.9l1-5.4-4-3.8 5.4-.7z"/></>,
  phone: <><path d="M5 4.5h3.2L9.8 8.6 7.7 10a10.5 10.5 0 0 0 6.3 6.3l1.4-2.1 4.1 1.6V19a1.5 1.5 0 0 1-1.6 1.5A15.5 15.5 0 0 1 3.5 6.1 1.5 1.5 0 0 1 5 4.5z"/></>,
  mail: <><rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="m4 7 8 6 8-6"/></>,
  compass: <><circle cx="12" cy="12" r="8.5"/><path d="m15.5 8.5-2 5-5 2 2-5z"/></>,
  target: <><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></>,
  tray: <><path d="M3.5 13.5 6 5.5h12l2.5 8V18a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z"/><path d="M3.5 13.5h5a3.5 3.5 0 0 0 7 0h5"/></>,
  person_badge: <><rect x="4" y="3.5" width="16" height="17" rx="2.5"/><circle cx="12" cy="10" r="2.6"/><path d="M7.8 17a4.5 4.5 0 0 1 8.4 0"/></>,
  scale: <><path d="M12 4v16M7 20h10M5 7.5h14"/><path d="m5 7.5-2.5 6a2.5 2.5 0 0 0 5 0zM19 7.5l-2.5 6a2.5 2.5 0 0 0 5 0z"/></>,
} satisfies Record<string, ReactNode>;

export type TcsSymbolName = keyof typeof PATHS;

export type TcsSymbolProps = Omit<SVGProps<SVGSVGElement>, 'ref' | 'name'> & {
  /** Estado ativo (item de menu atual): traço 1,9 e preenchimento suave. */
  active?: boolean;
  size?: number | string;
};

/** Tipo comum para ícones do kit (TCS Symbols e, onde ainda houver, lucide). */
export type IconComponent = ComponentType<TcsSymbolProps>;

export const TcsSymbol = forwardRef<SVGSVGElement, TcsSymbolProps & { name: TcsSymbolName }>(
  ({ name, active = false, size = 24, strokeWidth, ...props }, ref) => (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={active ? 'currentColor' : 'none'}
      fillOpacity={active ? 0.18 : undefined}
      stroke="currentColor"
      strokeWidth={strokeWidth ?? (active ? 1.9 : 1.75)}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={props['aria-label'] ? undefined : true}
      focusable="false"
      data-symbol={name}
      {...props}
    >
      {PATHS[name]}
    </svg>
  ),
);
TcsSymbol.displayName = 'TcsSymbol';

function symbol(name: TcsSymbolName): IconComponent {
  const Icon = forwardRef<SVGSVGElement, TcsSymbolProps>((props, ref) => <TcsSymbol ref={ref} name={name} {...props} />);
  Icon.displayName = `Sym.${name}`;
  return Icon as IconComponent;
}

/** Ícones por nome: `<Sym.home className="h-[18px] w-[18px]" />`. */
export const Sym = Object.fromEntries(
  (Object.keys(PATHS) as TcsSymbolName[]).map((name) => [name, symbol(name)]),
) as Record<TcsSymbolName, IconComponent>;
