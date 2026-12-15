import { useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { LogOut, Menu, Search, X } from 'lucide-react';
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

const mobilePriorities = ['Visão geral', 'Vistorias', 'Agenda', 'Documentos', 'Mapa'];
const roleLabels = {
  master: 'Master municipal',
  admin: 'Administração municipal',
  supervisor: 'Supervisão municipal',
  agent: 'Agente municipal',
} as const;

export function PortalShell() {
  const { access, signOut } = usePortalAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  if (!access) return null;
  const navigation = getPortalNavigation(access).filter((item) => access.billingActive || !item.billingOnly);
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
  const roleMunicipalityTag = getRoleMunicipalityTag(access);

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

  return (
    <DialogPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen}>
      <div className="portal-shell min-h-screen overflow-x-hidden bg-background text-foreground">
      <a href="#portal-content" className="sr-only z-[100] rounded-md bg-card px-4 py-2 shadow-sm focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Pular para o conteúdo
      </a>
      <aside className="fixed inset-y-0 left-0 z-50 hidden w-[248px] flex-col border-r border-border bg-card text-foreground lg:flex">
        <PortalBrand audienceLabel={audienceLabel} />
        {roleMunicipalityTag && <RoleMunicipalityTag tag={roleMunicipalityTag} />}
        <PortalNavigation items={navigation} home={home} billingActive={Boolean(access.billingActive)} />
        <PortalIdentity name={access.displayName} detail={identityDetail} onSignOut={handleSignOut} signingOut={signingOut} error={signOutError} />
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
              <PortalBrand audienceLabel={audienceLabel} />
              <DialogPrimitive.Close asChild>
                <Button ref={closeButtonRef} variant="ghost" size="icon" aria-label="Fechar menu">
                  <X aria-hidden="true" />
                </Button>
              </DialogPrimitive.Close>
            </div>
            {roleMunicipalityTag && <RoleMunicipalityTag tag={roleMunicipalityTag} />}
            <PortalNavigation items={navigation} home={home} billingActive={Boolean(access.billingActive)} onNavigate={() => setMobileOpen(false)} />
            <PortalIdentity name={access.displayName} detail={identityDetail} onSignOut={handleSignOut} signingOut={signingOut} error={signOutError} />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>

      <div className="lg:pl-[248px]">
        <header className="sticky top-0 z-30 flex min-h-[52px] items-center justify-between gap-4 border-b bg-card/90 backdrop-blur px-4 py-2 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <DialogPrimitive.Trigger asChild>
              <Button variant="ghost" size="icon" className="shrink-0 lg:hidden" aria-label="Abrir menu">
                <Menu aria-hidden="true" />
              </Button>
            </DialogPrimitive.Trigger>
            <div className="min-w-0 overflow-hidden">
              <p className="truncate text-xs text-muted-foreground">{audienceLabel}</p>
              <p className="truncate text-sm font-semibold">{access.organizationName ?? access.displayName}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <InboxBell workspace={access.accountKind} />
            {roleMunicipalityTag && <Badge variant="outline" className="hidden text-foreground sm:inline-flex">{roleMunicipalityTag}</Badge>}
            {access.billingActive && <Badge variant={subscription.tone} className="text-foreground">{subscription.label}</Badge>}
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

        <main id="portal-content" tabIndex={-1} className="mx-auto max-w-[1440px] px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-10">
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

function PortalBrand({ audienceLabel }: { audienceLabel: string }) {
  return (
    <div className="flex h-[52px] items-center gap-3 px-4 text-foreground" aria-label={`TCS ${audienceLabel}`}>
      <TcsMark decorative size={28} />
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-tight">TCS</span>
        <span className="block truncate text-xs text-muted-foreground">{audienceLabel}</span>
      </span>
    </div>
  );
}

function PortalNavigation({ items, home, billingActive, onNavigate }: { items: PortalNavigationItem[]; home: string; billingActive: boolean; onNavigate?: () => void }) {
  const [query, setQuery] = useState('');
  const normalizedQuery = normalizeNavigationQuery(query);
  const groups = useMemo(() => portalNavigationGroupOrder
    .map((group: PortalNavigationGroup) => ({
      group,
      items: items.filter((item) => (billingActive || !item.billingOnly) && item.group === group && normalizeNavigationQuery(item.label).includes(normalizedQuery)),
    }))
    .filter(({ items: groupItems }) => groupItems.length > 0), [items, normalizedQuery, billingActive]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-3 pb-1 pt-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Pesquisar no menu"
            aria-label="Pesquisar no menu"
            className="h-9 bg-muted pl-9 pr-9 text-sm"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Limpar pesquisa do menu"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <nav className="sidebar-scroll flex-1 overflow-y-auto px-3 py-4" aria-label="Módulos do portal">
        {groups.length === 0 && (
          <p className="rounded-md border border-dashed border-border px-3 py-4 text-xs leading-5 text-muted-foreground">
            Nenhum módulo corresponde à pesquisa.
          </p>
        )}
        {groups.map(({ group, items: groupItems }, index) => (
          <div key={group} className={cn(index > 0 && 'mt-4')}>
            {portalNavigationGroupLabels[group] && (
              <p className="px-2.5 pb-1 text-xs font-semibold text-muted-foreground">{portalNavigationGroupLabels[group]}</p>
            )}
            <div className="space-y-0.5">
              {groupItems.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === home}
                  onClick={onNavigate}
                  className={({ isActive }) => cn(
                    'flex min-h-8 items-center gap-2.5 rounded-lg px-2.5 text-sm text-foreground outline-none hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring max-lg:min-h-11',
                    isActive && 'bg-secondary font-semibold',
                  )}
                >
                  {({ isActive }) => (
                    <>
                      <item.icon className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-primary' : 'text-muted-foreground')} aria-hidden="true" />
                      {item.label}
                    </>
                  )}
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
  onSignOut,
  signingOut,
  error,
}: {
  name: string;
  detail: string;
  onSignOut: () => Promise<void>;
  signingOut: boolean;
  error: string | null;
}) {
  return (
    <div className="border-t border-border p-4">
      <p className="truncate text-sm font-semibold">{name}</p>
      <p className="mt-1 truncate text-xs text-muted-foreground">{detail}</p>
      <button
        type="button"
        onClick={() => void onSignOut()}
        disabled={signingOut}
        className="mt-3 flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-xs font-semibold text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" /> {signingOut ? 'Saindo…' : 'Sair'}
      </button>
      {error && <p className="mt-3 rounded-md border border-destructive/30 bg-destructive-soft p-2 text-xs text-destructive" role="alert">{error}</p>}
    </div>
  );
}

function getIdentityDetail(access: PortalAccessContext) {
  if (access.accountKind === 'organization' && access.role) return roleLabels[access.role];
  return access.planName ?? 'Conta individual';
}

function getRoleMunicipalityTag(access: PortalAccessContext) {
  if (access.accountKind !== 'organization' || !access.role) return null;
  const role = roleLabels[access.role];
  return access.organizationName ? `${role} · ${access.organizationName}` : role;
}

function RoleMunicipalityTag({ tag }: { tag: string }) {
  return (
    <p className="px-4 pb-2 text-xs font-semibold text-muted-foreground" aria-label="Papel e município">
      {tag}
    </p>
  );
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
