import { Fragment, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronRight, LogOut, Menu, Search, X } from 'lucide-react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { TcsMark } from '@/components/brand/TcsMark';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { usePortalAuth } from '@/contexts/PortalAuthContext';
import {
  getPortalNavigation,
  portalNavigationGroupLabels,
  portalNavigationGroupOrder,
  type PortalNavigationGroup,
  type PortalNavigationItem,
} from '@/config/portalNavigation';
import { portalHome, portalRestrictionMessage, portalSubscriptionPresentation } from '@/lib/portal';
import type { PortalAccessContext } from '@/types/portal';
import { cn } from '@/lib/utils';
import { InboxBell } from '@/components/inbox/InboxBell';
import { PortalAvatar } from '@/components/portal/PortalKit';

const mobilePriorities = ['Início', 'Vistorias', 'Agenda', 'Documentos', 'Mapa'];
const roleLabels = {
  master: 'Master municipal',
  admin: 'Administração municipal',
  supervisor: 'Supervisão municipal',
  agent: 'Agente municipal',
} as const;

export function PortalShell() {
  const { access, signOut } = usePortalAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // ⌘K / Ctrl+K leva à busca da barra lateral.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        if (!searchRef.current || searchRef.current.offsetParent === null) return;
        event.preventDefault();
        searchRef.current.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!access) return null;
  const allNavigation = getPortalNavigation(access).filter((item) => access.billingActive || !item.billingOnly);
  const navigation = allNavigation.filter((item) => !item.userMenu);
  const profilePath = allNavigation.find((item) => item.userMenu)?.path ?? null;
  const prioritized = mobilePriorities
    .map((label) => navigation.find((item) => item.label === label))
    .filter((item): item is PortalNavigationItem => Boolean(item));
  const mobileNavigation = prioritized.length >= Math.min(3, navigation.length)
    ? prioritized.slice(0, 5)
    : navigation.slice(0, 5);
  const subscription = portalSubscriptionPresentation(access.subscriptionStatus, access.cancelAtPeriodEnd);
  const home = access.accountKind === 'organization' ? '/portal/municipal' : '/portal/individual';
  const audienceLabel = access.accountKind === 'organization' ? 'Portal municipal' : 'Portal individual';
  const identityDetail = getIdentityDetail(access);
  const workspaceTitle = access.accountKind === 'organization' ? access.organizationName ?? audienceLabel : access.displayName;
  const crumbs = getPortalBreadcrumbs(location.pathname, allNavigation, home);

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError(null);
    try {
      await signOut();
    } catch {
      setSignOutError('Não foi possível sair. Sua sessão continua aberta; tente novamente.');
      setSigningOut(false);
    }
  }

  const identity = (onNavigate?: () => void) => (
    <PortalIdentity
      name={access.displayName}
      detail={identityDetail}
      profilePath={profilePath}
      onNavigate={onNavigate}
      onSignOut={handleSignOut}
      signingOut={signingOut}
      error={signOutError}
    />
  );

  return (
    <DialogPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen}>
      <div className="portal-shell min-h-screen overflow-x-hidden bg-background text-foreground">
      <a href="#portal-content" className="sr-only z-[100] rounded-md bg-card px-4 py-2 shadow-sm focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Pular para o conteúdo
      </a>
      <aside className="fixed inset-y-0 left-0 z-50 hidden w-[248px] flex-col border-r border-border bg-card text-foreground lg:flex">
        <PortalBrand title={workspaceTitle} audienceLabel={audienceLabel} />
        <PortalNavigation items={navigation} home={home} billingActive={Boolean(access.billingActive)} searchRef={searchRef} />
        {identity()}
      </aside>

        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 lg:hidden" />
          <DialogPrimitive.Content
            id="portal-mobile-menu"
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 flex h-full w-[min(88vw,304px)] bg-card flex-col border-r border-border text-foreground outline-none lg:hidden"
            onOpenAutoFocus={(event) => {
              event.preventDefault();
              closeButtonRef.current?.focus();
            }}
          >
            <DialogPrimitive.Title className="sr-only">Navegação do portal</DialogPrimitive.Title>
            <div className="flex items-center justify-between pr-3">
              <PortalBrand title={workspaceTitle} audienceLabel={audienceLabel} />
              <DialogPrimitive.Close asChild>
                <Button ref={closeButtonRef} variant="ghost" size="icon" aria-label="Fechar menu">
                  <X aria-hidden="true" />
                </Button>
              </DialogPrimitive.Close>
            </div>
            <PortalNavigation items={navigation} home={home} billingActive={Boolean(access.billingActive)} onNavigate={() => setMobileOpen(false)} />
            {identity(() => setMobileOpen(false))}
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-3 border-b bg-card/90 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <DialogPrimitive.Trigger asChild>
              <Button variant="ghost" size="icon" className="-ml-2 shrink-0 lg:hidden" aria-label="Abrir menu">
                <Menu aria-hidden="true" />
              </Button>
            </DialogPrimitive.Trigger>
            <PortalBreadcrumbs crumbs={crumbs} />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {access.billingActive && <Badge variant={subscription.tone} className="hidden text-foreground sm:inline-flex">{subscription.label}</Badge>}
            <InboxBell workspace={access.accountKind} />
          </div>
        </header>

        {!access.creationAllowed && (
          <div className="border-b border-warning/30 bg-warning-soft px-4 py-3 text-sm text-foreground sm:px-6 lg:px-8" role="status">
            <span className="font-semibold">Ações de criação indisponíveis. </span>
            {portalRestrictionMessage(access.restrictionCause)}{' '}
            <Link
              to={blockageDestination(access)}
              className="font-semibold underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {blockageActionLabel(access)}
            </Link>
          </div>
        )}

        <main id="portal-content" tabIndex={-1} className="mx-auto max-w-[1440px] px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-10 lg:pt-7">
          <Outlet />
        </main>
      </div>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid border-t bg-card px-1 pb-[max(0.4rem,env(safe-area-inset-bottom))] pt-1.5 lg:hidden"
        style={{ gridTemplateColumns: `repeat(${mobileNavigation.length}, minmax(0, 1fr))` }}
        aria-label="Navegação principal móvel"
      >
        {mobileNavigation.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === home}
            className={({ isActive }) => cn(
              'flex min-h-14 flex-col items-center justify-center gap-1 rounded-md px-1 text-[10px] font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isActive && 'text-primary',
            )}
          >
            <item.icon className="h-5 w-5" aria-hidden="true" />
            <span className="max-w-full truncate">{item.shortLabel ?? item.label}</span>
          </NavLink>
        ))}
      </nav>
      </div>
    </DialogPrimitive.Root>
  );
}

