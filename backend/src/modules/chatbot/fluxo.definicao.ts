import { BadRequestException } from '@nestjs/common';

export const TIPOS_NO = ['inicio', 'mensagem', 'menu', 'horario', 'transferir', 'encerrar'] as const;
export type TipoNo = (typeof TIPOS_NO)[number];

export interface OpcaoMenu {
  id: string;
  titulo: string;
}

export interface NoFluxo {
  id: string;
  tipo: TipoNo;
  x: number;
  y: number;
  texto: string;
  /** menu */
  opcoes: OpcaoMenu[];
  /** horario: 0 = domingo ... 6 = sábado */
  dias: number[];
  inicio: string;
  fim: string;
  /** transferir: id do time no Chatwoot */
  timeId: number | null;
}

export interface LigacaoFluxo {
  de: string;
  saida: string;
  para: string;
}

export interface DefinicaoFluxo {
  nos: NoFluxo[];
  ligacoes: LigacaoFluxo[];
}

const NOME_TIPO: Record<TipoNo, string> = {
  inicio: 'Início',
  mensagem: 'Mensagem',
  menu: 'Menu',
  horario: 'Horário',
  transferir: 'Transferir',
  encerrar: 'Encerrar',
};

const MAX_NOS = 200;
const MAX_OPCOES = 10;
const MAX_TEXTO = 2000;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Saídas de cada bloco. Transferir e Encerrar terminam o fluxo. */
export function saidasDo(no: NoFluxo): string[] {
  switch (no.tipo) {
    case 'inicio':
    case 'mensagem':
      return ['proximo'];
    case 'menu':
      return no.opcoes.map((o) => o.id);
    case 'horario':
      return ['dentro', 'fora'];
    default:
      return [];
  }
}

export function proximoNo(def: DefinicaoFluxo, noId: string, saida: string): NoFluxo | undefined {
  const ligacao = def.ligacoes.find((l) => l.de === noId && l.saida === saida);
  return ligacao && def.nos.find((n) => n.id === ligacao.para);
}

function falha(msg: string): never {
  throw new BadRequestException(`Fluxo inválido: ${msg}`);
}

function objeto(v: unknown, oque: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) falha(`${oque} malformado`);
  return v as Record<string, unknown>;
}

function lista(v: unknown, max: number, oque: string): unknown[] {
  if (!Array.isArray(v)) falha(`${oque} deve ser uma lista`);
  if (v.length > max) falha(`${oque} passa do limite de ${max}`);
  return v;
}

function str(v: unknown, max: number, oque: string): string {
  if (typeof v !== 'string') falha(`${oque} deve ser texto`);
  if (v.length > max) falha(`${oque} passa de ${max} caracteres`);
  return v;
}

function num(v: unknown, oque: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) falha(`${oque} deve ser número`);
  return v;
}

/** Confere o formato e descarta campos desconhecidos. Aceita rascunhos incompletos. */
export function normalizarDefinicao(entrada: unknown): DefinicaoFluxo {
  const raiz = objeto(entrada, 'conteúdo');

  const nos = lista(raiz.nos, MAX_NOS, 'blocos').map((bruto): NoFluxo => {
    const n = objeto(bruto, 'bloco');
    if (!TIPOS_NO.includes(n.tipo as TipoNo)) falha('tipo de bloco desconhecido');
    const timeId = n.timeId ?? null;
    if (timeId !== null && (!Number.isInteger(timeId) || (timeId as number) < 1)) {
      falha('número do time inválido');
    }
    return {
      id: str(n.id, 60, 'id do bloco'),
      tipo: n.tipo as TipoNo,
      x: num(n.x, 'posição'),
      y: num(n.y, 'posição'),
      texto: str(n.texto ?? '', MAX_TEXTO, 'texto'),
      opcoes: lista(n.opcoes ?? [], MAX_OPCOES, 'opções').map((o) => {
        const op = objeto(o, 'opção');
        return { id: str(op.id, 60, 'id da opção'), titulo: str(op.titulo, 100, 'opção').trim() };
      }),
      dias: lista(n.dias ?? [], 7, 'dias').map((d) => {
        if (!Number.isInteger(d) || (d as number) < 0 || (d as number) > 6) falha('dia inválido');
        return d as number;
      }),
      inicio: str(n.inicio ?? '', 5, 'hora de início'),
      fim: str(n.fim ?? '', 5, 'hora de fim'),
      timeId: timeId as number | null,
    };
  });

  const porId = new Map(nos.map((n) => [n.id, n]));
  if (porId.size !== nos.length) falha('há blocos com o mesmo id');

  const usadas = new Set<string>();
  const ligacoes = lista(raiz.ligacoes, MAX_NOS * MAX_OPCOES, 'ligações').map((bruto) => {
    const l = objeto(bruto, 'ligação');
    const ligacao = {
      de: str(l.de, 60, 'ligação'),
      saida: str(l.saida, 60, 'ligação'),
      para: str(l.para, 60, 'ligação'),
    };
    const origem = porId.get(ligacao.de);
    const destino = porId.get(ligacao.para);
    if (!origem || !destino || !saidasDo(origem).includes(ligacao.saida)) {
      falha('há uma ligação solta');
    }
    if (destino.tipo === 'inicio') falha('nenhum bloco pode voltar para o Início');
    const chave = JSON.stringify([ligacao.de, ligacao.saida]);
    if (usadas.has(chave)) falha('uma saída só pode levar a um bloco');
    usadas.add(chave);
    return ligacao;
  });

  return { nos, ligacoes };
}

