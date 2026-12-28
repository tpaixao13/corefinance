import { useState } from 'react';
import { CheckCheck, Link, Undo2 } from 'lucide-react';
import type { Lancamento } from '../types';
import { useConciliarManual, useEstornarConciliacao } from '../hooks/useConciliacao';
import { mensagemErro } from '../lib/erro';
import VincularContaModal from './VincularContaModal';

const brl = (v: string | number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v));

function formatarData(iso: string) {
  const [ano, mes, dia] = iso.split('T')[0].split('-');
  return `${dia}/${mes}/${ano}`;
}

interface Props {
  pendentes: Lancamento[];
  contaId: string;
  banco: string;
}

export default function ConciliacaoTable({ pendentes, contaId, banco }: Props) {
  const [observacoes, setObservacoes] = useState<Record<string, string>>({});
  const [vinculando, setVinculando] = useState<Lancamento | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const { mutate: conciliar, isPending, variables } = useConciliarManual(contaId);
  const { mutate: estornar, isPending: estornando } = useEstornarConciliacao(contaId);

  function handleConciliar(l: Lancamento) {
    if (!confirm(`Conciliar "${l.descricao ?? l.idExterno}" — ${brl(l.valor)}?`)) return;
    setAviso(null);
    conciliar(
      { lancamentoExtratoId: l.id, observacao: observacoes[l.id] || undefined },
      { onError: (e) => setAviso({ tipo: 'erro', texto: mensagemErro(e, 'Erro ao conciliar.') }) },
    );
  }

  function handleEstornar(l: Lancamento) {
    if (!l.conciliacaoId) return;
    if (
      !confirm(
        `Estornar a conciliação de "${l.descricao ?? l.idExterno}" — ${brl(l.valor)}?\n\n` +
          'O lançamento volta a pendente. Se uma conta foi baixada, ela volta a ficar em aberto.',
      )
    ) return;
    setAviso(null);
    estornar(l.conciliacaoId, {
      onSuccess: ({ contaReaberta }) =>
        setAviso({
          tipo: 'ok',
          texto: contaReaberta
            ? 'Conciliação estornada. A conta voltou a ficar em aberto.'
            : 'Conciliação estornada. Nenhuma conta precisou ser reaberta.',
        }),
      onError: (e) => setAviso({ tipo: 'erro', texto: mensagemErro(e, 'Erro ao estornar.') }),
    });
  }

  const avisoBox = aviso && (
    <div
      className={`mb-4 border rounded-lg p-3 text-sm ${
        aviso.tipo === 'ok'
          ? 'bg-green-50 border-green-200 text-green-700'
          : 'bg-red-50 border-red-200 text-red-600'
      }`}
    >
      {aviso.texto}
    </div>
  );

  if (pendentes.length === 0) {
    return (
      <>
        {avisoBox}
        <div className="text-center py-16 text-gray-400 text-sm">
          Nenhum lançamento encontrado.
        </div>
      </>
    );
  }

  return (
    <>
      {avisoBox}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs font-semibold text-gray-500 uppercase tracking-wide">
              <th className="pb-3 pr-4">Data</th>
              <th className="pb-3 pr-4">Descrição</th>
              <th className="pb-3 pr-4">Conta</th>
              <th className="pb-3 pr-4">Tipo</th>
              <th className="pb-3 pr-4 text-right">Valor</th>
              <th className="pb-3 pr-4">Situação</th>
              <th className="pb-3 pr-4">Observação</th>
              <th className="pb-3">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {pendentes.map((l) => {
              const conciliado = l.statusConciliacao === 'CONCILIADO';
              const conciliando = isPending && variables?.lancamentoExtratoId === l.id;
              return (
                <tr key={l.id} className={`transition-colors ${l.statusConciliacao === 'NAO_ENCONTRADO' ? 'bg-orange-50 hover:bg-orange-100' : 'hover:bg-gray-50'}`}>
                  <td className="py-3 pr-4 text-gray-500 whitespace-nowrap">
                    {formatarData(l.data)}
                  </td>
                  <td className="py-3 pr-4 text-gray-700 max-w-xs truncate">
                    {l.descricao ?? '—'}
                  </td>
                  <td className="py-3 pr-4 text-gray-500 text-xs whitespace-nowrap">{banco}</td>
                  <td className="py-3 pr-4">
                    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
                      l.tipo === 'DEBITO'
                        ? 'bg-red-100 text-red-600'
                        : 'bg-green-100 text-green-700'
                    }`}>
                      {l.tipo === 'DEBITO' ? 'Débito' : 'Crédito'}
                    </span>
                  </td>
                  <td className={`py-3 pr-4 text-right font-semibold ${
                    l.tipo === 'DEBITO' ? 'text-red-600' : 'text-green-600'
                  }`}>
                    {l.tipo === 'DEBITO' ? '−' : '+'}{brl(l.valor)}
                  </td>
                  <td className="py-3 pr-4">
                    {conciliado ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
                        Conciliado
                      </span>
                    ) : l.statusConciliacao === 'NAO_ENCONTRADO' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-orange-100 text-orange-700">
                        Não encontrado
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700">
                        Pendente
                      </span>
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    {!conciliado && (
                      <input
                        type="text"
                        value={observacoes[l.id] ?? ''}
                        onChange={(e) => setObservacoes((o) => ({ ...o, [l.id]: e.target.value }))}
                        placeholder="Opcional"
                        className="border border-gray-200 rounded-lg px-2 py-1 text-xs w-36 focus:outline-none focus:ring-1 focus:ring-blue-400"
                      />
                    )}
                  </td>
                  <td className="py-3">
                    {conciliado ? (
                      <button
                        onClick={() => handleEstornar(l)}
                        disabled={estornando || !l.conciliacaoId}
                        className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                      >
                        <Undo2 size={13} />
                        Estornar
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => handleConciliar(l)}
                          disabled={conciliando || isPending}
                          className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                          <CheckCheck size={13} />
                          {conciliando ? 'Salvando...' : 'Conciliar'}
                        </button>

                        <button
                          onClick={() => { setAviso(null); setVinculando(l); }}
                          disabled={isPending}
                          className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-purple-50 text-purple-600 hover:bg-purple-100 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                          title="Escolher a conta a pagar ou a receber e dar baixa nela"
                        >
                          <Link size={13} />
                          Vincular conta
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {vinculando && (
        <VincularContaModal
          lancamento={vinculando}
          contaId={contaId}
          onClose={() => setVinculando(null)}
        />
      )}
    </>
  );
}
