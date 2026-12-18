/**
 * send-monthly-report (F8 — Retenção)
 *
 * Chamada pelo cron `send-monthly-report` (pg_cron → net.http_post) nos dias 1-3
 * do mês. Busca relatórios gerados (org_monthly_reports.enviado_em IS NULL),
 * monta o HTML com o resumo do mês e o comparativo, e envia por e-mail (Resend)
 * para os admins/master de cada organização.
 *
 * Segurança: exige header x-cron-secret igual a ai_cron_settings.cron_secret.
 */

import { buildHtml, competenciaLabel, type ResumoMensal } from './emailTemplate.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const FROM_NAME = 'TCS — Relatório de Risco';
const FROM_EMAIL = Deno.env.get('RESEND_FROM_EMAIL') ?? 'onboarding@resend.dev';
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

interface Relatorio {
  id: string;
  organization_id: string;
  competencia: string; // 'YYYY-MM'
  resumo: ResumoMensal;
  organizations?: { display_name: string } | null;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!RESEND_API_KEY) return new Response(JSON.stringify({ error: 'resend_not_configured' }), { status: 500 });
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return new Response(JSON.stringify({ error: 'supabase_not_configured' }), { status: 500 });

  const cronSecret = req.headers.get('x-cron-secret') ?? '';
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
  const { data: cfg } = await supabase
    .from('ai_cron_settings').select('cron_secret').eq('id', true).maybeSingle();
  if (!cfg?.cron_secret || cronSecret !== cfg.cron_secret) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 });
  }

  const { data: relatorios, error } = await supabase
    .from('org_monthly_reports')
    .select('id, organization_id, competencia, resumo, organizations(display_name)')
    .is('enviado_em', null)
    .limit(50);
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

  let enviados = 0;
  const falhas: string[] = [];

  for (const rel of (relatorios ?? []) as Relatorio[]) {
    const { data: admins } = await supabase
      .from('organization_members')
      .select('users: user_id (email, name)')
      .eq('organization_id', rel.organization_id)
      .eq('status', 'active')
      .in('role', ['admin', 'master']);

    const destinatarios = (admins ?? [])
      .map((a: any) => a.users?.email)
      .filter((e: string | undefined): e is string => !!e);

    if (destinatarios.length === 0) {
      falhas.push(`${rel.id}:sem_admins`);
      continue;
    }

    const orgNome = rel.organizations?.display_name ?? 'Sua organização';
    const html = buildHtml(orgNome, rel.competencia, rel.resumo);

    try {
      for (const to of new Set(destinatarios)) {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: `${FROM_NAME} <${FROM_EMAIL}>`,
            to: [to],
            subject: `Relatório mensal — ${competenciaLabel(rel.competencia)} · ${orgNome}`,
            html,
          }),
        });
        if (!res.ok) throw new Error(`resend ${res.status}: ${await res.text()}`);
      }
      await supabase.from('org_monthly_reports').update({ enviado_em: new Date().toISOString() }).eq('id', rel.id);
      enviados += 1;
    } catch (e) {
      falhas.push(`${rel.id}:${String(e)}`);
    }
  }

  return new Response(JSON.stringify({ relatorios_enviados: enviados, falhas }), {
    headers: { 'Content-Type': 'application/json', 'Connection': 'keep-alive' },
  });
});
