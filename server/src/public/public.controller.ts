import { Body, Controller, Get, Header, Headers, HttpCode, Ip, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators';
import { PublicService } from './public.service';
import { PublicBookingDto, PublicSlotsQuery } from './public.dto';

/** Unauthenticated endpoints used by the public website. Expose no patient or staff data. */
@ApiTags('Public')
@Public()
@Controller('public')
export class PublicController {
  constructor(private svc: PublicService) {}

  @Get('clinic') async clinic(@Headers('x-clinic-slug') slug?: string) { const c = await this.svc.clinic(slug); return this.svc.clinicInfo(c.id); }

  // Content endpoints may be cached briefly; drafts never appear here.
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60') @Get('departments')
  async departments(@Headers('x-clinic-slug') slug?: string) { return this.svc.departments((await this.svc.clinic(slug)).id); }
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60') @Get('services')
  async services(@Headers('x-clinic-slug') slug?: string, @Query('department') department?: string) { return this.svc.services((await this.svc.clinic(slug)).id, department?.slice(0, 160)); }
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60') @Get('pages/:key')
  async page(@Param('key') key: string, @Headers('x-clinic-slug') slug?: string) { return this.svc.page((await this.svc.clinic(slug)).id, key.slice(0, 60)); }
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60') @Get('testimonials')
  async testimonials(@Headers('x-clinic-slug') slug?: string) { return this.svc.testimonials((await this.svc.clinic(slug)).id); }
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60') @Get('gallery')
  async gallery(@Headers('x-clinic-slug') slug?: string) { return this.svc.gallery((await this.svc.clinic(slug)).id); }
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60') @Get('blog')
  async blog(@Headers('x-clinic-slug') slug?: string) { return this.svc.blog((await this.svc.clinic(slug)).id); }
  @Header('Cache-Control', 'public, max-age=30, stale-while-revalidate=60') @Get('blog/:slug')
  async blogPost(@Param('slug') post: string, @Headers('x-clinic-slug') slug?: string) { return this.svc.blogPost((await this.svc.clinic(slug)).id, post.slice(0, 200)); }

  @Get('doctors') async doctors(@Headers('x-clinic-slug') slug?: string, @Query('department') department?: string) {
    return this.svc.doctors((await this.svc.clinic(slug)).id, department?.slice(0, 160));
  }

  @Get('doctors/:slug') async doctor(@Param('slug') slug: string, @Headers('x-clinic-slug') cs?: string) {
    const list = await this.svc.doctors((await this.svc.clinic(cs)).id);
    const d = list.find((x) => x.slug === slug);
    if (!d) throw new NotFoundException('Doctor not found');
    return d;
  }

  @Throttle({ default: { limit: 60, ttl: 60_000 } }) @Get('appointments/available-slots')
  async slots(@Query() q: PublicSlotsQuery, @Headers('x-clinic-slug') slug?: string) { return this.svc.availableSlots((await this.svc.clinic(slug)).id, q.doctorSlug, q.date); }

  @Throttle({ default: { limit: 8, ttl: 60_000 } }) @HttpCode(201) @Post('appointments')
  async book(@Body() dto: PublicBookingDto, @Ip() ip: string, @Headers('x-clinic-slug') slug?: string) { return this.svc.book((await this.svc.clinic(slug)).id, dto, ip); }
}
