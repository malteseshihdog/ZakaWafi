import * as fs from "fs";
import * as path from "path";
import { getProjectDir, ensureProjectDir } from "./executor";

export interface FsFile {
  path: string;
  content: string;
  language: string;
  size: number;
  lastModified: Date;
}

export interface FsWriteResult {
  success: boolean;
  path: string;
  absolutePath: string;
  size: number;
  error?: string;
}

// ─── Detect language from file extension ─────────────────────────────────────
function detectLanguage(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const map: Record<string, string> = {
    ".ts": "typescript", ".tsx": "typescript", ".js": "javascript",
    ".jsx": "javascript", ".py": "python", ".dart": "dart",
    ".json": "json", ".yaml": "yaml", ".yml": "yaml",
    ".html": "html", ".css": "css", ".md": "markdown",
    ".sh": "shell", ".sql": "sql", ".go": "go", ".rs": "rust",
    ".java": "java", ".kt": "kotlin", ".swift": "swift",
    ".c": "c", ".cpp": "cpp", ".h": "c", ".gradle": "groovy",
    ".xml": "xml", ".toml": "toml", ".env": "plaintext",
  };
  return map[ext] || "plaintext";
}

// ─── Sanitize path to prevent traversal attacks ───────────────────────────────
function safePath(projectId: string, filePath: string): string {
  const base = getProjectDir(projectId);
  const resolved = path.resolve(base, filePath.replace(/^\//, ""));
  if (!resolved.startsWith(base)) {
    throw new Error("Path traversal detected");
  }
  return resolved;
}

// ─── Write a single file ──────────────────────────────────────────────────────
export function writeFile(projectId: string, filePath: string, content: string): FsWriteResult {
  try {
    const absPath = safePath(projectId, filePath);
    const dir = path.dirname(absPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    fs.writeFileSync(absPath, content, "utf-8");
    const stat = fs.statSync(absPath);

    return {
      success: true,
      path: filePath,
      absolutePath: absPath,
      size: stat.size,
    };
  } catch (err: any) {
    return { success: false, path: filePath, absolutePath: "", size: 0, error: err.message };
  }
}

// ─── Write many files at once ─────────────────────────────────────────────────
export function writeFiles(
  projectId: string,
  files: Array<{ path: string; content: string }>
): FsWriteResult[] {
  ensureProjectDir(projectId);
  return files.map(f => writeFile(projectId, f.path, f.content));
}

// ─── Read a file ─────────────────────────────────────────────────────────────
export function readFile(projectId: string, filePath: string): FsFile | null {
  try {
    const absPath = safePath(projectId, filePath);
    if (!fs.existsSync(absPath)) return null;
    const content = fs.readFileSync(absPath, "utf-8");
    const stat = fs.statSync(absPath);
    return {
      path: filePath,
      content,
      language: detectLanguage(filePath),
      size: stat.size,
      lastModified: stat.mtime,
    };
  } catch {
    return null;
  }
}

// ─── List files in a project ──────────────────────────────────────────────────
export function listFiles(projectId: string, subdir?: string): FsFile[] {
  const base = getProjectDir(projectId);
  const startDir = subdir ? path.join(base, subdir) : base;
  if (!fs.existsSync(startDir)) return [];

  const results: FsFile[] = [];
  const EXCLUDE = new Set(["node_modules", ".git", ".dart_tool", "build", ".pub-cache", "dist", ".next"]);

  function walk(current: string) {
    let entries;
    try { entries = fs.readdirSync(current, { withFileTypes: true }); }
    catch { return; }

    for (const entry of entries) {
      if (EXCLUDE.has(entry.name)) continue;
      const abs = path.join(current, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
      } else {
        try {
          const stat = fs.statSync(abs);
          const relativePath = path.relative(base, abs);
          if (stat.size < 2 * 1024 * 1024) { // skip files > 2MB
            results.push({
              path: relativePath,
              content: fs.readFileSync(abs, "utf-8"),
              language: detectLanguage(relativePath),
              size: stat.size,
              lastModified: stat.mtime,
            });
          }
        } catch {}
      }
    }
  }

  walk(startDir);
  return results;
}

// ─── Delete a file ────────────────────────────────────────────────────────────
export function deleteFile(projectId: string, filePath: string): boolean {
  try {
    const absPath = safePath(projectId, filePath);
    if (fs.existsSync(absPath)) fs.unlinkSync(absPath);
    return true;
  } catch {
    return false;
  }
}

// ─── Check if project directory exists ───────────────────────────────────────
export function projectExists(projectId: string): boolean {
  return fs.existsSync(getProjectDir(projectId));
}

// ─── Get stats about the project directory ───────────────────────────────────
export function getProjectStats(projectId: string): {
  exists: boolean;
  fileCount: number;
  totalSizeBytes: number;
  languages: Record<string, number>;
} {
  const files = listFiles(projectId);
  const langs: Record<string, number> = {};
  for (const f of files) {
    langs[f.language] = (langs[f.language] || 0) + 1;
  }
  return {
    exists: fs.existsSync(getProjectDir(projectId)),
    fileCount: files.length,
    totalSizeBytes: files.reduce((acc, f) => acc + f.size, 0),
    languages: langs,
  };
}
