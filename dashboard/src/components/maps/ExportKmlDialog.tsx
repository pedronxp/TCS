import { useState, type ReactNode } from 'react';
import { Download, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { Segmented } from '@/components/ui/Segmented';
import { RISK_FILL } from '@/components/maps/pinLayer';
import {
  coordenadaValida, detalhesVistoria, gerarKml, KML_CAMPOS, nomeVistoria,
  type KmlAgendamento, type KmlAgrupamento, type KmlCampo, type KmlRisco, type KmlVistoria,
} from '@/lib/kml';
import { riskLabel } from '@/lib/riskLevels';

type Nivel = KmlRisco | 'sem';
const NIVEIS: Nivel[] = ['r4', 'r3', 'r2', 'r1', 'sem'];
const CAMPOS = Object.keys(KML_CAMPOS) as KmlCampo[];
const nivelDe = (item: KmlVistoria): Nivel => item.nivelRisco ?? 'sem';
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
const noMapa = (item: { lat: number; lng: number }) => coordenadaValida(item.lat, item.lng);

function alternar<T>(atual: ReadonlySet<T>, valor: T) {
  const proximo = new Set(atual);
  if (!proximo.delete(valor)) proximo.add(valor);
  return proximo;
}

function Opcao({ marcado, onChange, desabilitado, children, total }: {
  marcado: boolean; onChange: () => void; desabilitado?: boolean; children: ReactNode; total?: number;
}) {
  return (
    <label className={`flex min-h-9 items-center gap-2 rounded-md px-2 text-sm ${desabilitado ? 'opacity-50' : 'cursor-pointer hover:bg-fill/[0.12]'}`}>
      <input type="checkbox" className="h-4 w-4 shrink-0 accent-primary" checked={marcado} disabled={desabilitado} onChange={onChange} />
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
      {total !== undefined && <span className="tabular-nums text-muted-foreground">{total}</span>}
    </label>
  );
}

const Cor = ({ hex }: { hex: string }) => <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: hex }} aria-hidden="true" />;

