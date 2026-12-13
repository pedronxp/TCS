// TCS — Bot WhatsApp externo (multi-sessão, Baileys, sem navegador).
//
// Decisão e riscos: docs/decisions/bot-whatsapp-externo.md. Cada número
// pertence a UMA organização; o disparo tenta todos os números da prefeitura
// que enxergam o chat (fallback). Migramos do whatsapp-web.js (que depende da
// página web e quebrou com a atualização do WhatsApp Web) para o Baileys,
// que fala o protocolo direto — sem Chrome, sem injeção na página.
//
// Contratos HTTP mantidos: /healthz, /status, /sessao/:id/status, /verify,
// /criar-grupo, /sincronizar, /qr/:id e a página de QR por sessão.

const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const QRCode = require('qrcode');
const qrcodeTerminal = require('qrcode-terminal');
const {
  default: makeWASocket,
  fetchLatestBaileysVersion,
  DisconnectReason,
} = require('@whiskeysockets/baileys');
const { createClient } = require('@supabase/supabase-js');
const { useSupabaseAuthState } = require('./supabase-auth-state');
const { sameOrganization } = require('./organization-isolation');
const { createKeyedOperationQueue } = require('./session-operation-queue');
const { createHeartbeatHealth } = require('./heartbeat-health');
const { createSingleFlight } = require('./single-flight');
const { selecionarCanalRecemCriado, lerCanalDeNotificacaoMex, normalizarRespostaCriacaoCanal } = require('./newsletter-recovery');
const { classifyDisconnect, describeDisconnect, resolveConnectTimeoutMs, pairingPreparationChanged, removeCurrentSession, canPersistSessionCredentials, normalizePairingPhone, pairingPhoneMatches, formatPairingCode, classifyDeliveryOutcome,
  isDeliveryUncertain, isBroadcastRoomJid, isAllowedDashboardOrigin } = require('./session-lifecycle');

