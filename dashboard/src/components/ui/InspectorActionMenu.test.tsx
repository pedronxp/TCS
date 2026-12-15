// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ActionMenu } from './ActionMenu';
import { Inspector, InspectorField, InspectorSection } from './Inspector';

afterEach(cleanup);

describe('Inspector', () => {
  it('mostra título, campos e fecha pelo botão', async () => {
    const onClose = vi.fn();
    render(
      <Inspector title="Prefeitura de Ubá" subtitle="Municipal" onClose={onClose} footer={<button type="button">Abrir ficha</button>}>
        <InspectorSection title="Conta">
          <dl><InspectorField label="Plano">Municipal Básico</InspectorField></dl>
        </InspectorSection>
      </Inspector>,
    );
    expect(screen.getByRole('complementary', { name: 'Detalhe: Prefeitura de Ubá' })).toHaveClass('xl:w-[380px]');
    expect(screen.getByText('Municipal Básico')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Fechar detalhe' }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('ActionMenu', () => {
  it('abre com as ações e dispara a escolhida', async () => {
    const open = vi.fn();
    const remove = vi.fn();
    render(<ActionMenu label="Ações de Ubá" items={[{ label: 'Abrir cadastro', onSelect: open }, { type: 'separator' }, { label: 'Excluir', onSelect: remove, destructive: true }]} />);
    await userEvent.click(screen.getByRole('button', { name: 'Ações de Ubá' }));
    expect(screen.getByRole('menuitem', { name: 'Excluir' })).toHaveClass('text-[hsl(var(--destructive-ink,var(--destructive)))]');
    await userEvent.click(screen.getByRole('menuitem', { name: 'Abrir cadastro' }));
    expect(open).toHaveBeenCalledOnce();
    expect(remove).not.toHaveBeenCalled();
  });
});
