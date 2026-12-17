import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showSignedFile } from './openSignedFile';

const signed = 'https://armazenamento.invalid/laudo.pdf?token=x';
const popup = () => ({ location: { href: '' } }) as unknown as Window;
const answer = (type: string, ok = true) => vi.fn().mockResolvedValue({ ok, status: ok ? 200 : 400, blob: async () => new Blob(['x'], { type }) });

describe('showSignedFile', () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:https://tcs.invalid/1');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('abre o PDF com o endereço do site', async () => {
    vi.stubGlobal('fetch', answer('application/pdf'));
    const tab = popup();
    await showSignedFile(tab, signed);
    expect(tab.location.href).toBe('blob:https://tcs.invalid/1');
  });

  it.each(['text/html', 'image/svg+xml', ''])('não roda %s com a origem do site', async (type) => {
    vi.stubGlobal('fetch', answer(type));
    const tab = popup();
    await showSignedFile(tab, signed);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(tab.location.href).toBe(signed);
  });

  it('usa o link autorizado quando a cópia falha', async () => {
    vi.stubGlobal('fetch', answer('application/pdf', false));
    const tab = popup();
    await showSignedFile(tab, signed);
    expect(tab.location.href).toBe(signed);
  });
});
