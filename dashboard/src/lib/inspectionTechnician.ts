import { supabase } from '@/lib/supabase';

/** Técnico que sai nos documentos quando não é quem registrou a vistoria. */
export type InspectionTechnician = { name: string | null; role: string | null; changedAt: string | null; changedByName: string | null };

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);
const comparable = (value: string | null | undefined) => (value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

export function parseInspectionTechnician(value: unknown): InspectionTechnician | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  return { name: text(row.name), role: text(row.role), changedAt: text(row.changed_at), changedByName: text(row.changed_by_name) };
}

/** A assinatura de quem registrou nunca sai sob o nome de outro técnico. */
export function isOtherTechnician(technician: string | null | undefined, registeredBy: string | null | undefined): boolean {
  return Boolean(comparable(technician)) && comparable(technician) !== comparable(registeredBy);
}

export async function saveInspectionTechnician(inspectionId: string, name: string, role: string): Promise<void> {
  const { error } = await (supabase.rpc as (name: string, args: Record<string, unknown>) => PromiseLike<{ error: { code?: string } | null }>)(
    'set_inspection_technician', { p_inspection_id: inspectionId, p_name: name, p_role: role });
  if (!error) return;
  if (error.code === '42501') throw new Error('Sua conta não pode trocar o técnico desta vistoria. Só quem registrou, a gestão da organização ou o dono do sistema.');
  if (error.code === '22023') throw new Error('Confira o técnico: o nome precisa ter de 3 a 120 letras.');
  throw new Error('Não foi possível salvar o técnico. Confira a conexão e tente novamente.');
}
