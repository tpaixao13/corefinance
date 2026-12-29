import { Copy, Plus, Trash2 } from 'lucide-react';
import type { DadosNo, Operador, TipoNo } from '../../types/fluxos';
import { DIAS, TIPOS, novoId, type NoTela } from './modelo';

const CAMPO =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
const MAX_OPCOES = 10;
const COM_TEXTO: TipoNo[] = ['mensagem', 'menu', 'pergunta', 'nota', 'transferir', 'encerrar'];

/** "Qual o Problema?" -> "qual_o_problema" */
const nomeVariavel = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[_0-9]+/, '')
    .slice(0, 30);

const dataBr = (iso: string) => iso.split('-').reverse().join('/');

interface Props {
  no: NoTela;
  /** Nomes das respostas guardadas pelos blocos Pergunta do fluxo */
  variaveis: string[];
  onMudar: (dados: Partial<DadosNo>) => void;
  onDuplicar: () => void;
  onExcluir: () => void;
}

export default function PainelBloco({ no, variaveis, onMudar, onDuplicar, onExcluir }: Props) {
  const { type, data } = no;
  const info = TIPOS[type!];

  const temTexto = COM_TEXTO.includes(type!);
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
            {type === 'nota' ? 'Recado para os atendentes' : 'Texto enviado ao cliente'}
            {textoOpcional && ' (opcional)'}
          </span>
          <textarea
            value={data.texto}
            onChange={(e) => onMudar({ texto: e.target.value })}
            rows={5}
            maxLength={2000}
            className={CAMPO}
          />
          <span className="text-xs text-gray-400">
            Use {'{{nome}}'} para o primeiro nome do cliente
            {variaveis.length > 0 && ` e ${variaveis.map((v) => `{{${v}}}`).join(', ')} para o que ele respondeu`}.
          </span>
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

      {type === 'pergunta' && (
        <label className="block">
          <span className="block text-xs font-medium text-gray-700 mb-1">Guardar resposta como</span>
          <input
            value={data.variavel}
            onChange={(e) => onMudar({ variavel: nomeVariavel(e.target.value) })}
            className={CAMPO}
          />
          <span className="text-xs text-gray-400">
            Ex.: problema. Depois, use {`{{${data.variavel || 'problema'}}}`} em mensagens e anotações.
          </span>
        </label>
      )}

      {(type === 'menu' || type === 'pergunta') && (
        <div className="border-t border-gray-100 pt-3">
          <label className="flex items-center gap-2 text-xs font-medium text-gray-700">
            <input
              type="checkbox"
              checked={data.esperaMin > 0}
              onChange={(e) => onMudar({ esperaMin: e.target.checked ? 10 : 0 })}
            />
            Agir se o cliente não responder
          </label>
          {data.esperaMin > 0 && (
            <label className="block mt-2 text-xs text-gray-600">
              Minutos de espera
              <input
                type="number"
                min={1}
                max={1440}
                value={data.esperaMin}
                onChange={(e) =>
                  onMudar({ esperaMin: Math.min(1440, Math.max(1, parseInt(e.target.value, 10) || 1)) })
                }
                className={CAMPO}
              />
              <span className="text-gray-400">
                Após {data.esperaMin} min, o robô manda um lembrete. Se passar mais {data.esperaMin} min sem
                resposta, segue pela saída "Sem resposta".
              </span>
            </label>
          )}
        </div>
      )}

      {type === 'condicao' && (
        <div className="space-y-3">
          <label className="block text-xs font-medium text-gray-700">
            Se a resposta
            <select value={data.variavel} onChange={(e) => onMudar({ variavel: e.target.value })} className={CAMPO}>
              <option value="">Escolha...</option>
              {[...new Set([...variaveis, ...(data.variavel ? [data.variavel] : [])])].map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {variaveis.length === 0 && (
            <p className="text-xs text-amber-700">Adicione antes um bloco Pergunta: é ele que guarda a resposta.</p>
          )}
          <label className="block text-xs font-medium text-gray-700">
            Comparação
            <select
              value={data.operador}
              onChange={(e) => onMudar({ operador: e.target.value as Operador })}
              className={CAMPO}
            >
              <option value="contem">contém</option>
              <option value="igual">é igual a</option>
              <option value="preenchida">foi preenchida</option>
            </select>
          </label>
          {data.operador !== 'preenchida' && (
            <label className="block text-xs font-medium text-gray-700">
              Texto
              <input
                value={data.valor}
                maxLength={200}
                onChange={(e) => onMudar({ valor: e.target.value })}
                className={CAMPO}
              />
              <span className="font-normal text-gray-400">Acentos e maiúsculas não fazem diferença.</span>
            </label>
          )}
        </div>
      )}

      {type === 'feriado' && (
        <div>
          <label className="block text-xs font-medium text-gray-700">
            Adicionar data
            <input
              type="date"
              // Só entra na lista ao sair do campo, com a data completa
              onBlur={(e) => {
                const d = e.target.value;
                if (d && !data.datas.includes(d)) onMudar({ datas: [...data.datas, d].sort() });
                e.target.value = '';
              }}
              className={CAMPO}
            />
          </label>
          <span className="text-xs text-gray-400">Escolha a data e clique fora do campo.</span>
          <ul className="mt-2 space-y-1">
            {data.datas.map((d) => (
              <li key={d} className="flex items-center justify-between text-sm text-gray-700">
                {dataBr(d)}
                <button
                  type="button"
                  title={`Remover ${dataBr(d)}`}
                  onClick={() => onMudar({ datas: data.datas.filter((x) => x !== d) })}
                  className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50"
                >
                  <Trash2 size={13} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {type === 'atraso' && (
        <label className="block text-xs font-medium text-gray-700">
          Segundos (de 1 a 10)
          <input
            type="number"
            min={1}
            max={10}
            value={data.segundos}
            onChange={(e) => onMudar({ segundos: Math.min(10, Math.max(1, parseInt(e.target.value, 10) || 1)) })}
            className={CAMPO}
          />
        </label>
      )}

      {type === 'etiqueta' && (
        <label className="block text-xs font-medium text-gray-700">
          Etiquetas, separadas por vírgula
          <input
            defaultValue={data.etiquetas.join(', ')}
            onChange={(e) =>
              onMudar({
                etiquetas: [
                  ...new Set(
                    e.target.value
                      .split(',')
                      .map((x) => x.trim().toLowerCase().replace(/\s+/g, '-'))
                      .filter(Boolean),
                  ),
                ].slice(0, 10),
              })
            }
            className={CAMPO}
          />
          <span className="font-normal text-gray-400">
            Crie as mesmas etiquetas no Chatwoot, em Configurações → Etiquetas. Espaços viram hífen.
          </span>
        </label>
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
        <div className="flex items-center gap-4 border-t border-gray-100 pt-3">
          <button
            type="button"
            onClick={onDuplicar}
            className="flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
          >
            <Copy size={13} /> Duplicar bloco
          </button>
          <button
            type="button"
            onClick={onExcluir}
            className="flex items-center gap-1.5 text-xs font-medium text-red-600 hover:underline"
          >
            <Trash2 size={13} /> Apagar bloco
          </button>
        </div>
      )}
    </div>
  );
}