/** Problemas que impedem a publicação, em linguagem para quem monta o fluxo. */
export function problemasParaPublicar(def: DefinicaoFluxo): string[] {
  const inicios = def.nos.filter((n) => n.tipo === 'inicio');
  if (inicios.length !== 1) return ['O fluxo precisa ter exatamente um bloco Início.'];

  const problemas: string[] = [];
  const nome = (n: NoFluxo) => {
    const trecho = n.texto.trim().slice(0, 30);
    return trecho ? `${NOME_TIPO[n.tipo]} "${trecho}"` : NOME_TIPO[n.tipo];
  };

  const alcancados = new Set<string>();
  const fila = [inicios[0]];
  while (fila.length) {
    const no = fila.pop()!;
    if (alcancados.has(no.id)) continue;
    alcancados.add(no.id);
    for (const saida of saidasDo(no)) {
      const prox = proximoNo(def, no.id, saida);
      if (prox) fila.push(prox);
    }
  }

  for (const no of def.nos) {
    if (!alcancados.has(no.id)) {
      problemas.push(`${nome(no)}: nenhum caminho chega até este bloco. Ligue-o ou apague-o.`);
      continue;
    }
    if ((no.tipo === 'mensagem' || no.tipo === 'menu') && !no.texto.trim()) {
      problemas.push(`${nome(no)}: escreva o texto.`);
    }
    if (no.tipo === 'menu') {
      if (!no.opcoes.length) problemas.push(`${nome(no)}: adicione pelo menos uma opção.`);
      const titulos = no.opcoes.map((o) => simplificar(o.titulo));
      if (titulos.some((t) => !t)) problemas.push(`${nome(no)}: há uma opção sem nome.`);
      if (new Set(titulos).size !== titulos.length) {
        problemas.push(`${nome(no)}: há opções repetidas.`);
      }
    }
    if (no.tipo === 'horario') {
      if (!no.dias.length) problemas.push(`${nome(no)}: marque pelo menos um dia.`);
      if (!HORA.test(no.inicio) || !HORA.test(no.fim) || no.inicio >= no.fim) {
        problemas.push(`${nome(no)}: a hora de início deve ser antes da hora de fim.`);
      }
    }
    for (const saida of saidasDo(no)) {
      if (proximoNo(def, no.id, saida)) continue;
      const opcao = no.opcoes.find((o) => o.id === saida);
      const rotulo = opcao ? `a opção "${opcao.titulo}"` : saida === 'proximo' ? 'a saída' : `"${saida}"`;
      problemas.push(`${nome(no)}: ligue ${rotulo} a outro bloco.`);
    }
  }

  if (temCicloSemMenu(def)) {
    problemas.push('Há um caminho que volta para si mesmo sem passar por um Menu: o robô ficaria repetindo sem parar.');
  }
  return problemas;
}

function temCicloSemMenu(def: DefinicaoFluxo): boolean {
  const estado = new Map<string, 'aberto' | 'fechado'>();
  const visitar = (no: NoFluxo): boolean => {
    if (no.tipo === 'menu') return false; // o menu espera o cliente
    if (estado.get(no.id) === 'aberto') return true;
    if (estado.get(no.id) === 'fechado') return false;
    estado.set(no.id, 'aberto');
    const ciclo = saidasDo(no).some((s) => {
      const prox = proximoNo(def, no.id, s);
      return !!prox && visitar(prox);
    });
    estado.set(no.id, 'fechado');
    return ciclo;
  };
  return def.nos.some(visitar);
}

/** Sem acentos, maiúsculas ou espaços sobrando, para comparar o que o cliente digitou. */
export function simplificar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Aceita o nome da opção ou o número dela na lista. */
export function opcaoEscolhida(menu: NoFluxo, texto: string): OpcaoMenu | undefined {
  const t = simplificar(texto);
  if (!t) return undefined;
  const porNome = menu.opcoes.find((o) => simplificar(o.titulo) === t);
  if (porNome) return porNome;
  return /^\d{1,2}$/.test(t) ? menu.opcoes[Number(t) - 1] : undefined;
}

const FUSO = 'America/Sao_Paulo';
const DIAS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function dentroDoHorario(no: NoFluxo, agora: Date): boolean {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: FUSO,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(agora);
  const parte = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? '';
  const hora = `${parte('hour')}:${parte('minute')}`;
  return no.dias.includes(DIAS_EN.indexOf(parte('weekday'))) && hora >= no.inicio && hora < no.fim;
}

/** Fluxo de exemplo usado ao criar um novo. */
export function definicaoInicial(): DefinicaoFluxo {
  const base = { texto: '', opcoes: [], dias: [], inicio: '', fim: '', timeId: null };
  return {
    nos: [
      { ...base, id: 'inicio', tipo: 'inicio', x: 0, y: 120 },
      {
        ...base,
        id: 'menu-principal',
        tipo: 'menu',
        x: 260,
        y: 60,
        texto: 'Olá, {{nome}}! Como posso ajudar?',
        opcoes: [
          { id: 'op-financeiro', titulo: 'Financeiro' },
          { id: 'op-suporte', titulo: 'Suporte Técnico' },
        ],
      },
      {
        ...base,
        id: 'transferir-financeiro',
        tipo: 'transferir',
        x: 620,
        y: 0,
        texto: 'Certo! Vou passar você para a equipe Financeira.',
      },
      {
        ...base,
        id: 'transferir-suporte',
        tipo: 'transferir',
        x: 620,
        y: 200,
        texto: 'Certo! Vou passar você para a equipe de Suporte Técnico.',
      },
    ],
    ligacoes: [
      { de: 'inicio', saida: 'proximo', para: 'menu-principal' },
      { de: 'menu-principal', saida: 'op-financeiro', para: 'transferir-financeiro' },
      { de: 'menu-principal', saida: 'op-suporte', para: 'transferir-suporte' },
    ],
  };
}