// Carrega ./.env (KEY=VALUE por linha) se existir.
(function carregarEnvLocal() {
  const arquivo = path.join(__dirname, '.env');
  if (!fs.existsSync(arquivo)) return;
  for (const linha of fs.readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith('#')) continue;
    const separador = limpa.indexOf('=');
    if (separador <= 0) continue;
    const chave = limpa.slice(0, separador).trim();
    if (!(chave in process.env)) process.env[chave] = limpa.slice(separador + 1).trim();
  }
})();

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const BOT_SESSION_ENCRYPTION_KEY = process.env.BOT_SESSION_ENCRYPTION_KEY;
const PORT = Number(process.env.PORT || 8787);
const POLL_MS = Number(process.env.POLL_MS || 5000);
const CHAT_SYNC_MS = Number(process.env.CHAT_SYNC_MS || 10 * 60 * 1000);
const HEARTBEAT_MS = Number(process.env.HEARTBEAT_MS || 20_000);
const MAX_RECONNECT_ATTEMPTS = 5;
const CONNECT_TIMEOUT_MS = resolveConnectTimeoutMs(process.env.WHATSAPP_CONNECT_TIMEOUT_MS);
const PAIRING_CODE_COOLDOWN_MS = 30_000;
const DASHBOARD_ORIGINS = new Set((process.env.DASHBOARD_ORIGIN
  || 'https://tcsvistoria.pages.dev,http://localhost:5173,http://127.0.0.1:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean));
const WORKER_ID = process.env.RENDER_INSTANCE_ID || `bot-${process.pid}-${Date.now().toString(36)}`;
const BOT_VERSION = (process.env.RENDER_GIT_COMMIT || process.env.npm_package_version || 'local').slice(0, 80);
const STARTED_AT = new Date().toISOString();

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !BOT_SESSION_ENCRYPTION_KEY) {
  console.error('[bot] Configure SUPABASE_URL, SUPABASE_SECRET_KEY e BOT_SESSION_ENCRYPTION_KEY.');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const heartbeatHealth = createHeartbeatHealth();

const SEVERIDADE_LABEL = {
  informacao: 'Informação',
  alerta: 'Alerta',
  emergencia: 'Emergência',
};

function log(escopo, mensagem, erro) {
  const linha = `[bot][${escopo}] ${mensagem}`;
  if (erro) console.error(linha, erro instanceof Error ? `${erro.message} | ${erro.stack || ''}`.slice(0, 400) : JSON.stringify(erro).slice(0, 400));
  else console.log(linha);
}

function agoraIso() {
  return new Date().toISOString();
}

function contatoDoWhatsApp(contato, nomeAlternativo = null) {
  // No histórico recente, o WhatsApp pode identificar o contato pelo LID e
  // trazer o número real em `phoneNumber`. Priorizamos este último, pois é o
  // JID que o bot precisa para enviar mensagens e não descartamos a agenda.
  const rawPhone = [contato?.phoneNumber, contato?.pnJid]
    .find((valor) => typeof valor === 'string') || '';
  const rawId = typeof contato?.id === 'string' ? contato.id : '';
  const jid = rawPhone.endsWith('@s.whatsapp.net') ? rawPhone : rawId;
  if (!jid.endsWith('@s.whatsapp.net')) return null;
  const telefone = jid.split('@')[0].split(':')[0].replace(/\D/g, '');
  if (telefone.length < 8) return null;
  const nome = [contato.name, contato.notify, contato.verifiedName, contato.pushName, nomeAlternativo]
    .find((valor) => typeof valor === 'string' && valor.trim());
  return { jid, telefone, nome: nome ? nome.trim().slice(0, 160) : null };
}

async function sincronizarContatos(sessao, contatos, chats = []) {
  const recebidos = Array.isArray(contatos) ? contatos : [];
  const nomesDosChats = new Map((Array.isArray(chats) ? chats : [])
    .filter((chat) => typeof chat?.id === 'string' && typeof (chat.name || chat.subject) === 'string')
    .map((chat) => [chat.id, String(chat.name || chat.subject)]));
  const lista = recebidos
    .map((contato) => contatoDoWhatsApp(contato, nomesDosChats.get(contato?.id) || nomesDosChats.get(contato?.phoneNumber) || null))
    .filter(Boolean);
  if (!lista.length || !sessao.orgId) {
    sessao.contatosSync = {
      estado: 'aguardando', total: 0,
      motivo: recebidos.length
        ? 'O WhatsApp enviou contatos sem número utilizável; aguardando a associação dos números.'
        : 'O WhatsApp ainda não entregou contatos nesta etapa da sincronização.',
      atualizadoEm: agoraIso(),
    };
    log('contatos', `${sessao.orgNome}: evento com ${recebidos.length} contato(s), ${lista.length} com número utilizável.`);
    return false;
  }
  const linhas = lista.map((contato) => ({
    organization_id: sessao.orgId,
    sessao_id: sessao.id,
    jid: contato.jid,
    telefone: contato.telefone,
    ...(contato.nome ? { nome: contato.nome } : {}),
    sincronizado_em: agoraIso(),
    updated_at: agoraIso(),
  }));
  const { error } = await supabase
    .from('whatsapp_contacts')
    .upsert(linhas, { onConflict: 'sessao_id,jid' });
  if (error) {
    sessao.contatosSync = { estado: 'erro', total: 0, motivo: 'Não foi possível salvar a agenda sincronizada.', atualizadoEm: agoraIso() };
    log('contatos', `Falha ao salvar contatos da sessão ${sessao.id}`, error);
    return false;
  }
  sessao.contatosSync = { estado: 'sincronizado', total: linhas.length, motivo: null, atualizadoEm: agoraIso() };
  log('contatos', `${linhas.length} contato(s) sincronizado(s) para ${sessao.orgNome}.`);
  return true;
}

// id -> { id, orgId, orgNome, socket, fase, qr, qrGeradoEm, telefone, ultimoErro, parar }
const sessoes = new Map();
const runSessionOperation = createKeyedOperationQueue();

function textoComunicado(comunicado, organizacao) {
  return [
    `*${comunicado.titulo}*`,
    `_${SEVERIDADE_LABEL[comunicado.severidade] || 'Informação'}_`,
    '',
    comunicado.conteudo,
    '',
    `— ${organizacao || 'Prefeitura'} · via TCS`,
  ].join('\n');
}

async function atualizarSessaoDb(id, campos) {
  const { error } = await supabase.from('bot_sessoes').update(campos).eq('id', id);
  if (error) log('db', `Falha ao atualizar sessao ${id}`, error);
}

async function reportarWorker(state = 'online') {
  const { error } = await supabase.rpc('bot_report_worker_heartbeat', {
    p_worker_id: WORKER_ID,
    p_state: state,
    p_version: BOT_VERSION,
  });
  if (error) {
    log('heartbeat', `Falha ao registrar worker ${state}`, error);
    return false;
  }
  if (state === 'online') heartbeatHealth.markSuccess();
  return true;
}

function runtimeDaFase(fase) {
  if (fase === 'vinculado') return 'online';
  if (fase === 'aguardando_qr') return 'awaiting_qr';
  if (fase === 'reconectando') return 'reconnecting';
  if (fase === 'banido') return 'banned';
  return 'starting';
}

async function reportarSessao(sessao, state = runtimeDaFase(sessao.fase), lastError = sessao.ultimoErro) {
  const { error } = await supabase.rpc('bot_report_session_runtime', {
    p_session_id: sessao.id,
    p_worker_id: WORKER_ID,
    p_state: state,
    p_last_error: lastError || null,
  });
  if (error) log('heartbeat', `Falha ao registrar sessão ${sessao.id} como ${state}`, error);
}

async function sincronizarChats(sessao, tentativa = 1) {
  try {
    const grupos = await sessao.socket.groupFetchAllParticipating();
    const lista = Object.values(grupos || {});
    // Hierarquia Comunidade -> grupos: o protocolo marca o grupo pai (linkedParent).
    const nomes = new Map(lista.map((g) => [g.id, g.subject || g.id]));
    for (const grupo of lista) {
      const participantes = Array.isArray(grupo.participants) ? grupo.participants : [];
      const totalAdmins = participantes.filter((p) => p.admin === 'admin' || p.admin === 'superadmin').length;
      const comunidadeId = grupo.linkedParent || null;
      await supabase
        .from('bot_chats')
        .upsert(
          {
            sessao_id: sessao.id,
            chat_id: grupo.id,
            nome: grupo.subject || grupo.id,
            tipo: 'grupo',
            comunidade_id: comunidadeId,
            comunidade_nome: comunidadeId ? (nomes.get(comunidadeId) || 'Comunidade WhatsApp') : null,
            total_admins: totalAdmins,
            total_participantes: participantes.length,
            visto_em: agoraIso(),
          },
          { onConflict: 'sessao_id,chat_id' },
        );
    }
    const comunidades = new Set(lista.map((g) => g.linkedParent).filter(Boolean));
    log('chats', `${sessao.orgNome} · ${sessao.telefone || sessao.id.slice(0, 8)}: ${lista.length} grupos sincronizados (${comunidades.size} comunidade(s))`);
  } catch (erro) {
    log('chats', `Falha ao sincronizar chats da sessao ${sessao.id} (tentativa ${tentativa})`, erro);
    if (tentativa < 3) {
      setTimeout(() => {
        sincronizarChats(sessao, tentativa + 1).catch(() => null);
      }, 8_000 * tentativa);
    }
  }
}

function registrarCanalRecebido(sessao, node) {
  const canal = lerCanalDeNotificacaoMex(node);
  if (!isBroadcastRoomJid(canal?.id)) return;
  sessao.canaisRecentes.push({ ...canal, recebidoEm: Date.now() });
  sessao.canaisRecentes = sessao.canaisRecentes.slice(-20);
  // Persistimos já na confirmação do WhatsApp. Assim o Canal continua visível
  // no painel mesmo se a biblioteca devolver uma resposta vazia ao criá-lo.
  void supabase.from('bot_chats').upsert({
    sessao_id: sessao.id,
    chat_id: canal.id,
    nome: canal.name || canal.id,
    tipo: 'transmissao',
    comunidade_id: null,
    comunidade_nome: null,
    total_admins: 1,
    total_participantes: Number.isFinite(canal.subscribers) ? canal.subscribers : 0,
    visto_em: agoraIso(),
  }, { onConflict: 'sessao_id,chat_id' }).then(({ error }) => {
    if (error) log('transmissao', `Falha ao registrar Canal ${canal.id}`, error);
  });
  log('transmissao', `Canal ${canal.id} confirmado pelo WhatsApp.`);
}

async function sincronizarCanaisDoHistorico(sessao, chats) {
  const recebidos = Array.isArray(chats) ? chats : [];
  const canais = recebidos.filter((chat) => isBroadcastRoomJid(chat?.id));
  if (!canais.length || !sessao.orgId) return false;

  const { error } = await supabase.from('bot_chats').upsert(
    canais.map((canal) => ({
      sessao_id: sessao.id,
      chat_id: canal.id,
      nome: String(canal.name || canal.subject || canal.id).slice(0, 240),
      tipo: 'transmissao',
      comunidade_id: null,
      comunidade_nome: null,
      total_admins: 1,
      total_participantes: Number.isFinite(canal.unreadCount) ? canal.unreadCount : 0,
      visto_em: agoraIso(),
    })),
    { onConflict: 'sessao_id,chat_id' },
  );
  if (error) {
    log('transmissao', `Falha ao sincronizar Canais do histórico da sessão ${sessao.id}`, error);
    return false;
  }
  log('transmissao', `${canais.length} Canal(is) recebido(s) no histórico de ${sessao.orgNome}.`);
  return true;
}

function criarLoggerBaileys(sessao) {
  const registrar = (nivel, argumentos) => {
    const [contexto, mensagem] = argumentos;
    // Dependendo da versão do Baileys/Pino, a notificação chega como
    // { node: ... } ou como o próprio nó. Aceitamos os dois formatos para não
    // transformar um Canal efetivamente criado em erro no painel.
    registrarCanalRecebido(sessao, contexto?.node || contexto);
    const texto = typeof mensagem === 'string' ? mensagem : typeof contexto === 'string' ? contexto : null;
    if (texto && (nivel === 'warn' || nivel === 'error')) log('baileys', texto);
  };
  const logger = { level: 'info', child: () => logger };
  for (const nivel of ['trace', 'debug', 'info', 'warn', 'error', 'fatal']) {
    logger[nivel] = (...argumentos) => registrar(nivel, argumentos);
  }
  return logger;
}

function registrarConfirmacoesDeCanal(sessao, socket) {
  sessao.canaisRecentes = [];
  if (typeof socket.ws?.on !== 'function') return;
  socket.ws.on('CB:notification', (node) => registrarCanalRecebido(sessao, node));
}

function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function recuperarCanalCriado(sessao, nome, iniciadoEm) {
  // O WhatsApp pode devolver a confirmação MEX depois da resposta incompleta
  // que faz versões antigas do Baileys lançarem erro. Esperamos o evento antes
  // de permitir que o painel tente criar o mesmo Canal outra vez.
  for (const espera of [0, 500, 1_500, 3_000]) {
    if (espera) await esperar(espera);
    const canal = selecionarCanalRecemCriado(
      (sessao.canaisRecentes || []).filter((item) => item.recebidoEm >= iniciadoEm - 1_000),
      nome,
      iniciadoEm,
    );
    if (isBroadcastRoomJid(canal?.id)) return canal;
  }
  return null;
}

async function iniciarSessaoSemLock(linha, tentativaReconexao = 0) {
  const anterior = sessoes.get(linha.id);
  if (anterior && !tentativaReconexao) return;

  const { state, saveCreds, clearState } = await useSupabaseAuthState(
    supabase,
    linha.id,
    BOT_SESSION_ENCRYPTION_KEY,
  );
  const { version } = await fetchLatestBaileysVersion();

  const sessao = {
    id: linha.id,
    orgId: linha.organization_id,
    orgNome: linha.org_nome || 'Prefeitura',
    socket: null,
    fase: state.creds.registered ? 'conectando' : 'aguardando_qr',
    qr: null,
    qrGeradoEm: null,
    telefone: linha.telefone || null,
    expectedPhone: linha.expected_phone || null,
    identification: linha.identification || null,
    pairingMethod: linha.pairing_method || null,
    pairingPreparedAt: linha.pairing_prepared_at || null,
    ultimoErro: null,
    clearState,
    encerramentoSolicitado: false,
    pairingCodeRequestedAt: 0,
    retryTimer: null,
    contatosSync: { estado: 'aguardando', total: 0, motivo: 'Aguardando o WhatsApp disponibilizar a agenda para esta sessão.', atualizadoEm: null },
  };
  sessoes.set(linha.id, sessao);
  await reportarSessao(sessao);

  const socket = makeWASocket({
    version,
    auth: state,
    logger: criarLoggerBaileys(sessao),
    markOnlineOnConnect: false,
    browser: ['TCS Comunicados', 'Chrome', '1.0.0'],
    connectTimeoutMs: CONNECT_TIMEOUT_MS,
    // A agenda só é recebida pelo protocolo quando o cliente permite o sync
    // completo. O painel deixa explícito esse consentimento e permite apagá-la.
    syncFullHistory: true,
  });
  sessao.socket = socket;
  registrarConfirmacoesDeCanal(sessao, socket);
  // Zera quando a conexão abre: o limite vale para falhas seguidas.
  let tentativas = tentativaReconexao;

  socket.ev.on('creds.update', () => {
    void runSessionOperation(sessao.id, async () => {
      if (!canPersistSessionCredentials(sessoes, sessao.id, sessao)) return;
      await saveCreds();
    }).catch((erro) => log('sessao', `Falha ao salvar credenciais da sessão ${sessao.id}`, erro));
  });

  socket.ev.on('contacts.upsert', (contatos) => {
    void sincronizarContatos(sessao, contatos);
  });
  socket.ev.on('contacts.update', (contatos) => {
    void sincronizarContatos(sessao, contatos);
  });
  socket.ev.on('chats.upsert', (chats) => {
    void sincronizarCanaisDoHistorico(sessao, chats);
  });
  socket.ev.on('messaging-history.set', ({ contacts, chats, syncType }) => {
    log('contatos', `${sessao.orgNome}: histórico recebido (${contacts?.length || 0} contatos, ${chats?.length || 0} conversas, tipo ${syncType ?? 'desconhecido'}).`);
    void sincronizarContatos(sessao, contacts, chats);
    void sincronizarCanaisDoHistorico(sessao, chats);
  });

  socket.ev.on('connection.update', (atualizacao) => {
    void runSessionOperation(sessao.id, async () => {
    if (sessoes.get(sessao.id) !== sessao || sessao.encerramentoSolicitado) return;
    const { connection, qr, lastDisconnect } = atualizacao;
    if (qr) {
      sessao.fase = 'aguardando_qr';
      sessao.qr = qr;
      sessao.qrGeradoEm = new Date();
      // O QR contém credencial temporária e não deve aparecer nos logs do
      // provedor. A impressão fica disponível apenas para depuração local opt-in.
      if (process.env.PRINT_QR_TERMINAL === 'true') {
        qrcodeTerminal.generate(qr, { small: true }, (codigo) => console.log(codigo));
      }
      log('sessao', `${sessao.orgNome}: QR gerado às ${sessao.qrGeradoEm.toLocaleTimeString('pt-BR')} — painel em /sessao/${sessao.id}`);
      await reportarSessao(sessao, 'awaiting_qr');
    }
    if (connection === 'connecting') {
      sessao.fase = state.creds.registered ? 'conectando' : sessao.fase;
      await reportarSessao(sessao);
    }
    if (connection === 'open') {
      tentativas = 0;
      sessao.qr = null;
      let connectedPhone = sessao.telefone;
      try {
        connectedPhone = socket.user && socket.user.id ? socket.user.id.split(':')[0].split('@')[0] : connectedPhone;
      } catch (_erro) { /* mantém telefone anterior */ }
      if (!pairingPhoneMatches(sessao.expectedPhone, connectedPhone)) {
        sessao.fase = 'desconectado';
        sessao.encerramentoSolicitado = true;
        sessao.telefone = connectedPhone;
        sessao.ultimoErro = 'A conta conectada não corresponde ao número esperado. A sessão foi encerrada por segurança.';
        await atualizarSessaoDb(sessao.id, {
          status: 'desconectado',
          telefone: connectedPhone,
          pairing_ready: false,
          atualizado_em: agoraIso(),
        });
        await reportarSessao(sessao, 'offline', sessao.ultimoErro);
        await clearState().catch((erro) => log('sessao', `Falha ao limpar credenciais divergentes ${linha.id}`, erro));
        try { await socket.logout(); } catch (_erro) { socket.end(new Error('conta divergente')); }
        removeCurrentSession(sessoes, sessao.id, sessao);
        return;
      }
      sessao.fase = 'vinculado';
      sessao.telefone = connectedPhone;
      sessao.ultimoErro = null;
      log('sessao', `${sessao.orgNome}: conta vinculada${sessao.telefone ? ` (${sessao.telefone})` : ''}`);
      await atualizarSessaoDb(sessao.id, {
        status: 'vinculado',
        telefone: sessao.telefone,
        vinculado_em: agoraIso(),
        atualizado_em: agoraIso(),
      });
      await reportarSessao(sessao, 'online', null);
      await sincronizarChats(sessao);
      setTimeout(() => {
        if (sessoes.get(sessao.id) !== sessao || sessao.fase !== 'vinculado' || sessao.contatosSync.estado !== 'aguardando') return;
        sessao.contatosSync = {
          estado: 'aguardando', total: 0,
          motivo: 'A sincronização inicial ainda não trouxe contatos. Para solicitar um novo histórico completo, reinicie o vínculo pelo painel e leia o QR novamente no WhatsApp.',
          atualizadoEm: agoraIso(),
        };
        log('contatos', `${sessao.orgNome}: aguardando histórico completo de contatos; novo pareamento pode ser necessário.`);
      }, 45_000);
    }
    if (connection === 'close') {
      if (sessao.encerramentoSolicitado) {
        removeCurrentSession(sessoes, sessao.id, sessao);
        return;
      }
      const codigo = lastDisconnect && lastDisconnect.error && lastDisconnect.error.output
        ? lastDisconnect.error.output.statusCode
        : null;
      const resultado = classifyDisconnect({
        code: codigo,
        loggedOutCode: DisconnectReason.loggedOut,
        attempt: tentativas,
        maxAttempts: MAX_RECONNECT_ATTEMPTS,
      });
      const diagnostico = describeDisconnect({ code: codigo, error: lastDisconnect?.error });
      sessao.fase = resultado.state === 'awaiting_qr'
        ? 'aguardando_qr'
        : resultado.state === 'reconnecting' ? 'reconectando' : 'desconectado';
      sessao.ultimoErro = resultado.clearCredentials
        ? 'Sessão encerrada pelo WhatsApp. Vincule o número novamente com QR Code ou código.'
        : resultado.state === 'awaiting_qr'
          ? `${diagnostico} O pareamento continua ativo e fará uma nova tentativa.`
        : resultado.retry
          ? `${diagnostico} Tentativa ${tentativas + 1} de ${MAX_RECONNECT_ATTEMPTS}.`
          : `${diagnostico} Limite de reconexões atingido; reconecte pelo painel.`;
      log('sessao', `${sessao.orgNome}: conexão fechada — ${resultado.clearCredentials ? 'requer novo vínculo' : resultado.retry ? `tentativa ${tentativas + 1}/${MAX_RECONNECT_ATTEMPTS}` : 'reconexão automática encerrada'}`);
      await reportarSessao(sessao, resultado.state);

      if (resultado.databaseStatus) {
        await atualizarSessaoDb(sessao.id, { status: resultado.databaseStatus, atualizado_em: agoraIso() });
      }
      if (resultado.clearCredentials) {
        await clearState().catch((erro) => log('sessao', `Falha ao limpar credenciais ${linha.id}`, erro));
        removeCurrentSession(sessoes, sessao.id, sessao);
      } else if (resultado.retry) {
        sessao.retryTimer = setTimeout(() => {
          iniciarSessao(linha, tentativas + 1).catch((erro) => {
            log('sessao', `Reconexão falhou ${linha.id}`, erro);
            // Sem isto a sessão fica registrada sem socket e nunca é recriada.
            const atual = sessoes.get(linha.id);
            if (atual) removeCurrentSession(sessoes, linha.id, atual);
          });
        }, resultado.delayMs);
      } else {
        removeCurrentSession(sessoes, sessao.id, sessao);
      }
    }
    }).catch((erro) => log('sessao', `Falha ao processar evento da sessão ${sessao.id}`, erro));
  });

  return sessao;
}

async function pararSessaoSemLock(id, { sair = false, runtimeState = 'paused' } = {}) {
  const sessao = sessoes.get(id);
  if (sessao) {
    sessao.encerramentoSolicitado = true;
    if (sessao.retryTimer) clearTimeout(sessao.retryTimer);
    await reportarSessao(sessao, runtimeState, runtimeState === 'offline' ? 'Serviço encerrado.' : null);
    try {
      if (sair && sessao.socket && typeof sessao.socket.logout === 'function') {
        await sessao.socket.logout();
      } else if (sessao.socket && typeof sessao.socket.end === 'function') {
        sessao.socket.end(new Error('encerrada pelo painel'));
      }
    } catch (_erro) { /* socket já fechado */ }
    if (sair && typeof sessao.clearState === 'function') {
      await sessao.clearState().catch((erro) => log('sessao', `Falha ao limpar credenciais ${id}`, erro));
    }
    removeCurrentSession(sessoes, id, sessao);
  } else if (sair) {
    const auth = await useSupabaseAuthState(supabase, id, BOT_SESSION_ENCRYPTION_KEY);
    await auth.clearState().catch((erro) => log('sessao', `Falha ao limpar credenciais inativas ${id}`, erro));
  }
  log('sessao', `Sessao ${id} ${sair ? 'desvinculada do WhatsApp' : 'desconectada pelo painel'}.`);
}

function iniciarSessao(linha, tentativaReconexao = 0) {
  return runSessionOperation(linha.id, () => iniciarSessaoSemLock(linha, tentativaReconexao));
}

function pararSessao(id, options) {
  return runSessionOperation(id, () => pararSessaoSemLock(id, options));
}

function reiniciarSessao(linha, { sair = false, runtimeState = 'awaiting_qr' } = {}) {
  return runSessionOperation(linha.id, async () => {
    const current = sessoes.get(linha.id);
    if (current && !pairingPreparationChanged(current.pairingPreparedAt, linha.pairing_prepared_at)) {
      return current;
    }
    await pararSessaoSemLock(linha.id, { sair, runtimeState });
    return iniciarSessaoSemLock(linha);
  });
}

async function garantirSessaoPreparada(sessionId, method) {
  const { data: linha, error } = await supabase
    .from('bot_sessoes')
    .select('id, organization_id, telefone, status, expected_phone, identification, pairing_method, pairing_ready, pairing_prepared_at, organizations(display_name)')
    .eq('id', sessionId)
    .maybeSingle();
  if (error) throw error;
  if (!linha) throw new Error('A sessão não existe mais.');
  if (!linha.pairing_ready || linha.pairing_method !== method) {
    throw new Error('Prepare novamente o número e o método de conexão.');
  }

  const atual = sessoes.get(sessionId);
  if (!atual || pairingPreparationChanged(atual.pairingPreparedAt, linha.pairing_prepared_at)) {
    log('sessao', `Aplicando nova preparação de pareamento para a sessão ${sessionId}.`);
    const sessaoLinha = { ...linha, org_nome: linha.organizations?.display_name };
    if (atual) await reiniciarSessao(sessaoLinha, { sair: true });
    else await iniciarSessao(sessaoLinha);
  }

  const sessao = sessoes.get(sessionId);
  if (!sessao?.socket) throw new Error('A sessão ainda está iniciando. Aguarde alguns segundos e tente novamente.');
  return sessao;
}

// Descobre sessões novas no painel, encerra as desativadas e mantém nomes das orgs.
async function gerenciarSessoes() {
  const { data: linhas, error } = await supabase
    .from('bot_sessoes')
    .select('id, organization_id, telefone, status, acao_pendente, expected_phone, identification, pairing_method, pairing_ready, pairing_prepared_at, organizations(display_name)');
  if (error) {
    log('db', 'Falha ao listar sessoes', error);
    return;
  }
  const ativas = new Set();
  for (const linha of linhas || []) {
    if (linha.acao_pendente === 'sair') {
      await pararSessao(linha.id, { sair: true });
      await atualizarSessaoDb(linha.id, {
        status: 'desconectado',
        acao_pendente: null,
        atualizado_em: agoraIso(),
      });
      continue;
    }
    if (!['aguardando_qr', 'vinculado'].includes(linha.status)) {
      if (sessoes.has(linha.id)) {
        await pararSessao(linha.id, { runtimeState: linha.status === 'banido' ? 'banned' : 'paused' });
      }
      continue;
    }
    if (!linha.pairing_ready && linha.status !== 'vinculado') {
      if (sessoes.has(linha.id)) await pararSessao(linha.id, { runtimeState: 'paused' });
      continue;
    }
    ativas.add(linha.id);
    const orgNome = linha.organizations && linha.organizations.display_name;
    const existente = sessoes.get(linha.id);
    if (existente) {
      if (pairingPreparationChanged(existente.pairingPreparedAt, linha.pairing_prepared_at)) {
        await reiniciarSessao({ ...linha, org_nome: orgNome }, { sair: true }).catch((erro) => {
          log('startup', `Falha ao reiniciar pareamento da sessão ${linha.id}`, erro);
        });
        continue;
      }
      if (orgNome) existente.orgNome = orgNome;
      if (linha.telefone) existente.telefone = linha.telefone;
      existente.expectedPhone = linha.expected_phone || existente.expectedPhone;
      existente.identification = linha.identification || existente.identification;
      existente.pairingMethod = linha.pairing_method || existente.pairingMethod;
    } else {
      iniciarSessao({ ...linha, org_nome: orgNome }).catch((erro) => {
        log('startup', `Falha ao iniciar sessao ${linha.id}`, erro);
      });
    }
  }
  for (const id of [...sessoes.keys()]) {
    if (!ativas.has(id)) await pararSessao(id);
  }
}

// Sessões prontas de uma organização que enxergam o chat (fallback em sequência).
async function candidatosDoChat(orgId, chatId) {
  const { data, error } = await supabase
    .from('bot_chats')
    .select('sessao_id, bot_sessoes(telefone, organization_id, status, atualizado_em)')
    .eq('chat_id', chatId)
    .neq('bot_sessoes.status', 'banido');
  if (error || !data) return [];
  return data
    .filter((item) => {
      const s = item.bot_sessoes;
      return s && s.organization_id === orgId && s.status === 'vinculado';
    })
    .sort((a, b) => String(b.bot_sessoes.atualizado_em).localeCompare(String(a.bot_sessoes.atualizado_em)))
    .map((item) => ({ sessaoId: item.sessao_id, telefone: item.bot_sessoes.telefone || 'sem número' }));
}

async function processarFila() {
  const { data: pendentes, error } = await supabase.rpc('bot_claim_pending_deliveries', {
    p_worker_id: WORKER_ID,
    p_limit: 5,
  });
  if (error) {
    log('fila', 'Falha ao consultar fila', error);
    return;
  }
  for (const item of pendentes || []) {
    const { data: canal } = await supabase
      .from('canais_externos')
      .select('id, nome, chat_id, organization_id')
      .eq('id', item.canal_id)
      .maybeSingle();
    if (!canal || !canal.chat_id) {
      await finalizarEnvio(item.id, null, 'falhou', 'Comunidade sem chat vinculado no painel.', []);
      continue;
    }
    const { data: comunicado } = await supabase
      .from('comunicados')
      .select('titulo, conteudo, severidade, status, organization_id')
      .eq('id', item.comunicado_id)
      .maybeSingle();
    if (!comunicado || !['publicado', 'arquivado'].includes(comunicado.status)) {
      await finalizarEnvio(item.id, null, 'falhou', 'Comunicado não está publicado.', []);
      continue;
    }
    if (!sameOrganization(canal.organization_id, comunicado.organization_id)) {
      await finalizarEnvio(
        item.id,
        null,
        'falhou',
        'Entrega bloqueada: comunicado e comunidade pertencem a organizações diferentes.',
        [],
      );
      log('seguranca', `Entrega ${item.id} bloqueada por divergencia de organizacao.`);
      continue;
    }
    const { data: org } = await supabase
      .from('organizations')
      .select('display_name')
      .eq('id', canal.organization_id)
      .maybeSingle();

    const candidatos = await candidatosDoChat(canal.organization_id, canal.chat_id);
    if (candidatos.length === 0) {
      await devolverEnvioParaFila(item.id, 'Aguardando um número desta organização reconectar ao WhatsApp.');
      continue;
    }

    const texto = textoComunicado(comunicado, org && org.display_name);
    const tentativas = [];
    let sucesso = null;
    let enviosTentados = 0;
    let incerto = false;
    for (const candidato of candidatos) {
      const sessao = sessoes.get(candidato.sessaoId);
      if (!sessao || sessao.fase !== 'vinculado' || !sameOrganization(canal.organization_id, sessao.orgId)) {
        tentativas.push({ telefone: candidato.telefone, erro: 'sessão não está conectada agora' });
        continue;
      }
      try {
        enviosTentados += 1;
        await sessao.socket.sendMessage(canal.chat_id, { text: texto });
        sucesso = candidato;
        break;
      } catch (erro) {
        const mensagem = String((erro && erro.message) || erro).slice(0, 200);
        tentativas.push({ telefone: candidato.telefone, erro: mensagem });
        log('envio', `Falha com ${candidato.telefone} em "${canal.nome}"`, erro);
        // Tempo esgotado não prova que não saiu: tentar outro número duplicaria.
        if (isDeliveryUncertain(erro)) {
          incerto = true;
          break;
        }
      }
    }

    const resultado = incerto ? 'incerto' : classifyDeliveryOutcome({ success: Boolean(sucesso), attemptedSends: enviosTentados });
    if (resultado === 'enviado' && sucesso) {
      await finalizarEnvio(item.id, sucesso.sessaoId, 'enviado', null, tentativas);
      log('envio', `Enviado em "${canal.nome}" pelo número ${sucesso.telefone}${tentativas.length ? ` (após ${tentativas.length} falha${tentativas.length === 1 ? '' : 's'})` : ''}`);
    } else if (resultado === 'incerto') {
      await finalizarEnvio(item.id, null, 'incerto', 'Sem confirmação do WhatsApp. Confira no grupo antes de reenviar.', tentativas);
    } else if (resultado === 'pendente') {
      await devolverEnvioParaFila(item.id, 'Aguardando a conexão de um número autorizado para este grupo.');
    } else {
      await finalizarEnvio(item.id, null, 'falhou', tentativas.map((t) => `${t.telefone}: ${t.erro}`).join(' | ').slice(0, 500), tentativas);
    }
  }
}

async function devolverEnvioParaFila(envioId, motivo) {
  const { error } = await supabase
    .from('canal_envios')
    .update({
      status: 'pendente',
      erro: motivo,
      processing_started_at: null,
      worker_id: null,
      bot_atualizado_em: agoraIso(),
    })
    .eq('id', envioId)
    .eq('worker_id', WORKER_ID);
  if (error) log('fila', `Falha ao devolver envio ${envioId} para a fila`, error);
}

async function finalizarEnvio(envioId, sessaoId, status, erro, tentativas) {
  const { error } = await supabase
    .from('canal_envios')
    .update({
      status,
      sessao_id: sessaoId,
      erro: erro || null,
      tentativas: tentativas && tentativas.length ? tentativas : null,
      enviado_em: status === 'enviado' ? agoraIso() : null,
      bot_atualizado_em: agoraIso(),
      processing_started_at: null,
    })
    .eq('id', envioId)
    .eq('worker_id', WORKER_ID);
  if (error) log('db', `Falha ao finalizar envio ${envioId}`, error);
}

// ---------------------------------------------------------------------------
// HTTP: lista de números + QR por sessão (contrato igual ao anterior).
// ---------------------------------------------------------------------------

const app = express();

app.disable('x-powered-by');
app.use((req, res, next) => {
  const origin = req.get('origin');
  if (isAllowedDashboardOrigin(origin, DASHBOARD_ORIGINS)) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Vary', 'Origin');
    res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  }
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'no-referrer');
  if (req.method === 'OPTIONS') res.sendStatus(204);
  else next();
});
app.use(express.json({ limit: '2kb' }));