interface PortalCrumb { label: string; to?: string }

const detailLabels: Record<string, string> = { equipe: 'Pessoa', vistorias: 'Vistoria' };

/** Migalhas da barra de ferramentas: seção da barra lateral › página (› detalhe). */
function getPortalBreadcrumbs(pathname: string, items: PortalNavigationItem[], home: string): PortalCrumb[] {
  const path = pathname.replace(/\/+$/, '') || '/';
  const extras: Record<string, [PortalNavigationGroup, string]> = { assinatura: ['account', 'Assinatura'], perfil: ['account', 'Perfil'] };
  const match = items
    .filter((item) => item.path !== home && (path === item.path || path.startsWith(`${item.path}/`)))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const slug = path.slice(home.length + 1).split('/')[0];
  const base = match ? { group: match.group, label: match.label, path: match.path } : extras[slug] ? { group: extras[slug][0], label: extras[slug][1], path: `${home}/${slug}` } : null;
  if (!base) return [{ label: 'Início' }];
  const crumbs: PortalCrumb[] = [];
  const section = portalNavigationGroupLabels[base.group];
  if (section && section !== base.label) crumbs.push({ label: section });
  const deeper = path !== base.path;
  crumbs.push({ label: base.label, to: deeper ? base.path : undefined });
  if (deeper) crumbs.push({ label: detailLabels[slug] ?? 'Detalhe' });
  return crumbs;
}

