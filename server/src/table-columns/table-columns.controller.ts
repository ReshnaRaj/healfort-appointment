import { Body, Controller, Delete, Get, HttpCode, Param, Put } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { SetColumnLabelsDto } from './dto/table-columns.dto';
import { TableColumnsService } from './table-columns.service';

@ApiTags('Table column names')
@ApiCookieAuth()
@Controller('admin/table-columns')
export class TableColumnsController {
  constructor(private svc: TableColumnsService, private logs: ActivityLogsService) {}

  /** Every signed-in user needs the names to render the tables, so reading needs no extra permission. */
  @Get() list(@ClinicId() clinicId: string) { return this.svc.list(clinicId); }

  @Permissions('settings:write') @Put(':tableKey')
  async set(@ClinicId() clinicId: string, @CurrentUser() u: AuthUser, @Param('tableKey') tableKey: string, @Body() dto: SetColumnLabelsDto) {
    const r = await this.svc.set(clinicId, tableKey, dto.labels);
    await this.logs.log({ clinicId, userId: u.userId, userName: u.name, action: 'table_columns.updated', module: 'settings', entityId: tableKey, summary: `Column names changed for "${tableKey}"`, changes: { fields: [...r.saved, ...r.reset] } });
    return r;
  }

  @Permissions('settings:write') @Delete(':tableKey') @HttpCode(200)
  async reset(@ClinicId() clinicId: string, @CurrentUser() u: AuthUser, @Param('tableKey') tableKey: string) {
    const r = await this.svc.resetTable(clinicId, tableKey);
    await this.logs.log({ clinicId, userId: u.userId, userName: u.name, action: 'table_columns.reset', module: 'settings', entityId: tableKey, summary: `Column names reset to defaults for "${tableKey}"` });
    return r;
  }
}
