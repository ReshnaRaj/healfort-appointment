import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../database/prisma.service';
import { ActivityLogsService } from '../activity-logs/activity-logs.service';
import { BookingService } from '../appointments/booking.service';
import { SlotsService } from '../appointments/slots.service';
import { normalizePhone } from '../common/utils/phone';
import { localToUtc, utcToLocal } from '../common/utils/tz';
import { PublicBookingDto } from './public.dto';

const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

@Injectable()
export class PublicService {
  constructor(private prisma: PrismaService, private config: ConfigService, private booking: BookingService, private slots: SlotsService, private logs: ActivityLogsService) {}

  /** The public site belongs to one clinic per deployment: header → env default. Never trusts a client clinicId. */
  async clinic(slugHeader?: string) {
    const slug = (slugHeader && /^[a-z0-9-]{2,80}$/.test(slugHeader) ? slugHeader : undefined) ?? this.config.get<string>('PUBLIC_CLINIC_SLUG') ?? 'healfort-demo';
    const c = await this.prisma.clinic.findFirst({ where: { slug, isActive: true, deletedAt: null }, select: { id: true, name: true, slug: true } });
    if (!c) throw new NotFoundException('Clinic not found');
    return c;
  }

  /** Public-safe branding/contact/hours. Never includes notification recipients or internal fields. */
  async clinicInfo(clinicId: string) {
    const [c, s] = await Promise.all([
      this.prisma.clinic.findUniqueOrThrow({ where: { id: clinicId }, select: { name: true, slug: true } }),
      this.prisma.clinicSetting.findUnique({ where: { clinicId }, select: { clinicName: true, tagline: true, description: true, logoUrl: true, faviconUrl: true, phone: true, whatsapp: true, email: true, websiteUrl: true, address: true, mapEmbedUrl: true, latitude: true, longitude: true, primaryColor: true, secondaryColor: true, accentColor: true, socialLinks: true, workingHours: true, holidays: true, timezone: true, bookingWindowDays: true } }),
    ]);
    return { ...c, ...s };
  }

