import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { ClinicId, CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/interfaces';
import { DashboardQueryDto } from './dashboard.dto';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@ApiCookieAuth()
@Permissions('dashboard:read')
@Controller('admin/dashboard')
export class DashboardController {
  constructor(private svc: DashboardService) {}

  @Get('summary') summary(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Query() q: DashboardQueryDto) { return this.svc.summary(u, c, q); }
  @Get('appointments') appointments(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Query() q: DashboardQueryDto) { return this.svc.appointments(u, c, q); }
  @Get('appointment-statistics') statistics(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Query() q: DashboardQueryDto) { return this.svc.statistics(u, c, q); }
  @Get('doctor-availability') availability(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Query() q: DashboardQueryDto) { return this.svc.doctorAvailability(u, c, q); }

  @Permissions('reports:read') @Get('revenue') revenue(@CurrentUser() u: AuthUser, @ClinicId() c: string, @Query() q: DashboardQueryDto) { return this.svc.revenue(u, c, q); }
  @Permissions('activity_logs:read') @Get('recent-activities') recent(@ClinicId() c: string) { return this.svc.recentActivities(c); }
}
