import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, EntityManager, LessThanOrEqual } from 'typeorm';
import { Conciliacao, TipoConciliacao, StatusConciliacaoRegistro } from './conciliacao.entity';
import { ExtratoLancamento, StatusConciliacao, TipoLancamento } from '../extratos/extrato-lancamento.entity';
import { ContaPagar, StatusContaPagar } from '../contas-pagar/conta-pagar.entity';
import { ContaReceber, StatusContaReceber } from '../contas-receber/conta-receber.entity';
import { ConciliacaoManualDto } from './dto/conciliacao-manual.dto';
import { VincularContaDto } from './dto/vincular-conta.dto';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { AcaoAuditoria } from '../auditoria/auditoria-log.entity';

export interface ResultadoConciliacao {
  conciliados: number;
  pendentes: number;
  naoEncontrados: number;
}

export interface MatchProposto {
  lancamentoId: string;
  lancamentoData: string;
  lancamentoDescricao: string | null;
  lancamentoValor: number;
  lancamentoTipo: string;
  tipo: 'PAGAR' | 'RECEBER';
  contaErpId: string;
  contaErpDescricao: string;
  contaErpValor: number;
  contaErpData: string;
  contaErpFornecedorOuCliente: string | null;
}

export interface PreviewAutomaticaResult {
  matches: MatchProposto[];
  naoEncontrados: number;
}

export interface ConfirmarMatchDto {
  lancamentoId: string;
  contaErpId: string;
  tipo: 'PAGAR' | 'RECEBER';
}

type TipoContaErp = 'PAGAR' | 'RECEBER';

const PREFIXO_OBSERVACAO: Record<TipoContaErp, string> = {
  PAGAR: 'Conta a Pagar: ',
  RECEBER: 'Conta a Receber: ',
};

function toDateStr(d: Date | string): string {
  if (d instanceof Date) return d.toISOString().split('T')[0];
  return String(d).split('T')[0];
}

