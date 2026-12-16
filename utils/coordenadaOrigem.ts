/**
 * Origem e precisão da coordenada da vistoria. Não há coluna no servidor para
 * isso: fica só neste aparelho.
 */
import { getDb } from './database';
import { logger } from './logger';

export type OrigemCoordenada = 'gps' | 'ajustado' | 'ultima_posicao';

export function registrarOrigemCoordenada(vistoriaId: string, origem: string | undefined, precisao: string | undefined): void {
  if (origem !== 'gps' && origem !== 'ajustado' && origem !== 'ultima_posicao') return;
  const metros = origem === 'ajustado' || !precisao ? null : Number(precisao);
  try {
    const db = getDb();
    db.runSync(`CREATE TABLE IF NOT EXISTS coordenada_origem_local (vistoria_id TEXT PRIMARY KEY, origem TEXT NOT NULL, precisao_m REAL)`);
    db.runSync(
      `INSERT OR REPLACE INTO coordenada_origem_local (vistoria_id, origem, precisao_m) VALUES (?, ?, ?)`,
      [vistoriaId, origem, metros !== null && Number.isFinite(metros) ? metros : null],
    );
  } catch (e) {
    // Informação acessória: nunca impede de salvar a vistoria.
    logger.warn('vistoria', 'Não foi possível guardar a origem da coordenada', { erro: String(e) });
  }
}
