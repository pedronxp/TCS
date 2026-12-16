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
    // Função removida do servidor (reversão): volta ao padrão, sem usar a cópia.
    if (isMissingFunction(error)) return undefined;
    if (error || !data) return known ? cached?.identity ?? undefined : await ownIdentityFor(vistoriaId);

    const result = data as Payload;
    // Vistoria ainda não enviada: o servidor não sabe de quem ela é.
    if (!result.found || !result.version) return known ? cached?.identity ?? undefined : await ownIdentityFor(vistoriaId);
    if (result.unchanged && cached) {
      await write(inspectionKey, result.version);
      return cached.identity ?? undefined;
    }

    const identity = toIdentity(result.identity);
    await write(organizationKey(result.version), { version: result.version, identity: identity ?? null });
    await write(inspectionKey, result.version);
    return identity;
  } catch {
    return known ? cached?.identity ?? undefined : await ownIdentityFor(vistoriaId);
  }
}

/**
 * Guarda no aparelho o cabeçalho da organização de quem está conectado, ao entrar
 * e ao sincronizar. A cópia é por conta: outra pessoa no mesmo aparelho não a usa.
 */
export async function refreshOwnDocumentIdentity(): Promise<void> {
  try {
    const uid = await sessionUid();
    if (!uid) return;
    const { data, error } = await withTimeout(supabase.rpc('get_organization_document_identity', {}));
    if (error) {
      // Sem organização (agente individual) ou sem a função: esquece a anterior. Falha de rede mantém.
      if (isMissingFunction(error) || /organization_not_found|document_identity_forbidden/.test(error.message ?? '')) {
        await AsyncStorage.removeItem(userKey(uid));
      }
      return;
    }
    const own = data as OwnPayload | null;
    if (!own?.organization_id) return;
    const identity = toIdentity({ ...own, crest: own.use_municipal_crest ? own.crest : null });
    await write(organizationKey(own.organization_id), { version: `${own.organization_id}:${own.version ?? 0}`, identity: identity ?? null });
    await write(userKey(uid), own.organization_id);
  } catch {
    // Sem internet: fica a cópia que já havia.
  }
}

/** Só para vistoria deste aparelho, ainda não enviada e feita pela conta conectada. */
async function ownIdentityFor(vistoriaId: string): Promise<DocumentIdentity | undefined> {
  try {
    const uid = await sessionUid();
    // Carregado só aqui: o banco local não entra em quem apenas importa este serviço.
    const { getVistoriaById } = require('../utils/database') as typeof import('../utils/database');
    const local = uid ? getVistoriaById(vistoriaId) : null;
    if (!uid || !local || local.sincronizado === 1 || local.agente_uid !== uid) return undefined;
    const organizationId = await read<string>(userKey(uid));
    if (!organizationId) return undefined;
    return (await read<Stored>(organizationKey(organizationId)))?.identity ?? undefined;
  } catch {
    return undefined;
  }
}

const isMissingFunction = (error: unknown) => (error as { code?: string } | null)?.code === 'PGRST202';

async function sessionUid(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

interface Stored {
  version: string;
  identity: DocumentIdentity | null;
}

interface OwnPayload {
  organization_id?: string;
  version?: number;
  use_municipal_crest?: boolean;
  crest?: string | null;
  title?: string | null;
  motto?: string | null;
  agency_line?: string | null;
}

interface Payload {
  found?: boolean;
  version?: string;
  unchanged?: boolean;
  identity?: { crest?: string | null; title?: string | null; motto?: string | null; agency_line?: string | null } | null;
}

// A versão é "organização:número": o brasão é guardado uma vez por organização.
const organizationKey = (version: string) => `identidade-doc:v1:org:${version.split(':')[0]}`;
const userKey = (uid: string) => `identidade-doc:v1:conta:${uid}`;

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
