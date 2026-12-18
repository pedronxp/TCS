/**
 * utils/formularioSvgs.ts
 * Desenhos das opções e perguntas dos modelos de formulário que não têm
 * desenho em utils/deslizamentoSvgs.ts. Renderizados com SvgXml (react-native-svg).
 *
 * Desenho técnico (utils/desenhoTecnico.ts): corte/elevação em viewBox 160×100, montado
 * sob demanda e guardado em memória, em duas variantes do mesmo corpo:
 *   - "miniatura" para o cartão da opção (padrão de FORM_SVGS[k] e svgDaOpcao);
 *   - "detalhe" para o quadro grande do wizard (padrão de svgDaPergunta).
 * Regras: só elementos básicos (sem script, style, foreignObject, image, filter ou fonte externa);
 * mesma cena entre opções da mesma pergunta; nada de R1–R4, peso ou pontuação; a cor de destaque
 * nunca é a única diferença. Opção com limite (30 cm, 1 m…): mostra a condição logo acima do limite.
 */
import { desenhar, catalogoSobDemanda, type Corpo, type VarianteDesenho } from './desenhoTecnico';
import { DESL_CORPOS, DESL_SVGS } from './deslizamentoSvgs';
import { DESL_FORM_CORPOS } from './desenhos/deslizamento';
import { INUND_CORPOS } from './desenhos/inundacao';
import { VG_CORPOS } from './desenhos/vistoriaGeral';
import { BUE_CORPOS } from './desenhos/bueiro';
import { PON_CORPOS } from './desenhos/ponte';
import { INC_CORPOS } from './desenhos/incendio';
import { ARV_CORPOS } from './desenhos/arvore';
import { EST_FORM_CORPOS } from './desenhos/estrutural';

export type { VarianteDesenho } from './desenhoTecnico';

/** Desenhos ainda no formato antigo (100×100), trocados lote a lote. */
const LEGADO: Record<string, string> = {};

const FORM_CORPOS: Record<string, Corpo> = { ...DESL_FORM_CORPOS, ...INUND_CORPOS, ...VG_CORPOS, ...BUE_CORPOS, ...PON_CORPOS, ...INC_CORPOS, ...ARV_CORPOS, ...EST_FORM_CORPOS };

export const FORM_SVGS: Record<string, string> = catalogoSobDemanda(FORM_CORPOS, LEGADO);

/**
 * "codigo:opcaoId" → chave em FORM_SVGS (codigo = id do JSON do modelo).
 * "codigo:perguntaId:opcaoId" quando o id da opção se repete no modelo (ex.: "inexistente").
 */
