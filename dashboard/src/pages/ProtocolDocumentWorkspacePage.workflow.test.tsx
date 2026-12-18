// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtocolDocumentWorkspacePage } from './ProtocolDocumentWorkspacePage';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn(), upload: vi.fn(), sign: vi.fn(), issued: [] as unknown[] }));
vi.mock('@/lib/supabase', () => {
  const query = { select: () => query, eq: () => query, in: () => query, order: async () => ({ data: mocks.issued, error: null }) };
  return { supabase: { rpc: mocks.rpc, from: () => query, functions: { invoke: mocks.invoke }, storage: { from: () => ({ uploadToSignedUrl: mocks.upload, createSignedUrl: mocks.sign }) } } };
});
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
vi.mock('../../../utils/laudoPdfBuilder', () => ({ BASE_LEGAL_PADRAO: 'Base legal', buildLaudoHtml: vi.fn(), buildTermoInterdicaoHtml: vi.fn() }));

const detail = {
  id: 'inspection-1', protocol: 'TCS-1', documents: { report: false, laudo: false, term: false },
  agent_name: 'Pedro', agent_uid: 'pedro', risk_level: 'r4', occurred_at: '2026-10-10T10:20:00', can_view_sensitive: true, photo_count: 1,
  photo_urls: ['fotos:users/pedro/inspection-1/photos/a.jpg'],
  media_status: { expected_count: 3, available_count: 1, pending_count: 2, revision: 10,
    manifest: { version: 1, revision: 10, expected: 3, available: 1, items: [
      { id: 'a', position: 0, state: 'available', storagePath: 'fotos:users/pedro/inspection-1/photos/a.jpg' },
      { id: 'b', position: 1, state: 'pending', storagePath: null },
      { id: 'c', position: 2, state: 'pending', storagePath: null },
    ] } },
};
function setup(kind: 'relatorio' | 'fotos' | 'laudo' | 'termo') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/inspection/inspection-1']}><Routes><Route path="/inspection/:inspectionId" element={<ProtocolDocumentWorkspacePage kind={kind} />} /></Routes></MemoryRouter></QueryClientProvider>);
}
describe('owner inspection web workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.issued = [];
    mocks.rpc.mockImplementation(async (name: string) => name === 'get_internal_protocol_inspection' ? { data: detail, error: null }
      : name === 'create_document_acknowledgement_link' ? { data: [{ token: 'a'.repeat(64), expires_at: '2026-11-12T10:00:00Z' }], error: null } : { data: null, error: null });
    mocks.invoke.mockImplementation(async (name: string) => name === 'generate-inspection-laudo'
      ? { data: { ok: true, document_id: 'document-1', document_version: 2, issuance_status: 'preliminary', signed_url: 'https://example.test/document.pdf' }, error: null }
      : { data: { bucket: 'fotos', path: 'users/owner/inspection-1/photos/new.jpg', token: 'upload', persistencePath: 'fotos:users/owner/inspection-1/photos/new.jpg' }, error: null });
    mocks.upload.mockResolvedValue({ error: null });
  });
  afterEach(cleanup);
  it('Vistoria Geral: o Console não gera o PDF, só abre o que o aplicativo emitiu', async () => {
    const base = mocks.rpc.getMockImplementation()!;
    mocks.rpc.mockImplementation(async (name: string) => name === 'get_internal_protocol_inspection'
      ? { data: { ...detail, form_id: 'uuid-do-servidor', risk_snapshot: { formularioSystemCode: 'vistoria_geral_v1' } }, error: null }
      : base(name));
    mocks.issued = [{ id: 'doc-1', document_type: 'report', document_version: 1, status: 'available', storage_path: 'pedro/inspection-1/doc.pdf', issuance_status: 'preliminary', payload_status: 'final' }];
    mocks.sign.mockResolvedValue({ data: { signedUrl: 'https://example.test/app.pdf' }, error: null });
    const popup = { document: { title: '' }, opener: null, location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window);
    setup('relatorio');
    expect(await screen.findByText(/Gere este documento pelo aplicativo/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Gerar versão/i })).not.toBeInTheDocument();
    expect(await screen.findByText('Relatório v1')).toBeInTheDocument();
    expect(screen.getByText('Final')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Abrir PDF' }));
    await waitFor(() => expect(popup.location.href).toBe('https://example.test/app.pdf'));
    expect(mocks.sign).toHaveBeenCalledWith('pedro/inspection-1/doc.pdf', 300);
    expect(mocks.invoke).not.toHaveBeenCalled();
    open.mockRestore();
  });
  it('owner preserves a preliminary version and starts science without signing as Pedro', async () => {
    setup('relatorio');
    await userEvent.click(await screen.findByRole('button', { name: /Gerar versão preliminar em PDF/i }));
    expect(mocks.invoke).toHaveBeenCalledWith('generate-inspection-laudo', expect.objectContaining({ body: expect.objectContaining({ issuance_status: 'preliminary', technical_signature_strokes: null }) }));
    expect(await screen.findByRole('link', { name: 'Abrir PDF' })).toHaveAttribute('href', 'https://example.test/document.pdf');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Não gerado')).not.toBeInTheDocument();
    expect(screen.getByText('Disponível')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Final —/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Coletar ciência' }));
    const link = await screen.findByRole('link', { name: 'Abrir coleta com morador' });
    expect(link.getAttribute('href')).toContain(`/ciencia/${'a'.repeat(64)}`);
  });
  it('shows incomplete state and attaches an authorized replacement without modifying a signed document', async () => {
    setup('fotos');
    expect(await screen.findByText('1 de 3 fotos disponíveis · 2 pendentes')).toBeInTheDocument();
    const file = new File(['photo'], 'photo.jpg', { type: 'image/jpeg' });
    await userEvent.click(screen.getByRole('button', { name: 'Substituir foto pendente' }));
    await userEvent.upload(screen.getByLabelText('Selecionar evidência fotográfica'), file);
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('update_inspection_media', expect.objectContaining({ p_media_manifest: expect.objectContaining({ expected: 3, available: 2, base_revision: 10 }) })));
    expect(mocks.invoke).not.toHaveBeenCalledWith('generate-inspection-laudo', expect.anything());
  });
  it('grava o técnico trocado antes de gerar, e a versão final fica bloqueada para quem registrou', async () => {
    setup('relatorio');
    const name = await screen.findByLabelText(/Técnico responsável/);
    expect(name).toHaveValue('Pedro');
    await userEvent.clear(name);
    await userEvent.type(name, 'Técnica Exemplo');
    expect(screen.getByText(/linha de assinatura em branco/)).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Final —/ })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: /Gerar versão preliminar em PDF/i }));
    expect(mocks.rpc).toHaveBeenCalledWith('set_inspection_technician', { p_inspection_id: 'inspection-1', p_name: 'Técnica Exemplo', p_role: '' });
    expect(mocks.invoke).toHaveBeenCalledWith('generate-inspection-laudo', expect.anything());
  });
  it('não gera o documento quando a conta não pode trocar o técnico', async () => {
    const base = mocks.rpc.getMockImplementation()!;
    mocks.rpc.mockImplementation(async (name: string) => name === 'set_inspection_technician' ? { data: null, error: { code: '42501' } } : base(name));
    setup('relatorio');
    await userEvent.type(await screen.findByLabelText(/Técnico responsável/), ' Outro');
    await userEvent.click(screen.getByRole('button', { name: /Gerar versão preliminar em PDF/i }));
    expect(await screen.findByText(/não pode trocar o técnico/)).toBeInTheDocument();
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
  it('mostra o motivo da recusa do servidor e só repete o pedido se o conteúdo for o mesmo', async () => {
    const refused = { data: null, error: Object.assign(new Error('non-2xx'), { context: new Response(JSON.stringify({ ok: false, error: 'inspection_not_completed' }), { status: 409 }) }) };
    mocks.invoke.mockResolvedValue(refused);
    setup('relatorio');
    const generate = await screen.findByRole('button', { name: /Gerar versão preliminar/ });
    await userEvent.click(generate);
    expect(await screen.findByText(/ainda não foi concluída no aplicativo/)).toBeInTheDocument();
    await userEvent.click(generate);
    await userEvent.type(screen.getByLabelText('Observações técnicas do vistoriador'), 'x');
    await userEvent.click(generate);
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(3));
    const ids = mocks.invoke.mock.calls.map(([, options]) => options.body.document_id);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });
  it('mostra as versões já emitidas ao abrir a página, e o aviso de que a preliminar não troca a final', async () => {
    mocks.issued = [{ id: 'f', document_type: 'report', document_version: 4, status: 'available', storage_path: 'x.pdf', issuance_status: 'final' }];
    setup('relatorio');
    expect(await screen.findByText('Relatório v4')).toBeInTheDocument();
    expect(screen.getByText(/Já existe a versão 4 final/)).toBeInTheDocument();
    expect(screen.getByText('Disponível')).toBeInTheDocument();
  });
  it('diz antes do clique por que o Termo não pode ser gerado, e lista o Termo emitido pelo aplicativo', async () => {
    mocks.issued = [{ id: 't', document_type: 'interdiction_term', document_version: 1, status: 'available', storage_path: 't.pdf' }];
    setup('termo');
    expect(await screen.findByText(/só pode ser gerado por quem registrou a vistoria/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Gerar Termo/ })).not.toBeInTheDocument();
    expect(await screen.findByText('Termo v1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Coletar ciência' })).toBeInTheDocument();
  });
  it('o resumo acompanha os campos, com o risco por extenso e a data sem segundos', async () => {
    setup('relatorio');
    const summary = within(await screen.findByRole('region', { name: /Confira o que sai no documento/ }));
    expect(summary.getByText('Risco muito alto')).toBeInTheDocument();
    expect(summary.getByText('10/10/2026, 10:20')).toBeInTheDocument();
    expect(summary.getByText('Agente de Proteção e Defesa Civil')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Cargo / função'), 'Engenheira');
    await userEvent.type(screen.getByLabelText('Solicitante'), 'Morador Exemplo');
    expect(summary.getByText('Engenheira')).toBeInTheDocument();
    expect(summary.getByText('Morador Exemplo')).toBeInTheDocument();
    expect(summary.queryByText('Agente de Proteção e Defesa Civil')).not.toBeInTheDocument();
  });
  it('sem o nome do técnico, o botão bloqueia e diz o que falta', async () => {
    setup('relatorio');
    await userEvent.clear(await screen.findByLabelText(/Técnico responsável/));
    await userEvent.tab();
    expect(screen.getByRole('alert')).toHaveTextContent('Informe o técnico responsável.');
    expect(screen.getByText('Falta preencher')).toBeInTheDocument();
    expect(screen.getByText('Falta o nome do técnico responsável.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Gerar versão preliminar/ })).toBeDisabled();
  });
  it('vistoria sem técnico gravado nem agente: o campo vazio já bloqueia, sem precisar mexer nele', async () => {
    mocks.rpc.mockImplementation(async (name: string) => name === 'get_internal_protocol_inspection'
      ? { data: { ...detail, agent_name: null }, error: null } : { data: null, error: null });
    setup('relatorio');
    expect(await screen.findByRole('button', { name: /Gerar versão preliminar/ })).toBeDisabled();
    expect(screen.getByText('Falta o nome do técnico responsável.')).toBeInTheDocument();
  });
  it('edita a base legal e volta ao texto padrão', async () => {
    setup('relatorio');
    await userEvent.click(await screen.findByRole('button', { name: 'Editar base legal' }));
    const field = screen.getByRole('textbox', { name: 'Base legal' });
    expect(field).toHaveFocus();
    await userEvent.type(field, ' municipal');
    await userEvent.click(screen.getByRole('button', { name: /Gerar versão preliminar/ }));
    expect(mocks.invoke).toHaveBeenLastCalledWith('generate-inspection-laudo', { body: expect.objectContaining({ base_legal: 'Base legal municipal' }) });
    await userEvent.click(screen.getByRole('button', { name: 'Voltar ao texto padrão' }));
    expect(screen.queryByRole('textbox', { name: 'Base legal' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar base legal' })).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: /Gerar versão preliminar/ }));
    expect(mocks.invoke).toHaveBeenLastCalledWith('generate-inspection-laudo', { body: expect.objectContaining({ base_legal: 'Base legal' }) });
  });
  it('Termo: o botão diz que falta o nome do notificado e libera quando ele é preenchido', async () => {
    const base = mocks.rpc.getMockImplementation()!;
    mocks.rpc.mockImplementation(async (name: string) => name === 'get_internal_protocol_inspection'
      ? { data: { ...detail, agent_uid: 'owner', media_status: { expected_count: 0, available_count: 0, pending_count: 0, revision: 1 } }, error: null } : base(name));
    setup('termo');
    const generate = await screen.findByRole('button', { name: /Gerar Termo/ });
    expect(generate).toBeDisabled();
    expect(screen.getByText('Falta o nome do notificado.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Nome do notificado/), 'Morador Exemplo');
    await waitFor(() => expect(generate).toBeEnabled());
    expect(screen.getByText('Morador Exemplo')).toBeInTheDocument();
  });
  it('sem laudo, explica onde ele é gerado', async () => {
    setup('laudo');
    expect(await screen.findByText(/O laudo técnico é gerado no aplicativo/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver laudo' })).not.toBeInTheDocument();
  });
});
