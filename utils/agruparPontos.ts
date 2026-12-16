/** Agrupamento dos pontos do mapa conforme o zoom, sem biblioteca. */
export interface PontoMapa { id: string; lat: number; lng: number }

export interface Grupo<T extends PontoMapa> {
  lat: number;
  lng: number;
  itens: T[];
  /** Todos praticamente na mesma coordenada: aproximar não separa. */
  mesmoLugar: boolean;
}

/** ~5 m: abaixo disso os pinos ficariam um sobre o outro em qualquer zoom. */
const MESMO_LUGAR_GRAUS = 0.00005;
/** Com o mapa mais aberto que isto, junta também os vizinhos na tela. */
const ZOOM_DE_RUA_GRAUS = 0.002;

export function agruparPontos<T extends PontoMapa>(pontos: T[], latitudeDelta: number, longitudeDelta: number): Grupo<T>[] {
  const perto = latitudeDelta <= ZOOM_DE_RUA_GRAUS;
  const raioLat = perto ? MESMO_LUGAR_GRAUS : Math.max(MESMO_LUGAR_GRAUS, latitudeDelta / 14);
  const raioLng = perto ? MESMO_LUGAR_GRAUS : Math.max(MESMO_LUGAR_GRAUS, longitudeDelta / 8);
  const grupos: Grupo<T>[] = [];
  for (const ponto of pontos) {
    const semente = grupos.find(g => Math.abs(g.itens[0].lat - ponto.lat) <= raioLat && Math.abs(g.itens[0].lng - ponto.lng) <= raioLng);
    if (!semente) {
      grupos.push({ lat: ponto.lat, lng: ponto.lng, itens: [ponto], mesmoLugar: true });
      continue;
    }
    semente.mesmoLugar &&= Math.abs(semente.itens[0].lat - ponto.lat) <= MESMO_LUGAR_GRAUS
      && Math.abs(semente.itens[0].lng - ponto.lng) <= MESMO_LUGAR_GRAUS;
    semente.itens.push(ponto);
    const n = semente.itens.length;
    semente.lat += (ponto.lat - semente.lat) / n;
    semente.lng += (ponto.lng - semente.lng) / n;
  }
  return grupos;
}