export const FORM_SVG_POR_OPCAO: Record<string, string> = {
  'risco_inundacao_v1:sem_evidencia': 'inund_q1_sem_evidencia',
  'risco_inundacao_v1:alagamento_lento': 'inund_q1_alagamento_lento',
  'risco_inundacao_v1:inundacao_progressiva': 'inund_q1_inundacao_progressiva',
  'risco_inundacao_v1:enxurrada_correnteza': 'inund_q1_enxurrada_correnteza',
  'risco_inundacao_v1:sem_marca': 'inund_q2_sem_marca',
  'risco_inundacao_v1:lamina_baixa': 'inund_q2_lamina_baixa',
  'risco_inundacao_v1:lamina_media': 'inund_q2_lamina_media',
  'risco_inundacao_v1:lamina_alta': 'inund_q2_lamina_alta',
  'risco_inundacao_v1:escoamento_normal': 'inund_q3_escoamento_normal',
  'risco_inundacao_v1:escoamento_lento': 'inund_q3_escoamento_lento',
  'risco_inundacao_v1:drenagem_insuficiente': 'inund_q3_drenagem_insuficiente',
  'risco_inundacao_v1:drenagem_obstruida': 'inund_q3_drenagem_obstruida',
  'risco_inundacao_v1:area_elevada': 'inund_q4_area_elevada',
  'risco_inundacao_v1:baixo_localizado': 'inund_q4_baixo_localizado',
  'risco_inundacao_v1:varzea_margem': 'inund_q4_varzea_margem',
  'risco_inundacao_v1:canal_passagem': 'inund_q4_canal_passagem',
  'risco_inundacao_v1:sem_erosao': 'inund_q5_sem_erosao',
  'risco_inundacao_v1:erosao_leve': 'inund_q5_erosao_leve',
  'risco_inundacao_v1:erosao_visivel': 'inund_q5_erosao_visivel',
  'risco_inundacao_v1:solapamento_ativo': 'inund_q5_solapamento_ativo',
  'risco_inundacao_v1:sem_pessoas': 'inund_q6_sem_pessoas',
  'risco_inundacao_v1:ocupacao_eventual': 'inund_q6_ocupacao_eventual',
  'risco_inundacao_v1:residencias_proximas': 'inund_q6_residencias_proximas',
  'risco_inundacao_v1:vulneraveis_expostos': 'inund_q6_vulneraveis_expostos',
  'risco_inundacao_v1:sem_dano': 'inund_q7_sem_dano',
  'risco_inundacao_v1:dano_localizado': 'inund_q7_dano_localizado',
  'risco_inundacao_v1:imovel_ou_via_atingida': 'inund_q7_imovel_ou_via_atingida',
  'risco_inundacao_v1:infraestrutura_critica': 'inund_q7_infraestrutura_critica',
  'risco_inundacao_v1:acesso_livre': 'inund_q8_acesso_livre',
  'risco_inundacao_v1:acesso_atencao': 'inund_q8_acesso_atencao',
  'risco_inundacao_v1:acesso_restrito': 'inund_q8_acesso_restrito',
  'risco_inundacao_v1:acesso_bloqueado': 'inund_q8_acesso_bloqueado',
  'inspecao_bueiro_drenagem_v1:integro': 'bue_q1_integro',
  'inspecao_bueiro_drenagem_v1:desgaste': 'bue_q1_desgaste',
  'inspecao_bueiro_drenagem_v1:dano_relevante': 'bue_q1_dano_relevante',
  'inspecao_bueiro_drenagem_v1:ruptura': 'bue_q1_ruptura',
  'inspecao_bueiro_drenagem_v1:sem_obstrucao': 'bue_q2_sem_obstrucao',
  'inspecao_bueiro_drenagem_v1:obstrucao_leve': 'bue_q2_obstrucao_leve',
  'inspecao_bueiro_drenagem_v1:obstrucao_parcial': 'bue_q2_obstrucao_parcial',
  'inspecao_bueiro_drenagem_v1:obstrucao_total': 'bue_q2_obstrucao_total',
  'inspecao_bueiro_drenagem_v1:capacidade_adequada': 'bue_q3_capacidade_adequada',
  'inspecao_bueiro_drenagem_v1:capacidade_reduzida': 'bue_q3_capacidade_reduzida',
  'inspecao_bueiro_drenagem_v1:transbordamento_local': 'bue_q3_transbordamento_local',
  'inspecao_bueiro_drenagem_v1:sem_capacidade': 'bue_q3_sem_capacidade',
  'inspecao_bueiro_drenagem_v1:sem_erosao': 'bue_q4_sem_erosao',
  'inspecao_bueiro_drenagem_v1:erosao_leve': 'bue_q4_erosao_leve',
  'inspecao_bueiro_drenagem_v1:erosao_proxima': 'bue_q4_erosao_proxima',
  'inspecao_bueiro_drenagem_v1:erosao_ativa': 'bue_q4_erosao_ativa',
  'inspecao_bueiro_drenagem_v1:sem_material': 'bue_q5_sem_material',
  'inspecao_bueiro_drenagem_v1:material_pontual': 'bue_q5_material_pontual',
  'inspecao_bueiro_drenagem_v1:assoreamento_relevante': 'bue_q5_assoreamento_relevante',
  'inspecao_bueiro_drenagem_v1:bloqueio_por_material': 'bue_q5_bloqueio_por_material',
  'inspecao_bueiro_drenagem_v1:estrutura_integra': 'bue_q6_estrutura_integra',
  'inspecao_bueiro_drenagem_v1:fissura_desgaste': 'bue_q6_fissura_desgaste',
  'inspecao_bueiro_drenagem_v1:deslocamento_parcial': 'bue_q6_deslocamento_parcial',
  'inspecao_bueiro_drenagem_v1:colapso_estrutural': 'bue_q6_colapso_estrutural',
  'inspecao_bueiro_drenagem_v1:sem_efeito': 'bue_q7_sem_efeito',
  'inspecao_bueiro_drenagem_v1:acumulo_local': 'bue_q7_acumulo_local',
  'inspecao_bueiro_drenagem_v1:dano_pavimento': 'bue_q7_dano_pavimento',
  'inspecao_bueiro_drenagem_v1:ruptura_via': 'bue_q7_ruptura_via',
  'inspecao_bueiro_drenagem_v1:sem_alvo': 'bue_q8_sem_alvo',
  'inspecao_bueiro_drenagem_v1:alvo_eventual': 'bue_q8_alvo_eventual',
  'inspecao_bueiro_drenagem_v1:imovel_ou_via': 'bue_q8_imovel_ou_via',
  'inspecao_bueiro_drenagem_v1:infraestrutura_essencial': 'bue_q8_infraestrutura_essencial',
  'inspecao_bueiro_drenagem_v1:acesso_facil': 'bue_q9_acesso_facil',
  'inspecao_bueiro_drenagem_v1:acesso_condicionado': 'bue_q9_acesso_condicionado',
  'inspecao_bueiro_drenagem_v1:acesso_dificil': 'bue_q9_acesso_dificil',
  'inspecao_bueiro_drenagem_v1:acesso_inseguro': 'bue_q9_acesso_inseguro',
  'inspecao_ponte_passarela_v1:boa': 'pon_q1_boa',
  'inspecao_ponte_passarela_v1:desgaste': 'pon_q1_desgaste',
  'inspecao_ponte_passarela_v1:dano_relevante': 'pon_q1_dano_relevante',
  'inspecao_ponte_passarela_v1:instabilidade': 'pon_q1_instabilidade',
  'inspecao_ponte_passarela_v1:tabuleiro_integro': 'pon_q2_tabuleiro_integro',
  'inspecao_ponte_passarela_v1:desgaste_superficial': 'pon_q2_desgaste_superficial',
  'inspecao_ponte_passarela_v1:deformacao_local': 'pon_q2_deformacao_local',
  'inspecao_ponte_passarela_v1:ruptura_tabuleiro': 'pon_q2_ruptura_tabuleiro',
  'inspecao_ponte_passarela_v1:protecao_integra': 'pon_q3_protecao_integra',
  'inspecao_ponte_passarela_v1:protecao_desgastada': 'pon_q3_protecao_desgastada',
  'inspecao_ponte_passarela_v1:protecao_incompleta': 'pon_q3_protecao_incompleta',
  'inspecao_ponte_passarela_v1:queda_livre': 'pon_q3_queda_livre',
  'inspecao_ponte_passarela_v1:sem_dano_concreto': 'pon_q4_sem_dano_concreto',
  'inspecao_ponte_passarela_v1:fissura_leve': 'pon_q4_fissura_leve',
  'inspecao_ponte_passarela_v1:trinca_desplacamento': 'pon_q4_trinca_desplacamento',
  'inspecao_ponte_passarela_v1:dano_estrutural_grave': 'pon_q4_dano_estrutural_grave',
  'inspecao_ponte_passarela_v1:alinhamento_normal': 'pon_q5_alinhamento_normal',
  'inspecao_ponte_passarela_v1:desalinhamento_sutil': 'pon_q5_desalinhamento_sutil',
  'inspecao_ponte_passarela_v1:deformacao_visivel': 'pon_q5_deformacao_visivel',
  'inspecao_ponte_passarela_v1:inclinacao_grave': 'pon_q5_inclinacao_grave',
  'inspecao_ponte_passarela_v1:apoio_integro': 'pon_q6_apoio_integro',
  'inspecao_ponte_passarela_v1:desgaste_apoio': 'pon_q6_desgaste_apoio',
  'inspecao_ponte_passarela_v1:dano_apoio': 'pon_q6_dano_apoio',
  'inspecao_ponte_passarela_v1:perda_apoio': 'pon_q6_perda_apoio',
  'inspecao_ponte_passarela_v1:margem_estavel': 'pon_q7_margem_estavel',
  'inspecao_ponte_passarela_v1:erosao_inicial': 'pon_q7_erosao_inicial',
  'inspecao_ponte_passarela_v1:erosao_proxima_apoio': 'pon_q7_erosao_proxima_apoio',
  'inspecao_ponte_passarela_v1:solapamento_apoio': 'pon_q7_solapamento_apoio',
  'inspecao_ponte_passarela_v1:uso_baixo': 'pon_q8_uso_baixo',
  'inspecao_ponte_passarela_v1:uso_moderado': 'pon_q8_uso_moderado',
  'inspecao_ponte_passarela_v1:uso_intenso': 'pon_q8_uso_intenso',
  'inspecao_ponte_passarela_v1:uso_vulneravel': 'pon_q8_uso_vulneravel',
  'risco_incendio_vegetacao_v1:sem_fogo': 'inc_q1_sem_fogo',
  'risco_incendio_vegetacao_v1:vegetacao_suscetivel': 'inc_q1_vegetacao_suscetivel',
  'risco_incendio_vegetacao_v1:fumaca_ou_foco': 'inc_q1_fumaca_ou_foco',
  'risco_incendio_vegetacao_v1:fogo_propagando': 'inc_q1_fogo_propagando',
  'risco_incendio_vegetacao_v1:vegetacao_umida': 'inc_q2_vegetacao_umida',
  'risco_incendio_vegetacao_v1:secamento_local': 'inc_q2_secamento_local',
  'risco_incendio_vegetacao_v1:vegetacao_seca': 'inc_q2_vegetacao_seca',
  'risco_incendio_vegetacao_v1:material_extremamente_seco': 'inc_q2_material_extremamente_seco',
  'risco_incendio_vegetacao_v1:baixo': 'inc_q3_baixo',
  'risco_incendio_vegetacao_v1:moderado': 'inc_q3_moderado',
  'risco_incendio_vegetacao_v1:alto': 'inc_q3_alto',
  'risco_incendio_vegetacao_v1:muito_alto': 'inc_q3_muito_alto',
  'risco_incendio_vegetacao_v1:propagacao_limitada': 'inc_q4_propagacao_limitada',
  'risco_incendio_vegetacao_v1:propagacao_direcionada': 'inc_q4_propagacao_direcionada',
  'risco_incendio_vegetacao_v1:propagacao_facilitada': 'inc_q4_propagacao_facilitada',
  'risco_incendio_vegetacao_v1:propagacao_rapida': 'inc_q4_propagacao_rapida',
  'risco_incendio_vegetacao_v1:sem_exposicao': 'inc_q5_sem_exposicao',
  'risco_incendio_vegetacao_v1:alvo_distante': 'inc_q5_alvo_distante',
  'risco_incendio_vegetacao_v1:imoveis_proximos': 'inc_q5_imoveis_proximos',
  'risco_incendio_vegetacao_v1:alvo_ameacado': 'inc_q5_alvo_ameacado',
  'risco_incendio_vegetacao_v1:sem_pessoas': 'inund_q6_sem_pessoas',
  'risco_incendio_vegetacao_v1:circulacao_eventual': 'inund_q6_ocupacao_eventual',
  'risco_incendio_vegetacao_v1:ocupacao_frequente': 'inund_q6_residencias_proximas',
  'risco_incendio_vegetacao_v1:vulneraveis_expostos': 'inund_q6_vulneraveis_expostos',
  'risco_incendio_vegetacao_v1:acesso_bom': 'inc_q7_acesso_bom',
  'risco_incendio_vegetacao_v1:acesso_limitado': 'inc_q7_acesso_limitado',
  'risco_incendio_vegetacao_v1:acesso_dificil': 'inc_q7_acesso_dificil',
  'risco_incendio_vegetacao_v1:sem_acesso_seguro': 'inc_q7_sem_acesso_seguro',
  'risco_incendio_vegetacao_v1:manutencao_adequada': 'inc_q9_manutencao_adequada',
  'risco_incendio_vegetacao_v1:manutencao_parcial': 'inc_q9_manutencao_parcial',
  'risco_incendio_vegetacao_v1:sem_aceiro_suficiente': 'inc_q9_sem_aceiro_suficiente',
  'risco_incendio_vegetacao_v1:area_sem_controle': 'inc_q9_area_sem_controle',
  'avaliacao_arvore_cbmmg_v1:pessoas_frequente': 'arv_item1_pessoas_frequente',
  'avaliacao_arvore_cbmmg_v1:pessoas_ocasional': 'arv_item1_pessoas_ocasional',
  'avaliacao_arvore_cbmmg_v1:bens_propriedades': 'arv_item1_bens_propriedades',
  'avaliacao_arvore_cbmmg_v1:nenhum_alvo': 'arv_item1_nenhum_alvo',
  'avaliacao_arvore_cbmmg_v1:extremamente_alto': 'arv_item2_extremamente_alto',
  'avaliacao_arvore_cbmmg_v1:alto': 'arv_item2_alto',
  'avaliacao_arvore_cbmmg_v1:moderado': 'arv_item2_moderado',
  'avaliacao_arvore_cbmmg_v1:baixo': 'arv_item2_baixo',
  'avaliacao_arvore_cbmmg_v1:maior_51': 'arv_item3_maior_51',
  'avaliacao_arvore_cbmmg_v1:entre_10_51': 'arv_item3_entre_10_51',
  'avaliacao_arvore_cbmmg_v1:menor_10': 'arv_item3_menor_10',
  'vistoria_deslizamento_v2:desl2_q1:inexistente': 'inex_desl_encosta',
  'vistoria_deslizamento_v2:desl2_q2:inexistente': 'inex_desl_inclinacao',
  'vistoria_deslizamento_v2:desl2_q4:inexistente': 'inex_desl_vegetacao',
  'vistoria_deslizamento_v2:desl2_q5:inexistente': 'inex_desl_trinca',
  'vistoria_deslizamento_v2:desl2_q6:inexistente': 'inex_desl_degrau',
  'vistoria_deslizamento_v2:desl2_q7:inexistente': 'inex_desl_estruturas',
  'vistoria_deslizamento_v2:desl2_q8:inexistente': 'inex_desl_muro',
  'vistoria_deslizamento_v2:desl2_q9:inexistente': 'inex_desl_trinca_escorregamento',
  'vistoria_deslizamento_v2:desl2_q10:inexistente': 'inex_desl_processo',
  'vistoria_deslizamento_v3:desl2_q1:inexistente': 'inex_desl_encosta',
  'vistoria_deslizamento_v3:desl2_q2:inexistente': 'inex_desl_inclinacao',
  'vistoria_deslizamento_v3:desl2_q3:inexistente': 'inex_desl_drenagem',
  'vistoria_deslizamento_v3:desl2_q4:inexistente': 'inex_desl_vegetacao',
  'vistoria_deslizamento_v3:desl2_q5:inexistente': 'inex_desl_trinca',
  'vistoria_deslizamento_v3:desl2_q6:inexistente': 'inex_desl_degrau',
  'vistoria_deslizamento_v3:desl2_q7:inexistente': 'inex_desl_estruturas',
  'vistoria_deslizamento_v3:desl2_q8:inexistente': 'inex_desl_muro',
  'vistoria_deslizamento_v3:desl2_q9:inexistente': 'inex_desl_trinca_escorregamento',
  'vistoria_deslizamento_v3:desl2_q10:inexistente': 'inex_desl_processo',
  'risco_estrutural_novo_v1:est_q1:inexistente': 'inex_est_fundacao',
  'risco_estrutural_novo_v1:est_q2:inexistente': 'inex_est_estrutura',
  'risco_estrutural_novo_v1:est_q3:inexistente': 'inex_est_alvenaria',
  'risco_estrutural_novo_v1:est_q4:inexistente': 'inex_est_cobertura',
  'risco_estrutural_novo_v1:est_q5:inexistente': 'inex_est_piso',
  'risco_estrutural_novo_v1:est_q6:inexistente': 'inex_est_escada',
  'risco_estrutural_novo_v1:est_q7:inexistente': 'inex_est_muro_arrimo',
  'risco_estrutural_novo_v1:est_q8:inexistente': 'inex_est_fachada',
  'risco_estrutural_novo_v1:est_q9:inexistente': 'inex_est_drenagem',
  'risco_estrutural_novo_v1:est_q10:inexistente': 'inex_est_talude',
  'risco_estrutural_novo_v2:est_q1:inexistente': 'inex_est_fundacao',
  'risco_estrutural_novo_v2:est_q2:inexistente': 'inex_est_estrutura',
  'risco_estrutural_novo_v2:est_q4:inexistente': 'inex_est_cobertura',
  'vistoria_geral_v1:ameaca_desab_casa': 'vg_desab_casa_ameaca',
  'vistoria_geral_v1:ameaca_desab_muro': 'vg_desab_muro_ameaca',
  'vistoria_geral_v1:ameaca_escor_barranco': 'vg_escor_barranco_ameaca',
  'vistoria_geral_v1:ameaca_escor_pedra': 'vg_escor_pedra_ameaca',
  'vistoria_geral_v1:desab_casa': 'vg_desab_casa',
  'vistoria_geral_v1:desab_muro': 'vg_desab_muro',
  'vistoria_geral_v1:escor_barranco': 'vg_escor_barranco',
  'vistoria_geral_v1:escor_pedra': 'vg_escor_pedra',
  'vistoria_geral_v1:inundacao': 'vg_inundacao',
  'vistoria_geral_v1:alagamento': 'vg_alagamento',
  'vistoria_geral_v1:queimada': 'vg_queimada',
  'vistoria_geral_v1:incendio': 'vg_incendio',
  'vistoria_geral_v1:desabrigada': 'vg_desabrigada',
  'vistoria_geral_v1:desalojada': 'vg_desalojada',
  'vistoria_geral_v1:afogamento': 'vg_afogamento',
  'vistoria_geral_v1:outros': 'vg_outros',
  'vistoria_deslizamento_v3:desl2_q2:q2_f': 'desl3_q2_negativa',
};

