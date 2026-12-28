import { IsNotEmpty, IsObject, IsString, MaxLength } from 'class-validator';

export class CriarFluxoDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  nome: string;
}

export class SalvarFluxoDto extends CriarFluxoDto {
  /** Conferido em detalhe por normalizarDefinicao */
  @IsObject()
  definicao: Record<string, unknown>;
}
