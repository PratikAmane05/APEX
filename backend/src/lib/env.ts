const required = ['DATABASE_URL', 'REDIS_URL', 'BULLMQ_REDIS_URL', 'JWT_SECRET', 'ENCRYPTION_KEY'];

export function validateEnv(): void {
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    console.error(`[startup] Missing required env vars: ${missing.join(', ')}`);
    process.exit(1);
  }
  const encKey = process.env.ENCRYPTION_KEY!;
  if (!/^[0-9a-f]{64}$/i.test(encKey)) {
    console.error(
      '[startup] ENCRYPTION_KEY must be a 64-character hex string (32 bytes). ' +
      "Generate with: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
    );
    process.exit(1);
  }
}