/** "codigo:perguntaId" → desenho de referência da pergunta inteira. */
export const FORM_SVG_POR_PERGUNTA: Record<string, string> = {
  'vistoria_deslizamento_v3:desl2_q2_exposicao_altura_distancia': 'desl3_ref_altura_distancia',
};

/** Qualquer chave (svgKey dos JSON ou chave dos mapas) na variante pedida; miniatura por padrão. */
export function desenhoPorChave(chave: string | null | undefined, variante: VarianteDesenho = 'miniatura'): string | undefined {
  if (!chave) return undefined;
  const corpo = FORM_CORPOS[chave] ?? DESL_CORPOS[chave];
  if (corpo) return desenhar(chave, corpo, variante);
  return LEGADO[chave] ?? DESL_SVGS[chave];
}

/** Desenho da opção (miniatura por padrão): a chave com a pergunta tem prioridade sobre a chave só com a opção. */
export function svgDaOpcao(codigo: string | undefined, perguntaId: string, opcaoId: string, variante: VarianteDesenho = 'miniatura'): string | undefined {
  if (!codigo) return undefined;
  return desenhoPorChave(FORM_SVG_POR_OPCAO[`${codigo}:${perguntaId}:${opcaoId}`] ?? FORM_SVG_POR_OPCAO[`${codigo}:${opcaoId}`], variante);
}

/** Desenho de referência da pergunta (detalhe por padrão: vai no quadro grande). */
export function svgDaPergunta(codigo: string | undefined, perguntaId: string, variante: VarianteDesenho = 'detalhe'): string | undefined {
  if (!codigo) return undefined;
  return desenhoPorChave(FORM_SVG_POR_PERGUNTA[`${codigo}:${perguntaId}`], variante);
}
