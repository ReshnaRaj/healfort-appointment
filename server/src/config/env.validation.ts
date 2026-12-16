export function validateEnv(env: Record<string, unknown>) {
  const required = ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
  const missing = required.filter((k) => !env[k]);
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  for (const k of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    if (String(env[k]).length < 32) throw new Error(`${k} must be at least 32 characters`);
  }
  if (env.NODE_ENV === 'production' && String(env.COOKIE_SECURE) !== 'true') {
    throw new Error('COOKIE_SECURE must be "true" in production');
  }
  return env;
}
