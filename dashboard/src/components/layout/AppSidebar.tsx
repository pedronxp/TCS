import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { resolveNavigation } from '@/config/navigation';
import { useBillingActive } from '@/hooks/useBillingActive';
import type { Theme } from '@/hooks/useTheme';
import { InboxUnreadCount } from '@/components/inbox/InboxBell';
import { COUNTED_SITUATIONS, useAccountLinksOverview } from '@/hooks/useAccountLinks';
import { supabase } from '@/lib/supabase';
import { ConsoleAccountMenu, type ConsoleDensity } from './ConsoleAccountMenu';
import { SidebarBrand, SidebarCount, SidebarFrame, SidebarGroupLabel, SidebarItem, SidebarSearch } from './SidebarKit';

type AppSidebarProps = {
  onNavigate?: () => void;
  theme?: Theme;
  onThemeChange?: (theme: Theme) => void;
  density?: ConsoleDensity;
  onDensityChange?: (density: ConsoleDensity) => void;
};

const noop = () => undefined;

// Barra lateral V4 do console (web_kit.sidebar): 248 px, itens de 32 px com ícones TCS Symbols,
// grupos 12/16, busca cinza de 30 px e rodapé com a pessoa e a engrenagem (tema, densidade,
// senha e sair). Quem esconde e mostra é o ConsoleShell, pelo botão da barra do topo.
export function AppSidebar({ onNavigate, theme = 'light', onThemeChange = noop, density = 'comfortable', onDensityChange = noop }: AppSidebarProps) {
  const { profile } = useAuth();
  const billingActive = useBillingActive();
  const [query, setQuery] = useState('');
  const groups = resolveNavigation(
    profile?.role === 'developer' ? 'developer' : 'owner',
    profile?.permissions ?? [],
  );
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
  const accountMenu = <ConsoleAccountMenu name={name} detail={roleDetail} theme={theme} onThemeChange={onThemeChange} density={density} onDensityChange={onDensityChange} />;

  return (
    <SidebarFrame label="Navegação do console" className="shrink-0">
      <SidebarBrand title="Console TCS" subtitle={profile?.role === 'developer' ? 'Equipe técnica' : 'Interno'} />
      <SidebarSearch value={query} onChange={setQuery} label="Pesquisar no menu" />

      <nav className="sidebar-scroll min-h-0 flex-1 overflow-y-auto px-2.5 pb-3" aria-label="Módulos do console">
        {visibleGroups.length === 0 && (
          <p className="mt-2 rounded-md border border-dashed border-border px-3 py-4 text-xs leading-5 text-muted-foreground">
            {normalizedQuery ? 'Nenhum módulo corresponde à pesquisa.' : 'Nenhum módulo foi liberado para este perfil.'}
          </p>
        )}
        {visibleGroups.map((group) => (
          <div key={group.label || 'inicio'}>
            {group.label ? <SidebarGroupLabel>{group.label}</SidebarGroupLabel> : <div className="h-1" />}
            <div>
              {group.items.map((item) => (
                <SidebarItem
                  key={item.to}
                  to={item.to}
                  label={item.label}
                  icon={item.icon}
                  end={item.to === '/app'}
                  onNavigate={onNavigate}
                  trailing={item.to === '/app/mensagens' && profile
                    ? <InboxUnreadCount workspace="internal" />
                    : item.to === '/app/suporte' && counts.support
                      ? <SidebarCount value={counts.support} label="chamados abertos" />
                      : item.to === '/app/vinculos' && counts.links
                        ? <SidebarCount value={counts.links} label="contas para distribuir" />
                        : undefined}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t-[0.5px] border-hairline px-2 py-1.5">{accountMenu}</div>
    </SidebarFrame>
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
