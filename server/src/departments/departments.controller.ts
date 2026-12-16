import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ClientMeta, ClientMetaData, ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { DepartmentsService } from './departments.service';
import { CreateDepartmentDto, DepartmentQueryDto, UpdateDepartmentDto } from './dto/department.dto';

@ApiTags('Departments')
@ApiCookieAuth()
@Controller('admin/departments')
export class DepartmentsController {
  constructor(private svc: DepartmentsService, private logs: ActivityLogsService) {}
  private log(u: AuthUser, c: string, m: ClientMetaData, action: string, id: string, summary: string, changes?: Record<string, unknown>) {
    return this.logs.log({ clinicId: c, userId: u.userId, userName: u.name, action, module: 'departments', entityId: id, summary, changes, ip: m.ip });
  }

  @Permissions('departments:read') @Get() list(@ClinicId() c: string, @Query() q: DepartmentQueryDto) { return this.svc.list(c, q); }
  @Permissions('departments:read') @Get(':id') get(@ClinicId() c: string, @Param('id') id: string) { return this.svc.get(c, id); }

  @Permissions('departments:write') @Post()
  async create(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Body() dto: CreateDepartmentDto, @ClientMeta() m: ClientMetaData) {
    const d = await this.svc.create(c, dto); await this.log(u, c, m, 'department.created', d.id, `Department ${d.name} created`); return d;
  }
  @Permissions('departments:write') @Patch(':id')
  async update(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateDepartmentDto, @ClientMeta() m: ClientMetaData) {
    const d = await this.svc.update(c, id, dto); await this.log(u, c, m, 'department.updated', id, `Department ${d.name} updated`, { fields: Object.keys(dto) }); return d;
  }
  @Permissions('departments:write') @Delete(':id') @HttpCode(200)
  async remove(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @ClientMeta() m: ClientMetaData) {
    await this.svc.remove(c, id); await this.log(u, c, m, 'department.deleted', id, 'Department deleted'); return { deleted: true };
  }
}
