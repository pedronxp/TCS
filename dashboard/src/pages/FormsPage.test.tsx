// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
      { titulo: 'Identificação', perguntas: [{ texto: 'Informe o responsável técnico', tipo: 'cards', imagemLocal: 'https://example.com/reference.jpg', opcoes: [{ texto: 'Conforme', svgKey: 'licenciamento_conforme', pesoRisco: 0 }] }] },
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

  it('abre direto no construtor, com etapas em abas e sem cartões de totais', () => {
    renderForms();

    expect(screen.getByRole('heading', { level: 1, name: 'Formulários' })).toBeVisible();
    expect(screen.getByRole('heading', { level: 2, name: 'Licenciamento urbano' })).toBeVisible();
    expect(screen.getByRole('tab', { name: /1 · Identificação/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /2 · Documentos/ })).toBeVisible();
    expect(screen.getByLabelText('Título')).toHaveValue('Licenciamento urbano');
    expect(screen.getByText('Histórico da versão')).toBeVisible();
    expect(screen.queryByText('Estrutura reconhecida')).not.toBeInTheDocument();
    expect(screen.queryByText('visíveis no aplicativo')).not.toBeInTheDocument();
    expect(screen.getAllByText('Ativado').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/SVG/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('1 pergunta').length).toBeGreaterThan(0);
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
    expect(screen.getByRole('heading', { level: 2, name: 'Licenciamento urbano' })).toBeVisible();
  });

  it('não apresenta violações automatizadas de acessibilidade', async () => {
    const { container } = renderForms();
    const result = await axe(container, { rules: { 'color-contrast': { enabled: false } } });
    expect(result.violations).toEqual([]);
  });

  it('não promete editar um escopo imutável', () => {
    renderForms();
    expect(screen.getByLabelText('Município (vazio = global)')).toBeDisabled();
    expect(screen.getByText(/escopo municipal é imutável/)).toBeVisible();
  });

  it('abre a visualização na rota do formulário em um popup', () => {
    renderForms();
    fireEvent.click(screen.getByRole('button', { name: 'Visualizar Licenciamento urbano' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Visualização do formulário');
    expect(screen.getByText('Perguntas com recursos visuais')).toBeVisible();
    expect(screen.getByText(/SVG em cards/)).toBeVisible();
  });

  it('protege alterações não salvas antes de fechar o editor', () => {
    renderForms();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Licenciamento urbano revisado' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByRole('dialog', { name: 'Descartar alterações não salvas?' })).toBeVisible();
    expect(screen.getByText(/Atualizar, fechar ou trocar de rota/)).toBeVisible();
  });

  it('pede confirmação ao trocar de formulário com alterações e troca direto sem elas', () => {
    renderForms();
    fireEvent.click(screen.getByRole('button', { name: /^Vistoria sanitária/ }));
    expect(screen.getByRole('heading', { level: 2, name: 'Vistoria sanitária' })).toBeVisible();

    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Vistoria sanitária 2' } });
    fireEvent.click(screen.getByRole('button', { name: /^Licenciamento urbano/ }));
    expect(screen.getByRole('dialog', { name: 'Trocar de formulário?' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar e trocar' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Licenciamento urbano' })).toBeVisible();
  });

  it('salva um formulário em fases com o mesmo formato (extras e pontuação preservados)', async () => {
    mutateAsync.mockResolvedValue({ ok: true });
    renderForms();
    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Licenciamento urbano revisado' } });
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
      opcoes: [expect.objectContaining({ texto: 'Conforme', svgKey: 'licenciamento_conforme', pesoRisco: 0 })],
    });
    expect(call.payload.questions).toEqual(call.payload.phases.flatMap((phase: { perguntas: unknown[] }) => phase.perguntas));
  });

  it('abre e salva um formulário no formato antigo (perguntas planas) sem perder campos desconhecidos', async () => {
    mutateAsync.mockResolvedValue({ ok: true });
    renderForms();
    fireEvent.click(screen.getByRole('button', { name: /^Checklist legado/ }));
    expect(screen.getByRole('tab', { name: /1 · Etapa principal/ })).toBeVisible();
    expect(screen.getByLabelText('Pergunta')).toHaveValue('Pergunta antiga');

    fireEvent.change(screen.getByLabelText('Título'), { target: { value: 'Checklist legado v2' } });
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
});