function authorizeSession({ manage = false } = {}) {
  return async (req, res, next) => {
    const authorization = req.get('authorization') || '';
    const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ ok: false, motivo: 'Autenticação necessária.' });
      return;
    }
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser(token);
      if (authError || !authData || !authData.user) {
        res.status(401).json({ ok: false, motivo: 'Sessão do painel inválida.' });
        return;
      }
      const { data: allowed, error: accessError } = await supabase.rpc('bot_authorize_session_access', {
        p_session_id: req.params.id,
        p_user_id: authData.user.id,
        p_manage: manage,
      });
      if (accessError || allowed !== true) {
        res.status(403).json({ ok: false, motivo: 'Acesso negado para esta organização.' });
        return;
      }
      next();
    } catch (error) {
      log('seguranca', 'Falha ao validar acesso HTTP.', error);
      res.status(503).json({ ok: false, motivo: 'Não foi possível validar o acesso agora.' });
    }
  };
}

const canReadSession = authorizeSession();
const canManageSession = authorizeSession({ manage: true });

// Liveness do processo. Depender do Supabase aqui faz a hospedagem reiniciar o
// bot (e derrubar as sessões) quando só o banco está fora.
app.get('/healthz', (_req, res) => {
  const heartbeat = heartbeatHealth.snapshot();
  res.set('Cache-Control', 'no-store');
  res.status(200).json({
    ok: true,
    database: heartbeat.ok,
    heartbeat: {
      lastSuccessAt: heartbeat.lastSuccessAt,
      ageMs: heartbeat.ageMs,
    },
  });
});

