import {
  type User, type InsertUser,
  type Project, type InsertProject,
  type Agent, type InsertAgent,
  type Task, type InsertTask,
  type CodeFile, type InsertCodeFile,
  type Build, type InsertBuild,
  type PublishJob, type InsertPublishJob,
  type ProjectSnapshot, type InsertProjectSnapshot,
  users, projects, agents, tasks, codeFiles, builds, publishJobs, projectSnapshots,
} from "@shared/schema";
import { randomUUID } from "crypto";
import { eq, desc, and, sql as drizzleSql } from "drizzle-orm";
import { db } from "./db";

interface ProjectApiKey {
  id: string;
  projectId: string;
  keyName: string;
  keyMasked: string;
  service: string;
  createdAt: Date;
}

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;

  getProjects(userId?: string): Promise<Project[]>;
  getProject(id: string): Promise<Project | undefined>;
  createProject(project: InsertProject): Promise<Project>;
  updateProject(id: string, data: Partial<Project>): Promise<Project | undefined>;
  deleteProject(id: string): Promise<void>;

  getAgents(projectId?: string): Promise<Agent[]>;
  getAgent(id: string): Promise<Agent | undefined>;
  createAgent(agent: InsertAgent): Promise<Agent>;
  updateAgent(id: string, data: Partial<Agent>): Promise<Agent | undefined>;

  getTasks(projectId?: string): Promise<Task[]>;
  getTask(id: string): Promise<Task | undefined>;
  createTask(task: InsertTask): Promise<Task>;
  updateTask(id: string, data: Partial<Task>): Promise<Task | undefined>;

  getCodeFiles(projectId?: string): Promise<CodeFile[]>;
  getCodeFile(id: string): Promise<CodeFile | undefined>;
  createCodeFile(file: InsertCodeFile): Promise<CodeFile>;
  updateCodeFile(id: string, data: Partial<CodeFile>): Promise<CodeFile | undefined>;

  getBuilds(projectId?: string): Promise<Build[]>;
  getBuild(id: string): Promise<Build | undefined>;
  createBuild(build: InsertBuild): Promise<Build>;
  updateBuild(id: string, data: Partial<Build>): Promise<Build | undefined>;

  getPublishJobs(projectId?: string): Promise<PublishJob[]>;
  createPublishJob(job: InsertPublishJob): Promise<PublishJob>;
  updatePublishJob(id: string, data: Partial<PublishJob>): Promise<PublishJob | undefined>;

  getProjectApiKeys(projectId: string): Promise<ProjectApiKey[]>;
  addProjectApiKey(projectId: string, keyName: string, keyValue: string, service: string): Promise<ProjectApiKey>;
  deleteProjectApiKey(keyId: string): Promise<void>;

  getProjectSnapshots(projectId: string): Promise<ProjectSnapshot[]>;
  getProjectSnapshot(id: string): Promise<ProjectSnapshot | undefined>;
  createProjectSnapshot(snapshot: InsertProjectSnapshot): Promise<ProjectSnapshot>;
  deleteProjectSnapshot(id: string): Promise<void>;
}

// ─── PostgreSQL Storage (Drizzle) ─────────────────────────────────────────────
export class DatabaseStorage implements IStorage {

  async getUser(id: string) {
    const [u] = await db.select().from(users).where(eq(users.id, id));
    return u;
  }
  async getUserByUsername(username: string) {
    const [u] = await db.select().from(users).where(eq(users.username, username));
    return u;
  }
  async createUser(user: InsertUser): Promise<User> {
    const [u] = await db.insert(users).values(user).returning();
    return u;
  }

