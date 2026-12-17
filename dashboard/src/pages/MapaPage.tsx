import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Layers, MapPin, Calendar, RotateCcw, Loader2, Search, X, Navigation, Download, Maximize2 } from 'lucide-react';
import { useMapaDados } from '@/hooks/useMapaDados';
import { cn } from '@/lib/utils';
import { riskLabel } from '@/lib/riskLevels';
import { coordenadaValida, gerarKml } from '@/lib/kml';
import { createPinLayer, RISK_FILL, type MapPinItem, type PinLayer, type PinType } from '@/components/maps/pinLayer';
import { TypeFilter } from '@/components/maps/TypeFilter';
import { MapLegend } from '@/components/maps/MapLegend';
import { countTypes, INSPECTION_TYPES, type InspectionTypeKey } from '@/lib/inspectionTypes';

// ─── Constantes ───────────────────────────────────────────────────────────────

// Sem pontos para enquadrar, o mapa mostra o Brasil.
const CENTRO_BRASIL: [number, number] = [-54, -14.5];
const ZOOM_BRASIL = 3;
const ZOOM = 13;

const RISCO_LABEL: Record<string, string> = {
  r1: riskLabel('r1'),
  r2: riskLabel('r2'),
  r3: riskLabel('r3'),
  r4: riskLabel('r4'),
};

// ─── Geocodificação (Nominatim + ViaCEP) ──────────────────────────────────────

