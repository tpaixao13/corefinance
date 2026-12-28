import { useState } from 'react';
import { X, Link } from 'lucide-react';
import { useVincularConta } from '../hooks/useConciliacao';
import { mensagemErro } from '../lib/erro';
import { useContasPagar } from '../hooks/useContasPagar';
import { useContasReceber } from '../hooks/useContasReceber';
import type { Lancamento, ContaPagar, ContaReceber } from '../types';

const brl = (v: number | string) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v));

const fmtDate = (iso: string) =>
  new Date(iso.slice(0, 10) + 'T00:00:00').toLocaleDateString('pt-BR');

interface Props {
  lancamento: Lancamento;
  contaId: string;
  onClose: () => void;
}

export default function VincularContaModal({ lancamento, contaId, onClose }: Props) {
  const [selecionado, setSelecionado] = useState<string>('');
  const isPagar = lancamento.tipo === 'DEBITO';

  const pagar = useContasPagar(1, 100, 'ABERTA');
  const receber = useContasReceber(1, 100, 'ABERTA');
  const { mutate: vincular, isPending, error } = useVincularConta(contaId);

  const { isLoading, isError } = isPagar ? pagar : receber;
  const opcoes: (ContaPagar | ContaReceber)[] = (isPagar ? pagar : receber).data?.data ?? [];

  const contaSelecionada = opcoes.find((c) => c.id === selecionado);
  const valorDiferente =
    !!contaSelecionada && Number(contaSelecionada.valor) !== Number(lancamento.valor);

  function handleVincular() {
    if (!selecionado) return;
    vincular(
      { lancamentoId: lancamento.id, contaErpId: selecionado },
      { onSuccess: onClose },
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg mx-4">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div>
            <h3 className="text-base font-semibold text-gray-800">Vincular conta</h3>
            <p className="text-xs text-gray-500 mt-0.5">
              {lancamento.descricao ?? lancamento.idExterno} — {brl(lancamento.valor)} em {fmtDate(lancamento.data)}
            </p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-4">
          <div className={`text-xs font-medium px-3 py-1.5 rounded-full w-fit ${
            isPagar ? 'bg-red-100 text-red-700' : 'bg-green-100 text-green-700'
          }`}>
            {isPagar ? 'Débito → Contas a Pagar' : 'Crédito → Contas a Receber'}
          </div>

          {isLoading ? (
            <p className="text-center py-8 text-gray-400 text-sm">Carregando contas...</p>
          ) : isError ? (
            <p className="text-center py-8 text-red-500 text-sm">
              Erro ao carregar as contas. Tente novamente.
            </p>
          ) : opcoes.length === 0 ? (
            <p className="text-center py-8 text-gray-400 text-sm">
              Nenhuma conta {isPagar ? 'a pagar' : 'a receber'} aberta encontrada.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {opcoes.map((c) => {
                const label = isPagar
                  ? (c as ContaPagar).fornecedor
                  : (c as ContaReceber).cliente;
                const data = isPagar
                  ? (c as ContaPagar).dataVencimento
                  : (c as ContaReceber).dataRecebimento;

                return (
                  <label
                    key={c.id}
                    className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                      selecionado === c.id
                        ? 'border-blue-500 bg-blue-50'
                        : 'border-gray-200 hover:border-gray-300 hover:bg-gray-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="erp-conta"
                      value={c.id}
                      checked={selecionado === c.id}
                      onChange={() => setSelecionado(c.id)}
                      className="accent-blue-600"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-800 truncate">{c.descricao}</p>
                      <p className="text-xs text-gray-500">
                        {label ?? '—'} · {fmtDate(data)}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-gray-700 shrink-0">
                      {brl(c.valor)}
                    </span>
                  </label>
                );
              })}
            </div>
          )}

          {valorDiferente && (
            <div className="bg-yellow-50 border border-yellow-200 text-yellow-700 rounded-lg p-3 text-xs">
              O valor da conta ({brl(contaSelecionada.valor)}) é diferente do lançamento (
              {brl(lancamento.valor)}). A conta será baixada por inteiro.
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 rounded-lg p-3 text-sm">
              {mensagemErro(error, 'Erro ao vincular a conta.')}
            </div>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 border border-gray-300 text-gray-700 font-medium py-2.5 rounded-lg text-sm hover:bg-gray-50 transition-colors"
            >
              Cancelar
            </button>
            <button
              onClick={handleVincular}
              disabled={!selecionado || isPending}
              className="flex-1 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium py-2.5 rounded-lg text-sm transition-colors"
            >
              <Link size={15} />
              {isPending ? 'Vinculando...' : 'Vincular'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