  async getProjects(userId?: string): Promise<Project[]> {
    if (userId) {
      return db.select().from(projects).where(eq(projects.userId, userId)).orderBy(desc(projects.createdAt));
    }
    return db.select().from(projects).orderBy(desc(projects.createdAt));
  }
  async getProject(id: string): Promise<Project | undefined> {
    const [p] = await db.select().from(projects).where(eq(projects.id, id));
    return p;
  }
  async createProject(project: InsertProject): Promise<Project> {
    const [p] = await db.insert(projects).values(project).returning();
    return p;
  }
  async updateProject(id: string, data: Partial<Project>): Promise<Project | undefined> {
    const [p] = await db.update(projects).set({ ...data, updatedAt: new Date() }).where(eq(projects.id, id)).returning();
    return p;
  }
  async deleteProject(id: string): Promise<void> {
    await db.delete(projects).where(eq(projects.id, id));
  }

  async getAgents(projectId?: string): Promise<Agent[]> {
    if (projectId) return db.select().from(agents).where(eq(agents.projectId, projectId));
    return db.select().from(agents);
  }
  async getAgent(id: string): Promise<Agent | undefined> {
    const [a] = await db.select().from(agents).where(eq(agents.id, id));
    return a;
  }
  async createAgent(agent: InsertAgent): Promise<Agent> {
    const [a] = await db.insert(agents).values(agent).returning();
    return a;
  }
  async updateAgent(id: string, data: Partial<Agent>): Promise<Agent | undefined> {
    const [a] = await db.update(agents).set({ ...data, updatedAt: new Date() }).where(eq(agents.id, id)).returning();
    return a;
  }

  async getTasks(projectId?: string): Promise<Task[]> {
    if (projectId) return db.select().from(tasks).where(eq(tasks.projectId, projectId)).orderBy(tasks.order);
    return db.select().from(tasks).orderBy(tasks.order);
  }
  async getTask(id: string): Promise<Task | undefined> {
    const [t] = await db.select().from(tasks).where(eq(tasks.id, id));
    return t;
  }
  async createTask(task: InsertTask): Promise<Task> {
    const [t] = await db.insert(tasks).values(task).returning();
    return t;
  }
  async updateTask(id: string, data: Partial<Task>): Promise<Task | undefined> {
    const [t] = await db.update(tasks).set({ ...data, updatedAt: new Date() }).where(eq(tasks.id, id)).returning();
    return t;
  }

  async getCodeFiles(projectId?: string): Promise<CodeFile[]> {
    if (projectId) return db.select().from(codeFiles).where(eq(codeFiles.projectId, projectId));
    return db.select().from(codeFiles);
  }
  async getCodeFile(id: string): Promise<CodeFile | undefined> {
    const [f] = await db.select().from(codeFiles).where(eq(codeFiles.id, id));
    return f;
  }
  async createCodeFile(file: InsertCodeFile): Promise<CodeFile> {
    const [f] = await db.insert(codeFiles).values(file).returning();
    return f;
  }
  async updateCodeFile(id: string, data: Partial<CodeFile>): Promise<CodeFile | undefined> {
    const [f] = await db.update(codeFiles).set({ ...data, updatedAt: new Date() }).where(eq(codeFiles.id, id)).returning();
    return f;
  }

  async getBuilds(projectId?: string): Promise<Build[]> {
    if (projectId) return db.select().from(builds).where(eq(builds.projectId, projectId)).orderBy(desc(builds.createdAt));
    return db.select().from(builds).orderBy(desc(builds.createdAt));
  }
  async getBuild(id: string): Promise<Build | undefined> {
    const [b] = await db.select().from(builds).where(eq(builds.id, id));
    return b;
  }
  async createBuild(build: InsertBuild): Promise<Build> {
    const [b] = await db.insert(builds).values(build).returning();
    return b;
  }
  async updateBuild(id: string, data: Partial<Build>): Promise<Build | undefined> {
    const [b] = await db.update(builds).set(data).where(eq(builds.id, id)).returning();
    return b;
  }

