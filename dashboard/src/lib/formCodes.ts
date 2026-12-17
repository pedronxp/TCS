import { supabase } from '@/lib/supabase';
import { formularioLabel } from '@/pages/portal/portalPresentation';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type CodeRow = { id: string; codigo?: string | null; codigoSistema?: string | null };

/** Nome do modelo para mostrar na tela, nunca o código interno. */
export async function fetchFormName(formId: string): Promise<string | null> {
  if (!UUID.test(formId)) return formularioLabel(formId);
  const { data } = await supabase.from('formularios').select('titulo').eq('id', formId).maybeSingle();
  const title = (data as { titulo?: string | null } | null)?.titulo?.trim();
  if (title) return title;
  const code = (await fetchFormCodes([formId])).get(formId);
  return code ? formularioLabel(code) : null;
}

/** Código de cada formulário gravado por UUID. O que não der para ler fica como "Outro tipo". */
export async function fetchFormCodes(formularioIds: Array<string | null | undefined>): Promise<Map<string, string>> {
  const ids = Array.from(new Set(formularioIds.filter((id): id is string => Boolean(id && UUID.test(id))))).slice(0, 200);
  if (!ids.length) return new Map();
  const toMap = (rows: CodeRow[]) => new Map(rows.flatMap((row) => {
    const code = row.codigo ?? row.codigoSistema;
    return code ? [[String(row.id), code] as [string, string]] : [];
  }));
  try {
    const rpc = supabase.rpc as unknown as (name: string, args: unknown) => PromiseLike<{ data: CodeRow[] | null; error: unknown }>;
    const answered = await rpc.call(supabase, 'form_system_codes', { p_ids: ids });
    if (!answered.error) return toMap(answered.data ?? []);
    // Função ainda não aplicada no servidor: lê o que a permissão da conta deixar.
    const direct = await supabase.from('formularios').select('id, "codigoSistema"').in('id', ids);
    return direct.error ? new Map() : toMap((direct.data ?? []) as unknown as CodeRow[]);
  } catch {
    return new Map();
  }
}
