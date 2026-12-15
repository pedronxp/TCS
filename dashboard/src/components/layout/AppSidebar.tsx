import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { resolveNavigation } from '@/config/navigation';
import { Button } from '@/components/ui/Button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/Tooltip';
import { Sym } from '@/components/icons/TcsSymbols';
import { cn } from '@/lib/utils';
import { useBillingActive } from '@/hooks/useBillingActive';
import type { Theme } from '@/hooks/useTheme';
import { InboxUnreadCount } from '@/components/inbox/InboxBell';
import { COUNTED_SITUATIONS, useAccountLinksOverview } from '@/hooks/useAccountLinks';
import { supabase } from '@/lib/supabase';
import { ConsoleAccountMenu, type ConsoleDensity } from './ConsoleAccountMenu';
import { SidebarBrand, SidebarCount, SidebarFooter, SidebarFrame, SidebarGroupLabel, SidebarInitials, SidebarItem, SidebarPerson, SidebarSearch } from './SidebarKit';

type AppSidebarProps = {
  collapsed: boolean;
  onCollapsedChange: (value: boolean) => void;
  onNavigate?: () => void;
  mobile?: boolean;
  theme?: Theme;
  onThemeChange?: (theme: Theme) => void;
  density?: ConsoleDensity;
  onDensityChange?: (density: ConsoleDensity) => void;
};

const noop = () => undefined;