  async getPublishJobs(projectId?: string): Promise<PublishJob[]> {
    if (projectId) return db.select().from(publishJobs).where(eq(publishJobs.projectId, projectId)).orderBy(desc(publishJobs.createdAt));
    return db.select().from(publishJobs).orderBy(desc(publishJobs.createdAt));
  }
  async createPublishJob(job: InsertPublishJob): Promise<PublishJob> {
    const [j] = await db.insert(publishJobs).values(job).returning();
    return j;
  }
  async updatePublishJob(id: string, data: Partial<PublishJob>): Promise<PublishJob | undefined> {
    const [j] = await db.update(publishJobs).set(data).where(eq(publishJobs.id, id)).returning();
    return j;
  }

  async getProjectApiKeys(projectId: string): Promise<ProjectApiKey[]> {
    const result = await db.execute(
      drizzleSql`SELECT * FROM project_api_keys WHERE project_id = ${projectId} ORDER BY created_at DESC`
    );
    return result.rows.map((r: any) => ({
      id: r.id,
      projectId: r.project_id,
      keyName: r.key_name,
      keyMasked: r.key_masked,
      service: r.service,
      createdAt: new Date(r.created_at),
    }));
  }
  async addProjectApiKey(projectId: string, keyName: string, keyValue: string, service: string): Promise<ProjectApiKey> {
    const id = randomUUID();
    const masked = `${keyValue.substring(0, 4)}${"*".repeat(Math.max(0, keyValue.length - 8))}${keyValue.slice(-4)}`;
    await db.execute(
      drizzleSql`INSERT INTO project_api_keys (id, project_id, key_name, key_masked, service)
                 VALUES (${id}, ${projectId}, ${keyName}, ${masked}, ${service})`
    );
    return { id, projectId, keyName, keyMasked: masked, service, createdAt: new Date() };
  }
  async deleteProjectApiKey(keyId: string): Promise<void> {
    await db.execute(drizzleSql`DELETE FROM project_api_keys WHERE id = ${keyId}`);
  }

  async getProjectSnapshots(projectId: string): Promise<ProjectSnapshot[]> {
    return db.select().from(projectSnapshots).where(eq(projectSnapshots.projectId, projectId)).orderBy(desc(projectSnapshots.createdAt));
  }
  async getProjectSnapshot(id: string): Promise<ProjectSnapshot | undefined> {
    const [s] = await db.select().from(projectSnapshots).where(eq(projectSnapshots.id, id));
    return s;
  }
  async createProjectSnapshot(snapshot: InsertProjectSnapshot): Promise<ProjectSnapshot> {
    const [s] = await db.insert(projectSnapshots).values(snapshot).returning();
    return s;
  }
  async deleteProjectSnapshot(id: string): Promise<void> {
    await db.delete(projectSnapshots).where(eq(projectSnapshots.id, id));
  }
}

// ─── In-Memory Fallback ────────────────────────────────────────────────────────
export class MemStorage implements IStorage {
  private users = new Map<string, User>();
  private projects = new Map<string, Project>();
  private agents = new Map<string, Agent>();
  private tasks = new Map<string, Task>();
  private codeFiles = new Map<string, CodeFile>();
  private builds = new Map<string, Build>();
  private publishJobs = new Map<string, PublishJob>();
  private projectApiKeys = new Map<string, ProjectApiKey>();

  constructor() { this.seed(); }

