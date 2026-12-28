import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Role } from '../usuarios/usuario.entity';
import { CriarFluxoDto, SalvarFluxoDto } from './dto/salvar-fluxo.dto';
import { FluxosService } from './fluxos.service';

@Controller('chatbot/fluxos')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.SUPER_ADMIN)
export class FluxosController {
  constructor(private readonly service: FluxosService) {}

  @Get()
  listar() {
    return this.service.listar();
  }

  @Get(':id')
  buscar(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.buscar(id);
  }

  @Post()
  criar(@Body() dto: CriarFluxoDto) {
    return this.service.criar(dto.nome);
  }

  @Put(':id')
  salvar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SalvarFluxoDto) {
    return this.service.salvar(id, dto);
  }

  @Post(':id/publicar')
  @HttpCode(200)
  publicar(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: { id: string }) {
    return this.service.publicar(id, user.id);
  }

  @Post(':id/desativar')
  @HttpCode(200)
  desativar(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: { id: string }) {
    return this.service.desativar(id, user.id);
  }

  @Delete(':id')
  excluir(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: { id: string }) {
    return this.service.excluir(id, user.id);
  }
}
