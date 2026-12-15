import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useSubscription } from '../../context/SubscriptionContext';
import { isInternalMobileRole } from '../../services/AppProfileService';
import { getMobileFieldOperations, type MobileFieldOperation, resolveMobileOrganizationAccess } from '../../services/MobileAccessService';
import { useBottomTabPadding } from '../../utils/useBottomTabPadding';
import { IconTile, InsetGroup, InsetRow, LargeTitle, StateBanner, badgeText } from '../../components/ui';
import type { TcTileColor } from '../../constants/tokens';
import { getNavTabs, useNavTabsInput } from '../../components/BottomNavBar';
import { useNotifications } from '../../context/NotificationContext';
import { FontSize, TextStyles } from '../../constants/Typography';
import { HitSlop, Spacing, SpacingAlias } from '../../constants/Spacing';
import { useOwnerExperience } from '../../context/OwnerExperienceContext';
import { resolveInstitutionalIdentity } from '../../utils/institutionalIdentity';
import { supabase } from '../../utils/supabase';
import { tcTile } from '../../constants/tokens';

type FeatherName = React.ComponentProps<typeof Feather>['name'];

interface ModuleItem {
  title: string;
  description: string;
  icon: FeatherName;
  route: string;
  color: TcTileColor;
  feature?: string;
  requiresOrganization?: boolean;
}

interface ModuleSection {
  key: string;
  title: string;
  items: ModuleItem[];
}

const item = (title: string, description: string, icon: FeatherName, color: TcTileColor, path: string, extra?: Partial<ModuleItem>): ModuleItem =>
  ({ title, description, icon, color, route: `/(panel)${path}`, ...extra });

const NOVA = item('Nova vistoria', 'Iniciar coleta técnica', 'plus-circle', 'blue', '/inspecoes/dados-iniciais');
const VISTORIAS = item('Vistorias', 'Histórico, evidências e laudos', 'clipboard', 'indigo', '/inspecoes');
const MAPA = item('Mapa tático', 'Ocorrências georreferenciadas', 'map-pin', 'green', '/mapas');
const AVISOS = item('Avisos', 'Comunicados da organização', 'bell', 'red', '/avisos', { feature: 'comunicados', requiresOrganization: true });
const AVISOS_INTERNOS = item('Avisos', 'Caixa de entrada e revisões', 'bell', 'red', '/avisos');
const AGENDA = item('Agenda', 'Compromissos e tarefas', 'calendar', 'red', '/agendamentos');
const RELATORIOS = item('Relatórios técnicos', 'Consultar laudos e relatórios', 'file-text', 'gray', '/admin/relatorios');
const QE = item('Qualidade (QE)', 'Revisar vistorias', 'check-square', 'teal', '/qe');
const EQUIPE = item('Equipe', 'Acompanhar profissionais', 'user-check', 'orange', '/equipe');
const GRUPOS = item('Grupos', 'Agentes por área ou turno', 'users', 'indigo', '/grupos');
const ESTATISTICAS = item('Estatísticas', 'Métricas municipais', 'bar-chart-2', 'purple', '/admin/estatisticas');
const PERSONALIZAR = item('Personalizar painel', 'Ordem e blocos do painel do agente', 'sliders', 'gray', '/admin/personalizar-dashboard');
const MUNICIPIOS = item('Municípios', 'Consultar a rede municipal', 'map', 'teal', '/master/municipios');
const PERFIL = item('Meu perfil', 'Dados pessoais e preferências', 'user', 'gray', '/perfil');
const ASSINATURA = item('Plano', 'Consumo e situação da conta', 'credit-card', 'green', '/assinatura');
const SUPORTE = item('Suporte', 'Fale com a equipe TCS', 'help-circle', 'blue', '/suporte');
const TREINAMENTO = item('Treinamento', 'Entrar em uma turma com código', 'award', 'brown', '/treinamento/acesso');
const PAINEL = item('Painel interno', 'Indicadores do seu perfil', 'activity', 'blue', '/internal');
const ADMINISTRAR = item('Administrar TCS', 'Clientes, contas, equipe e auditoria', 'shield', 'indigo', '/internal/administracao');
const MODO = item('Modo de uso', 'Acompanhar ou administrar e operar', 'sliders', 'gray', '/internal/modo');
const TURMAS = item('Gerenciar turmas', 'Criar salas, códigos e vagas do treinamento', 'book-open', 'orange', '/master/treinamentos');

