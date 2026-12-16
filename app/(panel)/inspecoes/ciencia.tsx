import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { WebView } from 'react-native-webview';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../context/AuthContext';
import { useTraining } from '../../../context/TrainingContext';
import { useConnectivity } from '../../../context/ConnectivityContext';
import { useTheme } from '../../../context/ThemeContext';
import { useDocumentTerms } from '../../../context/DocumentTermsContext';
import { MODELO_DESATIVADO } from '../../../utils/documentTerms';
import { SignaturePad } from '../../../components/SignaturePad';
import { isPreliminaryInspectionDocument } from '../../../services/InspectionDocumentPolicy';
import {
  AppHeader,
  Badge,
  Button,
  EmptyState,
  FormField,
  StateBanner,
} from '../../../components/ui';
// Importados direto do arquivo: o teste de teclado substitui o índice do kit por um mock parcial.
import { IconTile } from '../../../components/ui/IconTile';
import { InsetGroup, InsetRow } from '../../../components/ui/InsetGroup';
import { Switch } from '../../../components/ui/Switch';
import { Segmented } from '../../../components/ui/Segmented';
import { Spacing, SpacingAlias } from '../../../constants/Spacing';
import { TextStyles } from '../../../constants/Typography';
import {
  INITIAL_ACKNOWLEDGEMENT_DECLARATION,
  AcknowledgementOutcome,
  LocalAcknowledgementEvent,
  LocalGeneratedDocument,
  SignatureStroke,
} from '../../../types/documentAcknowledgement';
import {
  getAcknowledgementEvent,
  getGeneratedDocument,
  listAcknowledgementEventsForDocument,
  retryAcknowledgementEvent,
} from '../../../utils/documentAcknowledgementDatabase';
import {
  createAcknowledgementEvent,
  hasImportedDocumentAccess,
  appendAcknowledgementCorrection,
  createRemoteAcknowledgementLink,
  fetchRemoteAcknowledgementHistory,
  RemoteAcknowledgementHistoryEvent,
  verifyDocumentIntegrity,
  remoteAcknowledgementUrl,
} from '../../../services/DocumentAcknowledgementService';
import { syncPendentes } from '../../../services/SyncService';
import { canReleaseAcknowledgementEvidence, documentBlockedMessage } from '../../../services/DocumentReleaseWorkflow';
import { encodeDocumentEvidencePath, getSignedUrl } from '../../../services/StorageService';
import {
  buildAcknowledgementReceiptHtml,
  buildCombinedDocumentHtml,
} from '../../../utils/acknowledgementReceiptBuilder';
import { formatarDataHora } from '../../../utils/htmlUtils';
import { safeBack } from '../../../utils/navigationUtils';

const OUTCOME_OPTIONS: Array<{ value: AcknowledgementOutcome; label: string }> = [
  { value: 'acknowledged', label: 'Ciente' },
  { value: 'refused', label: 'Recusa' },
  { value: 'unable_to_sign', label: 'Impossibilidade' },
];

const OUTCOME_LABELS: Record<AcknowledgementOutcome, string> = {
  acknowledged: 'Ciência confirmada',
  refused: 'Recusa registrada',
  unable_to_sign: 'Impossibilidade de assinatura registrada',
};

const DOCUMENT_LABELS: Record<LocalGeneratedDocument['documentType'], string> = {
  report: 'Relatório de risco',
  technical_report: 'Laudo técnico',
  interdiction_term: 'Termo de interdição',
};

const SYNC_ERROR_MESSAGES: Record<string, string> = {
  already_finalized: 'Esta versão já recebeu um resultado no servidor. A tentativa local foi encerrada e não será reenviada.',
  inspection_not_synced: 'A vistoria ainda não foi sincronizada. Conecte-se e sincronize a vistoria antes de registrar a ciência.',
  authorization_denied: 'Sua sessão não tem permissão para concluir esta ciência. Entre novamente ou procure o suporte.',
  document_not_found: 'Não foi possível localizar esta versão do documento. Atualize a tela e tente novamente.',
  invalid_evidence: 'Os dados da ciência precisam ser revisados antes de sincronizar.',
  network_error: 'Não foi possível conectar ao servidor. Tente novamente quando houver conexão.',
};

