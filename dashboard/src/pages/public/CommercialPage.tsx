import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardList,
  FileCheck2,
  FileText,
  Home,
  Map,
  ShieldCheck,
  Users,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { TcsMark } from '@/components/brand/TcsMark';
import { supabase, supabaseConfigurationAvailable } from '@/lib/supabase';
import { cn } from '@/lib/utils';
import { RiskTag } from '@/pages/portal/PortalParts';
import { normalizeRisk, RISK_CODES } from '@/pages/portal/portalPresentation';

interface PublicMarketingSnapshot {
  total_vistorias: number;
  pendencias: number;
  agentes: number;
  updated_at: string;
}

// Fictícios de propósito: a página é pública e não mostra protocolo real.
const exampleProtocols = [
  { protocolo: 'TCS-EXEMPLO-000004', risco: 'r4', endereco: 'Rua das Acácias, 120', quando: 'Hoje 13:40' },
  { protocolo: 'TCS-EXEMPLO-000003', risco: 'r3', endereco: 'Av. Central, 845', quando: 'Hoje 10:15' },
  { protocolo: 'TCS-EXEMPLO-000002', risco: 'r2', endereco: 'Rua das Palmeiras, 32', quando: 'Ontem' },
  { protocolo: 'TCS-EXEMPLO-000001', risco: 'r1', endereco: 'Rua do Campo, 210', quando: 'Ontem' },
];

// Funções reais do sistema — nada de promessa que o produto não entrega.
const functions: Array<{ title: string; text: string; icon: LucideIcon; visual: ReactNode }> = [
  {
    title: 'Vistoria offline',
    text: 'O agente registra formulário, fotos e GPS sem sinal. Tudo fica no aparelho e sincroniza sozinho quando a rede volta.',
    icon: WifiOff,
    visual: <OfflineVisual />,
  },
  {
    title: 'Risco R1–R4 calculado',
    text: 'Pontuação por pesos do formulário, conduta recomendada por nível e revisão de qualidade antes do laudo.',
    icon: ShieldCheck,
    visual: <div className="grid grid-cols-2 gap-2">{RISK_CODES.map((code) => <RiskTag key={code} risk={code} className="rounded-md bg-card px-1.5 py-1" />)}</div>,
  },
  {
    title: 'Laudo e ciência do morador',
    text: 'Laudo em PDF gerado da própria vistoria. O morador dá ciência por assinatura no aparelho ou por link, sem criar conta.',
    icon: FileCheck2,
    visual: <ReportVisual />,
  },
  {
    title: 'Painel municipal',
    text: 'Mapa por risco, agenda da equipe, documentos e relatórios para a coordenação da Defesa Civil.',
    icon: Map,
    visual: <MapVisual />,
  },
];

// Somente o que o sistema faz hoje (sem segundo fator; CPF só no termo, quando ativado).
const securityControls = [
  'Isolamento por organização com Row Level Security no banco',
  'Senha confirmada de novo em ações sensíveis, como rotação de séries de protocolo',
  'Trilha de auditoria completa e exportável, por pessoa e resultado',
  'Sessões e dispositivos gerenciados pelo console',
  'LGPD: só os dados pessoais necessários; o CPF só aparece no Termo de Interdição quando o painel ativa essa opção',
  'Ciência vinculada à versão exata do documento apresentado',
] as const;

type PreviewView = 'portal' | 'app';