  departments(clinicId: string) {
    return this.prisma.department.findMany({ where: { clinicId, deletedAt: null, isActive: true, status: 'PUBLISHED' }, orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }], select: { slug: true, name: true, description: true, imageUrl: true, iconKey: true } });
  }
  services(clinicId: string, department?: string) {
    return this.prisma.service.findMany({
      where: { clinicId, deletedAt: null, isActive: true, status: 'PUBLISHED', ...(department ? { department: { slug: department } } : {}) },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
      select: { slug: true, name: true, description: true, imageUrl: true, price: true, durationMinutes: true, department: { select: { slug: true, name: true } } },
    });
  }
  /** Only the PUBLISHED copy – drafts are never exposed publicly. */
  async page(clinicId: string, key: string) {
    const p = await this.prisma.cmsContent.findUnique({ where: { clinicId_key: { clinicId, key } } });
    if (!p || p.status !== 'PUBLISHED' || !p.published) throw new NotFoundException('Page not found');
    return { key: p.key, title: p.title, content: p.published, seoTitle: p.seoTitle, seoDescription: p.seoDescription, publishedAt: p.publishedAt };
  }
  testimonials(clinicId: string) {
    return this.prisma.testimonial.findMany({ where: { clinicId, deletedAt: null, status: 'PUBLISHED' }, orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }], take: 50, select: { authorName: true, authorRole: true, quote: true, rating: true, avatarUrl: true } });
  }
  gallery(clinicId: string) {
    return this.prisma.galleryImage.findMany({ where: { clinicId, deletedAt: null, status: 'PUBLISHED' }, orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }], take: 100, select: { imageUrl: true, caption: true } });
  }
  blog(clinicId: string) {
    return this.prisma.blogPost.findMany({ where: { clinicId, deletedAt: null, status: 'PUBLISHED' }, orderBy: { publishedAt: 'desc' }, take: 50, select: { slug: true, title: true, excerpt: true, coverImageUrl: true, authorName: true, publishedAt: true } });
  }
  async blogPost(clinicId: string, slug: string) {
    const b = await this.prisma.blogPost.findFirst({ where: { clinicId, slug, deletedAt: null, status: 'PUBLISHED' }, select: { slug: true, title: true, excerpt: true, body: true, coverImageUrl: true, authorName: true, seoTitle: true, seoDescription: true, publishedAt: true } });
    if (!b) throw new NotFoundException('Post not found');
    return b;
  }

  async doctors(clinicId: string, department?: string) {
    const rows = await this.prisma.doctor.findMany({
      where: { clinicId, deletedAt: null, isActive: true, showOnWebsite: true, ...(department ? { departments: { some: { department: { OR: [{ slug: department }, { name: department }] } } } } : {}) },
      select: { slug: true, name: true, specialty: true, qualifications: true, experienceYears: true, imageUrl: true, overview: true, consultationFee: true, isAvailable: true, departments: { select: { department: { select: { slug: true, name: true } } } } },
      orderBy: [{ displayOrder: 'asc' }, { name: 'asc' }],
    });
    return rows.map(({ departments, ...d }) => ({ ...d, departments: departments.map((x) => x.department) }));
  }

  private async doctorBySlug(clinicId: string, slug: string) {
    const d = await this.prisma.doctor.findFirst({ where: { clinicId, slug, deletedAt: null, isActive: true, showOnWebsite: true }, select: { id: true, name: true } });
    if (!d) throw new NotFoundException('Doctor not found');
    return d;
  }

  async availableSlots(clinicId: string, doctorSlug: string, date: string) {
    const d = await this.doctorBySlug(clinicId, doctorSlug);
    const r = await this.slots.forDate(clinicId, d.id, date, { enforceWindow: true });
    // Only expose what a visitor needs – never other patients' data.
    return { date, slotMinutes: r.slotMinutes, closedReason: r.closedReason ?? null, slots: r.slots.filter((s) => s.available).map((s) => ({ time: s.time, startsAt: s.startsAt })) };
  }

  /**
   * Patient matching (clinic-scoped):
   *  - phone + same name  → reuse that patient (no duplicate record)
   *  - phone matches only other names (shared family phone) → NEW patient, and staff are told via an internal note
   *  - no phone match → NEW patient
   */
  async book(clinicId: string, dto: PublicBookingDto, ip: string) {
    if (dto.website) throw new BadRequestException('Invalid request'); // honeypot tripped
    const doctor = await this.doctorBySlug(clinicId, dto.doctorSlug);
    const phoneNormalized = normalizePhone(dto.phone);
    if (phoneNormalized.length < 10) throw new BadRequestException('Phone number must contain at least 10 digits');
    const startsAt = localToUtc(dto.date, dto.time);
    if (utcToLocal(startsAt).date !== dto.date) throw new BadRequestException('Invalid date/time');

    let departmentId: string | undefined;
    if (dto.department) departmentId = (await this.prisma.department.findFirst({ where: { clinicId, deletedAt: null, OR: [{ slug: dto.department }, { name: dto.department }] }, select: { id: true } }))?.id;

    const { appointment, extra } = await this.booking.book<{ patientCode: string; reused: boolean }>(
      { clinicId, patientId: '', doctorId: doctor.id, startsAt, departmentId, source: 'WEBSITE', status: 'PENDING', reason: dto.reason, enforceWindow: true },
      async (tx) => {
        const name = dto.patientName.trim();
        const candidates = await tx.patient.findMany({ where: { clinicId, phoneNormalized, deletedAt: null }, select: { id: true, fullName: true, patientCode: true, isActive: true }, orderBy: { createdAt: 'asc' } });
        const same = candidates.find((p) => normName(p.fullName) === normName(name));
        if (same) {
          if (!same.isActive) await tx.patient.update({ where: { id: same.id }, data: { isActive: true } });
          return { patientId: same.id, result: { patientCode: same.patientCode, reused: true } };
        }
        const { patientSeq } = await tx.clinic.update({ where: { id: clinicId }, data: { patientSeq: { increment: 1 } }, select: { patientSeq: true } });
        const p = await tx.patient.create({ data: { clinicId, patientCode: `PAT-${String(patientSeq).padStart(6, '0')}`, fullName: name, phone: dto.phone.trim(), phoneNormalized, email: dto.email, address: dto.address } });
        if (candidates.length) {
          await tx.patientNote.create({ data: { clinicId, patientId: p.id, authorId: (await tx.user.findFirstOrThrow({ where: { clinicId, role: { in: ['CLINIC_ADMIN', 'SUPER_ADMIN'] }, deletedAt: null }, select: { id: true } })).id, content: `Auto-note: registered via website with a phone number shared with ${candidates.map((c) => c.patientCode).join(', ')} (different name). Please verify this is not a duplicate.` } });
        }
        return { patientId: p.id, result: { patientCode: p.patientCode, reused: false } };
      },
    );

    await this.logs.log({ clinicId, action: 'appointment.created', module: 'appointments', entityId: appointment.id, summary: `Website booking ${appointment.code} created`, changes: { source: 'WEBSITE', patientMatched: extra?.reused }, ip });
    return { appointmentCode: appointment.code, bookingToken: appointment.bookingToken, status: appointment.status, startsAt: appointment.startsAt, doctorName: doctor.name };
  }
}