export default function ElectronicAcknowledgementScreen() {
  const { documentId } = useLocalSearchParams<{ documentId: string }>();
  const { profile } = useAuth();
  const { trainingProfile, isTrainingActive } = useTraining();
  const trainingUid = isTrainingActive ? trainingProfile?.uid : undefined;
  const { isOnlineReal } = useConnectivity();
  const { theme } = useTheme();
  const terms = useDocumentTerms();
  const insets = useSafeAreaInsets();
  const [document, setDocument] = useState<LocalGeneratedDocument | null>(null);
  const [event, setEvent] = useState<LocalAcknowledgementEvent | null>(null);
  const [outcome, setOutcome] = useState<AcknowledgementOutcome>('acknowledged');
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [recipientName, setRecipientName] = useState('');
  const [relationship, setRelationship] = useState('Morador ou responsável');
  const [recipientNameError, setRecipientNameError] = useState<string>();
  const [relationshipError, setRelationshipError] = useState<string>();
  const [reason, setReason] = useState('');
  const [signature, setSignature] = useState<SignatureStroke[]>([]);
  const [signatureInteractionActive, setSignatureInteractionActive] = useState(false);
  const [includeWitness, setIncludeWitness] = useState(false);
  const [witnessName, setWitnessName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [remoteHistory, setRemoteHistory] = useState<RemoteAcknowledgementHistoryEvent[]>([]);
  const [correctionReason, setCorrectionReason] = useState('');
  const [sharingRemoteLink, setSharingRemoteLink] = useState(false);
  const [previaAberta, setPreviaAberta] = useState(false);
  const readRequest = useRef(0);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const recipientNameRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const relationshipRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const fieldPositions = useRef({ recipientName: 0, relationship: 0 });

  const reload = useCallback(async () => {
    const request = ++readRequest.current;
    setDocument(null);
    setEvent(null);
    if (!documentId) return;
    const nextDocument = getGeneratedDocument(documentId);
    if (!nextDocument) return;
    if (nextDocument.trainingMode) {
      if (nextDocument.createdBy !== (trainingUid ?? profile?.uid)) return;
    } else {
      if (trainingUid || !profile?.uid) return;
      if (nextDocument.createdBy !== profile.uid && !(await hasImportedDocumentAccess(profile.uid, documentId))) return;
    }
    if (request !== readRequest.current) return;
    setDocument(nextDocument);
    setEvent(nextDocument ? listAcknowledgementEventsForDocument(nextDocument.id)[0] ?? null : null);
  }, [documentId, profile?.uid, trainingUid]);

  useEffect(() => {
    setSignature([]);
    setRecipientName('');
    setRecipientNameError(undefined);
    setRelationshipError(undefined);
    setDeclarationAccepted(false);
    void reload();
    return () => { readRequest.current++; };
  }, [reload]);

  useEffect(() => {
    if (!documentId || !isOnlineReal || !document || document.trainingMode || trainingUid) return;
    fetchRemoteAcknowledgementHistory(documentId).then(setRemoteHistory).catch(() => setRemoteHistory([]));
  }, [documentId, document, isOnlineReal, event?.syncStatus, trainingUid]);

  const handleSubmit = async () => {
    const actorUid = document?.trainingMode ? trainingUid ?? profile?.uid : profile?.uid;
    if (!document || !actorUid) {
      Alert.alert('Sessão necessária', 'Entre novamente para registrar a ciência.');
      return;
    }
    const nameError = recipientName.trim().length < 2 ? 'Informe o nome do destinatário.' : undefined;
    const relationError = relationship.trim().length < 2 ? 'Informe a relação do destinatário com o atendimento.' : undefined;
    setRecipientNameError(nameError);
    setRelationshipError(relationError);
    if (nameError || relationError) {
      setSignatureInteractionActive(false);
      const field = nameError ? 'recipientName' : 'relationship';
      (nameError ? recipientNameRef : relationshipRef).current?.focus();
      scrollRef.current?.scrollTo({ y: Math.max(0, fieldPositions.current[field] - Spacing[4]), animated: true });
      return;
    }
    setSubmitting(true);
    try {
      const created = await createAcknowledgementEvent({
        documentId: document.id,
        outcome,
        declaration: INITIAL_ACKNOWLEDGEMENT_DECLARATION,
        declarationAccepted,
        recipientName,
        recipientRelationship: relationship,
        signatureStrokes: outcome === 'acknowledged' ? signature : null,
        reason: outcome === 'acknowledged' ? null : reason,
        witness: includeWitness && witnessName.trim()
          ? { name: witnessName.trim(), confirmation: 'present' }
          : null,
        witnessRequired: includeWitness,
        createdBy: actorUid,
        trainingMode: document.trainingMode,
      });
      // A coleta já está salva: falha no envio não pode virar "não foi possível registrar".
      if (isOnlineReal && !document.trainingMode) {
        await syncPendentes().catch(() => null);
      }
      const saved = getAcknowledgementEvent(created.id);
      setEvent(saved);
      Alert.alert(
        document.trainingMode ? 'Treinamento registrado' : 'Ciência salva',
        document.trainingMode || saved?.syncStatus === 'confirmed'
          ? 'O resultado foi registrado. Confira o estado e o protocolo abaixo.'
          : 'A coleta está salva neste aparelho, pendente de sincronização e ainda sem protocolo definitivo.'
      );
    } catch (error) {
      Alert.alert('Não foi possível registrar', error instanceof Error ? error.message : 'Revise os dados e tente novamente.');
    } finally {
      setSubmitting(false);
      reload();
    }
  };

  const retrySync = async () => {
    if (!event || !isOnlineReal) return;
    setSubmitting(true);
    try {
      retryAcknowledgementEvent(event.id);
      await syncPendentes();
    } catch {
      Alert.alert('Sincronização pendente', 'A ciência continua salva neste aparelho. Confira o estado do registro e tente sincronizar novamente quando houver conexão.');
    } finally {
      setSubmitting(false);
      void reload();
    }
  };

  const shareReceipt = async (combined: boolean) => {
    if (!document || !event) return;
    if (combined && !document.pdfLocalUri) {
      Alert.alert('Documento preservado em outro dispositivo', 'Abra o PDF original e exporte o comprovante separadamente. O aplicativo não recria essa versão a partir de uma prévia.');
      return;
    }
    if (!canReleaseAcknowledgementEvidence(event)) {
      Alert.alert(
        'Exportação aguardando confirmação',
        'Sincronize a ciência e aguarde o protocolo definitivo antes de liberar o documento ou o comprovante.',
      );
      return;
    }
    if (combined && !(await verifyDocumentIntegrity(document))) {
      Alert.alert(
        'Exportação bloqueada',
        'O arquivo não está disponível ou diverge do hash desta versão. Ele não pode ser exportado como cópia do original.'
      );
      return;
    }
    const html = combined
      ? buildCombinedDocumentHtml(document.previewHtml, document, event)
      : buildAcknowledgementReceiptHtml(document, event);
    const { uri } = await Print.printToFileAsync({ html, base64: false });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: combined ? 'Documento e comprovante' : 'Comprovante de ciência',
        UTI: 'com.adobe.pdf',
      });
    } else {
      Alert.alert('PDF gerado', uri);
    }
  };

  const checkIntegrity = async () => {
    if (!document) return;
    const valid = await verifyDocumentIntegrity(document);
    Alert.alert(
      valid ? 'Integridade confirmada' : 'Falha de integridade',
      valid
        ? 'O arquivo confere com o hash preservado para esta versão.'
        : 'O arquivo não está disponível ou diverge do hash registrado. Ele não deve ser apresentado como original.'
    );
  };

  const openPreservedPdf = async () => {
    if (!document?.remotePath) return;
    try {
      const url = await getSignedUrl(encodeDocumentEvidencePath(document.remotePath), 120);
      if (!url) throw new Error('Arquivo indisponível.');
      await Linking.openURL(url);
    } catch {
      Alert.alert('Não foi possível abrir o documento', 'Confira a conexão e tente novamente. A versão original permanece preservada.');
    }
  };

  const shareRemoteLink = async () => {
    if (!document || document.trainingMode) return;
    if (!isOnlineReal) {
      Alert.alert('Conexão necessária', 'Conecte-se à internet para publicar o documento e gerar o link seguro.');
      return;
    }
    setSharingRemoteLink(true);
    try {
      await syncPendentes();
      const link = await createRemoteAcknowledgementLink(document);
      const url = remoteAcknowledgementUrl(link.token);
      await Share.share({
        title: 'TCS — ciência eletrônica',
        message: `Acesse o documento e registre sua ciência até ${formatarDataHora(link.expiresAt)}:\n${url}`,
      });
      Alert.alert('Link pronto', 'O link é individual, expira em 72 horas e deixa de funcionar depois do registro.');
    } catch (error) {
      Alert.alert('Não foi possível criar o link', error instanceof Error ? error.message : 'Tente novamente após sincronizar o documento.');
    } finally {
      setSharingRemoteLink(false);
      reload();
    }
  };

  const correctEvent = async (action: 'corrected' | 'invalidated') => {
    if (!event) return;
    setSubmitting(true);
    try {
      await appendAcknowledgementCorrection(event.id, action, correctionReason);
      setCorrectionReason('');
      setRemoteHistory(await fetchRemoteAcknowledgementHistory(event.documentId));
      Alert.alert('Histórico atualizado', 'A correção foi anexada sem alterar o evento original.');
    } catch (error) {
      Alert.alert('Correção não registrada', error instanceof Error ? error.message : 'Verifique sua permissão.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!document) {
    return (
      <View style={[styles.center, { backgroundColor: theme.background }]}>
        <EmptyState
          icon="file-text"
          title="Documento não encontrado"
          description="Esta versão não está disponível neste aparelho ou foi substituída."
          actionLabel="Voltar"
          onAction={() => router.back()}
        />
      </View>
    );
  }

  const pending = event && !['confirmed', 'superseded'].includes(event.syncStatus);
  const statusVariant = event?.syncStatus === 'confirmed' ? 'success' : event?.syncStatus === 'failed' ? 'error' : 'warning';

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <AppHeader
        title="Ciência do morador"
        subtitle={`Versão ${document.documentVersion} · ${DOCUMENT_LABELS[document.documentType]}`}
        backLabel="Voltar"
        onBack={() => safeBack(`/(panel)/inspecoes/${document.vistoriaId}`)}
        style={{ paddingTop: insets.top + Spacing[2], minHeight: insets.top + 56 }}
      />

      <ScrollView
        ref={scrollRef}
        style={styles.container}
        contentContainerStyle={[styles.content, { paddingBottom: Spacing[8] }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="none"
        scrollEnabled={!signatureInteractionActive}
      >
        {document.trainingMode && (
          <StateBanner
            variant="warning"
            title="Modo de teste"
            description="Este registro não possui validade operacional."
          />
        )}
        {!event && !document.trainingMode && terms.acknowledgement_receipt.enabled && !isOnlineReal && (
          <StateBanner
            variant="warning"
            title="Registro offline"
            description="A ciência será salva neste aparelho. O protocolo definitivo será emitido após a sincronização."
          />
        )}

        <InsetGroup header="Documento apresentado" footer="Confira a versão antes de registrar a ciência" separatorInset={58} style={styles.group}>
          <InsetRow
            leading={<IconTile icon="file-text" />}
            title={DOCUMENT_LABELS[document.documentType]}
            subtitle={`Versão ${document.documentVersion} · toque para ver a prévia`}
            onPress={() => setPreviaAberta(true)}
            accessibilityHint="Abre a prévia do documento apresentado"
          />
          {!document.pdfLocalUri && document.remotePath ? (
            <InsetRow
              leading={<IconTile icon="external-link" />}
              title="Abrir PDF preservado"
              tone="action"
              onPress={openPreservedPdf}
              disabled={!isOnlineReal}
            />
          ) : null}
          <InsetRow
            leading={<IconTile icon="shield" />}
            title="Verificar integridade desta versão"
            tone="action"
            onPress={checkIntegrity}
          />
        </InsetGroup>
        {document.syncBlockCode === 'version_conflict' && event && event.syncStatus !== 'confirmed' && event.syncStatus !== 'superseded' ? (
          <View style={styles.block}>
            <StateBanner
              variant="danger"
              title="A ciência do morador ainda não chegou ao servidor"
              description="O registro e a assinatura estão guardados neste aparelho e nada foi alterado. O servidor tem outra versão deste documento que esta não pode substituir. Não desinstale o app e avise o responsável."
            />
          </View>
        ) : document.syncBlockCode ? (
          <View style={styles.block}>
            <StateBanner variant="danger" title="Este documento não será enviado" description={documentBlockedMessage(document.syncBlockCode)} />
            {document.syncBlockCode !== 'inspection_deleted' && (
              <Button
                label={document.syncBlockCode === 'technical_responsibility_required' ? 'Gerar de novo como preliminar' : 'Gerar de novo'}
                onPress={() => router.replace(`/(panel)/inspecoes/resultado?id=${document.vistoriaId}`)}
                fullWidth
              />
            )}
          </View>
        ) : null}
        {isPreliminaryInspectionDocument(document.contentSnapshot) ? (
          <StateBanner
            variant="warning"
            title="Ciência de versão preliminar"
            description="Apresente esta versão ao morador. Esta coleta se refere somente ao conteúdo atual; uma nova versão final exige sua própria ciência."
          />
        ) : null}

        {event ? (
          <View style={styles.block}>
            <Badge
              label={event.syncStatus === 'confirmed'
                ? 'Registro confirmado'
                : event.syncStatus === 'superseded'
                  ? 'Resultado já registrado no servidor'
                  : event.syncStatus === 'failed'
                    ? 'Falha de sincronização'
                    : 'Pendente de sincronização'}
              variant={statusVariant}
              showDot
            />
            <InsetGroup header="Registro" style={styles.group}>
              {[
                { label: 'Resultado', value: OUTCOME_LABELS[event.outcome] },
                { label: 'Destinatário', value: event.recipientName },
                { label: 'Coleta', value: formatarDataHora(event.occurredAtDevice) },
                { label: 'Protocolo', value: event.protocol || 'aguardando servidor' },
              ].map(row => (
                <View key={row.label} style={styles.cell}>
                  <Text style={[styles.cellLabel, { color: theme.textSecondary }]}>{row.label}</Text>
                  <Text style={[styles.cellValue, { color: theme.text }]}>{row.value}</Text>
                </View>
              ))}
            </InsetGroup>
            {event.errorCode && !document.syncBlockCode && (
              <StateBanner
                variant="danger"
                title={SYNC_ERROR_MESSAGES[event.errorCode] || 'Não foi possível concluir a sincronização. Tente novamente.'}
              />
            )}
            {event.syncStatus === 'superseded' && (
              <StateBanner
                variant="warning"
                title="Vale o resultado do servidor"
                description="Outra coleta concluiu esta versão primeiro. A tentativa deste aparelho foi encerrada e o resultado autoritativo aparece no histórico quando a conexão estiver disponível."
              />
            )}
            {pending && event.syncStatus === 'failed' && (
              <Button
                label="Tentar sincronizar novamente"
                onPress={retrySync}
                disabled={!isOnlineReal}
                loading={submitting}
                fullWidth
              />
            )}
            {canReleaseAcknowledgementEvidence(event) ? (
              <View style={styles.rowButtons}>
                <Button label="Comprovante" variant="secondary" onPress={() => shareReceipt(false)} style={styles.rowButton} />
                {document.pdfLocalUri ? <Button label="Documento + comprovante" variant="ghost" onPress={() => shareReceipt(true)} style={styles.rowButton} /> : null}
              </View>
            ) : (
              <StateBanner
                variant="warning"
                title="Documento ainda não liberado"
                description="Aguarde a confirmação do servidor e o protocolo definitivo. Até lá, nenhuma cópia pode ser exportada."
              />
            )}
            {(remoteHistory.length > 1 || (event.syncStatus === 'superseded' && remoteHistory.length > 0)) && (
              <InsetGroup header="Histórico do registro" style={styles.group}>
                {remoteHistory.map(item => (
                  <View key={item.id} style={styles.cell}>
                    <Text style={[styles.cellValue, { color: theme.text }]}>
                      {item.event_kind === 'outcome' && item.outcome && item.outcome in OUTCOME_LABELS
                        ? OUTCOME_LABELS[item.outcome as AcknowledgementOutcome]
                        : item.event_kind} · {item.protocol}
                    </Text>
                    {item.correction_reason && <Text style={[styles.cellLabel, { color: theme.textSecondary }]}>{item.correction_reason}</Text>}
                    <Text style={[styles.cellLabel, { color: theme.textSecondary }]}>{formatarDataHora(item.recorded_at_server)}</Text>
                  </View>
                ))}
              </InsetGroup>
            )}
            {event.syncStatus === 'confirmed' && profile?.role !== 'agent' && !document.trainingMode && (
              <View style={styles.block}>
                <Text style={[styles.groupHeader, { color: theme.textSecondary }]}>Correção ou invalidação</Text>
                <FormField
                  label="Motivo auditável"
                  value={correctionReason}
                  onChangeText={setCorrectionReason}
                  placeholder="Motivo auditável"
                />
                <View style={styles.rowButtons}>
                  <Button label="Anexar correção" variant="secondary" disabled={submitting} onPress={() => correctEvent('corrected')} style={styles.rowButton} />
                  <Button label="Invalidar evento" variant="danger" disabled={submitting} onPress={() => correctEvent('invalidated')} style={styles.rowButton} />
                </View>
              </View>
            )}
          </View>
        ) : !terms.acknowledgement_receipt.enabled ? (
          <StateBanner variant="info" title="Ciência desativada" description={MODELO_DESATIVADO} />
        ) : (
          <>
            <Text style={[styles.groupHeader, { color: theme.textSecondary }]}>Resultado da apresentação</Text>
            <Segmented
              accessibilityLabel="Resultado da apresentação"
              options={OUTCOME_OPTIONS}
              value={outcome}
              onChange={next => {
                // The signature canvas may unmount before receiving a gesture-end event.
                setSignatureInteractionActive(false);
                setOutcome(next);
                setDeclarationAccepted(false);
              }}
              style={styles.segmented}
            />
            <Text style={[styles.hint, { color: theme.textSecondary }]}>Selecione como o destinatário recebeu o documento</Text>

            <InsetGroup header="Destinatário" style={styles.group}>
              <View testID="recipient-name-field" onLayout={({ nativeEvent }) => { fieldPositions.current.recipientName = nativeEvent.layout.y; }}>
                <FormField
                  ref={recipientNameRef}
                  variant="settings"
                  label="Nome"
                  accessibilityLabel="Nome do destinatário"
                  valueAlign="start"
                  quietPlaceholder
                  required
                  value={recipientName}
                  error={recipientNameError}
                  onChangeText={(value) => {
                    setRecipientName(value);
                    if (value.trim().length >= 2) setRecipientNameError(undefined);
                  }}
                  placeholder="Nome completo do destinatário"
                />
              </View>
              <View testID="recipient-relationship-field" onLayout={({ nativeEvent }) => { fieldPositions.current.relationship = nativeEvent.layout.y; }}>
                <FormField
                  ref={relationshipRef}
                  variant="settings"
                  label="Relação"
                  accessibilityLabel="Relação com o atendimento"
                  valueAlign="start"
                  quietPlaceholder
                  required
                  value={relationship}
                  error={relationshipError}
                  onChangeText={(value) => {
                    setRelationship(value);
                    if (value.trim().length >= 2) setRelationshipError(undefined);
                  }}
                  placeholder="Ex.: morador, proprietário ou responsável"
                />
              </View>
            </InsetGroup>

            {outcome === 'acknowledged' ? (
              <>
                <InsetGroup header="Declaração" footer="Registro de ciência eletrônica; não substitui assinatura digital qualificada." style={styles.group}>
                  <View style={styles.cell}>
                    <Text style={[styles.declarationText, { color: theme.text }]}>{INITIAL_ACKNOWLEDGEMENT_DECLARATION.text}</Text>
                  </View>
                  <InsetRow
                    title="Confirmo que a declaração foi lida e aceita"
                    trailing={<Switch accessibilityLabel="Confirmo que a declaração foi lida e aceita" value={declarationAccepted} onValueChange={setDeclarationAccepted} />}
                  />
                </InsetGroup>
                <Text style={[styles.groupHeader, { color: theme.textSecondary }]}>Assinatura do destinatário</Text>
                <SignaturePad
                  value={signature}
                  onChange={setSignature}
                  color={theme.text}
                  borderColor={theme.border}
                  backgroundColor={theme.surfaceHighlight}
                  textColor={theme.textSecondary}
                  onInteractionChange={setSignatureInteractionActive}
                />
              </>
            ) : (
              <FormField
                label="Motivo"
                value={reason}
                onChangeText={setReason}
                multiline
                placeholder={outcome === 'refused' ? 'Descreva a recusa' : 'Descreva a impossibilidade de assinatura'}
              />
            )}

            <InsetGroup style={styles.group}>
              <InsetRow
                title="Registrar testemunha presente"
                trailing={<Switch accessibilityLabel="Registrar testemunha presente" value={includeWitness} onValueChange={setIncludeWitness} />}
              />
            </InsetGroup>
            {includeWitness && (
              <FormField
                label="Testemunha"
                value={witnessName}
                onChangeText={setWitnessName}
                placeholder="Nome da testemunha"
              />
            )}

            {!document.trainingMode ? (
              <InsetGroup footer="Para o morador registrar a ciência à distância." style={styles.group}>
                <InsetRow
                  leading={<IconTile icon="link" />}
                  title={sharingRemoteLink ? 'Gerando link…' : 'Enviar link para ciência'}
                  tone="action"
                  onPress={shareRemoteLink}
                  disabled={!isOnlineReal || sharingRemoteLink}
                />
              </InsetGroup>
            ) : null}

          </>
        )}
      </ScrollView>

      <Modal visible={previaAberta} animationType="slide" onRequestClose={() => setPreviaAberta(false)}>
        <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
          <AppHeader
            title="Prévia do documento"
            subtitle={`Versão ${document.documentVersion} · ${DOCUMENT_LABELS[document.documentType]}`}
            backLabel="Fechar"
            onBack={() => setPreviaAberta(false)}
          />
          <WebView originWhitelist={['*']} source={{ html: document.previewHtml }} style={{ flex: 1, backgroundColor: '#FFF' }} />
        </View>
      </Modal>

      {!event && terms.acknowledgement_receipt.enabled ? (
        <View style={[styles.footer, { backgroundColor: theme.background, borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, Spacing[4]) }]}>
          <Button label="Registrar resultado" onPress={handleSubmit} loading={submitting} fullWidth size="lg" />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: Spacing[4], paddingBottom: Spacing[8], gap: Spacing[3] },
  block: { gap: Spacing[3] },
  group: { marginHorizontal: 0 },
  groupHeader: { ...TextStyles.footnote, textTransform: 'uppercase', marginLeft: Spacing[4] },
  hint: { ...TextStyles.footnote, marginHorizontal: Spacing[4] },
  cell: { paddingHorizontal: Spacing[4], paddingVertical: 10, gap: 2 },
  cellLabel: { ...TextStyles.subhead },
  cellValue: { ...TextStyles.body },
  preview: { height: 360, borderWidth: 1, borderRadius: SpacingAlias.radiusLg, overflow: 'hidden', backgroundColor: '#FFF' },
  segmented: { minHeight: 48 },
  declarationText: { ...TextStyles.callout },
  rowButtons: { flexDirection: 'row', gap: Spacing[2] },
  rowButton: { flex: 1 },
  footer: { padding: Spacing[4], borderTopWidth: StyleSheet.hairlineWidth },
});
