import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { protocolDisplay } from '../../../utils/protocoloDisplay';
import * as server from '../../../supabase/functions/_shared/protocolDisplay';

const sources = ['src/pages/OcorrenciasPage.tsx', 'src/pages/CustomerDetailPage.tsx', '../supabase/functions/generate-inspection-laudo/index.ts'];

describe('protocolo sem id técnico', () => {
  it('servidor e app aplicam a mesma regra', () => {
    for (const value of ['TCS-CAT-2026-000001', '', null, 'Protocolo pendente de sincronização']) {
      expect(server.protocolDisplay(value)).toEqual(protocolDisplay(value));
    }
    expect(server.protocolLabel(server.protocolDisplay(null).value)).toBe('Protocolo pendente de sincronização');
  });

  it('nenhuma das telas volta a mostrar o começo do id no lugar do protocolo', () => {
    for (const path of sources) {
      expect(readFileSync(path, 'utf8')).not.toMatch(/(protocolo?['")]*\s*(\|\||\?\?)[^;\n]*\bid\b[^;\n]*slice\(0,)/);
    }
  });
});