app.get('/status', (_req, res) => {
  res.json({ ok: true, version: BOT_VERSION, startedAt: STARTED_AT });
});

app.get('/sessao/:id/status', canReadSession, (req, res) => {
  const sessao = sessoes.get(req.params.id);
  if (!sessao) {
    res.status(404).json({ fase: 'nao_encontrada', telefone: null, ultimoErro: 'Sessão não encontrada no bot — gere o QR novamente no painel.' });
    return;
  }
  res.json({
    fase: sessao.fase,
    telefone: sessao.telefone,
    qrPresente: Boolean(sessao.qr),
    qrGeradoEm: sessao.qrGeradoEm ? sessao.qrGeradoEm.toISOString() : null,
    ultimoErro: sessao.ultimoErro,
  });
});

app.delete('/sessao/:id', canManageSession, async (req, res) => {
  const sessionId = req.params.id;

  try {
    try {
      await pararSessao(sessionId, { sair: true });
    } catch (error) {
      log('sessao', `Falha ao encerrar sessão ${sessionId}; a exclusão removerá as credenciais restantes.`, error);
      const activeSession = sessoes.get(sessionId);
      if (activeSession) {
        activeSession.encerramentoSolicitado = true;
        try { activeSession.socket?.end?.(new Error('sessão removida pelo painel')); } catch (_error) { /* socket encerrado */ }
        removeCurrentSession(sessoes, sessionId, activeSession);
      }
    }

    const { data, error } = await supabase
      .from('bot_sessoes')
      .delete()
      .eq('id', sessionId)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ ok: false, motivo: 'Esta sessão já foi removida.' });
      return;
    }

    res.set('Cache-Control', 'no-store');
    res.json({ ok: true });
  } catch (error) {
    log('sessao', `Falha ao remover sessão ${sessionId}`, error);
    res.status(502).json({ ok: false, motivo: 'Não foi possível remover este número. Tente novamente.' });
  }
});

