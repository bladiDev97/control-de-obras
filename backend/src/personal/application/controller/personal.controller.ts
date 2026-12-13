import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Res,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiTags, ApiParam } from '@nestjs/swagger';

// Routes
import { Routes } from 'src/shared/routes/routes.constants';

// Services
import { PersonalService } from '../../domain/services/personal.service';

// DTOs
import { PersonalCreateDto } from '../dto/personal.create.dto';
import { PersonalUpdateDto } from '../dto/personal.update.dto';

// Guards & Decorators
import { JwtAuthGuard } from 'src/auth/application/guards/jwt-auth.guard';
import { TenantPk } from 'src/shared/application/decorator/tenant-pk.decorator';

// Models / Utils
import { JsonResponse } from 'src/shared/application/model/json-response.class';

@ApiBearerAuth()
@ApiTags(Routes.Personal.ApiTags)
@UseGuards(JwtAuthGuard)
@Controller(Routes.Personal.Controller)
export class PersonalController {
  constructor(private readonly personalService: PersonalService) {}

  /** List all Personal */
  @Get(Routes.Personal.GetAll)
  public async getAll(@Res() response: Response, @TenantPk() pk: string): Promise<any> {
    const result = await this.personalService.getAll(pk);
    const jsonResponse = new JsonResponse({
      data: result,
      message: 'All personnel retrieved successfully',
    });
    response.status(HttpStatus.OK).send(jsonResponse);
    return jsonResponse;
  }

  /** Get personal detail */
  @Get(Routes.Personal.GetOne)
  @ApiParam({ name: 'id', required: true, description: 'RPE of the CFE employee' })
  public async getOne(
    @Res() response: Response,
    @TenantPk() pk: string,
    @Param('id') id: string,
  ): Promise<any> {
    const result = await this.personalService.getOne(pk, id);
    const jsonResponse = new JsonResponse({
      data: result,
      message: 'Personnel details retrieved successfully',
    });
    response.status(HttpStatus.OK).send(jsonResponse);
    return jsonResponse;
  }

  /** Create personal record */
  @Post(Routes.Personal.Create)
  public async create(
    @Res() response: Response,
    @TenantPk() pk: string,
    @Body() dto: PersonalCreateDto,
  ): Promise<any> {
    const result = await this.personalService.create(pk, dto);
    const jsonResponse = new JsonResponse({
      data: result,
      message: 'Personnel registered successfully',
    });
    response.status(HttpStatus.CREATED).send(jsonResponse);
    return jsonResponse;
  }

  /** Update personal record */
  @Post(Routes.Personal.Update)
  public async update(
    @Res() response: Response,
    @TenantPk() pk: string,
    @Body() dto: PersonalUpdateDto,
  ): Promise<any> {
    const result = await this.personalService.update(pk, dto);
    const jsonResponse = new JsonResponse({
      data: result,
      message: 'Personnel updated successfully',
    });
    response.status(HttpStatus.OK).send(jsonResponse);
    return jsonResponse;
  }

  /** Delete personal record */
  @Delete(Routes.Personal.Delete)
  @ApiParam({ name: 'id', required: true, description: 'RPE of the CFE employee to delete' })
  public async delete(
    @Res() response: Response,
    @TenantPk() pk: string,
    @Param('id') id: string,
  ): Promise<any> {
    const result = await this.personalService.delete(pk, id);
    const jsonResponse = new JsonResponse({
      data: result,
      message: 'Personnel deleted successfully',
    });
    response.status(HttpStatus.OK).send(jsonResponse);
    return jsonResponse;
  }
}
