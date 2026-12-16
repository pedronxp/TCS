/**
 * Identidade institucional do cabeçalho do documento. Chega pronta ao gerador:
 * quem lê o cadastro do painel monta este objeto. Campo vazio usa o padrão
 * (brasão do sistema, "Defesa Civil de <município da vistoria>", sem frase).
 */
export interface DocumentIdentity {
  /** Brasão em data URI (png, jpeg, webp ou svg+xml em base64). */
  crestDataUri?: string;
  title?: string;
  motto?: string;
  agencyLine?: string;
}
