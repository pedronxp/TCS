// Texto da Política de Privacidade e Termos de Uso do cadastro (movido sem alteração de register.tsx,
// para a tela "Concluir cadastro" abrir o mesmo texto). Mudança de texto jurídico depende do Pedro.
export const LGPD_SECTIONS = [
  {
    titulo: '1. Identificação do controlador',
    texto: 'O sistema TCS — Relatório de Risco é operado pela Defesa Civil Municipal, responsável pelo tratamento dos dados pessoais coletados neste aplicativo, nos termos da Lei nº 13.709/2018 (Lei Geral de Proteção de Dados — LGPD).',
  },
  {
    titulo: '2. Dados coletados',
    texto: 'Para o funcionamento do sistema, coletamos:\n\n• Identificação: nome completo, e-mail e número de telefone/WhatsApp\n• Localização: coordenadas GPS das edificações vistoriadas (não rastreamos sua localização de forma contínua)\n• Imagens: fotografias de edificações capturadas durante vistorias técnicas\n• Dados funcionais: registros de vistorias, laudos técnicos, logs de acesso e atividades no sistema',
  },
  {
    titulo: '3. Finalidade do tratamento',
    texto: 'Os dados são utilizados exclusivamente para:\n\n• Execução de vistorias técnicas e elaboração de laudos da Defesa Civil\n• Autenticação segura e controle de acesso ao sistema\n• Comunicação via WhatsApp para login e notificações operacionais\n• Auditoria de ações e rastreabilidade das atividades no sistema\n• Cumprimento de obrigações legais da Defesa Civil',
  },
  {
    titulo: '4. Base legal (LGPD)',
    texto: 'O tratamento é fundamentado no art. 7º da LGPD, incisos:\n\n• II — Cumprimento de obrigação legal ou regulatória pelo controlador\n• III — Execução de políticas públicas previstas em leis ou regulamentos\n• V — Execução de contrato do qual o titular seja parte',
  },
  {
    titulo: '5. Compartilhamento de dados',
    texto: 'Seus dados não são vendidos ou compartilhados com terceiros para fins comerciais. Podem ser compartilhados com:\n\n• Autoridades públicas quando exigido por determinação legal\n• Administradores municipais do sistema para fins de supervisão operacional',
  },
  {
    titulo: '6. Retenção dos dados',
    texto: 'Os dados são mantidos pelo período necessário ao cumprimento das finalidades descritas e conforme exigências legais aplicáveis à Defesa Civil, podendo se estender por até 5 (cinco) anos após o encerramento do vínculo funcional do usuário.',
  },
  {
    titulo: '7. Segurança',
    texto: 'Adotamos medidas técnicas e organizacionais de segurança, incluindo:\n\n• Autenticação com senha e controle de tentativas (rate limiting)\n• Criptografia em trânsito (TLS/HTTPS)\n• Controle de acesso por perfil (RBAC)\n• Logs de auditoria completos de todas as ações',
  },
  {
    titulo: '8. Seus direitos (art. 18 LGPD)',
    texto: 'Nos termos da LGPD, você tem direito a:\n\n• Confirmação da existência de tratamento e acesso aos seus dados\n• Correção de dados incompletos, inexatos ou desatualizados\n• Anonimização, bloqueio ou eliminação de dados desnecessários\n• Portabilidade dos dados a outro fornecedor de serviço\n• Revogação do consentimento, a qualquer momento\n• Informação sobre as entidades com as quais os dados foram compartilhados',
  },
  {
    titulo: '9. Permissões do aplicativo',
    texto: 'Para funcionamento completo, o aplicativo solicita acesso a:\n\n• Câmera: captura de fotografias de evidências nas vistorias técnicas\n• Localização: georreferenciamento das edificações inspecionadas\n• Notificações: recebimento de alertas operacionais e agendamentos',
  },
  {
    titulo: '10. Contato e exercício de direitos',
    texto: 'Para exercer seus direitos, solicitar esclarecimentos ou reportar incidentes relacionados ao tratamento de seus dados pessoais, entre em contato com o Encarregado de Proteção de Dados (DPO) do seu município através do administrador do sistema.\n\nAo prosseguir com o cadastro, você declara ter lido, compreendido e concordado integralmente com esta Política de Privacidade e os Termos de Uso do sistema TCS.',
  },
];

/** Rodapé do documento, como já era exibido no cadastro. */
export const LGPD_DOCUMENT_END = 'Fim do documento · Versão 1.0 · Abril/2026';
