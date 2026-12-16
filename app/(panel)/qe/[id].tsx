import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { getSignedUrl } from '../../../services/StorageService';
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { supabase } from '../../../utils/supabase';
import { useBottomTabPadding } from '../../../utils/useBottomTabPadding';
import { AppHeader, Badge, ErrorState, FormField, LoadingState, OptionSheet, Segmented, StateBanner } from '../../../components/ui';
import { Spacing } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';
import { Button } from '../../../components/ui/Button';
import { InsetGroup, InsetRow } from '../../../components/ui/InsetGroup';
import { RiskBadge, type RiskCode } from '../../../components/ui/RiskBadge';
import { formatarPontuacaoRisco, parseCalculoRiscoSnapshot, riscoParaRevisao } from '../../../utils/riscoUtils';
import { vistoriaClassificadaPeloVistoriador } from '../../../utils/formulariosAssets';

const CHECKLIST_PADRAO = [
  'Fotos legíveis e suficientes',
  'Campos preenchidos de forma coerente',
  'Endereço/localização corretos',
  'Classificação de risco condizente com as respostas',
  'Ciência coletada do responsável',
];

const NOTAS_LABELS = [
  '0 — Falhas graves',
  '1 — Muito fraca',
  '2 — Fraca',
  '3 — Insuficiente',
  '4 — Regular, precisa melhorar',
  '5 — Razoável',
  '6 — Acima da média',
  '7 — Boa, com ressalvas',
  '8 — Boa',
  '9 — Muito boa',
  '10 — Excelente',
];

// Inclui os valores legados do banco (baixo = r1, medio = r2, alto = r3).

interface VistoriaDetalhe {
  id: string;
  agenteNome: string | null;
  endereco: string | null;
  nivelRisco: string | null;
  formularioId?: string | null;
  calculoRisco?: unknown;
  pontuacaoTotal: number | null;
  dataVistoria: string | null;
  fotosUrls: string[] | null;
  fotosIndisponiveis?: boolean;
  respostasJson: any;
}

interface Revisao {
  id: string;
  vistoria_id: string;
  ciclo: number;
  status: string;
}

