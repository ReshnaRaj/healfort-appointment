import type { NextFunction, Request, Response } from 'express';

/** Defence in depth: drops `$`-prefixed / dotted keys from payloads. DTO whitelisting + Prisma do the real work. */
function clean(value: unknown, depth = 0): unknown {
  if (depth > 12 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k.startsWith('$') || k.includes('.')) continue;
    out[k] = clean(v, depth + 1);
  }
  return out;
}

export function sanitizeInput(req: Request, _res: Response, next: NextFunction) {
  if (req.body) req.body = clean(req.body);
  Object.defineProperty(req, 'query', { value: clean({ ...req.query }), writable: true, configurable: true });
  next();
}
