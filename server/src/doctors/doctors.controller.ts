import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { ClientMeta, ClientMetaData, ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { PaginationQueryDto } from '../common/utils/pagination';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { DoctorsService } from './doctors.service';
import { CreateDoctorDto, DoctorQueryDto, LeaveDto, SetScheduleDto, UpdateDoctorDto, UpdateLeaveDto } from './dto/doctor.dto';

class DoctorAppointmentsQuery extends PaginationQueryDto {
  @IsOptional() @IsString() status?: string;
  @IsOptional() @IsString() scope?: 'upcoming' | 'past';
}

@ApiTags('Doctors')
@ApiCookieAuth()
@Controller('admin/doctors')
export class DoctorsController {
  constructor(private svc: DoctorsService, private logs: ActivityLogsService) {}

  private log(u: AuthUser, c: string, m: ClientMetaData, action: string, entityId: string, summary: string, changes?: Record<string, unknown>) {
    return this.logs.log({ clinicId: c, userId: u.userId, userName: u.name, action, module: 'doctors', entityId, summary, changes, ip: m.ip });
  }

  @Permissions('doctors:read') @Get() list(@ClinicId() c: string, @Query() q: DoctorQueryDto) { return this.svc.list(c, q); }
  @Permissions('doctors:read') @Get(':id') get(@ClinicId() c: string, @Param('id') id: string) { return this.svc.get(c, id); }

  @Permissions('doctors:write') @Post()
  async create(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Body() dto: CreateDoctorDto, @ClientMeta() m: ClientMetaData) {
    const d = await this.svc.create(c, dto);
    await this.log(u, c, m, 'doctor.created', d.id, `Doctor ${d.name} added`);
    return d;
  }

  @Permissions('doctors:write') @Patch(':id')
  async update(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateDoctorDto, @ClientMeta() m: ClientMetaData) {
    const d = await this.svc.update(c, id, dto);
    await this.log(u, c, m, 'doctor.updated', id, `Doctor ${d.name} updated`, { fields: Object.keys(dto) });
    return d;
  }

  @Permissions('doctors:write') @Delete(':id') @HttpCode(200)
  async remove(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @ClientMeta() m: ClientMetaData) {
    await this.svc.remove(c, id);
    await this.log(u, c, m, 'doctor.deleted', id, 'Doctor removed');
    return { deleted: true };
  }

  @Permissions('appointments:read') @Get(':id/appointments')
  appointments(@ClinicId() c: string, @Param('id') id: string, @Query() q: DoctorAppointmentsQuery) { return this.svc.appointments(c, id, q); }

  // schedules
  @Permissions('doctors:read') @Get(':id/schedules') schedules(@ClinicId() c: string, @Param('id') id: string) { return this.svc.getSchedules(c, id); }
  @Permissions('doctors:read') @Get(':id/schedule')
  async schedule(@ClinicId() c: string, @Param('id') id: string) {
    const [sessions, leaves] = await Promise.all([this.svc.getSchedules(c, id), this.svc.getLeaves(c, id)]);
    return { sessions, leaves };
  }

  @Permissions('doctors:schedule') @Post(':id/schedules')
  async addSchedules(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: SetScheduleDto, @ClientMeta() m: ClientMetaData) {
    const r = await this.svc.addSchedules(c, id, dto.sessions);
    await this.log(u, c, m, 'doctor.schedule_updated', id, 'Doctor schedule sessions added', { sessions: dto.sessions.length });
    return r;
  }

  @Permissions('doctors:schedule') @Patch(':id/schedules')
  async setSchedules(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: SetScheduleDto, @ClientMeta() m: ClientMetaData) {
    const r = await this.svc.setSchedules(c, id, dto.sessions);
    await this.log(u, c, m, 'doctor.schedule_updated', id, 'Doctor weekly schedule replaced', { sessions: dto.sessions.length });
    return r;
  }

  // leaves
  @Permissions('doctors:read') @Get(':id/leaves') leaves(@ClinicId() c: string, @Param('id') id: string) { return this.svc.getLeaves(c, id); }

  @Permissions('doctors:schedule') @Post(':id/leaves')
  async addLeave(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: LeaveDto, @ClientMeta() m: ClientMetaData) {
    const r = await this.svc.addLeave(c, id, dto);
    await this.log(u, c, m, 'doctor.leave_added', id, `Leave ${dto.startDate} → ${dto.endDate}`, { affectedAppointments: r.affectedAppointments });
    return r;
  }

  @Permissions('doctors:schedule') @Patch(':id/leaves/:leaveId')
  async updateLeave(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Param('leaveId') leaveId: string, @Body() dto: UpdateLeaveDto, @ClientMeta() m: ClientMetaData) {
    const r = await this.svc.updateLeave(c, id, leaveId, dto);
    await this.log(u, c, m, 'doctor.leave_updated', id, `Leave updated ${dto.startDate} → ${dto.endDate}`, { affectedAppointments: r.affectedAppointments });
    return r;
  }

  @Permissions('doctors:schedule') @Delete(':id/leaves/:leaveId') @HttpCode(200)
  async removeLeave(@ClinicId() c: string, @CurrentUser() u: AuthUser, @Param('id') id: string, @Param('leaveId') leaveId: string, @ClientMeta() m: ClientMetaData) {
    await this.svc.removeLeave(c, id, leaveId);
    await this.log(u, c, m, 'doctor.leave_deleted', id, 'Leave removed');
    return { deleted: true };
  }
}
