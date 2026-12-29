import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Copy, Rocket, Save } from 'lucide-react';
import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/style.css';
import BlocoFluxo from '../components/fluxos/BlocoFluxo';
import PainelBloco from '../components/fluxos/PainelBloco';
import {
  MIME_BLOCO,
  PALETA,
  TIPOS,
  TIPOS_DA_PALETA,
  copiarBlocos,
  ligacao,
  novoNo,
  paraDefinicao,
  paraTela,
  saidasDoBloco,
  type NoTela,
} from '../components/fluxos/modelo';
import { useFluxo, usePublicarFluxo, useSalvarFluxo } from '../hooks/useFluxos';
import { mensagensErro } from '../lib/erro';
import type { DadosNo, Fluxo, TipoNo } from '../types/fluxos';

// Fora do componente: o React Flow recria os blocos se este objeto mudar
const TIPOS_DE_BLOCO = Object.fromEntries(Object.keys(TIPOS).map((tipo) => [tipo, BlocoFluxo])) as Record<
  TipoNo,
  typeof BlocoFluxo
>;

const DESLOCAMENTO_DA_COPIA = 40;

type Copiado = { nodes: NoTela[]; edges: Edge[]; vezes: number };
type Aviso = { tipo: 'ok' | 'erro'; linhas: string[] };