/** Explica o arquivo do Google Earth e deixa escolher o que sai nele. */
export function ExportKmlDialog({ vistorias, agendamentos, incluirAgendamentos, filtrosAtivos, onClose }: {
  vistorias: KmlVistoria[];
  agendamentos: KmlAgendamento[];
  /** Estado da camada no mapa, usado como escolha inicial. */
  incluirAgendamentos: boolean;
  filtrosAtivos: boolean;
  onClose: () => void;
}) {
  const [niveis, setNiveis] = useState<ReadonlySet<Nivel>>(() => new Set(NIVEIS));
  const [comAgenda, setComAgenda] = useState(incluirAgendamentos);
  const [campos, setCampos] = useState<ReadonlySet<KmlCampo>>(() => new Set(CAMPOS));
  const [agrupar, setAgrupar] = useState<KmlAgrupamento>('risco');
  const [nome, setNome] = useState(() => `tcs-vistorias-${new Date().toLocaleDateString('sv-SE')}`);

  const localizadas = vistorias.filter(noMapa);
  const agendaLocalizada = agendamentos.filter(noMapa);
  const escolhidas = localizadas.filter((item) => niveis.has(nivelDe(item)));
  const totalAgenda = comAgenda ? agendaLocalizada.length : 0;
  const total = escolhidas.length + totalAgenda;
  const semCoordenada = vistorias.length - localizadas.length + (comAgenda ? agendamentos.length - agendaLocalizada.length : 0);
  const exemplo = escolhidas[0];

  const baixar = () => {
    const { kml } = gerarKml({ vistorias: escolhidas, agendamentos: comAgenda ? agendaLocalizada : undefined, campos, agrupar });
    const url = URL.createObjectURL(new Blob([kml], { type: 'application/vnd.google-earth.kml+xml;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${nome.trim().replace(/\.kml$/i, '').replace(/[\\/:*?"<>|]+/g, '-') || 'tcs-vistorias'}.kml`;
    link.click();
    URL.revokeObjectURL(url);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) onClose(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle>Exportar para o Google Earth</DialogTitle>
          <DialogDescription>
            O arquivo .kml leva os pontos do mapa para o Google Earth. Cada vistoria vira um alfinete na cor do risco; ao tocar nele, abre um balão com as informações marcadas abaixo.
            {filtrosAtivos ? ' Os filtros ativos no mapa valem aqui.' : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <fieldset>
            <legend className="text-sm font-semibold">Quais pontos vão no arquivo</legend>
            <div className="mt-1">
              {NIVEIS.map((nivel) => {
                const quantos = localizadas.filter((item) => nivelDe(item) === nivel).length;
                if (nivel === 'sem' && !quantos) return null;
                return (
                  <Opcao key={nivel} marcado={quantos > 0 && niveis.has(nivel)} desabilitado={!quantos} total={quantos} onChange={() => setNiveis(alternar(niveis, nivel))}>
                    <Cor hex={RISK_FILL[nivel]} />{nivel === 'sem' ? 'Sem classificação' : riskLabel(nivel)}
                  </Opcao>
                );
              })}
              <Opcao marcado={comAgenda && agendaLocalizada.length > 0} desabilitado={!agendaLocalizada.length} total={agendaLocalizada.length} onChange={() => setComAgenda(!comAgenda)}>
                <Cor hex={RISK_FILL.agenda} />Agendamentos pendentes
              </Opcao>
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-semibold">O que aparece em cada ponto</legend>
            <div className="mt-1">
              {CAMPOS.map((campo) => (
                <Opcao key={campo} marcado={campos.has(campo)} onChange={() => setCampos(alternar(campos, campo))}>{KML_CAMPOS[campo]}</Opcao>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-sm font-semibold">Separar em pastas por</p>
            <Segmented className="mt-2" label="Separar em pastas por" value={agrupar} onChange={setAgrupar}
              options={[{ value: 'risco', label: 'Risco' }, { value: 'tipo', label: 'Tipo' }, { value: 'municipio', label: 'Município' }]} />
          </div>
          <div>
            <Label htmlFor="kml-nome" className="block text-sm font-semibold leading-5">Nome do arquivo</Label>
            <Input id="kml-nome" className="mt-2" value={nome} maxLength={80} onChange={(event) => setNome(event.target.value)} />
          </div>
        </div>

        {exemplo && (
          <section aria-label="Exemplo de ponto" className="rounded-lg bg-muted/50 p-3 text-sm">
            <p className="text-xs text-muted-foreground">Exemplo de como um ponto vai aparecer</p>
            <p className="mt-1 flex items-center gap-2 font-semibold"><Cor hex={RISK_FILL[nivelDe(exemplo)]} />{nomeVistoria(exemplo, campos)}</p>
            {detalhesVistoria(exemplo, campos).map(([rotulo, valor]) => <p key={rotulo} className="break-words"><strong>{rotulo}:</strong> {valor}</p>)}
          </section>
        )}

        <div className="flex gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Nunca vão no arquivo: nome de morador ou solicitante, fotos, respostas do formulário e laudos. A localização e a cor do risco vão sempre; confira com quem você vai compartilhar.
            <span className="mt-1 block">Para abrir: no computador, dê dois cliques no arquivo; no Google Earth da web, use Importar arquivo KML.</span>
            {semCoordenada > 0 && <strong className="mt-1 block text-foreground">{plural(semCoordenada, 'registro fica', 'registros ficam')} de fora por coordenada inválida.</strong>}
          </p>
        </div>

        <DialogFooter className="sm:items-center">
          <p className="text-sm max-sm:order-last sm:mr-auto" role="status">
            {total ? <><strong>{plural(escolhidas.length, 'vistoria', 'vistorias')}</strong>{totalAgenda > 0 && <> e <strong>{plural(totalAgenda, 'agendamento', 'agendamentos')}</strong></>}</> : 'Marque ao menos um grupo de pontos.'}
          </p>
          <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="button" disabled={!total} onClick={baixar}><Download aria-hidden="true" />Baixar arquivo</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