app.post('/sessao/:id/pairing-code', canManageSession, async (req, res) => {
  let sessao;
  try {
    sessao = await garantirSessaoPreparada(req.params.id, 'code');
  } catch (erro) {
    res.status(409).json({ ok: false, motivo: erro.message || 'Não foi possível preparar a sessão.' });
    return;
  }
  if (sessao.fase === 'vinculado' || sessao.socket.authState?.creds?.registered) {
    res.status(409).json({ ok: false, motivo: 'Este número já possui vínculo ativo.' });
    return;
  }

  const telefone = normalizePairingPhone(req.body?.phone);
  if (!telefone) {
    res.status(400).json({ ok: false, motivo: 'Informe um telefone brasileiro válido com DDD.' });
    return;
  }
  if (typeof sessao.socket.requestPairingCode !== 'function') {
    res.status(501).json({ ok: false, motivo: 'Vinculação por código indisponível nesta versão do WhatsApp.' });
    return;
  }
  if (Date.now() - sessao.pairingCodeRequestedAt < PAIRING_CODE_COOLDOWN_MS) {
    res.status(429).json({ ok: false, motivo: 'Aguarde alguns segundos antes de solicitar outro código.' });
    return;
  }

  try {
    sessao.pairingCodeRequestedAt = Date.now();
    const codigo = await sessao.socket.requestPairingCode(telefone);
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, code: formatPairingCode(codigo) });
  } catch (erro) {
    sessao.pairingCodeRequestedAt = 0;
    log('sessao', `Falha ao gerar código de vinculação para a sessão ${sessao.id}`, erro);
    res.status(502).json({ ok: false, motivo: 'O WhatsApp não gerou o código. Aguarde o QR aparecer e tente novamente.' });
  }
});

