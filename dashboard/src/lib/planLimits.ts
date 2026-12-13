/** O banco guarda armazenamento em bytes; o formulário e as listas usam GB. */
export const BYTES_PER_GB = 1024 ** 3;

const isStorage = (resource: string) => resource === 'storage_bytes';

export function limitToInput(resource: string, value: number | null | undefined): string {
  if (value === null || value === undefined) return '';
  return String(isStorage(resource) ? value / BYTES_PER_GB : value);
}

export function limitFromInput(resource: string, input: string): number {
  const value = Number(input.replace(',', '.'));
  return isStorage(resource) ? Math.round(value * BYTES_PER_GB) : value;
}

export function isValidLimitInput(resource: string, input: string): boolean {
  const value = limitFromInput(resource, input);
  return input.trim() !== '' && Number.isSafeInteger(value) && value >= 0;
}

export function formatLimitValue(resource: string, value: number): string {
  const format = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  return isStorage(resource) ? `${format.format(value / BYTES_PER_GB)} GB` : format.format(value);
}
