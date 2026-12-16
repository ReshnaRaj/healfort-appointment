import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ClientMeta, ClientMetaData, ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { UsersService } from './users.service';
import { CreateUserDto, SetOverridesDto, UpdateUserDto, UserQueryDto } from './dto/user.dto';

@ApiTags('Users')
@ApiCookieAuth()
@Controller('admin/users')
export class UsersController {
  constructor(private svc: UsersService, private logs: ActivityLogsService) {}

  @Permissions('users:read') @Get() list(@ClinicId() c: string, @Query() q: UserQueryDto) { return this.svc.list(c, q); }
  @Permissions('users:read') @Get(':id') get(@ClinicId() c: string, @Param('id') id: string) { return this.svc.get(c, id); }

  @Permissions('users:write') @Post()
  async create(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Body() dto: CreateUserDto, @ClientMeta() m: ClientMetaData) {
    const r = await this.svc.create(u, c, dto);
    await this.logs.log({ clinicId: c, userId: u.userId, userName: u.name, action: 'user.created', module: 'users', entityId: r.id, summary: `User ${r.email} (${r.role}) created`, ip: m.ip });
    return r;
  }

  @Permissions('users:write') @Patch(':id')
  async update(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateUserDto, @ClientMeta() m: ClientMetaData) {
    const r = await this.svc.update(u, c, id, dto);
    await this.logs.log({ clinicId: c, userId: u.userId, userName: u.name, action: 'user.updated', module: 'users', entityId: id, changes: { fields: Object.keys(dto), role: dto.role, isActive: dto.isActive }, ip: m.ip });
    return r;
  }

  @Permissions('users:write') @Delete(':id') @HttpCode(200)
  async remove(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @ClientMeta() m: ClientMetaData) {
    await this.svc.remove(u, c, id);
    await this.logs.log({ clinicId: c, userId: u.userId, userName: u.name, action: 'user.deleted', module: 'users', entityId: id, ip: m.ip });
    return { deleted: true };
  }

  @Permissions('users:write') @Put(':id/permissions')
  async setOverrides(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: SetOverridesDto, @ClientMeta() m: ClientMetaData) {
    if (u.role !== 'SUPER_ADMIN') throw new ForbiddenException('Only a Super Admin can change individual permissions');
    const r = await this.svc.setOverrides(c, id, dto);
    await this.logs.log({ clinicId: c, userId: u.userId, userName: u.name, action: 'user.permissions_changed', module: 'users', entityId: id, changes: { overrides: dto.overrides.length }, ip: m.ip });
    return r;
  }
}
