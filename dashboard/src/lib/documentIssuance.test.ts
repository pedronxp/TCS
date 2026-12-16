import { describe, expect, it } from 'vitest';
import { issuanceLabel } from './documentIssuance';

describe('tipo de emissão', () => {
  it('final em qualquer dos registros é Final', () => {
    expect(issuanceLabel({ issuance_status: 'preliminary', payload_status: 'final' })).toBe('Final');
    expect(issuanceLabel({ issuance_status: 'final' })).toBe('Final');
  });
  it('preliminar é Preliminar; antigo sem registro fica sem rótulo', () => {
    expect(issuanceLabel({ issuance_status: 'legacy', payload_status: 'preliminary' })).toBe('Preliminar');
    expect(issuanceLabel({ issuance_status: 'legacy', payload_status: null })).toBeNull();
    expect(issuanceLabel({})).toBeNull();
  });
});
