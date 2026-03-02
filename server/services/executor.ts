import { exec, spawn } from "child_process";
import { promisify } from "util";
import * as fs from "fs";
import * as path from "path";
import { db } from "../db";
import { sql } from "drizzle-orm";

const execAsync = promisify(exec);

const PROJECTS_ROOT = path.resolve(process.cwd(), "projects");

// Ensure the /projects root directory exists
if (!fs.existsSync(PROJECTS_ROOT)) {
  fs.mkdirSync(PROJECTS_ROOT, { recursive: true });
  console.log(`[Executor] Created projects root at ${PROJECTS_ROOT}`);
}

export interface ExecutionResult {
  success: boolean;
  output: string;
  error: string;
  exitCode: number;
  duration: number;
}

export interface JobRecord {
  id: string;
  projectId: string;
  command: string;
  status: "pending" | "running" | "success" | "failed";
  output: string | null;
  error: string | null;
  exitCode: number | null;
  createdAt: Date;
  completedAt: Date | null;
}

// ─── Safe command whitelist ────────────────────────────────────────────────────
const ALLOWED_COMMANDS = new Set([
  "npm install",
  "npm init",
  "npm run build",
  "npm run dev",
  "npm ci",
  "npx",
  "mkdir",
  "touch",
  "ls",
  "cat",
  "echo",
  "flutter pub get",
  "flutter build apk",
  "dart pub get",
  "git init",
  "git add",
  "git status",
]);

function isCommandAllowed(command: string): boolean {
  const base = command.trim().split(/\s+/).slice(0, 2).join(" ");
  for (const allowed of ALLOWED_COMMANDS) {
    if (command.trim().startsWith(allowed.split(" ")[0])) return true;
  }
  return false;
}

// ─── Create project directory ─────────────────────────────────────────────────
export function getProjectDir(projectId: string): string {
  return path.join(PROJECTS_ROOT, projectId);
}

export function ensureProjectDir(projectId: string): string {
  const dir = getProjectDir(projectId);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

// ─── Execute a shell command in project context ───────────────────────────────
export async function executeInProject(
  projectId: string,
  command: string,
  options?: { timeout?: number; saveToDb?: boolean }
): Promise<ExecutionResult> {
  const { timeout = 60000, saveToDb = true } = options || {};

  if (!isCommandAllowed(command)) {
    return {
      success: false,
      output: "",
      error: `Command not in allowlist: "${command.split(" ")[0]}"`,
      exitCode: 126,
      duration: 0,
    };
  }

  const projectDir = ensureProjectDir(projectId);
  const start = Date.now();

  let jobId: string | null = null;
  if (saveToDb) {
    try {
      const result = await db.execute(
        sql`INSERT INTO execution_jobs (project_id, command, status)
            VALUES (${projectId}, ${command}, 'running')
            RETURNING id`
      );
      jobId = (result.rows[0] as any)?.id || null;
    } catch {}
  }

  return new Promise((resolve) => {
    let output = "";
    let error = "";
    let timedOut = false;

    const child = spawn("bash", ["-c", command], {
      cwd: projectDir,
      env: { ...process.env, PATH: process.env.PATH },
      timeout,
    });

    child.stdout.on("data", (data) => { output += data.toString(); });
    child.stderr.on("data", (data) => { error += data.toString(); });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, timeout);

    child.on("close", async (code) => {
      clearTimeout(timer);
      const duration = Date.now() - start;
      const exitCode = timedOut ? 124 : (code ?? 1);
      const success = exitCode === 0;

      if (timedOut) error = `Command timed out after ${timeout}ms\n` + error;

      if (jobId) {
        try {
          await db.execute(
            sql`UPDATE execution_jobs
                SET status = ${success ? "success" : "failed"},
                    output = ${output.slice(0, 10000)},
                    error = ${error.slice(0, 5000)},
                    exit_code = ${exitCode},
                    completed_at = NOW()
                WHERE id = ${jobId}`
          );
        } catch {}
      }

      console.log(`[Executor] "${command}" exit=${exitCode} in ${duration}ms`);
      resolve({ success, output, error, exitCode, duration });
    });
  });
}

// ─── npm install helper ───────────────────────────────────────────────────────
export async function npmInstall(
  projectId: string,
  packages?: string[]
): Promise<ExecutionResult> {
  const dir = ensureProjectDir(projectId);
  const cmd = packages?.length
    ? `npm install ${packages.join(" ")} --save`
    : "npm install";
  return executeInProject(projectId, cmd, { timeout: 120000 });
}

// ─── Initialize a new npm project ────────────────────────────────────────────
export async function initNpmProject(projectId: string, projectName: string): Promise<ExecutionResult> {
  ensureProjectDir(projectId);
  return executeInProject(projectId, `npm init -y`, { timeout: 30000 });
}

// ─── Get execution history for a project ─────────────────────────────────────
export async function getExecutionHistory(projectId: string): Promise<JobRecord[]> {
  try {
    const result = await db.execute(
      sql`SELECT * FROM execution_jobs WHERE project_id = ${projectId} ORDER BY created_at DESC LIMIT 50`
    );
    return result.rows as any[];
  } catch {
    return [];
  }
}

