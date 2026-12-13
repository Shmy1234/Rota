const read = (key: string) => {
  const value = process.env[key];
  return value && value.trim() !== "" ? value : undefined;
};

const authSecret = () => {
  const value = read("BETTER_AUTH_SECRET");
  if (value) return value;
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PHASE !== "phase-production-build") {
    throw new Error("BETTER_AUTH_SECRET is required in production");
  }
  return "development-only-secret-change-me-0000000000";
};

export const env = {
  databaseUrl: read("DATABASE_URL") ?? "postgres://rota@127.0.0.1:54329/rota_dev",
  authSecret: authSecret(),
  authUrl: read("BETTER_AUTH_URL"),
  openaiKey: read("OPENAI_API_KEY"),
  openaiModel: read("OPENAI_MODEL") ?? "gpt-5-nano",
  github: read("GITHUB_CLIENT_ID") && read("GITHUB_CLIENT_SECRET")
    ? { clientId: read("GITHUB_CLIENT_ID")!, clientSecret: read("GITHUB_CLIENT_SECRET")! } : undefined,
  google: read("GOOGLE_CLIENT_ID") && read("GOOGLE_CLIENT_SECRET")
    ? { clientId: read("GOOGLE_CLIENT_ID")!, clientSecret: read("GOOGLE_CLIENT_SECRET")! } : undefined,
  resendKey: read("RESEND_API_KEY"),
  turnstile: read("TURNSTILE_SITE_KEY") && read("TURNSTILE_SECRET_KEY")
    ? { siteKey: read("TURNSTILE_SITE_KEY")!, secretKey: read("TURNSTILE_SECRET_KEY")! } : undefined,
  guestDailyLimit: Number(read("GUEST_DAILY_AI_LIMIT") ?? 50),
  userDailyLimit: 20,
  ipDailyLimit: 80,
  cronSecret: read("CRON_SECRET"),
  adminEmail: read("ADMIN_EMAIL"),
};

export const GUEST_EMAIL = "guest@rota.demo";
