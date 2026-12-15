import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { supabase } from '../../utils/supabase';
import { IconTile, InsetGroup, InsetRow, RISK_LABELS, RiskBadge } from '../ui';
import type { RiskCode } from '../ui/RiskBadge';

// ─── Widget: alertas de risco (R3/R4 recentes do agente) ────────────────────

interface Alerta {
  id: string;
  endereco: string | null;
  nivelRisco: string;
  dataVistoria: string;
}

export function AlertasRiscoWidget({ agenteUid }: { agenteUid?: string }) {
  const [itens, setItens] = useState<Alerta[]>([]);

  useEffect(() => {
    if (!agenteUid) return;
    let ativo = true;
    (async () => {
      const { data } = await supabase
        .from('vistorias')
        .select('id, endereco, "nivelRisco", "dataVistoria"')
        .eq('agenteUid', agenteUid)
        .in('nivelRisco', ['r3', 'r4'])
        .order('dataVistoria', { ascending: false })
        .limit(3);
      if (ativo) setItens((data ?? []) as Alerta[]);
    })();
    return () => { ativo = false; };
  }, [agenteUid]);

  if (itens.length === 0) return null;

  // Lista agrupada do kit, igual a "Recentes": selo de risco, endereço e data.
  return (
    <InsetGroup header="Alertas de risco" separatorInset={64} style={styles.group}>
      {itens.map(a => {
        const codigo = (a.nivelRisco ?? '').toUpperCase() as RiskCode;
        const valido = codigo in RISK_LABELS;
        return (
          <InsetRow
            key={a.id}
            title={a.endereco ?? 'Endereço não informado'}
            subtitle={[valido ? RISK_LABELS[codigo] : null, new Date(a.dataVistoria).toLocaleDateString('pt-BR')].filter(Boolean).join(' · ')}
            leading={valido ? <RiskBadge code={codigo} /> : undefined}
            onPress={() => router.push(`/(panel)/inspecoes/${a.id}`)}
          />
        );
      })}
    </InsetGroup>
  );
}

// ─── Widget: pendências de QE (supervisor/admin) ────────────────────────────

export function QePendenciasWidget() {
  const [pendentes, setPendentes] = useState<number | null>(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const { data, error } = await supabase.rpc('qe_fila');
        if (!error && ativo) setPendentes(Array.isArray(data) ? data.length : 0);
      } catch { /* perfil sem papel de revisor — esconde */ }
    })();
    return () => { ativo = false; };
  }, []);

  // Fila vazia não vira bloco: "nenhuma aguardando" só ocupava espaço no Início.
  if (pendentes === null || pendentes === 0) return null;

  return (
    <InsetGroup style={styles.group}>
      <InsetRow
        title="Qualidade (QE)"
        subtitle={`${pendentes} vistoria${pendentes === 1 ? '' : 's'} aguardando revisão`}
        leading={<IconTile icon="check-square" color="teal" />}
        onPress={() => router.push('/(panel)/qe')}
      />
    </InsetGroup>
  );
}

const styles = StyleSheet.create({
  group: { marginHorizontal: 0 },
});