// ─── Run a script file directly (no allowlist — internal use only) ────────────
export async function runScriptFile(
  projectId: string,
  filename: string,
  options?: { timeout?: number }
): Promise<ExecutionResult & { runtime: string }> {
  const { timeout = 15000 } = options || {};
  const projectDir = ensureProjectDir(projectId);
  const filePath = path.join(projectDir, filename);

  if (!fs.existsSync(filePath)) {
    return { success: false, output: "", error: `File not found: ${filename}`, exitCode: 1, duration: 0, runtime: "none" };
  }

  const ext = path.extname(filename).toLowerCase();
  let runtime: string;
  let args: string[];

  if (ext === ".py") {
    // Try python3 first, then python
    const hasPython3 = await new Promise<boolean>(r => {
      exec("which python3", (err) => r(!err));
    });
    const hasPython = await new Promise<boolean>(r => {
      exec("which python", (err) => r(!err));
    });
    if (hasPython3) { runtime = "python3"; args = [filename]; }
    else if (hasPython) { runtime = "python"; args = [filename]; }
    else {
      return {
        success: false, output: "",
        error: `ModuleNotFoundError: Python runtime not installed.\npython3: command not found\n\nThe system cannot execute .py files without a Python interpreter.`,
        exitCode: 127, duration: 0, runtime: "python3",
      };
    }
  } else if (ext === ".js" || ext === ".mjs") {
    runtime = "node"; args = [filename];
  } else if (ext === ".ts") {
    runtime = "npx"; args = ["tsx", filename];
  } else if (ext === ".dart") {
    runtime = "dart"; args = ["run", filename];
  } else {
    return { success: false, output: "", error: `Unsupported file type: ${ext}`, exitCode: 1, duration: 0, runtime: "none" };
  }

  const start = Date.now();
  return new Promise((resolve) => {
    let output = ""; let error = "";
    const child = spawn(runtime, args, { cwd: projectDir, env: { ...process.env, PATH: process.env.PATH }, timeout });
    child.stdout.on("data", d => { output += d.toString(); });
    child.stderr.on("data", d => { error += d.toString(); });
    const timer = setTimeout(() => { child.kill("SIGTERM"); }, timeout);
    child.on("close", (code) => {
      clearTimeout(timer);
      const duration = Date.now() - start;
      const exitCode = code ?? 1;
      console.log(`[Executor] run ${runtime} ${filename} → exit=${exitCode} in ${duration}ms`);
      resolve({ success: exitCode === 0, output, error, exitCode, duration, runtime });
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ success: false, output: "", error: err.message, exitCode: 1, duration: Date.now() - start, runtime });
    });
  });
}

// ─── Classify error type from stderr ─────────────────────────────────────────
export function classifyError(stderr: string, exitCode: number): {
  type: "syntax" | "module" | "runtime" | "timeout" | "not-found" | "unknown";
  description: string;
} {
  const s = stderr.toLowerCase();
  if (exitCode === 124) return { type: "timeout", description: "Script timed out" };
  if (exitCode === 127 || s.includes("command not found") || s.includes("not found")) {
    return { type: "not-found", description: "Runtime or command not found" };
  }
  if (s.includes("syntaxerror") || s.includes("syntax error") || s.includes("unexpected token") || s.includes("invalid or unexpected")) {
    return { type: "syntax", description: "Syntax error in code" };
  }
  if (s.includes("modulenotfounderror") || s.includes("cannot find module") || s.includes("importerror") || s.includes("no module named")) {
    return { type: "module", description: "Missing module or import error" };
  }
  if (s.includes("referenceerror") || s.includes("nameerror") || s.includes("typeerror") || s.includes("attributeerror")) {
    return { type: "runtime", description: "Runtime error (undefined variable / type mismatch)" };
  }
  return { type: "unknown", description: "Unknown error" };
}

// ─── Get directory tree for a project ────────────────────────────────────────
export function getDirectoryTree(projectId: string): {
  exists: boolean;
  tree: string[];
  fileCount: number;
  sizeBytes: number;
} {
  const dir = getProjectDir(projectId);
  if (!fs.existsSync(dir)) return { exists: false, tree: [], fileCount: 0, sizeBytes: 0 };

  const tree: string[] = [];
  let fileCount = 0;
  let sizeBytes = 0;

  function walk(current: string, prefix: string = "") {
    const entries = fs.readdirSync(current, { withFileTypes: true });
    entries
      .filter(e => !["node_modules", ".git", ".dart_tool", "build", ".pub-cache"].includes(e.name))
      .forEach((entry) => {
        if (entry.isDirectory()) {
          tree.push(`${prefix}📁 ${entry.name}/`);
          walk(path.join(current, entry.name), prefix + "  ");
        } else {
          const stat = fs.statSync(path.join(current, entry.name));
          tree.push(`${prefix}📄 ${entry.name} (${stat.size}B)`);
          fileCount++;
          sizeBytes += stat.size;
        }
      });
  }

  walk(dir);
  return { exists: true, tree, fileCount, sizeBytes };
}
