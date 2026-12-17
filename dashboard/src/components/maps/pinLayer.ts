/**
 * Pino de vistoria dos três mapas: cor = risco, desenho = tipo, com agrupamento
 * de pontos próximos. Os desenhos vêm de `constants/simbolosVistoria.json`.
 */
import * as maplibregl from 'maplibre-gl';
import desenhos from '../../../../constants/simbolosVistoria.json';
import { INSPECTION_TYPES, type InspectionTypeKey } from '@/lib/inspectionTypes';
import { riskLabel } from '@/lib/riskLevels';

export type PinRisk = 'r1' | 'r2' | 'r3' | 'r4' | null;
export type PinType = InspectionTypeKey | 'agendamento';

export type MapPinItem = {
  id: string;
  lng: number;
  lat: number;
  type: PinType;
  risk: PinRisk;
  protocol: string | null;
  date: string | null;
  responsible?: string | null;
  address?: string | null;
  /** Endereço da vistoria completa, mostrado como link no balão. */
  href?: string;
};

/** Preenchimento oficial da escala e a cor do desenho sobre ele; só o R2 (amarelo) leva desenho escuro. */
export const RISK_FILL = { r1: '#1E7A4A', r2: '#F2C230', r3: '#DF6510', r4: '#C62A21', agenda: '#2563EB', sem: '#64748B' } as const;
const RISK_ON = { r1: '#FFFFFF', r2: '#2B2000', r3: '#FFFFFF', r4: '#FFFFFF', agenda: '#FFFFFF', sem: '#FFFFFF' } as const;

type Path = { d: string; fill: boolean };
const SYMBOLS = desenhos as unknown as Record<PinType, { paths: Path[] }>;
const PIN = desenhos._pino;
const GROUP = desenhos._grupo;

const tone = (item: Pick<MapPinItem, 'risk' | 'type'>) => (item.type === 'agendamento' ? 'agenda' : item.risk ?? 'sem');

export const pinTypeName = (type: PinType) => (type === 'agendamento' ? 'Agendamento' : INSPECTION_TYPES[type]);

export function pinDate(value: string | null) {
  if (!value) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('pt-BR');
}

export function pinLabel(item: MapPinItem) {
  return [
    pinTypeName(item.type),
    item.type === 'agendamento' ? null : riskLabel(item.risk),
    item.protocol,
    pinDate(item.date),
  ].filter(Boolean).join(', ');
}