  private seed() {
    const p1Id = randomUUID();
    const p2Id = randomUUID();
    const p3Id = randomUUID();

    const projectList: Project[] = [
      { id: p1Id, name: "NeoCommerce Platform", description: "Full-stack e-commerce platform with AI-powered recommendations, real-time inventory, and 3D product visualization", type: "fullstack", status: "building", progress: 68, createdAt: new Date(Date.now() - 86400000 * 2), updatedAt: new Date() },
      { id: p2Id, name: "CyberQuest 3D Game", description: "Sci-fi 3D adventure game with procedural world generation, multiplayer support, and AI-driven enemy behavior", type: "game", status: "building", progress: 42, createdAt: new Date(Date.now() - 86400000 * 1), updatedAt: new Date() },
      { id: p3Id, name: "HealthTrack Mobile", description: "Flutter mobile health tracker with biometric integration, AI coaching, and real-time wearable sync", type: "mobile", status: "deployed", progress: 100, createdAt: new Date(Date.now() - 86400000 * 5), updatedAt: new Date() },
    ];
    projectList.forEach(p => this.projects.set(p.id, p));

    const agentDefs = [
      { projectId: p1Id, name: "CEO Agent", role: "ceo", task: "Coordinating NeoCommerce sprint planning" },
      { projectId: p1Id, name: "Frontend Agent", role: "frontend", task: "Building React product grid with 3D previews" },
      { projectId: p1Id, name: "Backend Agent", role: "backend", task: "Implementing GraphQL API with Redis caching" },
      { projectId: p2Id, name: "3D Artist Agent", role: "3d-artist", task: "Generating procedural terrain meshes" },
    ];
    agentDefs.forEach(a => {
      const id = randomUUID();
      this.agents.set(id, { id, projectId: a.projectId, name: a.name, role: a.role, status: "working", currentTask: a.task, output: null, logsJson: null, createdAt: new Date(), updatedAt: new Date() });
    });

    const agentsList = Array.from(this.agents.values());
    const taskDefs = [
      { projectId: p1Id, agent: agentsList[1], title: "Design system & component library", desc: "Build reusable atomic design components", status: "completed", priority: "high", order: 1 },
      { projectId: p1Id, agent: agentsList[2], title: "REST API architecture", desc: "Design Express.js API with authentication", status: "completed", priority: "high", order: 2 },
      { projectId: p1Id, agent: agentsList[1], title: "3D product viewer component", desc: "Integrate Three.js for 360-degree view", status: "in-progress", priority: "medium", order: 3 },
      { projectId: p1Id, agent: agentsList[2], title: "Payment gateway integration", desc: "Stripe integration with webhooks", status: "pending", priority: "high", order: 4 },
      { projectId: p2Id, agent: agentsList[3], title: "Terrain generation system", desc: "Procedural mesh generation using Perlin noise", status: "in-progress", priority: "high", order: 1 },
    ];
    taskDefs.forEach(t => {
      const id = randomUUID();
      this.tasks.set(id, { id, projectId: t.projectId, agentId: t.agent.id, title: t.title, description: t.desc, status: t.status, priority: t.priority, order: t.order, createdAt: new Date(), updatedAt: new Date() });
    });

    const buildDefs = [
      { projectId: p3Id, status: "success", logs: "Build successful in 2m 14s", healed: false, platform: "Mobile" },
      { projectId: p1Id, status: "success", logs: "Build completed. 1847 modules compiled", healed: true, platform: "Web" },
      { projectId: p1Id, status: "running", logs: "Compiling TypeScript...", healed: false, platform: "Web" },
    ];
    buildDefs.forEach((b, i) => {
      const id = randomUUID();
      this.builds.set(id, { id, projectId: b.projectId, status: b.status, logs: b.logs, errors: null, healed: b.healed, platform: b.platform, createdAt: new Date(Date.now() - 3600000 * (i + 1)) });
    });

    const jobId = randomUUID();
    this.publishJobs.set(jobId, { id: jobId, projectId: p3Id, platform: "google-play", status: "published", version: "1.2.0", storeUrl: "https://play.google.com", createdAt: new Date(Date.now() - 86400000 * 2) });
  }

  async getUser(id: string) { return this.users.get(id); }
  async getUserByUsername(u: string) { return Array.from(this.users.values()).find(v => v.username === u); }
  async createUser(user: InsertUser): Promise<User> {
    const id = randomUUID();
    const u: User = { ...user, id };
    this.users.set(id, u);
    return u;
  }

