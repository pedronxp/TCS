type ScopeProfile = { uid: string; role: string; municipio?: string | null };

const quoted = (value: string) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/**
 * Filtro `.or()` do PostgREST para quem acompanha um município. A vistoria feita
 * fora dele (o GPS ou o CEP definem `municipio`) continua visível pelo município
 * do agente, e a própria pessoa sempre vê o que fez. Null = sem filtro municipal.
 */
export function municipalInspectionFilter(profile: ScopeProfile | null | undefined): string | null {
  if (!profile?.municipio || ['master_admin', 'owner', 'agent'].includes(profile.role)) return null;
  const municipio = quoted(profile.municipio);
  return `municipio.eq.${municipio},municipio_agente.eq.${municipio},agenteUid.eq.${quoted(profile.uid)}`;
}
