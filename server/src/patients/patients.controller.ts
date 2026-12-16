import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ClientMeta, ClientMetaData, ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { PaginationQueryDto } from '../common/utils/pagination';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { PatientsService } from './patients.service';
import { CreateNoteDto, CreatePatientDto, CreateVisitDto, PatientQueryDto, UpdateMedicalDto, UpdatePatientDto } from './dto/patient.dto';

@ApiTags('Patients')
@ApiCookieAuth()
@Controller('admin/patients')
export class PatientsController {
  constructor(private svc: PatientsService, private logs: ActivityLogsService) {}

  private log(u: AuthUser, c: string, m: ClientMetaData, action: string, entityId: string, summary: string, changes?: Record<string, unknown>) {
    return this.logs.log({ clinicId: c, userId: u.userId, userName: u.name, action, module: 'patients', entityId, summary, changes, ip: m.ip });
  }

  @Permissions('patients:read') @Get() list(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Query() q: PatientQueryDto) { return this.svc.list(u, c, q); }

  @Permissions('patients:read') @Get(':id')
  async get(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @ClientMeta() m: ClientMetaData) {
    const r = await this.svc.get(u, c, id);
    // Audit trail for every disclosure of sensitive (medical) data.
    if (r.disclosedMedical) await this.log(u, c, m, 'patient.medical_viewed', id, 'Medical details viewed');
    return r.patient;
  }

  @Permissions('patients:write') @Post()
  async create(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Body() dto: CreatePatientDto, @ClientMeta() m: ClientMetaData) {
    const p = await this.svc.create(u, c, dto);
    await this.log(u, c, m, 'patient.created', p.id, `Patient ${p.patientCode} registered`);
    return p;
  }

  @Permissions('patients:write') @Patch(':id')
  async update(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Body() dto: UpdatePatientDto, @ClientMeta() m: ClientMetaData) {
    const p = await this.svc.update(u, c, id, dto);
    await this.log(u, c, m, 'patient.updated', id, `Patient ${p.patientCode} updated`, { fields: Object.keys(dto) });
    return p;
  }

  @Permissions('patients:medical') @Patch(':id/medical')
  async medical(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Body() dto: UpdateMedicalDto, @ClientMeta() m: ClientMetaData) {
    const r = await this.svc.updateMedical(u, c, id, dto);
    await this.log(u, c, m, 'patient.medical_updated', id, 'Medical details updated');
    return r;
  }

  @Permissions('patients:write') @Delete(':id') @HttpCode(200)
  async deactivate(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @ClientMeta() m: ClientMetaData) {
    await this.svc.deactivate(u, c, id);
    await this.log(u, c, m, 'patient.deactivated', id, 'Patient record deactivated');
    return { deactivated: true };
  }

  @Permissions('appointments:read') @Get(':id/appointments')
  appointments(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Query() q: PaginationQueryDto) { return this.svc.appointments(u, c, id, q); }

  @Permissions('patients:read') @Get(':id/visits')
  async visits(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Query() q: PaginationQueryDto, @ClientMeta() m: ClientMetaData) {
    const r = await this.svc.visits(u, c, id, q);
    if (r.disclosedMedical) await this.log(u, c, m, 'patient.visits_viewed', id, 'Visit history with consultation notes viewed');
    return { items: r.items, meta: r.meta };
  }

  @Permissions('visits:write') @Post(':id/visits')
  async addVisit(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Body() dto: CreateVisitDto, @ClientMeta() m: ClientMetaData) {
    const v = await this.svc.addVisit(u, c, id, dto);
    await this.log(u, c, m, 'patient.visit_added', id, 'Visit record added', { visitId: v.id });
    return v;
  }

  @Permissions('patients:notes') @Get(':id/notes')
  async notes(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @ClientMeta() m: ClientMetaData) {
    const n = await this.svc.notes(u, c, id);
    await this.log(u, c, m, 'patient.notes_viewed', id, 'Internal notes viewed');
    return n;
  }

  @Permissions('patients:notes') @Post(':id/notes')
  async addNote(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Param('id') id: string, @Body() dto: CreateNoteDto, @ClientMeta() m: ClientMetaData) {
    const n = await this.svc.addNote(u, c, id, dto);
    await this.log(u, c, m, 'patient.note_added', id, 'Internal note added');
    return n;
  }
}
