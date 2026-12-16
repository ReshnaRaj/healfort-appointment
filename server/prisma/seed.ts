import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import { readFileSync } from 'fs';
import { join } from 'path';
import { PrismaClient } from '../src/generated/prisma/client';
import { adapterFromUrl } from '../src/database/prisma.service';
import { seedDemo } from './seed-demo';

const prisma = new PrismaClient({ adapter: adapterFromUrl(process.env.DATABASE_URL!) });

const DEV_DEFAULT = 'Demo@12345';
function pw(envName: string) {
  const v = process.env[envName];
  if (v) return v;
  if (process.env.NODE_ENV === 'production') throw new Error(`${envName} must be set to seed in production`);
  return DEV_DEFAULT; // development-only demo credential, documented in README
}

export async function seedFoundation() {
  const clinic = await prisma.clinic.upsert({
    where: { slug: 'healfort-demo' }, update: {},
    create: { name: 'HealFort Hospital (Demo)', slug: 'healfort-demo' },
  });
  await prisma.clinicSetting.upsert({
    where: { clinicId: clinic.id }, update: {},
    create: { clinicId: clinic.id, clinicName: clinic.name, tagline: 'Compassionate orthopaedic & trauma care' },
  });
  const users = [
    { email: 'superadmin@demo.clinic', name: 'Demo Super Admin', role: 'SUPER_ADMIN' as const, env: 'SEED_SUPER_ADMIN_PASSWORD' },
    { email: 'admin@demo.clinic', name: 'Demo Clinic Admin', role: 'CLINIC_ADMIN' as const, env: 'SEED_CLINIC_ADMIN_PASSWORD' },
    { email: 'reception1@demo.clinic', name: 'Demo Receptionist One', role: 'RECEPTIONIST' as const, env: 'SEED_STAFF_PASSWORD' },
    { email: 'reception2@demo.clinic', name: 'Demo Receptionist Two', role: 'RECEPTIONIST' as const, env: 'SEED_STAFF_PASSWORD' },
  ];
  for (const u of users) {
    await prisma.user.upsert({
      where: { email: u.email }, update: {},
      create: { clinicId: clinic.id, email: u.email, name: u.name, role: u.role, passwordHash: await bcrypt.hash(pw(u.env), 12) },
    });
  }
  const providers = [
    { key: 'simulated', name: 'Simulated (demo only – not a real feed)' },
    { key: 'go2rtc', name: 'go2rtc streaming gateway (RTSP → WebRTC/HLS)' },
    { key: 'onvif-nvr', name: 'ONVIF / NVR via streaming gateway' },
  ];
  for (const p of providers) await prisma.cctvProvider.upsert({ where: { key: p.key }, update: { name: p.name }, create: p });

  // Simulated demo cameras – public areas only (never consulting/treatment rooms). They show a clearly-labelled placeholder, never a "live" feed.
  const sim = await prisma.cctvProvider.findUniqueOrThrow({ where: { key: 'simulated' } });
  const cams = [
    { cameraIdentifier: 'demo-main-entrance', cameraName: 'Main Entrance', location: 'Ground floor – entrance' },
    { cameraIdentifier: 'demo-reception', cameraName: 'Reception Desk', location: 'Ground floor – reception' },
    { cameraIdentifier: 'demo-waiting-area', cameraName: 'Waiting Area', location: 'Ground floor – waiting hall' },
    { cameraIdentifier: 'demo-parking', cameraName: 'Parking Lot', location: 'Outdoor – parking' },
  ];
  for (const c of cams) {
    await prisma.cctvCamera.upsert({
      where: { clinicId_cameraIdentifier: { clinicId: clinic.id, cameraIdentifier: c.cameraIdentifier } }, update: {},
      create: { ...c, clinicId: clinic.id, providerId: sim.id, isSimulated: true, status: 'ONLINE', lastStatusAt: new Date(), privacyMaskNote: 'Simulated demo camera – no real feed' },
    });
  }
  return clinic;
}

