import { Controller, Get, Header, Query, StreamableFile } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ClientMeta, ClientMetaData, ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { fmtIst, toCsv } from '../common/utils/csv';
import { ActivityLogsService } from './activity-logs.service';
import { ActivityLogQueryDto } from './dto/query.dto';

/** Read-only by design: there is no endpoint that edits or deletes audit entries. */
@ApiTags('Activity logs')
@ApiCookieAuth()
@Permissions('activity_logs:read')
@Controller('admin/activity-logs')
export class ActivityLogsController {
  constructor(private svc: ActivityLogsService) {}
  @Get() list(@ClinicId() clinicId: string, @Query() q: ActivityLogQueryDto) { return this.svc.list(clinicId, q); }
  @Get('modules') modules(@ClinicId() clinicId: string) { return this.svc.modules(clinicId); }

  @Get('export') @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="activity-log.csv"') @Header('Cache-Control', 'no-store')
  async export(@ClinicId() clinicId: string, @CurrentUser() u: AuthUser, @Query() q: ActivityLogQueryDto, @ClientMeta() m: ClientMetaData) {
    const rows = await this.svc.exportRows(clinicId, q);
    await this.svc.log({ clinicId, userId: u.userId, userName: u.name, action: 'activity_log.exported', module: 'activity-logs', summary: `Exported ${rows.length} activity log entr${rows.length === 1 ? 'y' : 'ies'} to CSV`, ip: m.ip });
    return new StreamableFile(toCsv(['Time', 'User', 'Module', 'Action', 'Summary', 'Record', 'IP'], rows.map((r) => [fmtIst(r.createdAt, 'datetime'), r.userName ?? 'System', r.module, r.action, r.summary ?? '', r.entityId ?? '', r.ip ?? ''])));
  }
}
