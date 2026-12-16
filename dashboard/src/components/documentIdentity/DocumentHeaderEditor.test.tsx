// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAcceptedImage, prepareCrest } from '@/lib/documentIdentity';
import { DocumentHeaderEditor } from './DocumentHeaderEditor';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), confirm: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...args: unknown[]) => mocks.rpc(...args) } }));
vi.mock('@/lib/sensitiveAction', () => ({ confirmSensitiveAction: (password: string) => mocks.confirm(password) }));

const row = (extra: object = {}) => ({
  organization_id: 'org-1', organization_name: 'Cidade Exemplo', municipality: 'Cidade Exemplo',
  use_municipal_crest: false, crest: null, title: null, motto: null, agency_line: null, version: 3, can_edit: true, ...extra,
});
let stored = row();

const open = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <DocumentHeaderEditor organizationId="org-1" />
  </QueryClientProvider>,
);

beforeEach(() => {
  stored = row();
  mocks.confirm.mockReset().mockResolvedValue(undefined);
  mocks.rpc.mockReset().mockImplementation(async (name: string) => (
    name === 'get_organization_document_identity' ? { data: stored, error: null } : { data: { ok: true }, error: null }
  ));
});
afterEach(cleanup);

describe('Cabeçalho dos documentos', () => {
  it('mostra o padrão na prévia e salva com justificativa e senha', async () => {
    open();
    expect(await screen.findByAltText('Brasão do sistema')).toBeTruthy();
    expect(screen.getByText('Defesa Civil de Cidade Exemplo')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Frase institucional'), { target: { value: 'Prevenir é proteger' } });
    expect(screen.getByText('“Prevenir é proteger”')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar cabeçalho' }));
    fireEvent.change(screen.getByLabelText('Justificativa'), { target: { value: 'ajuste da frase' } });
    fireEvent.change(screen.getByLabelText('Sua senha'), { target: { value: 'certa' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('save_organization_document_identity', {
      p_organization_id: 'org-1', p_use_municipal_crest: false, p_crest_base64: null, p_remove_crest: false,
      p_title: '', p_motto: 'Prevenir é proteger', p_agency_line: '', p_reason: 'ajuste da frase', p_expected_version: 3,
    }));
    expect(mocks.confirm).toHaveBeenCalledWith('certa');
  });

  it('volta ao brasão do sistema sem apagar a imagem', async () => {
    stored = row({ use_municipal_crest: true, crest: 'QUJD' });
    open();
    expect((await screen.findByAltText('Brasão da prefeitura')).getAttribute('src')).toBe('data:image/webp;base64,QUJD');
    fireEvent.click(screen.getByLabelText('Brasão do sistema (padrão)'));
    expect(screen.getByAltText('Brasão do sistema')).toBeTruthy();
    expect((screen.getByLabelText(/Brasão da prefeitura/) as HTMLInputElement).disabled).toBe(false);
  });

  it('só deixa ler quem não pode editar', async () => {
    stored = row({ can_edit: false });
    open();
    expect(await screen.findByText(/permite consultar o cabeçalho/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Salvar cabeçalho' })).toBeNull();
    expect(screen.queryByLabelText('Imagem do brasão')).toBeNull();
    expect((screen.getByLabelText('Título') as HTMLInputElement).disabled).toBe(true);
  });

  it('recusa SVG com aviso', async () => {
    open();
    fireEvent.change(await screen.findByLabelText('Imagem do brasão'), {
      target: { files: [new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'brasao.png', { type: 'image/png' })] },
    });
    expect((await screen.findByRole('alert')).textContent).toMatch(/SVG não é aceito/);
  });

  it('avisa quando o servidor ainda não tem a função', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    open();
    expect((await screen.findByRole('alert')).textContent).toMatch(/saem com o brasão do sistema/);
  });
});

describe('imagem do brasão', () => {
  const bytes = (...values: (number | string)[]) => new Uint8Array(values.flatMap((value) => (
    typeof value === 'number' ? [value] : Array.from(value, (char) => char.charCodeAt(0)))));

  it('reconhece PNG, JPG e WebP pelo conteúdo', () => {
    expect(isAcceptedImage(bytes(0x89, 'PNG'))).toBe(true);
    expect(isAcceptedImage(bytes(0xff, 0xd8, 0xff))).toBe(true);
    expect(isAcceptedImage(bytes('RIFF', 0, 0, 0, 0, 'WEBP'))).toBe(true);
    expect(isAcceptedImage(bytes('<svg'))).toBe(false);
    expect(isAcceptedImage(bytes('GIF89a'))).toBe(false);
  });

  it('recusa arquivo grande demais antes de abrir', async () => {
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'grande.png');
    await expect(prepareCrest(big)).rejects.toThrow(/5 MB/);
  });
});
