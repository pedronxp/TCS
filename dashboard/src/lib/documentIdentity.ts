import { supabase } from '@/lib/supabase';

/** Brasão e cabeçalho dos documentos de uma organização (cadastro no painel). */
export interface DocumentHeader {
  organizationId: string;
  organizationName: string;
  municipality: string;
  useMunicipalCrest: boolean;
  /** WebP em base64, sem o prefixo data:. */
  crest: string | null;
  title: string;
  motto: string;
  agencyLine: string;
  version: number;
  canEdit: boolean;
}

export interface DocumentHeaderChange {
  useMunicipalCrest: boolean;
  /** Só quando uma imagem nova foi escolhida. */
  newCrest: string | null;
  removeCrest: boolean;
  title: string;
  motto: string;
  agencyLine: string;
  reason: string;
}

export class DocumentHeaderUnavailableError extends Error {
  constructor() {
    super('O cabeçalho configurável ainda não está disponível neste servidor. Os documentos saem com o brasão do sistema.');
  }
}

const messages: Record<string, string> = {
  document_identity_forbidden: 'Seu papel não permite alterar o cabeçalho desta organização.',
  aal2_required: 'Confirme sua senha para salvar.',
  reason_required: 'Informe uma justificativa com pelo menos 8 caracteres.',
  document_identity_text_too_long: 'Um dos textos passou do limite.',
  invalid_crest_image: 'O servidor não aceitou a imagem do brasão. Envie outro arquivo.',
  crest_image_required: 'Envie a imagem do brasão da prefeitura antes de escolher essa opção.',
  document_identity_changed: 'O cabeçalho foi alterado por outra pessoa. Recarregue a página e tente de novo.',
  organization_not_found: 'Organização não encontrada.',
};

function failure(error: { code?: string; message?: string }): Error {
  if (error.code === 'PGRST202' || error.code === '42883') return new DocumentHeaderUnavailableError();
  const known = Object.keys(messages).find((key) => error.message?.includes(key));
  return new Error(known ? messages[known] : 'Não foi possível concluir. Tente novamente.');
}

// As duas funções ainda não estão nos tipos gerados do banco.
const rpc = (name: string, args: Record<string, unknown>) => (
  supabase.rpc as unknown as (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message?: string } | null }>
).call(supabase, name, args);

export async function loadDocumentHeader(organizationId: string | null): Promise<DocumentHeader> {
  const { data, error } = await rpc('get_organization_document_identity', { p_organization_id: organizationId });
  if (error) throw failure(error);
  const row = (data ?? {}) as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === 'string' ? value : '');
  return {
    organizationId: text(row.organization_id),
    organizationName: text(row.organization_name),
    municipality: text(row.municipality),
    useMunicipalCrest: row.use_municipal_crest === true,
    crest: text(row.crest) || null,
    title: text(row.title),
    motto: text(row.motto),
    agencyLine: text(row.agency_line),
    version: Number(row.version ?? 0),
    canEdit: row.can_edit === true,
  };
}

export async function saveDocumentHeader(current: DocumentHeader, change: DocumentHeaderChange): Promise<void> {
  const { error } = await rpc('save_organization_document_identity', {
    p_organization_id: current.organizationId,
    p_use_municipal_crest: change.useMunicipalCrest,
    p_crest_base64: change.newCrest,
    p_remove_crest: change.removeCrest,
    p_title: change.title,
    p_motto: change.motto,
    p_agency_line: change.agencyLine,
    p_reason: change.reason,
    p_expected_version: current.version,
  });
  if (error) throw failure(error);
}

const MAX_INPUT_BYTES = 5 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 200 * 1024;
const MAX_SIDE = 512;

/** O tipo vem dos primeiros bytes, não do nome do arquivo. SVG não passa. */
export function isAcceptedImage(bytes: Uint8Array): boolean {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  const png = bytes[0] === 0x89 && ascii(1, 4) === 'PNG';
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const webp = ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
  return png || jpeg || webp;
}

/** Valida, reduz e regrava em WebP (mantém a transparência). Devolve base64. */
export async function prepareCrest(file: File): Promise<string> {
  if (file.size > MAX_INPUT_BYTES) throw new Error('A imagem passa de 5 MB. Envie um arquivo menor.');
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!isAcceptedImage(head)) throw new Error('Envie o brasão em PNG, JPG ou WebP. SVG não é aceito.');

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('Não foi possível abrir a imagem. O arquivo pode estar corrompido.');
  }
  try {
    if (Math.min(bitmap.width, bitmap.height) < 64) throw new Error('A imagem é pequena demais (mínimo de 64 pixels).');
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    // Imagem muito alongada ganha margem transparente até os 32 px; nunca é esticada.
    canvas.width = Math.max(32, width);
    canvas.height = Math.max(32, height);
    canvas.getContext('2d')?.drawImage(bitmap, Math.floor((canvas.width - width) / 2), Math.floor((canvas.height - height) / 2), width, height);
    for (const quality of [0.92, 0.8, 0.65]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
      if (!blob || blob.type !== 'image/webp') {
        throw new Error('Este navegador não converte para WebP. Use o Chrome, o Edge ou o Firefox.');
      }
      if (blob.size <= MAX_OUTPUT_BYTES) return await toBase64(blob);
    }
    throw new Error('A imagem continua grande demais depois de reduzida. Envie uma versão mais simples.');
  } finally {
    bitmap.close();
  }
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
    reader.readAsDataURL(blob);
  });
}
