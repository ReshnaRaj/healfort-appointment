import { Module } from '@nestjs/common';
import { AppointmentsModule } from '../appointments/appointments.module';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';

@Module({ imports: [AppointmentsModule], controllers: [PublicController], providers: [PublicService] })
export class PublicModule {}
