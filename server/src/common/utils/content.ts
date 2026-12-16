import { Transform } from 'class-transformer';
import { BadRequestException, ConflictException } from '@nestjs/common';

/** Strips HTML tags from user-provided text. Public pages render CMS text as text, never as HTML. */
export const stripHtml = (s: string) => s.replace(/<[^>]*>/g, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
/** class-transformer hook: trims and de-tags string inputs. */
export const Clean = () => Transform(({ value }) => (typeof value === 'string' ? stripHtml(value).trim() : value));
/** Same, but keeps newlines/markdown (blog bodies); still removes tags. */
export const CleanKeepLines = () => Transform(({ value }) => (typeof value === 'string' ? stripHtml(value).trim() : value));

/** Uploaded images, site-relative assets or absolute http(s) URLs. Blocks javascript:/data: and protocol-relative URLs. */
export const SAFE_URL_RE = /^(\/(?!\/)[A-Za-z0-9._\-\/%]+|https?:\/\/[^\s<>"'`]+)$/i;
export const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export const slugify = (s: string, fallback = 'item') => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 150) || fallback;

/** Picks a free slug. An explicit slug that is taken is a 409; a generated one gets -2, -3… */
export async function uniqueSlug(exists: (slug: string) => Promise<boolean>, base: string, explicit: boolean) {
  if (!(await exists(base))) return base;
  if (explicit) throw new ConflictException('That slug is already in use');
  for (let i = 2; i < 200; i++) if (!(await exists(`${base}-${i}`))) return `${base}-${i}`;
  throw new ConflictException('Could not generate a unique slug');
}

/** Recursively de-tags every string in a JSON document and bounds its size/depth. */
export function sanitizeJson(value: unknown, depth = 0): unknown {
  if (depth > 10) throw new BadRequestException('Content is nested too deeply');
  if (typeof value === 'string') return stripHtml(value);
  if (Array.isArray(value)) return value.map((v) => sanitizeJson(v, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([k]) => !k.startsWith('$') && !k.includes('.')).map(([k, v]) => [k, sanitizeJson(v, depth + 1)]));
  }
  return value;
}
export function assertJsonSize(value: unknown, maxBytes = 200_000) {
  if (Buffer.byteLength(JSON.stringify(value ?? null)) > maxBytes) throw new BadRequestException('Content is too large');
}
