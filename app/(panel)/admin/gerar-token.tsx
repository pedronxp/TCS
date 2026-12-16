import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, Pressable, Platform,
  ActivityIndicator, Alert, Modal, Share, TextInput
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTheme } from '../../../context/ThemeContext';
import { useAuth } from '../../../context/AuthContext';
import { supabase } from '../../../utils/supabase';
import { logger } from '../../../utils/logger';
import { registrarAuditoria } from '../../../utils/auditLogger';
import { notificarMasterTokenGerado, notificarMasterSolicitaTokens } from '../../../services/NotificationService';
import { Button, FormField, IconTile, InsetGroup, InsetRow, Segmented, Switch } from '../../../components/ui';
import { HitSlop } from '../../../constants/Spacing';
import { TabularNums, TextStyles } from '../../../constants/Typography';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';

const ROLES_LIST = [
  { key: 'agent', label: 'Agente', desc: 'Faz vistorias em campo', icon: 'clipboard' as const },
  { key: 'supervisor', label: 'Supervisor', desc: 'Gerencia equipe e atribuições', icon: 'users' as const },
  { key: 'admin', label: 'Administrador', desc: 'Acesso total ao município', icon: 'shield' as const },
];

const DURACOES = [
  { key: '24', label: '24h', horas: 24 },
  { key: '48', label: '48h', horas: 48 },
  { key: '168', label: '7 dias', horas: 168 },
  { key: '720', label: '30 dias', horas: 720 },
  { key: 'custom', label: 'Personalizado', horas: 0 },
];

