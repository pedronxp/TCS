/**
 * Conversões entre o ISO (UTC) do banco e o valor dos campos de data, que é
 * sempre no fuso do navegador. Nunca use `iso.slice(...)`: desloca o horário.
 */
const pad = (value: number) => String(value).padStart(2, '0');

function localDate(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Valor para `<input type="datetime-local">`. */
export function toDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : `${localDate(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Valor para `<input type="date">`. */
export function toDateInput(iso: string | null | undefined): string {
  if (!iso) return '';
  // Datas salvas só com o dia ficaram em meia-noite UTC: o dia certo é o UTC.
  if (/^\d{4}-\d{2}-\d{2}(?:$|T00:00(?::00(?:\.0+)?)?(?:Z|\+00(?::?00)?)$)/.test(iso)) return iso.slice(0, 10);
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : localDate(date);
}

/** Dia escolhido em `<input type="date">`, gravado ao meio-dia local para não mudar de dia. */
export function fromDateInput(value: string): string {
  return value ? new Date(`${value}T12:00:00`).toISOString() : '';
}

export function todayInput(now = new Date()): string {
  return localDate(now);
}
