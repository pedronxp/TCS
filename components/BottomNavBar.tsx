import React, { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { useSubscription } from '../context/SubscriptionContext';
import { useOwnerExperience } from '../context/OwnerExperienceContext';
import { getMobileFieldOperations, resolveMobileOrganizationAccess } from '../services/MobileAccessService';
import { supabase } from '../utils/supabase';
import { TabBar, type TabBarItem } from './ui';

// Quais abas cada perfil vê: docs/design-system/00-fonte-de-verdade.md §6b.
export interface NavTab {
  key: string;
  label: string;
  icon: TabBarItem['icon'];
  route: string;
  matchPaths: string[];
}

export interface NavTabsInput {
  role: string;
  permissions?: readonly string[];
  hasOrganization?: boolean;
  noticesEnabled?: boolean;
  ownerMode?: 'follow' | 'operate' | null;
}

const tab = (key: string, label: string, icon: NavTab['icon'], path: string): NavTab =>
  ({ key, label, icon, route: `/(panel)${path}`, matchPaths: [path] });

const home = (path: string) => tab('home', 'Início', 'home', path);
const VISTORIAS = tab('inspecoes', 'Vistorias', 'clipboard', '/inspecoes');
const MAPA = tab('mapas', 'Mapa', 'map-pin', '/mapas');
const AVISOS = tab('avisos', 'Avisos', 'bell', '/avisos');
const QUALIDADE = tab('qe', 'Qualidade', 'check-square', '/qe');
const MUNICIPIOS = tab('municipios', 'Municípios', 'map', '/master/municipios');
const PERFIL = tab('perfil', 'Perfil', 'user', '/perfil');
const MAIS = tab('modulos', 'Mais', 'more-horizontal', '/modulos');

/** Abas de campo de um perfil interno, só com o que as permissões liberam. */
function internalFieldTabs(permissions: readonly string[] | undefined): NavTab[] {
  const operations = new Set(getMobileFieldOperations(permissions));
  return [
    home('/internal'),
    ...(operations.has('inspections') ? [VISTORIAS] : []),
    ...(operations.has('tactical-map') ? [MAPA] : []),
    MAIS,
  ];
}

function baseTabs({ role, permissions, ownerMode }: NavTabsInput): NavTab[] {
  if (role === 'owner') {
    return ownerMode === 'operate'
      ? internalFieldTabs(['mobile.inspection.manage', 'mobile.map.read'])
      : [home('/internal'), MUNICIPIOS, MAPA, QUALIDADE, MAIS];
  }
  const operations = getMobileFieldOperations(permissions);
  // O programador ainda não abre Municípios nem Qualidade (rota e servidor
  // recusam); aba que só redireciona não entra na barra.
  if (role === 'developer') {
    return [home('/internal'), ...(operations.includes('tactical-map') ? [MAPA] : []), MAIS];
  }
  if (operations.length) return internalFieldTabs(permissions);
  if (role === 'support' || role === 'auditor') return [home('/internal'), PERFIL, MAIS];
  if (role === 'master_admin') return [home('/master'), MUNICIPIOS, MAPA, AVISOS, MAIS];
  if (role === 'admin') return [home('/admin'), MAPA, AVISOS, MAIS];
  if (role === 'supervisor') return [home('/supervisor'), VISTORIAS, MAPA, QUALIDADE, MAIS];
  return [home('/dashboard'), VISTORIAS, MAPA, AVISOS, MAIS];
}

export function getNavTabs(input: NavTabsInput): NavTab[] {
  const { hasOrganization = true, noticesEnabled = true } = input;
  const tabs = baseTabs(input);
  if (hasOrganization && noticesEnabled) return tabs;
  // Sem organização ou com avisos desligados, o lugar de Avisos vai para o Perfil.
  return tabs.map(item => (item.key === 'avisos' ? PERFIL : item));
}

/** Entrada das abas para o usuário atual; a tela "Mais" usa para não repetir a barra. */
export function useNavTabsInput(): NavTabsInput | null {
  const { profile } = useAuth();
  const { context, hasFeature } = useSubscription();
  const { mode: ownerMode } = useOwnerExperience();
  if (!profile) return null;
  return {
    role: profile.role,
    ownerMode,
    permissions: profile.permissions,
    hasOrganization: resolveMobileOrganizationAccess(profile, context).hasOrganization,
    noticesEnabled: !context?.features || !('comunicados' in context.features) || hasFeature('comunicados'),
  };
}

const NAVBAR_VISIBLE_PATHS = [
  '/dashboard', '/inspecoes', '/perfil', '/modulos', '/mapas', '/avisos', '/internal', '/qe',
  '/admin', '/supervisor', '/master', '/master/municipios',
  '/admin/relatorios', '/admin/estatisticas', '/admin/form-editor', '/admin/editor-perguntas',
];

const normalize = (pathname: string) => pathname.replace(/\/+$/, '');
const matches = (pathname: string, paths: string[]) => paths.some(path => pathname === path || pathname.endsWith(path));
export const isNavBarVisible = (pathname: string) => matches(normalize(pathname), NAVBAR_VISIBLE_PATHS);

/**
 * Aba ativa. Telas que a barra mostra mas que não são uma aba (Perfil, Relatórios, Estatísticas, Modelos…)
 * são abertas a partir de "Mais", então é ele que fica marcado.
 */
export function activeTabKey(tabs: NavTab[], pathname: string): string {
  const direct = tabs.find(item => matches(pathname, item.matchPaths));
  if (direct) return direct.key;
  return tabs.find(item => item.key === MAIS.key)?.key ?? '';
}

interface BottomNavBarInnerProps extends NavTabsInput {
  pathname: string;
  /** Vistorias aguardando revisão (selo da aba Qualidade). */
  qualityCount?: number;
}

export const BottomNavBarInner = React.memo(function BottomNavBarInner({ pathname, qualityCount = 0, ...input }: BottomNavBarInnerProps) {
  const { badgeCount } = useNotifications();
  const visible = isNavBarVisible(pathname);
  const homeRoute = visible ? getNavTabs(input)[0]?.route : undefined;
  const onHome = visible && activeTabKey(getNavTabs(input), normalize(pathname)) === getNavTabs(input)[0]?.key;
  // Android: o "voltar" numa aba que não é o Início leva ao Início (as abas não se empilham); no Início segue o
  // padrão do sistema. Só vale com a barra visível, então nunca interrompe um preenchimento nem volta ao login.
  useEffect(() => {
    if (!visible || onHome || !homeRoute) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      router.replace(homeRoute as any);
      return true;
    });
    return () => sub.remove();
  }, [visible, onHome, homeRoute]);
  if (!visible) return null;

  const tabs = getNavTabs(input);
  const normalizedPath = normalize(pathname);
  const items: TabBarItem[] = tabs.map(({ key, label, icon }) => ({
    key,
    label,
    icon,
    badge: key === 'avisos' ? badgeCount : key === 'qe' ? qualityCount : undefined,
  }));

  return (
    <View style={styles.wrapper}>
      <TabBar
        items={items}
        activeKey={activeTabKey(tabs, normalizedPath)}
        onSelect={key => {
          const target = tabs.find(item => item.key === key);
          if (!target) return;
          // Trocar de aba não empilha telas: o "voltar" do sistema não passa por todas as abas visitadas.
          if (activeTabKey(tabs, normalizedPath) === key && matches(normalizedPath, target.matchPaths)) return;
          router.replace(target.route as any);
        }}
      />
    </View>
  );
});

/** Pendências da fila de qualidade; reconsulta a cada troca de tela com a barra visível. */
function useQualityPendingCount(userId: string | undefined, pathname: string): number {
  const [result, setResult] = useState<{ userId: string; count: number } | null>(null);
  useEffect(() => {
    if (!userId || !isNavBarVisible(pathname)) return;
    let active = true;
    Promise.resolve(supabase.rpc('qe_fila')).then(({ data, error }) => {
      if (active && !error && Array.isArray(data)) setResult({ userId, count: data.length });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [userId, pathname]);
  return result && result.userId === userId ? result.count : 0;
}

export function BottomNavBar() {
  const { profile } = useAuth();
  const pathname = usePathname();
  const input = useNavTabsInput();
  const showsQuality = Boolean(input && getNavTabs(input).some(item => item.key === 'qe'));
  const qualityCount = useQualityPendingCount(showsQuality ? profile?.uid : undefined, pathname);
  if (!input) return null;
  return <BottomNavBarInner {...input} pathname={pathname} qualityCount={qualityCount} />;
}

const styles = StyleSheet.create({
  wrapper: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
