import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bot, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { useCriarFluxo, useDesativarFluxo, useExcluirFluxo, useFluxos } from '../hooks/useFluxos';
import { mensagemErro } from '../lib/erro';
import type { FluxoResumo } from '../types/fluxos';

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export default function Fluxos() {
  const navigate = useNavigate();
  const { data: fluxos, isLoading, isError } = useFluxos();
  const criar = useCriarFluxo();
  const desativar = useDesativarFluxo();
  const excluir = useExcluirFluxo();
  const [nome, setNome] = useState('');

  const erro = criar.error ?? desativar.error ?? excluir.error;
  const semFluxoNoAr = fluxos && !fluxos.some((f) => f.ativo);

  function handleCriar(e: FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return;
    criar.mutate(nome.trim(), { onSuccess: (f) => navigate(`/fluxos/${f.id}`) });
  }

  function handleDesativar(f: FluxoResumo) {
    if (!confirm(`Desativar "${f.nome}"? As próximas conversas vão direto para um atendente.`)) return;
    desativar.mutate(f.id);
  }

  function handleExcluir(f: FluxoResumo) {
    if (!confirm(`Excluir "${f.nome}"? Não dá para desfazer.`)) return;
    excluir.mutate(f.id);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <Bot size={22} className="text-blue-600" />
          <div>
            <h2 className="text-2xl font-bold text-gray-800">Fluxos de Atendimento</h2>
            <p className="text-sm text-gray-500">O que o robô do chat pergunta e para onde leva o cliente</p>
          </div>
        </div>
        <form onSubmit={handleCriar} className="flex gap-2">
          <input
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Nome do novo fluxo"
            maxLength={120}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={!nome.trim() || criar.isPending}
            className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg"
          >
            <Plus size={15} /> Criar
          </button>
        </form>
      </div>

      {erro && (
        <div className="bg-red-50 border border-red-200 text-red-600 rounded-lg p-3 text-sm">
          {mensagemErro(erro, 'Não foi possível concluir a ação.')}
        </div>
      )}
      {semFluxoNoAr && (
        <div className="bg-yellow-50 border border-yellow-200 text-yellow-700 rounded-lg p-3 text-sm">
          Nenhum fluxo publicado: as conversas vão direto para um atendente.
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
        {isLoading && <p className="py-12 text-center text-sm text-gray-400">Carregando fluxos...</p>}
        {isError && <p className="py-12 text-center text-sm text-red-500">Erro ao carregar os fluxos.</p>}
        {fluxos?.length === 0 && (
          <p className="py-12 text-center text-sm text-gray-400">Crie o primeiro fluxo no campo acima.</p>
        )}
        {fluxos?.map((f) => (
          <div key={f.id} className="flex items-center gap-4 px-5 py-4">
            <div className="min-w-0 flex-1">
              <Link to={`/fluxos/${f.id}`} className="font-medium text-gray-800 hover:text-blue-600">
                {f.nome}
              </Link>
              <p className="text-xs text-gray-500">
                Alterado em {dataHora(f.updatedAt)}
                {f.publicadoEm && ` · Publicado em ${dataHora(f.publicadoEm)}`}
              </p>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                f.ativo ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
              }`}
            >
              {f.ativo ? 'No ar' : 'Rascunho'}
            </span>
            <Link to={`/fluxos/${f.id}`} title="Editar" className="p-2 rounded text-gray-400 hover:text-blue-600 hover:bg-blue-50">
              <Pencil size={15} />
            </Link>
            {f.ativo ? (
              <button onClick={() => handleDesativar(f)} title="Desativar" className="p-2 rounded text-gray-400 hover:text-amber-600 hover:bg-amber-50">
                <Power size={15} />
              </button>
            ) : (
              <button onClick={() => handleExcluir(f)} title="Excluir" className="p-2 rounded text-gray-400 hover:text-red-600 hover:bg-red-50">
                <Trash2 size={15} />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
