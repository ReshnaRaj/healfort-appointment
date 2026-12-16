import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ClientMeta, ClientMetaData, ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { toCsv } from '../common/utils/csv';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { AppointmentsService } from './appointments.service';
import { AppointmentQueryDto, CalendarQueryDto, CreateAppointmentDto, PaymentDto, RescheduleDto, SlotsQueryDto, StatusDto, UpdateAppointmentDto } from './dto/appointment.dto';

const STATUS_ACTION: Record<string, string> = { CONFIRMED: 'confirmed', CANCELLED: 'cancelled', CHECKED_IN: 'checked_in', IN_CONSULTATION: 'consultation_started', COMPLETED: 'completed', NO_SHOW: 'no_show' };

@ApiTags('Appointments')
@ApiCookieAuth()
@Controller('admin/appointments')
export class AppointmentsController {
  constructor(private svc: AppointmentsService, private logs: ActivityLogsService) {}

  private log(u: AuthUser, c: string, m: ClientMetaData, action: string, id: string, summary: string, changes?: Record<string, unknown>) {
    return this.logs.log({ clinicId: c, userId: u.userId, userName: u.name, action, module: 'appointments', entityId: id, summary, changes, ip: m.ip });
  }

  @Permissions('appointments:read') @Get() list(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Query() q: AppointmentQueryDto) { return this.svc.list(u, c, q); }

  @Permissions('appointments:read') @Get('export') @Header('Content-Type', 'text/csv; charset=utf-8') @Header('Content-Disposition', 'attachment; filename="appointments.csv"') @Header('Cache-Control', 'no-store')
  async export(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Query() q: AppointmentQueryDto, @ClientMeta() m: ClientMetaData) {
    const rows = await this.svc.exportCsv(u, c, q);
    await this.log(u, c, m, 'appointment.exported', 'export', `Exported ${rows.length} appointment(s) to CSV`);
    return new StreamableFile(toCsv(['Appointment ID', 'Patient', 'Phone', 'Doctor', 'Department', 'Date', 'Time', 'Type', 'Source', 'Status', 'Created'], rows));
  }

  @Permissions('appointments:read') @Get('calendar') calendar(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Query() q: CalendarQueryDto) { return this.svc.calendar(u, c, q); }
  @Permissions('appointments:read') @Get('slots') slots(@ClinicId() c: string, @Query() q: SlotsQueryDto) { return this.svc.slotsFor(c, q.doctorId, q.date, q.excludeAppointmentId); }
  @Permissions('appointments:read') @Get(':id') get(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string) { return this.svc.get(u, c, id); }

  @Permissions('appointments:write') @Post()
  async create(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Body() dto: CreateAppointmentDto, @ClientMeta() m: ClientMetaData) {
    const a = await this.svc.create(u, c, dto);
    await this.log(u, c, m, 'appointment.created', a.id, `Appointment ${a.code} created`, { doctorId: a.doctor.id, status: a.status });
    return a;
  }

  @Permissions('appointments:write') @Patch(':id')
  async update(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Body() dto: UpdateAppointmentDto, @ClientMeta() m: ClientMetaData) {
    const a = await this.svc.update(u, c, id, dto);
    await this.log(u, c, m, 'appointment.updated', id, `Appointment ${a.code} updated`, { fields: Object.keys(dto) });
    return a;
  }

  @Permissions('appointments:status') @Patch(':id/status')
  async status(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Body() dto: StatusDto, @ClientMeta() m: ClientMetaData) {
    const a = await this.svc.setStatus(u, c, id, dto);
    await this.log(u, c, m, `appointment.${STATUS_ACTION[dto.status]}`, id, `Appointment ${a.code} → ${dto.status}`, { status: dto.status });
    return a;
  }

  @Permissions('appointments:write') @Patch(':id/reschedule')
  async reschedule(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Body() dto: RescheduleDto, @ClientMeta() m: ClientMetaData) {
    const a = await this.svc.reschedule(u, c, id, dto);
    await this.log(u, c, m, 'appointment.rescheduled', id, `Appointment ${a.code} rescheduled`, { startsAt: a.startsAt.toISOString(), doctorId: a.doctor.id });
    return a;
  }

  @Permissions('appointments:delete') @Delete(':id') @HttpCode(200)
  async remove(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @ClientMeta() m: ClientMetaData) {
    const r = await this.svc.remove(c, id);
    await this.log(u, c, m, 'appointment.deleted', id, `Appointment ${r.code} deleted`);
    return { deleted: true };
  }

  @Permissions('appointments:write') @Post(':id/payments')
  async pay(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Body() dto: PaymentDto, @ClientMeta() m: ClientMetaData) {
    const p = await this.svc.addPayment(u, c, id, dto);
    await this.log(u, c, m, 'payment.recorded', id, `Payment of ₹${dto.amount} recorded`, { method: dto.method ?? 'CASH' });
    return p;
  }

  @Permissions('appointments:delete') @Post(':id/payments/:paymentId/refund') @HttpCode(200)
  async refund(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Param('paymentId') pid: string, @ClientMeta() m: ClientMetaData) {
    await this.svc.refundPayment(u, c, id, pid);
    await this.log(u, c, m, 'payment.refunded', id, 'Payment marked refunded');
    return { refunded: true };
  }
}