  async getProjects() { return Array.from(this.projects.values()).sort((a, b) => +b.createdAt! - +a.createdAt!); }
  async getProject(id: string) { return this.projects.get(id); }
  async createProject(project: InsertProject): Promise<Project> {
    const id = randomUUID();
    const now = new Date();
    const p: Project = { ...project, id, progress: project.progress ?? 0, status: project.status ?? "initializing", createdAt: now, updatedAt: now };
    this.projects.set(id, p);
    return p;
  }
  async updateProject(id: string, data: Partial<Project>) {
    const p = this.projects.get(id);
    if (!p) return undefined;
    const u = { ...p, ...data, updatedAt: new Date() };
    this.projects.set(id, u);
    return u;
  }
  async deleteProject(id: string) { this.projects.delete(id); }

  async getAgents(projectId?: string) {
    const all = Array.from(this.agents.values());
    return projectId ? all.filter(a => a.projectId === projectId) : all;
  }
  async getAgent(id: string) { return this.agents.get(id); }
  async createAgent(agent: InsertAgent): Promise<Agent> {
    const id = randomUUID();
    const now = new Date();
    const a: Agent = { ...agent, id, status: agent.status ?? "idle", currentTask: agent.currentTask ?? null, output: null, logsJson: null, createdAt: now, updatedAt: now };
    this.agents.set(id, a);
    return a;
  }
  async updateAgent(id: string, data: Partial<Agent>) {
    const a = this.agents.get(id);
    if (!a) return undefined;
    const u = { ...a, ...data, updatedAt: new Date() };
    this.agents.set(id, u);
    return u;
  }

  async getTasks(projectId?: string) {
    const all = Array.from(this.tasks.values());
    return projectId ? all.filter(t => t.projectId === projectId) : all;
  }
  async getTask(id: string) { return this.tasks.get(id); }
  async createTask(task: InsertTask): Promise<Task> {
    const id = randomUUID();
    const now = new Date();
    const t: Task = { ...task, id, status: task.status ?? "pending", priority: task.priority ?? "medium", order: task.order ?? 0, agentId: task.agentId ?? null, createdAt: now, updatedAt: now };
    this.tasks.set(id, t);
    return t;
  }
  async updateTask(id: string, data: Partial<Task>) {
    const t = this.tasks.get(id);
    if (!t) return undefined;
    const u = { ...t, ...data, updatedAt: new Date() };
    this.tasks.set(id, u);
    return u;
  }

  async getCodeFiles(projectId?: string) {
    const all = Array.from(this.codeFiles.values());
    return projectId ? all.filter(f => f.projectId === projectId) : all;
  }
  async getCodeFile(id: string) { return this.codeFiles.get(id); }
  async createCodeFile(file: InsertCodeFile): Promise<CodeFile> {
    const id = randomUUID();
    const now = new Date();
    const f: CodeFile = { ...file, id, language: file.language ?? "typescript", isHealed: file.isHealed ?? false, createdAt: now, updatedAt: now };
    this.codeFiles.set(id, f);
    return f;
  }
  async updateCodeFile(id: string, data: Partial<CodeFile>) {
    const f = this.codeFiles.get(id);
    if (!f) return undefined;
    const u = { ...f, ...data, updatedAt: new Date() };
    this.codeFiles.set(id, u);
    return u;
  }

  async getBuilds(projectId?: string) {
    const all = Array.from(this.builds.values()).sort((a, b) => +b.createdAt! - +a.createdAt!);
    return projectId ? all.filter(b => b.projectId === projectId) : all;
  }
  async getBuild(id: string) { return this.builds.get(id); }
  async createBuild(build: InsertBuild): Promise<Build> {
    const id = randomUUID();
    const b: Build = { ...build, id, status: build.status ?? "pending", logs: build.logs ?? null, errors: build.errors ?? null, healed: build.healed ?? false, platform: build.platform ?? null, createdAt: new Date() };
    this.builds.set(id, b);
    return b;
  }
  async updateBuild(id: string, data: Partial<Build>) {
    const b = this.builds.get(id);
    if (!b) return undefined;
    const u = { ...b, ...data };
    this.builds.set(id, u);
    return u;
  }

