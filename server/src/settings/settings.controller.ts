import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ClientMeta, ClientMetaData, ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { SettingsService } from './settings.service';
import { UpdateSettingsDto } from './settings.dto';

@ApiTags('Settings')
@ApiCookieAuth()
@Controller('admin/settings')
export class SettingsController {
  constructor(private svc: SettingsService, private logs: ActivityLogsService) {}
  @Permissions('settings:read') @Get() get(@ClinicId() c: string) { return this.svc.get(c); }

  @Permissions('settings:write') @Patch()
  async update(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Body() dto: UpdateSettingsDto, @ClientMeta() m: ClientMetaData) {
    const s = await this.svc.update(c, dto);
    await this.logs.log({ clinicId: c, userId: u.userId, userName: u.name, action: 'settings.updated', module: 'settings', summary: 'Clinic settings updated', changes: { fields: Object.keys(dto) }, ip: m.ip });
    return s;
  }
}
