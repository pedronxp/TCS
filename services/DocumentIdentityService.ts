import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DocumentIdentity } from '../utils/documentIdentity';
import { supabase } from '../utils/supabase';

/**
 * Brasão e cabeçalho da organização DA VISTORIA, com cópia no aparelho para gerar
 * o PDF sem internet. `undefined` = padrão do sistema. Nunca lança nem trava o PDF.
 */
export async function getDocumentIdentity(vistoriaId: string): Promise<DocumentIdentity | undefined> {
  const inspectionKey = `identidade-doc:v1:vistoria:${vistoriaId}`;
  const known = await read<string>(inspectionKey);
  const cached = known ? await read<Stored>(organizationKey(known)) : null;

  try {
    const { data, error } = await withTimeout(supabase.rpc('get_inspection_document_identity', {
      p_inspection_id: vistoriaId,
      p_known_version: cached?.version ?? null,
    }));
    if (error || !data) return cached?.identity ?? undefined;

    const result = data as Payload;
    // Vistoria ainda não enviada (ou sem acesso): não dá para saber a organização.
    if (!result.found || !result.version) return cached?.identity ?? undefined;
    if (result.unchanged && cached) {
      await write(inspectionKey, result.version);
      return cached.identity ?? undefined;
    }

    const identity = toIdentity(result.identity);
    await write(organizationKey(result.version), { version: result.version, identity: identity ?? null });
    await write(inspectionKey, result.version);
    return identity;
  } catch {
    return cached?.identity ?? undefined;
  }
}

interface Stored {
  version: string;
  identity: DocumentIdentity | null;
}

interface Payload {
  found?: boolean;
  version?: string;
  unchanged?: boolean;
  identity?: { crest?: string | null; title?: string | null; motto?: string | null; agency_line?: string | null } | null;
}

// A versão é "organização:número": o brasão é guardado uma vez por organização.
const organizationKey = (version: string) => `identidade-doc:v1:org:${version.split(':')[0]}`;

function toIdentity(value: Payload['identity']): DocumentIdentity | undefined {
  if (!value) return undefined;
  const identity: DocumentIdentity = {};
  if (value.crest) identity.crestDataUri = `data:image/webp;base64,${value.crest}`;
  if (value.title) identity.title = value.title;
  if (value.motto) identity.motto = value.motto;
  if (value.agency_line) identity.agencyLine = value.agency_line;
  return Object.keys(identity).length ? identity : undefined;
}

async function withTimeout<T>(request: PromiseLike<T>, milliseconds = 6000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(request),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), milliseconds); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function read<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function write(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Sem espaço no aparelho: o PDF sai igual, só não fica a cópia.
  }
}
