import { IsUUID } from 'class-validator';

export class VincularContaDto {
  @IsUUID()
  lancamentoExtratoId: string;

  /** Conta a pagar (lançamento de débito) ou a receber (lançamento de crédito) */
  @IsUUID()
  contaErpId: string;
}