function formatarExpiracao(horas: number): string {
  const expira = new Date(Date.now() + horas * 3600000);
  return expira.toLocaleString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

export default function GerarTokenScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { profile } = useAuth();
  const isMasterAdmin = profile?.role === 'master_admin';
  const [role, setRole] = useState('agent');
  const [municipio, setMunicipio] = useState(isMasterAdmin ? '' : (profile?.municipio || ''));
  const [municipioSearch, setMunicipioSearch] = useState('');
  const [duracao, setDuracao] = useState('48');
  const [gerando, setGerando] = useState(false);
  const [tokenGerado, setTokenGerado] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [usadoMes, setUsadoMes] = useState(0);
  const [limiteTotal, setLimiteTotal] = useState(20);
  const [municipios, setMunicipios] = useState<string[]>([]);
  const [loadingMunicipios, setLoadingMunicipios] = useState(false);
  const [solicitando, setSolicitando] = useState(false);
  const [solicitacaoEnviada, setSolicitacaoEnviada] = useState(false);
  // Data/hora customizada (formato dd/mm/aaaa e hh:mm)
  const hoje = new Date();
  const [customData, setCustomData] = useState(
    `${String(hoje.getDate()).padStart(2,'0')}/${String(hoje.getMonth()+1).padStart(2,'0')}/${hoje.getFullYear()}`
  );
  const [customHora, setCustomHora] = useState('23:59');
  const [customErro, setCustomErro] = useState<string | null>(null);

  useEffect(() => {
    if (!isMasterAdmin) return;
    setLoadingMunicipios(true);
    supabase.from('municipios').select('nome').order('nome').then(({ data }) => {
      setMunicipios((data ?? []).map((m: { nome: string }) => m.nome));
      setLoadingMunicipios(false);
    });
  }, [isMasterAdmin]);

  useEffect(() => {
    if (!profile?.uid || isMasterAdmin) return;
    // Carregar limite do usuário e uso no mês atual
    const inicioMes = new Date();
    inicioMes.setDate(1); inicioMes.setHours(0, 0, 0, 0);
    Promise.all([
      supabase.from('invite_tokens').select('*', { count: 'exact', head: true })
        .eq('criadoPor', profile.uid)
        .gte('criadoEm', inicioMes.toISOString()),
    ]).then(([countRes]) => {
      if (typeof profile.tokenLimit === 'number') setLimiteTotal(profile.tokenLimit);
      if (typeof countRes.count === 'number') setUsadoMes(countRes.count);
    }).catch(() => {});
  }, [profile?.uid, profile?.tokenLimit, isMasterAdmin]);

  const roles = ROLES_LIST;

  // Para duração customizada, calcula horas até a data/hora informada
  const calcularHorasCustom = (): number | null => {
    try {
      const [dia, mes, ano] = customData.split('/').map(Number);
      const [hora, min] = customHora.split(':').map(Number);
      if ([dia, mes, ano, hora, min].some(isNaN)) return null;
      const alvo = new Date(ano, mes - 1, dia, hora, min, 0);
      const diff = (alvo.getTime() - Date.now()) / 3600000;
      return diff > 0 ? diff : null;
    } catch { return null; }
  };

  const horasSelecionadas = duracao === 'custom'
    ? (calcularHorasCustom() ?? 48)
    : (DURACOES.find(d => d.key === duracao)?.horas ?? 48);
  const labelDuracao = duracao === 'custom'
    ? `até ${customData} ${customHora}`
    : (DURACOES.find(d => d.key === duracao)?.label ?? '48h');

  const gerarToken = async () => {
    if (!municipio) {
      Alert.alert('Município obrigatório', 'Selecione para qual município este token é válido.');
      return;
    }
    if (duracao === 'custom') {
      const horas = calcularHorasCustom();
      if (!horas) {
        setCustomErro('Data/hora inválida ou já passou. Informe uma data futura.');
        return;
      }
      setCustomErro(null);
    }
    if (!isMasterAdmin && usadoMes >= limiteTotal) {
      Alert.alert(
        'Limite mensal atingido',
        `Você já usou ${usadoMes} de ${limiteTotal} convites este mês. Solicite ao Master Admin para aumentar seu limite.`,
      );
      return;
    }
    setGerando(true);
    try {
      const { data, error } = await supabase.rpc('create_legacy_invite_token', {
        p_role: role,
        p_municipio: municipio || profile?.municipio || '',
        p_expires_in_hours: Math.round(horasSelecionadas),
      });
      if (error) throw error;
      const codigo = (data as { codigo?: string } | null)?.codigo;
      if (!codigo) throw new Error('Resposta inválida ao gerar token.');

      registrarAuditoria({
        acao: 'token_gerado',
        adminUid: profile?.uid ?? '',
        adminNome: profile?.name ?? '',
        municipio: municipio || profile?.municipio || '',
        organizationId: profile?.organizationId ?? null,
        alvoId: codigo,
        detalhes: { role, duracao: labelDuracao },
      });

      setTokenGerado(codigo);
      setShowModal(true);
      setUsadoMes(prev => prev + 1);
      // Notificar master_admins sobre o token gerado (fire-and-forget)
      if (!isMasterAdmin) {
        notificarMasterTokenGerado(codigo).catch(() => null);
      }
    } catch (e) {
      Alert.alert('Erro', 'Não foi possível gerar o token. Tente novamente.');
      logger.error('token', 'Erro gerar token', { erro: String(e) });
    } finally {
      setGerando(false);
    }
  };

  const copiar = async () => {
    if (!tokenGerado) return;
    await Clipboard.setStringAsync(tokenGerado);
    Alert.alert('Copiado!', 'Código copiado para a área de transferência.');
  };

  const compartilhar = async () => {
    if (!tokenGerado) return;
    const roleLabel = roles.find(r => r.key === role)?.label || role;
    await Share.share({
      message: `Convite de Acesso — TCS Relatório de Risco\n\nVocê foi convidado para integrar a equipe de vistoria técnica.\n\nCódigo de acesso: ${tokenGerado}\nPerfil: ${roleLabel}\nMunicípio: ${municipio}\nValidade: ${labelDuracao} (expira em ${formatarExpiracao(horasSelecionadas)})\n\nBaixe o app TCS - Relatório de Risco e use este código na tela de validação de token para criar sua conta.`,
    });
  };

  const solicitarAumento = async () => {
    if (solicitando || solicitacaoEnviada) return;
    setSolicitando(true);
    try {
      await notificarMasterSolicitaTokens();
      setSolicitacaoEnviada(true);
      Alert.alert('Solicitação enviada', 'O Master Admin foi notificado sobre sua solicitação de aumento de limite.');
    } catch {
      Alert.alert('Erro', 'Não foi possível enviar a solicitação. Tente novamente.');
    } finally {
      setSolicitando(false);
    }
  };

  const selectedRole = roles.find(r => r.key === role);
  const limiteAtingido = usadoMes >= limiteTotal;
  const pertoDoLimite = usadoMes >= limiteTotal * 0.8;
  const corQuota = limiteAtingido ? theme.error : pertoDoLimite ? theme.warning : theme.primary;

  const marcaSelecao = (selecionado: boolean) => (
    selecionado ? <Feather name="check" size={20} color={theme.primary} /> : null
  );
  const mesAtual = new Date().toLocaleDateString('pt-BR', { month: 'long' });
  const cidadeCurta = municipio ? municipio.replace(/\s*\([A-Z]{2}\)$/, '') : '';
  const expiraTexto = formatarExpiracao(horasSelecionadas).replace(', ', ' às ');
  const resumo = municipio
    ? `${selectedRole?.label} · ${cidadeCurta} · expira em ${expiraTexto} e só pode ser usado uma vez.`
    : 'Escolha o município para ver o resumo do convite.';

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.barra, { paddingTop: insets.top }]}>
        <Pressable onPress={() => router.back()} hitSlop={HitSlop} style={styles.barraBotao} accessibilityRole="button" accessibilityLabel="Cancelar e voltar">
          <Text style={[TextStyles.body, { color: theme.primaryText }]}>Cancelar</Text>
        </Pressable>
        <Text accessibilityRole="header" style={[TextStyles.headline, styles.barraTitulo, { color: theme.text, top: insets.top }]} pointerEvents="none">Novo convite</Text>
      </View>

      <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]} keyboardShouldPersistTaps="handled">
        {/* Cota do mês, só para admin (não master). */}
        {!isMasterAdmin && (
          <InsetGroup
            footer={pertoDoLimite
              ? (limiteAtingido ? 'Nenhum convite disponível neste mês.' : 'Você está perto do limite mensal de convites.')
              : undefined}
          >
            <View style={styles.quotaRow} accessible accessibilityLabel={`Convites em ${mesAtual}: ${usadoMes} de ${limiteTotal}`}>
              <View style={styles.quotaTopo}>
                <Text style={[TextStyles.body, { color: limiteAtingido ? theme.errorText : theme.text }]}>
                  {limiteAtingido ? 'Limite mensal atingido' : `Convites em ${mesAtual}`}
                </Text>
                <Text style={[TextStyles.body, TabularNums, { color: theme.textSecondary }]}>{`${usadoMes} de ${limiteTotal}`}</Text>
              </View>
              <View style={[styles.quotaProgressBg, { backgroundColor: theme.sunken }]}>
                <View style={[styles.quotaProgressFill, { width: `${Math.min((usadoMes / limiteTotal) * 100, 100)}%`, backgroundColor: corQuota }]} />
              </View>
            </View>
            {pertoDoLimite && (
              <InsetRow
                title={solicitacaoEnviada ? 'Solicitação enviada' : 'Solicitar aumento'}
                tone="action"
                chevron={false}
                onPress={solicitarAumento}
                disabled={solicitando || solicitacaoEnviada}
                trailing={solicitando ? <ActivityIndicator size="small" color={theme.primary} /> : solicitacaoEnviada ? <Feather name="check" size={18} color={theme.primary} /> : undefined}
              />
            )}
          </InsetGroup>
        )}

        <InsetGroup header="Perfil de acesso" footer="Escolha o que esta pessoa poderá fazer no TCS.">
          {roles.map(r => (
            <InsetRow
              key={r.key}
              title={r.label}
              subtitle={r.desc}
              trailing={marcaSelecao(role === r.key)}
              chevron={false}
              accessibilityHint={role === r.key ? 'Selecionado' : undefined}
              onPress={() => setRole(r.key)}
            />
          ))}
        </InsetGroup>

        {isMasterAdmin ? (
          <View style={styles.padded}>
            <Text accessibilityRole="header" style={[styles.groupHeader, { color: theme.textSecondary }]}>Território</Text>
            {loadingMunicipios ? (
              <ActivityIndicator color={theme.primary} />
            ) : (
              <View style={styles.territorio}>
                <View style={[styles.searchBox, { backgroundColor: theme.sunken }]}>
                  <Feather name="search" size={17} color={theme.textSecondary} />
                  <TextInput
                    style={[TextStyles.body, styles.searchInput, { color: theme.text }]}
                    placeholder={municipio || 'Buscar município'}
                    placeholderTextColor={municipio ? theme.primaryText : theme.textSecondary}
                    value={municipioSearch}
                    onChangeText={setMunicipioSearch}
                    autoCorrect={false}
                    accessibilityLabel="Buscar município"
                  />
                  {municipioSearch.length > 0 && (
                    <Pressable style={styles.clearBtn} onPress={() => setMunicipioSearch('')} hitSlop={HitSlop} accessibilityRole="button" accessibilityLabel="Limpar busca">
                      <Feather name="x-circle" size={17} color={theme.textSecondary} />
                    </Pressable>
                  )}
                </View>
                <View style={[styles.municipioLista, { backgroundColor: theme.surface }]}>
                  {municipios
                    .filter(m => m.toLowerCase().includes(municipioSearch.toLowerCase()))
                    .slice(0, 8)
                    .map((m, i) => (
                      <React.Fragment key={m}>
                        {i > 0 ? <View style={[styles.sep, { backgroundColor: theme.divider }]} /> : null}
                        <InsetRow
                          title={m}
                          trailing={marcaSelecao(municipio === m)}
                          chevron={false}
                          accessibilityHint={municipio === m ? 'Selecionado' : undefined}
                          onPress={() => { setMunicipio(m); setMunicipioSearch(''); }}
                        />
                      </React.Fragment>
                    ))}
                </View>
              </View>
            )}
            <Text style={[styles.groupFooter, { color: municipio ? theme.textSecondary : theme.warningText }]}>
              {municipio ? 'O convite funciona somente no município selecionado.' : 'Escolha um município: é obrigatório para gerar o convite.'}
            </Text>
          </View>
        ) : (
          <InsetGroup header="Território" footer="O convite funciona somente no seu município.">
            <InsetRow
              title="Município"
              value={municipio || 'Nenhum definido'}
              trailing={<Feather name="lock" size={15} color={theme.textSecondary} />}
              chevron={false}
            />
          </InsetGroup>
        )}

        <View style={styles.validade}>
          <View style={styles.padded}>
            <Text accessibilityRole="header" style={[styles.groupHeader, { color: theme.textSecondary }]}>Validade</Text>
            <Segmented
              accessibilityLabel="Validade do convite"
              options={DURACOES.filter(d => d.key !== 'custom').map(d => ({ value: d.key, label: d.label }))}
              value={duracao === 'custom' ? '' : duracao}
              onChange={setDuracao}
            />
          </View>
          <InsetGroup footer={duracao === 'custom' ? undefined : resumo}>
            <InsetRow
              title="Data personalizada"
              chevron={false}
              trailing={(
                <Switch
                  value={duracao === 'custom'}
                  onValueChange={v => setDuracao(v ? 'custom' : '48')}
                  accessibilityLabel="Data personalizada"
                />
              )}
            />
            {duracao === 'custom' ? (
              <FormField
                variant="settings"
                label="Data"
                value={customData}
                onChangeText={t => {
                  // Formata automaticamente dd/mm/aaaa
                  const digits = t.replace(/\D/g, '').substring(0, 8);
                  let formatted = digits;
                  if (digits.length > 2) formatted = digits.slice(0,2) + '/' + digits.slice(2);
                  if (digits.length > 4) formatted = digits.slice(0,2) + '/' + digits.slice(2,4) + '/' + digits.slice(4);
                  setCustomData(formatted);
                  setCustomErro(null);
                }}
                keyboardType="numeric"
                placeholder="dd/mm/aaaa"
                maxLength={10}
              />
            ) : null}
            {duracao === 'custom' ? (
              <FormField
                variant="settings"
                label="Hora"
                value={customHora}
                onChangeText={t => {
                  const digits = t.replace(/\D/g, '').substring(0, 4);
                  let formatted = digits;
                  if (digits.length > 2) formatted = digits.slice(0,2) + ':' + digits.slice(2);
                  setCustomHora(formatted);
                  setCustomErro(null);
                }}
                keyboardType="numeric"
                placeholder="hh:mm"
                maxLength={5}
              />
            ) : null}
          </InsetGroup>
          {duracao === 'custom' ? (
            <Text style={[styles.groupFooter, styles.padded, { color: customErro ? theme.errorText : theme.textSecondary }]}>
              {customErro ?? resumo}
            </Text>
          ) : null}
        </View>

        <View style={styles.padded}>
          <Button
            label={gerando ? 'Gerando…' : 'Gerar convite'}
            variant="primary"
            size="lg"
            onPress={gerarToken}
            loading={gerando}
            disabled={gerando || !municipio}
            iconLeft={!gerando ? <Feather name="grid" size={20} color={theme.onPrimary} /> : undefined}
          />
        </View>
      </ScrollView>

      {/* Modal: Token gerado */}
      <Modal visible={showModal} animationType="fade" transparent>
        <View style={[styles.modalOverlay, { backgroundColor: theme.overlay }]}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface }]}>
            <IconTile icon="check" color="green" size={64} style={styles.modalIcon} />
            <Text accessibilityRole="header" style={[styles.modalTitle, { color: theme.text }]}>Convite pronto</Text>
            <Text style={[styles.modalDesc, { color: theme.textSecondary }]}>
              Compartilhe este código com o novo usuário.
            </Text>
            <TouchableOpacity
              style={[styles.tokenDisplay, { backgroundColor: theme.background, borderColor: theme.border }]}
              onPress={copiar}
              accessibilityRole="button"
              accessibilityLabel={`Copiar código ${tokenGerado}`}
            >
              <Text style={[styles.tokenCode, TabularNums, { color: theme.text }]}>{tokenGerado}</Text>
              <Feather name="copy" size={18} color={theme.primary} />
            </TouchableOpacity>
            <Text style={[styles.tokenInfo, { color: theme.textSecondary }]}>
              {selectedRole?.label} · {municipio} · Válido por {labelDuracao}
            </Text>
            <Text style={[styles.tokenExpira, { color: theme.textSecondary }]}>
              Expira em: {formatarExpiracao(horasSelecionadas)}
            </Text>
            <View style={styles.modalActions}>
              <Button
                label="Compartilhar"
                onPress={compartilhar}
                variant="primary"
                iconLeft={<Feather name="share-2" size={18} color={theme.onPrimary} />}
                style={{ marginBottom: 12 }}
              />
              <Button
                label="Fechar"
                onPress={() => { setShowModal(false); router.back(); }}
                variant="ghost"
              />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: { paddingTop: 8, paddingBottom: 60, gap: 22 },
  barra: { minHeight: 44, justifyContent: 'center' },
  barraBotao: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, alignSelf: 'flex-start' },
  barraTitulo: { position: 'absolute', left: 100, right: 100, height: 44, lineHeight: 44, textAlign: 'center' },
  quotaTopo: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  municipioLista: { borderRadius: 12, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 16 },
  padded: { marginHorizontal: 16 },
  groupHeader: { ...TextStyles.footnote, textTransform: 'uppercase', marginLeft: 16, marginBottom: 6 },
  groupFooter: { ...TextStyles.footnote, marginHorizontal: 16, marginTop: 6 },
  quotaRow: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  quotaTitle: { ...TextStyles.subhead },
  quotaProgressBg: { height: 6, borderRadius: 3, overflow: 'hidden' },
  quotaProgressFill: { height: 6, borderRadius: 3 },
  territorio: { gap: 12 },
  validade: { gap: 8 },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center', alignItems: 'center', padding: 24,
  },
  modalCard: {
    borderRadius: 24, padding: 32, alignItems: 'center', width: '100%',
  },
  modalIcon: { marginBottom: 20 },
  modalTitle: { ...TextStyles.title2, marginBottom: 8 },
  modalDesc: { ...TextStyles.subhead, textAlign: 'center', marginBottom: 24 },
  tokenDisplay: {
    flexDirection: 'row', alignItems: 'center', gap: 16,
    borderRadius: 12, borderWidth: 1, paddingHorizontal: 24, paddingVertical: 20,
    marginBottom: 12, width: '100%', justifyContent: 'center',
  },
  tokenCode: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }), fontSize: 22, fontWeight: '700', letterSpacing: 3 },
  tokenInfo: { ...TextStyles.footnote, marginBottom: 4, textAlign: 'center' },
  tokenExpira: { ...TextStyles.footnote, marginBottom: 28, textAlign: 'center' },
  modalActions: { width: '100%' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingLeft: 10, minHeight: 36 },
  searchInput: { flex: 1, paddingVertical: 7 },
  clearBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
});
