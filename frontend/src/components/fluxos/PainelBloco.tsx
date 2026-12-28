import { Plus, Trash2 } from 'lucide-react';
import type { DadosNo } from '../../types/fluxos';
import { DIAS, TIPOS, novoId, type NoTela } from './modelo';

const CAMPO =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
const MAX_OPCOES = 10;

interface Props {
  no: NoTela;
  onMudar: (dados: Partial<DadosNo>) => void;
  onExcluir: () => void;
}

export default function PainelBloco({ no, onMudar, onExcluir }: Props) {
  const { type, data } = no;
  const info = TIPOS[type!];

  const temTexto = type !== 'inicio' && type !== 'horario';
  const textoOpcional = type === 'transferir' || type === 'encerrar';

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-gray-800">{info.nome}</h3>
        <p className="text-xs text-gray-500">{info.descricao}</p>
      </div>

      {temTexto && (
        <label className="block">
          <span className="block text-xs font-medium text-gray-700 mb-1">
            Texto enviado ao cliente{textoOpcional && ' (opcional)'}
          </span>
          <textarea
            value={data.texto}
            onChange={(e) => onMudar({ texto: e.target.value })}
            rows={5}
            maxLength={2000}
            className={CAMPO}
          />
          <span className="text-xs text-gray-400">Use {'{{nome}}'} para o primeiro nome do cliente.</span>
        </label>
      )}

      {type === 'menu' && (
        <div>
          <p className="text-xs font-medium text-gray-700 mb-1">Botões</p>
          <div className="space-y-2">
            {data.opcoes.map((o, i) => (
              <div key={o.id} className="flex items-center gap-1">
                <input
                  value={o.titulo}
                  aria-label={`Botão ${i + 1}`}
                  maxLength={100}
                  onChange={(e) =>
                    onMudar({
                      opcoes: data.opcoes.map((x) => (x.id === o.id ? { ...x, titulo: e.target.value } : x)),
                    })
                  }
                  className={CAMPO}
                />
                <button
                  type="button"
                  title="Remover botão"
                  onClick={() => onMudar({ opcoes: data.opcoes.filter((x) => x.id !== o.id) })}
                  className="p-2 rounded text-gray-400 hover:text-red-600 hover:bg-red-50"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
          {data.opcoes.length < MAX_OPCOES && (
            <button
              type="button"
              onClick={() => onMudar({ opcoes: [...data.opcoes, { id: novoId('op'), titulo: '' }] })}
              className="mt-2 flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
            >
              <Plus size={13} /> Adicionar botão
            </button>
          )}
        </div>
      )}

      {type === 'horario' && (
        <>
          <div>
            <p className="text-xs font-medium text-gray-700 mb-1">Dias de atendimento</p>
            <div className="flex flex-wrap gap-1">
              {DIAS.map((dia, i) => {
                const marcado = data.dias.includes(i);
                return (
                  <button
                    key={dia}
                    type="button"
                    aria-pressed={marcado}
                    onClick={() =>
                      onMudar({
                        dias: marcado ? data.dias.filter((d) => d !== i) : [...data.dias, i].sort(),
                      })
                    }
                    className={`px-2 py-1 rounded text-xs border ${
                      marcado
                        ? 'bg-blue-600 border-blue-600 text-white'
                        : 'border-gray-300 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {dia}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs font-medium text-gray-700">
              Das
              <input type="time" value={data.inicio} onChange={(e) => onMudar({ inicio: e.target.value })} className={CAMPO} />
            </label>
            <label className="text-xs font-medium text-gray-700">
              Às
              <input type="time" value={data.fim} onChange={(e) => onMudar({ fim: e.target.value })} className={CAMPO} />
            </label>
          </div>
          <p className="text-xs text-gray-400">Horário de Brasília.</p>
        </>
      )}

      {type === 'transferir' && (
        <label className="block">
          <span className="block text-xs font-medium text-gray-700 mb-1">Número do time (opcional)</span>
          <input
            type="number"
            min={1}
            step={1}
            value={data.timeId ?? ''}
            onChange={(e) => {
              const n = parseInt(e.target.value, 10);
              onMudar({ timeId: n > 0 ? n : null });
            }}
            className={CAMPO}
          />
          <span className="text-xs text-gray-400">
            No Chatwoot, abra Configurações → Times e edite o time: é o número que aparece no endereço da
            página. Vazio: qualquer atendente.
          </span>
        </label>
      )}

      {type !== 'inicio' && (
        <button
          type="button"
          onClick={onExcluir}
          className="flex items-center gap-1.5 text-xs font-medium text-red-600 hover:underline"
        >
          <Trash2 size={13} /> Apagar bloco
        </button>
      )}
    </div>
  );
}
