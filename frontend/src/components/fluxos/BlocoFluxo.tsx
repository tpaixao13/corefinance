import { useEffect, useRef } from 'react';
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { DIAS, TIPOS, type NoTela } from './modelo';

const PONTO = { width: 12, height: 12 };

function Saida({ id, rotulo }: { id: string; rotulo: string }) {
  return (
    <div className="relative flex items-center justify-end border-t border-gray-100 px-3 py-1.5 text-xs text-gray-600">
      <span className="truncate">{rotulo}</span>
      <Handle type="source" position={Position.Right} id={id} style={PONTO} />
    </div>
  );
}

export default function BlocoFluxo({ id, type, data, selected }: NodeProps<NoTela>) {
  const info = TIPOS[type];
  const Icone = info.icone;
  const atualizarPontos = useUpdateNodeInternals();
  const idsOpcoes = data.opcoes.map((o) => o.id).join();

  // Os pontos de ligação mudam de lugar quando as opções do menu mudam. Na abertura não é preciso:
  // medir um bloco de cada vez faria a tela enquadrar só o primeiro.
  const idsMedidos = useRef(idsOpcoes);
  useEffect(() => {
    if (idsMedidos.current === idsOpcoes) return;
    idsMedidos.current = idsOpcoes;
    atualizarPontos(id);
  }, [id, idsOpcoes, atualizarPontos]);

  const saidas =
    type === 'menu'
      ? data.opcoes.map((o) => ({ id: o.id, rotulo: o.titulo || '(sem nome)' }))
      : type === 'horario'
        ? [
            { id: 'dentro', rotulo: 'Dentro do horário' },
            { id: 'fora', rotulo: 'Fora do horário' },
          ]
        : type === 'inicio' || type === 'mensagem'
          ? [{ id: 'proximo', rotulo: 'Próximo' }]
          : [];

  const resumo =
    type === 'inicio'
      ? 'O cliente mandou a primeira mensagem'
      : type === 'horario'
        ? `${data.dias.map((d) => DIAS[d]).join(', ') || 'Nenhum dia'} · ${data.inicio || '--:--'} às ${data.fim || '--:--'}`
        : data.texto;

  return (
    <div
      className={`w-56 rounded-xl border bg-white shadow-sm ${
        selected ? 'border-blue-500 ring-2 ring-blue-200' : 'border-gray-200'
      }`}
    >
      {type !== 'inicio' && <Handle type="target" position={Position.Left} style={{ ...PONTO, top: 18 }} />}
      <div className={`flex items-center gap-2 rounded-t-xl px-3 py-2 text-xs font-semibold text-white ${info.cor}`}>
        <Icone size={14} />
        {info.nome}
        {type === 'transferir' && data.timeId && (
          <span className="ml-auto font-normal">Time {data.timeId}</span>
        )}
      </div>
      <p className="px-3 py-2 text-xs text-gray-700 whitespace-pre-wrap break-words line-clamp-4">
        {resumo || (
          <span className="italic text-gray-400">
            {type === 'transferir' || type === 'encerrar' ? 'Sem mensagem' : 'Escreva o texto'}
          </span>
        )}
      </p>
      {saidas.map((s) => (
        <Saida key={s.id} id={s.id} rotulo={s.rotulo} />
      ))}
    </div>
  );
}
