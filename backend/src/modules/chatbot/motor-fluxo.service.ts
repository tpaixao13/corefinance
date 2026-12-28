import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThan, LessThanOrEqual, Repository } from 'typeorm';
import { ChatwootClient, ConversaRef } from './chatwoot.client';
import { FluxoAtendimento } from './fluxo-atendimento.entity';
import { FluxoSessao } from './fluxo-sessao.entity';
import {
  NoFluxo,
  SEM_RESPOSTA,
  condicaoAtendida,
  dentroDoHorario,
  ehFeriado,
  opcaoEscolhida,
  proximoNo,
} from './fluxo.definicao';

type Evento = ConversaRef &
  (
    | { tipo: 'mensagem'; id: string; texto: string; status: string; nome: string | null }
    | { tipo: 'escolha'; id: string; mensagemId: string; valor: string; status: string }
    | { tipo: 'humano' }
  );

const MAX_PASSOS = 50;
const MAX_TENTATIVAS = 2;
const MAX_RESPOSTA = 1000;
const TEXTO_OPCAO_INVALIDA = 'Não entendi. Escolha uma das opções abaixo, por favor.';
const TEXTO_LEMBRETE = 'Você ainda está por aí? É só responder para continuarmos.';
const INTERVALO_INATIVIDADE_MS = 30_000;
/** Sessão ativa sem bloco atual por mais tempo que isso ficou no meio do caminho (ex.: reinício do servidor) */
const LIMITE_INTERROMPIDA_MS = 10 * 60_000;
const TEXTO_CHAMAR_ATENDENTE = 'Vou chamar um atendente para ajudar você.';

/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment */
/** Traduz o webhook do Chatwoot. Retorna null para o que o robô deve ignorar. */
export function interpretarWebhook(p: any): Evento | null {
  const conversa = String(p?.event ?? '').startsWith('message_') ? p?.conversation : p;
  const ref = { contaChatwoot: Number(p?.account?.id), conversaId: Number(conversa?.id) };
  if (!Number.isInteger(ref.contaChatwoot) || !Number.isInteger(ref.conversaId)) return null;
  const status = String(conversa?.status ?? '');

  switch (p.event) {
    case 'message_created':
      if (p.message_type !== 'incoming' || p.private) return null;
      return {
        ...ref,
        tipo: 'mensagem',
        id: `m${p.id}`,
        texto: String(p.content ?? ''),
        status,
        nome: typeof p.sender?.name === 'string' ? p.sender.name : null,
      };
    case 'message_updated': {
      const valor = p.content_attributes?.submitted_values?.[0]?.value;
      if (p.content_type !== 'input_select' || valor == null) return null;
      return {
        ...ref,
        tipo: 'escolha',
        id: `e${p.id}`,
        mensagemId: String(p.id),
        valor: String(valor),
        status,
      };
    }
    case 'conversation_opened':
    case 'conversation_resolved':
      return { ...ref, tipo: 'humano' };
    default:
      return null;
  }
}
/* eslint-enable */

/**
 * Executa os fluxos publicados. As mensagens de uma mesma conversa são processadas em fila,
 * na memória deste processo: rodar mais de uma instância do backend exigiria uma trava no banco.
 */