app.post('/sessao/:id/restart-pairing', canManageSession, async (req, res) => {
  const sessionId = req.params.id;
  try {
    const result = await runSessionOperation(sessionId, async () => {
      const { data: linha, error } = await supabase
        .from('bot_sessoes')
        .select('id, organization_id, telefone, status, expected_phone, identification, pairing_method, pairing_ready, pairing_prepared_at, organizations(display_name)')
        .eq('id', sessionId)
        .maybeSingle();
      if (error) throw error;
      if (!linha) return { status: 404, motivo: 'A sessão não existe mais.' };
      if (!linha.pairing_ready || linha.pairing_method !== 'qr') {
        return { status: 409, motivo: 'Prepare novamente o número e o método de conexão.' };
      }

      await pararSessaoSemLock(sessionId, { sair: true, runtimeState: 'awaiting_qr' });
      const { data: updated, error: updateError } = await supabase
        .from('bot_sessoes')
        .update({
          status: 'aguardando_qr',
          telefone: null,
          vinculado_em: null,
          atualizado_em: agoraIso(),
        })
        .eq('id', sessionId)
        .select('id')
        .maybeSingle();
      if (updateError) throw updateError;
      if (!updated) throw new Error('A sessão deixou de existir durante o reinício.');

      await iniciarSessaoSemLock({
        ...linha,
        telefone: null,
        status: 'aguardando_qr',
        org_nome: linha.organizations?.display_name,
      });
      return { status: 202 };
    });

    if (result.status === 404) {
      res.status(404).json({ ok: false, motivo: 'A sessão não existe mais.' });
      return;
    }
    if (result.status === 409) {
      res.status(409).json({ ok: false, motivo: result.motivo });
      return;
    }
    res.status(202).set('Cache-Control', 'no-store').json({ ok: true, state: 'starting' });
  } catch (error) {
    log('sessao', `Falha ao reiniciar pareamento ${sessionId}`, error);
    res.status(502).json({ ok: false, motivo: 'Não foi possível reiniciar o pareamento agora.' });
  }
});