function Editor({ fluxo }: { fluxo: Fluxo }) {
  const navigate = useNavigate();
  const [inicial] = useState(() => paraTela(fluxo.rascunho));
  const [nodes, setNodes, onNodesChange] = useNodesState<NoTela>(inicial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(inicial.edges);
  const { screenToFlowPosition } = useReactFlow<NoTela, Edge>();

  const [nome, setNome] = useState(fluxo.nome);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const salvar = useSalvarFluxo();
  const publicar = usePublicarFluxo();
  const ocupado = salvar.isPending || publicar.isPending;

  const definicao = useMemo(() => paraDefinicao(nodes, edges), [nodes, edges]);
  const retrato = useMemo(() => JSON.stringify([nome.trim(), definicao]), [nome, definicao]);
  const [salvo, setSalvo] = useState(retrato);
  const alterado = retrato !== salvo;

  useEffect(() => {
    if (!alterado) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [alterado]);

  const selecionados = nodes.filter((n) => n.selected);
  const selecionado = selecionados.length === 1 ? selecionados[0] : undefined;

  const variaveis = [
    ...new Set(nodes.filter((n) => n.type === 'pergunta' && n.data.variavel).map((n) => n.data.variavel)),
  ];

  const conectar = useCallback(
    (c: Connection) =>
      setEdges((atuais) => {
        const nova = ligacao(c.source, c.sourceHandle ?? 'proximo', c.target);
        // Cada saída leva a um único bloco: a nova ligação substitui a anterior
        return [...atuais.filter((e) => e.id !== nova.id), nova];
      }),
    [setEdges],
  );

  const adicionar = useCallback(
    (tipo: TipoNo, tela: { x: number; y: number }) => {
      const no = novoNo(tipo, screenToFlowPosition(tela));
      setNodes((atuais) => [
        ...atuais.map((n) => (n.selected ? { ...n, selected: false } : n)),
        { ...no, selected: true },
      ]);
    },
    [screenToFlowPosition, setNodes],
  );

  const colar = useCallback(
    (origem: NoTela[], ligacoes: Edge[], vezes = 1) => {
      const copia = copiarBlocos(origem, ligacoes, DESLOCAMENTO_DA_COPIA * vezes);
      if (!copia.nodes.length) return;
      // Só as cópias ficam selecionadas, prontas para arrastar
      setNodes((atuais) => [
        ...atuais.map((n) => (n.selected ? { ...n, selected: false } : n)),
        ...copia.nodes,
      ]);
      setEdges((atuais) => [
        ...atuais.map((e) => (e.selected ? { ...e, selected: false } : e)),
        ...copia.edges,
      ]);
    },
    [setNodes, setEdges],
  );

  // Ctrl+C / Ctrl+V nos blocos, sem atrapalhar o copiar e colar de texto
  const copiado = useRef<Copiado | null>(null);
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if ((e.target as HTMLElement).closest?.('input, textarea, select')) return;
      const tecla = e.key.toLowerCase();

      if (tecla === 'c' && !window.getSelection()?.toString()) {
        const marcados = nodes.filter((n) => n.selected && n.type !== 'inicio');
        if (marcados.length) copiado.current = { nodes: marcados, edges, vezes: 0 };
      } else if (tecla === 'v' && copiado.current) {
        e.preventDefault();
        copiado.current.vezes += 1; // cada colagem um pouco mais adiante
        colar(copiado.current.nodes, copiado.current.edges, copiado.current.vezes);
      }
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [nodes, edges, colar]);

  function soltar(e: DragEvent) {
    const tipo = e.dataTransfer.getData(MIME_BLOCO) as TipoNo;
    if (!TIPOS_DA_PALETA.includes(tipo)) return;
    e.preventDefault();
    adicionar(tipo, { x: e.clientX, y: e.clientY });
  }

  function adicionarNoCentro(tipo: TipoNo) {
    const area = document.getElementById('tela-do-fluxo')?.getBoundingClientRect();
    if (!area) return;
    const folga = (nodes.length % 5) * 24; // evita empilhar blocos no mesmo ponto
    adicionar(tipo, { x: area.left + area.width / 2 + folga, y: area.top + area.height / 3 + folga });
  }

  function mudar(id: string, dados: Partial<DadosNo>) {
    setNodes((atuais) => atuais.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...dados } } : n)));
    // Remover um botão ou desligar a espera elimina a saída e a ligação que partia dela
    const no = nodes.find((n) => n.id === id);
    if (no && (dados.opcoes || dados.esperaMin !== undefined)) {
      const validas = new Set(saidasDoBloco(no.type!, { ...no.data, ...dados }).map((s) => s.id));
      setEdges((atuais) => atuais.filter((e) => e.source !== id || validas.has(e.sourceHandle ?? '')));
    }
  }

  function excluir(id: string) {
    setNodes((atuais) => atuais.filter((n) => n.id !== id));
    setEdges((atuais) => atuais.filter((e) => e.source !== id && e.target !== id));
  }

  async function handleSalvar(): Promise<boolean> {
    if (!nome.trim()) {
      setAviso({ tipo: 'erro', linhas: ['Dê um nome ao fluxo.'] });
      return false;
    }
    try {
      await salvar.mutateAsync({ id: fluxo.id, nome: nome.trim(), definicao });
      setSalvo(retrato);
      setAviso({ tipo: 'ok', linhas: ['Rascunho salvo. O robô só muda quando você publicar.'] });
      return true;
    } catch (e) {
      setAviso({ tipo: 'erro', linhas: mensagensErro(e, 'Erro ao salvar o fluxo.') });
      return false;
    }
  }

  async function handlePublicar() {
    if (!confirm('Publicar este fluxo? Ele passa a atender as próximas conversas.')) return;
    if (!(await handleSalvar())) return;
    try {
      await publicar.mutateAsync(fluxo.id);
      setAviso({ tipo: 'ok', linhas: ['Fluxo publicado. Ele já vale para as próximas conversas.'] });
    } catch (e) {
      setAviso({ tipo: 'erro', linhas: mensagensErro(e, 'Erro ao publicar o fluxo.') });
    }
  }

  function voltar() {
    if (alterado && !confirm('Sair sem salvar as alterações?')) return;
    navigate('/fluxos');
  }

  return (
    <div className="flex flex-col gap-3 h-[calc(100vh-7rem)] min-h-[480px]">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={voltar} title="Voltar" className="p-2 rounded-lg text-gray-500 hover:bg-gray-100">
          <ArrowLeft size={18} />
        </button>
        <input
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          maxLength={120}
          aria-label="Nome do fluxo"
          className="min-w-0 flex-1 max-w-md border border-transparent hover:border-gray-300 focus:border-gray-300 rounded-lg px-2 py-1 text-lg font-bold text-gray-800 bg-transparent focus:outline-none"
        />
        <span className="text-xs text-gray-500">{alterado ? 'Alterações não salvas' : 'Tudo salvo'}</span>
        <button
          onClick={handleSalvar}
          disabled={ocupado || !alterado}
          className="ml-auto flex items-center gap-1.5 border border-gray-300 text-gray-700 text-sm font-medium px-4 py-2 rounded-lg hover:bg-gray-50 disabled:opacity-50"
        >
          <Save size={15} /> Salvar rascunho
        </button>
        <button
          onClick={handlePublicar}
          disabled={ocupado}
          className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg disabled:opacity-50"
        >
          <Rocket size={15} /> {ocupado ? 'Aguarde...' : 'Publicar'}
        </button>
      </div>

      {aviso && (
        <div
          role="status"
          className={`max-h-32 overflow-y-auto border rounded-lg px-4 py-2 text-sm ${
            aviso.tipo === 'ok'
              ? 'bg-green-50 border-green-200 text-green-700'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {aviso.linhas.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </div>
      )}

      <div className="flex flex-1 min-h-0 border border-gray-200 rounded-xl overflow-hidden bg-white">
        <aside className="w-52 shrink-0 border-r border-gray-200 p-3 space-y-2 overflow-y-auto">
          <p className="text-xs text-gray-500">Arraste para a tela ou clique</p>
          {PALETA.map((grupo) => (
            <div key={grupo.titulo} className="space-y-1.5 pt-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{grupo.titulo}</p>
              {grupo.tipos.map((tipo) => {
                const { nome: rotulo, descricao, icone: Icone, cor } = TIPOS[tipo];
                return (
                  <button
                    key={tipo}
                    type="button"
                    draggable
                    title={descricao}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(MIME_BLOCO, tipo);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onClick={() => adicionarNoCentro(tipo)}
                    className="w-full flex items-center gap-2 border border-gray-200 rounded-lg p-1.5 text-left text-sm text-gray-700 hover:bg-gray-50 cursor-grab"
                  >
                    <span className={`p-1 rounded text-white ${cor}`}>
                      <Icone size={14} />
                    </span>
                    {rotulo}
                  </button>
                );
              })}
            </div>
          ))}
        </aside>

        <div
          id="tela-do-fluxo"
          className="flex-1 min-w-0"
          onDrop={soltar}
          onDragOver={(e) => {
            if (!e.dataTransfer.types.includes(MIME_BLOCO)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
          }}
        >
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={TIPOS_DE_BLOCO}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={conectar}
            isValidConnection={(c) => c.source !== c.target}
            deleteKeyCode={['Delete', 'Backspace']}
            forceColorMode="light"
            minZoom={0.2}
            fitView
            fitViewOptions={{ padding: '10%', maxZoom: 1 }}
          >
            <Background />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>

        <aside className="w-72 shrink-0 border-l border-gray-200 p-4 overflow-y-auto">
          {selecionado ? (
            <PainelBloco
              key={selecionado.id}
              no={selecionado}
              variaveis={variaveis}
              onMudar={(dados) => mudar(selecionado.id, dados)}
              onDuplicar={() => colar([selecionado], edges)}
              onExcluir={() => excluir(selecionado.id)}
            />
          ) : selecionados.length > 1 ? (
            <div className="text-sm text-gray-600 space-y-3">
              <p>{selecionados.length} blocos selecionados.</p>
              <button
                type="button"
                onClick={() => colar(selecionados, edges)}
                className="flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
              >
                <Copy size={13} /> Duplicar blocos
              </button>
              <p className="text-xs text-gray-400">As ligações entre eles também são copiadas.</p>
            </div>
          ) : (
            <div className="text-sm text-gray-500 space-y-2">
              <p>Clique em um bloco para editar.</p>
              <p>Para copiar, selecione o bloco e use Ctrl+C e Ctrl+V.</p>
              <p>Para selecionar vários, segure Shift e arraste em volta deles.</p>
              <p>Para ligar blocos, arraste do ponto da direita de um até o ponto da esquerda do outro.</p>
              <p>Para apagar uma ligação, clique nela e aperte Delete.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function FluxoEditor() {
  const { id = '' } = useParams();
  const { data, isError } = useFluxo(id);

  if (isError) {
    return <div className="text-center py-16 text-red-500 text-sm">Erro ao carregar o fluxo.</div>;
  }
  if (!data) return <div className="text-center py-16 text-gray-400 text-sm">Carregando fluxo...</div>;

  return (
    <ReactFlowProvider key={data.id}>
      <Editor fluxo={data} />
    </ReactFlowProvider>
  );
}
