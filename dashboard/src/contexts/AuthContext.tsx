import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { buildAuthCallbackUrl } from '@/lib/account-entry';
import { jsonArray, jsonObject, jsonString } from '@/lib/json';
import type {
  AssuranceLevel,
  InternalPermission,
  InternalRole,
  InternalStaffProfile,
  StaffStatus,
} from '@/types/internal';
import type { Json } from '@/types/supabase';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: InternalStaffProfile | null;
  loading: boolean;
  signIn: (email: string, password: string, captchaToken?: string | null) => Promise<{ error: string | null }>;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  /** Sai só neste navegador. Devolve `error` em português quando o Supabase não confirma a saída. */
  signOut: () => Promise<{ error: string | null }>;
  can: (permission: InternalPermission) => boolean;
  isAuthorized: boolean;
  authMessage: string | null;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const internalPermissions = new Set<string>([
  'console.read', 'dashboard.executive.read', 'dashboard.technical.read',
  'customer.read', 'customer.sensitive.read', 'customer.sensitive.request', 'customer.write',
  'commercial.read', 'commercial.write', 'support.read', 'support.write',
  'session.read', 'session.terminate', 'staff.read', 'staff.manage', 'audit.read',
  'technical.read', 'technical.write', 'build.request', 'build.approve',
  'configuration.prepare', 'configuration.publish', 'protocol.read', 'protocol.rotate',
  'account.approve', 'account.lock', 'account.recover_invite', 'token.manage', 'notification.manage',
  'communication.manage',
  'whatsapp.read', 'whatsapp.recover', 'whatsapp.manage',
  'ia.read', 'ia.manage',
]);

const whatsappRoleFallbacks: Partial<Record<InternalStaffProfile['role'], ReadonlySet<InternalPermission>>> = {
  owner: new Set(['whatsapp.read', 'whatsapp.recover', 'whatsapp.manage', 'ia.read', 'ia.manage']),
  developer: new Set(['whatsapp.read', 'whatsapp.recover', 'whatsapp.manage', 'ia.read', 'ia.manage']),
  support: new Set(['whatsapp.read', 'whatsapp.recover', 'ia.read']),
  auditor: new Set(['whatsapp.read', 'ia.read']),
};

function isInternalRole(value: string | null): value is InternalRole {
  return value === 'owner' || value === 'developer' || value === 'support' || value === 'auditor';
}

function isStaffStatus(value: string | null): value is StaffStatus {
  return value === 'active' || value === 'suspended' || value === 'removed';
}

function isAssuranceLevel(value: string | null): value is AssuranceLevel {
  return value === 'aal1' || value === 'aal2';
}

function isInternalPermission(value: Json): value is InternalPermission {
  return typeof value === 'string' && internalPermissions.has(value);
}

