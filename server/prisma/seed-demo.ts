import * as bcrypt from 'bcryptjs';
import type { PrismaClient } from '../src/generated/prisma/client';

/**
 * DEMO DATA – entirely fictional. Everything here is safe to delete.
 *  - patients use reserved test addresses (@example.test) and the phone range 90000 001xx
 *  - no medical history, allergies, diagnoses or clinical notes are generated
 *  - re-running is a no-op for anything already seeded (identified by phone / marker), and never overwrites admin edits
 */
const MARKER = 'DEMO-SEED';
const DAY = 86_400_000;
const CLINIC_OFFSET_MIN = 330;

const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const localToUtc = (date: string, hhmm: string) => {
  const [y, m, d] = date.split('-').map(Number); const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 0, hh * 60 + mm - CLINIC_OFFSET_MIN));
};
const todayLocal = () => new Date(Date.now() + CLINIC_OFFSET_MIN * 60_000).toISOString().slice(0, 10);
const dow = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const hhmm = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

const PATIENTS: [string, 'MALE' | 'FEMALE' | 'OTHER', string][] = [
  ['Aarav Menon', 'MALE', '1988-03-14'], ['Diya Nair', 'FEMALE', '1995-07-02'], ['Rohan Varma', 'MALE', '1979-11-21'], ['Meera Pillai', 'FEMALE', '1983-01-30'],
  ['Kabir Das', 'MALE', '2001-05-09'], ['Anaya Thomas', 'FEMALE', '2016-09-18'], ['Vikram Iyer', 'MALE', '1966-12-05'], ['Sana Fathima', 'FEMALE', '1991-04-25'],
  ['Arjun Krishnan', 'MALE', '1974-08-11'], ['Leena George', 'FEMALE', '1958-02-17'], ['Imran Khan', 'MALE', '1985-06-23'], ['Nandini Rao', 'FEMALE', '1999-10-08'],
  ['Joseph Mathew', 'MALE', '1952-03-29'], ['Priya Shankar', 'FEMALE', '1980-12-12'], ['Faizal Ahmed', 'MALE', '1993-09-03'], ['Ritu Sharma', 'FEMALE', '1969-05-27'],
  ['Mohan Kumar', 'MALE', '1947-07-19'], ['Asha Nambiar', 'FEMALE', '2008-01-06'], ['Sajan Varghese', 'MALE', '1976-10-31'], ['Gita Menon', 'FEMALE', '1962-04-14'],
  ['Naveen Raj', 'MALE', '2004-11-26'], ['Haritha S', 'FEMALE', '1987-08-20'], ['Yusuf Ali', 'MALE', '1990-02-08'], ['Teena Joseph', 'FEMALE', '1997-06-15'],
  ['Devan Pillai', 'OTHER', '1984-09-09'],
];

const SERVICES: { name: string; dept: string; price: number; mins: number; description: string }[] = [
  { name: 'General Consultation', dept: 'General Medicine', price: 500, mins: 20, description: 'A general check-up and consultation with a physician.' },
  { name: 'Orthopaedic Consultation', dept: 'Orthopaedic', price: 600, mins: 20, description: 'Assessment of bone, joint and muscle complaints.' },
  { name: 'Fracture Clinic Follow-up', dept: 'Orthopaedic', price: 400, mins: 20, description: 'Review of a healing fracture or cast.' },
  { name: 'Sports Injury Assessment', dept: 'Orthopaedic', price: 800, mins: 30, description: 'Evaluation of sports-related injuries.' },
  { name: 'Spine Consultation', dept: 'Spine Surgery', price: 900, mins: 30, description: 'Assessment of back and neck problems.' },
  { name: 'Physiotherapy Session', dept: 'Physiotherapy', price: 700, mins: 45, description: 'A supervised rehabilitation session.' },
  { name: 'Paediatric Consultation', dept: 'Paediatrics', price: 500, mins: 20, description: 'Health check-ups and care for children.' },
  { name: 'Dermatology Consultation', dept: 'Dermatology', price: 600, mins: 20, description: 'Skin, hair and nail consultation.' },
  { name: 'ENT Consultation', dept: 'ENT', price: 500, mins: 20, description: 'Ear, nose and throat consultation.' },
  { name: 'Dietary Counselling', dept: 'Nutrition', price: 450, mins: 30, description: 'Personalised nutrition guidance.' },
];