app.post('/sessao/:id/transmissao', canManageSession, async (req, res) => {
  const sessao = sessoes.get(req.params.id);
  if (!sessao || sessao.fase !== 'vinculado' || !sessao.socket?.user?.id) {
    res.status(409).json({ ok: false, motivo: 'Conecte um número da organização antes de criar a sala de transmissão.' });
    return;
  }

  const nome = String(req.body?.name || '').trim();
  const descricao = String(req.body?.description || '').trim();
  if (nome.length < 3 || nome.length > 80 || descricao.length > 280) {
    res.status(400).json({ ok: false, motivo: 'Informe um nome entre 3 e 80 caracteres e uma descrição de até 280 caracteres.' });
    return;
  }
  if (typeof sessao.socket.newsletterCreate !== 'function') {
    res.status(501).json({ ok: false, motivo: 'Esta versão do WhatsApp não permite criar canais oficiais de transmissão.' });
    return;
  }

  try {
    const iniciadoEm = Date.now();
    let canal;
    try {
      canal = normalizarRespostaCriacaoCanal(await sessao.socket.newsletterCreate(nome, descricao || undefined));
    } catch (erroCriacao) {
      // Algumas versões do WhatsApp confirmam a criação por notificação MEX,
      // mas devolvem uma resposta vazia que o Baileys 6.7.24 não consegue ler.
      // Antes de informar erro (ou permitir outra tentativa), consultamos os
      // canais recém-criados para evitar criar duplicatas.
      canal = await recuperarCanalCriado(sessao, nome, iniciadoEm);
      if (!canal) {
        // O erro de stream 515 pode ocorrer depois que o WhatsApp já aceitou a
        // criação. Não induzimos o usuário a repetir e criar Canal duplicado:
        // o evento/histórico fará a confirmação assim que o protocolo entregar
        // o identificador ao bot.
        const ambiguo = /(?:stream errored out|\b515\b|timeout|unexpected)/i.test(String(erroCriacao?.message || erroCriacao));
        if (ambiguo) {
          log('transmissao', `Criação de Canal ${nome} aguardando confirmação do WhatsApp.`);
          res.status(202).set('Cache-Control', 'no-store').json({
            ok: true,
            pending: true,
            chat_id: null,
            nome,
            invite_url: null,
            motivo: 'O WhatsApp aceitou a criação, mas ainda não devolveu o identificador ao bot. Aguarde alguns segundos e atualize a página; não crie novamente.',
          });
          return;
        }
        throw erroCriacao;
      }
      log('transmissao', `Canal ${canal.id} confirmado após resposta incompleta do WhatsApp.`);
    }
    if (!isBroadcastRoomJid(canal?.id)) {
      res.status(502).json({ ok: false, motivo: 'O WhatsApp não confirmou a criação de um canal oficial.' });
      return;
    }

    const { error } = await supabase.from('bot_chats').upsert({
      sessao_id: sessao.id,
      chat_id: canal.id,
      nome,
      tipo: 'transmissao',
      comunidade_id: null,
      comunidade_nome: null,
      total_admins: 1,
      total_participantes: Number.isFinite(canal.subscribers) ? canal.subscribers : 0,
      visto_em: agoraIso(),
    }, { onConflict: 'sessao_id,chat_id' });
    if (error) throw error;

    res.set('Cache-Control', 'no-store');
    res.json({
      ok: true,
      chat_id: canal.id,
      nome,
      invite_url: typeof canal.invite === 'string' && canal.invite
        ? `https://whatsapp.com/channel/${encodeURIComponent(canal.invite)}`
        : null,
    });
  } catch (erro) {
    log('transmissao', `Falha ao criar sala de transmissão na sessão ${sessao.id}`, erro);
    res.status(502).json({ ok: false, motivo: 'O WhatsApp não conseguiu criar a sala de transmissão. Tente novamente.' });
  }
});

app.get('/sessao/:id/contatos/status', canReadSession, (req, res) => {
  const sessao = sessoes.get(req.params.id);
  if (!sessao) {
    res.status(404).json({ ok: false, estado: 'offline', motivo: 'Sessão não está ativa no bot.' });
    return;
  }
  res.set('Cache-Control', 'no-store').json({ ok: true, ...(sessao.contatosSync || { estado: 'aguardando', total: 0, motivo: null, atualizadoEm: null }) });
});

// Teste controlado: publica apenas texto em um Canal já confirmado e vinculado
// à mesma sessão. Não é chamado automaticamente pela fila de comunicados.
app.post('/sessao/:id/transmissao/teste', canManageSession, async (req, res) => {
  const sessao = sessoes.get(req.params.id);
  if (!sessao || sessao.fase !== 'vinculado' || !sessao.socket?.user?.id) {
    res.status(409).json({ ok: false, motivo: 'Conecte o número antes de testar o Canal.' });
    return;
  }
  const chatId = String(req.body?.chat_id || '').trim();
  const texto = String(req.body?.text || '').trim();
  if (!isBroadcastRoomJid(chatId) || texto.length < 1 || texto.length > 1_000) {
    res.status(400).json({ ok: false, motivo: 'Informe um Canal válido e uma mensagem de teste de até 1.000 caracteres.' });
    return;
  }
  try {
    const { data: canal, error } = await supabase
      .from('bot_chats')
      .select('chat_id, tipo')
      .eq('sessao_id', sessao.id)
      .eq('chat_id', chatId)
      .eq('tipo', 'transmissao')
      .maybeSingle();
    if (error) throw error;
    if (!canal) {
      res.status(404).json({ ok: false, motivo: 'Este Canal ainda não foi confirmado pelo WhatsApp nesta conta.' });
      return;
    }
    await sessao.socket.sendMessage(chatId, { text: texto });
    log('transmissao', `Teste de texto enviado ao Canal ${chatId}.`);
    res.set('Cache-Control', 'no-store').json({ ok: true });
  } catch (erro) {
    log('transmissao', `Falha ao enviar teste ao Canal ${chatId}`, erro);
    res.status(502).json({ ok: false, motivo: 'O WhatsApp não confirmou o envio do texto de teste ao Canal.' });
  }
});

// Verificação SEM falso positivo: conexão aberta + usuário autenticado + leitura
// real dos grupos via protocolo (groupFetchAllParticipating).
app.get('/sessao/:id/verify', canReadSession, async (req, res) => {
  const sessao = sessoes.get(req.params.id);
  if (!sessao) {
    res.status(404).json({ conectado: false, motivo: 'Sessão não encontrada no bot.' });
    return;
  }
  try {
    const usuario = sessao.socket.user;
    const conectado = sessao.fase === 'vinculado' && Boolean(usuario && usuario.id);
    let totalChats = 0;
    if (conectado) {
      const grupos = await sessao.socket.groupFetchAllParticipating();
      totalChats = Object.keys(grupos || {}).length;
    }
    res.json({
      conectado: conectado && totalChats >= 0 && usuario != null,
      estado: conectado ? 'CONNECTED' : sessao.fase,
      telefone: sessao.telefone,
      totalChats,
    });
  } catch (erro) {
    res.json({ conectado: false, estado: 'INDISPONIVEL', telefone: sessao.telefone, totalChats: 0, motivo: String((erro && erro.message) || erro).slice(0, 200) });
  }
});

// Criação de grupo pela web. Com ?comunidade=<jid> tenta criar DENTRO da
// Comunidade; se a biblioteca não suportar sub-grupo, devolve orientação
// clara para criar no celular (Comunidade → Novo grupo) e sincronizar.
app.get('/sessao/:id/criar-grupo', canManageSession, async (req, res) => {
  const sessao = sessoes.get(req.params.id);
  const nome = String(req.query.nome || '').trim();
  const comunidade = String(req.query.comunidade || '').trim();
  if (!sessao || sessao.fase !== 'vinculado') {
    res.status(409).json({ ok: false, motivo: 'Número não está vinculado agora.' });
    return;
  }
  if (nome.length < 3 || nome.length > 80) {
    res.status(400).json({ ok: false, motivo: 'Nome do grupo deve ter entre 3 e 80 caracteres.' });
    return;
  }
  try {
    let grupo = null;
    if (comunidade) {
      // groupCreate(title, participants, parentNodeId?) — suporte a sub-grupo
      // de Comunidade varia por versão; detectamos pela assinatura.
      if (typeof sessao.socket.groupCreate === 'function' && sessao.socket.groupCreate.length >= 3) {
        grupo = await sessao.socket.groupCreate(nome, [], comunidade);
      } else {
        res.status(501).json({
          ok: false,
          motivo: 'Criar grupo dentro da Comunidade não é suportado nesta versão da biblioteca. Crie no celular (Comunidade → Novo grupo), depois use "Já criei — sincronizar agora" e selecione o grupo.',
        });
        return;
      }
    } else {
      grupo = await sessao.socket.groupCreate(nome, []);
    }
    if (!grupo || !grupo.id) {
      res.status(500).json({ ok: false, motivo: 'O WhatsApp não devolveu o identificador do grupo.' });
      return;
    }
    await supabase
      .from('bot_chats')
      .upsert(
        {
          sessao_id: sessao.id,
          chat_id: grupo.id,
          nome,
          tipo: 'grupo',
          comunidade_id: comunidade || null,
          comunidade_nome: comunidade ? 'Comunidade WhatsApp' : null,
          total_admins: 1,
          total_participantes: 1,
          visto_em: agoraIso(),
        },
        { onConflict: 'sessao_id,chat_id' },
      );
    log('grupo', `Grupo "${nome}" criado por ${sessao.telefone} (${grupo.id})${comunidade ? ` na comunidade ${comunidade}` : ''}`);
    res.json({ ok: true, chat_id: grupo.id, nome });
  } catch (erro) {
    res.status(500).json({ ok: false, motivo: String((erro && erro.message) || erro).slice(0, 200) });
  }
});

