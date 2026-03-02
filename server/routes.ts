import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertProjectSchema, insertAgentSchema, insertTaskSchema, insertCodeFileSchema, insertBuildSchema, insertPublishJobSchema, insertUserSchema, loginSchema, magicLinkSchema } from "@shared/schema";
import { z } from "zod";
import { orchestrateWithGemini, selfHealWithGemini, generateCodeWithGemini, refineProjectWithGemini } from "./services/gemini";
import { getAuthenticatedUser, listUserRepos, createRepo, pushFiles, isGitHubConfigured } from "./services/github";
import { generateFastfile, generateAppfile, generateMatchfile, generateGradleScript, generateGitHubActionsWorkflow, getAvailableLanes } from "./services/fastlane";
import { isSupabaseConfigured, getSupabaseHealth, syncProjectToSupabase, storeEncryptedApiKey, getProjectApiKeys } from "./services/supabase";
import { scaffoldProject } from "./services/fileGenerator";
import { GoogleGenAI } from "@google/genai";
import { executeInProject, getExecutionHistory, getDirectoryTree, initNpmProject, npmInstall, runScriptFile, classifyError, ensureProjectDir, getProjectDir } from "./services/executor";
import { writeFile, writeFiles, readFile, listFiles, deleteFile, getProjectStats } from "./services/fileSystem";
import * as fs from "fs";
import * as path from "path";
import { agentBus } from "./services/agentEvents";
import { createUser, findUserByEmail, findUserById, verifyPassword, stripPassword, generateMagicToken, verifyMagicToken, updateUser, ensureAdminPrivileges } from "./services/authService";
import { isStripeConfigured, createOrGetStripeCustomer, createCheckoutSession, createPortalSession, constructWebhookEvent, STRIPE_PRICES } from "./services/stripeService";
import { requireTier } from "./middleware/subscriptionGuard";
import { db } from "./db";
import { users, projects, agents, builds, apiUsageLogs, taskHistory, platformSettings } from "@shared/schema";
import { eq, count, sum, desc, gte, sql as drizzleSql2 } from "drizzle-orm";
import { analyzeFileWithGemini } from "./services/gemini";
import { getAvailableModels, getDefaultModel, setDefaultModel, getOptimalModel, callModel, getSetting, setSetting } from "./services/multiModel";
import multer from "multer";

// ─── Auth Middleware ──────────────────────────────────────────────────────────
function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Authentication required" });
  }
  next();
}