/**
 * Imports the public website's departments & doctors (keeping their slugs) so URLs and the booking form keep working.
 * The source is a snapshot of the website's data files kept in prisma/seed-data/ (they are parsed as text, never imported),
 * so this repo seeds on its own. After the first seed the database is the source of truth; edit content in the admin panel.
 */
export async function seedCatalog(clinicId: string) {
  const dataDir = join(__dirname, 'seed-data');
  const deptSrc = readFileSync(join(dataDir, 'departments.ts'), 'utf8');
  const docSrc = readFileSync(join(dataDir, 'doctors.ts'), 'utf8');
  const imgSrc = readFileSync(join(dataDir, 'doctor-images.ts'), 'utf8');

  const deptIdByName = new Map<string, string>();
  let order = 0;
  for (const m of deptSrc.matchAll(/"id":\s*"([^"]+)",\s*"name":\s*"([^"]+)",\s*"icon":\s*[^,]+,\s*"description":\s*"([^"]*)"/g)) {
    const [, slug, name, description] = m;
    const d = await prisma.department.upsert({ where: { clinicId_slug: { clinicId, slug } }, update: {}, create: { clinicId, slug, name, description, displayOrder: order++, status: 'PUBLISHED' } });
    deptIdByName.set(name, d.id);
  }
  const images = new Map<string, string>();
  for (const m of imgSrc.matchAll(/"id":\s*"([^"]+)"[\s\S]*?"imageUrl":\s*`\$\{googleImageBaseUrl\}([^`]+)`/g)) images.set(m[1], `https://lh3.googleusercontent.com/d/${m[2]}`);

  const start = docSrc.indexOf('[', docSrc.indexOf('export const doctorsList'));
  const end = docSrc.indexOf('\n];', start) + 2;
  const doctors = new Function('return ' + docSrc.slice(start, end))() as { id: string; name: string; specialty: string; department: string[]; qualifications: string; experience: string; overview: string; expertise: string[] }[];

  let i = 0;
  for (const d of doctors) {
    const doc = await prisma.doctor.upsert({
      where: { clinicId_slug: { clinicId, slug: d.id } }, update: {},
      create: { clinicId, slug: d.id, name: d.name, specialty: d.specialty, qualifications: d.qualifications, experienceYears: parseInt(d.experience, 10) || 0, overview: d.overview, expertise: d.expertise, imageUrl: images.get(d.id), consultationFee: 500, slotDurationMinutes: 20, displayOrder: i++ },
    });
    for (const dn of d.department) {
      const departmentId = deptIdByName.get(dn);
      if (departmentId) await prisma.doctorDepartment.upsert({ where: { doctorId_departmentId: { doctorId: doc.id, departmentId } }, update: {}, create: { doctorId: doc.id, departmentId } });
    }
    if (!(await prisma.doctorSchedule.count({ where: { doctorId: doc.id } }))) {
      await prisma.doctorSchedule.createMany({
        data: [1, 2, 3, 4, 5, 6].flatMap((dayOfWeek) => [{ startTime: '09:00', endTime: '13:00' }, { startTime: '14:00', endTime: '17:00' }].map((t) => ({ clinicId, doctorId: doc.id, dayOfWeek, ...t }))),
      });
    }
  }
  console.log(`Catalog: ${deptIdByName.size} departments, ${doctors.length} doctors`);
}

async function main() {
  const clinic = await seedFoundation();
  await seedCatalog(clinic.id);
  // Fictional patients/appointments/payments are never created in production unless explicitly requested.
  if (process.env.NODE_ENV !== 'production' || process.env.SEED_DEMO_DATA === 'true') await seedDemo(prisma, clinic.id);
  else console.log('Skipping demo data (production). Set SEED_DEMO_DATA=true to include it.');
  console.log('Seed complete.');
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
