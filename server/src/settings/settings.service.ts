import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { DATE_RE, TIME_RE, toMinutes } from '../common/utils/tz';
import { SAFE_URL_RE, stripHtml } from '../common/utils/content';
import { UpdateSettingsDto } from './settings.dto';

export const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
const SOCIAL_KEYS = ['facebook', 'instagram', 'twitter', 'youtube', 'linkedin', 'tiktok', 'pinterest'];

function bad(msg: string): never { throw new BadRequestException(msg); }

export function validateWorkingHours(input: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [day, raw] of Object.entries(input)) {
    if (!(DAY_KEYS as readonly string[]).includes(day)) bad(`Unknown day "${day}" (use ${DAY_KEYS.join(', ')})`);
    const h = raw as { open?: string; close?: string; closed?: boolean; breaks?: { start: string; end: string }[] };
    if (!h || typeof h !== 'object') bad(`Invalid hours for ${day}`);
    if (h.closed) { out[day] = { closed: true }; continue; }
    if (!h.open || !h.close || !TIME_RE.test(h.open) || !TIME_RE.test(h.close)) bad(`${day}: open and close must be HH:mm`);
    if (toMinutes(h.open) >= toMinutes(h.close)) bad(`${day}: closing time must be after opening time`);
    const breaks = (h.breaks ?? []).map((b) => {
      if (!b || !TIME_RE.test(b.start ?? '') || !TIME_RE.test(b.end ?? '')) bad(`${day}: break times must be HH:mm`);
      if (toMinutes(b.start) >= toMinutes(b.end)) bad(`${day}: a break must end after it starts`);
      if (toMinutes(b.start) < toMinutes(h.open!) || toMinutes(b.end) > toMinutes(h.close!)) bad(`${day}: breaks must fall within opening hours`);
      return { start: b.start, end: b.end };
    }).sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
    for (let i = 1; i < breaks.length; i++) if (toMinutes(breaks[i].start) < toMinutes(breaks[i - 1].end)) bad(`${day}: breaks overlap`);
    if (breaks.length > 6) bad(`${day}: too many breaks`);
    out[day] = { open: h.open, close: h.close, closed: false, breaks };
  }
  return out;
}

export function validateHolidays(input: unknown[]) {
  if (input.length > 400) bad('Too many holidays');
  const seen = new Set<string>();
  return input.map((h) => {
    const x = (typeof h === 'string' ? { date: h } : h) as { date?: string; name?: string };
    if (!x?.date || !DATE_RE.test(x.date) || Number.isNaN(Date.parse(`${x.date}T00:00:00Z`))) bad('Holidays need a valid date (YYYY-MM-DD)');
    if (seen.has(x.date)) bad(`Duplicate holiday ${x.date}`);
    seen.add(x.date);
    return { date: x.date, name: stripHtml(String(x.name ?? '')).trim().slice(0, 120) };
  }).sort((a, b) => a.date.localeCompare(b.date));
}

function validateSocial(input: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (!SOCIAL_KEYS.includes(k)) bad(`Unknown social network "${k}"`);
    if (v === '' || v == null) continue;
    if (typeof v !== 'string' || !/^https:\/\/[^\s<>"'`]+$/i.test(v) || v.length > 255) bad(`${k} must be an https URL`);
    out[k] = v;
  }
  return out;
}

function validateNotifications(n: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const k of ['newBookingEmail', 'cancellationEmail', 'reminderEmail']) {
    if (k in n) { if (typeof n[k] !== 'boolean') bad(`${k} must be true or false`); out[k] = n[k]; }
  }
  if ('recipientEmails' in n) {
    const r = n.recipientEmails;
    if (!Array.isArray(r) || r.length > 10 || r.some((e) => typeof e !== 'string' || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(e) || e.length > 190)) bad('recipientEmails must be up to 10 valid email addresses');
    out.recipientEmails = r;
  }
  for (const k of Object.keys(n)) if (!(k in out)) bad(`Unknown notification setting "${k}"`);
  return out;
}

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService) {}

  async get(clinicId: string) {
    const s = await this.prisma.clinicSetting.findUnique({ where: { clinicId } });
    if (!s) throw new NotFoundException('Settings not found');
    return s;
  }

  async update(clinicId: string, dto: UpdateSettingsDto) {
    await this.get(clinicId);
    const { socialLinks, workingHours, holidays, notifications, clinicName, latitude, longitude, ...rest } = dto;
    if (clinicName !== undefined && (clinicName === null || clinicName.length < 2)) bad('Clinic name is required');
    for (const k of ['logoUrl', 'faviconUrl'] as const) if (rest[k] && !SAFE_URL_RE.test(rest[k]!)) bad(`${k} is not a valid URL`);
    const data: Prisma.ClinicSettingUpdateInput = {
      ...rest,
      ...(clinicName !== undefined ? { clinicName } : {}),
      ...(latitude !== undefined ? { latitude } : {}), ...(longitude !== undefined ? { longitude } : {}),
      ...(socialLinks ? { socialLinks: validateSocial(socialLinks) } : {}),
      ...(workingHours ? { workingHours: validateWorkingHours(workingHours) as Prisma.InputJsonObject } : {}),
      ...(holidays ? { holidays: validateHolidays(holidays) } : {}),
      ...(notifications ? { notifications: validateNotifications(notifications) as Prisma.InputJsonObject } : {}),
    };
    const s = await this.prisma.clinicSetting.update({ where: { clinicId }, data });
    if (clinicName) await this.prisma.clinic.update({ where: { id: clinicId }, data: { name: clinicName } });
    return s;
  }
}