function parseProfile(data: Json | null): InternalStaffProfile | null {
  const record = jsonObject(data);
  if (!record) return null;
  const id = jsonString(record.id);
  const userId = jsonString(record.user_id);
  const role = jsonString(record.role);
  const status = jsonString(record.status);
  const assuranceLevel = jsonString(record.assurance_level);
  if (!id || !userId || !isInternalRole(role) || !isStaffStatus(status) || !isAssuranceLevel(assuranceLevel)) {
    return null;
  }
  return {
    id,
    userId,
    displayName: jsonString(record.display_name)?.trim() || 'Equipe interna',
    role,
    status,
    permissions: jsonArray(record.permissions).filter(isInternalPermission),
    assuranceLevel,
    uid: userId,
    municipio: null,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<InternalStaffProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authMessage, setAuthMessage] = useState<string | null>(null);

  const profileRef = useRef<InternalStaffProfile | null>(null);
  useEffect(() => { profileRef.current = profile; }, [profile]);

  // `undefined` = a consulta falhou; `null` = a conta não é da equipe.
  const loadProfile = useCallback(async (): Promise<InternalStaffProfile | null | undefined> => {
    for (const delay of [0, 1000, 3000]) {
      if (delay) await new Promise((resolve) => window.setTimeout(resolve, delay));
      const { data, error } = await supabase.rpc('get_internal_staff_profile');
      if (!error) return data ? parseProfile(data) : null;
    }
    return undefined;
  }, []);

  useEffect(() => {
    let mounted = true;

    async function hydrate(nextSession: Session | null) {
      if (!mounted) return;
      const nextProfile = nextSession ? await loadProfile() : null;
      if (!mounted) return;
      if (nextSession && nextProfile === undefined) {
        // Falha transitória: quem já estava dentro continua dentro.
        if (profileRef.current?.userId !== nextSession.user.id) {
          setProfile(null);
          setAuthMessage('Não foi possível verificar seu acesso. Recarregue a página.');
        }
        setSession(nextSession);
        setLoading(false);
        return;
      }
      if (nextSession && !nextProfile) {
        const googleIdentity = nextSession.user.identities?.some((identity) => identity.provider === 'google')
          || nextSession.user.app_metadata?.provider === 'google';
        setAuthMessage(
          googleIdentity
            ? 'Conta Google conectada. O acesso ao console permanece pendente até a aprovação da equipe TCS.'
            : 'Acesso restrito à equipe interna ativa.',
        );
        setSession(nextSession);
        setProfile(null);
        setLoading(false);
        return;
      }
      setSession(nextSession);
      setProfile(nextProfile ?? null);
      setLoading(false);
    }

    void supabase.auth.getSession().then(({ data }) => hydrate(data.session));
    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      window.setTimeout(() => void hydrate(nextSession), 0);
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadProfile]);

  async function signIn(email: string, password: string, captchaToken?: string | null) {
    setAuthMessage(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
      ...(captchaToken ? { options: { captchaToken } } : {}),
    });
    if (error) return { error: traduzirErroSupabase(error.message) };

    const nextProfile = data.user ? await loadProfile() : null;
    if (nextProfile === undefined) return { error: 'Não foi possível verificar seu acesso. Tente novamente.' };
    if (!nextProfile) {
      await supabase.rpc('record_internal_access_denied', {
        p_action: 'console.login',
        p_target_type: 'internal_console',
        p_target_id: data.user?.id ?? null,
        p_reason: 'active_internal_staff_required',
      });
      setSession(data.session);
      setProfile(null);
      return { error: null };
    }
    setSession(data.session);
    setProfile(nextProfile);
    return { error: null };
  }

  async function signInWithGoogle() {
    setAuthMessage(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: buildAuthCallbackUrl(
            'console',
            new URLSearchParams(window.location.search).get('returnTo'),
          ),
        },
      });
      return { error: error ? traduzirErroSupabase(error.message) : null };
    } catch (error) {
      return {
        error: traduzirErroSupabase(
          error instanceof Error ? error.message : 'Não foi possível abrir o login Google.',
        ),
      };
    }
  }

  async function signOut(): Promise<{ error: string | null }> {
    // Só este navegador: o app do mesmo usuário continua logado.
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      // Sem confirmação a sessão pode continuar guardada: manter o estado e avisar.
      if (error) return { error: 'Não foi possível sair. Sua sessão continua aberta; tente novamente.' };
    } catch {
      return { error: 'Não foi possível sair. Verifique a conexão e tente novamente.' };
    }
    setSession(null);
    setProfile(null);
    return { error: null };
  }

  const permissions = useMemo(() => new Set(profile?.permissions ?? []), [profile?.permissions]);
  const can = useCallback(
    (permission: InternalPermission) => permissions.has(permission)
      || Boolean(profile && whatsappRoleFallbacks[profile.role]?.has(permission)),
    [permissions, profile],
  );
  const isAuthorized = Boolean(session && profile?.status === 'active' && can('console.read'));

  return (
    <AuthContext.Provider value={{
      session,
      user: session?.user ?? null,
      profile,
      loading,
      signIn,
      signInWithGoogle,
      signOut,
      can,
      isAuthorized,
      authMessage,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

// Hook and provider intentionally share the context definition in this module.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}

function traduzirErroSupabase(message: string): string {
  if (message.includes('Invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (message.includes('Email not confirmed')) return 'E-mail ainda não confirmado.';
  if (message.includes('Unsupported provider')) {
    return 'O login Google ainda precisa ser habilitado no provedor de autenticação.';
  }
  return message;
}
