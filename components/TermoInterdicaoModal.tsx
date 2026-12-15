import React from 'react';
import { FormField, FormSheet, InsetGroup } from './ui';

/** Campos do notificado e do imóvel, iguais em Resultado, Laudo e Relatório. */
export interface TermoInterdicaoCampos {
  nomeNotificado: string;
  cpfNotificado: string;
  enderecoRua: string;
  enderecoNumero: string;
  complemento: string;
  bairro: string;
  cidade: string;
  telefone: string;
}

export type TermoInterdicaoCampo = Exclude<keyof TermoInterdicaoCampos, 'cpfNotificado' | 'telefone'>;

export interface TermoInterdicaoModalProps {
  visible: boolean;
  form: TermoInterdicaoCampos;
  /** Texto, sem máscara, de cada campo comum (nome, rua, número, complemento, bairro, cidade). */
  onField: (campo: TermoInterdicaoCampo, valor: string) => void;
  /** O CPF só aparece quando a equipe TCS ligou "Exigir CPF" no modelo do termo. */
  exigirCpf: boolean;
  cpfErro?: string;
  nomeErro?: boolean;
  /** Recebem o texto digitado; a máscara continua a cargo de cada tela (as regras não mudam). */
  onCpfChange: (texto: string) => void;
  onPhoneChange: (texto: string) => void;
  onClose: () => void;
  onConfirm: () => void;
  /** Protocolo oficial (ou a mensagem de pendência) para o rodapé; nunca o id interno. */
  protocolo?: string;
}

/**
 * Formulário do Termo de Interdição. Uma só cópia para as três telas: o conteúdo, as condições (CPF opcional,
 * telefone, campos obrigatórios) e as validações continuam nas telas; aqui só mora a apresentação.
 */
export function TermoInterdicaoModal({
  visible, form, onField, exigirCpf, cpfErro, nomeErro, onCpfChange, onPhoneChange, onClose, onConfirm, protocolo,
}: TermoInterdicaoModalProps) {
  return (
    <FormSheet
      visible={visible}
      title="Termo de Interdição"
      submitLabel="Gerar Termo"
      onCancel={onClose}
      onSubmit={onConfirm}
      footer={protocolo ? `Revise os dados do notificado. ${protocolo}` : 'Revise os dados do notificado.'}
    >
      <InsetGroup header="Notificado">
        <FormField
          variant="settings"
          label="Nome"
          accessibilityLabel="Nome do Notificado"
          required
          placeholder="Nome completo"
          error={nomeErro ? 'Campo obrigatório' : undefined}
          value={form.nomeNotificado}
          onChangeText={t => onField('nomeNotificado', t)}
        />
        {exigirCpf ? (
          <FormField
            variant="settings"
            label="CPF"
            required
            error={cpfErro}
            placeholder="000.000.000-00"
            keyboardType="numeric"
            maxLength={14}
            value={form.cpfNotificado}
            onChangeText={onCpfChange}
          />
        ) : null}
        <FormField
          variant="settings"
          label="Telefone"
          placeholder="(00) 00000-0000"
          keyboardType="phone-pad"
          maxLength={15}
          value={form.telefone}
          onChangeText={onPhoneChange}
        />
      </InsetGroup>
      <InsetGroup header="Imóvel">
        <FormField variant="settings" label="Rua" placeholder="Logradouro" value={form.enderecoRua} onChangeText={t => onField('enderecoRua', t)} />
        <FormField variant="settings" label="Nº" accessibilityLabel="Nº" placeholder="Nº" keyboardType="numeric" value={form.enderecoNumero} onChangeText={t => onField('enderecoNumero', t)} />
        <FormField variant="settings" label="Complemento" placeholder="Apto, Bloco..." value={form.complemento} onChangeText={t => onField('complemento', t)} />
        <FormField variant="settings" label="Bairro" placeholder="Bairro" value={form.bairro} onChangeText={t => onField('bairro', t)} />
        <FormField variant="settings" label="Cidade" placeholder="Município" value={form.cidade} onChangeText={t => onField('cidade', t)} />
      </InsetGroup>
    </FormSheet>
  );
}