// Força a sincronização de chats da sessão.
app.get('/sessao/:id/sincronizar', canManageSession, async (req, res) => {
  const sessao = sessoes.get(req.params.id);
  if (!sessao || sessao.fase !== 'vinculado') {
    res.status(409).json({ ok: false, motivo: 'Número não está vinculado agora.' });
    return;
  }
  await sincronizarChats(sessao);
  res.json({ ok: true });
});

// Compatibilidade (era do whatsapp-web.js): apenas sincroniza.
app.get('/sessao/:id/recuperar', canManageSession, async (req, res) => {
  const sessao = sessoes.get(req.params.id);
  if (!sessao || sessao.fase !== 'vinculado') {
    res.status(409).json({ ok: false, motivo: 'Número não está vinculado agora.' });
    return;
  }
  await sincronizarChats(sessao);
  res.json({ ok: true, clicado: 'n/a (Baileys)', sincronizou: true });
});

function paginaQr(sessao) {
  const pronto = sessao.fase === 'vinculado';
  const hora = sessao.qrGeradoEm ? sessao.qrGeradoEm.toLocaleTimeString('pt-BR') : '—';
  return `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TCS — Vincular número · ${sessao.orgNome}</title>
<meta http-equiv="refresh" content="5">
<style>
  body{font-family:system-ui,sans-serif;background:#0b1120;color:#e2e8f0;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0}
  .card{background:#111a2e;border:1px solid #1e293b;border-radius:16px;padding:32px;max-width:420px;text-align:center}
  h1{font-size:18px;margin:0 0 8px}
  p{font-size:13px;color:#94a3b8;margin:6px 0}
  img{border-radius:12px;background:#fff;padding:8px;margin:16px 0}
  .ok{color:#4ade80;font-weight:600}
  .erro{color:#f87171}
  a{color:#7dd3fc}
</style></head><body><div class="card">
<h1>TCS — Vincular número</h1>
<p>Prefeitura: <b>${sessao.orgNome}</b></p>
<p>Estado: <b>${sessao.fase}</b>${sessao.telefone ? ` · ${sessao.telefone}` : ''}</p>
${pronto ? '<p class="ok">Conta vinculada. Este número já pode disparar para as comunidades da prefeitura.</p>' : ''}
${sessao.ultimoErro ? `<p class="erro">Último erro: ${sessao.ultimoErro}</p>` : ''}
${sessao.qr ? `<img src="/qr/${sessao.id}" alt="QR Code do WhatsApp"><p>QR gerado às <b>${hora}</b> — escaneie em até 20 segundos; a página renova sozinha.</p><p>Abra o WhatsApp &gt; Aparelhos conectados &gt; Conectar aparelho — com o celular do número desta prefeitura.</p>` : '<p>Aguardando QR Code…</p>'}
<p style="margin-top:16px"><a href="/">← todos os números</a></p>
</div></body></html>`;
}

app.get('/qr/:id', canReadSession, async (req, res) => {
  let sessao;
  try {
    sessao = await garantirSessaoPreparada(req.params.id, 'qr');
  } catch (erro) {
    res.status(409).json({ ok: false, code: 'session_not_ready', motivo: erro.message || 'Não foi possível preparar a sessão.' });
    return;
  }
  if (sessao.fase === 'vinculado') {
    res.status(409).json({ ok: false, code: 'already_linked', motivo: 'A conta já está conectada.' });
    return;
  }
  if (sessao.qrGeradoEm && Date.now() - sessao.qrGeradoEm.getTime() > 30_000) {
    res.status(410).json({ ok: false, code: 'qr_expired', motivo: 'O QR Code expirou e será renovado.' });
    return;
  }
  if (!sessao.qr) {
    res.status(425).json({ ok: false, code: 'qr_pending', motivo: 'O WhatsApp ainda está preparando o QR Code.' });
    return;
  }
  try {
    const dataUrl = await QRCode.toDataURL(sessao.qr, { margin: 1, width: 320 });
    const base64 = dataUrl.split(',')[1];
    res.set('Cache-Control', 'no-store');
    res.type('img/png');
    res.end(Buffer.from(base64, 'base64'));
  } catch (_erro) {
    res.status(502).json({ ok: false, code: 'qr_generation_failed', motivo: 'O serviço não conseguiu renderizar o QR Code.' });
  }
});

app.get('/sessao/:id', canReadSession, (_req, res) => {
  res.type('text').send('Use o painel TCS para visualizar este QR Code com segurança.');
});

app.get('/', (_req, res) => {
  res.json({ service: 'TCS WhatsApp Bot', ok: true });
});

const executarGerenciamentoSessoes = createSingleFlight(() => gerenciarSessoes());
const executarFila = createSingleFlight(() => processarFila());
const executarHeartbeat = createSingleFlight(async () => {
  await reportarWorker('online');
  await Promise.all([...sessoes.values()].map((sessao) => reportarSessao(sessao)));
});

setInterval(() => {
  executarGerenciamentoSessoes().catch((erro) => log('sessoes', 'Erro no ciclo de sessões', erro));
}, POLL_MS);

setInterval(() => {
  executarFila().catch((erro) => log('fila', 'Erro no ciclo da fila', erro));
}, POLL_MS);

// Publica comunicados agendados vencidos mesmo sem ninguém com tela aberta.
setInterval(() => {
  supabase.rpc('portal_publish_due_comunicados')
    .then(({ data, error }) => {
      if (!error && typeof data === 'number' && data > 0) {
        log('agenda', `${data} comunicado(s) agendado(s) publicado(s) agora`);
      }
    })
    .catch(() => null);
}, 30_000);

setInterval(() => {
  for (const sessao of sessoes.values()) {
    if (sessao.fase === 'vinculado') {
      sincronizarChats(sessao).catch(() => null);
    }
  }
}, CHAT_SYNC_MS);

setInterval(() => {
  executarHeartbeat().catch((erro) => log('heartbeat', 'Falha no ciclo de heartbeat', erro));
}, HEARTBEAT_MS);

const server = app.listen(PORT, '0.0.0.0', () => {
  log('http', `Serviço do bot disponível na porta ${PORT} (números e QR por sessão)`);
  reportarWorker('online').catch(() => null);
});

let encerrando = false;
async function encerrar(signal) {
  if (encerrando) return;
  encerrando = true;
  log('shutdown', `${signal}: encerrando conexões com segurança`);
  server.close();
  await Promise.all([...sessoes.keys()].map((id) => pararSessao(id, { runtimeState: 'offline' })));
  await reportarWorker('stopping');
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGTERM', () => void encerrar('SIGTERM'));
process.on('SIGINT', () => void encerrar('SIGINT'));