function PortalBreadcrumbs({ crumbs }: { crumbs: PortalCrumb[] }) {
  return (
    <nav aria-label="Caminho" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <Fragment key={`${crumb.label}-${index}`}>
              {index > 0 && <li aria-hidden="true" className="shrink-0 text-muted-foreground max-sm:hidden"><ChevronRight className="h-3.5 w-3.5" /></li>}
              <li className={cn('min-w-0 truncate', last ? 'font-semibold text-foreground' : 'text-muted-foreground', !last && 'max-sm:hidden')} aria-current={last ? 'page' : undefined}>
                {crumb.to
                  ? <Link to={crumb.to} className="rounded outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">{crumb.label}</Link>
                  : crumb.label}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}

function PortalBrand({ title, audienceLabel }: { title: string; audienceLabel: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 px-3.5 pb-2.5 pt-3.5 text-foreground" aria-label={`TCS ${audienceLabel}`}>
      <TcsMark decorative size={30} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold leading-[18px]">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{audienceLabel}</span>
      </span>
    </div>
  );
}

function PortalNavigation({ items, home, billingActive, onNavigate, searchRef }: { items: PortalNavigationItem[]; home: string; billingActive: boolean; onNavigate?: () => void; searchRef?: RefObject<HTMLInputElement> }) {
  const [query, setQuery] = useState('');
  const normalizedQuery = normalizeNavigationQuery(query);
  const shortcut = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform) ? '⌘K' : 'Ctrl K';
  const groups = useMemo(() => portalNavigationGroupOrder
    .map((group: PortalNavigationGroup) => ({
      group,
      items: items.filter((item) => (billingActive || !item.billingOnly) && item.group === group && normalizeNavigationQuery(item.label).includes(normalizedQuery)),
    }))
    .filter(({ items: groupItems }) => groupItems.length > 0), [items, normalizedQuery, billingActive]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-3 pb-1.5 pt-0.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape' && query) { event.stopPropagation(); setQuery(''); } }}
            placeholder="Buscar"
            aria-label="Buscar no menu"
            aria-keyshortcuts={searchRef ? 'Meta+K Control+K' : undefined}
            className="h-[30px] rounded-lg border-transparent bg-muted pl-8 pr-14 text-sm max-lg:h-11"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Limpar busca do menu"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : searchRef && (
            <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-border px-1 font-mono text-[11px] text-muted-foreground" aria-hidden="true">{shortcut}</kbd>
          )}
        </div>
      </div>
      <nav className="sidebar-scroll flex-1 overflow-y-auto px-2.5 pb-3 pt-1" aria-label="Módulos do portal">
        {groups.length === 0 && (
          <p className="rounded-md border border-dashed border-border px-3 py-4 text-xs leading-5 text-muted-foreground">
            Nenhum módulo corresponde à busca.
          </p>
        )}
        {groups.map(({ group, items: groupItems }) => (
          <div key={group}>
            {portalNavigationGroupLabels[group] && (
              <p className="mx-2.5 mb-1 mt-3.5 text-xs font-semibold leading-4 text-muted-foreground">{portalNavigationGroupLabels[group]}</p>
            )}
            <div className="space-y-px">
              {groupItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === home}
                  onClick={onNavigate}
                  className={({ isActive }) => cn(
                    'flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-sm text-foreground outline-none transition-colors hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring max-lg:h-11',
                    isActive && 'bg-secondary font-semibold',
                  )}
                >
                  <item.icon className="h-[18px] w-[18px] shrink-0 text-primary" strokeWidth={1.75} aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate">{item.label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );
}

function normalizeNavigationQuery(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR');
}

function PortalIdentity({
  name,
  detail,
  profilePath,
  onNavigate,
  onSignOut,
  signingOut,
  error,
}: {
  name: string;
  detail: string;
  profilePath: string | null;
  onNavigate?: () => void;
  onSignOut: () => Promise<void>;
  signingOut: boolean;
  error: string | null;
}) {
  const card = (
    <>
      <PortalAvatar name={name} size={30} />
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-[13px] font-semibold leading-[17px]">{name}</span>
        <span className="block truncate text-xs text-muted-foreground">{detail}</span>
      </span>
    </>
  );
  return (
    <div className="border-t border-border px-3 py-2.5">
      <div className="flex items-center gap-1">
        {profilePath ? (
          <Link
            to={profilePath}
            onClick={onNavigate}
            aria-label={`Perfil: ${name}`}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg px-1 outline-none hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring"
          >
            {card}
          </Link>
        ) : <div className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 px-1">{card}</div>}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => void onSignOut()}
          disabled={signingOut}
          aria-label={signingOut ? 'Saindo…' : 'Sair'}
          title="Sair"
          className="h-11 w-11 shrink-0 text-muted-foreground"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      {error && <p className="mt-2 rounded-md border border-destructive/30 bg-destructive-soft p-2 text-xs text-destructive" role="alert">{error}</p>}
    </div>
  );
}

function getIdentityDetail(access: PortalAccessContext) {
  if (access.accountKind === 'organization' && access.role) {
    const role = roleLabels[access.role];
    return access.organizationName ? `${role} · ${access.organizationName}` : role;
  }
  return access.planName ? `Uso individual · ${access.planName}` : 'Uso individual';
}

function blockageDestination(access: PortalAccessContext) {
  const root = portalHome(access.accountKind);
  const causes = ['subscription_past_due', 'subscription_inactive', 'plan_feature'];
  if (access.permissions.includes('billing.read') && (causes.includes(access.restrictionCause ?? '') || access.subscriptionStatus === 'none')) {
    return `${root}/assinatura`;
  }
  return root;
}

function blockageActionLabel(access: PortalAccessContext) {
  const root = portalHome(access.accountKind);
  const causes = ['subscription_past_due', 'subscription_inactive', 'plan_feature'];
  if (access.permissions.includes('billing.read') && (causes.includes(access.restrictionCause ?? '') || access.subscriptionStatus === 'none')) {
    return `Ver assinatura em ${root}/assinatura`;
  }
  return 'Voltar para o início';
}
