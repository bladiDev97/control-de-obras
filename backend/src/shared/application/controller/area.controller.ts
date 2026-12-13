import { Controller, Get, Post, Body, Res, HttpStatus, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Routes } from '../../routes/routes.constants';
import { AreaService } from '../../domain/services/area.service';
import { JsonResponse } from '../model/json-response.class';
import { JwtAuthGuard } from 'src/auth/application/guards/jwt-auth.guard';
import { TenantPk } from '../decorator/tenant-pk.decorator';

@ApiBearerAuth()
@ApiTags(Routes.Areas.ApiTags)
@UseGuards(JwtAuthGuard)
@Controller(Routes.Areas.Controller)
export class AreaController {
  constructor(private readonly areaService: AreaService) {}

  @Get(Routes.Areas.GetAll)
  public async getAll(@Res() response: Response, @TenantPk() pk: string): Promise<any> {
    const result = await this.areaService.getAll(pk);
    const jsonResponse = new JsonResponse({
      data: result,
      message: 'Areas retrieved successfully',
    });
    response.status(HttpStatus.OK).send(jsonResponse);
    return jsonResponse;
  }

  @Post(Routes.Areas.Create)
  public async create(
    @Res() response: Response,
    @TenantPk() pk: string,
    @Body() body: { nombreArea: string },
  ): Promise<any> {
    const result = await this.areaService.create(pk, body.nombreArea);
    const jsonResponse = new JsonResponse({
      data: result,
      message: 'Area created successfully',
    });
    response.status(HttpStatus.CREATED).send(jsonResponse);
    return jsonResponse;
  }
}
