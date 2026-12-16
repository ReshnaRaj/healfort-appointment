import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ClientMeta, ClientMetaData, ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { ServicesService } from './services.service';
import { CreateServiceDto, ServiceQueryDto, UpdateServiceDto } from './dto/service.dto';

@ApiTags('Services')
@ApiCookieAuth()
@Controller('admin/services')
export class ServicesController {
  constructor(private svc: ServicesService, private logs: ActivityLogsService) {}
  private log(u: AuthUser, c: string, m: ClientMetaData, action: string, id: string, summary: string, changes?: Record<string, unknown>) {
    return this.logs.log({ clinicId: c, userId: u.userId, userName: u.name, action, module: 'services', entityId: id, summary, changes, ip: m.ip });
  }
  @Permissions('services:read') @Get() list(@ClinicId() c: string, @Query() q: ServiceQueryDto) { return this.svc.list(c, q); }
  @Permissions('services:read') @Get(':id') get(@ClinicId() c: string, @Param('id') id: string) { return this.svc.get(c, id); }

  @Permissions('services:write') @Post()
  async create(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Body() dto: CreateServiceDto, @ClientMeta() m: ClientMetaData) {
    const s = await this.svc.create(c, dto); await this.log(u, c, m, 'service.created', s.id, `Service ${s.name} created`); return s;
  }
  @Permissions('services:write') @Patch(':id')
  async update(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateServiceDto, @ClientMeta() m: ClientMetaData) {
    const s = await this.svc.update(c, id, dto); await this.log(u, c, m, 'service.updated', id, `Service ${s.name} updated`, { fields: Object.keys(dto) }); return s;
  }
  @Permissions('services:write') @Delete(':id') @HttpCode(200)
  async remove(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @ClientMeta() m: ClientMetaData) {
    await this.svc.remove(c, id); await this.log(u, c, m, 'service.deleted', id, 'Service deleted'); return { deleted: true };
  }
}