/** [dayOffset, status] – 22 past, 5 today, 13 upcoming = 40 appointments. */
const PLAN: [number, string][] = [
  [-20, 'COMPLETED'], [-19, 'COMPLETED'], [-18, 'CANCELLED'], [-17, 'COMPLETED'], [-16, 'COMPLETED'], [-15, 'NO_SHOW'], [-14, 'COMPLETED'], [-13, 'COMPLETED'],
  [-12, 'COMPLETED'], [-11, 'CANCELLED'], [-10, 'COMPLETED'], [-9, 'COMPLETED'], [-8, 'NO_SHOW'], [-7, 'COMPLETED'], [-6, 'COMPLETED'], [-5, 'COMPLETED'],
  [-4, 'CANCELLED'], [-3, 'COMPLETED'], [-3, 'COMPLETED'], [-2, 'NO_SHOW'], [-2, 'COMPLETED'], [-1, 'COMPLETED'],
  [0, 'COMPLETED'], [0, 'IN_CONSULTATION'], [0, 'CHECKED_IN'], [0, 'CONFIRMED'], [0, 'PENDING'],
  [1, 'CONFIRMED'], [1, 'PENDING'], [2, 'CONFIRMED'], [2, 'CONFIRMED'], [3, 'PENDING'], [4, 'CONFIRMED'], [5, 'CONFIRMED'],
  [6, 'PENDING'], [7, 'CONFIRMED'], [8, 'CONFIRMED'], [9, 'PENDING'], [11, 'CONFIRMED'], [13, 'PENDING'],
];
const TYPES = ['CONSULTATION', 'CONSULTATION', 'FOLLOW_UP', 'CONSULTATION', 'PROCEDURE'] as const;
const SOURCES = ['WEBSITE', 'ADMIN', 'PHONE', 'WALK_IN', 'WEBSITE'] as const;
const METHODS = ['CASH', 'UPI', 'CARD_POS', 'UPI', 'CASH', 'BANK_TRANSFER'] as const;

const TESTIMONIALS: [string, string, string][] = [
  ['Anjali Nair', 'Orthopaedics Patient', 'Dr Mohamed Riyaz VP treated my knee injury with great care. The recovery was smooth and faster than I expected.'],
  ['Faisal Rahman', 'General Medicine Patient', 'Dr Baiju MB listened patiently and explained my condition clearly. I felt very comfortable during the consultation.'],
  ['Shameer K', 'Patient Relative', 'Dr Rajesh Nair P guided us through the neurosurgery process with confidence and clarity. We are truly grateful.'],
  ['Arun Kumar', 'Spine Surgery Patient', 'Dr Sreejith C Menon handled my spine issue with advanced techniques. The care was professional and reassuring.'],
  ['Sneha Pillai', 'Physiotherapy Patient', 'Dr Ratheesh helped me recover through consistent physiotherapy sessions. Highly skilled and supportive.'],
  ['Naseema K', 'Orthopaedic Patient', 'Dr Sahad NV ensured my post-surgery recovery was smooth. I always felt well-informed and cared for.'],
];

