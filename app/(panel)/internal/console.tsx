import React, { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../../context/AuthContext';
import { useTheme } from '../../../context/ThemeContext';
import { AppHeader, Button, ErrorState } from '../../../components/ui';
import { TextStyles } from '../../../constants/Typography';
import { buildOwnerConsoleUrl, classifyOwnerConsoleNavigation, OWNER_CONSOLE_SECTIONS } from '../../../services/OwnerConsoleService';

/** Reuses the complete console with its own login; no native tokens are injected or put in URLs. */
export default function OwnerConsoleScreen() {
  const { profile } = useAuth();
  const { theme } = useTheme();
  const { section = 'home' } = useLocalSearchParams<{ section?: string }>();
  const web = useRef<WebView<object>>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [external, setExternal] = useState<string | null>(null);

  const [revision, setRevision] = useState(0);
  if (section === 'tokens') return <Redirect href="/(panel)/internal/tokens" />;
  if (section === 'staff') return <Redirect href="/(panel)/internal/equipe" />;
  let url: string;
  try { url = buildOwnerConsoleUrl(section); } catch {
    return <ErrorState message="O endereço do console não está configurado corretamente." onRetry={() => router.back()} />;
  }
  if (profile?.role !== 'owner') return <ErrorState message="Acesso exclusivo do proprietário." onRetry={() => router.back()} />;
  const navigate = (target: string) => {
    const kind = classifyOwnerConsoleNavigation(target);
    if (kind === 'external') setExternal(target);
    return kind === 'internal';
  };
  let endereco = url;
  try { const u = new URL(url); endereco = `${u.host}${u.pathname}`; } catch { /* mantém a URL inteira */ }
  const recarregar = () => { setFailed(false); setLoading(true); setRevision(value => value + 1); };
  return <SafeAreaView edges={['top', 'bottom']} style={[styles.screen, { backgroundColor: theme.background }]}>
    <AppHeader
      title={OWNER_CONSOLE_SECTIONS.find(item => item.key === section)?.title ?? 'Console completo'}
      onBack={() => canGoBack ? web.current?.goBack() : router.back()}
      backLabel="Voltar"
      actionIcon="refresh-cw"
      actionLabel="Recarregar console"
      onAction={recarregar}
    />
    <View style={styles.notice}>
      <View style={[styles.endereco, { backgroundColor: theme.sunken }]} accessible accessibilityLabel={`Endereço: ${endereco}`}>
        <Feather name="lock" size={12} color={theme.textSecondary} />
        <Text style={[TextStyles.footnote, TextStyles.mono, { color: theme.textSecondary }]} numberOfLines={1}>{endereco}</Text>
      </View>
      <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>O console mantém seu próprio login e confirmação de segurança. Ao fechar esta tela, a sessão isolada é encerrada.</Text>
    </View>
    {/* Link externo: pergunta antes de sair da sessão isolada. */}
    {external ? <View style={[styles.externo, { backgroundColor: theme.surface }]}>
      <Text accessibilityRole="header" style={[TextStyles.headline, { color: theme.text }]}>Abrir link externo?</Text>
      <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{`${hostDe(external)} abre no navegador, fora da sessão isolada.`}</Text>
      <View style={styles.externoAcoes}>
        <Button variant="secondary" label="Continuar no console" onPress={() => setExternal(null)} style={styles.flex} />
        <Button label="Abrir no navegador" onPress={() => { void Linking.openURL(external); setExternal(null); }} style={styles.flex} />
      </View>
    </View> : null}
    {Platform.OS === 'web' ? <View style={styles.notice}><Button label="Abrir console" onPress={() => { void Linking.openURL(url); }} /></View> : <>
      {loading && !failed && <View style={styles.carregando}><ActivityIndicator accessibilityLabel="Carregando console" color={theme.primary} /><Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>Carregando console…</Text></View>}
      {failed && <View style={styles.falha}>
        <Feather name="wifi-off" size={40} color={theme.textTertiary} />
        <Text accessibilityRole="header" style={[TextStyles.title3, styles.centro, { color: theme.text }]}>Não foi possível carregar o console</Text>
        <Text style={[TextStyles.subhead, styles.centro, { color: theme.textSecondary }]}>Confira a conexão. Os controles nativos continuam disponíveis no aplicativo.</Text>
        <Button label="Tentar novamente" onPress={recarregar} />
        <Button variant="ghost" label="Usar controles nativos" onPress={() => router.back()} />
      </View>}
      {!failed && <WebView<object> key={`${profile.uid}:${section}:${revision}`} ref={web} source={{ uri: url }} style={styles.web}
        incognito sharedCookiesEnabled={false} thirdPartyCookiesEnabled={false} cacheEnabled={false}
        originWhitelist={['https://*', 'about:blank', 'blob:*']} mixedContentMode="never" allowFileAccess={false}
        setSupportMultipleWindows={false} javaScriptCanOpenWindowsAutomatically
        onShouldStartLoadWithRequest={request => navigate(request.url)}
        onOpenWindow={event => { if (classifyOwnerConsoleNavigation(event.nativeEvent.targetUrl) === 'external') setExternal(event.nativeEvent.targetUrl); }}
        onNavigationStateChange={state => setCanGoBack(state.canGoBack)}
        onLoadStart={() => setLoading(true)} onLoadEnd={() => setLoading(false)}
        onError={() => { setFailed(true); setLoading(false); }}
        onHttpError={event => { if (event.nativeEvent.statusCode >= 400) { setFailed(true); setLoading(false); } }}
      />}
    </>}
    <Text style={[TextStyles.footnote, styles.rodape, { color: theme.textSecondary }]}>Sessão isolada · sem cookies compartilhados.</Text>
  </SafeAreaView>;
}
function hostDe(alvo: string) {
  try { return new URL(alvo).hostname; } catch { return alvo; }
}
const styles = StyleSheet.create({ screen: { flex: 1 }, flex: { flex: 1 }, externo: { marginHorizontal: 16, marginBottom: 8, borderRadius: 12, padding: 16, gap: 6 }, externoAcoes: { flexDirection: 'row', gap: 10, marginTop: 6 }, web: { flex: 1 }, notice: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, gap: 8 }, endereco: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 12, minHeight: 32 }, carregando: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12 }, falha: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 32 }, centro: { textAlign: 'center' }, rodape: { textAlign: 'center', paddingVertical: 6 } });