  async getPublishJobs(projectId?: string) {
    const all = Array.from(this.publishJobs.values()).sort((a, b) => +b.createdAt! - +a.createdAt!);
    return projectId ? all.filter(j => j.projectId === projectId) : all;
  }
  async createPublishJob(job: InsertPublishJob): Promise<PublishJob> {
    const id = randomUUID();
    const j: PublishJob = { ...job, id, status: job.status ?? "pending", version: job.version ?? null, storeUrl: job.storeUrl ?? null, createdAt: new Date() };
    this.publishJobs.set(id, j);
    return j;
  }
  async updatePublishJob(id: string, data: Partial<PublishJob>) {
    const j = this.publishJobs.get(id);
    if (!j) return undefined;
    const u = { ...j, ...data };
    this.publishJobs.set(id, u);
    return u;
  }

  async getProjectApiKeys(projectId: string): Promise<ProjectApiKey[]> {
    return Array.from(this.projectApiKeys.values()).filter(k => k.projectId === projectId);
  }
  async addProjectApiKey(projectId: string, keyName: string, keyValue: string, service: string): Promise<ProjectApiKey> {
    const id = randomUUID();
    const masked = `${keyValue.substring(0, 4)}${"*".repeat(Math.max(0, keyValue.length - 8))}${keyValue.slice(-4)}`;
    const key: ProjectApiKey = { id, projectId, keyName, keyMasked: masked, service, createdAt: new Date() };
    this.projectApiKeys.set(id, key);
    return key;
  }
  async deleteProjectApiKey(keyId: string): Promise<void> {
    this.projectApiKeys.delete(keyId);
  }

  private projectSnapshotsMap = new Map<string, ProjectSnapshot>();

  async getProjectSnapshots(projectId: string): Promise<ProjectSnapshot[]> {
    return Array.from(this.projectSnapshotsMap.values())
      .filter(s => s.projectId === projectId)
      .sort((a, b) => +b.createdAt! - +a.createdAt!);
  }
  async getProjectSnapshot(id: string): Promise<ProjectSnapshot | undefined> {
    return this.projectSnapshotsMap.get(id);
  }
  async createProjectSnapshot(snapshot: InsertProjectSnapshot): Promise<ProjectSnapshot> {
    const id = randomUUID();
    const s: ProjectSnapshot = {
      id,
      projectId: snapshot.projectId ?? null,
      snapshotData: snapshot.snapshotData,
      label: snapshot.label,
      createdAt: new Date(),
    };
    this.projectSnapshotsMap.set(id, s);
    return s;
  }
  async deleteProjectSnapshot(id: string): Promise<void> {
    this.projectSnapshotsMap.delete(id);
  }
}

// ─── Auto-select storage backend ──────────────────────────────────────────────
async function createStorage(): Promise<IStorage> {
  if (process.env.DATABASE_URL) {
    try {
      // Quick connectivity test
      await db.execute(drizzleSql`SELECT 1`);
      console.log("[Storage] Using PostgreSQL database");
      return new DatabaseStorage();
    } catch (err) {
      console.warn("[Storage] DB connection failed, falling back to MemStorage:", (err as Error).message);
    }
  }
  console.log("[Storage] Using in-memory storage");
  return new MemStorage();
}

// Export a lazy-initialized storage singleton
let _storage: IStorage | null = null;

export async function getStorage(): Promise<IStorage> {
  if (!_storage) _storage = await createStorage();
  return _storage;
}

// Sync accessor — initialized in server/index.ts boot
export let storage: IStorage = new MemStorage();

export async function initStorage() {
  storage = await createStorage();
  return storage;
}