export function CommercialPage() {
  const [view, setView] = useState<PreviewView>('portal');
  return (
    <div className="overflow-x-clip pb-16">
      <section id="produto" className="px-4 pt-12 text-center sm:px-8 sm:pt-[60px] lg:px-12">
        <p className="text-[15px] font-semibold text-muted-foreground sm:text-[19px] sm:leading-6">TCS · Relatório de Risco para a Defesa Civil</p>
        <h1 className="mx-auto mt-3 max-w-[980px] text-[34px] font-bold leading-[40px] tracking-[-0.01em] sm:text-5xl sm:leading-[54px] lg:text-[64px] lg:leading-[68px] lg:tracking-[-0.0125em]">
          Registre a vistoria uma vez.{' '}
          <span className="sm:block">Use a evidência até a decisão.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-[720px] text-[17px] leading-[26px] text-muted-foreground sm:text-[21px] sm:leading-[30px]">
          Do campo ao gabinete: vistoria mesmo sem sinal, risco classificado de R1 a R4, laudo com ciência do morador e painel para a gestão municipal.
        </p>
        <div className="mt-7 flex flex-col items-center justify-center gap-2 sm:flex-row sm:gap-3">
          <Button asChild className="h-11 w-full rounded-[10px] px-5 text-[15px] font-semibold sm:h-10 sm:w-auto"><Link to="/planos">Ver planos</Link></Button>
          <Button asChild variant="link" className="h-11 px-3 text-[15px] font-semibold sm:h-10"><Link to="/entrar">Entrar no portal<ChevronRight aria-hidden="true" /></Link></Button>
        </div>

        <div className="mx-auto mt-9 w-full max-w-[348px]" role="radiogroup" aria-label="Prévia do produto">
          <div className="grid grid-cols-2 gap-0.5 rounded-[9px] bg-secondary p-0.5">
            {([['portal', 'Portal'], ['app', 'Aplicativo']] as const).map(([value, label]) => (
              <Button
                key={value}
                variant="ghost"
                type="button"
                role="radio"
                aria-checked={view === value}
                onClick={() => setView(value)}
                className={cn('h-auto min-h-9 rounded-[7px] px-2 text-[13px] font-semibold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none max-lg:min-h-11', view === value ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        <div className="mx-auto mt-6 max-w-[1120px]">
          {view === 'portal' ? <PortalPreview /> : <AppPreview />}
          <p className="mt-3 text-xs text-muted-foreground">Telas ilustrativas, com dados fictícios.</p>
        </div>
      </section>

      <section id="funcoes" className="scroll-mt-20 px-4 pt-16 sm:px-8 lg:px-12" aria-labelledby="funcoes-titulo">
        <div className="mx-auto max-w-[1200px]">
          <h2 id="funcoes-titulo" className="text-center text-[28px] font-bold leading-[34px] sm:text-[40px] sm:leading-[46px]">O que o TCS faz.</h2>
          <p className="mx-auto mt-3 max-w-[640px] text-center text-[17px] leading-[25px] text-muted-foreground sm:text-[19px] sm:leading-[27px]">Quatro funções que acompanham a mesma vistoria, do primeiro registro à decisão da prefeitura.</p>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {functions.map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.title} className="flex flex-col overflow-hidden rounded-[18px] border border-border/70 bg-card">
                  <div className="flex h-[150px] items-center justify-center bg-secondary/60 p-[18px]" aria-hidden="true">{item.visual}</div>
                  <div className="px-[22px] pb-6 pt-5">
                    <span className="grid h-[30px] w-[30px] place-items-center rounded-lg bg-primary text-primary-foreground" aria-hidden="true"><Icon className="h-4 w-4" /></span>
                    <h3 className="mt-3.5 text-[19px] font-semibold leading-6">{item.title}</h3>
                    <p className="mt-1.5 text-sm leading-[21px] text-muted-foreground">{item.text}</p>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section id="recursos" className="scroll-mt-20 px-4 pt-[72px] sm:px-8 lg:px-12">
        <div className="mx-auto max-w-[1120px]">
          <PublicNumbers />
          <div id="seguranca" className="scroll-mt-20 pt-10">
            <h2 className="flex items-center justify-center gap-2 text-center text-[17px] font-semibold"><ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />Segurança e governança</h2>
            <ul className="mt-6 grid gap-x-8 gap-y-3.5 px-2 sm:grid-cols-2 lg:grid-cols-3">
              {securityControls.map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm leading-5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section id="acesso" className="scroll-mt-20 px-4 pt-16 sm:px-8 lg:px-12">
        <div className="mx-auto grid max-w-[1120px] gap-5 lg:grid-cols-[1.25fr_1fr]">
          <div id="planos" className="rounded-[18px] border border-border/70 bg-card p-6 sm:px-10 sm:py-9">
            <p className="text-[15px] font-semibold text-muted-foreground">Planos</p>
            <h2 className="mt-1.5 text-[28px] font-bold leading-[34px] sm:text-[34px] sm:leading-10">Planos pelo que cada operação precisa.</h2>
            <p className="mt-2.5 text-base leading-6 text-muted-foreground">Compare agentes, vistorias e armazenamento. O acesso é liberado pela equipe TCS, sem pagamento pelo site.</p>
            <Button asChild className="mt-6 h-11 rounded-[10px] px-5 text-[15px] font-semibold sm:h-10"><Link to="/planos">Ver planos e solicitar acesso</Link></Button>
          </div>
          <div className="flex flex-col gap-5">
            <AccessCard title="Portal do cliente" description="Prefeituras, órgãos e profissionais: vistorias, mapa, documentos e equipe." action="Entrar no portal" href="/entrar" />
            <AccessCard title="Console TCS" description="Equipe TCS: clientes, vínculos, suporte, protocolos e auditoria." action="Entrar no console" href="/login" />
          </div>
        </div>
        <p className="mx-auto mt-6 max-w-[1120px] text-sm text-muted-foreground">Privacidade: <a className="font-medium text-primary underline-offset-4 hover:underline" href="mailto:privacidade@tcs.app">privacidade@tcs.app</a></p>
      </section>
    </div>
  );
}

function AccessCard({ title, description, action, href }: { title: string; description: string; action: string; href: string }) {
  return (
    <Link to={href} className="group flex flex-col gap-1.5 rounded-[18px] border border-border/70 bg-card px-[26px] py-6 outline-none transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none">
      <span className="text-[21px] font-semibold leading-[26px]">{title}</span>
      <span className="text-sm leading-5 text-muted-foreground">{description}</span>
      <span className="mt-2 flex items-center gap-1 text-[15px] font-semibold text-primary">{action}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" /></span>
    </Link>
  );
}

/** Números públicos (snapshot agregado, sem dado pessoal). */
function PublicNumbers() {
  const { snapshot, loading } = usePublicMarketingSnapshot();
  const caption = loading
    ? 'Consultando os números públicos da plataforma…'
    : snapshot
      ? `Números públicos da plataforma. Atualizado em ${formatSnapshotTimestamp(snapshot.updated_at)}.`
      : 'Os números públicos da plataforma não estão disponíveis agora.';
  return (
    <div aria-label="Números públicos da plataforma" role="region">
      <h2 className="text-center text-[28px] font-bold leading-[34px] sm:text-[40px] sm:leading-[46px]">Em operação, todos os dias.</h2>
      <p className="mx-auto mt-3 max-w-[640px] text-center text-[17px] leading-[25px] text-muted-foreground sm:text-[19px] sm:leading-[27px]" aria-live="polite">{caption}</p>
      {(loading || snapshot) && (
        <div className="mt-9 grid gap-6 rounded-[18px] border border-border/70 bg-card px-6 py-7 sm:grid-cols-3 sm:gap-8 sm:px-9">
          <PublicMetric value={formatMetric(snapshot?.total_vistorias, loading)} label="vistorias registradas" detail="com protocolo municipal único" />
          <PublicMetric value={formatMetric(snapshot?.agentes, loading)} label="agentes" detail="em prefeituras e profissionais" />
          <PublicMetric value={formatMetric(snapshot?.pendencias, loading)} label="pendências em acompanhamento" detail="vistorias aguardando retorno" />
        </div>
      )}
    </div>
  );
}

function PublicMetric({ value, label, detail }: { value: string; label: string; detail: string }) {
  return (
    <div>
      <p style={{ fontFamily: "ui-rounded, 'SF Pro Rounded', system-ui, sans-serif" }} className="text-[40px] font-bold leading-[46px] tabular-nums sm:text-[52px] sm:leading-[58px]">{value}</p>
      <p className="mt-1 text-[17px] font-semibold leading-[22px]">{label}</p>
      <p className="mt-0.5 text-sm leading-5 text-muted-foreground">{detail}</p>
    </div>
  );
}

const portalNav: Array<[string, LucideIcon]> = [
  ['Início', Home], ['Vistorias', ClipboardList], ['Mapa', Map], ['Agenda', CalendarDays], ['Documentos', FileText], ['Relatórios', BarChart3], ['Equipe', Users],
];

/** Janela do portal com dados fictícios. */
function PortalPreview() {
  return (
    <div aria-label="Prévia da operação municipal" role="img" className="overflow-hidden rounded-[14px] border border-border/70 bg-background text-left shadow-[0_30px_80px_rgba(0,0,0,0.14)]">
      <div className="flex h-[34px] items-center gap-2 border-b border-border/70 bg-card px-3.5" aria-hidden="true">
        <span className="h-[11px] w-[11px] rounded-full bg-[#FF5F57]" /><span className="h-[11px] w-[11px] rounded-full bg-[#FEBC2E]" /><span className="h-[11px] w-[11px] rounded-full bg-[#28C840]" />
        <span className="flex-1 text-center text-xs text-muted-foreground">portal.tcs.app</span><span className="w-[50px]" />
      </div>
      <div className="flex min-h-[360px] sm:min-h-[460px]">
        <aside className="hidden w-[176px] shrink-0 border-r border-border/70 bg-card px-2.5 py-3 md:block">
          <div className="flex items-center gap-2 px-1.5 pb-3"><TcsMark decorative size={22} /><span className="text-xs font-semibold">Defesa Civil · Exemplo</span></div>
          {portalNav.map(([label, Icon], index) => (
            <div key={label} className={cn('flex h-7 items-center gap-2 rounded-[7px] px-2 text-xs', index === 0 && 'bg-secondary font-semibold')}><Icon className="h-3.5 w-3.5 text-primary" />{label}</div>
          ))}
        </aside>
        <div className="min-w-0 flex-1 p-4 sm:p-6">
          <p className="text-[22px] font-bold leading-7">Início</p>
          <p className="text-xs text-muted-foreground">Exemplo ilustrativo</p>
          <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <MockStat label="Vistorias no mês" value="128" detail="+14 na semana" />
            <MockStat label="R3 e R4" value="17" detail="5 sem retorno" />
            <MockStat label="Ciências pendentes" value="9" detail="link enviado" />
            <MockStat label="Agentes em campo" value="6" detail="de 8 ativos" />
          </div>
          <div className="mt-4 overflow-hidden rounded-xl border border-border/70 bg-card">
            <p className="border-b border-border/70 px-3.5 py-2.5 text-[13px] font-semibold">Vistorias recentes</p>
            {exampleProtocols.map((item, index) => (
              <div key={item.protocolo} className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5 text-[13px]', index > 0 && 'border-t border-border/70')}>
                <span className="min-w-0 basis-full truncate sm:basis-auto sm:flex-1">{item.endereco}</span>
                <span className="font-mono text-xs text-muted-foreground max-sm:flex-1">{item.protocolo}</span>
                <RiskTag risk={normalizeRisk(item.risco)} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function MockStat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card p-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-[11px] text-muted-foreground">{detail}</p>
    </div>
  );
}

/** Três telas do aplicativo com dados fictícios. */
function AppPreview() {
  return (
    <div className="grid justify-center gap-6 sm:grid-cols-3 sm:gap-5" role="img" aria-label="Prévia do aplicativo de campo">
      <Phone caption="Rotina do agente">
        <p className="text-[22px] font-bold">Início</p>
        <div className="mt-2 grid grid-cols-2 gap-2"><MockStat label="Hoje" value="4" detail="vistorias" /><MockStat label="Pendentes" value="2" detail="para enviar" /></div>
        <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-warning-soft px-2.5 py-1.5 text-[11px] font-semibold text-warning-soft-foreground"><WifiOff className="h-3.5 w-3.5" />Sem sinal · 2 aguardando envio</p>
        <div className="mt-2 overflow-hidden rounded-xl border border-border/70 bg-card">
          {exampleProtocols.slice(0, 3).map((item, index) => (
            <div key={item.protocolo} className={cn('flex items-center gap-2 px-2.5 py-2 text-[11px]', index > 0 && 'border-t border-border/70')}>
              <RiskTag risk={normalizeRisk(item.risco)} showLabel={false} />
              <span className="min-w-0 flex-1 truncate">{item.endereco}</span>
              <span className="text-muted-foreground">{item.quando}</span>
            </div>
          ))}
        </div>
      </Phone>
      <Phone caption="Vistoria guiada, sem sinal">
        <p className="text-[11px] font-semibold text-muted-foreground">Pergunta 7 de 18 · Estrutura</p>
        <p className="mt-1 text-[17px] font-semibold leading-[22px]">Há trincas nas paredes?</p>
        <div className="mt-2 grid aspect-video place-items-center rounded-lg bg-secondary text-[11px] text-muted-foreground">Imagem de referência</div>
        {['Não há trincas', 'Trincas finas, até 1 mm', 'Trincas abertas, acima de 1 mm'].map((option, index) => (
          <div key={option} className={cn('mt-1.5 rounded-lg border px-2.5 py-2 text-[12px]', index === 2 ? 'border-primary bg-primary/10 font-semibold' : 'border-border/70 bg-card')}>{option}</div>
        ))}
      </Phone>
      <Phone caption="Risco calculado e laudo">
        <div className="text-center">
          <RiskTag risk="R3" className="text-sm" />
          <p className="mt-2 text-[11px] text-muted-foreground">Pontuação</p>
          <p className="text-[28px] font-bold leading-8 tabular-nums">62 <span className="text-sm font-normal text-muted-foreground">de 100</span></p>
        </div>
        <div className="mt-2 rounded-lg bg-secondary/70 p-2.5 text-[11px] leading-4"><span className="font-semibold">Conduta recomendada</span><br />Monitoramento e nova vistoria em até 30 dias. Orientar o morador sobre sinais de agravamento.</div>
        <div className="mt-2.5 grid h-[34px] place-items-center rounded-[9px] bg-primary text-xs font-semibold text-primary-foreground">Gerar laudo</div>
        <div className="mt-1.5 grid h-[34px] place-items-center rounded-[9px] bg-primary/10 text-xs font-semibold text-primary">Enviar link de ciência</div>
      </Phone>
    </div>
  );
}

function Phone({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <figure className="mx-auto flex w-[248px] flex-col items-center gap-3">
      <div className="h-[480px] w-full overflow-hidden rounded-[36px] border-[7px] border-foreground/90 bg-background p-3.5 pt-6 text-left shadow-[0_20px_50px_rgba(0,0,0,0.14)]">{children}</div>
      <figcaption className="text-sm font-semibold text-muted-foreground">{caption}</figcaption>
    </figure>
  );
}

function OfflineVisual() {
  return (
    <div className="w-full rounded-xl border border-border/70 bg-card p-3 text-left">
      <p className="flex items-center gap-2 text-xs font-semibold text-warning-soft-foreground"><WifiOff className="h-3.5 w-3.5" />Sem sinal</p>
      <p className="mb-2 mt-1.5 text-xs text-muted-foreground">3 vistorias salvas no aparelho</p>
      <span className="block h-[5px] overflow-hidden rounded bg-secondary"><span className="block h-full w-2/3 rounded bg-success" /></span>
      <p className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-success-soft-foreground"><Check className="h-3.5 w-3.5" />Sincroniza ao voltar a rede</p>
    </div>
  );
}

function ReportVisual() {
  return (
    <div className="w-full rounded-xl border border-border/70 bg-card p-3 text-left">
      <p className="text-xs font-semibold">Laudo de vistoria</p>
      <p className="font-mono text-[11px] text-muted-foreground">TCS-EXEMPLO-000003</p>
      <div className="mt-2 space-y-1.5"><span className="block h-1.5 w-full rounded bg-secondary" /><span className="block h-1.5 w-11/12 rounded bg-secondary" /><span className="block h-1.5 w-3/4 rounded bg-secondary" /></div>
      <p className="mt-2.5 flex items-center gap-1.5 text-xs font-semibold text-success-soft-foreground"><Check className="h-3.5 w-3.5" />Ciência registrada</p>
    </div>
  );
}

function MapVisual() {
  const dots: Array<[string, (typeof RISK_CODES)[number]]> = [['left-[18%] top-[58%]', 'R4'], ['left-[42%] top-[30%]', 'R2'], ['left-[63%] top-[62%]', 'R3'], ['left-[80%] top-[26%]', 'R1']];
  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-border/70 bg-card">
      <div className="absolute inset-0 opacity-60 [background-image:linear-gradient(hsl(var(--primary)/.09)_1px,transparent_1px),linear-gradient(90deg,hsl(var(--primary)/.09)_1px,transparent_1px)] [background-size:24px_24px]" />
      {dots.map(([position, risk]) => <RiskTag key={position} risk={risk} showLabel={false} className={cn('absolute', position)} />)}
    </div>
  );
}

function formatMetric(value: number | undefined, loading: boolean) { if (typeof value === 'number') return new Intl.NumberFormat('pt-BR').format(value); return loading ? '…' : '—'; }

function formatSnapshotTimestamp(value: string) {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return 'horário não informado';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo',
  }).format(timestamp);
}

function usePublicMarketingSnapshot() {
  const [snapshot, setSnapshot] = useState<PublicMarketingSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    if (!supabaseConfigurationAvailable) { setLoading(false); return; }
    const { data, error } = await supabase.from('public_marketing_snapshot').select('total_vistorias, pendencias, agentes, updated_at').eq('id', true).maybeSingle();
    if (!error && data && typeof data === 'object' && !Array.isArray(data)) setSnapshot(data as unknown as PublicMarketingSnapshot);
    setLoading(false);
  }, []);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    const onVisibility = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisibility); };
  }, [refresh]);
  return { snapshot, loading };
}
