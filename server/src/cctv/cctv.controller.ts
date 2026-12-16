import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Put, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { ClientMeta, ClientMetaData, ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { toCsv, fmtIst } from '../common/utils/csv';
import { CctvService } from './cctv.service';
import { StreamService } from './stream.service';
import { CreateCameraDto, LogsQueryDto, SetAccessDto, UpdateCameraDto } from './dto/cctv.dto';

@ApiTags('CCTV')
@ApiCookieAuth()
@Controller('admin/cctv')
export class CctvController {
  constructor(private svc: CctvService, private stream: StreamService) {}

  @Permissions('cctv:view') @Get('cameras') list(@CurrentUser() u: AuthUser, @ClinicId() c: string, @ClientMeta() m: ClientMetaData) { return this.svc.list(u, c, m.ip); }
  @Permissions('cctv:manage') @Get('providers') providers() { return this.svc.providersList(); }
  @Permissions('cctv:view') @Get('cameras/:id') get(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string) { return this.svc.get(u, c, id); }

  @Permissions('cctv:manage') @Post('cameras') create(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Body() dto: CreateCameraDto, @ClientMeta() m: ClientMetaData) { return this.svc.create(u, c, dto, m.ip); }
  @Permissions('cctv:manage') @Patch('cameras/:id') update(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Body() dto: UpdateCameraDto, @ClientMeta() m: ClientMetaData) { return this.svc.update(u, c, id, dto, m.ip); }
  @Permissions('cctv:manage') @Delete('cameras/:id') @HttpCode(200)
  async remove(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @ClientMeta() m: ClientMetaData) { await this.svc.remove(u, c, id, m.ip); return { deleted: true }; }
  @Permissions('cctv:manage') @Put('cameras/:id/access') setAccess(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Body() dto: SetAccessDto, @ClientMeta() m: ClientMetaData) { return this.svc.setAccess(u, c, id, dto.userIds, m.ip); }
  @Permissions('cctv:manage') @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('cameras/:id/test') @HttpCode(200)
  test(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @ClientMeta() m: ClientMetaData) { return this.svc.test(u, c, id, m.ip); }

  // Short-lived sessions
  @Permissions('cctv:view') @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Post('cameras/:id/sessions')
  open(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @ClientMeta() m: ClientMetaData) { return this.svc.openSession(u, c, id, m.ip); }
  @Permissions('cctv:view') @Post('sessions/:id/heartbeat') @HttpCode(200) heartbeat(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string) { return this.svc.heartbeat(u, c, id); }
  @Permissions('cctv:view') @Post('sessions/:id/close') @HttpCode(200) close(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @ClientMeta() m: ClientMetaData) { return this.svc.closeSession(u, c, id, m.ip); }

  // Playback proxy: needs the user's cookie session AND the matching short-lived token.
  @Permissions('cctv:view') @Get('stream/:token/manifest.m3u8') @Header('Cache-Control', 'no-store')
  async manifest(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('token') token: string, @Res({ passthrough: true }) res: Response) {
    const { provider, ref } = await this.svc.authorizeToken(u, c, token);
    const p = await this.stream.manifest(provider, ref);
    res.setHeader('Content-Type', p.contentType);
    return new StreamableFile(p.body);
  }
  @Permissions('cctv:view') @Get('stream/:token/seg/:path') @Header('Cache-Control', 'no-store')
  async segment(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('token') token: string, @Param('path') path: string, @Res({ passthrough: true }) res: Response) {
    await this.svc.authorizeToken(u, c, token);
    const p = await this.stream.segment(path);
    res.setHeader('Content-Type', p.contentType);
    return new StreamableFile(p.body);
  }

  // Access log
  @Permissions('cctv:logs') @Get('logs') logs(@ClinicId() c: string, @Query() q: LogsQueryDto) { return this.svc.logs(c, q); }
  @Permissions('cctv:logs') @Get('logs/export') @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="cctv-access-log.csv"') @Header('Cache-Control', 'no-store')
  async exportLogs(@ClinicId() c: string, @Query() q: LogsQueryDto) {
    const rows = await this.svc.exportLogs(c, q);
    return new StreamableFile(toCsv(['Time', 'User', 'Camera', 'Action', 'Success', 'Detail', 'IP'], rows.map((l) => [fmtIst(l.createdAt, 'datetime'), l.user?.name ?? '', l.camera?.cameraName ?? '', l.action, l.success ? 'yes' : 'no', l.detail ?? '', l.ip ?? ''])));
  }
}