export function symbolSvg(type: PinType, color: string) {
  return SYMBOLS[type].paths.map((path) => path.fill
    ? `<path d="${path.d}" fill="${color}"/>`
    : `<path d="${path.d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
}

function pinSvg(item: MapPinItem, selected: boolean) {
  const key = tone(item);
  const scale = PIN.simbolo.tamanho / 24;
  return `<svg viewBox="${PIN.viewBox}" width="100%" height="100%" aria-hidden="true">`
    + `<ellipse cx="${PIN.sombra.cx}" cy="${PIN.sombra.cy}" rx="${PIN.sombra.rx}" ry="${PIN.sombra.ry}" fill="#000" opacity="${PIN.sombra.opacidade}"/>`
    + `<path d="${PIN.corpo.d}" fill="${RISK_FILL[key]}" stroke="#fff" stroke-width="${PIN.contorno.largura}"/>`
    + (selected ? `<path d="${PIN.selecionado.anel.d}" fill="none" stroke="#fff" stroke-width="${PIN.selecionado.anel.largura}"/>` : '')
    + `<g transform="translate(${PIN.simbolo.x} ${PIN.simbolo.y}) scale(${scale})">${symbolSvg(item.type, RISK_ON[key])}</g></svg>`;
}

/** O grupo mostra a cor do maior risco que contém. */
const SEVERITY = ['r4', 'r3', 'r2', 'r1', 'sem', 'agenda'] as const;

function groupSvg(items: MapPinItem[]) {
  const key = SEVERITY.find((level) => items.some((item) => tone(item) === level)) ?? 'sem';
  const count = items.length > 99 ? '99+' : String(items.length);
  return `<svg viewBox="${GROUP.viewBox}" width="100%" height="100%" aria-hidden="true">`
    + `<path d="${GROUP.halo.d}" fill="${RISK_FILL[key]}" opacity="${GROUP.halo.opacidade}"/>`
    + `<path d="${GROUP.corpo.d}" fill="${RISK_FILL[key]}" stroke="#fff" stroke-width="${GROUP.contorno.largura}"/>`
    + `<text x="${GROUP.texto.x}" y="${GROUP.texto.y}" fill="${RISK_ON[key]}" font-size="${GROUP.texto.tamanho}" font-weight="${GROUP.texto.peso}" text-anchor="middle" dominant-baseline="central">${count}</text></svg>`;
}

/** Junta os pontos que ficariam um sobre o outro na tela. */
export function groupPins<T extends { lng: number; lat: number }>(items: T[], project: (item: T) => { x: number; y: number }, radius = 34): T[][] {
  const groups: Array<{ x: number; y: number; items: T[] }> = [];
  for (const item of items) {
    const at = project(item);
    const near = groups.find((group) => Math.hypot(group.x - at.x, group.y - at.y) < radius);
    if (near) near.items.push(item);
    else groups.push({ x: at.x, y: at.y, items: [item] });
  }
  return groups.map((group) => group.items);
}

function line(tag: 'strong' | 'p' | 'span', text: string, className?: string) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

export function pinDetails(item: MapPinItem) {
  const box = document.createElement('div');
  box.className = 'space-y-0.5 text-xs';
  box.append(line('strong', pinTypeName(item.type), 'block pr-6 text-sm'));
  if (item.type !== 'agendamento') box.append(line('p', riskLabel(item.risk)));
  if (item.protocol) box.append(line('p', item.protocol));
  const date = pinDate(item.date);
  if (date) box.append(line('p', date));
  if (item.address) box.append(line('p', item.address, 'text-muted-foreground'));
  // `undefined`: a origem dos dados não informa responsável.
  if (item.responsible !== undefined) box.append(line('p', `Responsável: ${item.responsible ?? 'não informado'}`, 'text-muted-foreground'));
  if (item.href) {
    const link = document.createElement('a');
    link.href = item.href;
    link.textContent = 'Abrir vistoria';
    link.className = 'inline-block pt-1 font-semibold text-primary underline';
    box.append(link);
  }
  return box;
}

export type PinLayerOptions = {
  /** Sem ele, o clique abre o balão com os detalhes. */
  onSelect?: (id: string) => void;
};

export function createPinLayer(map: maplibregl.Map) {
  const markers = new Map<string, maplibregl.Marker>();
  let items: MapPinItem[] = [];
  let selectedId: string | null = null;
  let options: PinLayerOptions = {};
  let popup: maplibregl.Popup | null = null;

  const closePopup = () => { popup?.remove(); popup = null; };

  function open(at: MapPinItem, content: HTMLElement, origin: HTMLElement) {
    closePopup();
    content.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      closePopup();
      origin.focus();
    });
    popup = new maplibregl.Popup({ offset: 24, maxWidth: '260px' }).setLngLat([at.lng, at.lat]).setDOMContent(content).addTo(map);
  }

  function choose(item: MapPinItem, origin: HTMLElement) {
    if (options.onSelect) options.onSelect(item.id);
    else open(item, pinDetails(item), origin);
  }

  function openGroup(group: MapPinItem[], origin: HTMLElement) {
    const [first] = group;
    const together = group.every((item) => item.lat === first.lat && item.lng === first.lng);
    if (!together && (map.getZoom?.() ?? 0) < 17) {
      const bounds = group.reduce((next, item) => next.extend([item.lng, item.lat]), new maplibregl.LngLatBounds());
      map.fitBounds(bounds, { padding: 72, maxZoom: 18, duration: 0 });
      return;
    }
    const list = document.createElement('ul');
    list.className = 'max-h-56 space-y-1 overflow-y-auto pt-5 text-xs';
    list.setAttribute('aria-label', `${group.length} registros neste ponto`);
    for (const item of group) {
      const row = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'block min-h-9 w-full rounded-md px-2 py-1 text-left hover:bg-fill/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
      button.textContent = pinLabel(item);
      button.addEventListener('click', () => choose(item, origin));
      row.append(button);
      list.append(row);
    }
    open(first, list, origin);
  }

  function element(label: string, svg: string, width: number, height: number) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cursor-pointer rounded-full bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
    button.style.width = `${width}px`;
    button.style.height = `${height}px`;
    button.setAttribute('aria-label', label);
    button.innerHTML = svg;
    return button;
  }

  function render() {
    const groups = typeof map.project === 'function'
      ? groupPins(items, (item) => map.project([item.lng, item.lat]))
      : items.map((item) => [item]);
    const wanted = new Set<string>();
    for (const group of groups) {
      const [first] = group;
      const single = group.length === 1;
      const selected = group.some((item) => item.id === selectedId);
      const key = [group.map((item) => `${item.id}:${item.type}:${item.risk}:${item.lat}:${item.lng}`).join(','), selected, Boolean(options.onSelect)].join('|');
      wanted.add(key);
      if (markers.has(key)) continue;
      let button: HTMLButtonElement;
      if (single) {
        const zoom = selected ? PIN.selecionado.escala : 1;
        button = element(pinLabel(first), pinSvg(first, selected), 32 * zoom, 42 * zoom);
        if (options.onSelect) button.setAttribute('aria-pressed', String(selected));
        button.addEventListener('click', (event) => { event.stopPropagation(); choose(first, button); });
      } else {
        const scale = GROUP.escala_por_quantidade.find((step) => step.ate === null || group.length <= step.ate)!.escala;
        const names = Array.from(new Set(group.map((item) => pinTypeName(item.type)))).join(', ');
        button = element(`Grupo de ${group.length} registros: ${names}`, groupSvg(group), 40 * scale, 40 * scale);
        if (selected) button.classList.add('ring-2', 'ring-foreground');
        button.addEventListener('click', (event) => { event.stopPropagation(); openGroup(group, button); });
      }
      const marker = new maplibregl.Marker(single ? { element: button, anchor: 'bottom', offset: [0, 2] } : { element: button })
        .setLngLat([first.lng, first.lat])
        .addTo(map);
      markers.set(key, marker);
    }
    markers.forEach((marker, key) => {
      if (wanted.has(key)) return;
      marker.remove();
      markers.delete(key);
      closePopup();
    });
  }

  // O agrupamento depende do zoom.
  map.on?.('zoomend', render);

  return {
    update(next: MapPinItem[], selected: string | null = null, nextOptions: PinLayerOptions = {}) {
      items = next;
      selectedId = selected;
      options = nextOptions;
      render();
    },
    showDetails(id: string) {
      const item = items.find((candidate) => candidate.id === id);
      if (item) open(item, pinDetails(item), map.getCanvas?.() ?? document.body);
    },
    destroy() {
      map.off?.('zoomend', render);
      closePopup();
      markers.forEach((marker) => marker.remove());
      markers.clear();
    },
  };
}

export type PinLayer = ReturnType<typeof createPinLayer>;
