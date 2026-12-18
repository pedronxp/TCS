/** Corpo do e-mail mensal. Fica em arquivo próprio para o console mostrar o modelo real. */
export interface ResumoMensal {
  vistorias?: number;
  vistorias_mes_anterior?: number;
  alto_risco?: number;
  risco_medio?: number;
  agentes_ativos?: number;
  top_agentes?: { agente: string; vistorias: number }[];
  qe?: { avaliadas?: number; aprovadas?: number; nota_media?: number | null };
}

const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
export const competenciaLabel = (c: string) => {
  const [y, m] = c.split('-');
  return `${MESES[Number(m) - 1]} de ${y}`;
};

function variacao(atual: number, anterior: number): string {
  if (anterior === 0) return atual > 0 ? '↑ novo' : '—';
  const pct = Math.round(((atual - anterior) / anterior) * 100);
  if (pct === 0) return 'estável';
  return pct > 0 ? `↑ ${pct}% vs mês anterior` : `↓ ${Math.abs(pct)}% vs mês anterior`;
}

const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function buildHtml(org: string, competencia: string, r: ResumoMensal): string {
  const topAgentes = (r.top_agentes ?? [])
    .map(a => `<li><strong>${escapeHtml(a.agente)}</strong> — ${escapeHtml(a.vistorias)} vistoria(s)</li>`).join('');
  const qe = r.qe ?? {};
  const aprovPct = qe.avaliadas ? Math.round((qe.aprovadas ?? 0) / qe.avaliadas * 100) : null;

  return `
  <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1f2937">
    <h2 style="color:#0f5132">Resumo de ${competenciaLabel(competencia)}</h2>
    <p style="color:#6b7280">${escapeHtml(org)}</p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      <tr><td style="padding:8px;border-bottom:1px solid #e5e7eb">Vistorias no mês</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right"><strong>${escapeHtml(r.vistorias ?? 0)}</strong></td></tr>
      <tr><td style="padding:8px;border-bottom:1px solid #e5e7eb">Comparativo</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right">${variacao(r.vistorias ?? 0, r.vistorias_mes_anterior ?? 0)}</td></tr>
      <tr><td style="padding:8px;border-bottom:1px solid #e5e7eb">Alto risco (R3/R4)</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right"><strong>${escapeHtml(r.alto_risco ?? 0)}</strong></td></tr>
      <tr><td style="padding:8px;border-bottom:1px solid #e5e7eb">Agentes ativos</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right">${escapeHtml(r.agentes_ativos ?? 0)}</td></tr>
      ${aprovPct !== null ? `<tr><td style="padding:8px;border-bottom:1px solid #e5e7eb">Qualidade (QE): aprovação</td>
          <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:right">${aprovPct}%${qe.nota_media != null ? ` · nota média ${qe.nota_media}` : ''}</td></tr>` : ''}
    </table>
    ${topAgentes ? `<h3 style="margin-top:20px;font-size:15px">Top agentes</h3><ul style="font-size:14px;padding-left:18px">${topAgentes}</ul>` : ''}
    <p style="margin-top:24px;font-size:12px;color:#9ca3af">
      Gerado automaticamente pelo sistema TCS. Responda este e-mail se algo parecer estranho.
    </p>
  </div>`;
}