// Barra lateral V4 do console (web_kit.sidebar): 248 px, itens de 32 px com ícones TCS Symbols,
// grupos 12/16, busca cinza de 30 px e rodapé com a pessoa e a engrenagem (tema, densidade,
// senha e sair). Recolhida, vira uma coluna de 72 px só com ícones.
export function AppSidebar({ collapsed, onCollapsedChange, onNavigate, mobile = false, theme = 'light', onThemeChange = noop, density = 'comfortable', onDensityChange = noop }: AppSidebarProps) {
  const { profile } = useAuth();
  const billingActive = useBillingActive();
  const [query, setQuery] = useState('');
  const groups = resolveNavigation(
    profile?.role === 'developer' ? 'developer' : 'owner',
    profile?.permissions ?? [],
  );
  const compact = collapsed && !mobile;
  const counts = useSidebarCounts(Boolean(profile), profile?.permissions ?? []);
  const normalizedQuery = normalizeNavigationQuery(query);
  const visibleGroups = useMemo(() => groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => (billingActive || !item.billingOnly) && !item.paletteOnly && normalizeNavigationQuery(item.label).includes(normalizedQuery)),
    }))
    .filter((group) => group.items.length > 0), [groups, normalizedQuery, billingActive]);
  const name = profile?.displayName ?? 'Equipe TCS';
  const roleDetail = `${profile?.role === 'developer' ? 'Desenvolvedor' : 'Proprietário'} · equipe TCS`;
  const accountMenu = <ConsoleAccountMenu theme={theme} onThemeChange={onThemeChange} density={density} onDensityChange={onDensityChange} />;

  return (
    <TooltipProvider delayDuration={0}>
      <SidebarFrame label="Navegação do console" className={cn('group/sidebar relative', compact && 'w-[72px]')}>
        {compact ? (
          <div className="flex h-[52px] items-center justify-center">
            <SidebarInitials name="Console TCS" size={30} />
          </div>
        ) : (
          <SidebarBrand title="Console TCS" subtitle={profile?.role === 'developer' ? 'Equipe técnica' : 'Interno'} />
        )}

        {!mobile && (
          <Button
            variant="outline"
            size="icon"
            className={cn(
              'absolute -right-[14px] top-[10px] z-10 h-7 w-7 rounded-full bg-card text-foreground shadow-card transition-opacity duration-150 focus-visible:opacity-100 group-hover/sidebar:opacity-100 max-lg:h-7 max-lg:w-7',
              compact ? 'opacity-100' : 'opacity-0',
            )}
            onClick={() => onCollapsedChange(!compact)}
            aria-label={compact ? 'Expandir navegação' : 'Recolher navegação'}
          >
            {compact ? <ChevronsRight className="h-4 w-4" aria-hidden="true" /> : <ChevronsLeft className="h-4 w-4" aria-hidden="true" />}
          </Button>
        )}

        {compact ? (
          <div className="flex justify-center pb-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button type="button" variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground" onClick={() => onCollapsedChange(false)} aria-label="Pesquisar no menu">
                  <Sym.search className="!size-[17px]" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">Pesquisar no menu</TooltipContent>
            </Tooltip>
          </div>
        ) : (
          <SidebarSearch value={query} onChange={setQuery} label="Pesquisar no menu" />
        )}

        <nav className="sidebar-scroll min-h-0 flex-1 overflow-y-auto px-2.5 pb-3" aria-label="Módulos do console">
          {visibleGroups.length === 0 && !compact && (
            <p className="mt-2 rounded-md border border-dashed border-border px-3 py-4 text-xs leading-5 text-muted-foreground">
              {normalizedQuery ? 'Nenhum módulo corresponde à pesquisa.' : 'Nenhum módulo foi liberado para este perfil.'}
            </p>
          )}
          {visibleGroups.map((group) => (
            <div key={group.label || 'inicio'}>
              {group.label && !compact ? <SidebarGroupLabel>{group.label}</SidebarGroupLabel> : <div className="h-1" />}
              <div className="space-y-px">
                {group.items.map((item) => {
                  const link = (
                    <SidebarItem
                      key={item.to}
                      to={item.to}
                      label={item.label}
                      icon={item.icon}
                      end={item.to === '/app'}
                      onNavigate={onNavigate}
                      compact={compact}
                      trailing={item.to === '/app/mensagens' && profile
                        ? <InboxUnreadCount workspace="internal" />
                        : item.to === '/app/suporte' && counts.support
                          ? <SidebarCount value={counts.support} label="chamados abertos" />
                          : item.to === '/app/vinculos' && counts.links
                            ? <SidebarCount value={counts.links} label="contas para distribuir" />
                            : undefined}
                    />
                  );
                  return compact ? (
                    <Tooltip key={item.to}>
                      <TooltipTrigger asChild>{link}</TooltipTrigger>
                      <TooltipContent side="right">{item.label}</TooltipContent>
                    </Tooltip>
                  ) : link;
                })}
              </div>
            </div>
          ))}
        </nav>

        {compact ? (
          <div className="flex flex-col items-center gap-1 border-t-[0.5px] border-hairline py-2.5">
            <SidebarInitials name={name} />
            {accountMenu}
          </div>
        ) : (
          <SidebarFooter person={<SidebarPerson name={name} detail={roleDetail} />} menu={accountMenu} />
        )}
      </SidebarFrame>
    </TooltipProvider>
  );
}

/**
 * Contadores cinzas do menu, só com dados que o painel já lê: chamados abertos do
 * resumo interno (get_internal_dashboard) e contas a distribuir em Vínculos.
 */
function useSidebarCounts(enabled: boolean, permissions: string[]) {
  const canSupport = permissions.includes('support.read');
  const canLinks = permissions.includes('customer.read');
  const support = useQuery({
    queryKey: ['sidebar-support-count'],
    enabled: enabled && canSupport,
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_internal_dashboard');
      if (error) throw error;
      const metrics = (data as { metrics?: Array<{ key?: unknown; value?: unknown }> } | null)?.metrics;
      const value = Array.isArray(metrics) ? metrics.find((metric) => metric?.key === 'support')?.value : undefined;
      return typeof value === 'number' ? value : null;
    },
  });
  const links = useAccountLinksOverview({ enabled: enabled && canLinks, staleTime: 60_000 });
  const accounts = Array.isArray(links.data?.accounts) ? links.data.accounts : null;
  return {
    support: canSupport ? support.data ?? null : null,
    links: canLinks && accounts ? accounts.filter((account) => COUNTED_SITUATIONS.includes(account.situation)).length : null,
  };
}

function normalizeNavigationQuery(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR');
}
