// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { axe } from 'vitest-axe';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { FormsPage } from './FormsPage';

const forms = vi.hoisted(() => ([
  {
    id: 'form-1',
    title: 'Licenciamento urbano',
    description: 'Fluxo municipal de licenciamento',
    status: 'publicado',
    active: true,
    municipality: null,
    version: 8,
    questions: [{ texto: 'Qual é o endereço da obra?' }],
    classification: { R1: { min: 0, max: 24 } },
    phases: [
      { titulo: 'Identificação', perguntas: [{ texto: 'Informe o responsável técnico', tipo: 'cards', obrigatoria: false, imagemLocal: 'https://example.com/reference.jpg', opcoes: [{ texto: 'Conforme', descricao: 'Condição atendida', svgKey: 'est_q4_bom', pesoRisco: 0, ativo: true }] }] },
      { titulo: 'Documentos', perguntas: [] },
    ],
    calculationType: 'soma_total',
    updatedAt: '2026-07-26T12:00:00.000Z',
    versions: [
      { version: 8, status: 'publicado', reason: 'Publicação aprovada', createdAt: '2026-07-26T12:00:00.000Z' },
      { version: 7, status: 'rascunho', reason: 'Revisão', createdAt: '2026-07-25T12:00:00.000Z' },
    ],
  },
  {
    id: 'form-2',
    title: 'Vistoria sanitária',
    description: 'Checklist sanitário',
    status: 'rascunho',
    active: false,
    municipality: 'Campinas',
    version: 3,
    questions: [],
    classification: {},
    phases: [],
    calculationType: 'ponderada_max_elemento',
    updatedAt: '2026-07-25T12:00:00.000Z',
    versions: [{ version: 3, status: 'rascunho', reason: 'Revisão', createdAt: '2026-07-25T12:00:00.000Z' }],
  },
  {
    id: 'form-3',
    title: 'Checklist legado',
    description: null,
    status: 'publicado',
    active: true,
    municipality: null,
    version: 1,
    // Formato antigo: só `questions` planas, campos extras que o editor não conhece.
    questions: [{ id: 'q-antiga', texto: 'Pergunta antiga', peso: 3, opcoes: [{ id: 'o-sim', texto: 'Sim', pesoRisco: 2, corIndicador: 'vermelho' }] }],
    classification: [{ faixa: 'R2', min: 3 }],
    phases: [],
    calculationType: 'soma_total',
    updatedAt: '2026-07-20T12:00:00.000Z',
    versions: [],
  },
]));

const mutateAsync = vi.hoisted(() => vi.fn());

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({
    data: forms,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ can: () => true, user: { id: 'staff-1' }, profile: { role: 'developer' } }),
}));

vi.mock('@/hooks/useAdministrativeMutation', () => ({
  useAdministrativeMutation: () => ({ mutateAsync, isPending: false }),
}));

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

afterEach(() => { cleanup(); mutateAsync.mockReset(); });

