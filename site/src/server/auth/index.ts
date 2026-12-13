import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { bearer, captcha } from "better-auth/plugins";
import { db, schema } from "../db";
import { env, GUEST_EMAIL } from "../env";
import { createWorkspace } from "../library/bootstrap";

const plugins: BetterAuthPlugin[] = [bearer()];
if (env.turnstile) {
  plugins.push(captcha({ provider: "cloudflare-turnstile", secretKey: env.turnstile.secretKey, endpoints: ["/sign-up/email"] }));
}
plugins.push(nextCookies());

const socialProviders = {
  ...(env.github ? { github: env.github } : {}),
  ...(env.google ? { google: env.google } : {}),
};

export const auth = betterAuth({
  secret: env.authSecret,
  baseURL: env.authUrl,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: schema.user, session: schema.session, account: schema.account,
      verification: schema.verification, rateLimit: schema.rateLimit },
  }),
  emailAndPassword: { enabled: true, minPasswordLength: 10 },
  socialProviders,
  trustedOrigins: ["rota://", "exp://"],
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 60,
    customRules: { "/sign-in/email": { window: 60, max: 10 }, "/sign-up/email": { window: 3600, max: 10 } },
  },
  databaseHooks: {
    user: { create: { after: async (created) => { await createWorkspace(created.id, created.email === GUEST_EMAIL); } } },
  },
  plugins,
});

export type Session = typeof auth.$Infer.Session;
