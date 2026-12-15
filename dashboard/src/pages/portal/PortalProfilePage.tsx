import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Link, LogOut, MonitorSmartphone } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { PersonAvatar } from '@/components/ui/PersonAvatar';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/AlertDialog';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { useTheme } from '@/hooks/useTheme';
import { supabase } from '@/lib/supabase';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';

interface PortalSession {
  id: string;
  device_name: string;
  platform: string;
  last_heartbeat_at: string;
  last_ip_masked: string | null;
  mac_masked: string | null;
}

export function PortalProfilePage() {
  const { access, user, signOut, linkGoogleIdentity } = usePortalAuth();
  const [googleMessage, setGoogleMessage] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [sendingPasswordLink, setSendingPasswordLink] = useState(false);
  const [logoutMessage, setLogoutMessage] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [linkingNotice, setLinkingNotice] = useState(false);
  const { theme, setTheme } = useTheme();
  const query = useQuery({
    queryKey: ['portal', 'sessions', access?.userId, access?.accountKind, access?.organizationId ?? null],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('portal_list_own_sessions');
      if (error) throw new Error(error.message);
      return (Array.isArray(data) ? data : []) as unknown as PortalSession[];
    },
  });
  const timedOut = useAsyncTimeout(query.isLoading);

  useEffect(() => {
    const marker = window.sessionStorage.getItem('tcs.portal.google-linking');
    const hasGoogle = user?.identities?.some((identity) => identity.provider === 'google') ?? false;
    if (!marker || !hasGoogle) return;
    window.sessionStorage.removeItem('tcs.portal.google-linking');
    setLinkingNotice(true);
    const timer = window.setTimeout(async () => {
      await supabase.auth.signOut({ scope: 'local' });
      window.location.assign('/entrar');
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [user]);

  if (!access) return null;
  const googleLinked = user?.identities?.some((identity) => identity.provider === 'google') ?? false;

  async function logout(scope: 'local' | 'global') {
    setLoggingOut(true);
    setLogoutMessage(null);
    try {
      if (scope === 'global') await signOut({ scope: 'global' });
      else await signOut();
    } catch {
      setLogoutMessage(scope === 'global'
        ? 'Não foi possível concluir a saída global. Esta sessão continua aberta; tente novamente.'
        : 'Não foi possível sair. Sua sessão continua aberta; tente novamente.');
      setLoggingOut(false);
    }
  }

  async function linkGoogle() {
    setGoogleLoading(true);
    setGoogleMessage(null);
    window.sessionStorage.setItem('tcs.portal.google-linking', '1');
    const message = await linkGoogleIdentity();
    if (message) {
      window.sessionStorage.removeItem('tcs.portal.google-linking');
      setGoogleMessage(message);
    }
    setGoogleLoading(false);
  }

  async function createTcsPassword() {
    if (!user?.email) return;
    setSendingPasswordLink(true);
    setPasswordMessage(null);
    const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
      redirectTo: `${window.location.origin}/redefinir-senha`,
    });
    setSendingPasswordLink(false);
    const errorText = error?.message ?? '';
    setPasswordMessage(error
      ? /rate limit|too many|over_email_send_rate_limit/i.test(errorText)
        ? 'O envio de e-mail atingiu o limite temporário. Aguarde alguns minutos antes de solicitar outro link.'
        : 'Não foi possível enviar o link agora. Tente novamente em alguns minutos.'
      : 'Enviamos um link seguro para você criar uma senha exclusiva da TCS. Não use a senha do Google.');
  }

  const roleText = access.accountKind === 'organization'
    ? `${access.role ? roleLabels[access.role] : 'Equipe municipal'}${access.organizationName ? ` · ${access.organizationName}` : ''}`
    : `Uso individual${access.planName ? ` · ${access.planName}` : ''}`;
  const failed = query.isError || (query.isLoading && timedOut);

  return (
    <div className="page-stack">
      {logoutMessage && <p className="rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive" role="alert">{logoutMessage}</p>}
      <header className="flex items-center gap-4">
        <PersonAvatar name={access.displayName} size={64} className="bg-tile-indigo" />
        <div className="min-w-0">
          <p className="sr-only">Perfil e segurança</p>
          <h1 className="break-words text-[28px] font-bold leading-[34px] tracking-[-0.01em]">{access.displayName}</h1>
          <p className="mt-0.5 text-[15px] text-muted-foreground">{roleText}</p>
        </div>
      </header>

      <div className="grid items-start gap-x-6 gap-y-5 lg:grid-cols-2">
      <div className="space-y-5">

      <ProfileSection title="Dados pessoais" note="Nome e e-mail vêm do cadastro da conta.">
        <ProfileRow label="Nome" value={access.displayName} />
        <ProfileRow label="E-mail verificado" value={user?.email ?? '—'} verified={Boolean(user?.email)} />
        <ProfileRow label="Papel" value={access.accountKind === 'organization' ? (access.role ? roleLabels[access.role] : '—') : 'Uso individual'} />
      </ProfileSection>

      <ProfileSection title="Senha e acesso" note="Permissões e escopo são recalculados no servidor a cada sessão. Documentos usam links temporários e auditáveis.">
        <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium">Conta Google</p>
            <p className="text-[13px] text-muted-foreground">{googleLinked ? `Vinculada a ${user?.email ?? 'esta conta'}` : 'Entre com o Google sem digitar senha.'}</p>
          </div>
          {googleLinked
            ? <span className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground"><CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />Vinculada</span>
            : <Button variant="outline" size="sm" disabled={googleLoading} onClick={() => void linkGoogle()}><Link aria-hidden="true" />{googleLoading ? 'Abrindo Google…' : 'Vincular conta Google'}</Button>}
        </div>
        {googleLinked && (
          <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium">Senha TCS</p>
              <p className="text-[13px] text-muted-foreground">Crie uma senha própria da TCS para entrar com e-mail e senha. Não use a senha do Google.</p>
            </div>
            <Button variant="outline" size="sm" className="shrink-0" disabled={sendingPasswordLink} onClick={() => void createTcsPassword()}>{sendingPasswordLink ? 'Enviando link…' : 'Criar senha TCS'}</Button>
          </div>
        )}
        {(googleMessage || passwordMessage) && (
          <div className="space-y-2 px-4 py-3">
            {googleMessage && <p role="alert" className="rounded-lg border border-warning/30 bg-warning-soft p-3 text-sm text-foreground">{googleMessage}</p>}
            {passwordMessage && <p role="status" className="rounded-lg border border-border bg-muted/60 p-3 text-sm text-foreground">{passwordMessage}</p>}
          </div>
        )}
      </ProfileSection>

      <ProfileSection title="Sair" note="Sair de todos os dispositivos encerra as sessões do portal e do app. Acessos já abertos podem levar algum tempo para expirar.">
        <div className="flex flex-wrap gap-2 px-4 py-3">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="secondary" disabled={loggingOut}>{loggingOut ? 'Saindo…' : 'Sair de todos os dispositivos'}</Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Sair de todos os dispositivos?</AlertDialogTitle>
                <AlertDialogDescription>
                  Encerra as suas sessões do portal e do app, inclusive neste navegador. Vistorias ainda não enviadas ficam no celular até a mesma pessoa entrar de novo.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                <AlertDialogAction onClick={() => void logout('global')}>Sair de todos</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          <Button variant="secondary" className="bg-destructive/10 text-destructive-ink hover:bg-destructive/15" disabled={loggingOut} onClick={() => void logout('local')}><LogOut aria-hidden="true" />{loggingOut ? 'Saindo…' : 'Sair desta conta'}</Button>
        </div>
      </ProfileSection>

      </div>
      <div className="space-y-5">
      <ProfileSection title="Aparência" note="Vale só para você, neste navegador.">
        <div className="grid grid-cols-2 gap-3 p-4" role="radiogroup" aria-label="Tema">
          {([['light', 'Claro'], ['dark', 'Escuro']] as const).map(([value, label]) => {
            const active = (theme === 'light' ? 'light' : 'dark') === value;
            return (
              <button key={value} type="button" role="radio" aria-checked={active} onClick={() => setTheme(value)} className="group rounded-lg text-center focus-visible:outline-none">
                <span className={cn('block overflow-hidden rounded-[10px] border-[0.5px] border-hairline p-0.5 group-focus-visible:ring-2 group-focus-visible:ring-ring', active && 'border-transparent ring-2 ring-primary')}>
                  <span className={cn('flex h-[68px] gap-1.5 rounded-[8px] p-2', value === 'light' ? 'bg-[#e9e9ee]' : 'bg-[#1c1c1e]')} aria-hidden="true">
                    <span className={cn('w-1/4 rounded-[4px]', value === 'light' ? 'bg-white/70' : 'bg-white/10')} />
                    <span className="flex flex-1 flex-col justify-center gap-1.5">
                      <span className={cn('h-3 rounded-[3px]', value === 'light' ? 'bg-white' : 'bg-white/20')} />
                      <span className={cn('h-3 rounded-[3px]', value === 'light' ? 'bg-white' : 'bg-white/20')} />
                    </span>
                  </span>
                </span>
                <span className={cn('mt-1.5 block text-[13px]', active && 'font-semibold')}>{label}</span>
              </button>
            );
          })}
        </div>
      </ProfileSection>

      <ProfileSection title="Sessões ativas" note="Os endereços de rede aparecem mascarados para preservar sua privacidade.">
        {query.isLoading && !timedOut && <p className="px-4 py-3 text-sm text-muted-foreground" role="status">Carregando registros…</p>}
        {failed && <div className="space-y-3 px-4 py-3 text-sm" role="alert"><p className="font-semibold text-destructive">Não foi possível carregar os registros.</p><Button variant="outline" size="sm" onClick={() => void query.refetch()}>Tentar novamente</Button></div>}
        {query.data?.map((session) => (
          <div key={session.id} className="flex items-start gap-3 px-4 py-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-fill/[0.12] text-muted-foreground" aria-hidden="true"><MonitorSmartphone className="h-4 w-4" /></span>
            <div className="min-w-0">
              <p className="text-sm font-medium">{session.device_name}</p>
              <p className="text-[13px] text-muted-foreground">{session.platform} · atividade em {new Date(session.last_heartbeat_at).toLocaleString('pt-BR')}</p>
              {session.last_ip_masked && <p className="text-[13px] text-muted-foreground">IP {session.last_ip_masked}</p>}
            </div>
          </div>
        ))}
        {query.data?.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground">Nenhum dispositivo registrado como ativo.</p>}
      </ProfileSection>

      </div>
      </div>

      <Dialog open={linkingNotice} onOpenChange={setLinkingNotice}><DialogContent className="max-w-md"><DialogHeader><DialogTitle className="flex items-center gap-2"><CheckCircle2 className="h-5 w-5 text-success" aria-hidden="true" />Google autenticado</DialogTitle><DialogDescription>Sua conta Google foi vinculada com sucesso. Estamos encaminhando você para a tela de login.</DialogDescription></DialogHeader><div className="flex items-center justify-center gap-2 text-sm text-muted-foreground" role="status"><span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent align-middle motion-reduce:animate-none" aria-hidden="true" />Direcionando…</div></DialogContent></Dialog>
    </div>
  );
}

const roleLabels: Record<string, string> = {
  master: 'Master municipal',
  admin: 'Administração municipal',
  supervisor: 'Supervisão municipal',
  agent: 'Agente municipal',
};

function ProfileSection({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="px-1 text-[13px] font-semibold text-muted-foreground">{title}</h2>
      <div className="mt-1.5 divide-y divide-hairline overflow-hidden rounded-lg bg-card shadow-card">{children}</div>
      {note && <p className="mt-1.5 px-1 text-[13px] leading-5 text-muted-foreground">{note}</p>}
    </section>
  );
}

function ProfileRow({ label, value, verified = false }: { label: string; value: string; verified?: boolean }) {
  return (
    <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-4 gap-y-0.5 px-4 py-2.5 text-sm">
      <span>{label}</span>
      <span className="flex min-w-0 items-center gap-1.5 break-all text-right text-muted-foreground">{verified && <CheckCircle2 className="h-4 w-4 shrink-0 text-tile-green" aria-hidden="true" />}{value}</span>
    </div>
  );
}
