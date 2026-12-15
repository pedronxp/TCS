// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';
import { ConsoleComunicadosPage } from './ConsoleComunicadosPage';
import { ConsoleComunicadoOrgPage } from './ConsoleComunicadoOrgPage';
import { ConsoleWhatsAppCommunitiesPage } from './ConsoleWhatsAppCommunitiesPage';

const moduleState = vi.hoisted(() => ({ WHATSAPP_ENABLED: true }));
vi.mock('@/config/modules', () => moduleState);

const mocks = vi.hoisted(() => ({
  fetchOrgsComunicadosConsole: vi.fn(),
  fetchComunicadosOrgConsole: vi.fn(),
  fetchBotOnline: vi.fn(),
  removerSessaoBot: vi.fn(),
  salvarComunicadoConsole: vi.fn(),
  definirStatusComunicadoConsole: vi.fn(),
  dispararBotConsole: vi.fn(),
}));

// Preferência "mostrar tutorial": sem supressão, o tutorial abriria sozinho se `autoOpen` não fosse desligado.
vi.mock('@/lib/tutorials', () => ({
  getTutorialPreference: vi.fn().mockResolvedValue({ suppressed: false, completed: false }),
  saveTutorialPreference: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/comunicados', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/comunicados')>()),
  fetchOrgsComunicadosConsole: mocks.fetchOrgsComunicadosConsole,
  fetchComunicadosOrgConsole: mocks.fetchComunicadosOrgConsole,
  fetchBotOnline: mocks.fetchBotOnline,
  removerSessaoBot: mocks.removerSessaoBot,
  salvarComunicadoConsole: mocks.salvarComunicadoConsole,
  definirStatusComunicadoConsole: mocks.definirStatusComunicadoConsole,
  dispararBotConsole: mocks.dispararBotConsole,
}));

const orgResumo = {
  organizationId: 'org-1',
  organizationName: 'Prefeitura de Cataguases',
  municipality: 'Cataguases',
  comunicadosPublicados: 1,
  comunidadesAtivas: 1,
  numerosVinculados: 1,
  enviosPendentes: 0,
  enviosFalhas: 1,
};

const orgDetalhe = {
  organization: { id: 'org-1', name: 'Prefeitura de Cataguases', municipality: 'Cataguases' },
  sessoes: [
    { id: 's-1', telefone: '55****9001', status: 'vinculado', vinculadoPorNome: 'Owner', vinculadoEm: '2026-08-22T10:00:00Z', totalChats: 4 },
  ],
  chats: [
    { chatId: '1203@g.us', nome: 'Anúncios · Cataguases', tipo: 'grupo', sessaoTelefone: '55****9001', totalAdmins: 2, totalParticipantes: 157, vistoEm: '2026-08-22T10:05:00Z' },
    { chatId: '1204@g.us', nome: 'Avisos do Centro', tipo: 'grupo', comunidadeId: 'community-1', comunidadeNome: 'Bairros de Cataguases', sessaoTelefone: '55****9001', totalAdmins: 2, totalParticipantes: 84, vistoEm: '2026-08-22T10:05:00Z' },
  ],
  canais: [
    { id: 'k-1', nome: 'Comunidade Cataguases', chatId: '1203@g.us', ativo: true, totalEnvios: 2 },
    { id: 'k-2', nome: 'Grupo Centro', chatId: '1204@g.us', ativo: true, totalEnvios: 0 },
  ],
  comunicados: [
    {
      id: 'com-1',
      titulo: 'Aviso de enchente',
      severidade: 'emergencia',
      status: 'publicado',
      publicadoEm: '2026-08-22T09:00:00Z',
      publicarEm: null,
      expiraEm: null,
      criadoEm: '2026-08-22T08:00:00Z',
      envios: [
        { canalId: 'k-1', canalNome: 'Comunidade Cataguases', status: 'enviado', origem: 'bot', erro: null, enviadoEm: '2026-08-22T09:01:00Z', registradoPorNome: null, sessaoTelefone: '55****9001', tentativas: [{ telefone: '55****9002', erro: 'sessão não está conectada agora' }] },
      ],
    },
  ],
};