@Injectable()
export class MotorFluxoService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MotorFluxoService.name);
  private readonly filas = new Map<string, Promise<void>>();
  private relogio?: NodeJS.Timeout;

  constructor(
    @InjectRepository(FluxoAtendimento)
    private readonly fluxoRepo: Repository<FluxoAtendimento>,
    @InjectRepository(FluxoSessao)
    private readonly sessaoRepo: Repository<FluxoSessao>,
    private readonly chatwoot: ChatwootClient,
  ) {}

  onModuleInit() {
    this.relogio = setInterval(() => {
      this.verificarInatividade().catch((e: Error) =>
        this.logger.error(`Falha ao verificar inatividade — ${e.message}`),
      );
    }, INTERVALO_INATIVIDADE_MS);
  }

  onModuleDestroy() {
    clearInterval(this.relogio);
  }

  /** Procura conversas em que o cliente parou de responder ou que foram interrompidas no meio. */
  async verificarInatividade(agora = new Date()): Promise<void> {
    const sessoes = await this.sessaoRepo.find({
      select: ['id', 'contaChatwoot', 'conversaId'],
      where: [
        { ativa: true, esperaAte: LessThanOrEqual(agora) },
        {
          ativa: true,
          noAtual: IsNull(),
          updatedAt: LessThan(new Date(agora.getTime() - LIMITE_INTERROMPIDA_MS)),
        },
      ],
      take: 100,
    });
    await Promise.all(
      sessoes.map(({ contaChatwoot, conversaId }) => {
        const ref = { contaChatwoot, conversaId };
        return this.enfileirar(ref, () => this.tratarInatividade(ref, agora));
      }),
    );
  }

  /** Enfileira o evento. A promessa só é usada nos testes: o webhook responde sem esperar. */
  receber(payload: unknown): Promise<void> {
    const evento = interpretarWebhook(payload);
    if (!evento) return Promise.resolve();

    const ref = { contaChatwoot: evento.contaChatwoot, conversaId: evento.conversaId };
    return this.enfileirar(ref, () => this.tratar(evento, ref));
  }

  private enfileirar(ref: ConversaRef, acao: () => Promise<void>): Promise<void> {
    const chave = `${ref.contaChatwoot}:${ref.conversaId}`;
    const tarefa = (this.filas.get(chave) ?? Promise.resolve()).then(() => this.executarComSeguranca(ref, acao));
    this.filas.set(chave, tarefa);
    void tarefa.finally(() => {
      if (this.filas.get(chave) === tarefa) this.filas.delete(chave);
    });
    return tarefa;
  }

  /** Nunca lança: se algo falhar, a conversa vai para um atendente. */
  private async executarComSeguranca(ref: ConversaRef, acao: () => Promise<void>): Promise<void> {
    try {
      await acao();
    } catch (err) {
      this.logger.error(`Conversa ${ref.conversaId}: falha no fluxo — ${(err as Error).message}`);
      await this.sessaoRepo.update(ref, { ativa: false }).catch(() => undefined);
      await this.chatwoot
        .mudarStatus(ref, 'open')
        .catch((e: Error) => this.logger.error(`Conversa ${ref.conversaId}: não foi aberta — ${e.message}`));
    }
  }

  private async tratarInatividade(ref: ConversaRef, agora: Date): Promise<void> {
    // Relê a sessão: o cliente pode ter respondido enquanto este aviso esperava na fila
    const sessao = await this.sessaoRepo.findOneBy(ref);
    if (!sessao?.ativa) return;
    const no = sessao.definicao.nos.find((n) => n.id === sessao.noAtual);
    if (no && (!sessao.esperaAte || sessao.esperaAte > agora)) return;

    if ((await this.chatwoot.statusAtual(ref)) !== 'pending') return this.finalizar(sessao);
    if (!no) return this.chamarAtendente(sessao);

    if (!sessao.lembrado) {
      await this.chatwoot.enviarTexto(sessao, TEXTO_LEMBRETE);
      sessao.lembrado = true;
      sessao.esperaAte = this.fimDaEspera(no);
      await this.sessaoRepo.save(sessao);
      return;
    }

    const destino = proximoNo(sessao.definicao, no.id, SEM_RESPOSTA);
    if (!destino) return this.chamarAtendente(sessao);
    return this.executar(sessao, destino);
  }

  private fimDaEspera(no: NoFluxo): Date | null {
    return no.esperaMin > 0 ? new Date(Date.now() + no.esperaMin * 60_000) : null;
  }

  private async tratar(evento: Evento, ref: ConversaRef): Promise<void> {
    let sessao = await this.sessaoRepo.findOneBy(ref);

    if (evento.tipo === 'humano') {
      if (sessao?.ativa) await this.sessaoRepo.update(sessao.id, { ativa: false });
      return;
    }
    // "pending" é a conversa que está com o robô; nas demais, quem responde é um atendente
    if (evento.status !== 'pending') return;
    if (sessao?.eventos.includes(evento.id)) return;

    if (evento.tipo === 'escolha') {
      // Clique em um menu antigo é ignorado
      if (!sessao?.ativa || sessao.menuMensagemId !== evento.mensagemId) return;
      this.marcarEvento(sessao, evento.id);
      return this.seguirMenu(sessao, evento.valor);
    }

    if (sessao?.ativa) {
      this.marcarEvento(sessao, evento.id);
      return this.responderTexto(sessao, evento.texto);
    }

    // Mensagem enviada enquanto a conversa era transferida ainda chega como "pending"
    if (sessao && (await this.chatwoot.statusAtual(ref)) !== 'pending') return;

    const fluxo = await this.fluxoRepo.findOneBy({ ativo: true });
    const inicio = fluxo?.publicado?.nos.find((n) => n.tipo === 'inicio');
    if (!fluxo?.publicado || !inicio) {
      await this.chatwoot.mudarStatus(ref, 'open'); // sem fluxo no ar, vai direto para um atendente
      return;
    }

    sessao = await this.sessaoRepo.save(
      this.sessaoRepo.create({
        ...(sessao ?? ref),
        definicao: fluxo.publicado,
        noAtual: null,
        menuMensagemId: null,
        tentativas: 0,
        variaveis: {},
        esperaAte: null,
        lembrado: false,
        ativa: true,
        nomeContato: evento.nome?.slice(0, 200) ?? null,
        eventos: [...(sessao?.eventos ?? []), evento.id].slice(-20),
      }),
    );
    return this.executar(sessao, inicio);
  }

  private marcarEvento(sessao: FluxoSessao, id: string): void {
    sessao.eventos = [...sessao.eventos, id].slice(-20);
  }

  private async responderTexto(sessao: FluxoSessao, texto: string): Promise<void> {
    const no = sessao.definicao.nos.find((n) => n.id === sessao.noAtual);

    if (no?.tipo === 'pergunta') {
      sessao.variaveis = {
        ...sessao.variaveis,
        [no.variavel]: texto.trim().slice(0, MAX_RESPOSTA) || '(anexo)',
      };
      const destino = proximoNo(sessao.definicao, no.id, 'proximo');
      return destino ? this.executar(sessao, destino) : this.chamarAtendente(sessao);
    }
    if (no?.tipo !== 'menu') return this.chamarAtendente(sessao);

    const opcao = opcaoEscolhida(no, texto);
    if (opcao) return this.seguirMenu(sessao, opcao.id);

    sessao.tentativas += 1;
    if (sessao.tentativas >= MAX_TENTATIVAS) return this.chamarAtendente(sessao);
    await this.enviarMenu(sessao, no, TEXTO_OPCAO_INVALIDA);
  }

  private async seguirMenu(sessao: FluxoSessao, opcaoId: string): Promise<void> {
    const menu = sessao.definicao.nos.find((n) => n.id === sessao.noAtual);
    const destino = menu?.opcoes.some((o) => o.id === opcaoId)
      ? proximoNo(sessao.definicao, menu.id, opcaoId)
      : undefined;
    if (!destino) return this.chamarAtendente(sessao);
    sessao.tentativas = 0;
    return this.executar(sessao, destino);
  }

  /** Percorre os blocos até um que espere o cliente (menu ou pergunta) ou até o fim do fluxo. */
  private async executar(sessao: FluxoSessao, primeiro: NoFluxo): Promise<void> {
    let no: NoFluxo | undefined = primeiro;
    sessao.esperaAte = null;
    sessao.lembrado = false;

    for (let passo = 0; no && passo < MAX_PASSOS; passo++) {
      const texto = this.preencher(no.texto, sessao);

      switch (no.tipo) {
        case 'inicio':
          no = proximoNo(sessao.definicao, no.id, 'proximo');
          break;
        case 'mensagem':
          await this.chatwoot.enviarTexto(sessao, texto);
          no = proximoNo(sessao.definicao, no.id, 'proximo');
          break;
        case 'atraso': {
          const ms = no.segundos * 1000;
          await new Promise((fim) => setTimeout(fim, ms));
          no = proximoNo(sessao.definicao, no.id, 'proximo');
          break;
        }
        case 'etiqueta':
          await this.semParar('etiqueta', this.chatwoot.adicionarEtiquetas(sessao, no.etiquetas));
          no = proximoNo(sessao.definicao, no.id, 'proximo');
          break;
        case 'nota':
          await this.semParar('anotação', this.chatwoot.enviarNota(sessao, texto));
          no = proximoNo(sessao.definicao, no.id, 'proximo');
          break;
        case 'condicao': {
          const resposta = no.variavel === 'nome' ? sessao.nomeContato : sessao.variaveis[no.variavel];
          no = proximoNo(sessao.definicao, no.id, condicaoAtendida(no, resposta ?? '') ? 'sim' : 'nao');
          break;
        }
        case 'feriado':
          no = proximoNo(sessao.definicao, no.id, ehFeriado(no, new Date()) ? 'feriado' : 'normal');
          break;
        case 'horario':
          no = proximoNo(sessao.definicao, no.id, dentroDoHorario(no, new Date()) ? 'dentro' : 'fora');
          break;
        case 'menu':
          return this.enviarMenu(sessao, no, texto);
        case 'pergunta':
          await this.chatwoot.enviarTexto(sessao, texto);
          return this.esperarCliente(sessao, no, null);
        case 'transferir':
          if (texto) await this.chatwoot.enviarTexto(sessao, texto);
          return this.entregarAoAtendente(sessao, no.timeId);
        case 'encerrar':
          if (texto) await this.chatwoot.enviarTexto(sessao, texto);
          await this.finalizar(sessao);
          return this.chatwoot.mudarStatus(sessao, 'resolved');
      }
    }

    return this.chamarAtendente(sessao); // caminho sem saída
  }

  private async enviarMenu(sessao: FluxoSessao, menu: NoFluxo, texto: string): Promise<void> {
    const mensagemId = await this.chatwoot.enviarMenu(sessao, texto, menu.opcoes);
    return this.esperarCliente(sessao, menu, mensagemId);
  }

  private async esperarCliente(sessao: FluxoSessao, no: NoFluxo, menuMensagemId: string | null) {
    sessao.noAtual = no.id;
    sessao.menuMensagemId = menuMensagemId;
    sessao.esperaAte = this.fimDaEspera(no);
    sessao.lembrado = false;
    await this.sessaoRepo.save(sessao);
  }

  /** Etiqueta, anotação e time são acessórios: se falharem, o atendimento continua. */
  private async semParar(oque: string, acao: Promise<void>): Promise<void> {
    await acao.catch((e: Error) => this.logger.warn(`Falha em ${oque} — ${e.message}`));
  }

  private async chamarAtendente(sessao: FluxoSessao): Promise<void> {
    await this.chatwoot.enviarTexto(sessao, TEXTO_CHAMAR_ATENDENTE);
    return this.entregarAoAtendente(sessao, null);
  }

  private async entregarAoAtendente(sessao: FluxoSessao, timeId: number | null): Promise<void> {
    await this.finalizar(sessao);
    if (timeId) {
      await this.semParar(`time ${timeId}`, this.chatwoot.atribuirTime(sessao, timeId));
    }
    await this.chatwoot.mudarStatus(sessao, 'open');
  }

  private async finalizar(sessao: FluxoSessao): Promise<void> {
    sessao.ativa = false;
    sessao.noAtual = null;
    sessao.menuMensagemId = null;
    sessao.esperaAte = null;
    await this.sessaoRepo.save(sessao);
  }

  /**
   * {{nome}} vira o primeiro nome do cliente; sem nome, some junto com a vírgula.
   * {{outra}} vira a resposta guardada por um bloco Pergunta.
   */
  private preencher(texto: string, sessao: FluxoSessao): string {
    const nome = sessao.nomeContato?.trim().split(/\s+/)[0];
    return texto.replace(/(,?\s*)\{\{\s*(\w+)\s*\}\}/g, (_, antes: string, chave: string) => {
      if (chave === 'nome') return nome ? antes + nome : '';
      return antes + (sessao.variaveis[chave] ?? '');
    });
  }
}
