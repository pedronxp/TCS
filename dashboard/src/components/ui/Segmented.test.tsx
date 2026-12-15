// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Segmented } from './Segmented';

afterEach(cleanup);

describe('Segmented', () => {
  it('marca a opção atual e avisa a troca', () => {
    const onChange = vi.fn();
    render(<Segmented label="Tipo" value="a" onChange={onChange} options={[{ value: 'a', label: 'Um' }, { value: 'b', label: 'Dois', count: 3 }]} />);
    expect(screen.getByRole('radio', { name: 'Um' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: /Dois/ }));
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('troca de opção com as setas do teclado e leva o foco junto', () => {
    const onChange = vi.fn();
    render(<Segmented label="Tipo" value="a" onChange={onChange} options={[{ value: 'a', label: 'Um' }, { value: 'b', label: 'Dois' }, { value: 'c', label: 'Três' }]} />);
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Um' }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith('b');
    expect(screen.getByRole('radio', { name: 'Dois' })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Um' }), { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('c');
  });
});