const fieldOperationItems: Record<MobileFieldOperation, ModuleItem> = {
  'new-inspection': NOVA,
  inspections: VISTORIAS,
  'tactical-map': MAPA,
};

const CONTA = [ASSINATURA, SUPORTE, TREINAMENTO, PERFIL];

function iniciais(nome?: string | null): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!partes.length) return '?';
  return ((partes[0][0] ?? '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toLocaleUpperCase('pt-BR');
}

/** Seções fixas da tela "Mais": Operação · Qualidade · Equipe · Gestão municipal · Conta. */
const SECTION_FOOTER: Record<string, string> = {
  operacao: 'O trabalho de campo do dia.',
  qualidade: 'Revisão técnica das vistorias.',
  equipe: 'Pessoas e grupos da operação.',
  gestao: 'Indicadores e ajustes do município.',
  conta: 'Seu plano, ajuda e treinamento.',
};

function sectionsForRole(role: string | undefined, permissions: readonly string[] | undefined, ownerMode?: string | null): ModuleSection[] {
  const section = (operacao: ModuleItem[], qualidade: ModuleItem[], equipe: ModuleItem[], gestao: ModuleItem[], conta: ModuleItem[]): ModuleSection[] => [
    { key: 'operacao', title: 'Operação', items: operacao },
    { key: 'qualidade', title: 'Qualidade', items: qualidade },
    { key: 'equipe', title: 'Equipe', items: equipe },
    { key: 'gestao', title: 'Gestão municipal', items: gestao },
    { key: 'conta', title: 'Conta', items: conta },
  ];

  if (role === 'owner' && ownerMode === 'operate') {
    return section([NOVA, VISTORIAS, MAPA, AVISOS_INTERNOS, RELATORIOS], [QE], [], [ADMINISTRAR, TURMAS], [PERFIL, MODO]);
  }
  if (role === 'owner') {
    return section([PAINEL, VISTORIAS, MAPA, AVISOS_INTERNOS, AGENDA, RELATORIOS], [QE], [EQUIPE], [MUNICIPIOS, TURMAS], [PERFIL, MODO]);
  }
  if (isInternalMobileRole(role)) {
    const field = getMobileFieldOperations(permissions).map(operation => fieldOperationItems[operation]);
    return section([...field, PAINEL, ...(role === 'developer' ? [AVISOS_INTERNOS] : [])], [], [], [], [PERFIL]);
  }
  if (role === 'master_admin') return section([VISTORIAS, MAPA, AVISOS, AGENDA, RELATORIOS], [QE], [EQUIPE], [MUNICIPIOS, TURMAS], CONTA);
  if (role === 'admin') return section([VISTORIAS, MAPA, AVISOS, AGENDA, RELATORIOS], [QE], [EQUIPE, GRUPOS], [ESTATISTICAS, PERSONALIZAR], CONTA);
  if (role === 'supervisor') return section([VISTORIAS, MAPA, AVISOS, AGENDA, RELATORIOS], [QE], [GRUPOS], [], CONTA);
  return section([NOVA, VISTORIAS, MAPA, AVISOS, AGENDA, RELATORIOS], [], [], [], CONTA);
}

export default function ModulosScreen() {
  const { theme } = useTheme();
  const { profile: userProfile } = useAuth();
  const { mode: ownerMode } = useOwnerExperience();
  const { context: subscriptionContext, hasFeature } = useSubscription();
  const bottomPadding = useBottomTabPadding();
  const [query, setQuery] = useState('');
  const access = resolveMobileOrganizationAccess(userProfile, subscriptionContext);
  const organizationId = access.organizationId;
  const { badgeCount } = useNotifications();
  const navInput = useNavTabsInput();
  // O que já está na barra não se repete aqui.
  const inBar = (navInput ? getNavTabs(navInput) : []).map(tab => tab.route).join('|');
  const sections = useMemo(() => sectionsForRole(userProfile?.role, userProfile?.permissions, ownerMode)
    .map(section => ({
      ...section,
      items: section.items.filter(item => {
        if (inBar.split('|').includes(item.route)) return false;
        if (item.route === '/(panel)/admin/relatorios' && ['agent', 'supervisor'].includes(userProfile?.role ?? '')) {
          return ['reports_basic', 'reports_advanced', 'reports_institutional'].some(hasFeature);
        }
        if (item.requiresOrganization && !organizationId) return false;
        if (!item.feature || !subscriptionContext?.features) return true;
        if (!(item.feature in subscriptionContext.features)) return true;
        return hasFeature(item.feature);
      }),
    }))
    .filter(section => section.items.length > 0), [hasFeature, organizationId, subscriptionContext?.features, userProfile?.permissions, userProfile?.role, ownerMode, inBar]);
  // Selo de pendência na linha "Qualidade (QE)" quando ela está aqui (e não na barra): mesmo RPC da barra.
  const qeInMore = sections.some(section => section.items.some(entry => entry.route === QE.route));
  const [qeCount, setQeCount] = useState(0);
  useEffect(() => {
    if (!qeInMore) return;
    let active = true;
    Promise.resolve(supabase.rpc('qe_fila'))
      .then(({ data, error }) => { if (active && !error && Array.isArray(data)) setQeCount(data.length); })
      .catch(() => null);
    return () => { active = false; };
  }, [qeInMore]);
  const moduleCount = sections.reduce((total, section) => total + section.items.length, 0);
  const organizationName = resolveInstitutionalIdentity(subscriptionContext)?.organizationName || userProfile?.municipio || null;
  const normalizedQuery = query.trim().toLocaleLowerCase('pt-BR');
  const visibleSections = useMemo(() => {
    if (!normalizedQuery) return sections;
    return sections
      .map(section => ({
        ...section,
        items: section.items.filter(item => `${item.title} ${item.description}`.toLocaleLowerCase('pt-BR').includes(normalizedQuery)),
      }))
      .filter(section => section.items.length > 0);
  }, [normalizedQuery, sections]);

  const roleLabel = isInternalMobileRole(userProfile?.role)
      ? 'Acompanhamento interno TCS'
      : userProfile?.role === 'master_admin'
      ? 'Acompanhamento da operação'
      : userProfile?.role === 'admin'
        ? 'Administração municipal'
        : userProfile?.role === 'supervisor'
          ? 'Supervisão de campo'
          : organizationId ? 'Operação de campo' : 'Conta profissional individual';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: bottomPadding + Spacing[4] }]}
        keyboardShouldPersistTaps="handled"
      >
        <LargeTitle title="Mais" subtitle={`${roleLabel} · ${moduleCount} ${moduleCount === 1 ? 'módulo' : 'módulos'}`} />

        <View style={[styles.search, { backgroundColor: theme.sunken }]}>
          <Feather name="search" size={18} color={theme.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Buscar"
            placeholderTextColor={theme.textSecondary}
            style={[styles.searchInput, { color: theme.text }]}
            accessibilityLabel="Buscar módulo"
            autoCorrect={false}
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="Limpar busca" hitSlop={HitSlop}>
              <Feather name="x-circle" size={18} color={theme.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        {userProfile && !normalizedQuery ? (
          <InsetGroup>
            {/* Cartão do perfil: nome em negrito, como na prancha (o InsetRow não tem título em destaque). */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={[userProfile.name || 'Meu perfil', roleLabel, organizationName].filter(Boolean).join(', ')}
              accessibilityHint="Abre o seu perfil"
              onPress={() => router.push('/(panel)/perfil' as any)}
              style={({ pressed }) => [styles.profileRow, pressed && { backgroundColor: theme.sunken }]}
            >
              <View style={[styles.avatar, { backgroundColor: tcTile.indigo }]}>
                <Text style={styles.avatarText} maxFontSizeMultiplier={1.2}>{iniciais(userProfile.name)}</Text>
              </View>
              <View style={styles.profileCopy}>
                <Text style={[styles.profileName, { color: theme.text }]} numberOfLines={2}>{userProfile.name || 'Meu perfil'}</Text>
                <Text style={[TextStyles.subhead, { color: theme.textSecondary }]} numberOfLines={3}>
                  {[roleLabel, organizationName].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <Feather name="chevron-right" size={20} color={theme.textTertiary} />
            </Pressable>
          </InsetGroup>
        ) : null}

        {userProfile?.role === 'admin' ? (
          <View style={styles.banner}>
            <StateBanner
              variant="info"
              title="Administração no painel web"
              description="Ativação de módulos, permissões, contratações e configurações não são feitas pelo aplicativo."
            />
          </View>
        ) : null}
        {access.requiresOrganizationLink ? (
          <View style={styles.banner}>
            <StateBanner
              variant="warning"
              title="Vínculo com organização pendente"
              description="Peça ao responsável para vincular sua conta pelo painel web. Avisos e módulos municipais ficam indisponíveis até a confirmação."
            />
          </View>
        ) : null}
        {visibleSections.length ? visibleSections.map(section => (
          <InsetGroup key={section.key} header={`${section.title} · ${section.items.length}`} footer={normalizedQuery ? undefined : SECTION_FOOTER[section.key]} separatorInset={58}>
            {section.items.map(entry => {
              const pending = entry.title === 'Avisos' ? badgeCount : entry.route === QE.route ? qeCount : 0;
              return (
                <InsetRow
                  key={entry.route}
                  title={entry.title}
                  // Linha de uma linha só, como na prancha; a descrição serve à busca e ao leitor de tela.
                  accessibilityHint={entry.description}
                  leading={<IconTile icon={entry.icon} color={entry.color} />}
                  trailing={entry.route === NOVA.route ? (
                    <View style={[styles.pill, { backgroundColor: theme.primarySubtle }]}>
                      <Text style={[styles.pillText, { color: theme.primaryText }]}>Principal</Text>
                    </View>
                  ) : pending > 0 ? (
                    <View style={[styles.countBadge, { backgroundColor: theme.error }]} accessibilityLabel={`${pending} pendentes`}>
                      <Text style={[styles.countText, { color: theme.onError }]} maxFontSizeMultiplier={1.2}>{badgeText(pending)}</Text>
                    </View>
                  ) : undefined}
                  onPress={() => router.push(entry.route as any)}
                />
              );
            })}
          </InsetGroup>
        )) : (
          <View style={styles.banner}>
            <StateBanner
              title="Nada encontrado"
              description={`Nada com “${query.trim()}” para este perfil.`}
              variant="info"
              actionLabel="Limpar busca"
              onAction={() => setQuery('')}
            />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { gap: Spacing[5] },
  pill: { borderRadius: 999, paddingHorizontal: 10, minHeight: 24, justifyContent: 'center' },
  pillText: { ...TextStyles.footnote, fontWeight: '600' },
  avatar: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', marginVertical: 4 },
  avatarText: { ...TextStyles.title2, fontWeight: '600', color: '#FFFFFF' },
  profileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: 80 },
  profileCopy: { flex: 1, gap: 2 },
  profileName: { ...TextStyles.title3, fontWeight: '600' },
  countBadge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  countText: { ...TextStyles.footnote, fontWeight: '600' },
  search: { minHeight: 36, marginHorizontal: 16, borderRadius: SpacingAlias.radiusMd, paddingHorizontal: Spacing[3], flexDirection: 'row', alignItems: 'center', gap: Spacing[2] },
  searchInput: { flex: 1, fontSize: FontSize.md, paddingVertical: Spacing[2] },
  banner: { marginHorizontal: 16 },
});