function shiftDate(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

// Ordena contas pelo menor delta em relação à data da transação.
// Contas vencidas (no passado) e com vencimento próximo têm prioridade.
function maisProxima<T extends { dataVencimento?: string; dataRecebimento?: string }>(
  contas: T[],
  dataTransacao: string,
  campo: 'dataVencimento' | 'dataRecebimento',
): T[] {
  const ref = new Date(dataTransacao + 'T00:00:00').getTime();
  return [...contas].sort((a, b) => {
    const da = Math.abs(new Date((a[campo] as string) + 'T00:00:00').getTime() - ref);
    const db = Math.abs(new Date((b[campo] as string) + 'T00:00:00').getTime() - ref);
    return da - db;
  });
}

@Injectable()
export class ConciliacaoService {
  constructor(
    @InjectRepository(Conciliacao)
    private readonly conciliacaoRepo: Repository<Conciliacao>,
    @InjectRepository(ExtratoLancamento)
    private readonly lancamentoRepo: Repository<ExtratoLancamento>,
    @InjectRepository(ContaPagar)
    private readonly contaPagarRepo: Repository<ContaPagar>,
    @InjectRepository(ContaReceber)
    private readonly contaReceberRepo: Repository<ContaReceber>,
    private readonly dataSource: DataSource,
    private readonly auditoriaService: AuditoriaService,
  ) {}

  /** Débito baixa conta a pagar; crédito baixa conta a receber. */
  private tipoContaDo(lancamento: ExtratoLancamento): TipoContaErp {
    return lancamento.tipo === TipoLancamento.CREDITO ? 'RECEBER' : 'PAGAR';
  }

  /** Trava o lançamento até o fim da transação, para não ser conciliado duas vezes ao mesmo tempo. */
  private travarLancamento(
    manager: EntityManager,
    id: string,
    contaId: string,
    empresaId: string,
  ): Promise<ExtratoLancamento | null> {
    return manager.findOne(ExtratoLancamento, {
      where: { id, contaId, empresaId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /** Dá baixa na conta somente se ela ainda estiver aberta. Retorna a descrição, ou null se não deu baixa. */
  private async baixarConta(
    manager: EntityManager,
    tipo: TipoContaErp,
    id: string,
    empresaId: string,
  ): Promise<string | null> {
    if (tipo === 'RECEBER') {
      const { affected } = await manager.update(
        ContaReceber,
        { id, empresaId, status: StatusContaReceber.ABERTA },
        { status: StatusContaReceber.RECEBIDA },
      );
      if (!affected) return null;
      return (await manager.findOneByOrFail(ContaReceber, { id })).descricao;
    }

    const { affected } = await manager.update(
      ContaPagar,
      { id, empresaId, status: StatusContaPagar.ABERTA },
      { status: StatusContaPagar.PAGA },
    );
    if (!affected) return null;
    return (await manager.findOneByOrFail(ContaPagar, { id })).descricao;
  }

  /** Baixa a conta, registra a conciliação com o vínculo e marca o lançamento como conciliado. */
  private async conciliarComConta(
    manager: EntityManager,
    lancamento: ExtratoLancamento,
    contaErpId: string,
    tipoConciliacao: TipoConciliacao,
    usuarioId: string,
  ): Promise<Conciliacao | null> {
    const tipo = this.tipoContaDo(lancamento);
    const descricao = await this.baixarConta(manager, tipo, contaErpId, lancamento.empresaId);
    if (descricao === null) return null;

    return this.registrarConciliacao(manager, lancamento, {
      tipo: tipoConciliacao,
      observacao: `${PREFIXO_OBSERVACAO[tipo]}${descricao}`,
      usuarioId,
      contaPagarId: tipo === 'PAGAR' ? contaErpId : null,
      contaReceberId: tipo === 'RECEBER' ? contaErpId : null,
    });
  }

  private async registrarConciliacao(
    manager: EntityManager,
    lancamento: ExtratoLancamento,
    dados: Partial<Conciliacao>,
  ): Promise<Conciliacao> {
    const conciliacao = await manager.save(
      manager.create(Conciliacao, {
        ...dados,
        empresaId: lancamento.empresaId,
        contaId: lancamento.contaId,
        lancamentoExtratoId: lancamento.id,
        status: StatusConciliacaoRegistro.CONCILIADO,
      }),
    );
    await manager.update(ExtratoLancamento, lancamento.id, {
      statusConciliacao: StatusConciliacao.CONCILIADO,
      conciliacaoId: conciliacao.id,
    });
    return conciliacao;
  }

  /**
   * Conciliação automática por conta.
   * CRÉDITO no extrato → busca Conta a Receber aberta com o mesmo valor.
   * DÉBITO no extrato  → busca Conta a Pagar aberta com o mesmo valor.
   * Considera vencimentos até 30 dias após o lançamento e escolhe o mais próximo.
   */
  async executarAutomatica(
    contaId: string,
    empresaId: string,
    usuarioId: string,
  ): Promise<ResultadoConciliacao> {
    const lancamentos = await this.lancamentoRepo.find({
      where: [
        { contaId, empresaId, statusConciliacao: StatusConciliacao.PENDENTE },
        { contaId, empresaId, statusConciliacao: StatusConciliacao.NAO_ENCONTRADO },
      ],
      order: { data: 'ASC' },
    });

    let conciliados = 0;
    let naoEncontrados = 0;

    await this.dataSource.transaction(async (manager) => {
      for (const { id } of lancamentos) {
        const lancamento = await this.travarLancamento(manager, id, contaId, empresaId);
        // Pode ter sido conciliado ou excluído por outra pessoa enquanto a rotina rodava
        if (!lancamento || lancamento.statusConciliacao === StatusConciliacao.CONCILIADO) continue;

        const dataStr = toDateStr(lancamento.data as unknown as Date | string);
        const limiteF = shiftDate(dataStr, 30);
        const valor = Number(lancamento.valor);

        let contaErpId: string | undefined;
        if (this.tipoContaDo(lancamento) === 'RECEBER') {
          const crs = await manager.find(ContaReceber, {
            where: {
              empresaId,
              valor: valor as any,
              status: StatusContaReceber.ABERTA,
              dataRecebimento: LessThanOrEqual(limiteF) as any,
            },
          });
          contaErpId = maisProxima(crs, dataStr, 'dataRecebimento')[0]?.id;
        } else {
          const cps = await manager.find(ContaPagar, {
            where: {
              empresaId,
              valor: valor as any,
              status: StatusContaPagar.ABERTA,
              dataVencimento: LessThanOrEqual(limiteF) as any,
            },
          });
          contaErpId = maisProxima(cps, dataStr, 'dataVencimento')[0]?.id;
        }

        const conciliacao = contaErpId
          ? await this.conciliarComConta(
              manager, lancamento, contaErpId, TipoConciliacao.AUTOMATICA, usuarioId,
            )
          : null;

        if (conciliacao) {
          conciliados++;
        } else {
          await manager.update(ExtratoLancamento, lancamento.id, {
            statusConciliacao: StatusConciliacao.NAO_ENCONTRADO,
          });
          naoEncontrados++;
        }
      }
    });

    const pendentes = lancamentos.length - conciliados - naoEncontrados;

    await this.auditoriaService.registrar({
      usuarioId,
      empresaId,
      acao: AcaoAuditoria.CONCILIACAO_AUTOMATICA,
      entidade: 'conta_bancaria',
      entidadeId: contaId,
      dadosDepois: { conciliados, pendentes, naoEncontrados },
    });

    return { conciliados, pendentes, naoEncontrados };
  }

  async previewAutomatica(
    contaId: string,
    empresaId: string,
  ): Promise<PreviewAutomaticaResult> {
    const lancamentos = await this.lancamentoRepo.find({
      where: [
        { contaId, empresaId, statusConciliacao: StatusConciliacao.PENDENTE },
        { contaId, empresaId, statusConciliacao: StatusConciliacao.NAO_ENCONTRADO },
      ],
      order: { data: 'ASC' },
    });

    const matches: MatchProposto[] = [];
    let naoEncontrados = 0;
    const usedContaErpIds = new Set<string>();

    for (const lancamento of lancamentos) {
      const dataStr = toDateStr(lancamento.data as unknown as Date | string);
      const valor = Number(lancamento.valor);
      const dataInicio = shiftDate(dataStr, -5);
      const dataFim = shiftDate(dataStr, 5);

      let matched = false;

      // Limite futuro: até 30 dias após a transação (evita casar contas futuras distantes)
      const limiteF = shiftDate(dataStr, 30);

      if (lancamento.tipo === 'CREDITO') {
        const crs = await this.contaReceberRepo.find({
          where: {
            empresaId,
            valor: valor as any,
            status: StatusContaReceber.ABERTA,
            dataRecebimento: LessThanOrEqual(limiteF) as any,
          },
        });
        const cr = maisProxima(crs, dataStr, 'dataRecebimento').find(
          (c) => !usedContaErpIds.has(c.id),
        );
        if (cr) {
          usedContaErpIds.add(cr.id);
          matches.push({
            lancamentoId: lancamento.id,
            lancamentoData: dataStr,
            lancamentoDescricao: lancamento.descricao,
            lancamentoValor: valor,
            lancamentoTipo: lancamento.tipo,
            tipo: 'RECEBER',
            contaErpId: cr.id,
            contaErpDescricao: cr.descricao,
            contaErpValor: Number(cr.valor),
            contaErpData: cr.dataRecebimento,
            contaErpFornecedorOuCliente: cr.cliente,
          });
          matched = true;
        }
      } else {
        const cps = await this.contaPagarRepo.find({
          where: {
            empresaId,
            valor: valor as any,
            status: StatusContaPagar.ABERTA,
            dataVencimento: LessThanOrEqual(limiteF) as any,
          },
        });
        const cp = maisProxima(cps, dataStr, 'dataVencimento').find(
          (c) => !usedContaErpIds.has(c.id),
        );
        if (cp) {
          usedContaErpIds.add(cp.id);
          matches.push({
            lancamentoId: lancamento.id,
            lancamentoData: dataStr,
            lancamentoDescricao: lancamento.descricao,
            lancamentoValor: valor,
            lancamentoTipo: lancamento.tipo,
            tipo: 'PAGAR',
            contaErpId: cp.id,
            contaErpDescricao: cp.descricao,
            contaErpValor: Number(cp.valor),
            contaErpData: cp.dataVencimento,
            contaErpFornecedorOuCliente: cp.fornecedor,
          });
          matched = true;
        }
      }

      if (!matched) naoEncontrados++;
    }

    return { matches, naoEncontrados };
  }

  async confirmarAutomatica(
    matchesSelecionados: ConfirmarMatchDto[],
    contaId: string,
    empresaId: string,
    usuarioId: string,
  ): Promise<ResultadoConciliacao> {
    let conciliados = 0;
    let naoEncontrados = 0;

    await this.dataSource.transaction(async (manager) => {
      for (const m of matchesSelecionados) {
        const lancamento = await this.travarLancamento(manager, m.lancamentoId, contaId, empresaId);
        if (!lancamento || lancamento.statusConciliacao === StatusConciliacao.CONCILIADO) continue;
        // Débito só pode baixar conta a pagar, e crédito só conta a receber
        if (this.tipoContaDo(lancamento) !== m.tipo) continue;

        const conciliacao = await this.conciliarComConta(
          manager, lancamento, m.contaErpId, TipoConciliacao.AUTOMATICA, usuarioId,
        );
        if (conciliacao) conciliados++;
        else naoEncontrados++;
      }
    });

    await this.auditoriaService.registrar({
      usuarioId,
      empresaId,
      acao: AcaoAuditoria.CONCILIACAO_AUTOMATICA,
      entidade: 'conta_bancaria',
      entidadeId: contaId,
      dadosDepois: { conciliados, naoEncontrados },
    });

    return { conciliados, pendentes: 0, naoEncontrados };
  }

  /** Concilia sem dar baixa em nenhuma conta a pagar/receber. */
  async executarManual(
    dto: ConciliacaoManualDto,
    contaId: string,
    empresaId: string,
    usuarioId: string,
  ): Promise<Conciliacao> {
    const conciliacao = await this.dataSource.transaction(async (manager) => {
      const lancamento = await this.travarLancamento(
        manager, dto.lancamentoExtratoId, contaId, empresaId,
      );
      if (!lancamento) throw new NotFoundException('Lançamento não encontrado');
      if (lancamento.statusConciliacao === StatusConciliacao.CONCILIADO) {
        throw new BadRequestException('Lançamento já conciliado');
      }

      return this.registrarConciliacao(manager, lancamento, {
        tipo: TipoConciliacao.MANUAL,
        observacao: dto.observacao,
        usuarioId,
      });
    });

    await this.auditoriaService.registrar({
      usuarioId,
      empresaId,
      acao: AcaoAuditoria.CONCILIACAO_MANUAL,
      entidade: 'extrato_lancamento',
      entidadeId: conciliacao.lancamentoExtratoId,
      dadosDepois: { tipo: TipoConciliacao.MANUAL, observacao: dto.observacao },
    });

    return conciliacao;
  }

  /** Concilia com a conta escolhida pelo usuário e dá baixa nela, mesmo que o valor seja diferente. */
  async vincularConta(
    dto: VincularContaDto,
    contaId: string,
    empresaId: string,
    usuarioId: string,
  ): Promise<Conciliacao> {
    const conciliacao = await this.dataSource.transaction(async (manager) => {
      const lancamento = await this.travarLancamento(
        manager, dto.lancamentoExtratoId, contaId, empresaId,
      );
      if (!lancamento) throw new NotFoundException('Lançamento não encontrado');
      if (lancamento.statusConciliacao === StatusConciliacao.CONCILIADO) {
        throw new BadRequestException('Lançamento já conciliado');
      }

      const registrada = await this.conciliarComConta(
        manager, lancamento, dto.contaErpId, TipoConciliacao.MANUAL, usuarioId,
      );
      if (!registrada) {
        throw new BadRequestException('Conta não encontrada ou não está mais em aberto');
      }
      return registrada;
    });

    await this.auditoriaService.registrar({
      usuarioId,
      empresaId,
      acao: AcaoAuditoria.CONCILIACAO_MANUAL,
      entidade: 'extrato_lancamento',
      entidadeId: conciliacao.lancamentoExtratoId,
      dadosDepois: {
        tipo: TipoConciliacao.MANUAL,
        observacao: conciliacao.observacao,
        contaPagarId: conciliacao.contaPagarId,
        contaReceberId: conciliacao.contaReceberId,
      },
    });

    return conciliacao;
  }

  /**
   * Descobre qual conta foi baixada pela conciliação.
   * Conciliações automáticas antigas não guardavam o vínculo: nesse caso a conta é procurada
   * pela descrição e pelo valor, e o estorno é recusado se houver dúvida sobre qual é.
   */
  private async identificarContaBaixada(
    manager: EntityManager,
    conciliacao: Conciliacao,
  ): Promise<{ tipo: TipoContaErp; id: string } | null> {
    if (conciliacao.contaPagarId) return { tipo: 'PAGAR', id: conciliacao.contaPagarId };
    if (conciliacao.contaReceberId) return { tipo: 'RECEBER', id: conciliacao.contaReceberId };
    if (conciliacao.tipo === TipoConciliacao.MANUAL) return null; // não baixou nenhuma conta

    const { empresaId, observacao } = conciliacao;
    const lancamento = await manager.findOneByOrFail(ExtratoLancamento, {
      id: conciliacao.lancamentoExtratoId,
    });
    const tipo = this.tipoContaDo(lancamento);
    const prefixo = PREFIXO_OBSERVACAO[tipo];
    if (!observacao?.startsWith(prefixo)) return null;

    const descricao = observacao.slice(prefixo.length);
    const valor = lancamento.valor;
    const contas: { id: string }[] =
      tipo === 'PAGAR'
        ? await manager.findBy(ContaPagar, { empresaId, descricao, valor, status: StatusContaPagar.PAGA })
        : await manager.findBy(ContaReceber, { empresaId, descricao, valor, status: StatusContaReceber.RECEBIDA });

    // Ativas com a mesma descrição (inclui a própria): as que têm vínculo já dizem de quem é a conta
    const ativas = await manager.findBy(Conciliacao, {
      empresaId,
      observacao,
      status: StatusConciliacaoRegistro.CONCILIADO,
    });
    const vinculadas = new Set(ativas.map((c) => c.contaPagarId ?? c.contaReceberId));
    const candidatas = contas.filter((c) => !vinculadas.has(c.id));
    if (candidatas.length === 0) return null; // a conta foi excluída depois

    const semVinculo = ativas.filter((c) => !c.contaPagarId && !c.contaReceberId);
    if (candidatas.length > 1 || semVinculo.length > 1) {
      throw new BadRequestException(
        'Há mais de uma conta com a mesma descrição e valor desta conciliação antiga. ' +
          'Fale com o suporte para estornar.',
      );
    }
    return { tipo, id: candidatas[0].id };
  }

  /** Desfaz a conciliação: o lançamento volta a pendente e a conta baixada volta a ficar em aberto. */
  async estornar(
    conciliacaoId: string,
    empresaId: string,
    usuarioId: string,
  ): Promise<{ contaReaberta: boolean }> {
    const { conta, contaReaberta } = await this.dataSource.transaction(async (manager) => {
      const conciliacao = await manager.findOne(Conciliacao, {
        where: { id: conciliacaoId, empresaId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!conciliacao) throw new NotFoundException('Conciliação não encontrada');
      if (conciliacao.status === StatusConciliacaoRegistro.ESTORNADO) {
        throw new BadRequestException('Conciliação já estornada');
      }

      const baixada = await this.identificarContaBaixada(manager, conciliacao);
      let reabertas = 0;
      if (baixada?.tipo === 'PAGAR') {
        const r = await manager.update(
          ContaPagar,
          { id: baixada.id, empresaId, status: StatusContaPagar.PAGA },
          { status: StatusContaPagar.ABERTA },
        );
        reabertas = r.affected ?? 0;
      } else if (baixada) {
        const r = await manager.update(
          ContaReceber,
          { id: baixada.id, empresaId, status: StatusContaReceber.RECEBIDA },
          { status: StatusContaReceber.ABERTA },
        );
        reabertas = r.affected ?? 0;
      }

      await manager.update(Conciliacao, conciliacaoId, {
        status: StatusConciliacaoRegistro.ESTORNADO,
      });
      // Só libera o lançamento se ele ainda apontar para esta conciliação
      await manager.update(
        ExtratoLancamento,
        { id: conciliacao.lancamentoExtratoId, conciliacaoId },
        {
          statusConciliacao: StatusConciliacao.PENDENTE,
          conciliacaoId: null as unknown as string,
        },
      );

      return { conta: baixada, contaReaberta: reabertas > 0 };
    });

    await this.auditoriaService.registrar({
      usuarioId,
      empresaId,
      acao: AcaoAuditoria.ESTORNO_CONCILIACAO,
      entidade: 'conciliacao',
      entidadeId: conciliacaoId,
      dadosDepois: { contaReaberta, conta },
    });

    return { contaReaberta };
  }

  async listar(empresaId: string, contaId?: string, page = 1, limit = 50) {
    const where: Record<string, string> = { empresaId };
    if (contaId) where.contaId = contaId;

    const [data, total] = await this.conciliacaoRepo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      relations: ['lancamentoExtrato'],
      skip: (page - 1) * limit,
      take: limit,
    });

    return { data, total, page, limit };
  }
}
