/**
 * utils/deslizamentoSvgs.ts
 * Catálogo dos desenhos dos formulários de Deslizamento (desl2_*) e Risco Estrutural (est_*).
 * Usado pelo wizard.tsx via SvgXml do react-native-svg.
 *
 * Os desenhos técnicos (corte/elevação, viewBox 160×100) são montados sob demanda a partir
 * dos corpos em utils/desenhos/; DESL_SVGS[k] devolve a miniatura. A variante detalhe sai
 * de desenhoPorChave() em utils/formularioSvgs.ts.
 */
import { catalogoSobDemanda, type Corpo } from './desenhoTecnico';
import { DESL_CORPOS as CORPOS_DESLIZAMENTO } from './desenhos/deslizamento';
import { EST_CORPOS } from './desenhos/estrutural';

/** Desenhos ainda no formato antigo (100×100), trocados lote a lote. */
const LEGADO: Record<string, string> = {};

export const DESL_CORPOS: Record<string, Corpo> = { ...CORPOS_DESLIZAMENTO, ...EST_CORPOS };

export const DESL_SVGS: Record<string, string> = catalogoSobDemanda(DESL_CORPOS, LEGADO);
