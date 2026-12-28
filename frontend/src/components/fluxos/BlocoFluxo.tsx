import { useEffect, useRef } from 'react';
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import type { DadosNo, TipoNo } from '../../types/fluxos';
import { DIAS, TIPOS, saidasDoBloco, type NoTela } from './modelo';

const PONTO = { width: 12, height: 12 };

function Saida({ id, rotulo }: { id: string; rotulo: string }) {
  return (
    <div className="relative flex items-center justify-end border-t border-gray-100 px-3 py-1.5 text-xs text-gray-600">
      <span className="truncate">{rotulo}</span>
      <Handle type="source" position={Position.Right} id={id} style={PONTO} />
    </div>
  );
}

function resumoDoBloco(tipo: TipoNo, d: DadosNo): string {
  switch (tipo) {
    case 'inicio':
      return 'O cliente mandou a primeira mensagem';
    case 'horario':
      return `${d.dias.map((x) => DIAS[x]).join(', ') || 'Nenhum dia'} · ${d.inicio || '--:--'} às ${d.fim || '--:--'}`;
    case 'feriado':
      return d.datas.length ? `${d.datas.length} data${d.datas.length > 1 ? 's' : ''}` : '';
    case 'atraso':
      return `${d.segundos} segundo${d.segundos === 1 ? '' : 's'}`;
    case 'etiqueta':
      return d.etiquetas.join(', ');
    case 'condicao':
      if (!d.variavel) return '';
      return d.operador === 'preenchida'
        ? `"${d.variavel}" foi respondida?`
        : `"${d.variavel}" ${d.operador === 'igual' ? 'é igual a' : 'contém'} "${d.valor}"?`;
    default:
      return d.texto;
  }
}

export default function BlocoFluxo({ id, type, data, selected }: NodeProps<NoTela>) {
  const info = TIPOS[type];
  const Icone = info.icone;
  const atualizarPontos = useUpdateNodeInternals();
  const saidas = saidasDoBloco(type, data);
  const idsSaidas = saidas.map((s) => s.id).join();

  // Os pontos de ligação mudam de lugar quando as saídas mudam. Na abertura não é preciso:
  // medir um bloco de cada vez faria a tela enquadrar só o primeiro.
  const idsMedidos = useRef(idsSaidas);
  useEffect(() => {
    if (idsMedidos.current === idsSaidas) return;
    idsMedidos.current = idsSaidas;
    atualizarPontos(id);
  }, [id, idsSaidas, atualizarPontos]);

  const resumo = resumoDoBloco(type, data);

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
        {data.esperaMin > 0 && <span className="ml-auto font-normal">{data.esperaMin} min</span>}
      </div>
      <p className="px-3 py-2 text-xs text-gray-700 whitespace-pre-wrap break-words line-clamp-4">
        {resumo || (
          <span className="italic text-gray-400">
            {type === 'transferir' || type === 'encerrar' ? 'Sem mensagem' : 'Clique para preencher'}
          </span>
        )}
      </p>
      {saidas.map((s) => (
        <Saida key={s.id} id={s.id} rotulo={s.rotulo} />
      ))}
    </div>
  );
}