async function geocodificar(termo: string): Promise<[number, number] | null> {
  const cep = termo.replace(/\D/g, '');
  if (cep.length === 8) {
    // Busca CEP via ViaCEP
    const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`).catch(() => null);
    if (res?.ok) {
      const data = await res.json();
      if (!data.erro) {
        const query = `${data.logradouro ?? ''} ${data.bairro ?? ''} ${data.localidade} ${data.uf} Brasil`.trim();
        return geocodificarNominatim(query);
      }
    }
  }
  return geocodificarNominatim(`${termo}, Brasil`);
}

async function geocodificarNominatim(query: string): Promise<[number, number] | null> {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1&countrycodes=br`;
  const res = await fetch(url, { headers: { 'Accept-Language': 'pt-BR' } }).catch(() => null);
  if (!res?.ok) return null;
  const data = await res.json();
  if (!data[0]) return null;
  return [parseFloat(data[0].lon), parseFloat(data[0].lat)];
}

// ─── Página ───────────────────────────────────────────────────────────────────

export function MapaPage() {
  const mapaUsadoRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pinsRef = useRef<PinLayer | null>(null);
  const geoMarkerRef = useRef<maplibregl.Marker | null>(null);

  const [mostrarVistorias, setMostrarVistorias] = useState(true);
  const [mostrarAgendamentos, setMostrarAgendamentos] = useState(true);
  const [mapPronto, setMapPronto] = useState(false);

  const [busca, setBusca] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [erroBusca, setErroBusca] = useState('');

  const [geolocalizando, setGeolocalizando] = useState(false);
  const [filtroTexto, setFiltroTexto] = useState('');
  const [filtroRisco, setFiltroRisco] = useState('all');
  const [filtroResponsavel, setFiltroResponsavel] = useState('all');
  const [filtroInicio, setFiltroInicio] = useState('');
  const [filtroFim, setFiltroFim] = useState('');
  const [filtroTipos, setFiltroTipos] = useState<InspectionTypeKey[]>([]);

  const { vistorias, agendamentos } = useMapaDados();

  const responsaveis = useMemo(() => Array.from(new Set([
    ...(vistorias.data ?? []).map((item) => item.agenteNome),
    ...(agendamentos.data ?? []).map((item) => item.agente_nome),
  ].filter((value): value is string => Boolean(value)))).sort((left, right) => left.localeCompare(right, 'pt-BR')), [agendamentos.data, vistorias.data]);

  const textoNormalizado = filtroTexto.trim().toLocaleLowerCase('pt-BR');
  const dentroDoPeriodo = useCallback((value: string | null) => {
    if (!value) return !filtroInicio && !filtroFim;
    const date = value.slice(0, 10);
    return (!filtroInicio || date >= filtroInicio) && (!filtroFim || date <= filtroFim);
  }, [filtroFim, filtroInicio]);
  // Tudo menos o tipo: é a base das contagens de cada tipo.
  const vistoriasSemTipo = useMemo(() => (vistorias.data ?? []).filter((item) => {
    const text = [item.protocolo, item.endereco, item.municipio, item.agenteNome].filter(Boolean).join(' ').toLocaleLowerCase('pt-BR');
    return (!textoNormalizado || text.includes(textoNormalizado))
      && (filtroRisco === 'all' || item.nivelRisco === filtroRisco)
      && (filtroResponsavel === 'all' || item.agenteNome === filtroResponsavel)
      && dentroDoPeriodo(item.dataVistoria);
  }), [dentroDoPeriodo, filtroResponsavel, filtroRisco, textoNormalizado, vistorias.data]);
  const tiposMarcados = useMemo(() => new Set(filtroTipos), [filtroTipos]);
  const vistoriasFiltradas = useMemo(
    () => vistoriasSemTipo.filter((item) => !tiposMarcados.size || tiposMarcados.has(item.tipo ?? 'generico')),
    [tiposMarcados, vistoriasSemTipo],
  );
  // Agendamento não tem risco nem tipo de vistoria: esses filtros o deixam de fora.
  const agendamentosFiltrados = useMemo(() => (agendamentos.data ?? []).filter((item) => {
    const text = [item.titulo, item.endereco, item.municipio, item.agente_nome].filter(Boolean).join(' ').toLocaleLowerCase('pt-BR');
    return (!textoNormalizado || text.includes(textoNormalizado))
      && filtroRisco === 'all'
      && !filtroTipos.length
      && (filtroResponsavel === 'all' || item.agente_nome === filtroResponsavel)
      && dentroDoPeriodo(item.data_agendada);
  }), [agendamentos.data, dentroDoPeriodo, filtroResponsavel, filtroRisco, filtroTipos, textoNormalizado]);
  const filtrosAtivos = Boolean(filtroTexto || filtroRisco !== 'all' || filtroResponsavel !== 'all' || filtroInicio || filtroFim || filtroTipos.length);

  const pontos = useMemo<MapPinItem[]>(() => [
    ...(mostrarVistorias ? vistoriasFiltradas.filter((v) => coordenadaValida(v.lat, v.lng)).map((v) => ({
      id: v.id, lat: v.lat, lng: v.lng, type: (v.tipo ?? 'generico') as PinType,
      risk: v.riscoClassificado ? v.nivelRisco : null, protocol: v.protocolo, date: v.dataVistoria,
      responsible: v.agenteNome, address: [v.endereco, v.municipio].filter(Boolean).join(' · ') || null,
      href: `/app/protocolos/${v.id}`,
    })) : []),
    ...(mostrarAgendamentos ? agendamentosFiltrados.filter((a) => coordenadaValida(a.lat, a.lng)).map((a) => ({
      id: a.id, lat: a.lat, lng: a.lng, type: 'agendamento' as const, risk: null, protocol: a.titulo,
      date: a.data_agendada, responsible: a.agente_nome, address: [a.endereco, a.municipio].filter(Boolean).join(' · ') || null,
    })) : []),
  ], [agendamentosFiltrados, mostrarAgendamentos, mostrarVistorias, vistoriasFiltradas]);

  const enquadrar = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!pontos.length) { map.jumpTo({ center: CENTRO_BRASIL, zoom: ZOOM_BRASIL }); return; }
    if (pontos.length === 1) { map.jumpTo({ center: [pontos[0].lng, pontos[0].lat], zoom: ZOOM }); return; }
    const area = pontos.reduce((caixa, p) => caixa.extend([p.lng, p.lat]), new maplibregl.LngLatBounds());
    // No celular o quadro de camadas cobre a esquerda do mapa: os pontos vão para a área livre.
    const largura = containerRef.current?.clientWidth ?? 0;
    const padding = largura && largura < 640 ? { top: 56, bottom: 40, left: 180, right: 40 } : 64;
    map.fitBounds(area, { padding, maxZoom: 15, duration: 0 });
  }, [pontos]);

  // Inicializa o mapa
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          },
        },
        layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
      },
      center: CENTRO_BRASIL,
      zoom: ZOOM_BRASIL,
    });

    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    map.addControl(new maplibregl.ScaleControl(), 'bottom-left');
    map.on('load', () => setMapPronto(true));

    mapRef.current = map;
    // Depois que a pessoa mexe no mapa, ele não se move mais sozinho.
    const area = containerRef.current;
    const marcarUso = (event: Event) => {
      if (event instanceof KeyboardEvent && (event.key === 'Tab' || event.key === 'Shift')) return;
      mapaUsadoRef.current = true;
    };
    const gestos = ['pointerdown', 'wheel', 'keydown'] as const;
    gestos.forEach((gesto) => area.addEventListener(gesto, marcarUso, { capture: true, passive: true }));

    return () => {
      gestos.forEach((gesto) => area.removeEventListener(gesto, marcarUso, { capture: true }));
      pinsRef.current?.destroy();
      pinsRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapPronto) return;
    pinsRef.current ??= createPinLayer(map);
    pinsRef.current.update(pontos);
  }, [mapPronto, pontos]);

  // Ao abrir (e ao filtrar, enquanto a pessoa não mexeu), enquadra o que está visível,
  // sem esperar o mapa-base terminar de carregar.
  useEffect(() => {
    if (!mapaUsadoRef.current) enquadrar();
  }, [enquadrar]);

  // Busca cidade / CEP
  const handleBusca = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!busca.trim() || !mapRef.current) return;
    setBuscando(true);
    setErroBusca('');
    const coords = await geocodificar(busca.trim());
    setBuscando(false);
    if (!coords) {
      setErroBusca('Local não encontrado. Tente o nome da cidade ou CEP.');
      return;
    }
    const map = mapRef.current;
    mapaUsadoRef.current = true;
    map.flyTo({ center: coords, zoom: ZOOM, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600 });

    // Marker temporário do local buscado
    geoMarkerRef.current?.remove();
    const el = document.createElement('div');
    el.style.cssText = 'width:20px;height:20px;border-radius:50%;background:hsl(var(--info));border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,.4)';
    geoMarkerRef.current = new maplibregl.Marker({ element: el })
      .setLngLat(coords)
      .setPopup(new maplibregl.Popup({ offset: 14 }).setText(busca))
      .addTo(map);
  }, [busca]);

  // Geolocalização manual
  const handleGeolocalizacao = useCallback(() => {
    if (!navigator.geolocation || !mapRef.current) return;
    setGeolocalizando(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeolocalizando(false);
        const coords: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        mapaUsadoRef.current = true;
        mapRef.current!.flyTo({ center: coords, zoom: ZOOM, duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 600 });

        geoMarkerRef.current?.remove();
        const el = document.createElement('div');
        el.style.cssText = 'width:16px;height:16px;border-radius:50%;background:hsl(var(--info));border:3px solid white;box-shadow:0 0 0 4px hsl(var(--info)/0.25)';
        geoMarkerRef.current = new maplibregl.Marker({ element: el })
          .setLngLat(coords)
          .setPopup(new maplibregl.Popup({ offset: 14 }).setText('Sua localização'))
          .addTo(mapRef.current!);
      },
      () => setGeolocalizando(false)
    );
  }, []);

  const statsRisco = ['r4', 'r3', 'r2', 'r1'].map((r) => ({
    nivel: r,
    count: vistoriasFiltradas.filter((v) => v.nivelRisco === r).length,
  }));
  const totalAgendados = agendamentosFiltrados.length;
  const isLoading = vistorias.isLoading || agendamentos.isLoading;

  const agendamentosExportados = mostrarAgendamentos ? agendamentosFiltrados : [];
  const totalExportavel = vistoriasFiltradas.filter((v) => coordenadaValida(v.lat, v.lng)).length;
  const agendaExportavel = agendamentosExportados.filter((a) => coordenadaValida(a.lat, a.lng)).length;
  const semCoordenada = vistoriasFiltradas.length + agendamentosExportados.length - totalExportavel - agendaExportavel;
  // Com carga incompleta o arquivo sairia faltando registros sem aviso.
  const exportacaoIndisponivel = isLoading || vistorias.isError || (mostrarAgendamentos && agendamentos.isError)
    || totalExportavel + agendaExportavel === 0;

  const exportarKml = () => {
    const { kml } = gerarKml({
      vistorias: vistoriasFiltradas.map((v) => ({ ...v, nivelRisco: v.riscoClassificado ? v.nivelRisco : null, tipo: INSPECTION_TYPES[v.tipo ?? 'generico'] })),
      agendamentos: mostrarAgendamentos
        ? agendamentosFiltrados.map((a) => ({ lat: a.lat, lng: a.lng, endereco: a.endereco, municipio: a.municipio, agenteNome: a.agente_nome, dataAgendada: a.data_agendada }))
        : undefined,
    });
    const url = URL.createObjectURL(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `tcs-vistorias-${new Date().toISOString().slice(0, 10)}.kml`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="shrink-0">
          <h1 className="text-[28px] font-bold leading-[34px] tracking-[-0.01em]">Mapa</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Vistorias e agendamentos georreferenciados</p>
        </div>

        {/* Barra de busca — full width mobile */}
        <form onSubmit={handleBusca} className="flex gap-2 sm:ml-auto w-full sm:w-auto">
          <div className="relative flex-1 sm:flex-none">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <input
              value={busca}
              onChange={(e) => { setBusca(e.target.value); setErroBusca(''); }}
              placeholder="Cidade ou CEP..."
              className="h-9 pl-9 pr-8 rounded-lg border border-border bg-card text-sm focus:outline-none focus:ring-2 focus:ring-ring w-full sm:w-52"
            />
            {busca && (
              <button type="button" onClick={() => { setBusca(''); setErroBusca(''); geoMarkerRef.current?.remove(); }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button type="submit" disabled={buscando || !busca.trim()}
            className="h-9 px-3 rounded-lg bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50 flex items-center gap-1.5 shrink-0">
            {buscando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span className="hidden sm:inline">Buscar</span>
          </button>
          <button type="button" onClick={handleGeolocalizacao} disabled={geolocalizando} title="Minha localização"
            className="h-9 w-9 rounded-lg border border-border bg-card flex items-center justify-center text-muted-foreground hover:bg-secondary disabled:opacity-50 shrink-0">
            {geolocalizando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Navigation className="w-4 h-4" />}
          </button>
          {isLoading && (
            <div className="flex items-center gap-1.5 text-muted-foreground text-sm shrink-0">
              <Loader2 className="w-4 h-4 animate-spin" />
            </div>
          )}
        </form>
      </div>

      {erroBusca && (
        <p className="text-xs text-destructive -mt-2">{erroBusca}</p>
      )}

      <section className="grid gap-2 rounded-xl border border-border bg-card p-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.5fr)_repeat(5,minmax(130px,1fr))_auto]" aria-label="Filtros dos registros do mapa">
        <label className="relative">
          <span className="sr-only">Pesquisar registros</span>
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input value={filtroTexto} onChange={(event) => setFiltroTexto(event.target.value)} placeholder="Protocolo, endereço ou usuário" className="h-10 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring" />
        </label>
        <label><span className="sr-only">Filtrar por risco</span><select value={filtroRisco} onChange={(event) => setFiltroRisco(event.target.value)} className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"><option value="all">Todos os riscos</option>{Object.entries(RISCO_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <TypeFilter counts={countTypes(vistoriasSemTipo.map((v) => v.tipo ?? 'generico'))} value={tiposMarcados} onChange={setFiltroTipos} />
        <label><span className="sr-only">Filtrar por responsável</span><select value={filtroResponsavel} onChange={(event) => setFiltroResponsavel(event.target.value)} className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm"><option value="all">Todos os usuários</option>{responsaveis.map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
        <label><span className="sr-only">Data inicial</span><input type="date" value={filtroInicio} onChange={(event) => setFiltroInicio(event.target.value)} className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm" /></label>
        <label><span className="sr-only">Data final</span><input type="date" value={filtroFim} onChange={(event) => setFiltroFim(event.target.value)} className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm" /></label>
        <button type="button" disabled={!filtrosAtivos} onClick={() => { setFiltroTexto(''); setFiltroRisco('all'); setFiltroResponsavel('all'); setFiltroInicio(''); setFiltroFim(''); setFiltroTipos([]); }} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-secondary disabled:opacity-40"><X className="h-4 w-4" />Limpar</button>
      </section>

      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
        <button type="button" onClick={exportarKml} disabled={exportacaoIndisponivel}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-medium hover:bg-secondary disabled:opacity-50">
          <Download className="h-4 w-4" />
          Exportar para Google Earth ({totalExportavel} {totalExportavel === 1 ? 'vistoria' : 'vistorias'}{agendaExportavel > 0 ? ` e ${agendaExportavel} ${agendaExportavel === 1 ? 'agendamento' : 'agendamentos'}` : ''})
        </button>
        <p className="text-xs text-muted-foreground">
          O arquivo .kml segue os filtros acima. No Google Earth na web, use Importar arquivo KML; no computador, basta abrir o arquivo.
          {semCoordenada > 0 ? <strong className="block text-foreground">{semCoordenada} {semCoordenada === 1 ? 'registro fica' : 'registros ficam'} de fora por coordenada inválida.</strong> : null}
        </p>
      </div>

      {/* Corpo: mapa + painel — coluna no mobile, linha no desktop */}
      <div className="flex flex-col lg:flex-row gap-4">
        {/* Mapa */}
        <div className="flex-1 rounded-lg overflow-hidden border border-border relative" style={{ minHeight: 0 }}>
          <div ref={containerRef} className="w-full h-[55vw] sm:h-[420px] lg:h-[calc(100vh-220px)]" />

          <button type="button" onClick={enquadrar} disabled={!mapPronto} title="Enquadrar" className="absolute right-[52px] top-3 z-10 inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium shadow-card hover:bg-secondary disabled:opacity-50">
            <Maximize2 className="h-4 w-4" aria-hidden="true" /><span className="sr-only sm:not-sr-only">Enquadrar</span>
          </button>

          <MapLegend types={pontos.map((p) => p.type)} className="absolute bottom-8 left-3 z-10" />

          {/* Camadas */}
          <div className="absolute top-3 left-3 z-10 bg-card rounded-lg border border-border p-3 space-y-2 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground mb-1">
              <Layers className="w-3.5 h-3.5" /> Camadas
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={mostrarVistorias}
                onChange={(e) => setMostrarVistorias(e.target.checked)} className="accent-primary" />
              <MapPin className="w-3 h-3 text-destructive" />
              <span className="text-xs text-foreground">Vistorias</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={mostrarAgendamentos}
                onChange={(e) => setMostrarAgendamentos(e.target.checked)} className="accent-primary" />
              <Calendar className="w-3 h-3 text-info" />
              <span className="text-xs text-foreground">Agendamentos</span>
            </label>
          </div>
        </div>

        {/* Painel de stats — linha no mobile, coluna no desktop */}
        <div className="flex flex-row lg:flex-col gap-3 lg:w-52 lg:shrink-0">
          <div className="flex-1 bg-card border border-border rounded-lg p-4">
            <h3 className="text-xs font-semibold text-foreground mb-3">Vistorias por risco</h3>
            {statsRisco.map((s) => (
              <div key={s.nivel} className="flex items-center gap-2 mb-2">
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: RISK_FILL[s.nivel as keyof typeof RISK_FILL] }} />
                <span className="text-xs text-muted-foreground flex-1 hidden sm:block">{RISCO_LABEL[s.nivel]}</span>
                <span className="text-xs text-muted-foreground flex-1 sm:hidden">{s.nivel.toUpperCase()}</span>
                <span className="text-xs font-bold text-foreground">{s.count}</span>
              </div>
            ))}
            <div className="border-t border-border mt-2 pt-2 flex justify-between">
              <span className="text-xs text-muted-foreground">Total</span>
              <span className="text-xs font-bold">{vistoriasFiltradas.length}</span>
            </div>
          </div>

          <div className="flex-1 lg:flex-none bg-card border border-border rounded-lg p-4">
            <h3 className="text-xs font-semibold text-foreground mb-3">Agendamentos</h3>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-info shrink-0" />
              <span className="text-xs text-muted-foreground flex-1">Pendentes</span>
              <span className="text-xs font-bold text-foreground">{totalAgendados}</span>
            </div>
          </div>

          {!isLoading && vistoriasFiltradas.length === 0 && totalAgendados === 0 && (
            <div className={cn('flex-1 lg:flex-none bg-secondary border border-dashed border-border rounded-lg p-4 text-center')}>
              <MapPin className="w-6 h-6 mx-auto mb-2 text-muted-foreground/60" />
              <p className="text-xs text-muted-foreground">{filtrosAtivos ? 'Nenhum ponto corresponde aos filtros.' : 'Nenhum ponto georreferenciado ainda.'}</p>
            </div>
          )}

          {(vistorias.isError || agendamentos.isError) && (
            <div className="flex-1 lg:flex-none bg-destructive-soft border border-destructive/20 rounded-lg p-3 flex items-start gap-2">
              <RotateCcw className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
              <p className="text-xs text-destructive">Erro ao carregar dados do mapa.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
