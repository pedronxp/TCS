// Mesma regra do app (utils/protocoloDisplay.ts): protocolo oficial ou pendência,
// nunca o id técnico da vistoria.
const PENDING = 'Protocolo pendente de sincronização';

export function protocolDisplay(protocol?: string | null): { value: string; isOfficial: boolean } {
  const value = protocol?.trim();
  return value && value !== PENDING ? { value, isOfficial: true } : { value: PENDING, isOfficial: false };
}

/** "Protocolo TCS-…" sem repetir a palavra quando está pendente. */
export function protocolLabel(value: string): string {
  return value === PENDING ? value : `Protocolo ${value}`;
}
