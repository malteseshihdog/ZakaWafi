import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Terminal, FolderOpen, Cpu, Radio, Play, Loader2,
  CheckCircle2, XCircle, FileCode2, RefreshCw,
  Zap, Activity, Database, Shield, Folder,
  ChevronRight, Wifi, WifiOff, HardDrive, Bot,
} from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import type { Project } from "@shared/schema";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

interface ExecResult {
  success: boolean;
  output: string;
  error: string;
  exitCode: number;
  duration: number;
}

interface ExecJob {
  id: string;
  projectId: string;
  command: string;
  status: "pending" | "running" | "success" | "failed";
  output: string | null;
  error: string | null;
  exitCode: number | null;
  createdAt: string;
}

interface FsFile {
  path: string;
  language: string;
  size: number;
  lastModified: string;
}

interface RadarSatellite {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  altitude: number;
  inclination: number;
  color: string;
  signalStrength: number;
  detected: boolean;
  angle: number;
}

const ALLOWED_CMDS = [
  { cmd: "ls -la", label: "List Files" },
  { cmd: "npm init -y", label: "Init NPM" },
  { cmd: "npm install", label: "npm install" },
  { cmd: "echo 'Hello ZakaWafi'", label: "Echo Test" },
  { cmd: "git init", label: "Git Init" },
  { cmd: "git status", label: "Git Status" },
];

