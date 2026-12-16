import { BadRequestException, Controller, Get, Header, Param, Query, StreamableFile } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ClientMeta, ClientMetaData, ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { toCsv } from '../common/utils/csv';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { REPORT_TYPES, ReportExportQueryDto, ReportQueryDto } from './reports.dto';
import { ReportsService } from './reports.service';

const assertType = (t: string) => { if (!(REPORT_TYPES as readonly string[]).includes(t)) throw new BadRequestException(`Unknown report "${t}". Use one of: ${REPORT_TYPES.join(', ')}`); };

@ApiTags('Reports')
@ApiCookieAuth()
@Permissions('reports:read')
@Controller('admin/reports')
export class ReportsController {
  constructor(private svc: ReportsService, private logs: ActivityLogsService) {}

  @Get(':type') report(@Param('type') type: string, @CurrentUser() u: AuthUser, @ClinicId() c: string, @Query() q: ReportQueryDto) { assertType(type); return this.svc.build(type, u, c, q); }

  /** CSV of any table of the report – generated from exactly the same data as the on-screen report. */
  @Get(':type/export') @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Cache-Control', 'no-store')
  async export(@Param('type') type: string, @CurrentUser() u: AuthUser, @ClinicId() c: string, @Query() q: ReportExportQueryDto, @ClientMeta() m: ClientMetaData) {
    assertType(type);
    const r = await this.svc.build(type, u, c, q);
    const key = q.table ?? 'main';
    const table = r.tables[key];
    if (!table) throw new BadRequestException(`Unknown table "${key}". Available: ${Object.keys(r.tables).join(', ')}`);
    await this.logs.log({ clinicId: c, userId: u.userId, userName: u.name, action: 'report.exported', module: 'reports', summary: `Exported ${type}${key === 'main' ? '' : ` (${key})`} report ${r.range.from} to ${r.range.to}`, changes: { type, table: key, from: r.range.from, to: r.range.to }, ip: m.ip });
    const file = `${type}${key === 'main' ? '' : `-${key}`}-${r.range.from}_to_${r.range.to}.csv`;
    return new StreamableFile(toCsv(table.columns.map((x) => x.label), table.rows.map((row) => table.columns.map((x) => row[x.key]))), { disposition: `attachment; filename="${file}"` });
  }
}