export async function seedDemo(prisma: PrismaClient, clinicId: string) {
  // ── Clinic settings: only fill what an admin has not configured yet ──
  const settings = await prisma.clinicSetting.findUniqueOrThrow({ where: { clinicId } });
  if (!settings.workingHours) {
    const day = { open: '09:00', close: '17:00', closed: false, breaks: [{ start: '13:00', end: '14:00' }] };
    await prisma.clinicSetting.update({
      where: { clinicId },
      data: {
        workingHours: { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: { closed: true } },
        holidays: [{ date: '2026-12-25', name: 'Christmas Day' }, { date: '2027-01-26', name: 'Republic Day' }, { date: '2027-08-15', name: 'Independence Day' }],
        address: 'Kuttippuram, Kerala', phone: '+91 8606 545 000', email: 'healforthospital@gmail.com', bookingWindowDays: 30,
        primaryColor: '#0F766E', secondaryColor: '#0EA5E9', accentColor: '#F59E0B',
        socialLinks: { facebook: 'https://www.facebook.com/p/Healfort-Hospital-61563000705518/' },
        notifications: { newBookingEmail: false, cancellationEmail: false, recipientEmails: [] },
      },
    });
  }
  const holidays = new Set(((await prisma.clinicSetting.findUniqueOrThrow({ where: { clinicId } })).holidays as { date: string }[] | null)?.map((h) => h.date) ?? []);

  // ── Departments / services ──
  const depts = await prisma.department.findMany({ where: { clinicId, deletedAt: null } });
  const deptByKey = (k: string) => depts.find((d) => d.name.toLowerCase() === k.toLowerCase()) ?? depts.find((d) => d.name.toLowerCase().includes(k.toLowerCase()));
  const services: { id: string; departmentId: string | null; slug: string }[] = [];
  let order = 0;
  for (const s of SERVICES) {
    const slug = s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const row = await prisma.service.upsert({
      where: { clinicId_slug: { clinicId, slug } }, update: {},
      create: { clinicId, slug, name: s.name, description: s.description, price: s.price, durationMinutes: s.mins, departmentId: deptByKey(s.dept)?.id ?? null, displayOrder: order++, status: 'PUBLISHED' },
    });
    services.push({ id: row.id, departmentId: row.departmentId, slug });
  }

  // ── Doctors: demo login + a few leave periods ──
  const doctors = await prisma.doctor.findMany({ where: { clinicId, deletedAt: null, isActive: true }, orderBy: { displayOrder: 'asc' }, include: { departments: true }, take: 6 });
  if (doctors.length < 3) throw new Error('Run the catalog seed first (needs at least 3 doctors)');
  const first = doctors[0];
  if (!first.userId) {
    const u = await prisma.user.upsert({
      where: { email: 'doctor@demo.clinic' }, update: {},
      create: { clinicId, email: 'doctor@demo.clinic', name: first.name, role: 'DOCTOR', passwordHash: await bcrypt.hash(process.env.SEED_STAFF_PASSWORD ?? 'Demo@12345', 12) },
    });
    await prisma.doctor.update({ where: { id: first.id }, data: { userId: u.id } });
  }
  const today = todayLocal();
  const leaves = [{ doc: doctors[1], from: 9, to: 10, full: true, reason: 'Annual leave' }, { doc: doctors[2], from: 12, to: 12, full: true, reason: 'Conference' }, { doc: doctors[3] ?? doctors[2], from: 4, to: 4, full: false, reason: 'Training session' }];
  const leaveDays = new Set<string>();
  for (const l of leaves) {
    const startDate = addDays(today, l.from); const endDate = addDays(today, l.to);
    const exists = await prisma.doctorLeave.findFirst({ where: { clinicId, doctorId: l.doc.id, reason: l.reason } });
    if (!exists) await prisma.doctorLeave.create({ data: { clinicId, doctorId: l.doc.id, startsAt: localToUtc(startDate, l.full ? '00:00' : '09:00'), endsAt: l.full ? localToUtc(addDays(endDate, 1), '00:00') : localToUtc(endDate, '11:00'), fullDay: l.full, reason: l.reason } });
    for (let d = l.from; d <= l.to; d++) leaveDays.add(`${l.doc.id}|${addDays(today, d)}`);
  }

  // ── Patients ──
  const patientIds: string[] = [];
  for (let i = 0; i < PATIENTS.length; i++) {
    const [fullName, gender, dob] = PATIENTS[i];
    const phone = `90000001${String(i + 1).padStart(2, '0')}`;
    const found = await prisma.patient.findFirst({ where: { clinicId, phoneNormalized: phone, fullName } });
    if (found) { patientIds.push(found.id); continue; }
    const c = await prisma.clinic.update({ where: { id: clinicId }, data: { patientSeq: { increment: 1 } }, select: { patientSeq: true } });
    const p = await prisma.patient.create({
      data: { clinicId, patientCode: `PAT-${String(c.patientSeq).padStart(6, '0')}`, fullName, phone, phoneNormalized: phone, email: `patient${i + 1}@example.test`, gender, dateOfBirth: new Date(`${dob}T00:00:00Z`), address: `Demo address ${i + 1}, Kerala`, createdAt: new Date(Date.now() - (i % 12) * 2 * DAY) },
    });
    patientIds.push(p.id);
  }

  // ── Appointments (+ slot reservations + payments) ──
  let created = 0;
  if (!(await prisma.appointment.count({ where: { clinicId, internalNotes: MARKER } }))) {
    const used = new Map<string, number>(); // doctor|date → next slot offset
    const takenSlots = new Set((await prisma.appointmentSlot.findMany({ where: { clinicId }, select: { doctorId: true, startsAt: true } })).map((s) => `${s.doctorId}|${+s.startsAt}`));
    for (let i = 0; i < PLAN.length; i++) {
      const [offset, status] = PLAN[i];
      const doc = doctors[i % doctors.length];
      let date = addDays(today, offset);
      // keep to working days, away from holidays and the doctor's leave
      for (let guard = 0; guard < 10 && (dow(date) === 0 || holidays.has(date) || leaveDays.has(`${doc.id}|${date}`)); guard++) date = addDays(date, offset < 0 ? -1 : 1);
      const key = `${doc.id}|${date}`;
      let k = used.get(key) ?? 0;
      let startsAt = localToUtc(date, hhmm(9 * 60 + k * 20));
      while (takenSlots.has(`${doc.id}|${+startsAt}`) && k < 11) { k++; startsAt = localToUtc(date, hhmm(9 * 60 + k * 20)); } // 09:00–12:40
      used.set(key, k + 1); takenSlots.add(`${doc.id}|${+startsAt}`);
      const endsAt = new Date(+startsAt + 20 * 60_000);
      const seq = (await prisma.clinic.update({ where: { id: clinicId }, data: { appointmentSeq: { increment: 1 } }, select: { appointmentSeq: true } })).appointmentSeq;
      const service = services[i % 2 === 0 ? 0 : 1];
      const patientId = patientIds[(i * 7) % patientIds.length];
      const past = +startsAt < Date.now();
      const a = await prisma.appointment.create({
        data: {
          clinicId, code: `APT-${String(seq).padStart(6, '0')}`, bookingToken: `demo-${seq}-${Math.random().toString(36).slice(2, 14)}`, patientId, doctorId: doc.id,
          departmentId: doc.departments[0]?.departmentId ?? service.departmentId, serviceId: service.id, startsAt, endsAt, status: status as never,
          type: TYPES[i % TYPES.length], source: SOURCES[i % SOURCES.length], reason: 'Demo appointment', internalNotes: MARKER,
          confirmedAt: status !== 'PENDING' ? new Date(+startsAt - DAY) : null,
          checkedInAt: ['CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED'].includes(status) ? new Date(+startsAt - 10 * 60_000) : null,
          completedAt: status === 'COMPLETED' ? endsAt : null,
          cancelledAt: status === 'CANCELLED' ? new Date(+startsAt - 2 * DAY) : null, cancelReason: status === 'CANCELLED' ? 'Patient requested cancellation' : null,
          createdAt: new Date(Math.min(Date.now(), +startsAt - 3 * DAY)),
        },
      });
      if (!['CANCELLED', 'NO_SHOW'].includes(status)) await prisma.appointmentSlot.create({ data: { clinicId, doctorId: doc.id, appointmentId: a.id, startsAt, endsAt, slotIndex: 0 } });
      if (status === 'COMPLETED' || (status === 'IN_CONSULTATION' && !past)) {
        const refund = status === 'COMPLETED' && i === 14; const pending = status === 'IN_CONSULTATION';
        await prisma.payment.create({
          data: { clinicId, appointmentId: a.id, patientId, amount: Number(doc.consultationFee) + (i % 3) * 100, method: METHODS[i % METHODS.length], status: refund ? 'REFUNDED' : pending ? 'PENDING' : 'PAID', paidAt: pending ? null : new Date(+endsAt + 5 * 60_000) },
        });
      }
      created++;
    }
  }

  // ── Website content ──
  const page = (key: string, title: string, blocks: { heading: string; text: string }[], publish: boolean) =>
    prisma.cmsContent.upsert({
      where: { clinicId_key: { clinicId, key } }, update: {},
      create: { clinicId, key, title, draft: { blocks }, published: publish ? { blocks } : undefined, status: publish ? 'PUBLISHED' : 'DRAFT', publishedAt: publish ? new Date() : null, seoTitle: title },
    });
  await page('about', 'About HealFort Hospital', [{ heading: 'Our mission', text: 'To provide compassionate, high-quality orthopaedic and trauma care to every patient.' }, { heading: 'Our approach', text: 'We combine experienced specialists, modern facilities and clear communication.' }], true);
  await page('home', 'Welcome to HealFort Hospital', [{ heading: 'Care you can trust', text: 'Book an appointment online and meet our specialists.' }], true);
  await page('contact', 'Contact us', [{ heading: 'Visit or call', text: 'Kuttippuram, Kerala. Call +91 8606 545 000.' }], false);
  if (!(await prisma.testimonial.count({ where: { clinicId } }))) {
    await prisma.testimonial.createMany({ data: TESTIMONIALS.map(([authorName, authorRole, quote], i) => ({ clinicId, authorName, authorRole, quote, rating: 5, displayOrder: i, status: 'PUBLISHED' as const })) });
  }
  const posts = [
    { slug: 'when-to-see-an-orthopaedic-doctor', title: 'When should you see an orthopaedic doctor?', excerpt: 'Persistent joint pain, swelling or reduced movement are good reasons to get checked.', body: 'Pain that lasts more than a few days, swelling around a joint, difficulty bearing weight, or a loss of movement are all reasons to book a consultation.\n\nThis is general information, not medical advice. Please consult a doctor about your own symptoms.' },
    { slug: 'looking-after-your-joints', title: 'Looking after your joints every day', excerpt: 'Simple habits that keep joints and muscles healthy.', body: 'Staying active, maintaining a healthy weight, warming up before exercise and using good posture all help protect your joints.\n\nThis is general information, not medical advice.' },
  ];
  for (const p of posts) {
    await prisma.blogPost.upsert({ where: { clinicId_slug: { clinicId, slug: p.slug } }, update: {}, create: { clinicId, ...p, authorName: 'HealFort Care Team', status: 'PUBLISHED', publishedAt: new Date() } });
  }

  console.log(`Demo data: ${services.length} services, ${PATIENTS.length} patients, ${created} new appointments, ${leaves.length} leave periods, CMS pages, testimonials, blog.`);
}
