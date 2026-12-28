import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { AcaoAuditoria } from '../auditoria/auditoria-log.entity';
import { FluxoAtendimento } from './fluxo-atendimento.entity';
import { SalvarFluxoDto } from './dto/salvar-fluxo.dto';
import { definicaoInicial, normalizarDefinicao, problemasParaPublicar } from './fluxo.definicao';

@Injectable()
export class FluxosService {
  constructor(
    @InjectRepository(FluxoAtendimento)
    private readonly repo: Repository<FluxoAtendimento>,
    private readonly dataSource: DataSource,
    private readonly auditoriaService: AuditoriaService,
  ) {}

  listar() {
    return this.repo.find({
      select: ['id', 'nome', 'ativo', 'publicadoEm', 'updatedAt'],
      order: { ativo: 'DESC', updatedAt: 'DESC' },
    });
  }

  async buscar(id: string): Promise<FluxoAtendimento> {
    const fluxo = await this.repo.findOneBy({ id });
    if (!fluxo) throw new NotFoundException('Fluxo não encontrado');
    return fluxo;
  }

  criar(nome: string) {
    return this.repo.save(this.repo.create({ nome, rascunho: definicaoInicial() }));
  }

  /** Salva só o rascunho: o que está no ar não muda até publicar. */
  async salvar(id: string, dto: SalvarFluxoDto) {
    const fluxo = await this.buscar(id);
    fluxo.nome = dto.nome;
    fluxo.rascunho = normalizarDefinicao(dto.definicao);
    return this.repo.save(fluxo);
  }

  /** Coloca o rascunho no ar, no lugar do fluxo que estiver ativo. */
  async publicar(id: string, usuarioId: string) {
    const fluxo = await this.buscar(id);
    const problemas = problemasParaPublicar(fluxo.rascunho);
    if (problemas.length) throw new BadRequestException(problemas);

    const salvo = await this.dataSource.transaction(async (manager) => {
      await manager.update(FluxoAtendimento, { ativo: true }, { ativo: false });
      fluxo.publicado = fluxo.rascunho;
      fluxo.publicadoEm = new Date();
      fluxo.ativo = true;
      // update explícito: o save não percebe a mudança se o próprio fluxo já estava ativo
      await manager.update(FluxoAtendimento, id, {
        publicado: fluxo.publicado as any,
        publicadoEm: fluxo.publicadoEm,
        ativo: true,
      });
      return fluxo;
    });

    await this.registrar(AcaoAuditoria.PUBLICACAO_FLUXO, salvo, usuarioId);
    return salvo;
  }

  /** Sem fluxo ativo, as conversas novas vão direto para um atendente. */
  async desativar(id: string, usuarioId: string) {
    const fluxo = await this.buscar(id);
    await this.repo.update(id, { ativo: false });
    await this.registrar(AcaoAuditoria.DESATIVACAO_FLUXO, fluxo, usuarioId);
    return { ...fluxo, ativo: false };
  }

  async excluir(id: string, usuarioId: string): Promise<void> {
    const fluxo = await this.buscar(id);
    if (fluxo.ativo) throw new BadRequestException('Desative o fluxo antes de excluir');
    await this.repo.delete(id);
    await this.registrar(AcaoAuditoria.EXCLUSAO_FLUXO, fluxo, usuarioId);
  }

  private registrar(acao: AcaoAuditoria, fluxo: FluxoAtendimento, usuarioId: string) {
    return this.auditoriaService.registrar({
      usuarioId,
      acao,
      entidade: 'fluxo_atendimento',
      entidadeId: fluxo.id,
      dadosDepois: { nome: fluxo.nome },
    });
  }
}
