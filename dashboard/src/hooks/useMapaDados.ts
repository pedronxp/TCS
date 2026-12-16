import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/contexts/AuthContext';
import { fetchFormCodes } from '@/lib/formCodes';
import { inspectionType, type InspectionTypeKey } from '@/lib/inspectionTypes';

export type PinVistoria = {
  id: string;
  lat: number;
  lng: number;
  nivelRisco: 'r1' | 'r2' | 'r3' | 'r4';
  /** false quando o valor gravado não é um nível reconhecido (no mapa aparece como R1). */
  riscoClassificado: boolean;
  endereco: string | null;
  municipio: string | null;
  agenteNome: string | null;
  dataVistoria: string | null;
  protocolo: string | null;
  tipo: InspectionTypeKey;
};

export type PinAgendamento = {
  id: string;
  lat: number;
  lng: number;
  titulo: string | null;
  endereco: string | null;
  municipio: string | null;
  agente_nome: string | null;
  data_agendada: string | null;
  status: string;
};

function riskKey(value: string | null): string {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, '_');
}

function normalizeMapRisk(value: string | null): PinVistoria['nivelRisco'] {
  const key = riskKey(value);
  if (['r4', 'critico', 'risco_critico', 'muito_alto', 'risco_muito_alto', 'iminente', 'risco_iminente'].includes(key)) return 'r4';
  if (key === 'r3' || key === 'alto') return 'r3';
  if (key === 'r2' || key === 'medio') return 'r2';
  return 'r1';
}

const RISCOS_RECONHECIDOS = new Set(['r1', 'r2', 'r3', 'r4', 'baixo', 'sem_risco', 'medio', 'alto', 'critico',
  'risco_critico', 'muito_alto', 'risco_muito_alto', 'iminente', 'risco_iminente']);

const PAGINA = 1000;

/** O servidor limita cada resposta; lê em páginas até completar, para nada ficar de fora em silêncio. */
async function buscarTodas<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown; count: number | null }>,
): Promise<T[]> {
  const linhas: T[] = [];
  for (;;) {
    const { data, error, count } = await consulta(linhas.length, linhas.length + PAGINA - 1);
    if (error) throw error;
    const pagina = data ?? [];
    linhas.push(...pagina);
    if (!pagina.length || (count == null ? pagina.length < PAGINA : linhas.length >= count)) return linhas;
  }
}

export function useMapaDados() {
  const { profile } = useAuth();

  const vistorias = useQuery({
    queryKey: ['mapa-vistorias', profile?.role, profile?.municipio],
    queryFn: async () => {
      const municipio = profile?.municipio;
      const data = await buscarTodas((de, ate) => {
        let q = supabase
          .from('vistorias')
          .select('id, latitude, longitude, "nivelRisco", endereco, municipio, "agenteNome", "dataVistoria", protocolo, "formularioId"', { count: 'exact' })
          .not('latitude', 'is', null)
          .not('longitude', 'is', null);
        if (profile?.role !== 'master_admin' && municipio) q = q.eq('municipio', municipio);
        return q.order('id').range(de, ate);
      });

      const codigos = await fetchFormCodes(data.map((v) => v.formularioId));
      return data.map((v) => ({
        tipo: inspectionType(v.formularioId, codigos),
        id: v.id,
        lat: v.latitude as number,
        lng: v.longitude as number,
        nivelRisco: normalizeMapRisk(v.nivelRisco),
        riscoClassificado: RISCOS_RECONHECIDOS.has(riskKey(v.nivelRisco)),
        endereco: v.endereco,
        municipio: v.municipio,
        agenteNome: v.agenteNome,
        dataVistoria: v.dataVistoria,
        protocolo: v.protocolo,
      })) as PinVistoria[];
    },
    enabled: !!profile,
  });

  const agendamentos = useQuery({
    queryKey: ['mapa-agendamentos', profile?.role, profile?.municipio],
    queryFn: async () => {
      const municipio = profile?.municipio;
      const data = await buscarTodas((de, ate) => {
        let q = supabase
          .from('agendamentos')
          .select('id, lat, lng, titulo, endereco, municipio, agente_nome, data_agendada, status', { count: 'exact' })
          .not('lat', 'is', null)
          .not('lng', 'is', null)
          .eq('status', 'pendente');
        if (profile?.role !== 'master_admin' && municipio) q = q.eq('municipio', municipio);
        return q.order('id').range(de, ate);
      });

      return data.map((a) => ({
        id: a.id,
        lat: a.lat as number,
        lng: a.lng as number,
        titulo: a.titulo,
        endereco: a.endereco,
        municipio: a.municipio,
        agente_nome: a.agente_nome,
        data_agendada: a.data_agendada,
        status: a.status,
      })) as PinAgendamento[];
    },
    enabled: !!profile,
  });

  return { vistorias, agendamentos };
}
