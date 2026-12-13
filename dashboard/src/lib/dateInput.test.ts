import { describe, expect, it } from 'vitest';
import { fromDateInput, toDateInput, toDateTimeInput, todayInput } from './dateInput';

describe('campos de data no fuso local', () => {
  it('abrir e salvar um data-hora não desloca o instante', () => {
    const iso = '2026-12-12T15:30:00.000Z';
    expect(new Date(toDateTimeInput(iso)).toISOString()).toBe(iso);
  });

  it('o dia escolhido volta igual depois de salvo', () => {
    expect(toDateInput(fromDateInput('2026-03-01'))).toBe('2026-03-01');
  });

  it('o fim do dia local continua no mesmo dia', () => {
    expect(toDateInput(new Date('2026-12-31T23:59:59').toISOString())).toBe('2026-12-31');
  });

  it('mantém o dia de datas antigas gravadas em meia-noite UTC', () => {
    expect(toDateInput('2026-05-10T00:00:00+00:00')).toBe('2026-05-10');
  });

  it('usa o dia local como hoje', () => {
    expect(todayInput(new Date(2026, 11, 12, 23, 30))).toBe('2026-12-12');
  });
});
