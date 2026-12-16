import { Module } from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import { AppointmentsController } from './appointments.controller';
import { BookingService } from './booking.service';
import { SlotsService } from './slots.service';

@Module({ providers: [AppointmentsService, BookingService, SlotsService], controllers: [AppointmentsController], exports: [BookingService, SlotsService, AppointmentsService] })
export class AppointmentsModule {}
