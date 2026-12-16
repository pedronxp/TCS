import React from 'react';
import { Text, View } from 'react-native';
import { protocolDisplay } from '../utils/protocoloDisplay';
import { TextStyles } from '../constants/Typography';

/**
 * Agente, data e protocolo da vistoria.
 * `compact` (lista): sem a data (o dia já é o título da seção e a hora vai à direita da linha), com o agente só
 * quando ele é informado, e o protocolo em fonte monoespaçada. Nunca mostra o id interno.
 */
export function InspectionMetadata({ agent, date, protocol, id, color, compact = false }: {
  agent?: string | null; date?: string | null; protocol?: string | null; id: string; color: string; compact?: boolean;
}) {
  const shown = protocolDisplay(protocol);
  const protocolText = shown.isOfficial ? (compact ? String(protocol) : `Protocolo: ${protocol}`) : shown.value;
  if (compact) {
    return <View style={{ flex: 1, gap: 2 }}>
      {agent ? <Text style={[TextStyles.footnote, { color }]} numberOfLines={1}>{agent}</Text> : null}
      <Text selectable style={[shown.isOfficial ? TextStyles.mono : TextStyles.footnote, { color, fontSize: 13 }]}>{protocolText}</Text>
    </View>;
  }
  const timestamp = date ? new Date(date) : null;
  const hasTime = date ? /[T ]\d{2}:\d{2}/.test(date) : false;
  const dateLabel = timestamp && !Number.isNaN(timestamp.getTime())
    ? hasTime
      ? timestamp.toLocaleString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : `${new Date(`${date}T12:00:00`).toLocaleDateString('pt-BR')} · Hora não registrada`
    : 'Data não informada';
  return <View style={{ flex: 1, gap: 4 }}>
    <Text style={{ color, fontSize: 13 }}>{agent || 'Agente não informado'} · {dateLabel}</Text>
    <Text selectable style={{ color, fontSize: 13 }}>{protocolText}</Text>
  </View>;
}