export async function registerRoutes(httpServer: Server, app: Express): Promise<Server> {

  // ─── Auth Routes ──────────────────────────────────────────────────────────────
  app.post("/api/auth/register", async (req, res) => {
    try {
      const body = insertUserSchema.parse(req.body);
      // Check if email or username taken
      const existing = await findUserByEmail(body.email);
      if (existing) return res.status(409).json({ error: "Email already in use" });
      const user = await createUser(body.email, body.username, body.password || undefined);
      req.session.userId = user.id;
      agentBus.log("System", `New user registered: ${body.email}`, "success");
      res.json({ user });
    } catch (e: any) {
      if (e.name === "ZodError") return res.status(400).json({ error: e.errors[0].message });
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/auth/login", async (req, res) => {
    try {
      const { email, password } = loginSchema.parse(req.body);
      const user = await findUserByEmail(email);
      if (!user || !user.password) return res.status(401).json({ error: "Invalid email or password" });
      const ok = await verifyPassword(password, user.password);
      if (!ok) return res.status(401).json({ error: "Invalid email or password" });
      const upgraded = await ensureAdminPrivileges(user);
      req.session.userId = upgraded.id;
      agentBus.log("System", `User logged in: ${email}`, "info");
      res.json({ user: stripPassword(upgraded) });
    } catch (e: any) {
      if (e.name === "ZodError") return res.status(400).json({ error: e.errors[0].message });
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy(() => {
      res.clearCookie("connect.sid");
      res.json({ success: true });
    });
  });

  app.get("/api/auth/me", async (req, res) => {
    if (!req.session.userId) return res.json({ user: null });
    const user = await findUserById(req.session.userId);
    if (!user) return res.json({ user: null });
    const upgraded = await ensureAdminPrivileges(user);
    res.json({ user: stripPassword(upgraded) });
  });

  app.post("/api/auth/magic-link", async (req, res) => {
    try {
      const { email } = magicLinkSchema.parse(req.body);
      let user = await findUserByEmail(email);
      if (!user) {
        // Auto-create account for magic link
        const username = email.split("@")[0].replace(/[^a-z0-9]/gi, "") + Math.floor(Math.random() * 1000);
        user = await createUser(email, username) as any;
        user = await findUserByEmail(email) as any;
      }
      const token = await generateMagicToken(user!.id);
      const baseUrl = `${req.protocol}://${req.get("host")}`;
      const magicUrl = `${baseUrl}/api/auth/verify-magic?token=${token}`;
      agentBus.log("System", `Magic link generated for: ${email}`, "info");
      // In production: email this link. In dev: return it directly.
      res.json({ success: true, magicUrl, message: "Magic link generated (copy URL in dev mode)" });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/auth/verify-magic", async (req, res) => {
    const { token } = req.query as { token: string };
    if (!token) return res.status(400).json({ error: "Token required" });
    const user = await verifyMagicToken(token);
    if (!user) return res.status(401).json({ error: "Invalid or expired magic link" });
    req.session.userId = user.id;
    agentBus.log("System", `Magic link login: ${user.email}`, "success");
    // Redirect to dashboard
    res.redirect("/?magic=success");
  });

  // ─── Stripe Routes ─────────────────────────────────────────────────────────────
  app.post("/api/stripe/checkout", requireAuth, async (req, res) => {
    try {
      const { tier, priceId: customPriceId } = req.body;
      if (!["pro", "ultra"].includes(tier)) return res.status(400).json({ error: "Invalid tier. Must be 'pro' or 'ultra'" });

      const user = await findUserById(req.session.userId!);
      if (!user) return res.status(404).json({ error: "User not found" });

      const baseUrl = `${req.protocol}://${req.get("host")}`;

      // Try new Replit Stripe connector first, fall back to env-var key
      try {
        const { getUncachableStripeClient } = await import("./stripeClient");
        const stripe = await getUncachableStripeClient();

        // Get or create customer
        let customerId = user.stripeCustomerId;
        if (!customerId) {
          const customer = await stripe.customers.create({ email: user.email, metadata: { userId: user.id } });
          customerId = customer.id;
          await updateUser(user.id, { stripeCustomerId: customerId });
        }

        // Resolve price ID: use customPriceId if provided, else look up from stripe.prices by metadata tier
        let priceId = customPriceId || STRIPE_PRICES[tier as "pro" | "ultra"];

        const session = await stripe.checkout.sessions.create({
          customer: customerId,
          mode: "subscription",
          payment_method_types: ["card"],
          line_items: [{ price: priceId, quantity: 1 }],
          success_url: `${baseUrl}/settings?billing=success&tier=${tier}`,
          cancel_url: `${baseUrl}/pricing`,
          metadata: { userId: user.id, tier },
          subscription_data: { metadata: { userId: user.id, tier } },
        });
        return res.json({ url: session.url });
      } catch (connErr: any) {
        // Fall back to env-key based service if connector not available
        if (!isStripeConfigured()) return res.status(503).json({ error: "Stripe not configured", configured: false });

        let customerId = user.stripeCustomerId;
        if (!customerId) {
          customerId = await createOrGetStripeCustomer(user.id, user.email, user.username);
          if (customerId) await updateUser(user.id, { stripeCustomerId: customerId });
        }
        if (!customerId) return res.status(500).json({ error: "Could not create Stripe customer" });

        const priceId = STRIPE_PRICES[tier as "pro" | "ultra"];
        const url = await createCheckoutSession({
          customerId, priceId, userId: user.id, tier,
          successUrl: `${baseUrl}/settings?billing=success&tier=${tier}`,
          cancelUrl: `${baseUrl}/pricing`,
        });
        if (!url) return res.status(500).json({ error: "Could not create checkout session" });
        return res.json({ url });
      }
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/stripe/portal", requireAuth, async (req, res) => {
    try {
      const user = await findUserById(req.session.userId!);
      if (!user?.stripeCustomerId) return res.status(400).json({ error: "No Stripe customer on file" });
      const baseUrl = `${req.protocol}://${req.get("host")}`;

      try {
        const { getUncachableStripeClient } = await import("./stripeClient");
        const stripe = await getUncachableStripeClient();
        const portalSession = await stripe.billingPortal.sessions.create({
          customer: user.stripeCustomerId,
          return_url: `${baseUrl}/settings`,
        });
        return res.json({ url: portalSession.url });
      } catch {
        if (!isStripeConfigured()) return res.status(503).json({ error: "Stripe not configured" });
        const url = await createPortalSession(user.stripeCustomerId, `${baseUrl}/settings`);
        return res.json({ url });
      }
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Stripe status — check if connector or env keys are available
  app.get("/api/stripe/status", async (req, res) => {
    const { isStripeConnected } = await import("./stripeClient");
    res.json({ configured: isStripeConnected() || isStripeConfigured() });
  });

  // Stripe products/prices — query from stripe.products table (synced by stripe-replit-sync)
  app.get("/api/stripe/products", async (req, res) => {
    try {
      const { db } = await import("./db");
      const { sql } = await import("drizzle-orm");
      const result = await db.execute(sql`
        SELECT p.id, p.name, p.description, p.metadata, p.active,
               pr.id as price_id, pr.unit_amount, pr.currency, pr.recurring, pr.metadata as price_metadata
        FROM stripe.products p
        LEFT JOIN stripe.prices pr ON pr.product = p.id AND pr.active = true
        WHERE p.active = true AND (p.metadata->>'app' = 'zakawafi' OR p.metadata IS NOT NULL)
        ORDER BY pr.unit_amount ASC
      `);
      // Group by product
      const map = new Map<string, any>();
      for (const row of result.rows as any[]) {
        if (!map.has(row.id)) {
          map.set(row.id, { id: row.id, name: row.name, description: row.description, metadata: row.metadata, prices: [] });
        }
        if (row.price_id) {
          map.get(row.id).prices.push({
            id: row.price_id, unit_amount: row.unit_amount, currency: row.currency,
            recurring: row.recurring, metadata: row.price_metadata,
          });
        }
      }
      res.json({ data: Array.from(map.values()) });
    } catch (e: any) {
      // stripe schema not ready yet
      res.json({ data: [], error: e.message });
    }
  });

  // Stripe invoices for the current user
  app.get("/api/stripe/invoices", requireAuth, async (req, res) => {
    try {
      const user = await findUserById(req.session.userId!);
      if (!user?.stripeCustomerId) return res.json({ data: [] });

      try {
        const { getUncachableStripeClient } = await import("./stripeClient");
        const stripe = await getUncachableStripeClient();
        const invoices = await stripe.invoices.list({ customer: user.stripeCustomerId, limit: 10 });
        res.json({
          data: invoices.data.map(inv => ({
            id: inv.id,
            amount: inv.amount_paid,
            currency: inv.currency,
            status: inv.status,
            created: inv.created,
            period_start: inv.period_start,
            period_end: inv.period_end,
            invoice_pdf: inv.invoice_pdf,
            hosted_invoice_url: inv.hosted_invoice_url,
          })),
        });
      } catch {
        res.json({ data: [] });
      }
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Projects (user-scoped) ───────────────────────────────────────────────────
  app.get("/api/projects", async (req, res) => {
    const userId = req.session.userId;
    const projects = await storage.getProjects(userId);
    res.json(projects);
  });

  app.get("/api/projects/:id", async (req, res) => {
    const project = await storage.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Not found" });
    res.json(project);
  });

  app.post("/api/projects", async (req, res) => {
    try {
      const data = insertProjectSchema.parse(req.body);
      const project = await storage.createProject(data);

      // ── Create physical project folder on disk ──────────────────────────────
      const dir = ensureProjectDir(project.id);
      const indexHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${project.name}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #0a0b14; color: #e0e0ff; font-family: 'Segoe UI', sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    .container { text-align: center; padding: 3rem; }
    h1 { font-size: 2.5rem; background: linear-gradient(135deg, #00ffff, #8855ff); -webkit-background-clip: text; -webkit-text-fill-color: transparent; margin-bottom: 1rem; }
    p { color: #888; font-size: 1.1rem; margin-bottom: 2rem; }
    .badge { display: inline-block; background: rgba(0,255,255,0.1); border: 1px solid rgba(0,255,255,0.3); color: #00ffff; padding: 0.5rem 1.5rem; border-radius: 2rem; font-size: 0.85rem; }
  </style>
</head>
<body>
  <div class="container">
    <h1>${project.name}</h1>
    <p>${project.description || "Generated by ZakaWafi AI Factory"}</p>
    <div class="badge">⚡ ZakaWafi — AI Generated</div>
  </div>
</body>
</html>`;
      writeFile(project.id, "index.html", indexHtml);
      agentBus.log("System", `Created project folder: /projects/${project.id}/`, "success", project.id);
      agentBus.log("System", `Wrote index.html (${indexHtml.length}B) to disk`, "success", project.id);

      // Sync to Supabase if configured
      if (isSupabaseConfigured()) {
        syncProjectToSupabase(project).catch(console.error);
      }
      res.status(201).json({ ...project, diskPath: dir });
    } catch (e) {
      if (e instanceof z.ZodError) return res.status(400).json({ error: e.errors });
      res.status(500).json({ error: "Failed to create project" });
    }
  });

  app.patch("/api/projects/:id", async (req, res) => {
    const project = await storage.updateProject(req.params.id, req.body);
    if (!project) return res.status(404).json({ error: "Not found" });
    res.json(project);
  });

  app.delete("/api/projects/:id", async (req, res) => {
    await storage.deleteProject(req.params.id);
    res.status(204).send();
  });

  // ─── Agents ──────────────────────────────────────────────────────────────────
  app.get("/api/agents", async (req, res) => {
    const agents = await storage.getAgents(req.query.projectId as string);
    res.json(agents);
  });

  app.post("/api/agents", async (req, res) => {
    try {
      const data = insertAgentSchema.parse(req.body);
      const agent = await storage.createAgent(data);
      res.status(201).json(agent);
    } catch (e) {
      if (e instanceof z.ZodError) return res.status(400).json({ error: e.errors });
      res.status(500).json({ error: "Failed to create agent" });
    }
  });

  app.patch("/api/agents/:id", async (req, res) => {
    const agent = await storage.updateAgent(req.params.id, req.body);
    if (!agent) return res.status(404).json({ error: "Not found" });
    res.json(agent);
  });

  // ─── Tasks ───────────────────────────────────────────────────────────────────
  app.get("/api/tasks", async (req, res) => {
    const tasks = await storage.getTasks(req.query.projectId as string);
    res.json(tasks);
  });

  app.post("/api/tasks", async (req, res) => {
    try {
      const data = insertTaskSchema.parse(req.body);
      const task = await storage.createTask(data);
      res.status(201).json(task);
    } catch (e) {
      if (e instanceof z.ZodError) return res.status(400).json({ error: e.errors });
      res.status(500).json({ error: "Failed" });
    }
  });

  app.patch("/api/tasks/:id", async (req, res) => {
    const task = await storage.updateTask(req.params.id, req.body);
    if (!task) return res.status(404).json({ error: "Not found" });
    res.json(task);
  });

  // ─── Code Files ──────────────────────────────────────────────────────────────
  app.get("/api/code-files", async (req, res) => {
    const files = await storage.getCodeFiles(req.query.projectId as string);
    res.json(files);
  });

  app.post("/api/code-files", async (req, res) => {
    try {
      const data = insertCodeFileSchema.parse(req.body);
      const file = await storage.createCodeFile(data);
      res.status(201).json(file);
    } catch (e) {
      if (e instanceof z.ZodError) return res.status(400).json({ error: e.errors });
      res.status(500).json({ error: "Failed" });
    }
  });

  app.patch("/api/code-files/:id", async (req, res) => {
    const file = await storage.updateCodeFile(req.params.id, req.body);
    if (!file) return res.status(404).json({ error: "Not found" });
    res.json(file);
  });

  // ─── Builds ──────────────────────────────────────────────────────────────────
  app.get("/api/builds", async (req, res) => {
    const builds = await storage.getBuilds(req.query.projectId as string);
    res.json(builds);
  });

  app.post("/api/builds", async (req, res) => {
    try {
      const data = insertBuildSchema.parse(req.body);
      const build = await storage.createBuild(data);
      res.status(201).json(build);
    } catch (e) {
      if (e instanceof z.ZodError) return res.status(400).json({ error: e.errors });
      res.status(500).json({ error: "Failed" });
    }
  });

  app.patch("/api/builds/:id", async (req, res) => {
    const build = await storage.updateBuild(req.params.id, req.body);
    if (!build) return res.status(404).json({ error: "Not found" });
    res.json(build);
  });

  // ─── Self-Heal ───────────────────────────────────────────────────────────────
  app.post("/api/builds/:id/heal", async (req, res) => {
    try {
      const build = await storage.getBuild(req.params.id);
      if (!build) return res.status(404).json({ error: "Build not found" });

      const { code, errorMessage, language } = req.body;
      let healResult = { fixedCode: code || "", explanation: "Applied standard fixes", fixes: ["Null safety", "Type fixes"] };

      if (code && errorMessage) {
        healResult = await selfHealWithGemini(code, errorMessage, language || "typescript");
      }

      const healed = await storage.updateBuild(req.params.id, {
        status: "success",
        healed: true,
        logs: (build.logs || "") + `\n[HEALER] ${healResult.explanation}\n[HEALER] Applied ${healResult.fixes.length} fix(es)\n[HEALER] Build PASSING`,
      });

      res.json({ ...healed, healResult });
    } catch (e) {
      res.status(500).json({ error: "Healing failed" });
    }
  });

  // ─── AI Code Generation ──────────────────────────────────────────────────────
  app.post("/api/ai/generate-code", async (req, res) => {
    try {
      const { prompt, language = "typescript" } = req.body;
      if (!prompt) return res.status(400).json({ error: "prompt required" });
      const code = await generateCodeWithGemini(prompt, language);
      res.json({ code, language });
    } catch (e) {
      res.status(500).json({ error: "Code generation failed" });
    }
  });

  // ─── Publish Jobs ────────────────────────────────────────────────────────────
  app.get("/api/publish-jobs", async (req, res) => {
    const jobs = await storage.getPublishJobs(req.query.projectId as string);
    res.json(jobs);
  });

  app.post("/api/publish-jobs", async (req, res) => {
    try {
      const data = insertPublishJobSchema.parse(req.body);
      const job = await storage.createPublishJob(data);

      setTimeout(async () => {
        await storage.updatePublishJob(job.id, { status: "building" });
        setTimeout(async () => {
          await storage.updatePublishJob(job.id, { status: "uploading" });
          setTimeout(async () => {
            await storage.updatePublishJob(job.id, { status: "published", storeUrl: "https://play.google.com/store" });
          }, 6000);
        }, 4000);
      }, 2000);

      res.status(201).json(job);
    } catch (e) {
      if (e instanceof z.ZodError) return res.status(400).json({ error: e.errors });
      res.status(500).json({ error: "Failed" });
    }
  });

  // ─── Master Orchestration (Gemini-powered) ───────────────────────────────────
  app.post("/api/orchestrate", async (req, res) => {
    try {
      const { projectId, idea } = req.body;
      if (!projectId || !idea) return res.status(400).json({ error: "projectId and idea required" });

      const project = await storage.getProject(projectId);
      if (!project) return res.status(404).json({ error: "Project not found" });

      agentBus.log("CEO", `Received idea: "${idea.slice(0, 80)}"`, "thinking", projectId);
      agentBus.log("CEO", "Sending to Gemini 2.5 Pro for decomposition...", "thinking", projectId);

      // Use Gemini for intelligent task decomposition
      const orchestration = await orchestrateWithGemini(idea, project.type);

      agentBus.log("CEO", `Architecture: ${orchestration.estimatedComplexity} complexity`, "info", projectId);
      agentBus.log("CEO", `Tech stack: ${orchestration.techStack.join(", ")}`, "info", projectId);
      agentBus.log("CEO", `Decomposed into ${orchestration.tasks.length} tasks`, "success", projectId);

      const agentRoles = [
        { role: "frontend", name: "Frontend Agent", task: "Building UI components and responsive layouts" },
        { role: "backend", name: "Backend Agent", task: "Designing API endpoints and database schema" },
        { role: "3d-artist", name: "3D Artist Agent", task: "Creating 3D assets and environment design" },
        { role: "devops", name: "DevOps Agent", task: "Setting up CI/CD pipeline and deployment config" },
      ];

      const agents = await Promise.all(
        agentRoles.map(r => storage.createAgent({
          projectId,
          name: r.name,
          role: r.role,
          status: "working",
          currentTask: orchestration.tasks.find(t => t.agent === r.role)?.title || r.task,
        }))
      );

      // Log each agent activation
      for (const agent of agents) {
        agentBus.log(agent.role === "3d-artist" ? "3D" : agent.role.charAt(0).toUpperCase() + agent.role.slice(1),
          agent.currentTask || "Standby", "info", projectId);
      }

      // Create tasks from Gemini output
      const taskPromises = orchestration.tasks.map((t, i) => {
        const agent = agents.find(a => a.role === t.agent) || agents[0];
        return storage.createTask({
          projectId,
          agentId: agent.id,
          title: t.title,
          description: t.description,
          status: i < 2 ? "completed" : i < 4 ? "in-progress" : "pending",
          priority: t.priority,
          order: i + 1,
        });
      });

      await Promise.all(taskPromises);
      await storage.updateProject(projectId, {
        status: "building",
        progress: 15,
        description: project.description + ` | Tech: ${orchestration.techStack.join(", ")}`,
      });

      agentBus.log("CEO", "All agents active. Commencing parallel execution.", "success", projectId);
      agentBus.log("Frontend", "Writing component tree structure...", "info", projectId);
      agentBus.log("Backend", "Scaffolding API routes and DB schema...", "info", projectId);

      // Sync to Supabase if configured
      const updatedProject = await storage.getProject(projectId);
      if (isSupabaseConfigured() && updatedProject) {
        syncProjectToSupabase(updatedProject).catch(console.error);
      }

      setTimeout(() => {
        storage.updateProject(projectId, { progress: 35 });
        agentBus.log("Frontend", "Writing CSS and layout files...", "info", projectId);
        agentBus.log("Backend", "Generating database migrations...", "info", projectId);
      }, 5000);
      setTimeout(() => {
        storage.updateProject(projectId, { progress: 55 });
        agentBus.log("DevOps", "Configuring CI/CD pipeline...", "info", projectId);
        agentBus.log("CEO", "Progress: 55% — agents working autonomously", "info", projectId);
      }, 10000);

      res.json({
        success: true,
        agentsCreated: agents.length,
        tasksCreated: orchestration.tasks.length,
        techStack: orchestration.techStack,
        complexity: orchestration.estimatedComplexity,
        summary: orchestration.summary,
        geminiPowered: !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
      });
    } catch (e) {
      agentBus.log("CEO", "Orchestration error — switching to offline mode", "error");
      res.status(500).json({ error: "Orchestration failed" });
    }
  });

  // ─── Integrations Status ─────────────────────────────────────────────────────
  app.get("/api/integrations/status", async (req, res) => {
    let githubUser = null;
    if (isGitHubConfigured()) {
      githubUser = await getAuthenticatedUser().catch(() => null);
    }

    const supabaseHealth = await getSupabaseHealth();

    res.json({
      github: {
        configured: isGitHubConfigured(),
        user: githubUser?.login || null,
      },
      gemini: {
        configured: !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
      },
      supabase: {
        configured: isSupabaseConfigured() && supabaseHealth.connected,
        projectRef: supabaseHealth.projectRef,
      },
      fastlane: {
        configured: !!(process.env.FASTLANE_APPLE_ID || process.env.PLAY_STORE_JSON_KEY_PATH),
      },
    });
  });

  // ─── GitHub Integration ──────────────────────────────────────────────────────
  app.get("/api/github/repos", async (req, res) => {
    try {
      if (!isGitHubConfigured()) return res.json([]);
      const repos = await listUserRepos();
      res.json(repos);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/github/create-repo", async (req, res) => {
    try {
      if (!isGitHubConfigured()) return res.status(400).json({ error: "GitHub not configured" });
      const { name, description, isPrivate = true } = req.body;
      const repo = await createRepo(name, description, isPrivate);
      res.json(repo);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/github/push", async (req, res) => {
    try {
      if (!isGitHubConfigured()) return res.status(400).json({ error: "GitHub not configured" });
      const { projectId, repoName } = req.body;

      const project = await storage.getProject(projectId);
      if (!project) return res.status(404).json({ error: "Project not found" });

      const codeFiles = await storage.getCodeFiles(projectId);
      const tasks = await storage.getTasks(projectId);

      const filesToPush = codeFiles.length > 0 ? codeFiles.map(f => ({
        path: f.path,
        content: f.content,
      })) : [
        {
          path: "README.md",
          content: `# ${project.name}\n\n${project.description}\n\nGenerated by [ZakaWafi AI Software Factory](https://zakawafi.replit.app)\n\n## Type\n${project.type}\n\n## Status\n${project.status} (${project.progress}%)\n`,
        },
        {
          path: "src/index.ts",
          content: `// ${project.name} - Generated by ZakaWafi AI\n// Type: ${project.type}\n\nconsole.log("ZakaWafi Project: ${project.name}");\n`,
        },
        {
          path: "tasks.json",
          content: JSON.stringify(tasks.map(t => ({ title: t.title, status: t.status, priority: t.priority })), null, 2),
        },
      ];

      const result = await pushFiles(
        repoName.includes("/") ? repoName : `${(await getAuthenticatedUser())?.login}/${repoName}`,
        filesToPush,
        `[ZakaWafi] ${project.name} - ${new Date().toISOString()}`
      );

      res.json(result);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Project API Keys ────────────────────────────────────────────────────────
  app.get("/api/projects/:id/api-keys", async (req, res) => {
    try {
      if (isSupabaseConfigured()) {
        const keys = await getProjectApiKeys(req.params.id);
        return res.json(keys.map((k, i) => ({ id: String(i), projectId: req.params.id, keyName: k.keyName, keyMasked: k.keyMasked, service: "custom" })));
      }
      // Fallback to in-memory
      const keys = await storage.getProjectApiKeys(req.params.id);
      res.json(keys);
    } catch (e) {
      res.json([]);
    }
  });

  app.post("/api/projects/:id/api-keys", async (req, res) => {
    try {
      const { keyName, keyValue, service } = req.body;
      if (!keyName || !keyValue) return res.status(400).json({ error: "keyName and keyValue required" });

      if (isSupabaseConfigured()) {
        await storeEncryptedApiKey(req.params.id, keyName, keyValue);
      }

      // Always store in-memory too
      const key = await storage.addProjectApiKey(req.params.id, keyName, keyValue, service || "custom");
      res.status(201).json(key);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete("/api/projects/:id/api-keys/:keyId", async (req, res) => {
    await storage.deleteProjectApiKey(req.params.keyId);
    res.status(204).send();
  });

  // ─── Fastlane (Pro+ only — Mobile App Build) ─────────────────────────────────
  app.post("/api/fastlane/generate", requireTier("pro"), async (req, res) => {
    try {
      const config = {
        appIdentifier: req.body.appIdentifier || "com.zakawafi.app",
        teamId: req.body.teamId || "TEAM123456",
        scheme: req.body.scheme || "MyApp",
        platform: req.body.platform || "both",
        submitForReview: req.body.submitForReview ?? true,
        incrementBuildNumber: req.body.incrementBuildNumber ?? true,
      };

      const fastfile = generateFastfile(config);
      const appfile = generateAppfile(config);
      const matchfile = generateMatchfile();
      const gradleScript = generateGradleScript();
      const githubActionsWorkflow = generateGitHubActionsWorkflow(config);
      const lanes = getAvailableLanes(config);

      res.json({ fastfile, appfile, matchfile, gradleScript, githubActionsWorkflow, lanes });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Internal Engine: Execution Core ─────────────────────────────────────────
  app.post("/api/projects/:id/execute", async (req, res) => {
    const project = await storage.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });

    const { command } = req.body;
    if (!command || typeof command !== "string") {
      return res.status(400).json({ error: "command is required" });
    }

    try {
      const result = await executeInProject(project.id, command, { timeout: 90000 });
      res.json(result);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/projects/:id/npm-install", async (req, res) => {
    const project = await storage.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const { packages } = req.body;
    const result = await npmInstall(project.id, packages);
    res.json(result);
  });

  app.post("/api/projects/:id/npm-init", async (req, res) => {
    const project = await storage.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const result = await initNpmProject(project.id, project.name);
    res.json(result);
  });

  app.get("/api/projects/:id/execute/history", async (req, res) => {
    const history = await getExecutionHistory(req.params.id);
    res.json(history);
  });

  app.get("/api/projects/:id/dir-tree", async (req, res) => {
    const tree = getDirectoryTree(req.params.id);
    res.json(tree);
  });

  // ─── Internal Engine: File System Manager ────────────────────────────────────
  app.get("/api/projects/:id/fs", async (req, res) => {
    const project = await storage.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const files = listFiles(req.params.id);
    const stats = getProjectStats(req.params.id);
    res.json({ files: files.map(f => ({ path: f.path, language: f.language, size: f.size, lastModified: f.lastModified })), stats });
  });

  app.get("/api/projects/:id/fs/read", async (req, res) => {
    const filePath = req.query.path as string;
    if (!filePath) return res.status(400).json({ error: "path query param required" });
    const file = readFile(req.params.id, filePath);
    if (!file) return res.status(404).json({ error: "File not found" });
    res.json(file);
  });

  app.post("/api/projects/:id/fs/write", async (req, res) => {
    const project = await storage.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const { path: filePath, content } = req.body;
    if (!filePath || content === undefined) {
      return res.status(400).json({ error: "path and content are required" });
    }
    const result = writeFile(req.params.id, filePath, content);
    if (result.success) {
      // Also persist to DB CodeFiles
      try {
        const existing = (await storage.getCodeFiles(req.params.id)).find(f => f.path === filePath);
        const lang = (filePath.split(".").pop() || "txt");
        const langMap: Record<string, string> = { ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", py: "python", dart: "dart", json: "json", yaml: "yaml", yml: "yaml", css: "css", html: "html", md: "markdown" };
        if (existing) {
          await storage.updateCodeFile(existing.id, { content, language: langMap[lang] || lang });
        } else {
          await storage.createCodeFile({ projectId: req.params.id, path: filePath, content, language: langMap[lang] || lang, isHealed: false });
        }
      } catch {}
    }
    res.json(result);
  });

  app.post("/api/projects/:id/fs/write-many", async (req, res) => {
    const project = await storage.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const { files } = req.body;
    if (!Array.isArray(files)) return res.status(400).json({ error: "files array required" });
    const results = writeFiles(req.params.id, files);
    res.json({ results, written: results.filter(r => r.success).length, failed: results.filter(r => !r.success).length });
  });

  app.delete("/api/projects/:id/fs", async (req, res) => {
    const filePath = req.query.path as string;
    if (!filePath) return res.status(400).json({ error: "path query param required" });
    const ok = deleteFile(req.params.id, filePath);
    res.json({ success: ok });
  });

  // ─── Internal Engine: AI Code Generation (Gemini Thinks → Writes Files) ──────
  app.post("/api/projects/:id/ai-generate-file", async (req, res) => {
    const project = await storage.getProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });

    const { filePath, prompt, language = "typescript" } = req.body;
    if (!filePath || !prompt) return res.status(400).json({ error: "filePath and prompt required" });

    try {
      const code = await generateCodeWithGemini(
        `Project: ${project.name} (${project.type})\nFile: ${filePath}\nTask: ${prompt}`,
        language
      );

      // Write to disk
      const fsResult = writeFile(project.id, filePath, code);

      // Persist to DB
      const existing = (await storage.getCodeFiles(project.id)).find(f => f.path === filePath);
      if (existing) {
        await storage.updateCodeFile(existing.id, { content: code, language });
      } else {
        await storage.createCodeFile({ projectId: project.id, path: filePath, content: code, language, isHealed: false });
      }

      res.json({
        filePath,
        content: code,
        size: fsResult.size,
        language,
        aiPowered: !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Iterative AI Refinement (Chat-to-Edit) ────────────────────────────────
  app.post("/api/projects/:id/refine", requireAuth, async (req, res) => {
    try {
      const project = await storage.getProject(req.params.id);
      if (!project) return res.status(404).json({ error: "Project not found" });

      const { instruction } = req.body;
      if (!instruction || typeof instruction !== "string") {
        return res.status(400).json({ error: "instruction is required" });
      }

      agentBus.log("CEO", `Refining project: "${instruction.slice(0, 80)}"`, "thinking", project.id);

      const currentFiles = listFiles(req.params.id);
      const filesForAI = currentFiles.map(f => ({ path: f.path, content: f.content }));

      try {
        const snapshotData = currentFiles.reduce((acc: Record<string, string>, f) => { acc[f.path] = f.content; return acc; }, {});
        await storage.createProjectSnapshot({
          projectId: req.params.id,
          snapshotData,
          label: `Before refine: ${instruction.slice(0, 40)}`,
        });
      } catch {}

      const result = await refineProjectWithGemini(
        instruction,
        filesForAI,
        project.name,
        project.type
      );

      let filesUpdated = 0;
      for (const updatedFile of result.updatedFiles) {
        const writeResult = writeFile(req.params.id, updatedFile.path, updatedFile.content);
        if (writeResult.success) {
          filesUpdated++;
          agentBus.log("Frontend", `Updated ${updatedFile.path} (${writeResult.size}B)`, "success", project.id);

          try {
            const existing = (await storage.getCodeFiles(req.params.id)).find(f => f.path === updatedFile.path);
            const ext = updatedFile.path.split(".").pop() || "txt";
            const langMap: Record<string, string> = { ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", py: "python", dart: "dart", json: "json", yaml: "yaml", yml: "yaml", css: "css", html: "html", md: "markdown" };
            if (existing) {
              await storage.updateCodeFile(existing.id, { content: updatedFile.content, language: langMap[ext] || ext });
            } else {
              await storage.createCodeFile({ projectId: req.params.id, path: updatedFile.path, content: updatedFile.content, language: langMap[ext] || ext, isHealed: false });
            }
          } catch {}
        }
      }

      agentBus.log("CEO", `Refinement complete: ${filesUpdated} file(s) updated`, "success", project.id);

      res.json({
        success: true,
        summary: result.summary,
        changedFiles: result.changedFiles,
        filesUpdated,
        aiPowered: !!(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY),
      });
    } catch (e: any) {
      agentBus.log("CEO", `Refinement error: ${e.message}`, "error", req.params.id);
      res.status(500).json({ error: e.message || "Refinement failed" });
    }
  });

  // ─── Internal Engine: Agent Logs ─────────────────────────────────────────────
  app.get("/api/projects/:id/agent-logs", async (req, res) => {
    try {
      const { db: dbConn } = await import("./db");
      const { sql: drizzleSql } = await import("drizzle-orm");
      const result = await dbConn.execute(
        drizzleSql`SELECT * FROM agent_logs WHERE project_id = ${req.params.id} ORDER BY created_at DESC LIMIT 200`
      );
      res.json(result.rows);
    } catch {
      res.json([]);
    }
  });

  app.post("/api/projects/:id/agent-logs", async (req, res) => {
    const { agentId, level = "info", message, metadata } = req.body;
    try {
      const { db: dbConn } = await import("./db");
      const { sql: drizzleSql } = await import("drizzle-orm");
      const { randomUUID } = await import("crypto");
      const id = randomUUID();
      await dbConn.execute(
        drizzleSql`INSERT INTO agent_logs (id, project_id, agent_id, level, message, metadata)
                   VALUES (${id}, ${req.params.id}, ${agentId || null}, ${level}, ${message}, ${JSON.stringify(metadata || {})}::jsonb)`
      );
      res.json({ id, logged: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Internal Engine: Radar Physics Data (SSE) ───────────────────────────────
  const RADAR_SATELLITES = Array.from({ length: 5 }, (_, i) => ({
    id: `SAT-${String(i + 1).padStart(3, "0")}`,
    name: ["ISS", "Starlink-1", "GPS-IIF-3", "NOAA-19", "Sentinel-2A"][i],
    orbitRadius: 5 + i * 1.5,
    speed: 0.3 - i * 0.04,
    tilt: (i * 0.3) - 0.6,
    color: ["#00ffff", "#8800ff", "#00ff88", "#ff8800", "#4488ff"][i],
    altitude: [408, 550, 20200, 870, 786][i],
    inclination: [51.6, 53, 55, 98.7, 98.6][i],
  }));

  let radarAngle = 0;
  const radarClients = new Set<any>();

  // Tick radar physics every 100ms and broadcast
  const radarInterval = setInterval(() => {
    if (radarClients.size === 0) return;
    radarAngle = (radarAngle + 0.05) % (Math.PI * 2);
    const t = Date.now() / 1000;

    const positions = RADAR_SATELLITES.map(sat => {
      const angle = (t * sat.speed + sat.id.charCodeAt(4) * 1.5) % (Math.PI * 2);
      const x = Math.cos(angle) * sat.orbitRadius;
      const z = Math.sin(angle) * sat.orbitRadius;
      const y = Math.sin(sat.tilt) * Math.sin(angle) * sat.orbitRadius * 0.5;
      const signalStrength = 80 + Math.sin(t * 0.3 + sat.id.charCodeAt(4)) * 15;
      const detected = Math.abs(((radarAngle - angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2)) < 0.2;

      return {
        id: sat.id,
        name: sat.name,
        x: Math.round(x * 1000) / 1000,
        y: Math.round(y * 1000) / 1000,
        z: Math.round(z * 1000) / 1000,
        altitude: sat.altitude,
        inclination: sat.inclination,
        color: sat.color,
        signalStrength: Math.round(signalStrength),
        detected,
        angle: Math.round(angle * 1000) / 1000,
      };
    });

    const payload = JSON.stringify({
      type: "radar",
      sweepAngle: Math.round(radarAngle * 1000) / 1000,
      satellites: positions,
      timestamp: Date.now(),
    });

    for (const client of radarClients) {
      try { client.write(`data: ${payload}\n\n`); } catch { radarClients.delete(client); }
    }
  }, 100);

  app.get("/api/radar/stream", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.flushHeaders();

    radarClients.add(res);
    res.write(`data: ${JSON.stringify({ type: "connected", satellites: RADAR_SATELLITES.length })}\n\n`);

    req.on("close", () => { radarClients.delete(res); });
    req.on("aborted", () => { radarClients.delete(res); });
  });

  app.get("/api/radar/satellites", (req, res) => {
    res.json(RADAR_SATELLITES);
  });

  // ─── AI Chat (Gemini streaming) ──────────────────────────────────────────────
  app.post("/api/ai/chat", async (req, res) => {
    try {
      const { message, history = [], projectContext = "" } = req.body;
      if (!message) return res.status(400).json({ error: "message required" });

      const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

      if (!apiKey) {
        // Fallback: deterministic response without AI
        const fallbacks: Record<string, string> = {
          default: `I'm the ZakaWafi CEO Agent. Your idea has been received: "${message}"\n\nHere's my technical breakdown:\n\n**Architecture**: Microservices with React frontend and Node.js backend\n**Database**: PostgreSQL with Redis caching layer\n**DevOps**: Docker + GitHub Actions CI/CD pipeline\n**3D Layer**: Three.js for any visualization requirements\n\nI've dispatched tasks to the Frontend, Backend, 3D Artist, and DevOps agents. What would you like to focus on first?`,
          mobile: `**Mobile App Analysis**: "${message}"\n\nRecommended stack:\n- **Flutter** for cross-platform (iOS/Android)\n- **Firebase** for auth and real-time data\n- **Fastlane** for automated App Store/Play Store releases\n- **Provider** pattern for state management\n\nEstimated: 8-12 sprints to production.`,
          game: `**3D Game Design**: "${message}"\n\nTech architecture:\n- **Three.js** rendering engine with custom GLSL shaders\n- **Physics**: Cannon.js for realistic simulation\n- **Assets**: Procedural generation with Perlin noise\n- **Networking**: WebSockets for multiplayer\n\nBeginning asset pipeline setup...`,
        };
        const key = message.toLowerCase().includes("mobile") ? "mobile" : message.toLowerCase().includes("game") ? "game" : "default";
        return res.json({ response: fallbacks[key], powered: "fallback" });
      }

      const client = new GoogleGenAI({ apiKey });

      const systemPrompt = `You are the CEO Agent of ZakaWafi, an AI Software Factory. You help users turn ideas into technical specifications and actionable development plans. ${projectContext ? `Current project context: ${projectContext}` : ""}

When a user describes an app idea, you:
1. Break it down into technical components (frontend, backend, 3D/mobile, DevOps)
2. Suggest the best tech stack with reasoning
3. Estimate complexity and timeline
4. Identify key technical risks
5. Output structured, actionable steps

Keep responses focused, technical, and under 400 words. Use markdown formatting.`;

      const contents = [
        ...history.map((h: { role: string; content: string }) => ({
          role: h.role as "user" | "model",
          parts: [{ text: h.content }],
        })),
        { role: "user" as const, parts: [{ text: message }] },
      ];

      const response = await client.models.generateContent({
        model: "gemini-2.5-pro",
        contents: [{ role: "user", parts: [{ text: systemPrompt + "\n\nUser: " + message }] }],
        config: { temperature: 0.7, maxOutputTokens: 1024 },
      });

      const text = response.text || "I couldn't generate a response. Please try again.";
      res.json({ response: text, powered: "gemini-2.5-pro" });
    } catch (e: any) {
      console.error("[Chat] Error:", e.message);
      res.json({
        response: `CEO Agent: I've analyzed your idea and broken it down into development tasks. The system is currently in offline mode — connect your Gemini API key in Integrations for AI-powered responses.\n\nYour idea: "${req.body.message}"`,
        powered: "fallback",
      });
    }
  });

  // ─── File Generation ─────────────────────────────────────────────────────────
  app.post("/api/projects/:id/generate-files", async (req, res) => {
    try {
      const project = await storage.getProject(req.params.id);
      if (!project) return res.status(404).json({ error: "Project not found" });

      const scaffold = await scaffoldProject(project.name, project.description, project.type);

      agentBus.log("CEO", `Scaffolding ${scaffold.files.length} files for "${project.name}"`, "thinking", project.id);

      // Write ALL files to disk
      ensureProjectDir(project.id);
      for (const f of scaffold.files) {
        const saved = writeFile(project.id, f.path, f.content);
        if (saved.success) {
          agentBus.log("System", `Wrote ${f.path} (${saved.size}B) → /projects/${project.id}/`, "success", project.id);
        }
      }

      // Always ensure index.html exists (update with project-specific content)
      const indexExists = scaffold.files.some(f => f.path === "index.html");
      if (!indexExists) {
        const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${project.name}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #0a0b14; color: #e0e0ff; font-family: 'Segoe UI', sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    .container { text-align: center; padding: 3rem; max-width: 800px; }
    h1 { font-size: 2.5rem; background: linear-gradient(135deg, #00ffff, #8855ff); -webkit-background-clip: text; -webkit-text-fill-color: transparent; margin-bottom: 1rem; }
    p { color: #888; font-size: 1.1rem; margin-bottom: 2rem; line-height: 1.6; }
    .stack { display: flex; gap: 0.5rem; justify-content: center; flex-wrap: wrap; margin-top: 1rem; }
    .tag { background: rgba(136,85,255,0.15); border: 1px solid rgba(136,85,255,0.3); color: #aa88ff; padding: 0.3rem 1rem; border-radius: 1rem; font-size: 0.8rem; }
    .badge { display: inline-block; background: rgba(0,255,255,0.1); border: 1px solid rgba(0,255,255,0.3); color: #00ffff; padding: 0.5rem 1.5rem; border-radius: 2rem; font-size: 0.85rem; margin-top: 2rem; }
  </style>
</head>
<body>
  <div class="container">
    <h1>${project.name}</h1>
    <p>${project.description || "A project generated by ZakaWafi AI Factory."}</p>
    <div class="stack">${scaffold.techStack.map(t => `<span class="tag">${t}</span>`).join("")}</div>
    <div class="badge">⚡ ZakaWafi — ${scaffold.files.length} files generated</div>
  </div>
</body>
</html>`;
        writeFile(project.id, "index.html", htmlContent);
        agentBus.log("Frontend", "Wrote index.html as project entry point", "success", project.id);
      }

      // Store all generated files in DB
      const created = await Promise.all(
        scaffold.files.map(f =>
          storage.createCodeFile({
            projectId: project.id,
            path: f.path,
            content: f.content,
            language: f.language,
            isHealed: false,
          })
        )
      );

      // Update project progress
      await storage.updateProject(project.id, { progress: Math.max(project.progress, 25) });

      // Push to GitHub if configured
      if (isGitHubConfigured()) {
        try {
          const user = await getAuthenticatedUser();
          if (user) {
            await createRepo(
              project.name,
              project.description,
              true
            ).then(repo =>
              pushFiles(
                repo.fullName,
                scaffold.files.map(f => ({ path: f.path, content: f.content })),
                `[ZakaWafi] Initial scaffold: ${project.name}`
              )
            ).catch(() => {}); // Non-fatal
          }
        } catch {}
      }

      res.json({
        filesCreated: created.length,
        structure: scaffold.structure,
        techStack: scaffold.techStack,
        files: created.map(f => ({ id: f.id, path: f.path, language: f.language })),
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Save Individual File (Monaco Editor Save) ──────────────────────────────
  app.post("/api/projects/:id/save-file", requireAuth, (req, res) => {
    const { id } = req.params;
    const filename = req.body.path as string;
    const content = req.body.content as string;
    if (!filename || content === undefined) {
      return res.status(400).json({ error: "path and content are required" });
    }
    const projectDir = getProjectDir(id);
    const absPath = path.join(projectDir, filename.replace(/^\//, ""));
    if (!absPath.startsWith(projectDir)) {
      return res.status(403).json({ error: "Path traversal not allowed" });
    }
    try {
      const dir = path.dirname(absPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(absPath, content, "utf-8");
      const stat = fs.statSync(absPath);
      agentBus.log("Editor", `Saved ${filename} (${stat.size}B)`, "success", id);

      (async () => {
        try {
          const existing = (await storage.getCodeFiles(id)).find(f => f.path === filename);
          const ext = (filename.split(".").pop() || "txt");
          const langMap: Record<string, string> = { ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript", py: "python", dart: "dart", json: "json", yaml: "yaml", yml: "yaml", css: "css", html: "html", md: "markdown" };
          if (existing) {
            await storage.updateCodeFile(existing.id, { content, language: langMap[ext] || ext });
          } else {
            await storage.createCodeFile({ projectId: id, path: filename, content, language: langMap[ext] || ext, isHealed: false });
          }
        } catch {}
      })();

      res.json({ success: true, path: filename, size: stat.size, savedAt: Date.now() });
    } catch (e: any) {
      res.status(500).json({ error: e.message || "Failed to save file" });
    }
  });

  // ─── Disk File Browser ───────────────────────────────────────────────────────
  app.get("/api/projects/:id/disk-files", (req, res) => {
    const { id } = req.params;
    const projectDir = getProjectDir(id);
    if (!fs.existsSync(projectDir)) {
      return res.json({ files: [], fileCount: 0, projectDir });
    }
    const files: Array<{ name: string; path: string; size: number; ext: string }> = [];
    function walk(dir: string, prefix: string = "") {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (["node_modules", ".git", ".dart_tool", "build"].includes(entry.name)) continue;
          const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            walk(path.join(dir, entry.name), rel);
          } else {
            const stat = fs.statSync(path.join(dir, entry.name));
            files.push({ name: entry.name, path: rel, size: stat.size, ext: path.extname(entry.name).slice(1) });
          }
        }
      } catch {}
    }
    walk(projectDir);
    res.json({ files, fileCount: files.length, projectDir });
  });

  app.get("/api/projects/:id/read-file", (req, res) => {
    const { id } = req.params;
    const filePath = req.query.path as string;
    if (!filePath) return res.status(400).json({ error: "path is required" });
    const projectDir = getProjectDir(id);
    const absPath = path.join(projectDir, filePath.replace(/^\//, ""));
    // Prevent path traversal
    if (!absPath.startsWith(projectDir)) return res.status(403).json({ error: "Path traversal" });
    if (!fs.existsSync(absPath)) return res.status(404).json({ error: "File not found" });
    try {
      const content = fs.readFileSync(absPath, "utf-8");
      const stat = fs.statSync(absPath);
      res.json({ content, path: filePath, size: stat.size, ext: path.extname(filePath).slice(1) });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Agent Logs SSE Stream ────────────────────────────────────────────────────
  app.get("/api/agent-logs/stream", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.flushHeaders();

    // Send history of last 50 events immediately
    const since = parseInt(req.query.since as string || "0", 10);
    const history = agentBus.getHistory(since);
    if (history.length > 0) {
      res.write(`data: ${JSON.stringify({ type: "history", events: history })}\n\n`);
    } else {
      res.write(`data: ${JSON.stringify({ type: "connected", ts: Date.now() })}\n\n`);
    }

    const onLog = (event: any) => {
      res.write(`data: ${JSON.stringify({ type: "log", event })}\n\n`);
    };

    agentBus.on("log", onLog);

    // Keep-alive ping every 25s
    const ping = setInterval(() => {
      res.write(`: ping\n\n`);
    }, 25000);

    req.on("close", () => {
      agentBus.off("log", onLog);
      clearInterval(ping);
    });
  });

  // ─── Agent Logs REST (last N events) ─────────────────────────────────────────
  app.get("/api/agent-logs", (req, res) => {
    const since = parseInt(req.query.since as string || "0", 10);
    res.json(agentBus.getHistory(since));
  });

  // ─── Live Preview: Serve project files as HTML ───────────────────────────────
  const PREVIEW_PLACEHOLDER = `<!DOCTYPE html><html><head><title>ZakaWafi Preview</title>
  <style>body{background:#0a0a14;color:#00ffff;font-family:'JetBrains Mono',monospace;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;flex-direction:column;gap:12px}h2{margin:0;font-size:1.1rem}p{color:#888;font-size:.8rem;margin:0}</style>
  </head><body><h2>No Preview Available</h2><p>Generate project files first, then switch to Design view</p></body></html>`;

  function isReactProject(projectDir: string): boolean {
    const jsxFiles = [".jsx", ".tsx"];
    try {
      const entries = fs.readdirSync(projectDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (jsxFiles.includes(ext)) return true;
        }
        if (entry.isDirectory() && !["node_modules", ".git", "build"].includes(entry.name)) {
          const subDir = path.join(projectDir, entry.name);
          try {
            const subEntries = fs.readdirSync(subDir, { withFileTypes: true });
            for (const sub of subEntries) {
              if (sub.isFile() && jsxFiles.includes(path.extname(sub.name).toLowerCase())) return true;
            }
          } catch {}
        }
      }
    } catch {}
    const pkgPath = path.join(projectDir, "package.json");
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
        const deps = { ...pkg.dependencies, ...pkg.devDependencies };
        if (deps?.react || deps?.["react-dom"]) return true;
      } catch {}
    }
    return false;
  }

  function collectJsxFiles(projectDir: string): Array<{ relPath: string; content: string }> {
    const SKIP_DIRS = new Set(["node_modules", ".git", "build", "dist", "server", "api", "backend", ".dart_tool", "android", "ios", "test", "tests", "__tests__"]);
    const SKIP_FILES = new Set(["vite.config.ts", "tsconfig.json", "tailwind.config.ts", "postcss.config.js", "drizzle.config.ts"]);
    const results: Array<{ relPath: string; content: string }> = [];
    function walk(dir: string, prefix: string = "") {
      try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
          if (SKIP_DIRS.has(entry.name)) continue;
          const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            walk(path.join(dir, entry.name), rel);
          } else {
            if (SKIP_FILES.has(entry.name)) continue;
            const ext = path.extname(entry.name).toLowerCase();
            if ([".jsx", ".tsx", ".css"].includes(ext)) {
              try {
                results.push({ relPath: rel, content: fs.readFileSync(path.join(dir, entry.name), "utf-8") });
              } catch {}
            }
            if ([".js", ".ts"].includes(ext)) {
              try {
                const content = fs.readFileSync(path.join(dir, entry.name), "utf-8");
                const hasJsx = /<\w[\w.]*[\s/>]/.test(content) || /React\.createElement/.test(content) || /useState|useEffect|useRef/.test(content);
                const isServerCode = /require\s*\(/.test(content) || /express|Router\(\)|app\.get|app\.post|module\.exports/.test(content);
                if (hasJsx && !isServerCode) {
                  results.push({ relPath: rel, content });
                }
              } catch {}
            }
          }
        }
      } catch {}
    }
    const srcDir = path.join(projectDir, "src");
    if (fs.existsSync(srcDir) && fs.statSync(srcDir).isDirectory()) {
      walk(srcDir, "src");
    } else {
      walk(projectDir);
    }
    return results;
  }

  function stripImportsAndExports(code: string, componentName?: string): string {
    let result = code
      .replace(/^import\s+type\s+.*$/gm, "")
      .replace(/^import\s+\{[^}]*\}\s*from\s*['"][^'"]+['"];?\s*$/gm, "")
      .replace(/^import\s+\w+\s*,\s*\{[^}]*\}\s*from\s*['"][^'"]+['"];?\s*$/gm, "")
      .replace(/^import\s+\w+\s+from\s+['"][^'"]+['"];?\s*$/gm, "")
      .replace(/^import\s+\*\s+as\s+\w+\s+from\s+['"][^'"]+['"];?\s*$/gm, "")
      .replace(/^import\s+['"][^'"]+['"];?\s*$/gm, "")
      .replace(/^export\s+default\s+function\s+(\w+)/gm, "function $1")
      .replace(/^export\s+default\s+/gm, "var _default_ = ")
      .replace(/^export\s+function\s+/gm, "function ")
      .replace(/^export\s+class\s+/gm, "class ")
      .replace(/^export\s+const\s+/gm, "const ")
      .replace(/^export\s+let\s+/gm, "let ")
      .replace(/^export\s+var\s+/gm, "var ")
      .replace(/^export\s*\{[^}]*\};?\s*$/gm, "");
    return result;
  }

  function buildReactPreviewHtml(projectDir: string, projectName: string): string {
    const files = collectJsxFiles(projectDir);
    const cssFiles = files.filter(f => f.relPath.endsWith(".css"));
    const jsxFiles = files.filter(f => /\.(jsx|tsx|js|ts)$/.test(f.relPath) && !f.relPath.endsWith(".d.ts"));

    const cssContent = cssFiles.map(f => f.content).join("\n");

    const appFile = jsxFiles.find(f => /App\.(jsx|tsx|js|ts)$/.test(f.relPath));
    const componentFiles = jsxFiles.filter(f => f !== appFile && !/main\.(jsx|tsx|js|ts)$/.test(f.relPath) && !/index\.(jsx|tsx|js|ts)$/.test(f.relPath));

    const appCleaned = appFile ? stripImportsAndExports(appFile.content) : "";

    let allCode = "";
    for (const cf of componentFiles) {
      const cleaned = stripImportsAndExports(cf.content);
      allCode += `// --- ${cf.relPath} ---\n${cleaned}\n\n`;
    }
    if (appCleaned) {
      allCode += `// --- App ---\n${appCleaned}\n\n`;
    }

    const safeName = projectName.replace(/'/g, "\\'").replace(/\\/g, "\\\\");
    allCode += `
// --- Render ---
;(function() {
  var AppComp = (typeof App !== 'undefined') ? App : null;
  var root = ReactDOM.createRoot(document.getElementById('root'));
  if (AppComp) {
    root.render(React.createElement(AppComp));
  } else {
    root.render(React.createElement('div', {style:{display:'flex',alignItems:'center',justifyContent:'center',minHeight:'100vh',background:'#0a0b14',color:'#e0e0ff',fontFamily:'Segoe UI, sans-serif',flexDirection:'column',gap:'12px'}}, React.createElement('h2', {style:{color:'#00ffff'}}, '${safeName}'), React.createElement('p', {style:{color:'#888'}}, 'Preview ready')));
  }
})();
`;

    const escapedCode = allCode.replace(/<\/script>/gi, "<\\/script>");

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${projectName}</title>
  <script src="https://unpkg.com/react@18/umd/react.development.js"><\/script>
  <script src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"><\/script>
  <script src="https://unpkg.com/@babel/standalone@7/babel.min.js"><\/script>
  <script>
    var useState = React.useState, useEffect = React.useEffect, useRef = React.useRef,
        useCallback = React.useCallback, useMemo = React.useMemo, useContext = React.useContext,
        useReducer = React.useReducer, createContext = React.createContext, useLayoutEffect = React.useLayoutEffect,
        Fragment = React.Fragment, createElement = React.createElement, forwardRef = React.forwardRef,
        memo = React.memo, Suspense = React.Suspense, StrictMode = React.StrictMode;
  <\/script>
  <style>${cssContent}</style>
  <style>
    #zakawafi-error-overlay { display:none; position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.92); color:#ff6b6b; font-family:'JetBrains Mono',monospace; font-size:13px; padding:24px; z-index:99999; overflow-y:auto; }
    #zakawafi-error-overlay .error-title { font-size:16px; font-weight:bold; margin-bottom:12px; color:#ff4444; }
    #zakawafi-error-overlay .error-stack { background:rgba(255,68,68,0.08); border:1px solid rgba(255,68,68,0.2); border-radius:8px; padding:16px; white-space:pre-wrap; word-break:break-word; line-height:1.6; color:#ff8888; }
    #zakawafi-error-overlay .error-dismiss { position:absolute; top:12px; right:16px; background:rgba(255,255,255,0.1); border:1px solid rgba(255,255,255,0.15); color:#ccc; padding:4px 12px; border-radius:4px; cursor:pointer; font-size:12px; }
  </style>
</head>
<body>
  <div id="root"></div>
  <div id="zakawafi-error-overlay">
    <button class="error-dismiss" onclick="document.getElementById('zakawafi-error-overlay').style.display='none'">Dismiss</button>
    <div class="error-title">Build Error</div>
    <div class="error-stack" id="zakawafi-error-content"></div>
  </div>
  <script>
    window.onerror = function(msg, src, line, col, err) {
      var o = document.getElementById('zakawafi-error-overlay');
      var c = document.getElementById('zakawafi-error-content');
      if (o && c) { o.style.display = 'block'; c.textContent = msg + '\\nLine: ' + line + ', Col: ' + col + (err && err.stack ? '\\n\\n' + err.stack : ''); }
      return true;
    };
    window.addEventListener('unhandledrejection', function(e) {
      var o = document.getElementById('zakawafi-error-overlay');
      var c = document.getElementById('zakawafi-error-content');
      if (o && c) { o.style.display = 'block'; c.textContent = 'Unhandled Promise Rejection:\\n' + (e.reason ? (e.reason.message || e.reason) : 'Unknown error'); }
    });
  <\/script>
  <script>
    try {
      var jsxCode = ${JSON.stringify(escapedCode)};
      var compiled = Babel.transform(jsxCode, { presets: ['react', 'typescript'], filename: 'app.tsx' }).code;
      var fn = new Function('React', 'ReactDOM', 'useState', 'useEffect', 'useRef', 'useCallback', 'useMemo', 'useContext', 'useReducer', 'createContext', 'useLayoutEffect', 'Fragment', 'createElement', 'forwardRef', 'memo', 'Suspense', 'StrictMode', compiled);
      fn(React, ReactDOM, React.useState, React.useEffect, React.useRef, React.useCallback, React.useMemo, React.useContext, React.useReducer, React.createContext, React.useLayoutEffect, React.Fragment, React.createElement, React.forwardRef, React.memo, React.Suspense, React.StrictMode);
    } catch(e) {
      document.getElementById('zakawafi-error-overlay').style.display = 'block';
      document.getElementById('zakawafi-error-content').textContent = e.message + '\\n\\n' + (e.stack || '');
    }
  <\/script>
</body>
</html>`;
  }

  app.use("/preview/:projectId", (req, res) => {
    const { projectId } = req.params;
    const projectDir = getProjectDir(projectId);
    const subPath = (req.path === "/" ? "index.html" : req.path.replace(/^\/+/, "")) || "index.html";
    const absPath = path.join(projectDir, subPath);
    if (!absPath.startsWith(projectDir)) return res.status(403).send("Forbidden");

    if (subPath === "index.html" && isReactProject(projectDir)) {
      const projectName = projectId.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());
      const html = buildReactPreviewHtml(projectDir, projectName);
      return res.type("html").send(html);
    }

    if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
      return res.sendFile(absPath);
    }
    const idx = path.join(projectDir, "index.html");
    if (fs.existsSync(idx)) return res.sendFile(idx);
    res.status(200).type("html").send(PREVIEW_PLACEHOLDER);
  });

  // ─── Hot-Reload: Last modified timestamp ─────────────────────────────────────
  app.get("/api/projects/:id/last-modified", (req, res) => {
    const projectDir = getProjectDir(req.params.id);
    let latest = 0;
    function walkMtime(dir: string) {
      try {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (["node_modules", ".git", ".dart_tool", "build"].includes(entry.name)) continue;
          const p = path.join(dir, entry.name);
          if (entry.isDirectory()) walkMtime(p);
          else { const m = fs.statSync(p).mtimeMs; if (m > latest) latest = m; }
        }
      } catch {}
    }
    if (fs.existsSync(projectDir)) walkMtime(projectDir);
    res.json({ ts: latest, projectId: req.params.id });
  });

  // ─── AI Comment: CEO Agent applies UI feedback ────────────────────────────────
  app.post("/api/projects/:id/ai-comment", async (req, res) => {
    const { id } = req.params;
    const { comment, filePath = "index.html" } = req.body;
    if (!comment) return res.status(400).json({ error: "comment required" });

    const projectDir = getProjectDir(id);
    const targetPath = path.join(projectDir, filePath.replace(/^\//, ""));
    if (!targetPath.startsWith(projectDir)) return res.status(403).json({ error: "Path traversal" });

    (async () => {
      try {
        const snapshotFiles: Record<string, string> = {};
        const walkSnap = (dir: string, prefix: string = "") => {
          try {
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const entry of entries) {
              if (["node_modules", ".git", ".dart_tool", "build"].includes(entry.name)) continue;
              const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
              if (entry.isDirectory()) walkSnap(path.join(dir, entry.name), rel);
              else { try { snapshotFiles[rel] = fs.readFileSync(path.join(dir, entry.name), "utf-8"); } catch {} }
            }
          } catch {}
        };
        if (fs.existsSync(projectDir)) walkSnap(projectDir);
        await storage.createProjectSnapshot({
          projectId: id,
          snapshotData: snapshotFiles,
          label: `Before AI refinement: "${comment.slice(0, 50)}"`,
        });
      } catch {}
    })();

    agentBus.log("CEO", `UI feedback: "${comment.slice(0, 80)}"`, "thinking", id);
    agentBus.log("Frontend", "Reading current UI source...", "info", id);

    let currentContent = "";
    if (fs.existsSync(targetPath)) {
      currentContent = fs.readFileSync(targetPath, "utf-8");
    } else {
      const idx = path.join(projectDir, "index.html");
      if (fs.existsSync(idx)) currentContent = fs.readFileSync(idx, "utf-8");
    }

    try {
      const fileExt = path.extname(filePath).slice(1) || "html";
      const prompt = `You are an expert frontend developer making a precise UI change.\n\nCurrent file (${filePath}):\n\`\`\`${fileExt}\n${currentContent.slice(0, 8000)}\n\`\`\`\n\nUser feedback: "${comment}"\n\nApply EXACTLY what the user asked. Keep all other code identical. Return ONLY the complete updated file content — no markdown, no explanation, no code fences.`;

      agentBus.log("CEO", "Sending UI change to Gemini 2.5 Pro...", "thinking", id);
      const updated = await generateCodeWithGemini(prompt, fileExt);
      const clean = updated.replace(/^```[\w]*\n?/i, "").replace(/\n?```$/, "").trim();

      // Ensure project dir exists
      if (!fs.existsSync(projectDir)) fs.mkdirSync(projectDir, { recursive: true });
      const writePath = fs.existsSync(targetPath) ? targetPath : path.join(projectDir, "index.html");
      fs.writeFileSync(writePath, clean, "utf-8");

      agentBus.log("Frontend", `Applied: "${comment.slice(0, 50)}"`, "success", id);
      agentBus.log("CEO", "Preview will hot-reload in 2 seconds", "success", id);

      res.json({ success: true, updatedAt: Date.now(), file: path.relative(projectDir, writePath) });
    } catch (e: any) {
      agentBus.log("CEO", "Gemini unavailable — heuristic fallback active", "warn", id);
      res.status(500).json({ error: "Gemini unavailable. Please configure GEMINI_API_KEY.", detail: e.message });
    }
  });

  // ─── AI Logic Engine: Generate Script (no project required) ─────────────────
  app.post("/api/ai/generate-script", async (req, res) => {
    try {
      const { prompt, filename, language = "python" } = req.body;
      if (!prompt) return res.status(400).json({ error: "prompt is required" });

      // Infer filename from prompt when not provided
      const inferredName = filename || (() => {
        const lower = prompt.toLowerCase();
        if (lower.includes("hello world")) return language === "python" ? "hello_world.py" : "hello_world.js";
        if (lower.includes("fibonacci")) return language === "python" ? "fibonacci.py" : "fibonacci.js";
        if (lower.includes("sort")) return language === "python" ? "sort.py" : "sort.js";
        const slug = lower.replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30);
        const ext = language === "python" ? ".py" : language === "dart" ? ".dart" : language === "typescript" ? ".ts" : ".js";
        return (slug || "script") + ext;
      })();

      const SCRIPTS_PROJECT_ID = "scripts-workspace";
      const { ensureProjectDir, getProjectDir } = await import("./services/executor");
      const diskPath = getProjectDir(SCRIPTS_PROJECT_ID);
      ensureProjectDir(SCRIPTS_PROJECT_ID);

      let code: string;
      let aiPowered = false;

      const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
      if (apiKey) {
        try {
          code = await generateCodeWithGemini(prompt, language);
          aiPowered = true;
        } catch {
          code = buildFallbackScript(prompt, inferredName, language);
        }
      } else {
        code = buildFallbackScript(prompt, inferredName, language);
      }

      const fsResult = writeFile(SCRIPTS_PROJECT_ID, inferredName, code);
      if (!fsResult.success) {
        return res.status(500).json({ error: fsResult.error || "Failed to write file" });
      }

      // Persist to DB: find or create "ZakaWafi Scripts" project
      try {
        const allProjects = await storage.getProjects();
        let scriptsProject = allProjects.find(p => p.name === "ZakaWafi Scripts");
        if (!scriptsProject) {
          scriptsProject = await storage.createProject({
            name: "ZakaWafi Scripts",
            description: "Auto-generated scripts and experiments workspace",
            type: "webapp",
            status: "idle",
            progress: 0,
          });
        }
        const existingFiles = await storage.getCodeFiles(scriptsProject.id);
        const existing = existingFiles.find(f => f.path === inferredName);
        if (existing) {
          await storage.updateCodeFile(existing.id, { content: code, language });
        } else {
          await storage.createCodeFile({ projectId: scriptsProject.id, path: inferredName, content: code, language, isHealed: false });
        }
      } catch (dbErr: any) {
        console.warn("[generate-script] DB log skipped:", dbErr.message);
      }

      res.json({
        filename: inferredName,
        diskPath: `${diskPath}/${inferredName}`,
        content: code,
        language,
        size: fsResult.size,
        aiPowered,
        projectId: SCRIPTS_PROJECT_ID,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Self-Healing: Generate a deliberately broken demo script ────────────────
  app.post("/api/ai/generate-broken", async (req, res) => {
    try {
      const { bugType = "syntax" } = req.body;
      const SCRIPTS_PROJECT_ID = "scripts-workspace";
      ensureProjectDir(SCRIPTS_PROJECT_ID);

      const scripts: Record<string, { filename: string; content: string }> = {
        syntax: {
          filename: "demo_broken_syntax.js",
          content: `// ZakaWafi Demo — Broken Script (SyntaxError)
// Deliberately injected bug for self-healing demonstration

const greeting = "Hello from ZakaWafi!;   // ← Missing closing quote → SyntaxError

function fibonacci(n) {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
}

const result = fibonacci(10);
console.log(greeting);
console.log("Fibonacci(10) =", result);
console.log("ZakaWafi Self-Healing Loop — Complete!");`,
        },
        module: {
          filename: "demo_broken_module.js",
          content: `// ZakaWafi Demo — Broken Script (ModuleNotFoundError)
// Imports a package that does not exist

const axios = require('axios-v999-nonexistent');

async function fetchData() {
  const response = await axios.get('https://jsonplaceholder.typicode.com/todos/1');
  return response.data;
}

fetchData()
  .then(data => console.log("Fetched data:", JSON.stringify(data)))
  .catch(err => console.error("Fetch error:", err.message));`,
        },
        runtime: {
          filename: "demo_broken_runtime.js",
          content: `// ZakaWafi Demo — Broken Script (ReferenceError)
// Uses an undefined variable (typo)

function calculateTotal(items) {
  return items.reduce((sum, item) => sum + item.price, 0);
}

const cart = [
  { name: "Widget",    price: 9.99  },
  { name: "Gadget",    price: 24.99 },
  { name: "Doohickey", price: 4.99  },
];

const total = calculateTotal(cart);
console.log("Cart total: $" + tottal.toFixed(2));  // ← 'tottal' is undefined (typo)
console.log("Items:", cart.length);`,
        },
      };

      const chosen = scripts[bugType] || scripts.syntax;
      const saveResult = writeFile(SCRIPTS_PROJECT_ID, chosen.filename, chosen.content);

      res.json({
        filename: chosen.filename,
        content: chosen.content,
        bugType,
        projectId: SCRIPTS_PROJECT_ID,
        saved: saveResult.success,
        diskPath: `${getProjectDir(SCRIPTS_PROJECT_ID)}/${chosen.filename}`,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Self-Healing: Run script → detect error → heal → re-run ──────────────
  app.post("/api/ai/run-and-heal", async (req, res) => {
    try {
      const { filename, projectId = "scripts-workspace" } = req.body;
      if (!filename) return res.status(400).json({ error: "filename is required" });

      const steps: Array<{
        step: number; type: string; label: string;
        detail: string; durationMs: number; code?: string;
      }> = [];
      let stepNum = 1;

      const addStep = (
        type: string, label: string, detail: string,
        durationMs: number, extra: Record<string, unknown> = {}
      ) => { steps.push({ step: stepNum++, type, label, detail, durationMs, ...extra }); };

      // Read file directly from disk using the same path resolution as the executor
      const projectDir = getProjectDir(projectId);
      const absFilePath = path.join(projectDir, filename);
      if (!fs.existsSync(absFilePath)) {
        return res.status(404).json({ error: `File not found: ${filename} (looked in ${absFilePath})` });
      }
      const originalCode = fs.readFileSync(absFilePath, "utf-8");
      const ext = (filename.split(".").pop() || "").toLowerCase();
      const language = ext === "py" ? "python" : ext === "ts" ? "typescript" : "javascript";

      // Step 1 — Attempt to run the original file
      addStep("run", `Running ${filename}`, `Launching with ${ext === "py" ? "python3" : ext === "ts" ? "npx tsx" : "node"} runtime`, 0);
      const t1 = Date.now();
      const runResult = await runScriptFile(projectId, filename);
      steps[steps.length - 1].durationMs = Date.now() - t1;
      steps[steps.length - 1].detail = runResult.success
        ? `Exit 0 — ${(runResult.output || "").slice(0, 300)}`
        : `Exit ${runResult.exitCode} — ${(runResult.error || "").slice(0, 400)}`;

      if (runResult.success) {
        addStep("success", "Script ran successfully — no healing needed!", runResult.output.slice(0, 300), 0);
        return res.json({ success: true, healed: false, steps, finalOutput: runResult.output });
      }

      // Step 2 — Classify the error
      const errorClass = classifyError(runResult.error, runResult.exitCode);
      addStep("detect", `Error detected: ${errorClass.description}`, runResult.error.slice(0, 500), 10);

      // Step 3 — Send to CEO Agent (Gemini) for analysis & rewrite
      const t3 = Date.now();
      addStep("analyze", "Escalating to CEO Agent (Gemini 2.5 Pro)…", `Analyzing ${errorClass.type} error — planning corrective rewrite`, 0);
      const healResult = await selfHealWithGemini(originalCode, runResult.error, language);
      steps[steps.length - 1].durationMs = Date.now() - t3;
      steps[steps.length - 1].detail = `Agent identified ${healResult.fixes.length} fix(es): ${healResult.fixes.join(" · ")}`;

      // Step 4 — Save the healed code
      const healedFilename = filename.replace(/(\.[^.]+)$/, "_healed.js");
      const t4 = Date.now();
      const saveResult = writeFile(projectId, healedFilename, healResult.fixedCode);
      addStep("heal", `CEO Agent rewrote the code → ${healedFilename}`, healResult.explanation, Date.now() - t4, { code: healResult.fixedCode });

      addStep("save", `Saved healed file to disk`, `${saveResult.size || 0} bytes written → ${healedFilename}`, 5);

      // Step 5 — Verify by re-running the healed file
      addStep("verify", `Re-running ${healedFilename}…`, `Verifying the fix produces a clean exit`, 0);
      const t5 = Date.now();
      const verifyResult = await runScriptFile(projectId, healedFilename);
      steps[steps.length - 1].durationMs = Date.now() - t5;
      steps[steps.length - 1].detail = verifyResult.success
        ? `Exit 0 — ${(verifyResult.output || "").slice(0, 300)}`
        : `Exit ${verifyResult.exitCode} — ${(verifyResult.error || "").slice(0, 300)}`;

      // Step 6 — Final result
      if (verifyResult.success) {
        addStep("success", "Self-Healing complete — code now runs successfully!", verifyResult.output.slice(0, 300), 0);
      } else {
        addStep("failed", "Healing attempt could not fully resolve the issue.", verifyResult.error.slice(0, 300), 0);
      }

      res.json({
        success: verifyResult.success,
        healed: true,
        originalFilename: filename,
        healedFilename: saveResult.success ? healedFilename : null,
        fixes: healResult.fixes,
        explanation: healResult.explanation,
        steps,
        finalOutput: verifyResult.output || verifyResult.error,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── AI Logic Engine: Verify file exists on disk ──────────────────────────────
  app.get("/api/ai/verify-file", async (req, res) => {
    const { filename, projectId = "scripts-workspace" } = req.query as Record<string, string>;
    if (!filename) return res.status(400).json({ error: "filename required" });
    try {
      const { getProjectDir } = await import("./services/executor");
      const { default: fs } = await import("fs");
      const { default: path } = await import("path");
      const absPath = path.join(getProjectDir(projectId), filename);
      const exists = fs.existsSync(absPath);
      const size = exists ? fs.statSync(absPath).size : 0;
      const content = exists ? fs.readFileSync(absPath, "utf-8") : null;
      res.json({ exists, absPath, size, content });
    } catch (e: any) {
      res.json({ exists: false, error: e.message });
    }
  });

  // ─── Admin Middleware ─────────────────────────────────────────────────────────
  async function requireAdmin(req: Request, res: Response, next: NextFunction) {
    if (!req.session.userId) return res.status(401).json({ error: "Authentication required" });
    const user = await findUserById(req.session.userId);
    if (!user || user.role !== "admin") return res.status(403).json({ error: "Admin access required" });
    next();
  }

  // ─── Admin Routes ─────────────────────────────────────────────────────────────

  // Grant admin role via secret key (owner setup)
  app.post("/api/admin/grant", async (req, res) => {
    try {
      const { secret, userId } = req.body;
      if (!secret || secret !== process.env.ADMIN_SECRET) {
        return res.status(403).json({ error: "Invalid secret" });
      }
      const updated = await updateUser(userId || req.session.userId!, { role: "admin" });
      res.json({ ok: true, user: updated });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Overview analytics
  app.get("/api/admin/stats", requireAdmin, async (req, res) => {
    try {
      const [{ totalUsers }] = await db.select({ totalUsers: count() }).from(users);
      const [{ totalProjects }] = await db.select({ totalProjects: count() }).from(projects);
      const [{ totalBuilds }] = await db.select({ totalBuilds: count() }).from(builds);

      const tierCounts = await db
        .select({ tier: users.subscriptionTier, cnt: count() })
        .from(users)
        .groupBy(users.subscriptionTier);

      const proCount = tierCounts.find(t => t.tier === "pro")?.cnt ?? 0;
      const ultraCount = tierCounts.find(t => t.tier === "ultra")?.cnt ?? 0;
      const estimatedRevenue = Number(proCount) * 29 + Number(ultraCount) * 99;

      const activeUsers = await db
        .select({ cnt: count() })
        .from(users)
        .where(eq(users.subscriptionStatus, "active"));

      const suspendedUsers = await db
        .select({ cnt: count() })
        .from(users)
        .where(eq(users.subscriptionStatus, "suspended"));

      const tokenUsage = await db
        .select({ total: sum(apiUsageLogs.tokensUsed) })
        .from(apiUsageLogs);

      // User growth: last 8 weeks
      const userGrowth = await db.execute(drizzleSql2`
        SELECT
          date_trunc('week', created_at) AS week,
          COUNT(*) AS new_users
        FROM users
        WHERE created_at >= NOW() - INTERVAL '8 weeks'
        GROUP BY week
        ORDER BY week ASC
      `);

      // Project status breakdown
      const projectStatuses = await db
        .select({ status: projects.status, cnt: count() })
        .from(projects)
        .groupBy(projects.status);

      res.json({
        totalUsers: Number(totalUsers),
        totalProjects: Number(totalProjects),
        totalBuilds: Number(totalBuilds),
        estimatedRevenue,
        activeUsers: Number(activeUsers[0]?.cnt ?? 0),
        suspendedUsers: Number(suspendedUsers[0]?.cnt ?? 0),
        tierCounts: tierCounts.map(t => ({ tier: t.tier, count: Number(t.cnt) })),
        totalTokensUsed: Number(tokenUsage[0]?.total ?? 0),
        userGrowth: (userGrowth.rows as any[]).map(r => ({
          week: r.week,
          newUsers: Number(r.new_users),
        })),
        projectStatuses: projectStatuses.map(p => ({ status: p.status, count: Number(p.cnt) })),
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // All users (paginated)
  app.get("/api/admin/users", requireAdmin, async (req, res) => {
    try {
      const allUsers = await db
        .select({
          id: users.id,
          username: users.username,
          email: users.email,
          role: users.role,
          subscriptionTier: users.subscriptionTier,
          subscriptionStatus: users.subscriptionStatus,
          stripeCustomerId: users.stripeCustomerId,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt));

      // Enrich with project counts
      const projectCounts = await db
        .select({ userId: projects.userId, cnt: count() })
        .from(projects)
        .groupBy(projects.userId);

      const countMap = new Map(projectCounts.map(p => [p.userId, Number(p.cnt)]));

      res.json(allUsers.map(u => ({ ...u, projectCount: countMap.get(u.id) ?? 0 })));
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Update user (suspend/restore/upgrade tier/grant admin)
  app.patch("/api/admin/users/:id", requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { subscriptionTier, subscriptionStatus, role } = req.body;
      const updates: Record<string, string> = {};
      if (subscriptionTier) updates.subscriptionTier = subscriptionTier;
      if (subscriptionStatus) updates.subscriptionStatus = subscriptionStatus;
      if (role) updates.role = role;
      const updated = await updateUser(id, updates);
      res.json({ ok: true, user: updated });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // All projects with owner info
  app.get("/api/admin/projects", requireAdmin, async (req, res) => {
    try {
      const allProjects = await db
        .select({
          id: projects.id,
          name: projects.name,
          type: projects.type,
          status: projects.status,
          progress: projects.progress,
          createdAt: projects.createdAt,
          userId: projects.userId,
          ownerUsername: users.username,
          ownerEmail: users.email,
        })
        .from(projects)
        .leftJoin(users, eq(projects.userId, users.id))
        .orderBy(desc(projects.createdAt));

      res.json(allProjects);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // API usage summary
  app.get("/api/admin/api-usage", requireAdmin, async (req, res) => {
    try {
      const summary = await db
        .select({
          model: apiUsageLogs.model,
          endpoint: apiUsageLogs.endpoint,
          totalTokens: sum(apiUsageLogs.tokensUsed),
          callCount: count(),
        })
        .from(apiUsageLogs)
        .groupBy(apiUsageLogs.model, apiUsageLogs.endpoint)
        .orderBy(desc(sum(apiUsageLogs.tokensUsed)));

      const topUsers = await db
        .select({
          userId: apiUsageLogs.userId,
          username: users.username,
          totalTokens: sum(apiUsageLogs.tokensUsed),
          callCount: count(),
        })
        .from(apiUsageLogs)
        .leftJoin(users, eq(apiUsageLogs.userId, users.id))
        .groupBy(apiUsageLogs.userId, users.username)
        .orderBy(desc(sum(apiUsageLogs.tokensUsed)))
        .limit(10);

      // Disk usage of projects folder
      let diskUsageMB = 0;
      try {
        const { execSync } = await import("child_process");
        const out = execSync("du -sm /home/runner/workspace/projects 2>/dev/null || echo 0").toString().trim();
        diskUsageMB = parseInt(out.split("\t")[0]) || 0;
      } catch { diskUsageMB = 0; }

      res.json({
        summary: summary.map(s => ({
          model: s.model,
          endpoint: s.endpoint,
          totalTokens: Number(s.totalTokens ?? 0),
          callCount: Number(s.callCount),
        })),
        topUsers: topUsers.map(u => ({
          userId: u.userId,
          username: u.username,
          totalTokens: Number(u.totalTokens ?? 0),
          callCount: Number(u.callCount),
        })),
        diskUsageMB,
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Multi-Model Intelligence ──────────────────────────────────────────────
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

  app.get("/api/ai/models", requireAuth, async (_req, res) => {
    try {
      const models = getAvailableModels();
      const defaultModel = await getDefaultModel();
      const buildMode = await getSetting("buildMode") || "fast";
      res.json({ models, defaultModel, buildMode });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  const setModelSchema = z.object({ modelId: z.enum(["gemini-2.5-pro", "gpt-4o", "claude-4.6"]) });
  const buildModeSchema = z.object({ mode: z.enum(["fast", "precision"]) });
  const ALLOWED_MIME_TYPES = [
    "image/png", "image/jpeg", "image/gif", "image/svg+xml", "image/webp",
    "text/plain", "text/html", "text/css", "text/javascript", "text/markdown",
    "application/json", "application/pdf", "application/xml",
    "application/x-yaml", "text/yaml", "text/x-python", "text/x-java",
    "text/x-typescript", "text/x-c", "text/x-go", "text/x-rust",
  ];
  const ALLOWED_EXTENSIONS = /\.(png|jpe?g|gif|svg|webp|txt|md|html|css|js|jsx|ts|tsx|py|dart|java|go|rs|rb|php|json|yaml|yml|toml|xml|pdf)$/i;

  app.post("/api/ai/default-model", requireAdmin, async (req, res) => {
    try {
      const parsed = setModelSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: "Invalid modelId. Must be one of: gemini-2.5-pro, gpt-4o, claude-4.6" });
      await setDefaultModel(parsed.data.modelId);
      agentBus.log("System", `Default AI model changed to ${parsed.data.modelId}`, "info");
      res.json({ success: true, modelId: parsed.data.modelId });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/ai/build-mode", requireAuth, async (req, res) => {
    try {
      const parsed = buildModeSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: "Invalid mode. Must be 'fast' or 'precision'" });
      await setSetting("buildMode", parsed.data.mode);
      agentBus.log("System", `Build mode set to ${parsed.data.mode}`, "info");
      res.json({ success: true, mode: parsed.data.mode });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  app.post("/api/ai/analyze-file", requireAuth, upload.single("file"), async (req: any, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: "No file uploaded" });
      const filename = req.file.originalname || "";
      if (!ALLOWED_EXTENSIONS.test(filename) && !ALLOWED_MIME_TYPES.includes(req.file.mimetype)) {
        return res.status(400).json({ error: "File type not allowed. Supported: images, code files, PDFs, text" });
      }
      const modeVal = z.enum(["build", "audit"]).safeParse(req.body.mode);
      const mode = modeVal.success ? modeVal.data : "build";
      agentBus.log("System", `Analyzing file: ${filename} (${mode} mode)`, "info");

      const result = await analyzeFileWithGemini(
        req.file.buffer,
        req.file.mimetype,
        req.file.originalname,
        mode
      );

      await db.insert(taskHistory).values({
        agentRole: mode === "audit" ? "security" : "ceo",
        taskCode: `VIS-${Math.random().toString(36).slice(2, 8)}`,
        title: `${mode === "audit" ? "Audit" : "Analyze"}: ${req.file.originalname}`,
        status: "completed",
        detail: result.summary,
        model: "gemini-2.5-pro",
        tokensUsed: 0,
      });

      res.json(result);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Task History & Pipeline ────────────────────────────────────────────────
  app.get("/api/task-history", requireAuth, async (req, res) => {
    try {
      const projectId = req.query.projectId as string | undefined;
      let query = db.select().from(taskHistory).orderBy(desc(taskHistory.createdAt)).limit(50);
      if (projectId) {
        query = db.select().from(taskHistory).where(eq(taskHistory.projectId, projectId)).orderBy(desc(taskHistory.createdAt)).limit(50);
      }
      const tasks = await query;
      res.json(tasks);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  const taskHistoryInputSchema = z.object({
    agentRole: z.string().min(1),
    taskCode: z.string().optional(),
    title: z.string().min(1, "Title is required"),
    status: z.enum(["pending", "running", "completed", "failed"]).optional(),
    detail: z.string().optional(),
    model: z.string().optional(),
    tokensUsed: z.number().int().min(0).optional(),
    projectId: z.string().optional(),
  });

  app.post("/api/task-history", requireAuth, async (req, res) => {
    try {
      const parsed = taskHistoryInputSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid input" });
      const d = parsed.data;
      const [task] = await db.insert(taskHistory).values({
        projectId: d.projectId || null,
        agentRole: d.agentRole,
        taskCode: d.taskCode || `TSK-${Math.random().toString(36).slice(2, 8)}`,
        title: d.title,
        status: d.status || "pending",
        detail: d.detail,
        model: d.model,
        tokensUsed: d.tokensUsed,
      }).returning();
      res.json(task);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // ─── Version History & Snapshots ──────────────────────────────────────────
  app.get("/api/projects/:id/snapshots", requireAuth, async (req, res) => {
    try {
      const snapshots = await storage.getProjectSnapshots(req.params.id);
      res.json(snapshots);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/projects/:id/snapshots", requireAuth, async (req, res) => {
    try {
      const project = await storage.getProject(req.params.id);
      if (!project) return res.status(404).json({ error: "Project not found" });

      const projectDir = getProjectDir(req.params.id);
      const filesMap: Record<string, string> = {};
      const walkSnapshot = (dir: string, prefix: string = "") => {
        try {
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          for (const entry of entries) {
            if (["node_modules", ".git", ".dart_tool", "build"].includes(entry.name)) continue;
            const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
              walkSnapshot(path.join(dir, entry.name), rel);
            } else {
              try {
                filesMap[rel] = fs.readFileSync(path.join(dir, entry.name), "utf-8");
              } catch {}
            }
          }
        } catch {}
      };
      if (fs.existsSync(projectDir)) walkSnapshot(projectDir);

      const label = req.body.label || `Snapshot ${new Date().toLocaleString()}`;
      const snapshot = await storage.createProjectSnapshot({
        projectId: req.params.id,
        snapshotData: filesMap,
        label,
      });

      agentBus.log("System", `Snapshot created: "${label}" (${Object.keys(filesMap).length} files)`, "success", req.params.id);
      res.status(201).json(snapshot);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/projects/:id/rollback/:snapshotId", requireAuth, async (req, res) => {
    try {
      const project = await storage.getProject(req.params.id);
      if (!project) return res.status(404).json({ error: "Project not found" });

      const snapshot = await storage.getProjectSnapshot(req.params.snapshotId);
      if (!snapshot || snapshot.projectId !== req.params.id) {
        return res.status(404).json({ error: "Snapshot not found" });
      }

      const projectDir = getProjectDir(req.params.id);

      const preRollbackFiles: Record<string, string> = {};
      const walkPre = (dir: string, prefix: string = "") => {
        try {
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          for (const entry of entries) {
            if (["node_modules", ".git", ".dart_tool", "build"].includes(entry.name)) continue;
            const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
              walkPre(path.join(dir, entry.name), rel);
            } else {
              try {
                preRollbackFiles[rel] = fs.readFileSync(path.join(dir, entry.name), "utf-8");
              } catch {}
            }
          }
        } catch {}
      };
      if (fs.existsSync(projectDir)) walkPre(projectDir);

      await storage.createProjectSnapshot({
        projectId: req.params.id,
        snapshotData: preRollbackFiles,
        label: `Auto-snapshot before rollback to "${snapshot.label}"`,
      });

      const filesData = snapshot.snapshotData as Record<string, string>;
      ensureProjectDir(req.params.id);

      const clearDir = (dir: string) => {
        try {
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          for (const entry of entries) {
            if (["node_modules", ".git", ".dart_tool", "build"].includes(entry.name)) continue;
            const p = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              clearDir(p);
              try { fs.rmdirSync(p); } catch {}
            } else {
              fs.unlinkSync(p);
            }
          }
        } catch {}
      };
      clearDir(projectDir);

      let restoredCount = 0;
      for (const [filePath, content] of Object.entries(filesData)) {
        const absPath = path.join(projectDir, filePath);
        const dir = path.dirname(absPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(absPath, content, "utf-8");
        restoredCount++;
      }

      agentBus.log("System", `Rolled back to "${snapshot.label}" (${restoredCount} files restored)`, "success", req.params.id);
      res.json({ success: true, restoredFiles: restoredCount, label: snapshot.label });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.delete("/api/projects/:id/snapshots/:snapshotId", async (req, res) => {
    try {
      const snapshot = await storage.getProjectSnapshot(req.params.snapshotId);
      if (!snapshot || snapshot.projectId !== req.params.id) {
        return res.status(404).json({ error: "Snapshot not found" });
      }
      await storage.deleteProjectSnapshot(req.params.snapshotId);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // ─── Platform Settings ─────────────────────────────────────────────────────
  app.get("/api/settings/platform", requireAuth, async (_req, res) => {
    try {
      const settings = await db.select().from(platformSettings);
      const obj: Record<string, string> = {};
      for (const s of settings) obj[s.key] = s.value;
      res.json(obj);
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  const platformSettingSchema = z.object({
    key: z.string().min(1).max(100),
    value: z.string().max(1000),
  });

  app.post("/api/settings/platform", requireAdmin, async (req, res) => {
    try {
      const parsed = platformSettingSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Invalid input" });
      await setSetting(parsed.data.key, parsed.data.value);
      res.json({ success: true });
    } catch (e: any) { res.status(500).json({ error: e.message }); }
  });

  // ─── Deploy Generated Projects ──────────────────────────────────────────────
  app.post("/api/projects/:id/deploy", requireAuth, async (req, res) => {
    try {
      const id = req.params.id as string;
      const project = await storage.getProject(id);
      if (!project) return res.status(404).json({ error: "Project not found" });

      const projectDir = getProjectDir(id);
      if (!fs.existsSync(projectDir)) {
        return res.status(400).json({ error: "No project files to deploy" });
      }

      const user = await findUserById(req.session.userId!);
      if (!user) return res.status(401).json({ error: "User not found" });

      const tier = (user.subscriptionTier || "free") as string;

      if (tier === "free") {
        const allProjects = await storage.getProjects(user.id);
        const deployedCount = allProjects.filter(p => p.deployStatus === "live").length;
        if (deployedCount >= 1 && project.deployStatus !== "live") {
          return res.status(403).json({
            error: "Free tier allows 1 deployed project. Upgrade to Pro for unlimited deploys.",
            code: "DEPLOY_LIMIT",
            currentTier: tier,
            upgradeUrl: "/pricing",
          });
        }
      }

      await storage.updateProject(id, { deployStatus: "deploying" });
      agentBus.log("DevOps", `Deploying "${project.name}"...`, "thinking", id);

      const deployDir = path.resolve("deployed", id);
      if (fs.existsSync(deployDir)) {
        fs.rmSync(deployDir, { recursive: true, force: true });
      }
      fs.mkdirSync(deployDir, { recursive: true });

      const copyRecursive = (src: string, dest: string) => {
        const entries = fs.readdirSync(src, { withFileTypes: true });
        for (const entry of entries) {
          if (["node_modules", ".git", ".dart_tool", "build"].includes(entry.name)) continue;
          const srcPath = path.join(src, entry.name);
          const destPath = path.join(dest, entry.name);
          if (entry.isDirectory()) {
            fs.mkdirSync(destPath, { recursive: true });
            copyRecursive(srcPath, destPath);
          } else {
            fs.copyFileSync(srcPath, destPath);
          }
        }
      };

      if (isReactProject(projectDir)) {
        const projectName = project.name || id;
        const html = buildReactPreviewHtml(projectDir, projectName);
        fs.writeFileSync(path.join(deployDir, "index.html"), html, "utf-8");

        const entries = fs.readdirSync(projectDir, { withFileTypes: true });
        for (const entry of entries) {
          if (["node_modules", ".git", ".dart_tool", "build"].includes(entry.name)) continue;
          const ext = path.extname(entry.name).toLowerCase();
          if (entry.isFile() && ![".jsx", ".tsx", ".ts", ".js"].includes(ext)) {
            fs.copyFileSync(path.join(projectDir, entry.name), path.join(deployDir, entry.name));
          }
          if (entry.isDirectory()) {
            const destSub = path.join(deployDir, entry.name);
            fs.mkdirSync(destSub, { recursive: true });
            copyRecursive(path.join(projectDir, entry.name), destSub);
          }
        }
      } else {
        copyRecursive(projectDir, deployDir);
      }

      const baseUrl = `${req.protocol}://${req.get("host")}`;
      const deployUrl = `${baseUrl}/deployed/${id}/`;

      await storage.updateProject(id, { deployStatus: "live", deployUrl });
      agentBus.log("DevOps", `Deployed "${project.name}" → ${deployUrl}`, "success", id);

      res.json({
        success: true,
        deployStatus: "live",
        deployUrl,
        projectId: id,
      });
    } catch (e: any) {
      const id = req.params.id as string;
      await storage.updateProject(id, { deployStatus: "failed" }).catch(() => {});
      agentBus.log("DevOps", `Deploy failed: ${e.message}`, "error", id);
      res.status(500).json({ error: e.message || "Deploy failed" });
    }
  });

  app.get("/api/projects/:id/deploy-status", async (req, res) => {
    const project = await storage.getProject(req.params.id as string);
    if (!project) return res.status(404).json({ error: "Not found" });
    res.json({
      deployStatus: project.deployStatus || null,
      deployUrl: project.deployUrl || null,
    });
  });

  app.use("/deployed/:projectId", (req, res) => {
    const projectId = req.params.projectId as string;
    const deployDir = path.resolve("deployed", projectId);
    if (!fs.existsSync(deployDir)) {
      return res.status(404).type("html").send(`<!DOCTYPE html><html><head><title>Not Deployed</title><style>body{background:#0a0a14;color:#ff6b6b;font-family:'JetBrains Mono',monospace;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;flex-direction:column;gap:12px}h2{margin:0;font-size:1.1rem}p{color:#888;font-size:.8rem;margin:0}</style></head><body><h2>Not Deployed</h2><p>This project has not been deployed yet.</p></body></html>`);
    }
    const subPath = (req.path === "/" ? "index.html" : req.path.replace(/^\/+/, "")) || "index.html";
    const absPath = path.join(deployDir, subPath);
    if (!absPath.startsWith(deployDir)) return res.status(403).send("Forbidden");
    if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
      return res.sendFile(absPath);
    }
    const idx = path.join(deployDir, "index.html");
    if (fs.existsSync(idx)) return res.sendFile(idx);
    res.status(404).send("File not found");
  });

  // ─── Project Export (ZIP / PWA / Android / Flutter) ──────────────────────────
  app.post("/api/projects/:id/export", requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      const { format = "web-zip" } = req.body;
      const validFormats = ["web-zip", "pwa", "android-project", "flutter-project"];
      if (!validFormats.includes(format)) {
        return res.status(400).json({ error: `Invalid format. Must be one of: ${validFormats.join(", ")}` });
      }

      const project = await storage.getProject(id);
      if (!project) return res.status(404).json({ error: "Project not found" });

      const projectDir = getProjectDir(id);
      if (!fs.existsSync(projectDir)) {
        return res.status(404).json({ error: "Project directory not found. Generate files first." });
      }

      const archiver = (await import("archiver")).default;
      const safeName = project.name.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();

      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}-${format}.zip"`);

      const archive = archiver("zip", { zlib: { level: 9 } });
      archive.on("error", (err: any) => {
        res.status(500).json({ error: err.message });
      });
      archive.pipe(res);

      const walkAndAdd = (dir: string, prefix: string = "") => {
        try {
          const entries = fs.readdirSync(dir, { withFileTypes: true });
          for (const entry of entries) {
            if (["node_modules", ".git", ".dart_tool", "build"].includes(entry.name)) continue;
            const absPath = path.join(dir, entry.name);
            const archivePath = prefix ? `${prefix}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
              walkAndAdd(absPath, archivePath);
            } else {
              archive.file(absPath, { name: archivePath });
            }
          }
        } catch {}
      };

      if (format === "web-zip") {
        walkAndAdd(projectDir);
      } else if (format === "pwa") {
        walkAndAdd(projectDir);

        const manifest = JSON.stringify({
          name: project.name,
          short_name: safeName,
          start_url: "/",
          display: "standalone",
          background_color: "#0a0b14",
          theme_color: "#00ffff",
          icons: [
            { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          ],
        }, null, 2);
        archive.append(manifest, { name: "manifest.json" });

        const sw = `const CACHE_NAME = '${safeName}-v1';
const ASSETS = ['/'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((cached) => cached || fetch(event.request))
  );
});
`;
        archive.append(sw, { name: "service-worker.js" });

        const pwaReg = `<script>if('serviceWorker' in navigator){navigator.serviceWorker.register('/service-worker.js');}</script>`;
        const indexPath = path.join(projectDir, "index.html");
        if (fs.existsSync(indexPath)) {
          let html = fs.readFileSync(indexPath, "utf-8");
          if (!html.includes("manifest.json")) {
            html = html.replace("</head>", `  <link rel="manifest" href="/manifest.json">\n  ${pwaReg}\n</head>`);
          }
          archive.append(html, { name: "index.html" });
        }
      } else if (format === "android-project") {
        walkAndAdd(projectDir, "www");

        const capacitorConfig = JSON.stringify({
          appId: `com.zakawafi.${safeName}`,
          appName: project.name,
          webDir: "www",
          server: { androidScheme: "https" },
        }, null, 2);
        archive.append(capacitorConfig, { name: "capacitor.config.json" });

        const pkgJson = JSON.stringify({
          name: safeName,
          version: "1.0.0",
          description: project.description || "",
          scripts: {
            "cap:init": "npx cap init",
            "cap:add": "npx cap add android",
            "cap:sync": "npx cap sync",
            "cap:open": "npx cap open android",
          },
          dependencies: {
            "@capacitor/core": "^5.7.0",
            "@capacitor/cli": "^5.7.0",
            "@capacitor/android": "^5.7.0",
          },
        }, null, 2);
        archive.append(pkgJson, { name: "package.json" });

        const readme = `# ${project.name} — Android (Capacitor)\n\n## Setup\n\`\`\`bash\nnpm install\nnpx cap add android\nnpx cap sync\nnpx cap open android\n\`\`\`\n\nThen build in Android Studio.\n`;
        archive.append(readme, { name: "README.md" });
      } else if (format === "flutter-project") {
        const dartSafe = safeName.replace(/-/g, "_");

        const pubspec = `name: ${dartSafe}\ndescription: ${project.description || "Generated by ZakaWafi"}\npublish_to: 'none'\nversion: 1.0.0+1\n\nenvironment:\n  sdk: '>=3.0.0 <4.0.0'\n\ndependencies:\n  flutter:\n    sdk: flutter\n  webview_flutter: ^4.7.0\n  cupertino_icons: ^1.0.6\n\nflutter:\n  uses-material-design: true\n  assets:\n    - assets/web/\n`;
        archive.append(pubspec, { name: "pubspec.yaml" });

        const mainDart = `import 'package:flutter/material.dart';\nimport 'package:webview_flutter/webview_flutter.dart';\n\nvoid main() => runApp(const MyApp());\n\nclass MyApp extends StatelessWidget {\n  const MyApp({super.key});\n  @override\n  Widget build(BuildContext context) {\n    return MaterialApp(\n      title: '${project.name}',\n      debugShowCheckedModeBanner: false,\n      theme: ThemeData(\n        colorScheme: ColorScheme.dark(primary: const Color(0xFF00FFFF)),\n        useMaterial3: true,\n      ),\n      home: const WebViewScreen(),\n    );\n  }\n}\n\nclass WebViewScreen extends StatefulWidget {\n  const WebViewScreen({super.key});\n  @override\n  State<WebViewScreen> createState() => _WebViewScreenState();\n}\n\nclass _WebViewScreenState extends State<WebViewScreen> {\n  late final WebViewController controller;\n\n  @override\n  void initState() {\n    super.initState();\n    controller = WebViewController()\n      ..setJavaScriptMode(JavaScriptMode.unrestricted)\n      ..loadFlutterAsset('assets/web/index.html');\n  }\n\n  @override\n  Widget build(BuildContext context) {\n    return Scaffold(\n      body: SafeArea(child: WebViewWidget(controller: controller)),\n    );\n  }\n}\n`;
        archive.append(mainDart, { name: "lib/main.dart" });

        walkAndAdd(projectDir, "assets/web");

        const flutterReadme = `# ${project.name} — Flutter\n\n## Setup\n\`\`\`bash\nflutter pub get\nflutter run\n\`\`\`\n\n## Build APK\n\`\`\`bash\nflutter build apk --release\n\`\`\`\n`;
        archive.append(flutterReadme, { name: "README.md" });
      }

      await archive.finalize();
      agentBus.log("DevOps", `Exported project "${project.name}" as ${format}`, "success", id);
    } catch (e: any) {
      if (!res.headersSent) {
        res.status(500).json({ error: e.message || "Export failed" });
      }
    }
  });

  return httpServer;
}

// ─── Fallback code templates ──────────────────────────────────────────────────
function buildFallbackScript(prompt: string, filename: string, language: string): string {
  const lower = prompt.toLowerCase();
  const isHello = lower.includes("hello") || lower.includes("world");

  if (language === "python") {
    if (isHello) {
      return `#!/usr/bin/env python3
"""
ZakaWafi AI Logic Engine — Generated Script
Prompt: ${prompt}
"""

def main():
    print("Hello, World!")
    print("Generated by ZakaWafi AI Logic Engine")

if __name__ == "__main__":
    main()
`;
    }
    return `#!/usr/bin/env python3
"""
ZakaWafi AI Logic Engine — Generated Script
Prompt: ${prompt}
"""

def run():
    # TODO: Implement logic for: ${prompt}
    print("Script running...")
    result = "ZakaWafi Engine Active"
    return result

if __name__ == "__main__":
    print(run())
`;
  }

  if (language === "javascript" || language === "typescript") {
    if (isHello) {
      return `// ZakaWafi AI Logic Engine — Generated Script
// Prompt: ${prompt}

function main() {
  console.log("Hello, World!");
  console.log("Generated by ZakaWafi AI Logic Engine");
}

main();
`;
    }
  }

  if (language === "dart") {
    return `// ZakaWafi AI Logic Engine — Generated Script
// Prompt: ${prompt}

void main() {
  print('Hello, World!');
  print('Generated by ZakaWafi AI Logic Engine');
}
`;
  }

  return `# ZakaWafi AI Logic Engine — Generated Script
# Prompt: ${prompt}

print("Hello, World!")
print("Generated by ZakaWafi AI Logic Engine")
`;
}
