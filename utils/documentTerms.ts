/**
 * Configuração dos modelos de termo, definida no painel TCS.
 * Inventário e contrato: docs/formularios/TERMOS-CONFIG.md
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import type { TermoInterdicaoData } from './laudoPdfBuilder';

export const TERM_KEYS = [
  'interdiction_term',
  'inspection_report',
  'technical_report',
  'acknowledgement_receipt',
] as const;

export type TermKey = typeof TERM_KEYS[number];

export interface DocumentTermSetting {
  enabled: boolean;
  requireCpf: boolean;
  title: string | null;
  settings: Record<string, unknown>;
}

export type DocumentTermSettings = Record<TermKey, DocumentTermSetting>;

const padrao = (): DocumentTermSetting => ({ enabled: true, requireCpf: false, title: null, settings: {} });

/** Padrão seguro: modelos ligados e CPF desligado. */
export const DEFAULT_DOCUMENT_TERMS: DocumentTermSettings = {
  interdiction_term: padrao(),
  inspection_report: padrao(),
  technical_report: padrao(),
  acknowledgement_receipt: padrao(),
};

export const MODELO_DESATIVADO = 'Este modelo foi desativado pela administração. Documentos já gerados continuam disponíveis.';

const cacheKey = (actorId: string) => `@document_term_settings:${actorId}`;

export function parseDocumentTerms(rows: unknown): DocumentTermSettings {
  const result: DocumentTermSettings = { ...DEFAULT_DOCUMENT_TERMS };
  if (!Array.isArray(rows)) return result;
  for (const row of rows) {
    const key = TERM_KEYS.find(item => item === row?.term_key);
    if (!key) continue;
    result[key] = {
      enabled: row.enabled !== false,
      requireCpf: row.require_cpf === true,
      title: typeof row.title === 'string' && row.title.trim() ? row.title : null,
      settings: row.settings && typeof row.settings === 'object' ? row.settings : {},
    };
  }
  return result;
}

export async function readCachedDocumentTerms(actorId: string): Promise<DocumentTermSettings> {
  try {
    const stored = await AsyncStorage.getItem(cacheKey(actorId));
    return stored ? parseDocumentTerms(JSON.parse(stored)) : DEFAULT_DOCUMENT_TERMS;
  } catch {
    return DEFAULT_DOCUMENT_TERMS;
  }
}

/** Nunca lança nem avisa o agente: sem rede vale o cache; sem a função no banco, o padrão. */
export async function fetchDocumentTerms(actorId: string): Promise<DocumentTermSettings> {
  try {
    const { data, error } = await supabase.rpc('get_document_term_settings');
    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883') {
        await AsyncStorage.removeItem(cacheKey(actorId));
        return DEFAULT_DOCUMENT_TERMS;
      }
      return readCachedDocumentTerms(actorId);
    }
    if (!Array.isArray(data)) return readCachedDocumentTerms(actorId);
    // Falha de armazenamento não descarta a resposta do servidor.
    try { await AsyncStorage.setItem(cacheKey(actorId), JSON.stringify(data)); } catch {}
    return parseDocumentTerms(data);
  } catch {
    return readCachedDocumentTerms(actorId);
  }
}

export function cpfValido(cpf: string): boolean {
  const digitos = cpf.replace(/\D/g, '');
  if (digitos.length !== 11 || /^(\d)\1{10}$/.test(digitos)) return false;
  return [9, 10].every(tamanho => {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(digitos[i]) * (tamanho + 1 - i);
    return ((soma * 10) % 11) % 10 === Number(digitos[tamanho]);
  });
}

export function erroDoCpf(cpf: string, exigido: boolean): string | undefined {
  if (!exigido) return undefined;
  if (!cpf.trim()) return 'Campo obrigatório';
  return cpfValido(cpf) ? undefined : 'CPF inválido';
}

/** O que vai para o PDF e para o registro: com o CPF desligado, ele não existe. */
export function dadosDoNotificado(form: TermoInterdicaoData, exigirCpf: boolean): TermoInterdicaoData {
  return exigirCpf ? form : { ...form, cpfNotificado: '' };
}
