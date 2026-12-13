import { municipalInspectionFilter } from '../inspectionScope';
import { canReadCachedInspection } from '../../services/InspectionEvidenceService';

describe('escopo municipal das vistorias (B16)', () => {
  it('nunca filtra por município as vistorias do próprio agente', () => {
    expect(municipalInspectionFilter({ uid: 'a', role: 'agent', municipio: 'Cidade' })).toBeNull();
  });

  it('admin e supervisor veem o município, o município do agente e o que fizeram', () => {
    expect(municipalInspectionFilter({ uid: 'u1', role: 'supervisor', municipio: 'Santa "Rita", MG' }))
      .toBe('municipio.eq."Santa \\"Rita\\", MG",municipio_agente.eq."Santa \\"Rita\\", MG",agenteUid.eq."u1"');
  });

  it('o cache offline aceita o município do agente', () => {
    const admin = { uid: 'u1', role: 'admin', municipio: 'Cidade' };
    expect(canReadCachedInspection(admin, { agente_uid: 'a', municipio: 'Vizinha', municipio_agente: 'Cidade' })).toBe(true);
    expect(canReadCachedInspection(admin, { agente_uid: 'a', municipio: 'Vizinha', municipio_agente: 'Outra' })).toBe(false);
  });
});