function renderPage(entry: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/app/comunicacoes" element={<ConsoleComunicadosPage />} />
          <Route path="/app/comunicacoes/:orgId" element={<ConsoleComunicadoOrgPage />} />
          <Route path="/app/whatsapp/:orgId" element={<ConsoleComunicadoOrgPage mode="whatsapp" backTo="/app/whatsapp" backLabel="WhatsApp Bot" />} />
          <Route path="/app/whatsapp/:orgId/comunidades" element={<ConsoleWhatsAppCommunitiesPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('comunicados no console interno', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    moduleState.WHATSAPP_ENABLED = true;
    mocks.fetchOrgsComunicadosConsole.mockReset().mockResolvedValue([orgResumo]);
    mocks.fetchComunicadosOrgConsole.mockReset().mockResolvedValue(orgDetalhe);
    mocks.fetchBotOnline.mockReset().mockResolvedValue(true);
    mocks.removerSessaoBot.mockReset().mockResolvedValue(undefined);
    mocks.salvarComunicadoConsole.mockReset().mockResolvedValue('com-new');
    mocks.definirStatusComunicadoConsole.mockReset().mockResolvedValue(undefined);
    mocks.dispararBotConsole.mockReset().mockResolvedValue(1);
  });
  afterEach(cleanup);

  it('lista prefeituras e o clique abre o espaço da prefeitura', async () => {
    const user = userEvent.setup();
    renderPage('/app/comunicacoes');
    expect(await screen.findByRole('heading', { name: 'Comunicados', level: 1 })).toBeVisible();
    const link = await screen.findByRole('link', { name: 'Abrir operação de Prefeitura de Cataguases' });
    expect(link).toBeVisible();
    await user.click(link);
    // A navegação leva ao espaço da prefeitura com o título dela em destaque e a mesma lista ao lado.
    expect(await screen.findByRole('heading', { name: 'Prefeitura de Cataguases', level: 2 })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Abrir operação de Prefeitura de Cataguases' })).toHaveAttribute('aria-current', 'page');
  });

  it('separa nova mensagem e histórico em abas e confirma antes de publicar', async () => {
    moduleState.WHATSAPP_ENABLED = false;
    const user = userEvent.setup();
    renderPage('/app/comunicacoes/org-1');
    await screen.findByRole('heading', { name: 'Nova mensagem' });
    await user.click(screen.getByRole('radio', { name: 'Histórico' }));
    expect(screen.getByRole('radio', { name: 'Histórico' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('cell', { name: 'Aviso de enchente' })).toBeVisible();
    expect(screen.getByText('Emergência')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Nova mensagem' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Nova mensagem' }));
    await user.type(screen.getByLabelText('Título'), 'Comunicado de QA');
    await user.click(screen.getByRole('radio', { name: 'Alerta' }));
    expect(screen.getByText('Alerta — atenção preventiva.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Publicar' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Publicar comunicado?');
    expect(dialog).toHaveTextContent('severidade Alerta');
    expect(mocks.salvarComunicadoConsole).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(mocks.salvarComunicadoConsole).not.toHaveBeenCalled();
  });

  it('rota do WhatsApp mostra entregas, número mascarado que enviou e fallback', async () => {
    renderPage('/app/whatsapp/org-1');
    expect(await screen.findByRole('heading', { name: 'Entregas' })).toBeVisible();
    expect(await screen.findByText('Entregue')).toBeVisible();
    expect(screen.getByText(/pelo número 55\*\*\*\*9001/)).toBeInTheDocument();
    expect(screen.getByText(/55\*\*\*\*9002 \(sessão não está conectada agora\)/)).toBeInTheDocument();
    expect(screen.getByText('55****9001')).toBeInTheDocument();
  });

  it('permite ocultar e exibir o histórico de entregas do WhatsApp', async () => {
    const user = userEvent.setup();
    renderPage('/app/whatsapp/org-1');

    const toggle = await screen.findByRole('button', { name: 'Ocultar' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Entregue')).toBeVisible();

    await user.click(toggle);

    expect(screen.getByRole('heading', { name: 'Entregas' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Exibir' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Entregue')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Exibir' }));

    expect(screen.getByText('Entregue')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ocultar' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('protege nomes e grupos quando a organização não possui sessão online', async () => {
    mocks.fetchComunicadosOrgConsole.mockResolvedValue({
      ...orgDetalhe,
      runtime: { sessionsOnline: 0, serviceOnline: true, state: 'offline', sessions: [] },
      sessoes: [{ ...orgDetalhe.sessoes[0], status: 'desconectado', runtimeState: 'offline' }],
    });
    renderPage('/app/whatsapp/org-1');

    expect(await screen.findByText(/dados protegidos até um número reconectar/i)).toBeVisible();
    expect(screen.queryByText('Comunidade Cataguases')).not.toBeInTheDocument();
    expect(screen.queryByText('Avisos do Centro')).not.toBeInTheDocument();
  });

  it('usa o heartbeat real para não confundir bloqueio do navegador com serviço offline', async () => {
    mocks.fetchBotOnline.mockResolvedValue(false);
    mocks.fetchComunicadosOrgConsole.mockResolvedValue({
      ...orgDetalhe,
      runtime: { sessionsOnline: 0, sessionsTotal: 1, serviceOnline: true, state: 'paused', sessions: [] },
      sessoes: [{ ...orgDetalhe.sessoes[0], status: 'desconectado', runtimeState: 'paused' }],
    });
    renderPage('/app/whatsapp/org-1');

    expect(await screen.findByText('Serviço online')).toBeVisible();
    expect(screen.queryByText('Serviço indisponível')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vincular número' })).toBeEnabled();
  });

  it('permite remover uma sessão pausada somente depois da confirmação', async () => {
    const user = userEvent.setup();
    mocks.fetchComunicadosOrgConsole.mockResolvedValue({
      ...orgDetalhe,
      runtime: { sessionsOnline: 0, sessionsTotal: 1, serviceOnline: true, state: 'paused', sessions: [] },
      sessoes: [{ ...orgDetalhe.sessoes[0], status: 'desconectado', runtimeState: 'paused' }],
    });
    renderPage('/app/whatsapp/org-1');

    await user.click(await screen.findByRole('button', { name: /mais ações para 55\*\*\*\*9001/i }));
    await user.click(await screen.findByRole('menuitem', { name: 'Remover número' }));

    expect(await screen.findByRole('alertdialog')).toHaveTextContent('55****9001');
    expect(mocks.removerSessaoBot).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Confirmar remoção' }));

    await waitFor(() => expect(mocks.removerSessaoBot).toHaveBeenCalledWith('s-1'));
  });

  it('mantém a sala de transmissão visível sem expor grupos quando o WhatsApp está offline', async () => {
    mocks.fetchComunicadosOrgConsole.mockResolvedValue({
      ...orgDetalhe,
      runtime: { sessionsOnline: 0, sessionsTotal: 1, serviceOnline: true, state: 'offline', sessions: [] },
      sessoes: [{ ...orgDetalhe.sessoes[0], status: 'desconectado', runtimeState: 'offline' }],
    });
    renderPage('/app/whatsapp/org-1/comunidades');

    expect(await screen.findByRole('heading', { name: 'Sala de transmissão' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Criar sala de transmissão' })).toBeDisabled();
    expect(screen.queryByText('Comunidade Cataguases')).not.toBeInTheDocument();
    expect(screen.queryByText('Avisos do Centro')).not.toBeInTheDocument();
  });

  it('publica no app sem consultar ou disparar WhatsApp quando desativado', async () => {
    moduleState.WHATSAPP_ENABLED = false;
    const user = userEvent.setup();
    renderPage('/app/comunicacoes/org-1');
    await screen.findByRole('heading', { name: 'Nova mensagem' });
    expect(screen.queryByRole('checkbox', { name: /disparar pelo bot/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /grupos e comunidades do WhatsApp/i })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Título'), 'Comunicado de QA');
    await user.type(screen.getByLabelText('Mensagem'), 'Aviso publicado no aplicativo.');
    await user.click(screen.getByRole('button', { name: 'Publicar' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Publicar' }));
    await waitFor(() => expect(mocks.definirStatusComunicadoConsole).toHaveBeenCalled());
    expect(mocks.dispararBotConsole).not.toHaveBeenCalled();
    expect(mocks.fetchBotOnline).not.toHaveBeenCalled();
  });

  it('rota de comunicados mantém o editor sem repetir a operação do WhatsApp', async () => {
    renderPage('/app/comunicacoes/org-1');
    expect(await screen.findByRole('heading', { name: 'Nova mensagem' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: /disparar pelo bot/i })).toBeChecked();
    expect(screen.queryByRole('heading', { name: 'Entregas' })).not.toBeInTheDocument();
  });

  it('publica um comunicado em vários grupos e comunidades selecionados', async () => {
    const user = userEvent.setup();
    renderPage('/app/comunicacoes/org-1');
    await screen.findByRole('heading', { name: 'Nova mensagem' });

    await user.type(screen.getByLabelText('Título'), 'Alerta de chuva forte');
    await user.type(screen.getByLabelText('Mensagem'), 'Procure um local seguro.');
    await user.click(screen.getByRole('checkbox', { name: /Comunidade Cataguases/i }));
    await user.click(screen.getByRole('checkbox', { name: /Grupo Centro/i }));
    expect(screen.getByText('2 destinos selecionados para o disparo.')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Publicar' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Publicar' }));

    await waitFor(() => {
      expect(mocks.dispararBotConsole).toHaveBeenNthCalledWith(1, 'com-new', 'k-1');
      expect(mocks.dispararBotConsole).toHaveBeenNthCalledWith(2, 'com-new', 'k-2');
    });
    expect(await screen.findByRole('status')).toHaveTextContent('2 grupos ou comunidades na fila do WhatsApp');
  });

  it('insere emojis e contexto complementar na mensagem do console', async () => {
    const user = userEvent.setup();
    renderPage('/app/comunicacoes/org-1');
    await screen.findByRole('heading', { name: 'Nova mensagem' });

    await user.click(screen.getByRole('button', { name: 'Emojis' }));
    await user.click(screen.getByRole('button', { name: 'Inserir emoji Emergência' }));
    expect(screen.getByLabelText('Mensagem')).toHaveValue('🚨');

    await user.click(screen.getByRole('button', { name: 'Adicionar contexto' }));
    await user.click(screen.getByRole('button', { name: 'Local e horário' }));
    expect(screen.getByLabelText('Mensagem')).toHaveValue('🚨\n\n📍 Local: \n🕒 Horário: ');
  });

  it('o tutorial não abre sozinho: só pelo botão Ajuda', async () => {
    moduleState.WHATSAPP_ENABLED = false;
    const user = userEvent.setup();
    renderPage('/app/comunicacoes/org-1');
    await screen.findByRole('heading', { name: 'Nova mensagem' });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByRole('complementary', { name: /Tutorial/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Ajuda/ }));
    expect(await screen.findByRole('complementary', { name: /Tutorial: Comunicados da Defesa Civil/ })).toBeVisible();
  });

  it('mantém a estrutura acessível', async () => {
    const user = userEvent.setup();
    const { container } = renderPage('/app/comunicacoes/org-1');
    await screen.findByRole('heading', { name: 'Nova mensagem' });
    expect((await axe(container)).violations.map((violacao) => violacao.id)).toEqual([]);
    await user.click(screen.getByRole('radio', { name: 'Histórico' }));
    await screen.findAllByText('Aviso de enchente');
    const resultado = await axe(container);
    expect(resultado.violations.map((violacao) => violacao.id)).toEqual([]);
  });
});
