import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Building2, FileText, Lock } from 'lucide-react';
import { DocumentHeaderEditor } from '@/components/documentIdentity/DocumentHeaderEditor';
import { PageHeader } from '@/components/domain/PageHeader';
import { ToolbarActions } from '@/components/layout/Toolbar';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import { fetchPortalWorkspace, portalHome } from '@/lib/portal';
import { supabase } from '@/lib/supabase';
import { useAsyncTimeout } from '@/pages/portal/useAsyncTimeout';

export function PortalSettingsPage() {
  const { access, can } = usePortalAuth();
  const queryClient = useQueryClient();
  const queryKey = ['portal', 'workspace', 'configuracoes', access?.userId, access?.accountKind, access?.organizationId ?? null] as const;
  const query = useQuery({
    queryKey,
    queryFn: () => fetchPortalWorkspace('configuracoes'),
    enabled: Boolean(access),
  });
  const timedOut = useAsyncTimeout(query.isLoading);
  const [displayName, setDisplayName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [sessionTimeout, setSessionTimeout] = useState('480');
  const [reason, setReason] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [baseline, setBaseline] = useState({ displayName: '', contactName: '', contactEmail: '', sessionTimeout: '480' });
  const item = query.data?.items[0];
  const mayManage = can('settings.manage');
  const dirty = Boolean(item) && (
    displayName !== baseline.displayName
    || contactName !== baseline.contactName
    || contactEmail !== baseline.contactEmail
    || sessionTimeout !== baseline.sessionTimeout
  );

  useEffect(() => {
    if (!item) return;
    const nextBaseline = {
      displayName: String(item.display_name ?? item.title ?? ''),
      contactName: String(item.contact_name ?? ''),
      contactEmail: String(item.contact_email ?? ''),
      sessionTimeout: String(item.session_timeout_minutes ?? 480),
    };
    setDisplayName(nextBaseline.displayName);
    setContactName(nextBaseline.contactName);
    setContactEmail(nextBaseline.contactEmail);
    setSessionTimeout(nextBaseline.sessionTimeout);
    setBaseline(nextBaseline);
  }, [item]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!mayManage) return;
    setSubmitting(true);
    setErrorMessage(null);
    const { error } = await supabase.rpc('portal_update_organization_settings', {
      p_display_name: displayName,
      p_contact_name: contactName,
      p_contact_email: contactEmail,
      p_session_timeout_minutes: Number(sessionTimeout),
      p_reason: reason,
      p_confirmation: confirmation,
    });
    setSubmitting(false);
    if (error) {
      setErrorMessage('Não foi possível salvar. Revise os dados, a justificativa e a confirmação.');
      return;
    }
    const saved = {
      displayName: displayName.trim(),
      contactName: contactName.trim(),
      contactEmail: contactEmail.trim().toLowerCase(),
      sessionTimeout: String(Number(sessionTimeout)),
    };
    setDisplayName(saved.displayName);
    setContactName(saved.contactName);
    setContactEmail(saved.contactEmail);
    setSessionTimeout(saved.sessionTimeout);
    setBaseline(saved);
    queryClient.setQueryData(queryKey, (current: typeof query.data) => current ? {
      ...current,
      items: current.items.map((currentItem, index) => index === 0 ? {
        ...currentItem,
        title: saved.displayName,
        display_name: saved.displayName,
        contact_name: saved.contactName,
        contact_email: saved.contactEmail,
        session_timeout_minutes: Number(saved.sessionTimeout),
      } : currentItem),
    } : current);
    setReason('');
    setConfirmation('');
    setSavedAt(Date.now());
    setConfirmOpen(false);
    void query.refetch();
  }

  const changes = [
    { label: 'Nome de exibição', before: baseline.displayName, after: displayName.trim() },
    { label: 'Contato responsável', before: baseline.contactName, after: contactName.trim() },
    { label: 'E-mail de contato', before: baseline.contactEmail, after: contactEmail.trim() },
    { label: 'Encerrar sessão inativa após', before: timeoutLabel(baseline.sessionTimeout), after: timeoutLabel(sessionTimeout) },
  ].filter((change) => change.before !== change.after);
  const timeoutOptions = sessionTimeoutOptions.includes(baseline.sessionTimeout) ? sessionTimeoutOptions : [...sessionTimeoutOptions, baseline.sessionTimeout].sort((a, b) => Number(a) - Number(b));
  const failed = query.isError || (query.isLoading && timedOut);
  const profilePath = `${portalHome(access?.accountKind ?? 'organization')}/perfil`;

  const [section, setSection] = useState<'organizacao' | 'documentos' | 'seguranca'>('organizacao');
  const sections = [
    { key: 'organizacao' as const, title: 'Organização', hint: 'Nome e contato do órgão', icon: Building2, tile: 'bg-tile-blue' },
    { key: 'documentos' as const, title: 'Documentos', hint: 'Brasão e cabeçalho', icon: FileText, tile: 'bg-tile-blue' },
    { key: 'seguranca' as const, title: 'Segurança', hint: 'Sessão e auditoria', icon: Lock, tile: 'bg-tile-gray' },
  ];

  function discard() {
    setDisplayName(baseline.displayName);
    setContactName(baseline.contactName);
    setContactEmail(baseline.contactEmail);
    setSessionTimeout(baseline.sessionTimeout);
    setErrorMessage(null);
  }

  return (
    <div className="page-stack">
      {mayManage && item && (
        <ToolbarActions>
          {dirty && <Button type="button" variant="secondary" onClick={discard}>Descartar</Button>}
          <Button type="button" disabled={!dirty} onClick={() => { setErrorMessage(null); setConfirmOpen(true); }}>Salvar alterações</Button>
        </ToolbarActions>
      )}
      <PageHeader
        title="Configurações"
        description={`${access?.organizationName ?? 'Sua organização'} · alterações ficam registradas na auditoria`}
      />
      {dirty && <p className="rounded-lg bg-warning-soft p-2.5 text-sm" role="status">Alterações não salvas.</p>}
      {savedAt && !dirty && <p className="rounded-lg bg-success-soft p-2.5 text-sm" role="status">Salvo agora e registrado na auditoria.</p>}
      {!mayManage && item && <p className="rounded-lg bg-fill/[0.06] p-3 text-sm text-muted-foreground" role="status">Seu papel permite consultar estas configurações, mas não alterá-las.</p>}
      {query.isLoading && !timedOut && <p className="rounded-lg bg-card p-6 shadow-card text-sm text-muted-foreground" role="status">Carregando configurações…</p>}
      {failed && <div className="space-y-3 rounded-lg bg-card p-6 shadow-card text-sm" role="alert"><p className="font-semibold text-destructive">Não foi possível carregar as configurações.</p><Button variant="outline" size="sm" onClick={() => void query.refetch()}>Tentar novamente</Button></div>}
      {item && (
        <div className="grid items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
          <nav aria-label="Seções das configurações" className="flex gap-1 overflow-x-auto lg:flex-col">
            {sections.map((entry) => {
              const active = section === entry.key;
              const Icon = entry.icon;
              return (
                <button
                  key={entry.key}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setSection(entry.key)}
                  className={cn('flex min-h-11 shrink-0 items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', active ? 'bg-primary text-primary-foreground' : 'hover:bg-fill/[0.08]')}
                >
                  <span className={cn('grid h-7 w-7 shrink-0 place-items-center rounded-[7px] text-white', active ? 'bg-white/20' : entry.tile)} aria-hidden="true"><Icon className="h-4 w-4" /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold leading-[18px]">{entry.title}</span>
                    <span className={cn('block text-xs leading-4', active ? 'text-primary-foreground/80' : 'text-muted-foreground')}>{entry.hint}</span>
                  </span>
                </button>
              );
            })}
          </nav>
          <div className="min-w-0">
          {section === 'organizacao' && <SettingsSection title="Organização" description="Identidade operacional que aparece nos laudos, convites e mensagens.">
            <SettingsRow label="Nome de exibição" htmlFor="settings-display-name">
              <Input id="settings-display-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} minLength={3} maxLength={120} disabled={!mayManage} required />
            </SettingsRow>
            <SettingsRow label="Contato responsável" htmlFor="settings-contact-name">
              <Input id="settings-contact-name" value={contactName} onChange={(event) => setContactName(event.target.value)} disabled={!mayManage} />
            </SettingsRow>
            <SettingsRow label="E-mail de contato" htmlFor="settings-contact-email">
              <Input id="settings-contact-email" type="email" value={contactEmail} onChange={(event) => setContactEmail(event.target.value)} disabled={!mayManage} />
            </SettingsRow>
          </SettingsSection>}

          {section === 'documentos' && <DocumentHeaderEditor organizationId={access?.organizationId ?? null} />}

          {section === 'seguranca' && <SettingsSection title="Segurança" description="Política de sessão para toda a equipe no portal.">
            <SettingsRow label="Encerrar sessão inativa após" htmlFor="settings-session-timeout">
              <select id="settings-session-timeout" className="h-[30px] w-auto rounded-md border-[0.5px] border-hairline bg-card px-2.5 text-[13px] font-medium shadow-sm disabled:opacity-60 max-lg:h-11" value={sessionTimeout} onChange={(event) => setSessionTimeout(event.target.value)} disabled={!mayManage}>
                {timeoutOptions.map((value) => <option key={value} value={value}>{timeoutLabel(value)}</option>)}
              </select>
            </SettingsRow>
            <SettingsRow label="Auditoria">
              <p className="flex items-center justify-end gap-3 text-sm"><span className="text-muted-foreground">Toda alteração fica registrada</span><Badge variant="secondary">Sempre ligada</Badge></p>
            </SettingsRow>
            <SettingsRow label="Suas sessões ativas">
              <p className="flex items-center justify-end text-sm"><Link to={profilePath} className="font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Abrir perfil</Link></p>
            </SettingsRow>
          </SettingsSection>}
          </div>
        </div>
      )}

      <Dialog open={confirmOpen} onOpenChange={(next) => { if (!submitting) setConfirmOpen(next); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Registrar alteração</DialogTitle>
            <DialogDescription>Estas alterações valem para toda a equipe de {access?.organizationName ?? 'sua organização'}.</DialogDescription>
          </DialogHeader>
          <form className="grid gap-4" onSubmit={submit}>
            <dl className="divide-y divide-border rounded-xl bg-muted/60 px-4 text-sm">
              {changes.map((change) => (
                <div key={change.label} className="flex items-baseline justify-between gap-4 py-2.5">
                  <dt className="text-muted-foreground">{change.label}</dt>
                  <dd className="min-w-0 break-words text-right font-medium">{change.after || 'Em branco'}</dd>
                </div>
              ))}
            </dl>
            <div>
              <label className="text-sm font-medium">Justificativa
                <Textarea className="mt-1.5 min-h-20" value={reason} onChange={(event) => setReason(event.target.value)} minLength={10} required aria-describedby="settings-reason-hint" />
              </label>
              <p id="settings-reason-hint" className="mt-1 text-[13px] text-muted-foreground">A alteração fica registrada na auditoria com seu nome, data e justificativa.</p>
            </div>
            <label className="text-sm font-medium">Digite CONFIRMAR
              <Input className="mt-1.5" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" required />
            </label>
            {errorMessage && <p className="rounded-lg border border-destructive/30 bg-destructive-soft p-2.5 text-sm text-destructive" role="alert">{errorMessage}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)} disabled={submitting}>Cancelar</Button>
              <Button type="submit" disabled={submitting || confirmation !== 'CONFIRMAR' || reason.trim().length < 10}>{submitting ? 'Salvando…' : 'Salvar e registrar'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const sessionTimeoutOptions = ['30', '60', '240', '480', '720', '1440'];

function timeoutLabel(value: string) {
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes <= 0) return value;
  if (minutes % 1440 === 0) return minutes === 1440 ? '24 horas' : `${minutes / 1440} dias`;
  if (minutes % 60 === 0) return minutes === 60 ? '1 hora' : `${minutes / 60} horas`;
  return `${minutes} minutos`;
}

function SettingsSection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="text-[22px] font-bold leading-7">{title}</h2>
      <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>
      <div className="mt-4 divide-y divide-hairline overflow-hidden rounded-lg bg-card shadow-card">{children}</div>
    </section>
  );
}

function SettingsRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="grid min-h-[56px] gap-1.5 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,340px)] sm:items-center sm:gap-4">
      {htmlFor ? <label htmlFor={htmlFor} className="text-sm">{label}</label> : <p className="text-sm">{label}</p>}
      <div className="min-w-0 sm:text-right">{children}</div>
    </div>
  );
}
