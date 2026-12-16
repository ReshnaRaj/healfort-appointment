import { CLINIC_OFFSET_MIN } from './tz';

/** Escapes a CSV field and neutralises spreadsheet formula injection (=, +, -, @, tab, CR). */
export function csvField(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(header: string[], rows: unknown[][]): Buffer {
  const lines = [header, ...rows].map((r) => r.map(csvField).join(','));
  return Buffer.from('﻿' + lines.join('\r\n') + '\r\n', 'utf8'); // BOM so Excel reads UTF-8
}
export function fmtIst(d: Date, kind: 'date' | 'time' | 'datetime'): string {
  const s = new Date(d.getTime() + CLINIC_OFFSET_MIN * 60_000).toISOString();
  return kind === 'date' ? s.slice(0, 10) : kind === 'time' ? s.slice(11, 16) : `${s.slice(0, 10)} ${s.slice(11, 16)}`;
}