describe('Formulários versionados', () => {
  function renderForms(initialEntry = '/app/desenvolvimento/formularios') {
    return render(<MemoryRouter initialEntries={[initialEntry]}><Routes><Route path="/app/desenvolvimento/formularios" element={<FormsPage />} /><Route path="/app/desenvolvimento/formularios/:formId" element={<FormsPage />} /></Routes></MemoryRouter>);
  }

  async function pickMenu(name: string) {
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Mais ações do formulário' }));
    await user.click(await screen.findByRole('menuitem', { name }));
    return user;
  }

  async function openSettings() {
    const user = await pickMenu('Configurações do formulário');
    await screen.findByRole('dialog', { name: 'Configurações do formulário' });
    return user;
  }

  it('abre direto no construtor, com etapas em abas e sem cartões de totais', () => {
    renderForms();

    expect(screen.getByRole('heading', { level: 1, name: 'Licenciamento urbano' })).toBeVisible();
    expect(screen.getByText('v8 · Global · Soma total')).toBeVisible();
    expect(screen.getByRole('radio', { name: /1 · Identificação/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /2 · Documentos/ })).toBeVisible();
    expect(screen.queryByLabelText('Título')).not.toBeInTheDocument();
    expect(screen.queryByText('Estrutura reconhecida')).not.toBeInTheDocument();
    expect(screen.queryByText('visíveis no aplicativo')).not.toBeInTheDocument();
    expect(screen.getAllByText('Ativado').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/SVG/).length).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: 'Desenho de referência: Conforme' })).toBeVisible();
    expect(screen.getByRole('switch', { name: 'Obrigatória' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Obrigatória' })).toBeDisabled();
    expect(screen.getAllByText(/Global · v8 · 1 pergunta/).length).toBeGreaterThan(0);
  });

  it('desativa as justificativas em todas as respostas sem tornar perguntas opcionais', async () => {
    mutateAsync.mockResolvedValue({ ok: true });
    renderForms();
    fireEvent.click(screen.getByRole('button', { name: 'Não pedir em nenhuma' }));
    fireEvent.change(screen.getByLabelText('Justificativa auditada'), { target: { value: 'Remoção dos campos de justificativa' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Salvar rascunho' })[0]);

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const question = mutateAsync.mock.calls[0][0].payload.phases[0].perguntas[0];
    expect(question.obrigatoria).toBe(true);
    expect(question.opcoes[0].requerJustificativaTecnica).toBe(false);
  });

  it('impede salvar uma pergunta obrigatória sem nenhuma resposta ativa', async () => {
    const option = forms[0].phases[0].perguntas[0].opcoes[0];
    const wasActive = option.ativo;
    option.ativo = false;

    try {
      renderForms();
      fireEvent.click(screen.getByRole('button', { name: 'Não pedir em nenhuma' }));
      fireEvent.change(screen.getByLabelText('Justificativa auditada'), { target: { value: 'Validar respostas obrigatórias' } });
      fireEvent.click(screen.getAllByRole('button', { name: 'Salvar rascunho' })[0]);

      expect(await screen.findByText('A pergunta “Informe o responsável técnico” é obrigatória. Ative ao menos uma resposta com texto.')).toBeVisible();
      expect(mutateAsync).not.toHaveBeenCalled();
    } finally {
      option.ativo = wasActive;
    }
  });

  it('permite exigir justificativa em uma resposta específica', async () => {
    mutateAsync.mockResolvedValue({ ok: true });
    renderForms();
    const user = userEvent.setup();
    Element.prototype.scrollIntoView = vi.fn();
    screen.getByRole('combobox', { name: 'Justificativa para Conforme' }).focus();
    await user.keyboard('{Enter}');
    screen.getByRole('option', { name: 'Pedir justificativa' }).focus();
    await user.keyboard('{Enter}');
    fireEvent.change(screen.getByLabelText('Justificativa auditada'), { target: { value: 'Exigir justificativa nesta resposta' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Salvar rascunho' })[0]);

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const option = mutateAsync.mock.calls[0][0].payload.phases[0].perguntas[0].opcoes[0];
    expect(option.requerJustificativaTecnica).toBe(true);
  });

  it('recolhe e expande cada pergunta', () => {
    renderForms();
    const toggle = screen.getByRole('button', { name: /Informe o responsável técnico/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Pergunta')).toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByLabelText('Pergunta')).not.toBeInTheDocument();
  });

  it('filtra a lista por escopo sem trocar o formulário aberto', () => {
    renderForms();
    fireEvent.click(screen.getByRole('radio', { name: 'Municipal' }));
    expect(screen.queryByRole('button', { name: /^Checklist legado/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Vistoria sanitária/ })).toBeVisible();
    expect(screen.getByRole('heading', { level: 1, name: 'Licenciamento urbano' })).toBeVisible();
  });

  it('não apresenta violações automatizadas de acessibilidade', async () => {
    const { container } = renderForms();
    const result = await axe(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations).toEqual([]);
  });

  it('guarda título, escopo, cálculo, situação e histórico na folha de configurações', async () => {
    renderForms();
    await openSettings();
    expect(screen.getByLabelText('Título')).toHaveValue('Licenciamento urbano');
    expect(screen.getByLabelText('Tipo de cálculo')).toBeVisible();
    expect(screen.getByLabelText('Descrição')).toBeVisible();
    expect(screen.getByLabelText('Status operacional')).toBeVisible();
  });

  it('não promete editar um escopo imutável', async () => {
    renderForms();
    await openSettings();
    expect(screen.getByLabelText('Município (vazio = global)')).toBeDisabled();
    expect(screen.getByText(/escopo municipal é imutável/)).toBeVisible();
  });

  it('abre a visualização na rota do formulário em um popup', () => {
    renderForms('/app/desenvolvimento/formularios/form-1');
    expect(screen.getByRole('dialog')).toHaveTextContent('Visualização do formulário');
    expect(screen.getByText('Perguntas com recursos visuais')).toBeVisible();
    expect(screen.getByText(/SVG em cards/)).toBeVisible();
  });

  it('protege alterações não salvas antes de descartar o editor', async () => {
    renderForms();
    const user = await openSettings();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Licenciamento urbano revisado' } });
    await user.keyboard('{Escape}');
    await pickMenu('Descartar alterações');
    expect(screen.getByRole('dialog', { name: 'Descartar alterações não salvas?' })).toBeVisible();
    expect(screen.getByText(/Atualizar, fechar ou trocar de rota/)).toBeVisible();
  });

  it('pede confirmação ao trocar de formulário com alterações e troca direto sem elas', async () => {
    renderForms();
    fireEvent.click(screen.getByRole('button', { name: /^Vistoria sanitária/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Vistoria sanitária' })).toBeVisible();

    const user = await openSettings();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Vistoria sanitária 2' } });
    await user.keyboard('{Escape}');
    fireEvent.click(screen.getByRole('button', { name: /^Licenciamento urbano/ }));
    expect(screen.getByRole('dialog', { name: 'Trocar de formulário?' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar e trocar' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Licenciamento urbano' })).toBeVisible();
  });

  it('salva um formulário em fases com o mesmo formato (extras e pontuação preservados)', async () => {
    mutateAsync.mockResolvedValue({ ok: true });
    renderForms();
    const user = await openSettings();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Licenciamento urbano revisado' } });
    await user.keyboard('{Escape}');
    fireEvent.change(screen.getByLabelText('Justificativa auditada'), { target: { value: 'Ajuste do título' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Salvar rascunho' })[0]);

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const call = mutateAsync.mock.calls[0][0];
    expect(call).toMatchObject({ formId: 'form-1', action: 'save_draft', reason: 'Ajuste do título' });
    expect(call.payload).toMatchObject({
      title: 'Licenciamento urbano revisado',
      calculation_type: 'soma_total',
      classification: { R1: { min: 0, max: 24 } },
    });
    expect(call.payload.phases.map((phase: { titulo: string }) => phase.titulo)).toEqual(['Identificação', 'Documentos']);
    expect(call.payload.phases[0].perguntas[0]).toMatchObject({
      texto: 'Informe o responsável técnico',
      tipo: 'cards',
      imagemLocal: 'https://example.com/reference.jpg',
      obrigatoria: true,
      opcoes: [expect.objectContaining({ texto: 'Conforme', svgKey: 'est_q4_bom', pesoRisco: 0 })],
    });
    expect(call.payload.questions).toEqual(call.payload.phases.flatMap((phase: { perguntas: unknown[] }) => phase.perguntas));
  });

  it('abre e salva um formulário no formato antigo (perguntas planas) sem perder campos desconhecidos', async () => {
    mutateAsync.mockResolvedValue({ ok: true });
    renderForms();
    fireEvent.click(screen.getByRole('button', { name: /^Checklist legado/ }));
    expect(screen.getByRole('radio', { name: /1 · Etapa principal/ })).toBeVisible();
    expect(screen.getByLabelText('Pergunta')).toHaveValue('Pergunta antiga');

    const user = await openSettings();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Checklist legado v2' } });
    await user.keyboard('{Escape}');
    fireEvent.change(screen.getByLabelText('Justificativa auditada'), { target: { value: 'Migração para fases' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Salvar rascunho' })[0]);

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const { payload } = mutateAsync.mock.calls[0][0];
    expect(payload.classification).toEqual([{ faixa: 'R2', min: 3 }]);
    expect(payload.phases).toHaveLength(1);
    expect(payload.phases[0].perguntas[0]).toMatchObject({
      id: 'q-antiga',
      texto: 'Pergunta antiga',
      peso: 3,
      obrigatoria: true,
      opcoes: [{ id: 'o-sim', texto: 'Sim', pesoRisco: 2, corIndicador: 'vermelho' }],
    });
  });

  it('grava e remove o nível mínimo de uma resposta', async () => {
    mutateAsync.mockResolvedValue({ ok: true });
    renderForms();
    const user = userEvent.setup();
    // O jsdom não implementa scrollIntoView, usado pela lista de seleção.
    Element.prototype.scrollIntoView = vi.fn();
    const choose = async (name: string) => {
      screen.getByRole('combobox', { name: 'Nível mínimo do card 1' }).focus();
      await user.keyboard('{Enter}');
      screen.getByRole('option', { name }).focus();
      await user.keyboard('{Enter}');
    };
    expect(screen.getByRole('combobox', { name: 'Nível mínimo do card 1' })).toHaveTextContent('Nenhum');
    await choose('R4 Risco muito alto');
    fireEvent.change(screen.getByLabelText('Justificativa auditada'), { target: { value: 'Resposta crítica' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Salvar rascunho' })[0]);

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    const option = () => mutateAsync.mock.calls.at(-1)![0].payload.phases[0].perguntas[0].opcoes[0];
    expect(option()).toMatchObject({ svgKey: 'est_q4_bom', nivelMinimo: 'r4' });

    await choose('Nenhum');
    fireEvent.change(screen.getByLabelText('Justificativa auditada'), { target: { value: 'Sem piso agora' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Salvar rascunho' })[0]);
    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(2));
    expect(option()).not.toHaveProperty('nivelMinimo');
  });
});