export default function QeRevisarScreen() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = useBottomTabPadding();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [revisao, setRevisao] = useState<Revisao | null>(null);
  const [vistoria, setVistoria] = useState<VistoriaDetalhe | null>(null);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [checklist, setChecklist] = useState<boolean[]>(CHECKLIST_PADRAO.map(() => false));
  const [nota, setNota] = useState<number>(7);
  const [parecer, setParecer] = useState('');
  const [salvando, setSalvando] = useState<'aprovar' | 'devolver' | null>(null);
  const submitting = useRef(false);
  const [notaSheetVisible, setNotaSheetVisible] = useState(false);
  const [abaEscolhida, setAba] = useState<'respostas' | 'fotos' | 'conferencia' | null>(null);

  const carregar = useCallback(async () => {
    setLoading(true);
    setErro(null);
    if (!id || Array.isArray(id)) {
      setErro('Identificador da revisão não informado. Volte para a fila de qualidade.');
      setLoading(false);
      return;
    }
    try {
      const { data: rev, error: revErr } = await supabase
        .from('revisoes_qe')
        .select('id, vistoria_id, ciclo, status')
        .eq('id', id)
        .single();
      if (revErr) throw revErr;

      const { data: v, error: vErr } = await supabase
        .from('vistorias')
        .select('id, "agenteNome", endereco, "nivelRisco", "pontuacaoTotal", "dataVistoria", "fotoUrl", "fotosUrls", "respostasJson", "formularioId", "calculoRisco"')
        .eq('id', rev.vistoria_id)
        .single();
      if (vErr) throw vErr;

      setRevisao(rev as Revisao);
      const paths = [...new Set<string>([v.fotoUrl, ...(Array.isArray(v.fotosUrls) ? v.fotosUrls : [])]
        .filter((value): value is string => typeof value === 'string' && Boolean(value.trim())))];
      const resolved = await Promise.all(paths.map(path => getSignedUrl(path).catch(() => null)));
      setVistoria({ ...v, fotosUrls: resolved.filter((url): url is string => Boolean(url)), fotosIndisponiveis: resolved.some(url => !url) } as VistoriaDetalhe);
    } catch {
      setErro('Não foi possível carregar a vistoria para revisão.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void carregar(); }, [carregar]);

  const finalizar = async (aprovado: boolean) => {
    if (!revisao || revisao.status !== 'pendente' || submitting.current) return;
    if (!aprovado && parecer.trim().length < 5) {
      setAba('conferencia');
      Alert.alert('Parecer obrigatório', 'Ao devolver, descreva o que precisa ser corrigido.');
      return;
    }
    submitting.current = true;
    setSalvando(aprovado ? 'aprovar' : 'devolver');
    try {
      const { error } = await supabase.rpc('qe_revisar', {
        p_revisao_id: revisao.id,
        p_nota: nota,
        p_checklist: CHECKLIST_PADRAO.map((item, i) => ({ item, ok: checklist[i] })),
        p_parecer: parecer.trim() || null,
        p_aprovado: aprovado,
      });
      if (error) throw error;
      setRevisao({ ...revisao, status: aprovado ? 'aprovada' : 'devolvida' });
      router.replace('/(panel)/qe');
      Alert.alert(
        aprovado ? 'Vistoria aprovada' : 'Vistoria devolvida',
        aprovado ? 'A vistoria foi aprovada na revisão de qualidade.' : 'O agente será notificado com o parecer. O reenvio para nova revisão ainda não está disponível no aplicativo; combine a correção com o agente.',
      );
    } catch (e: any) {
      Alert.alert('Erro', e?.message || 'Não foi possível registrar a revisão.');
    } finally {
      submitting.current = false;
      setSalvando(null);
    }
  };

  if (loading || erro || !revisao || !vistoria) return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={{ paddingTop: insets.top }}><AppHeader title="Revisar vistoria" onBack={() => router.replace('/(panel)/qe')} /></View>
      {loading
        ? <LoadingState message="Abrindo revisão..." />
        : <ErrorState message={erro ?? 'Revisão não encontrada.'} onRetry={() => void carregar()} />}
    </View>
  );

  const itensResposta = (parseCalculoRiscoSnapshot(vistoria.calculoRisco)?.itens ?? []).filter(item => item.pergunta && item.resposta);
  const aba = abaEscolhida ?? (itensResposta.length > 0 ? 'respostas' : 'fotos');
  const marcados = checklist.filter(Boolean).length;
  const tudoOk = checklist.every(Boolean);
  const risco = riscoParaRevisao({
    formularioId: vistoria.formularioId,
    pontuacao: vistoria.pontuacaoTotal,
    nivelRisco: vistoria.nivelRisco,
    calculoRisco: vistoria.calculoRisco,
  });

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <AppHeader
        title="Revisão"
        subtitle={`Ciclo ${revisao.ciclo}`}
        backLabel="Fila"
        onBack={() => router.replace('/(panel)/qe')}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 56 }}
      />

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 16 }]}>
        {revisao.status !== 'pendente' && <View style={styles.bloco}><StateBanner variant="info" title="Revisão encerrada" description={revisao.status === 'aprovada' ? 'Esta vistoria já foi aprovada. Volte à fila para revisar outra vistoria.' : 'Esta vistoria já foi devolvida para correção.'} /></View>}
        <View style={styles.resumo}>
          {risco.code ? <RiskBadge code={risco.code.toUpperCase() as RiskCode} size={56} /> : null}
          <View style={{ flex: 1 }}>
            <Text style={[TextStyles.subhead, { color: theme.textSecondary }]}>{risco.label}</Text>
            <Text style={[TextStyles.title3, { color: theme.text }]} numberOfLines={3}>{vistoria.endereco ?? 'Endereço não informado'}</Text>
          </View>
        </View>

        <InsetGroup>
          <InsetRow title="Agente" value={vistoria.agenteNome ?? 'Agente'} />
          {vistoria.dataVistoria ? <InsetRow title="Data da vistoria" value={new Date(vistoria.dataVistoria).toLocaleDateString('pt-BR')} /> : null}
          {vistoriaClassificadaPeloVistoriador(vistoria.formularioId, vistoria.calculoRisco)
            ? <InsetRow title="Classificação" value="do vistoriador" />
            : vistoria.pontuacaoTotal != null ? <InsetRow title="Pontuação" value={`${formatarPontuacaoRisco(vistoria.pontuacaoTotal)} pts`} /> : null}
          <InsetRow title="Ciclo" value={revisao.ciclo > 1 ? undefined : String(revisao.ciclo)} trailing={revisao.ciclo > 1 ? <Badge label={`${revisao.ciclo} · reenviada`} variant="warning" size="sm" /> : undefined} />
        </InsetGroup>

        <View style={styles.bloco}>
          <Segmented
            accessibilityLabel="Seção da revisão"
            value={aba}
            onChange={setAba}
            options={[
              ...(itensResposta.length > 0 ? [{ value: 'respostas' as const, label: 'Respostas' }] : []),
              { value: 'fotos' as const, label: 'Fotos' },
              { value: 'conferencia' as const, label: 'Conferência' },
            ]}
          />
        </View>

        {aba === 'respostas' && itensResposta.length > 0 ? (
          <InsetGroup header={`Respostas · ${itensResposta.length}`}>
            {itensResposta.map((item, i) => (
              <View key={i} style={styles.respostaLinha}>
                <Text style={[TextStyles.footnote, { color: theme.textSecondary }]}>{item.pergunta}</Text>
                <Text style={[TextStyles.body, { color: theme.text, fontWeight: '600' }]}>{item.resposta}</Text>
              </View>
            ))}
          </InsetGroup>
        ) : null}

        {aba === 'fotos' ? (
        <InsetGroup header={`Evidências${vistoria.fotosUrls?.length ? ` (${vistoria.fotosUrls.length})` : ''}`}>
          {vistoria.fotosUrls && vistoria.fotosUrls.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.fotosStrip}>
              {vistoria.fotosUrls.map((url, i) => (
                <Image key={i} source={{ uri: url }} style={styles.foto} accessibilityLabel={`Foto ${i + 1} da vistoria`} />
              ))}
            </ScrollView>
          ) : (
            <Text style={[styles.semFotos, { color: theme.textSecondary }]}>{vistoria.fotosIndisponiveis ? 'Há fotos registradas. Não foi possível carregá-las.' : 'Nenhuma foto registrada nesta vistoria.'}</Text>
          )}
          {!vistoria.fotosUrls?.length && vistoria.fotosIndisponiveis
            ? <InsetRow title="Tentar novamente" tone="action" onPress={() => void carregar()} />
            : null}
        </InsetGroup>
        ) : null}

        {aba === 'conferencia' ? (
          <>
        <InsetGroup header="Checklist" separatorInset={48}>
          <InsetRow title="Critérios de conferência" value={`${marcados}/${CHECKLIST_PADRAO.length}`} />
          {CHECKLIST_PADRAO.map((item, i) => (
            <TouchableOpacity
              key={i}
              style={styles.checkItem}
              onPress={() => setChecklist(prev => prev.map((v, j) => (j === i ? !v : v)))}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: checklist[i] }}
              accessibilityLabel={item}
            >
              <Feather name={checklist[i] ? 'check-circle' : 'circle'} size={22} color={checklist[i] ? theme.primary : theme.textTertiary} />
              <Text style={[styles.checkTexto, { color: checklist[i] ? theme.text : theme.textSecondary }]}>{item}</Text>
            </TouchableOpacity>
          ))}
        </InsetGroup>
        <InsetGroup header="Avaliação">
          <InsetRow
            title="Nota de qualidade"
            subtitle={NOTAS_LABELS[nota]}
            chevron
            onPress={() => setNotaSheetVisible(true)}
          />
        </InsetGroup>

        <View style={styles.bloco}>
          <FormField
            label="Parecer técnico (obrigatório ao devolver)"
            value={parecer}
            onChangeText={setParecer}
            placeholder="Escreva o parecer da revisão."
            multiline
            inputStyle={{ minHeight: 90, textAlignVertical: 'top' }}
          />

          {tudoOk ? null : (
            <StateBanner
              variant="warning"
              title="Checklist incompleto"
              description="Itens não marcados sugerem devolução com parecer em vez de aprovação."
            />
          )}

        </View>
          </>
        ) : null}
      </ScrollView>

      {/* Ações fixas no rodapé: o botão principal fica sempre à mão, sem rolar até o fim */}
      <View style={[styles.rodape, { backgroundColor: theme.background, borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, 16) }]}>
        {revisao.status === 'pendente' && !tudoOk ? (
          <Text style={[TextStyles.footnote, { color: theme.warningText, marginBottom: 6 }]}>{`Checklist incompleto: ${marcados} de ${CHECKLIST_PADRAO.length} itens conferidos.`}</Text>
        ) : null}
        <View style={styles.acoesRow}>
          <Button
            label="Devolver"
            variant="tinted"
            size="lg"
            onPress={() => void finalizar(false)}
            disabled={salvando !== null || revisao.status !== 'pendente'}
            iconLeft={salvando === 'devolver'
              ? <ActivityIndicator size="small" color={theme.error} />
              : <Feather name="rotate-ccw" size={16} color={theme.error} />}
            style={{ ...styles.acaoBtn, backgroundColor: theme.errorLight }}
            labelStyle={{ color: theme.errorText }}
          />
          <Button
            label="Aprovar"
            size="lg"
            haptic={false}
            onPress={() => void finalizar(true)}
            disabled={salvando !== null || revisao.status !== 'pendente'}
            iconLeft={salvando === 'aprovar'
              ? <ActivityIndicator size="small" color={theme.onPrimary} />
              : <Feather name="check" size={16} color={theme.onPrimary} />}
            style={styles.acaoBtn}
          />
        </View>
      </View>

      {/* Nota 0–10 como dropdown (muitas opções) */}
      <OptionSheet
        visible={notaSheetVisible}
        title="Nota de qualidade"
        description="Zero é vistoria com falhas graves; dez é impecável."
        options={NOTAS_LABELS.map((texto, valor) => ({
          key: String(valor),
          title: texto,
          selected: nota === valor,
        }))}
        onSelect={key => {
          setNota(Number(key));
          setNotaSheetVisible(false);
        }}
        onDismiss={() => setNotaSheetVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: 16, gap: 20 },
  bloco: { marginHorizontal: 16, gap: 12 },
  respostaLinha: { paddingHorizontal: 16, paddingVertical: 10, gap: 2 },
  resumo: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16 },
  fotosStrip: { gap: 10, padding: 12 },
  foto: { width: 110, height: 84, borderRadius: 12 },
  semFotos: { fontSize: 13, padding: 16 },
  checkItem: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 16, paddingVertical: 12, minHeight: 44 },
  checkbox: { width: 21, height: 21, borderRadius: 6, borderWidth: 1.6, alignItems: 'center', justifyContent: 'center' },
  checkTexto: { flex: 1, fontSize: 15, lineHeight: 20 },
  acoesRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  acaoBtn: { flex: 1 },
  rodape: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
});
