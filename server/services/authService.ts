import * as bcrypt from "bcryptjs";
import { randomUUID, randomBytes } from "crypto";
import { db } from "../db";
import { users, magicTokens } from "@shared/schema";
import { eq, and, gt } from "drizzle-orm";
import type { PublicUser } from "@shared/schema";

const SALT_ROUNDS = 12;

export function stripPassword(user: typeof users.$inferSelect): PublicUser {
  const { password: _, ...pub } = user;
  return pub;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function createUser(
  email: string,
  username: string,
  password?: string
): Promise<PublicUser> {
  const hashed = password ? await hashPassword(password) : null;
  const adminEmail = process.env.ADMIN_EMAIL;
  const role = adminEmail && email.toLowerCase() === adminEmail.toLowerCase() ? "admin" : "user";
  const [user] = await db
    .insert(users)
    .values({ email, username, password: hashed, role })
    .returning();
  return stripPassword(user);
}

const ADMIN_EMAILS = ["mustafa55522@gmail.com", "mustiibook@gmail.com"];

export async function ensureAdminPrivileges(user: typeof users.$inferSelect): Promise<typeof users.$inferSelect> {
  const isAdmin = ADMIN_EMAILS.some(e => e.toLowerCase() === user.email.toLowerCase()) ||
    (process.env.ADMIN_EMAIL && user.email.toLowerCase() === process.env.ADMIN_EMAIL.toLowerCase());
  if (isAdmin && (user.role !== "admin" || user.subscriptionTier !== "ultra")) {
    const [updated] = await db.update(users).set({
      role: "admin",
      subscriptionTier: "ultra",
      subscriptionStatus: "active",
    }).where(eq(users.id, user.id)).returning();
    return updated;
  }
  return user;
}

export async function findUserByEmail(email: string): Promise<typeof users.$inferSelect | null> {
  const [user] = await db.select().from(users).where(eq(users.email, email));
  return user || null;
}

export async function findUserById(id: string): Promise<typeof users.$inferSelect | null> {
  const [user] = await db.select().from(users).where(eq(users.id, id));
  return user || null;
}

export async function updateUser(id: string, data: Partial<{
  role: string;
  subscriptionTier: string;
  subscriptionStatus: string;
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  avatarUrl: string;
}>) {
  const [updated] = await db.update(users).set(data).where(eq(users.id, id)).returning();
  return updated ? stripPassword(updated) : null;
}

// ─── Magic Link ───────────────────────────────────────────────────────────────

export async function generateMagicToken(userId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes
  await db.insert(magicTokens).values({ userId, token, expiresAt });
  return token;
}

export async function verifyMagicToken(token: string): Promise<PublicUser | null> {
  const now = new Date();
  const [row] = await db
    .select()
    .from(magicTokens)
    .where(and(eq(magicTokens.token, token), eq(magicTokens.used, false), gt(magicTokens.expiresAt, now)));
  if (!row) return null;

  // Mark as used
  await db.update(magicTokens).set({ used: true }).where(eq(magicTokens.id, row.id));

  const user = await findUserById(row.userId!);
  return user ? stripPassword(user) : null;
}

// ─── Session augmentation ─────────────────────────────────────────────────────
declare module "express-session" {
  interface SessionData {
    userId?: string;
  }
}
