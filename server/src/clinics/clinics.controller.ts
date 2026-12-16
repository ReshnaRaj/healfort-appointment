import { BadRequestException, Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { ClinicsService } from './clinics.service';
import { CreateClinicDto, UpdateClinicDto } from './dto/clinic.dto';

@ApiTags('Clinics (super admin)')
@ApiCookieAuth()
@Permissions('clinics:manage')
@Controller('admin/clinics')
export class ClinicsController {
  constructor(private svc: ClinicsService, private logs: ActivityLogsService) {}
  @Get() list() { return this.svc.list(); }
  @Get(':id') get(@Param('id') id: string) { return this.svc.get(id); }

  @Post() async create(@Body() dto: CreateClinicDto, @CurrentUser() u: AuthUser) {
    const c = await this.svc.create(dto);
    await this.logs.log({ clinicId: c.id, userId: u.userId, userName: u.name, action: 'clinic.created', module: 'clinics', entityId: c.id, summary: `Clinic "${c.name}" created` });
    return c;
  }
  @Patch(':id') async update(@Param('id') id: string, @Body() dto: UpdateClinicDto, @CurrentUser() u: AuthUser) {
    // Deactivating your own clinic would block every login there, including yours.
    if (dto.isActive === false && id === u.clinicId) throw new BadRequestException('You cannot deactivate your own clinic');
    const c = await this.svc.update(id, dto);
    await this.logs.log({ clinicId: c.id, userId: u.userId, userName: u.name, action: 'clinic.updated', module: 'clinics', entityId: c.id, changes: { fields: Object.keys(dto) } });
    return c;
  }
}