// ─── Execution Terminal ───────────────────────────────────────────────────────
function ExecutionTerminal({ projectId }: { projectId: string }) {
  const [command, setCommand] = useState("");
  const [output, setOutput] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const outputRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();

  const { data: history = [] } = useQuery<ExecJob[]>({
    queryKey: ["/api/projects", projectId, "execute/history"],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/projects/${projectId}/execute/history`);
      return res.json();
    },
    enabled: !!projectId,
    refetchInterval: 5000,
  });

  useEffect(() => {
    outputRef.current?.scrollTo(0, outputRef.current.scrollHeight);
  }, [output]);

  const runCommand = async (cmd?: string) => {
    const toRun = (cmd || command).trim();
    if (!toRun || running) return;
    setRunning(true);
    setOutput(prev => [...prev, `$ ${toRun}`, "Running..."]);

    try {
      const res = await apiRequest("POST", `/api/projects/${projectId}/execute`, { command: toRun });
      const result: ExecResult = await res.json();
      const lines: string[] = [];
      if (result.output) lines.push(...result.output.split("\n").filter(Boolean));
      if (result.error) lines.push(...result.error.split("\n").filter(l => l).map(l => `⚠ ${l}`));
      lines.push(`Exit: ${result.exitCode} | ${result.duration}ms`);
      setOutput(prev => [...prev.slice(0, -1), ...lines]);
      if (!result.success) toast({ title: `Command failed (exit ${result.exitCode})`, variant: "destructive" });
    } catch (e: any) {
      setOutput(prev => [...prev.slice(0, -1), `✗ Error: ${e.message}`]);
    } finally {
      setRunning(false);
      setCommand("");
    }
  };

  return (
    <div className="glow-card rounded-lg flex flex-col h-full">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border/30">
        <Terminal className="w-4 h-4 text-primary" />
        <h2 className="text-sm font-semibold uppercase tracking-wider">Execution Core</h2>
        <Badge variant="outline" className="ml-auto text-[9px] border-green-400/20 text-green-400">
          {history.length} jobs
        </Badge>
      </div>

      <div className="flex gap-1 px-3 py-2 border-b border-border/20 flex-wrap">
        {ALLOWED_CMDS.map(c => (
          <button
            key={c.cmd}
            onClick={() => runCommand(c.cmd)}
            disabled={running || !projectId}
            className="text-[10px] px-2 py-0.5 rounded border border-border/30 text-muted-foreground hover:border-primary/30 hover:text-primary transition-all disabled:opacity-40"
            data-testid={`cmd-${c.label.toLowerCase().replace(/\s+/g, "-")}`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div
        ref={outputRef}
        className="flex-1 overflow-y-auto bg-background/60 px-4 py-3 font-mono text-[11px] space-y-0.5"
        style={{ minHeight: "180px", maxHeight: "240px" }}
      >
        {output.length === 0 ? (
          <div className="text-muted-foreground/30 py-4 text-center">
            Select a project and run a command<br />
            <span className="text-[10px]">_ <span className="animate-blink">|</span></span>
          </div>
        ) : (
          output.map((line, i) => (
            <div key={i} className={cn(
              "leading-relaxed",
              line.startsWith("$") ? "text-primary" :
                line.startsWith("⚠") ? "text-yellow-400" :
                  line.startsWith("✗") ? "text-destructive" :
                    line.startsWith("Exit:") ? "text-muted-foreground/50" :
                      "text-green-400/80"
            )}>
              {line}
            </div>
          ))
        )}
        {running && <div className="text-primary animate-pulse">▌</div>}
      </div>

      <div className="flex gap-2 p-3 border-t border-border/20">
        <Input
          value={command}
          onChange={e => setCommand(e.target.value)}
          onKeyDown={e => e.key === "Enter" && runCommand()}
          placeholder="Type a command (npm install, git init, ls, ...)"
          className="font-mono text-xs bg-background/50 border-border/40"
          disabled={running || !projectId}
          data-testid="input-terminal-command"
        />
        <Button
          size="sm"
          onClick={() => runCommand()}
          disabled={running || !command.trim() || !projectId}
          className="gap-1 flex-shrink-0"
          data-testid="button-run-command"
        >
          {running ? <Loader2 className="w-3 h-3 animate-spin" /> : <Play className="w-3 h-3" />}
          Run
        </Button>
      </div>
    </div>
  );
}

// ─── File System Manager ──────────────────────────────────────────────────────
function FileSystemManager({ projectId }: { projectId: string }) {
  const [newFilePath, setNewFilePath] = useState("");
  const [newFileContent, setNewFileContent] = useState("");
  const [selectedFile, setSelectedFile] = useState<FsFile | null>(null);
  const [fileContent, setFileContent] = useState("");
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: fsData, isLoading } = useQuery<{ files: FsFile[]; stats: any }>({
    queryKey: ["/api/projects", projectId, "fs"],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/projects/${projectId}/fs`);
      return res.json();
    },
    enabled: !!projectId,
    refetchInterval: 10000,
  });

  const writeFileMutation = useMutation({
    mutationFn: async ({ path, content }: { path: string; content: string }) => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/fs/write`, { path, content });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "File written to disk" });
      setNewFilePath("");
      setNewFileContent("");
      qc.invalidateQueries({ queryKey: ["/api/projects", projectId, "fs"] });
    },
  });

  const readFileMutation = useMutation({
    mutationFn: async (path: string) => {
      const res = await apiRequest("GET", `/api/projects/${projectId}/fs/read?path=${encodeURIComponent(path)}`);
      return res.json();
    },
    onSuccess: (data) => {
      setFileContent(data.content || "");
    },
  });

  const files = fsData?.files || [];
  const stats = fsData?.stats || {};

  return (
    <div className="glow-card rounded-lg">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border/30">
        <HardDrive className="w-4 h-4 text-primary" />
        <h2 className="text-sm font-semibold uppercase tracking-wider">File System</h2>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[10px] text-muted-foreground font-mono">{stats.fileCount || 0} files</span>
          <Badge variant="outline" className="text-[9px] border-primary/20 text-primary/70">
            {stats.exists ? "On Disk" : "No files yet"}
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-0 divide-border/20">
        <div className="border-r border-border/20 p-4">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-3">Project Files on Disk</p>
          {isLoading ? (
            <div className="flex items-center gap-2 text-muted-foreground text-xs py-4">
              <Loader2 className="w-4 h-4 animate-spin" />Loading...
            </div>
          ) : files.length === 0 ? (
            <p className="text-[11px] text-muted-foreground py-4">No files yet. Generate project files or write them manually.</p>
          ) : (
            <div className="space-y-0.5 max-h-52 overflow-y-auto font-mono text-[10px]">
              {files.map(f => (
                <button
                  key={f.path}
                  onClick={() => { setSelectedFile(f); readFileMutation.mutate(f.path); }}
                  className={cn("w-full text-left flex items-center gap-2 px-2 py-1 rounded hover:bg-primary/5 transition-colors", selectedFile?.path === f.path && "bg-primary/8 text-primary")}
                  data-testid={`file-${f.path.replace(/\//g, "-")}`}
                >
                  <FileCode2 className="w-3 h-3 text-muted-foreground/40 flex-shrink-0" />
                  <span className="truncate flex-1">{f.path}</span>
                  <span className="text-muted-foreground/40 flex-shrink-0">{f.size}B</span>
                </button>
              ))}
            </div>
          )}

          {selectedFile && fileContent && (
            <div className="mt-3 pt-3 border-t border-border/20">
              <p className="text-[10px] text-muted-foreground mb-2">{selectedFile.path}</p>
              <pre className="text-[10px] font-mono bg-background/60 rounded p-2 max-h-32 overflow-auto text-green-400/70 border border-border/20">
                {fileContent.slice(0, 500)}{fileContent.length > 500 ? "\n..." : ""}
              </pre>
            </div>
          )}
        </div>

        <div className="p-4">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-3">Write New File</p>
          <div className="space-y-2">
            <Input
              value={newFilePath}
              onChange={e => setNewFilePath(e.target.value)}
              placeholder="src/components/MyComponent.tsx"
              className="text-xs font-mono bg-background/50 border-border/40 h-7"
              data-testid="input-new-file-path"
            />
            <Textarea
              value={newFileContent}
              onChange={e => setNewFileContent(e.target.value)}
              placeholder={`// Write your code here\nexport function MyComponent() {\n  return <div>Hello ZakaWafi</div>;\n}`}
              className="text-xs font-mono bg-background/50 border-border/40 resize-none"
              rows={6}
              data-testid="input-new-file-content"
            />
            <Button
              size="sm"
              onClick={() => writeFileMutation.mutate({ path: newFilePath, content: newFileContent })}
              disabled={!newFilePath || !newFileContent || writeFileMutation.isPending || !projectId}
              className="w-full gap-2"
              data-testid="button-write-file"
            >
              {writeFileMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <HardDrive className="w-3 h-3" />}
              Write to Disk
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── AI File Generator ─────────────────────────────────────────────────────────
function AiFileGenerator({ projectId }: { projectId: string }) {
  const [filePath, setFilePath] = useState("src/components/Hero.tsx");
  const [prompt, setPrompt] = useState("");
  const [language, setLanguage] = useState("typescript");
  const [result, setResult] = useState<{ content: string; aiPowered: boolean } | null>(null);
  const { toast } = useToast();

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/ai-generate-file`, { filePath, prompt, language });
      return res.json();
    },
    onSuccess: (data) => {
      setResult(data);
      toast({ title: "File generated by AI", description: `${filePath} written to disk` });
    },
    onError: () => toast({ title: "Generation failed", variant: "destructive" }),
  });

  return (
    <div className="glow-card rounded-lg p-4">
      <div className="flex items-center gap-2 mb-4">
        <Bot className="w-4 h-4 text-violet-400" />
        <h2 className="text-sm font-semibold uppercase tracking-wider">AI Code Writer</h2>
        <Badge variant="outline" className="ml-auto text-[9px] border-violet-400/20 text-violet-400/70">
          Gemini 2.5 Pro
        </Badge>
      </div>

      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-2">
            <label className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1 block">File Path</label>
            <Input
              value={filePath}
              onChange={e => setFilePath(e.target.value)}
              placeholder="src/api/auth.ts"
              className="text-xs font-mono bg-background/50 border-border/40 h-7"
              data-testid="input-ai-file-path"
            />
          </div>
          <div>
            <label className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1 block">Language</label>
            <Select value={language} onValueChange={setLanguage}>
              <SelectTrigger className="h-7 text-xs bg-background/50 border-border/40" data-testid="select-language">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["typescript", "javascript", "python", "dart", "css", "sql", "yaml"].map(l => (
                  <SelectItem key={l} value={l} className="text-xs">{l}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Textarea
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          placeholder="e.g. Create a React authentication form with email/password validation, Zod schema, and submit handler..."
          className="text-xs bg-background/50 border-border/40 resize-none"
          rows={3}
          data-testid="input-ai-prompt"
        />

        <Button
          onClick={() => generateMutation.mutate()}
          disabled={!filePath || !prompt || generateMutation.isPending || !projectId}
          className="w-full gap-2"
          data-testid="button-ai-generate"
        >
          {generateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
          {generateMutation.isPending ? "Gemini is writing..." : "Generate with AI"}
        </Button>

        {result && (
          <div className="mt-2 rounded border border-border/20 bg-background/40">
            <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/20">
              <FileCode2 className="w-3 h-3 text-primary" />
              <span className="text-[10px] font-mono text-primary">{filePath}</span>
              <Badge variant="outline" className={cn("ml-auto text-[8px] h-4 px-1.5", result.aiPowered ? "border-violet-400/20 text-violet-400" : "border-border/30 text-muted-foreground")}>
                {result.aiPowered ? "Gemini" : "Offline"}
              </Badge>
            </div>
            <pre className="text-[10px] font-mono text-green-400/70 p-3 max-h-40 overflow-auto leading-relaxed">
              {result.content.slice(0, 800)}{result.content.length > 800 ? "\n..." : ""}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Live Radar Physics Feed ──────────────────────────────────────────────────
function RadarPhysicsFeed() {
  const [connected, setConnected] = useState(false);
  const [satellites, setSatellites] = useState<RadarSatellite[]>([]);
  const [sweepAngle, setSweepAngle] = useState(0);
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    const es = new EventSource("/api/radar/stream");
    eventSourceRef.current = es;

    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.type === "connected") setConnected(true);
        if (data.type === "radar") {
          setSatellites(data.satellites);
          setSweepAngle(data.sweepAngle);
          setLastUpdate(new Date(data.timestamp));
        }
      } catch {}
    };

    return () => { es.close(); setConnected(false); };
  }, []);

  const sweepDeg = Math.round((sweepAngle * 180) / Math.PI);

  return (
    <div className="glow-card rounded-lg">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border/30">
        <Radio className="w-4 h-4 text-primary" />
        <h2 className="text-sm font-semibold uppercase tracking-wider">Radar Physics Engine</h2>
        <div className="ml-auto flex items-center gap-2">
          {connected ? (
            <Badge variant="outline" className="text-[9px] border-green-400/20 text-green-400">
              <div className="w-1.5 h-1.5 rounded-full bg-green-400 mr-1 animate-glow-pulse" />
              Live SSE
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[9px] border-muted/20 text-muted-foreground">
              <WifiOff className="w-2.5 h-2.5 mr-1" />
              Disconnected
            </Badge>
          )}
        </div>
      </div>

      <div className="p-4">
        <div className="flex items-center gap-4 mb-4 text-[11px] font-mono">
          <div className="flex items-center gap-1.5 text-muted-foreground">
            Sweep: <span className="text-primary">{sweepDeg}°</span>
          </div>
          <div className="flex items-center gap-1.5 text-muted-foreground">
            Objects: <span className="text-primary">{satellites.filter(s => s.detected).length}</span> detected
          </div>
          <div className="flex items-center gap-1.5 text-muted-foreground text-[10px] ml-auto">
            {lastUpdate ? lastUpdate.toLocaleTimeString() : "—"}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="border-b border-border/20">
                {["ID", "Name", "Position (X,Z)", "Alt (km)", "Signal", "Status"].map(h => (
                  <th key={h} className="text-left py-1.5 px-2 text-[10px] uppercase tracking-wider text-muted-foreground font-normal">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {satellites.length === 0 ? (
                <tr><td colSpan={6} className="text-center text-muted-foreground py-4 text-xs">Waiting for radar data...</td></tr>
              ) : satellites.map(sat => (
                <tr key={sat.id} className={cn("border-b border-border/10 transition-colors", sat.detected && "bg-primary/5")}>
                  <td className="py-1.5 px-2 font-mono" style={{ color: sat.color }}>{sat.id}</td>
                  <td className="py-1.5 px-2 text-foreground/80">{sat.name}</td>
                  <td className="py-1.5 px-2 font-mono text-muted-foreground">{sat.x.toFixed(2)}, {sat.z.toFixed(2)}</td>
                  <td className="py-1.5 px-2 text-muted-foreground">{sat.altitude}</td>
                  <td className="py-1.5 px-2">
                    <div className="flex items-center gap-1.5">
                      <div className="w-16 h-1.5 bg-muted/30 rounded-full overflow-hidden">
                        <div className="h-full bg-green-400 rounded-full transition-all" style={{ width: `${sat.signalStrength}%` }} />
                      </div>
                      <span className="text-[10px] text-muted-foreground">{sat.signalStrength}%</span>
                    </div>
                  </td>
                  <td className="py-1.5 px-2">
                    {sat.detected ? (
                      <Badge variant="outline" className="text-[8px] h-4 border-primary/20 text-primary">
                        <div className="w-1.5 h-1.5 rounded-full bg-primary mr-1 animate-glow-pulse" />
                        PING
                      </Badge>
                    ) : (
                      <span className="text-[10px] text-muted-foreground/40">orbit</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Engine Stats Bar ─────────────────────────────────────────────────────────
function EngineStats({ projectId }: { projectId: string }) {
  const { data: tree } = useQuery({
    queryKey: ["/api/projects", projectId, "dir-tree"],
    queryFn: async () => {
      const res = await apiRequest("GET", `/api/projects/${projectId}/dir-tree`);
      return res.json();
    },
    enabled: !!projectId,
    refetchInterval: 15000,
  });

  const stats = [
    { label: "DB Backend", value: "PostgreSQL", icon: Database, color: "text-blue-400" },
    { label: "Files on Disk", value: tree?.fileCount ?? 0, icon: HardDrive, color: "text-green-400" },
    { label: "Disk Usage", value: tree?.sizeBytes ? `${Math.round(tree.sizeBytes / 1024)}KB` : "0KB", icon: Activity, color: "text-cyan-400" },
    { label: "AI Engine", value: "Gemini 2.5 Pro", icon: Cpu, color: "text-violet-400" },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      {stats.map(s => {
        const Icon = s.icon;
        return (
          <div key={s.label} className="glow-card rounded-lg p-3 flex items-center gap-3">
            <Icon className={cn("w-5 h-5 flex-shrink-0", s.color)} />
            <div>
              <p className="text-[10px] text-muted-foreground uppercase tracking-wider">{s.label}</p>
              <p className="text-sm font-bold font-mono mt-0.5">{s.value}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export default function Engine() {
  const [selectedProject, setSelectedProject] = useState<string>("");
  const { data: projects = [] } = useQuery<Project[]>({ queryKey: ["/api/projects"] });

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight neon-cyan">Internal Engine</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Execution Core · File System · AI Code Writer · Live Radar Physics — all powered by real backend services
        </p>
      </div>

      <div className="flex items-center gap-3">
        <Folder className="w-4 h-4 text-primary flex-shrink-0" />
        <Select value={selectedProject} onValueChange={setSelectedProject}>
          <SelectTrigger data-testid="select-engine-project" className="w-72 bg-background/50 border-border/60">
            <SelectValue placeholder="Select project to run engine on..." />
          </SelectTrigger>
          <SelectContent>
            {projects.length === 0 ? (
              <SelectItem value="none" disabled>No projects — create one in Orchestrator</SelectItem>
            ) : (
              projects.map(p => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                  <span className="ml-2 text-muted-foreground text-xs">{p.type}</span>
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
        {selectedProject && (
          <Badge variant="outline" className="border-green-400/20 text-green-400 text-[10px]">
            <div className="w-1.5 h-1.5 rounded-full bg-green-400 mr-1.5 animate-glow-pulse" />
            Engine Active
          </Badge>
        )}
      </div>

      <EngineStats projectId={selectedProject} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="flex flex-col gap-6">
          <ExecutionTerminal projectId={selectedProject} />
          <AiFileGenerator projectId={selectedProject} />
        </div>
        <div className="flex flex-col gap-6">
          <FileSystemManager projectId={selectedProject} />
        </div>
      </div>

      <RadarPhysicsFeed />
    </div>
  );
}
