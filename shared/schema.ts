import { pgTable, text, integer, timestamp, jsonb, boolean, varchar } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { sql } from "drizzle-orm";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  email: text("email").notNull().unique(),
  password: text("password"),
  avatarUrl: text("avatar_url"),
  role: text("role").notNull().default("user"),
  subscriptionTier: text("subscription_tier").notNull().default("free"),
  subscriptionStatus: text("subscription_status").notNull().default("active"),
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const apiUsageLogs = pgTable("api_usage_logs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").references(() => users.id),
  model: text("model").notNull().default("gemini-2.5-pro"),
  tokensUsed: integer("tokens_used").notNull().default(0),
  endpoint: text("endpoint"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const magicTokens = pgTable("magic_tokens", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").references(() => users.id),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  used: boolean("used").notNull().default(false),
});

export const projects = pgTable("projects", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").references(() => users.id),
  name: text("name").notNull(),
  description: text("description").notNull(),
  type: text("type").notNull(),
  status: text("status").notNull().default("initializing"),
  progress: integer("progress").notNull().default(0),
  deployStatus: text("deploy_status"),
  deployUrl: text("deploy_url"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const agents = pgTable("agents", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").references(() => projects.id),
  name: text("name").notNull(),
  role: text("role").notNull(),
  status: text("status").notNull().default("idle"),
  currentTask: text("current_task"),
  output: text("output"),
  logsJson: jsonb("logs_json"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const tasks = pgTable("tasks", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").references(() => projects.id),
  agentId: varchar("agent_id").references(() => agents.id),
  title: text("title").notNull(),
  description: text("description").notNull(),
  status: text("status").notNull().default("pending"),
  priority: text("priority").notNull().default("medium"),
  order: integer("order").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const codeFiles = pgTable("code_files", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").references(() => projects.id),
  path: text("path").notNull(),
  content: text("content").notNull(),
  language: text("language").notNull().default("typescript"),
  isHealed: boolean("is_healed").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const builds = pgTable("builds", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").references(() => projects.id),
  status: text("status").notNull().default("pending"),
  logs: text("logs"),
  errors: text("errors"),
  healed: boolean("healed").notNull().default(false),
  platform: text("platform"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const publishJobs = pgTable("publish_jobs", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").references(() => projects.id),
  platform: text("platform").notNull(),
  status: text("status").notNull().default("pending"),
  version: text("version"),
  storeUrl: text("store_url"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const taskHistory = pgTable("task_history", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").references(() => projects.id),
  agentRole: text("agent_role").notNull(),
  taskCode: text("task_code").notNull(),
  title: text("title").notNull(),
  status: text("status").notNull().default("pending"),
  detail: text("detail"),
  model: text("model"),
  tokensUsed: integer("tokens_used").default(0),
  createdAt: timestamp("created_at").defaultNow(),
});

export const platformSettings = pgTable("platform_settings", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  key: text("key").notNull().unique(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const projectSnapshots = pgTable("project_snapshots", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  projectId: varchar("project_id").references(() => projects.id),
  snapshotData: jsonb("snapshot_data").notNull(),
  label: text("label").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertProjectSnapshotSchema = createInsertSchema(projectSnapshots).omit({ id: true, createdAt: true });
export type ProjectSnapshot = typeof projectSnapshots.$inferSelect;
export type InsertProjectSnapshot = z.infer<typeof insertProjectSnapshotSchema>;

export const insertTaskHistorySchema = createInsertSchema(taskHistory).omit({ id: true, createdAt: true });
export type TaskHistory = typeof taskHistory.$inferSelect;
export type InsertTaskHistory = z.infer<typeof insertTaskHistorySchema>;

export const insertPlatformSettingSchema = createInsertSchema(platformSettings).omit({ id: true, updatedAt: true });
export type PlatformSetting = typeof platformSettings.$inferSelect;
export type InsertPlatformSetting = z.infer<typeof insertPlatformSettingSchema>;

export const AI_MODELS = {
  "gemini-2.5-pro": {
    name: "Gemini 2.5 Pro",
    provider: "google",
    costPer1kTokens: 0.00125,
    maxTokens: 65536,
    bestFor: ["orchestration", "3d", "big-data", "vision", "code-generation"],
    icon: "sparkles",
  },
  "gpt-4o": {
    name: "GPT-4o",
    provider: "openai",
    costPer1kTokens: 0.005,
    maxTokens: 128000,
    bestFor: ["complex-logic", "debugging", "refactoring", "security-audit"],
    icon: "brain",
  },
  "claude-4.6": {
    name: "Claude 4.6 Opus",
    provider: "anthropic",
    costPer1kTokens: 0.015,
    maxTokens: 200000,
    bestFor: ["architecture", "documentation", "code-review", "long-context"],
    icon: "cpu",
  },
} as const;
export type AIModelId = keyof typeof AI_MODELS;

export const TASK_COMPLEXITY = {
  simple: { label: "Simple", preferredModel: "gemini-2.5-pro" as AIModelId },
  moderate: { label: "Moderate", preferredModel: "gemini-2.5-pro" as AIModelId },
  complex: { label: "Complex", preferredModel: "gpt-4o" as AIModelId },
  critical: { label: "Critical", preferredModel: "gpt-4o" as AIModelId },
} as const;

export const insertApiUsageLogSchema = createInsertSchema(apiUsageLogs).omit({ id: true, createdAt: true });
export type ApiUsageLog = typeof apiUsageLogs.$inferSelect;
export type InsertApiUsageLog = z.infer<typeof insertApiUsageLogSchema>;

export const insertUserSchema = createInsertSchema(users)
  .omit({ id: true, createdAt: true })
  .extend({
    email: z.string().email("Valid email required"),
    username: z.string().min(2, "Username must be at least 2 characters"),
    password: z.string().min(8, "Password must be at least 8 characters").optional(),
  });
export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export const magicLinkSchema = z.object({ email: z.string().email() });
export const insertMagicTokenSchema = createInsertSchema(magicTokens).omit({ id: true });
export const insertProjectSchema = createInsertSchema(projects).omit({ id: true, createdAt: true, updatedAt: true });
export const insertAgentSchema = createInsertSchema(agents).omit({ id: true, createdAt: true, updatedAt: true });
export const insertTaskSchema = createInsertSchema(tasks).omit({ id: true, createdAt: true, updatedAt: true });
export const insertCodeFileSchema = createInsertSchema(codeFiles).omit({ id: true, createdAt: true, updatedAt: true });
export const insertBuildSchema = createInsertSchema(builds).omit({ id: true, createdAt: true });
export const insertPublishJobSchema = createInsertSchema(publishJobs).omit({ id: true, createdAt: true });

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;
export type PublicUser = Omit<User, "password">;
export type MagicToken = typeof magicTokens.$inferSelect;
export type InsertMagicToken = z.infer<typeof insertMagicTokenSchema>;
export type InsertProject = z.infer<typeof insertProjectSchema>;
export type Project = typeof projects.$inferSelect;
export type InsertAgent = z.infer<typeof insertAgentSchema>;
export type Agent = typeof agents.$inferSelect;
export type InsertTask = z.infer<typeof insertTaskSchema>;
export type Task = typeof tasks.$inferSelect;
export type InsertCodeFile = z.infer<typeof insertCodeFileSchema>;
export type CodeFile = typeof codeFiles.$inferSelect;
export type InsertBuild = z.infer<typeof insertBuildSchema>;
export type Build = typeof builds.$inferSelect;
export type InsertPublishJob = z.infer<typeof insertPublishJobSchema>;
export type PublishJob = typeof publishJobs.$inferSelect;

export const SUBSCRIPTION_TIERS = {
  free: {
    name: "Free",
    price: 0,
    description: "Perfect for getting started",
    features: [
      "1 basic Web app per month",
      "Community support",
      "ZakaWafi branding",
      "Public projects only",
    ],
    limits: { webApps: 1, mobileApps: 0, threeDApps: 0 },
    color: "text-muted-foreground",
    badge: "border-border/30 text-muted-foreground",
  },
  pro: {
    name: "Pro",
    price: 29,
    description: "For serious builders",
    features: [
      "Unlimited Web & Mobile apps",
      "3D game & asset rendering",
      "Priority Gemini AI access",
      "Private projects",
      "GitHub integration",
      "Fastlane CI/CD",
    ],
    limits: { webApps: -1, mobileApps: -1, threeDApps: -1 },
    color: "text-cyan-400",
    badge: "border-cyan-400/30 text-cyan-400",
  },
  ultra: {
    name: "Ultra",
    price: 99,
    description: "Full automation at scale",
    features: [
      "Everything in Pro",
      "4K Streaming module",
      "eSIM integration",
      "Dedicated CEO Agent",
      "Custom AI model fine-tuning",
      "SLA 99.9% uptime",
      "White-label & custom domain",
      "Priority support (24/7)",
    ],
    limits: { webApps: -1, mobileApps: -1, threeDApps: -1 },
    color: "text-violet-400",
    badge: "border-violet-400/30 text-violet-400",
  },
} as const;
export type SubscriptionTier = keyof typeof SUBSCRIPTION_TIERS;

// Features gated by subscription tier
export const GATED_FEATURES = {
  mobileApp: { minTier: "pro" as SubscriptionTier, label: "Mobile App Build", description: "Build iOS & Android apps with Fastlane CI/CD" },
  threeDEngine: { minTier: "pro" as SubscriptionTier, label: "3D Engine", description: "Render 3D scenes, games & assets" },
  fourKStreaming: { minTier: "ultra" as SubscriptionTier, label: "4K Streaming", description: "Stream high-quality video from your apps" },
  eSIM: { minTier: "ultra" as SubscriptionTier, label: "eSIM Integration", description: "Embed eSIM modules in your mobile apps" },
} as const;

// Tier rank for comparison
export const TIER_RANK: Record<SubscriptionTier, number> = { free: 0, pro: 1, ultra: 2 };
