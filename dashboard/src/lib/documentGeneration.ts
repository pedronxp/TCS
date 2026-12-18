/** O servidor diz por que recusou; sem isto a tela mostrava a mesma frase para tudo. */
const MESSAGES: Record<string, string> = {
  generation_not_allowed: 'Sua conta não tem acesso para gerar documentos desta vistoria.',
  inspection_not_completed: 'A vistoria ainda não foi concluída no aplicativo. Conclua e sincronize antes de gerar o documento.',
  technical_responsibility_required: 'A versão final só pode ser emitida por quem registrou a vistoria, em seu próprio nome. Gere a versão preliminar.',
  technical_signature_required: 'Falta a assinatura. Assine no quadro antes de gerar a versão final.',
  inspection_evidence_pending: 'Há fotos pendentes nesta vistoria. Complete as fotos ou gere a versão preliminar.',
  document_model_disabled: 'Este modelo foi desativado pela administração. Documentos já gerados continuam disponíveis.',
  generation_rate_limit: 'Muitos documentos gerados em pouco tempo. Aguarde alguns minutos e tente de novo.',
  invalid_session: 'Sua sessão expirou. Entre novamente para gerar o documento.',
  authentication_required: 'Sua sessão expirou. Entre novamente para gerar o documento.',
  document_signing_failed: 'O documento foi gravado, mas não foi possível abrir agora. Veja em “Versões emitidas”.',
  document_upload_failed: 'O PDF foi montado, mas não pôde ser gravado. Nenhuma versão foi emitida. Tente de novo.',
};
const FALLBACK = 'Não foi possível gerar o documento. Confira a conexão e tente de novo. Nenhuma versão anterior foi alterada.';

export async function generationErrorMessage(error: unknown, data: unknown): Promise<string> {
  let payload = data;
  const response = (error as { context?: unknown } | null)?.context;
  if (response instanceof Response) payload = await response.clone().json().catch(() => null);
  const code = (payload as { error?: unknown } | null)?.error;
  if (typeof code === 'string' && code in MESSAGES) return MESSAGES[code];
  // Os outros 409 são numeração repetida: alguém emitiu ao mesmo tempo.
  return response instanceof Response && response.status === 409 ? 'Outra versão foi emitida ao mesmo tempo. Tente de novo.' : FALLBACK;
}

/** Em branco ou igual ao padrão, o documento sai com o texto padrão. */
export const isDefaultLegalBasis = (value: string, standard: string) => !value.trim() || value.trim() === standard.trim();
