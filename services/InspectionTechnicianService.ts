import { supabase } from '../utils/supabase';
import { getDb } from '../utils/database';
import { logger } from '../utils/logger';

/**
 * Técnico que sai nos documentos da vistoria, quando não é quem registrou.
 * Fica no servidor, para o app e o site emitirem com o mesmo nome; sem internet,
 * espera no aparelho e segue na próxima sincronização.
 */
export interface TecnicoVistoria { nome: string; cargo: string }
type Linha = TecnicoVistoria & { vistoria_id: string; pendente: number };

const limpo = (valor: unknown) => String(valor ?? '').replace(/\s+/g, ' ').trim();
const comparavel = (valor: unknown) => limpo(valor).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** O traço de uma pessoa nunca sai sob o nome de outra. */
export function tecnicoEhOutraPessoa(tecnicoNome: string | null | undefined, ...assinante: (string | null | undefined)[]): boolean {
  const nome = comparavel(tecnicoNome);
  return Boolean(nome) && !assinante.some(item => comparavel(item) === nome);
}

/** Um PDF emitido antes da troca não serve mais para imprimir ou compartilhar: sai uma versão nova. */
export function documentoAnteriorATroca(tecnico: TecnicoVistoria | null, contentSnapshot: string): boolean {
  if (!tecnico || (!tecnico.nome && !tecnico.cargo)) return false;
  try {
    const payload = JSON.parse(contentSnapshot)?.payload;
    if (!payload) return false;
    return tecnicoEhOutraPessoa(tecnico.nome, payload.agenteNome)
      || (Boolean(tecnico.cargo) && typeof payload.cargo === 'string' && comparavel(payload.cargo) !== comparavel(tecnico.cargo));
  } catch { return false; }
}

function banco() {
  const db = getDb();
  db.execSync(`CREATE TABLE IF NOT EXISTS tecnicos_vistoria (
    vistoria_id TEXT PRIMARY KEY, nome TEXT NOT NULL DEFAULT '', cargo TEXT NOT NULL DEFAULT '', pendente INTEGER NOT NULL DEFAULT 0)`);
  return db;
}

function guardar(id: string, tecnico: TecnicoVistoria, pendente: boolean) {
  banco().runSync('INSERT OR REPLACE INTO tecnicos_vistoria (vistoria_id, nome, cargo, pendente) VALUES (?,?,?,?)',
    [id, tecnico.nome, tecnico.cargo, pendente ? 1 : 0]);
}

export function lerTecnicoLocal(id: string): (TecnicoVistoria & { pendente: boolean }) | null {
  try {
    const linha = banco().getFirstSync<Linha>('SELECT * FROM tecnicos_vistoria WHERE vistoria_id = ?', [id]);
    return linha ? { nome: linha.nome, cargo: linha.cargo, pendente: linha.pendente === 1 } : null;
  } catch (error) {
    // Falha na cópia do aparelho não impede abrir a vistoria.
    logger.warn('vistoria', 'Cópia local do técnico indisponível', { vistoriaId: id, erro: error instanceof Error ? error.message : String(error) });
    return null;
  }
}

const recusado = (code?: string) => code === '42501' || code === '22023';

async function enviar(id: string, tecnico: TecnicoVistoria): Promise<'salvo' | 'pendente' | 'recusado'> {
  try {
    const { error } = await supabase.rpc('set_inspection_technician', { p_inspection_id: id, p_name: tecnico.nome, p_role: tecnico.cargo });
    if (error) {
      logger.warn('vistoria', 'Troca do técnico não gravada no servidor', { vistoriaId: id, code: error.code });
      return recusado(error.code) ? 'recusado' : 'pendente';
    }
  } catch {
    return 'pendente';
  }
  // Uma edição feita durante o envio continua pendente.
  const atual = lerTecnicoLocal(id);
  if (!atual || (atual.nome === tecnico.nome && atual.cargo === tecnico.cargo)) guardar(id, tecnico, false);
  return 'salvo';
}

export async function salvarTecnico(id: string, dados: TecnicoVistoria): Promise<'salvo' | 'pendente' | 'recusado'> {
  const tecnico = { nome: limpo(dados.nome).slice(0, 120), cargo: limpo(dados.cargo).slice(0, 120) };
  const anterior = lerTecnicoLocal(id);
  guardar(id, tecnico, true);
  const resultado = await enviar(id, tecnico);
  if (resultado === 'recusado') {
    if (anterior) guardar(id, anterior, anterior.pendente);
    else banco().runSync('DELETE FROM tecnicos_vistoria WHERE vistoria_id = ?', [id]);
  }
  return resultado;
}

/** A troca ainda não enviada vale sobre a do servidor; sem internet, vale a última conhecida. */
export async function carregarTecnico(id: string, registradaPor?: string | null): Promise<TecnicoVistoria | null> {
  const local = lerTecnicoLocal(id);
  if (local?.pendente) return local;
  try {
    const { data, error } = await supabase.rpc('get_inspection_technician', { p_inspection_id: id });
    if (error) return local;
    const remoto = data as { name?: string | null; role?: string | null } | null;
    // Troca desfeita: guarda o nome de quem registrou, para não reaproveitar o PDF com o nome anterior.
    const nome = limpo(remoto?.name) || (local?.nome ? limpo(registradaPor) : '');
    const tecnico = { nome, cargo: limpo(remoto?.role) };
    try { guardar(id, tecnico, false); } catch { /* a cópia local é só para uso sem internet */ }
    return tecnico;
  } catch {
    return local;
  }
}

/** Roda depois de enviar as vistorias: a troca exige que a vistoria já exista no servidor. */
export async function enviarTecnicosPendentes(): Promise<void> {
  const pendentes = banco().getAllSync<Linha>('SELECT * FROM tecnicos_vistoria WHERE pendente = 1');
  for (const linha of pendentes) await enviar(linha.vistoria_id, { nome: linha.nome, cargo: linha.cargo });
}
