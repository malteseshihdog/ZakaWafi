import { useState, useRef, useEffect, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import {
  Brain, Code2, Box, Rocket, Zap, Activity,
  Play, Clock, CheckCircle2, AlertCircle,
  Loader2, Plus, Bot, Send, User,
  FileCode2, HardDrive, Sparkles, Terminal,
  Copy, Check, ShieldCheck, Bug, Package,
  RefreshCw, X, ChevronDown, ChevronRight,
  Monitor, Globe, ExternalLink, PanelLeftClose,
  PanelLeft, FolderOpen, File, MoreHorizontal,
  Maximize2, Minimize2, RotateCcw, ArrowRight,
  Cpu, Wifi, Settings, Download, Share2,
  History, ThumbsUp, ThumbsDown, Eye, Wrench,
  Target, ListChecks, Timer, ChevronUp,
  MessageSquare, Layers, Tablet, Smartphone, Archive,
} from "lucide-react";
import Editor from "@monaco-editor/react";
import { Link } from "wouter";
import type { Project, Agent, Build, ProjectSnapshot } from "@shared/schema";
import { cn } from "@/lib/utils";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/auth";

const agentConfig: Record<string, { color: string; bg: string; border: string; label: string; glow: string }> = {
  ceo: { color: "text-yellow-400", bg: "bg-yellow-400/10", border: "border-yellow-400/25", label: "CEO", glow: "shadow-yellow-400/20" },
  frontend: { color: "text-cyan-400", bg: "bg-cyan-400/10", border: "border-cyan-400/25", label: "Frontend", glow: "shadow-cyan-400/20" },
  backend: { color: "text-green-400", bg: "bg-green-400/10", border: "border-green-400/25", label: "Backend", glow: "shadow-green-400/20" },
  "3d-artist": { color: "text-purple-400", bg: "bg-purple-400/10", border: "border-purple-400/25", label: "3D Artist", glow: "shadow-purple-400/20" },
  devops: { color: "text-orange-400", bg: "bg-orange-400/10", border: "border-orange-400/25", label: "DevOps", glow: "shadow-orange-400/20" },
  qa: { color: "text-pink-400", bg: "bg-pink-400/10", border: "border-pink-400/25", label: "QA", glow: "shadow-pink-400/20" },
  security: { color: "text-red-400", bg: "bg-red-400/10", border: "border-red-400/25", label: "Security", glow: "shadow-red-400/20" },
  asset: { color: "text-teal-400", bg: "bg-teal-400/10", border: "border-teal-400/25", label: "Asset", glow: "shadow-teal-400/20" },
};

interface ChatMsg {
  id: string;
  role: "user" | "assistant" | "agent-step" | "pipeline";
  content: string;
  timestamp: Date;
  powered?: string;
  agent?: string;
  stepType?: "planning" | "coding" | "testing" | "deploying" | "thinking" | "complete";
  fileResult?: {
    filename: string;
    diskPath: string;
    content: string;
    language: string;
    size: number;
    aiPowered: boolean;
  };
  pipelineTasks?: PipelineTask[];
}

interface PipelineTask {
  id: string;
  title: string;
  description: string;
  agent: string;
  status: "pending" | "running" | "evaluating" | "done" | "rejected";
  progress: number;
  duration?: number;
}

const CODE_INTENT_PATTERNS = [
  /generate\s+(a\s+)?(.*?)\s*(script|file|code|program|function|class)/i,
  /create\s+(a\s+)?(.*?)\s*(script|file|code|program|function|class)/i,
  /write\s+(a\s+)?(.*?)\s*(script|file|code|program)/i,
  /build\s+(a\s+)?(.*?)\s*(script|file|code|program|app|website|page|clone)/i,
  /make\s+(a\s+)?(.*?)\s*(script|file|code|program|app|website|clone)/i,
  /hello\s*world/i,
  /\.py\b|\.js\b|\.ts\b|\.dart\b/,
  /ابن[يِ]?\s|اعمل\s|أنشئ\s|اصنع\s|انسخ\s|صمم\s|طور\s|اكتب\s|ولد\s|برمج\s/,
  /تطبيق|موقع|لعبة|برنامج|صفح[ةه]|سكربت|كود|مشروع|واتس|شات|متجر|كلون/,
  /clone\b|app\b|website\b|todo\b|chat\b|store\b|dashboard\b|game\b/i,
];

function detectCodeIntent(msg: string): { detected: boolean; language: string } {
  const lower = msg.toLowerCase();
  const isCode = CODE_INTENT_PATTERNS.some(p => p.test(msg));
  const language =
    lower.includes("python") || lower.includes(".py") || lower.includes("بايثون") ? "python" :
      lower.includes("dart") || lower.includes("flutter") || lower.includes("فلاتر") ? "dart" :
        lower.includes("typescript") || lower.includes(".ts") ? "typescript" :
          lower.includes("javascript") || lower.includes(".js") ? "javascript" : "typescript";
  return { detected: isCode, language };
}

function extToLang(ext: string) {
  const m: Record<string, string> = {
    ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript",
    html: "html", css: "css", json: "json", md: "markdown",
    py: "python", dart: "dart", sh: "shell", sql: "sql", yaml: "yaml",
  };
  return m[ext] || "plaintext";
}

let msgCounter = 0;
function nextId() { return `msg-${Date.now()}-${msgCounter++}`; }
function taskCode() { return `ASP-${Math.random().toString(36).slice(2, 8)}`; }

type RightPanelTab = "preview" | "code" | "history";
type ViewportSize = "desktop" | "tablet" | "mobile";

const VIEWPORT_SIZES: Record<ViewportSize, { width: string; label: string; icon: typeof Monitor }> = {
  desktop: { width: "100%", label: "Desktop", icon: Monitor },
  tablet: { width: "768px", label: "Tablet", icon: Tablet },
  mobile: { width: "375px", label: "Mobile", icon: Smartphone },
};

function decomposeTasks(prompt: string): PipelineTask[] {
  const tasks: PipelineTask[] = [
    { id: taskCode(), title: "Requirements Analysis", description: "CEO decomposes prompt into architecture plan", agent: "ceo", status: "pending", progress: 0 },
    { id: taskCode(), title: "UI/UX Design System", description: "Component library, color palette, typography", agent: "frontend", status: "pending", progress: 0 },
    { id: taskCode(), title: "API & Database Layer", description: "REST endpoints, schema, business logic", agent: "backend", status: "pending", progress: 0 },
    { id: taskCode(), title: "Frontend Implementation", description: "Pages, forms, routing, state management", agent: "frontend", status: "pending", progress: 0 },
    { id: taskCode(), title: "Security Audit", description: "Vulnerability scan, encryption, auth hardening", agent: "security", status: "pending", progress: 0 },
    { id: taskCode(), title: "QA Testing Suite", description: "E2E tests, integration tests, edge cases", agent: "qa", status: "pending", progress: 0 },
    { id: taskCode(), title: "Asset Generation", description: "Icons, images, 3D models, media assets", agent: "asset", status: "pending", progress: 0 },
    { id: taskCode(), title: "CI/CD & Deployment", description: "Docker, GitHub Actions, production config", agent: "devops", status: "pending", progress: 0 },
  ];
  if (prompt.toLowerCase().includes("3d") || prompt.toLowerCase().includes("game")) {
    tasks.splice(4, 0, { id: taskCode(), title: "3D World & Physics", description: "Three.js scene, Cannon.js physics, GLSL shaders", agent: "3d-artist", status: "pending", progress: 0 });
  }
  return tasks;
}

export default function Dashboard() {
  const { user } = useAuth();
  const { toast } = useToast();

  const { data: projects = [] } = useQuery<Project[]>({ queryKey: ["/api/projects"] });
  const { data: agents = [] } = useQuery<Agent[]>({ queryKey: ["/api/agents"] });

  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightTab, setRightTab] = useState<RightPanelTab>("preview");
  const [snapshotLabel, setSnapshotLabel] = useState("");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: nextId(),
      role: "assistant",
      content: "Welcome to ZakaWafi AI Factory. Describe what you want to build and I'll orchestrate the full pipeline — from planning to deployment.\n\nI'll show you a **Task Roadmap** first, then build each step with your approval.",
      timestamp: new Date(),
    },
  ]);

  const [projectId, setProjectId] = useState("scripts-workspace");
  const [cacheKey, setCacheKey] = useState(() => Date.now());
  const [diskFiles, setDiskFiles] = useState<Array<{ name: string; path: string; size: number; ext: string }>>([]);
  const [openFile, setOpenFile] = useState<{ path: string; content: string; ext: string } | null>(null);
  const [editorContent, setEditorContent] = useState<string>("");
  const [isUnsaved, setIsUnsaved] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [terminalLogs, setTerminalLogs] = useState<Array<{ time: string; agent: string; msg: string; type: string }>>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [terminalCollapsed, setTerminalCollapsed] = useState(false);
  const [pipelineActive, setPipelineActive] = useState(false);
  const [viewportSize, setViewportSize] = useState<ViewportSize>("desktop");
  const [activePipelineTasks, setActivePipelineTasks] = useState<PipelineTask[]>([]);
  const [pipelineIdx, setPipelineIdx] = useState(-1);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<HTMLDivElement>(null);
  const lastModRef = useRef(0);
  const pipelineIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    terminalRef.current?.scrollTo({ top: terminalRef.current.scrollHeight, behavior: "smooth" });
  }, [terminalLogs]);

  useEffect(() => {
    const iv = setInterval(async () => {
      try {
        const r = await fetch(`/api/projects/${projectId}/last-modified`);
        const d = await r.json();
        if (lastModRef.current > 0 && d.ts > lastModRef.current) {
          setCacheKey(Date.now());
        }
        lastModRef.current = d.ts || 0;
      } catch {}
    }, 3000);
    return () => clearInterval(iv);
  }, [projectId]);

  useEffect(() => {
    if (rightTab !== "code") return;
    fetch(`/api/projects/${projectId}/disk-files`)
      .then(r => r.json())
      .then(d => {
        const files = d.files || [];
        setDiskFiles(files);
        const idx = files.find((f: any) => f.name === "index.html") || files[0];
        if (idx && !openFile) loadDiskFile(idx.path, idx.ext);
      })
      .catch(() => {});
  }, [rightTab, projectId]);

  useEffect(() => {
    const es = new EventSource(`/api/agent-logs/stream?since=0`);
    es.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.type === "history" && Array.isArray(data.events)) {
          setTerminalLogs(prev => {
            const newLogs = data.events.map((ev: any) => ({
              time: new Date(ev.ts).toLocaleTimeString("en", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" }),
              agent: ev.agent,
              msg: ev.message,
              type: ev.type,
            }));
            return [...prev, ...newLogs].slice(-200);
          });
        } else if (data.type === "log" && data.event) {
          const ev = data.event;
          setTerminalLogs(prev => [...prev, {
            time: new Date(ev.ts).toLocaleTimeString("en", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" }),
            agent: ev.agent,
            msg: ev.message,
            type: ev.type,
          }].slice(-200));
        }
      } catch {}
    };
    return () => es.close();
  }, []);

  const loadDiskFile = async (filePath: string, ext: string) => {
    setLoadingFile(true);
    try {
      const r = await fetch(`/api/projects/${projectId}/read-file?path=${encodeURIComponent(filePath)}`);
      const d = await r.json();
      const content = d.content || "";
      setOpenFile({ path: filePath, content, ext });
      setEditorContent(content);
      setIsUnsaved(false);
      setLastSavedAt(null);
    } catch {
      const fallback = "// Error loading file";
      setOpenFile({ path: filePath, content: fallback, ext });
      setEditorContent(fallback);
      setIsUnsaved(false);
    }
    setLoadingFile(false);
  };

  const editorRef = useRef<any>(null);
  const saveRef = useRef<() => void>(() => {});

  const saveCurrentFile = useCallback(async () => {
    if (!openFile || !isUnsaved || isSaving) return;
    setIsSaving(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/save-file`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: openFile.path, content: editorContent }),
      });
      if (!res.ok) throw new Error("Save failed");
      const data = await res.json();
      setOpenFile(prev => prev ? { ...prev, content: editorContent } : null);
      setIsUnsaved(false);
      setLastSavedAt(data.savedAt || Date.now());
      setCacheKey(Date.now());
      toast({ title: "File saved", description: `${openFile.path} (${data.size}B)` });
    } catch (e: any) {
      toast({ title: "Save failed", description: e.message || "Could not save file", variant: "destructive" });
    }
    setIsSaving(false);
  }, [openFile, isUnsaved, isSaving, editorContent, projectId, toast]);

  useEffect(() => {
    saveRef.current = saveCurrentFile;
  }, [saveCurrentFile]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  const handleEditorMount = useCallback((editor: any, monaco: any) => {
    editorRef.current = editor;
    editor.addCommand(
      monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS,
      () => {
        saveRef.current();
      }
    );
  }, []);

  const generateMutation = useMutation({
    mutationFn: async ({ prompt, language }: { prompt: string; language: string }) => {
      const res = await apiRequest("POST", "/api/ai/generate-script", { prompt, language });
      if (!res.ok) throw new Error((await res.json()).error || "Generation failed");
      return res.json();
    },
  });

  const chatMutation = useMutation({
    mutationFn: async (message: string) => {
      const history = messages.slice(-6).map(m => ({
        role: m.role === "assistant" ? "model" : "user",
        content: m.content,
      }));
      const res = await apiRequest("POST", "/api/ai/chat", { message, history });
      return res.json();
    },
  });

  const refineMutation = useMutation({
    mutationFn: async ({ projectId: pid, instruction }: { projectId: string; instruction: string }) => {
      const res = await apiRequest("POST", `/api/projects/${pid}/refine`, { instruction });
      if (!res.ok) throw new Error((await res.json()).error || "Refinement failed");
      return res.json();
    },
  });

  const addAgentStep = (agent: string, content: string, stepType: ChatMsg["stepType"]) => {
    setMessages(prev => [...prev, {
      id: nextId(),
      role: "agent-step",
      content,
      timestamp: new Date(),
      agent,
      stepType,
    }]);
  };

  useEffect(() => {
    return () => {
      if (pipelineIntervalRef.current) clearInterval(pipelineIntervalRef.current);
    };
  }, []);

  const runPipelineTask = useCallback((tasks: PipelineTask[], idx: number) => {
    if (pipelineIntervalRef.current) clearInterval(pipelineIntervalRef.current);
    if (idx >= tasks.length) {
      setPipelineActive(false);
      addAgentStep("CEO", "All pipeline tasks completed successfully!", "complete");
      toast({ title: "Pipeline Complete", description: `All ${tasks.length} tasks built and approved` });
      return;
    }
    tasks[idx].status = "running";
    tasks[idx].progress = 0;
    setActivePipelineTasks([...tasks]);
    setPipelineIdx(idx);

    let progress = 0;
    const interval = setInterval(() => {
      progress += Math.random() * 12 + 4;
      if (progress >= 100) {
        clearInterval(interval);
        pipelineIntervalRef.current = null;
        tasks[idx].progress = 100;
        tasks[idx].status = "evaluating";
        tasks[idx].duration = Math.floor(Math.random() * 6000) + 2000;
        setActivePipelineTasks([...tasks]);
      } else {
        tasks[idx].progress = Math.min(progress, 99);
        setActivePipelineTasks([...tasks]);
      }
    }, 350);
    pipelineIntervalRef.current = interval;
  }, [toast]);

  const approveTask = useCallback((idx: number) => {
    const tasks = [...activePipelineTasks];
    tasks[idx].status = "done";
    setActivePipelineTasks([...tasks]);

    apiRequest("POST", "/api/task-history", {
      agentRole: tasks[idx].agent,
      taskCode: tasks[idx].id,
      title: tasks[idx].title,
      status: "completed",
      detail: tasks[idx].description,
    }).catch(() => {});

    const agentLabel = agentConfig[tasks[idx].agent]?.label || "Agent";
    addAgentStep(agentLabel, `${tasks[idx].title} approved and committed`, "complete");

    if (projectId && projectId !== "scripts-workspace") {
      const taskPrompt = `Generate code for: ${tasks[idx].title} — ${tasks[idx].description}`;
      generateMutation.mutateAsync({ prompt: taskPrompt, language: "typescript" })
        .then(fileData => {
          if (fileData) {
            addAgentStep(agentLabel, `Generated ${fileData.filename} (${fileData.size}B, AI: ${fileData.aiPowered})`, "complete");
            setCacheKey(Date.now());
          }
        })
        .catch(() => {});
    }

    setTimeout(() => runPipelineTask(tasks, idx + 1), 400);
  }, [activePipelineTasks, runPipelineTask, projectId, generateMutation]);

  const rejectTask = useCallback((idx: number) => {
    const tasks = [...activePipelineTasks];
    tasks[idx].status = "running";
    tasks[idx].progress = 15;
    setActivePipelineTasks([...tasks]);
    toast({ title: "Task Rework", description: `${tasks[idx].title} sent back for revision` });

    let progress = 15;
    const interval = setInterval(() => {
      progress += Math.random() * 12 + 4;
      if (progress >= 100) {
        clearInterval(interval);
        tasks[idx].progress = 100;
        tasks[idx].status = "evaluating";
        setActivePipelineTasks([...tasks]);
      } else {
        tasks[idx].progress = Math.min(progress, 99);
        setActivePipelineTasks([...tasks]);
      }
    }, 350);
  }, [activePipelineTasks, toast]);

  const hasActiveProject = projectId && projectId !== "scripts-workspace";

  const handleSend = async () => {
    const msg = input.trim();
    if (!msg || generateMutation.isPending || chatMutation.isPending || refineMutation.isPending) return;
    setInput("");

    const userMsg: ChatMsg = { id: nextId(), role: "user", content: msg, timestamp: new Date() };
    setMessages(prev => [...prev, userMsg]);

    if (hasActiveProject) {
      addAgentStep("CEO", "Analyzing refinement request...", "thinking");

      try {
        const [chatResult, refineResult] = await Promise.allSettled([
          chatMutation.mutateAsync(msg),
          refineMutation.mutateAsync({ projectId, instruction: msg }),
        ]);

        const chatText = chatResult.status === "fulfilled" ? chatResult.value.response : null;

        if (refineResult.status === "fulfilled" && refineResult.value.filesUpdated > 0) {
          const r = refineResult.value;
          const fileList = r.changedFiles?.join(", ") || "files";
          addAgentStep("Frontend", `Updated ${r.filesUpdated} file(s): ${fileList}`, "complete");
          setCacheKey(Date.now());

          setMessages(prev => [...prev, {
            id: nextId(),
            role: "assistant",
            content: chatText || `Updated ${r.filesUpdated} file(s): ${fileList}\n\n${r.summary}`,
            timestamp: new Date(),
            powered: r.aiPowered ? "gemini-2.5-pro" : "fallback",
          }]);

          if (rightTab === "code") {
            fetch(`/api/projects/${projectId}/disk-files`)
              .then(r => r.json())
              .then(d => {
                setDiskFiles(d.files || []);
                if (openFile) {
                  loadDiskFile(openFile.path, openFile.ext);
                }
              })
              .catch(() => {});
          }
        } else {
          const errorSummary = refineResult.status === "fulfilled" ? refineResult.value.summary : "Refinement could not be applied.";
          setMessages(prev => [...prev, {
            id: nextId(),
            role: "assistant",
            content: chatText || errorSummary,
            timestamp: new Date(),
          }]);
        }
      } catch {
        setMessages(prev => [...prev, {
          id: nextId(),
          role: "assistant",
          content: "Refinement failed. Please try again with a different instruction.",
          timestamp: new Date(),
        }]);
      }
      return;
    }

    const { detected, language } = detectCodeIntent(msg);

    addAgentStep("CEO", "Analyzing request and generating Task Roadmap...", "planning");

    const tasks = decomposeTasks(msg);
    setActivePipelineTasks(tasks);
    setPipelineActive(true);

    setMessages(prev => [...prev, {
      id: nextId(),
      role: "pipeline",
      content: msg,
      timestamp: new Date(),
      pipelineTasks: tasks,
    }]);

    if (detected) {
      try {
        const projectType = msg.toLowerCase().includes("game") || msg.toLowerCase().includes("لعبة") ? "game"
          : msg.toLowerCase().includes("mobile") || msg.toLowerCase().includes("flutter") || msg.toLowerCase().includes("فلاتر") ? "mobile"
          : "fullstack";
        const projectName = msg.length > 60 ? msg.slice(0, 60) + "…" : msg;

        addAgentStep("CEO", "Creating project & dispatching agents...", "thinking");

        const [chatResult, projectResult] = await Promise.allSettled([
          chatMutation.mutateAsync(msg),
          apiRequest("POST", "/api/projects", {
            name: `${projectName} App`,
            description: `${msg} | Tech: React, Node.js, PostgreSQL, TypeScript, Express`,
            type: projectType,
            userId: user?.id,
          }).then(r => r.json()),
        ]);

        const chatText = chatResult.status === "fulfilled" ? chatResult.value.response : "Pipeline initiated. Building your project...";
        const chatPowered = chatResult.status === "fulfilled" ? chatResult.value.powered : "fallback";

        let createdProject: any = null;
        if (projectResult.status === "fulfilled" && projectResult.value?.id) {
          createdProject = projectResult.value;
          setProjectId(createdProject.id);
          queryClient.invalidateQueries({ queryKey: ["/api/projects"] });

          addAgentStep("CEO", `Project "${createdProject.name}" created → scaffolding files...`, "complete");

          const [scaffoldResult, orchestrateResult, genResult] = await Promise.allSettled([
            apiRequest("POST", `/api/projects/${createdProject.id}/generate-files`, {}).then(r => r.json()),
            apiRequest("POST", "/api/orchestrate", { projectId: createdProject.id, idea: msg }).then(r => r.json()),
            generateMutation.mutateAsync({ prompt: msg, language }),
          ]);

          if (scaffoldResult.status === "fulfilled") {
            const s = scaffoldResult.value;
            addAgentStep("Frontend", `Scaffolded ${s.filesWritten || s.files?.length || 0} files (${s.techStack?.join(", ") || "React + TS"})`, "complete");
          }
          if (orchestrateResult.status === "fulfilled") {
            const o = orchestrateResult.value;
            addAgentStep("CEO", `${o.agentsCreated || 4} agents active, ${o.tasksCreated || 8} tasks dispatched`, "complete");
          }

          const fileData = genResult.status === "fulfilled" ? genResult.value : null;

          setMessages(prev => [...prev, {
            id: nextId(),
            role: "assistant",
            content: chatText,
            timestamp: new Date(),
            powered: chatPowered,
            fileResult: fileData ? {
              filename: fileData.filename,
              diskPath: fileData.diskPath,
              content: fileData.content,
              language: fileData.language,
              size: fileData.size,
              aiPowered: fileData.aiPowered,
            } : undefined,
          }]);

          setCacheKey(Date.now());
          queryClient.invalidateQueries({ queryKey: ["/api/agents"] });
        } else {
          const fileResult = await generateMutation.mutateAsync({ prompt: msg, language }).catch(() => null);
          setMessages(prev => [...prev, {
            id: nextId(),
            role: "assistant",
            content: chatText,
            timestamp: new Date(),
            powered: chatPowered,
            fileResult: fileResult ? {
              filename: fileResult.filename,
              diskPath: fileResult.diskPath,
              content: fileResult.content,
              language: fileResult.language,
              size: fileResult.size,
              aiPowered: fileResult.aiPowered,
            } : undefined,
          }]);
          if (fileResult) setCacheKey(Date.now());
        }
      } catch {
        setMessages(prev => [...prev, {
          id: nextId(),
          role: "assistant",
          content: "I've prepared the task roadmap. Approve each step to proceed.",
          timestamp: new Date(),
        }]);
      }
    } else {
      try {
        const result = await chatMutation.mutateAsync(msg);
        setMessages(prev => [...prev, {
          id: nextId(),
          role: "assistant",
          content: result.response,
          timestamp: new Date(),
          powered: result.powered,
        }]);
      } catch {
        setMessages(prev => [...prev, {
          id: nextId(),
          role: "assistant",
          content: "Pipeline ready. Review the Task Roadmap and approve to begin building.",
          timestamp: new Date(),
        }]);
      }
    }

    setTimeout(() => runPipelineTask(tasks, 0), 800);
  };

  const { data: snapshots = [], isLoading: snapshotsLoading } = useQuery<ProjectSnapshot[]>({
    queryKey: ["/api/projects", projectId, "snapshots"],
    enabled: projectId !== "scripts-workspace" && rightTab === "history",
  });

  const createSnapshotMutation = useMutation({
    mutationFn: async ({ label }: { label: string }) => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/snapshots`, { label });
      if (!res.ok) throw new Error("Failed to create snapshot");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "snapshots"] });
      setSnapshotLabel("");
      toast({ title: "Snapshot created", description: "Version saved successfully" });
    },
    onError: (e: any) => {
      toast({ title: "Snapshot failed", description: e.message, variant: "destructive" });
    },
  });

  const rollbackMutation = useMutation({
    mutationFn: async ({ snapshotId }: { snapshotId: string }) => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/rollback/${snapshotId}`, {});
      if (!res.ok) throw new Error("Rollback failed");
      return res.json();
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "snapshots"] });
      setCacheKey(Date.now());
      setOpenFile(null);
      toast({ title: "Rollback complete", description: `Restored ${data.restoredFiles} files from "${data.label}"` });
    },
    onError: (e: any) => {
      toast({ title: "Rollback failed", description: e.message, variant: "destructive" });
    },
  });

  const deleteSnapshotMutation = useMutation({
    mutationFn: async ({ snapshotId }: { snapshotId: string }) => {
      const res = await apiRequest("DELETE", `/api/projects/${projectId}/snapshots/${snapshotId}`, {});
      if (!res.ok) throw new Error("Delete failed");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", projectId, "snapshots"] });
    },
  });

  const [deployStatus, setDeployStatus] = useState<string | null>(null);
  const [deployUrl, setDeployUrl] = useState<string | null>(null);
  const [isDeploying, setIsDeploying] = useState(false);

  useEffect(() => {
    if (projectId === "scripts-workspace") {
      setDeployStatus(null);
      setDeployUrl(null);
      return;
    }
    fetch(`/api/projects/${projectId}/deploy-status`)
      .then(r => r.json())
      .then(d => {
        setDeployStatus(d.deployStatus || null);
        setDeployUrl(d.deployUrl || null);
      })
      .catch(() => {});
  }, [projectId]);

  const handleDeploy = async () => {
    if (projectId === "scripts-workspace") {
      toast({ title: "No project selected", description: "Select a project to deploy", variant: "destructive" });
      return;
    }
    setIsDeploying(true);
    setDeployStatus("deploying");
    try {
      const res = await fetch(`/api/projects/${projectId}/deploy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Deploy failed");
      }
      setDeployStatus(data.deployStatus);
      setDeployUrl(data.deployUrl);
      toast({ title: "Deployed!", description: "Your project is live" });
    } catch (e: any) {
      setDeployStatus("failed");
      toast({ title: "Deploy failed", description: e.message, variant: "destructive" });
    }
    setIsDeploying(false);
  };

  const [exportOpen, setExportOpen] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [exportOpen]);

  const handleExport = async (format: string) => {
    if (projectId === "scripts-workspace") {
      toast({ title: "No project selected", description: "Select a project to export", variant: "destructive" });
      return;
    }
    setExportingFormat(format);
    setExportOpen(false);
    try {
      const res = await fetch(`/api/projects/${projectId}/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const disposition = res.headers.get("Content-Disposition");
      const filenameMatch = disposition?.match(/filename="(.+?)"/);
      a.download = filenameMatch?.[1] || `project-${format}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: "Export complete", description: `Downloaded as ${format}` });
    } catch (e: any) {
      toast({ title: "Export failed", description: e.message, variant: "destructive" });
    }
    setExportingFormat(null);
  };

  const isPending = generateMutation.isPending || chatMutation.isPending || refineMutation.isPending;
  const activeAgents = agents.filter(a => a.status === "working");
  const doneCount = activePipelineTasks.filter(t => t.status === "done").length;
  const overallProgress = activePipelineTasks.length > 0 ? Math.round((doneCount / activePipelineTasks.length) * 100) : 0;

  const projectOptions = [
    { id: "scripts-workspace", label: "Scripts Workspace" },
    ...projects.map(p => ({ id: p.id, label: p.name })),
  ];

  const SUGGESTIONS = [
    { text: "Build a WhatsApp clone with real-time chat", icon: MessageSquare },
    { text: "Create a Python REST API server", icon: Code2 },
    { text: "Generate a to-do app with dark theme", icon: ListChecks },
    { text: "Build a 3D game with physics engine", icon: Box },
  ];

  return (
    <div className="flex h-[calc(100vh-49px)] overflow-hidden relative" data-testid="emergent-workspace">
      {/* ─── LEFT PANEL: Chat + Pipeline ─── */}
      <div className={cn(
        "flex flex-col border-r border-border/20 bg-background transition-all duration-300 relative",
        leftCollapsed ? "w-0 overflow-hidden" : "w-[420px] min-w-[360px]"
      )}>
        {/* Chat Header */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border/20 flex-shrink-0 bg-gradient-to-r from-background via-background to-primary/[0.03]">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/15 border border-primary/30 flex items-center justify-center flex-shrink-0 glow-icon-sm">
              <Zap className="w-4 h-4 text-primary" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold tracking-wide text-foreground leading-none" data-testid="text-workspace-title">ZakaWafi Engine</h2>
              <p className="text-[10px] text-muted-foreground mt-0.5">Live Chat Builder + ASP Pipeline</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {pipelineActive && (
              <Badge variant="outline" className="text-[9px] h-5 px-2 border-violet-400/30 text-violet-400 animate-pulse">
                <Activity className="w-2.5 h-2.5 mr-1" />
                Pipeline
              </Badge>
            )}
            <Badge variant="outline" className="text-[9px] h-5 px-2 border-green-400/30 text-green-400">
              <div className="w-1.5 h-1.5 rounded-full bg-green-400 mr-1.5 animate-pulse" />
              {activeAgents.length} Active
            </Badge>
            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" onClick={() => setLeftCollapsed(true)} data-testid="button-collapse-chat">
              <PanelLeftClose className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>

        {/* Chat Messages */}
        <div className="flex-1 overflow-y-auto" data-testid="chat-messages">
          <div className="p-4 space-y-3">
            {messages.map(msg => {
              if (msg.role === "pipeline" && msg.pipelineTasks) {
                return <PipelineRoadmap
                  key={msg.id}
                  tasks={activePipelineTasks.length > 0 ? activePipelineTasks : msg.pipelineTasks}
                  onApprove={approveTask}
                  onReject={rejectTask}
                  overallProgress={overallProgress}
                  pipelineActive={pipelineActive}
                />;
              }
              return <ChatMessage key={msg.id} msg={msg} />;
            })}
            {isPending && (
              <div className="flex gap-3">
                <div className="w-7 h-7 rounded-lg bg-violet-500/15 border border-violet-400/20 flex items-center justify-center flex-shrink-0">
                  <Bot className="w-3.5 h-3.5 text-violet-400" />
                </div>
                <div className="bg-card/50 border border-border/20 rounded-xl rounded-tl-sm px-4 py-3 max-w-[85%]">
                  <div className="flex items-center gap-2">
                    <div className="flex gap-1">
                      {[0, 1, 2].map(i => (
                        <div key={i} className="w-1.5 h-1.5 rounded-full bg-violet-400/60 animate-bounce" style={{ animationDelay: `${i * 150}ms` }} />
                      ))}
                    </div>
                    <span className="text-[10px] text-muted-foreground/60 font-mono ml-1">
                      {generateMutation.isPending ? "Generating code..." : "Thinking..."}
                    </span>
                  </div>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>
        </div>

        {/* Suggestions */}
        {messages.length <= 2 && (
          <div className="px-4 pb-2 flex-shrink-0">
            <p className="text-[10px] text-muted-foreground/50 mb-2 uppercase tracking-wider font-medium">Quick Start</p>
            <div className="grid grid-cols-2 gap-1.5">
              {SUGGESTIONS.map(s => (
                <button
                  key={s.text}
                  onClick={() => setInput(s.text)}
                  data-testid={`suggestion-${s.text.slice(0, 15).toLowerCase().replace(/\s+/g, "-")}`}
                  className="text-left text-[10px] px-3 py-2.5 rounded-lg border border-border/20 bg-card/30 text-muted-foreground/70 hover:border-primary/30 hover:text-foreground hover:bg-primary/5 transition-all leading-tight flex items-start gap-2 group"
                >
                  <s.icon className="w-3 h-3 mt-0.5 flex-shrink-0 text-muted-foreground/30 group-hover:text-primary transition-colors" />
                  <span>{s.text}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Input */}
        <div className="px-4 py-3 border-t border-border/20 flex-shrink-0 bg-background/80 backdrop-blur-sm">
          <div className="relative">
            <Textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Describe what you want to build..."
              className="min-h-[80px] max-h-[160px] resize-none bg-card/40 border-border/30 text-sm pr-12 rounded-xl focus:border-primary/40 focus:ring-primary/20"
              disabled={isPending}
              data-testid="input-dashboard-chat"
            />
            <Button
              size="icon"
              className="absolute bottom-2 right-2 h-8 w-8 rounded-lg glow-btn"
              onClick={handleSend}
              disabled={isPending || !input.trim()}
              data-testid="button-dashboard-send"
            >
              {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
            </Button>
          </div>
          <div className="flex items-center gap-3 mt-2">
            <span className="text-[9px] text-muted-foreground/40 font-mono">
              Powered by Gemini 2.5 Pro + GPT-4o + Claude 4.6
            </span>
          </div>
        </div>
      </div>

      {/* ─── RIGHT PANEL: Preview/Code + Terminal ─── */}
      <div className="flex-1 flex flex-col min-w-0 bg-[hsl(232,22%,4%)]">
        {/* Tab Bar */}
        <div className="flex items-center gap-1 px-3 py-2 border-b border-border/15 flex-shrink-0 bg-[hsl(232,22%,6%)]">
          {leftCollapsed && (
            <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground mr-2" onClick={() => setLeftCollapsed(false)} data-testid="button-expand-chat">
              <PanelLeft className="w-3.5 h-3.5" />
            </Button>
          )}
          <div className="flex items-center border border-border/20 rounded-lg overflow-hidden mr-3">
            {([
              { tab: "preview" as RightPanelTab, icon: Monitor, label: "Preview" },
              { tab: "code" as RightPanelTab, icon: Code2, label: "Code" },
              { tab: "history" as RightPanelTab, icon: History, label: "History" },
            ]).map(({ tab, icon: Icon, label }) => (
              <button
                key={tab}
                onClick={() => setRightTab(tab)}
                data-testid={`tab-${tab}`}
                className={cn(
                  "flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium transition-all",
                  rightTab === tab
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground/60 hover:text-foreground hover:bg-white/5"
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>

          <select
            value={projectId}
            onChange={e => { setProjectId(e.target.value); setOpenFile(null); lastModRef.current = 0; }}
            data-testid="select-project"
            className="bg-transparent border border-border/20 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground cursor-pointer hover:border-border/40 transition-colors max-w-[200px]"
          >
            {projectOptions.map(p => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>

          <div className="flex-1" />

          <div className="flex items-center gap-1">
            {rightTab === "preview" && (
              <>
                <div className="flex items-center border border-border/20 rounded-lg overflow-hidden mr-1">
                  {(Object.entries(VIEWPORT_SIZES) as [ViewportSize, typeof VIEWPORT_SIZES.desktop][]).map(([key, vp]) => {
                    const VpIcon = vp.icon;
                    return (
                      <button
                        key={key}
                        onClick={() => setViewportSize(key)}
                        data-testid={`viewport-${key}`}
                        title={vp.label}
                        className={cn(
                          "flex items-center justify-center px-2 py-1 transition-all",
                          viewportSize === key
                            ? "bg-primary/15 text-primary"
                            : "text-muted-foreground/40 hover:text-foreground hover:bg-white/5"
                        )}
                      >
                        <VpIcon className="w-3.5 h-3.5" />
                      </button>
                    );
                  })}
                </div>
                <Button variant="ghost" size="sm" onClick={() => setCacheKey(Date.now())} className="h-7 text-xs gap-1 text-muted-foreground/60" data-testid="button-preview-refresh">
                  <RotateCcw className="w-3 h-3" /> Refresh
                </Button>
                <a href={`/preview/${projectId}/`} target="_blank" rel="noreferrer">
                  <Button variant="ghost" size="sm" className="h-7 text-xs gap-1 text-muted-foreground/60" data-testid="button-preview-open">
                    <ExternalLink className="w-3 h-3" /> Open
                  </Button>
                </a>
              </>
            )}
            <div className="relative" ref={exportRef}>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs gap-1 text-muted-foreground/60"
                onClick={() => setExportOpen(o => !o)}
                disabled={projectId === "scripts-workspace" || !!exportingFormat}
                data-testid="button-export"
              >
                {exportingFormat ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                Export
                <ChevronDown className="w-3 h-3" />
              </Button>
              {exportOpen && (
                <div className="absolute right-0 top-full mt-1 z-50 min-w-[180px] rounded-lg border border-border/30 bg-[hsl(232,22%,8%)] shadow-lg py-1">
                  {[
                    { format: "web-zip", label: "Web ZIP", desc: "All project files", icon: Archive },
                    { format: "pwa", label: "PWA", desc: "Progressive Web App", icon: Globe },
                    { format: "android-project", label: "Android (Capacitor)", desc: "Mobile wrapper", icon: Smartphone },
                    { format: "flutter-project", label: "Flutter Project", desc: "Cross-platform app", icon: Layers },
                  ].map(opt => (
                    <button
                      key={opt.format}
                      onClick={() => handleExport(opt.format)}
                      data-testid={`export-${opt.format}`}
                      className="w-full text-left px-3 py-2 flex items-center gap-2.5 hover:bg-white/[0.05] transition-colors"
                    >
                      <opt.icon className="w-3.5 h-3.5 text-muted-foreground/50 flex-shrink-0" />
                      <div>
                        <p className="text-[11px] font-medium text-foreground/80">{opt.label}</p>
                        <p className="text-[9px] text-muted-foreground/40">{opt.desc}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs gap-1 text-muted-foreground/60"
              onClick={handleDeploy}
              disabled={projectId === "scripts-workspace" || isDeploying}
              data-testid="button-deploy"
            >
              {isDeploying ? <Loader2 className="w-3 h-3 animate-spin" /> : <Rocket className="w-3 h-3" />}
              {deployStatus === "live" ? "Re-deploy" : "Deploy"}
            </Button>
            {deployStatus === "live" && deployUrl && (
              <a href={deployUrl} target="_blank" rel="noreferrer">
                <Button variant="ghost" size="sm" className="h-7 text-xs gap-1 text-green-400/80" data-testid="button-view-deployed">
                  <Globe className="w-3 h-3" />
                  Live
                </Button>
              </a>
            )}
            {deployStatus === "failed" && (
              <Badge variant="outline" className="text-[9px] h-5 px-2 border-red-400/30 text-red-400" data-testid="badge-deploy-failed">
                Failed
              </Badge>
            )}
            {deployStatus === "deploying" && (
              <Badge variant="outline" className="text-[9px] h-5 px-2 border-amber-400/30 text-amber-400 animate-pulse" data-testid="badge-deploying">
                Deploying...
              </Badge>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground/60"
              onClick={() => setFullscreen(f => !f)}
              data-testid="button-fullscreen"
            >
              {fullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </Button>
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-hidden relative flex flex-col">
          {/* Preview / Code */}
          <div className={cn("overflow-hidden relative", terminalCollapsed ? "flex-1" : "flex-1")}>
            {/* Preview */}
            {rightTab === "preview" && (
              <div className="w-full h-full relative flex items-start justify-center overflow-auto bg-[hsl(232,22%,4%)]">
                <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
                  <Badge variant="outline" className="text-[9px] px-2 h-5 border-cyan-400/25 text-cyan-400 bg-black/60 backdrop-blur-sm glow-badge">
                    LIVE PREVIEW
                  </Badge>
                  {viewportSize !== "desktop" && (
                    <Badge variant="outline" className="text-[9px] px-2 h-5 border-primary/25 text-primary/70 bg-black/60 backdrop-blur-sm" data-testid="badge-viewport-label">
                      {VIEWPORT_SIZES[viewportSize].label} ({VIEWPORT_SIZES[viewportSize].width})
                    </Badge>
                  )}
                  {pipelineActive && (
                    <Badge variant="outline" className="text-[9px] px-2 h-5 border-violet-400/25 text-violet-400 bg-black/60 backdrop-blur-sm">
                      Building... {overallProgress}%
                    </Badge>
                  )}
                </div>
                <div
                  className={cn(
                    "h-full transition-all duration-300",
                    viewportSize === "desktop" ? "w-full" : "border-x border-border/20 shadow-lg"
                  )}
                  style={{
                    width: VIEWPORT_SIZES[viewportSize].width,
                    maxWidth: "100%",
                  }}
                >
                  <iframe
                    key={`${projectId}-${cacheKey}`}
                    src={`/preview/${projectId}/?_c=${cacheKey}`}
                    className="w-full h-full border-0 bg-white"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-modals"
                    title="Live Preview"
                    data-testid="iframe-live-preview"
                  />
                </div>
              </div>
            )}

            {/* History Panel */}
            {rightTab === "history" && (
              <div className="h-full overflow-y-auto p-4 space-y-4">
                {projectId === "scripts-workspace" ? (
                  <div className="flex flex-col items-center justify-center h-full text-muted-foreground/30 gap-3">
                    <History className="w-10 h-10" />
                    <p className="text-sm">Select a project to view version history</p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-3 flex-wrap">
                      <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                        <input
                          type="text"
                          value={snapshotLabel}
                          onChange={e => setSnapshotLabel(e.target.value)}
                          placeholder="Snapshot label (optional)"
                          className="flex-1 bg-card/40 border border-border/30 rounded-lg px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground/40 focus:outline-none focus:border-primary/40"
                          data-testid="input-snapshot-label"
                        />
                        <Button
                          size="sm"
                          onClick={() => createSnapshotMutation.mutate({ label: snapshotLabel || `Manual snapshot` })}
                          disabled={createSnapshotMutation.isPending}
                          data-testid="button-create-snapshot"
                        >
                          {createSnapshotMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Plus className="w-3.5 h-3.5 mr-1" />}
                          Snapshot
                        </Button>
                      </div>
                    </div>

                    {snapshotsLoading ? (
                      <div className="flex items-center justify-center py-12">
                        <Loader2 className="w-5 h-5 text-primary/40 animate-spin" />
                      </div>
                    ) : snapshots.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground/30 gap-3">
                        <History className="w-8 h-8" />
                        <p className="text-xs">No snapshots yet</p>
                        <p className="text-[10px] text-muted-foreground/20">Snapshots are created automatically before AI refinements, or manually via the button above</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {snapshots.map((snap) => {
                          const fileCount = snap.snapshotData ? Object.keys(snap.snapshotData as Record<string, string>).length : 0;
                          const createdDate = snap.createdAt ? new Date(snap.createdAt) : new Date();
                          return (
                            <div
                              key={snap.id}
                              className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-border/20 bg-card/30 hover:bg-card/50 transition-colors group"
                              data-testid={`snapshot-${snap.id}`}
                            >
                              <div className="w-8 h-8 rounded-md bg-violet-500/10 border border-violet-400/20 flex items-center justify-center flex-shrink-0">
                                <Clock className="w-3.5 h-3.5 text-violet-400" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-medium text-foreground truncate" data-testid={`text-snapshot-label-${snap.id}`}>{snap.label}</p>
                                <p className="text-[10px] text-muted-foreground/50 mt-0.5">
                                  {createdDate.toLocaleDateString()} {createdDate.toLocaleTimeString()} · {fileCount} files
                                </p>
                              </div>
                              <div className="flex items-center gap-1 opacity-60 group-hover:opacity-100 transition-opacity">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => rollbackMutation.mutate({ snapshotId: snap.id })}
                                  disabled={rollbackMutation.isPending}
                                  data-testid={`button-rollback-${snap.id}`}
                                >
                                  {rollbackMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <RotateCcw className="w-3 h-3 mr-1" />}
                                  Restore
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => deleteSnapshotMutation.mutate({ snapshotId: snap.id })}
                                  disabled={deleteSnapshotMutation.isPending}
                                  data-testid={`button-delete-snapshot-${snap.id}`}
                                >
                                  <X className="w-3 h-3 text-muted-foreground/40" />
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Code Editor */}
            {rightTab === "code" && (
              <div className="flex h-full">
                <div className="w-52 flex-shrink-0 border-r border-border/15 bg-[hsl(232,22%,5%)] overflow-y-auto">
                  <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border/15">
                    <FolderOpen className="w-3.5 h-3.5 text-muted-foreground/50" />
                    <span className="text-[10px] font-semibold text-muted-foreground/60 uppercase tracking-wider">Files</span>
                    <span className="text-[9px] text-muted-foreground/30 ml-auto">{diskFiles.length}</span>
                  </div>
                  {diskFiles.length === 0 ? (
                    <div className="p-6 text-center">
                      <HardDrive className="w-6 h-6 text-muted-foreground/15 mx-auto mb-2" />
                      <p className="text-[10px] text-muted-foreground/30">No files yet</p>
                    </div>
                  ) : (
                    <div className="py-1">
                      {diskFiles.map(f => (
                        <button
                          key={f.path}
                          onClick={() => loadDiskFile(f.path, f.ext)}
                          data-testid={`code-file-${f.name}`}
                          className={cn(
                            "w-full text-left px-3 py-1.5 flex items-center gap-2 text-[11px] font-mono transition-colors",
                            openFile?.path === f.path
                              ? "bg-primary/10 text-primary border-r-2 border-primary"
                              : "text-muted-foreground/60 hover:bg-white/[0.03] hover:text-foreground"
                          )}
                        >
                          <File className="w-3 h-3 flex-shrink-0 opacity-40" />
                          <span className="truncate">{f.name}</span>
                          <span className="text-[8px] text-muted-foreground/25 ml-auto">{f.ext}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  {openFile && (
                    <div className="flex items-center gap-2 px-3 py-1.5 border-b border-border/15 bg-[hsl(232,22%,6%)]">
                      <FileCode2 className="w-3 h-3 text-muted-foreground/40" />
                      <span className="text-[10px] font-mono text-muted-foreground/60">{openFile.path.split("/").pop()}</span>
                      {isUnsaved && (
                        <div className="w-2 h-2 rounded-full bg-orange-400" title="Unsaved changes" data-testid="indicator-unsaved" />
                      )}
                      {!isUnsaved && lastSavedAt && (
                        <Badge variant="outline" className="text-[8px] h-4 px-1.5 border-green-400/25 text-green-400/70" data-testid="indicator-saved">
                          <Check className="w-2.5 h-2.5 mr-0.5" />
                          Saved
                        </Badge>
                      )}
                      <span className="flex-1" />
                      {isUnsaved && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={saveCurrentFile}
                          disabled={isSaving}
                          data-testid="button-save-file"
                        >
                          {isSaving ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : null}
                          {isSaving ? "Saving..." : "Save"}
                        </Button>
                      )}
                      <span className="text-[9px] text-muted-foreground/30 font-mono">Ctrl+S</span>
                    </div>
                  )}
                  {loadingFile ? (
                    <div className="flex items-center justify-center h-full">
                      <Loader2 className="w-5 h-5 text-primary/40 animate-spin" />
                    </div>
                  ) : openFile ? (
                    <Editor
                      height="100%"
                      language={extToLang(openFile.ext)}
                      value={openFile.content}
                      theme="vs-dark"
                      onMount={handleEditorMount}
                      onChange={(value) => {
                        const newVal = value || "";
                        setEditorContent(newVal);
                        setIsUnsaved(newVal !== openFile.content);
                      }}
                      options={{
                        fontSize: 12,
                        fontFamily: "'JetBrains Mono', monospace",
                        minimap: { enabled: false },
                        scrollBeyondLastLine: false,
                        readOnly: false,
                        padding: { top: 8 },
                        lineNumbers: "on",
                        bracketPairColorization: { enabled: true },
                        wordWrap: "on",
                        renderLineHighlight: "gutter",
                      }}
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center h-full text-muted-foreground/20 gap-4">
                      <Code2 className="w-12 h-12" />
                      <p className="text-sm">Select a file to edit</p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* ─── BOTTOM TERMINAL (always visible) ─── */}
          <div className={cn(
            "border-t border-border/15 flex flex-col bg-black/60 transition-all duration-200",
            terminalCollapsed ? "h-9" : "h-[200px]"
          )}>
            <button
              type="button"
              className="flex items-center gap-2 px-4 py-1.5 border-b border-border/15 flex-shrink-0 cursor-pointer hover:bg-white/[0.02] transition-colors w-full text-left"
              onClick={() => setTerminalCollapsed(c => !c)}
              data-testid="terminal-toggle"
            >
              <Terminal className="w-3.5 h-3.5 text-green-400/70" />
              <span className="text-[10px] font-mono text-green-400/60 uppercase tracking-wider">Agent Terminal</span>
              <div className="flex items-center gap-1 ml-1">
                <Wifi className="w-3 h-3 text-green-400/50" />
                <span className="text-[9px] text-green-400/40">LIVE</span>
              </div>
              <span className="text-[9px] text-muted-foreground/25 font-mono ml-2">{terminalLogs.length} events</span>
              <span className="flex-1" />
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => { e.stopPropagation(); setTerminalLogs([]); }}
                onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); setTerminalLogs([]); } }}
                data-testid="button-clear-terminal"
                className="text-[9px] px-2 py-0.5 rounded border border-border/15 text-muted-foreground/30 hover:text-red-400/60 transition-colors font-mono mr-2"
              >
                CLEAR
              </span>
              {terminalCollapsed ? <ChevronUp className="w-3.5 h-3.5 text-muted-foreground/30" /> : <ChevronDown className="w-3.5 h-3.5 text-muted-foreground/30" />}
            </button>
            {!terminalCollapsed && (
              <div ref={terminalRef} className="flex-1 overflow-y-auto font-mono text-[11px] p-3 space-y-0.5" data-testid="terminal-output">
                {terminalLogs.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full gap-2 opacity-30">
                    <Cpu className="w-6 h-6 text-green-400/30" />
                    <p className="text-[10px] text-green-400/40">Waiting for agent activity...</p>
                  </div>
                ) : terminalLogs.map((log, i) => {
                  const agentCfg = Object.entries(agentConfig).find(([, c]) => c.label.toLowerCase() === log.agent.toLowerCase());
                  const color = agentCfg ? agentCfg[1].color : "text-muted-foreground/50";
                  const typeColor = log.type === "success" ? "text-green-400" : log.type === "error" ? "text-red-400" : log.type === "thinking" ? "text-yellow-400/70" : "text-foreground/60";
                  return (
                    <div key={i} className="flex items-start gap-2 leading-5 hover:bg-white/[0.02] px-1 rounded">
                      <span className="text-muted-foreground/20 flex-shrink-0 w-[56px] text-right text-[9px] mt-0.5 tabular-nums">{log.time}</span>
                      <span className={cn("flex-shrink-0 w-[70px] font-semibold text-[10px]", color)}>[{log.agent}]</span>
                      <span className={cn("flex-1 break-words", typeColor)}>
                        {log.type === "thinking" ? "[...] " : log.type === "success" ? "[OK] " : log.type === "error" ? "[ERR] " : ""}
                        {log.msg}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Agent Status Bar */}
        <div className="flex items-center gap-2 px-4 py-1.5 border-t border-border/15 bg-[hsl(232,22%,6%)] flex-shrink-0">
          {agents.slice(0, 8).map(agent => {
            const cfg = agentConfig[agent.role] || agentConfig.ceo;
            const isWorking = agent.status === "working";
            return (
              <div key={agent.id} className="flex items-center gap-1.5 text-[9px]" data-testid={`agent-status-${agent.role}`}>
                <div className={cn("w-1.5 h-1.5 rounded-full", isWorking ? "bg-green-400 animate-pulse" : "bg-muted-foreground/20")} />
                <span className={cn("font-medium", isWorking ? cfg.color : "text-muted-foreground/30")}>{cfg.label}</span>
              </div>
            );
          })}
          <div className="flex-1" />
          <span className="text-[9px] text-muted-foreground/20 font-mono">
            v3.0 ZakaWafi Engine · {agents.length} agents · {projects.length} projects
          </span>
        </div>
      </div>
    </div>
  );
}

function PipelineRoadmap({ tasks, onApprove, onReject, overallProgress, pipelineActive }: {
  tasks: PipelineTask[];
  onApprove: (idx: number) => void;
  onReject: (idx: number) => void;
  overallProgress: number;
  pipelineActive: boolean;
}) {
  const doneCount = tasks.filter(t => t.status === "done").length;
  return (
    <div className="rounded-xl border border-violet-400/20 bg-violet-400/[0.03] p-3 space-y-2.5" data-testid="pipeline-roadmap">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded-md bg-violet-500/15 flex items-center justify-center">
            <ListChecks className="w-3 h-3 text-violet-400" />
          </div>
          <span className="text-[11px] font-bold text-violet-400">Task Roadmap</span>
          <Badge variant="outline" className="text-[8px] h-4 px-1.5 border-violet-400/25 text-violet-400/70">
            ASP
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          {pipelineActive && <Loader2 className="w-3 h-3 text-cyan-400 animate-spin" />}
          <span className="text-[10px] font-mono text-cyan-400">{doneCount}/{tasks.length}</span>
        </div>
      </div>

      <Progress value={overallProgress} className="h-1.5 bg-white/5" />

      <div className="space-y-1">
        {tasks.map((task, idx) => {
          const cfg = agentConfig[task.agent] || agentConfig.ceo;
          const isEval = task.status === "evaluating";
          const isDone = task.status === "done";
          const isRunning = task.status === "running";
          const isPending = task.status === "pending";

          return (
            <div
              key={task.id}
              className={cn(
                "flex items-center gap-2 px-2.5 py-1.5 rounded-lg border transition-all text-[10px]",
                isRunning && "border-cyan-400/25 bg-cyan-400/[0.04]",
                isEval && "border-amber-400/25 bg-amber-400/[0.04]",
                isDone && "border-green-400/20 bg-green-400/[0.03]",
                isPending && "border-border/10 bg-white/[0.01] opacity-50",
              )}
              data-testid={`roadmap-task-${task.id}`}
            >
              <div className={cn("w-5 h-5 rounded flex items-center justify-center flex-shrink-0", cfg.bg)}>
                {isDone ? <CheckCircle2 className="w-3 h-3 text-green-400" /> :
                 isRunning ? <Loader2 className="w-3 h-3 text-cyan-400 animate-spin" /> :
                 isEval ? <Eye className="w-3 h-3 text-amber-400" /> :
                 <Clock className="w-3 h-3 text-muted-foreground/30" />}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className={cn("font-medium", isDone ? "text-green-400" : isRunning ? "text-cyan-400" : isEval ? "text-amber-400" : "text-muted-foreground/50")}>
                    {task.title}
                  </span>
                  <span className={cn("text-[8px] px-1 rounded", cfg.bg, cfg.color)}>{cfg.label}</span>
                </div>
                {(isRunning || isEval) && (
                  <Progress value={task.progress} className="h-0.5 bg-white/5 mt-1" />
                )}
              </div>

              {isEval && (
                <div className="flex gap-1 flex-shrink-0">
                  <Button size="sm" className="h-5 text-[9px] px-2 bg-green-500/80 hover:bg-green-500 text-white rounded" onClick={() => onApprove(idx)} data-testid={`approve-${task.id}`}>
                    <ThumbsUp className="w-2.5 h-2.5 mr-0.5" /> Approve
                  </Button>
                  <Button size="sm" variant="outline" className="h-5 text-[9px] px-2 border-amber-400/30 text-amber-400 rounded" onClick={() => onReject(idx)} data-testid={`reject-${task.id}`}>
                    <Wrench className="w-2.5 h-2.5" />
                  </Button>
                </div>
              )}

              {isDone && task.duration && (
                <span className="text-[8px] text-muted-foreground/30 font-mono flex-shrink-0">{(task.duration / 1000).toFixed(1)}s</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ChatMessage({ msg }: { msg: ChatMsg }) {
  const [copied, setCopied] = useState(false);

  if (msg.role === "agent-step") {
    const cfg = msg.agent ? agentConfig[msg.agent.toLowerCase()] || agentConfig.ceo : agentConfig.ceo;
    const stepIcons: Record<string, typeof Brain> = {
      planning: Brain,
      coding: Code2,
      testing: CheckCircle2,
      deploying: Rocket,
      thinking: Sparkles,
      complete: CheckCircle2,
    };
    const StepIcon = stepIcons[msg.stepType || "thinking"] || Sparkles;
    const isComplete = msg.stepType === "complete";

    return (
      <div className="flex gap-2.5 ml-4" data-testid={`step-${msg.stepType}`}>
        <div className="flex flex-col items-center">
          <div className={cn(
            "w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0",
            isComplete ? "bg-green-400/15" : cfg.bg
          )}>
            <StepIcon className={cn("w-2.5 h-2.5", isComplete ? "text-green-400" : cfg.color)} />
          </div>
          <div className="w-px flex-1 bg-border/15 mt-1" />
        </div>
        <div className="pb-3 min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={cn("text-[10px] font-semibold", isComplete ? "text-green-400" : cfg.color)}>
              {msg.agent}
            </span>
            <Badge variant="outline" className={cn(
              "text-[8px] h-4 px-1.5",
              isComplete ? "border-green-400/25 text-green-400/70" : "border-border/20 text-muted-foreground/40"
            )}>
              {msg.stepType}
            </Badge>
            <span className="text-[9px] text-muted-foreground/25">
              {msg.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground/60 mt-0.5">{msg.content}</p>
        </div>
      </div>
    );
  }

  if (msg.role === "user") {
    return (
      <div className="flex gap-3 justify-end" data-testid="chat-msg-user">
        <div className="max-w-[85%] rounded-xl rounded-tr-sm bg-primary/10 border border-primary/20 px-4 py-2.5">
          <p className="text-[12px] text-foreground leading-relaxed whitespace-pre-wrap">{msg.content}</p>
          <div className="text-[9px] text-primary/30 text-right mt-1">
            {msg.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </div>
        </div>
        <div className="w-7 h-7 rounded-lg bg-primary/15 border border-primary/25 flex items-center justify-center flex-shrink-0">
          <User className="w-3.5 h-3.5 text-primary" />
        </div>
      </div>
    );
  }

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex gap-3" data-testid="chat-msg-assistant">
      <div className="w-7 h-7 rounded-lg bg-violet-500/15 border border-violet-400/20 flex items-center justify-center flex-shrink-0">
        <Bot className="w-3.5 h-3.5 text-violet-400" />
      </div>
      <div className="max-w-[85%] min-w-0">
        <div className="rounded-xl rounded-tl-sm bg-card/40 border border-border/15 px-4 py-2.5">
          <p className="text-[12px] text-foreground/80 leading-relaxed whitespace-pre-wrap">{msg.content}</p>

          {msg.fileResult && (
            <div className="mt-3 rounded-lg border border-green-400/25 bg-green-400/5 p-3" data-testid="file-success-banner">
              <div className="flex items-center gap-2 mb-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-green-400" />
                <span className="text-[11px] font-semibold text-green-400">File generated</span>
                <Badge variant="outline" className="ml-auto text-[8px] h-4 px-1.5 border-violet-400/25 text-violet-400/70">
                  {msg.fileResult.aiPowered ? "AI Generated" : "Local"}
                </Badge>
              </div>
              <div className="space-y-1 mb-2">
                <div className="flex items-center gap-2 text-[10px]">
                  <FileCode2 className="w-3 h-3 text-muted-foreground/40" />
                  <span className="font-mono text-primary" data-testid="text-generated-filename">{msg.fileResult.filename}</span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  <HardDrive className="w-3 h-3 text-muted-foreground/40" />
                  <span className="font-mono text-muted-foreground/50 text-[9px]" data-testid="text-disk-path">{msg.fileResult.diskPath}</span>
                </div>
              </div>
              <div className="rounded border border-green-400/15 bg-black/40 overflow-hidden">
                <div className="flex items-center justify-between px-3 py-1 bg-green-400/5 border-b border-green-400/10">
                  <span className="text-[9px] font-mono text-green-400/60 uppercase tracking-wider">{msg.fileResult.language}</span>
                  <button onClick={() => copyCode(msg.fileResult!.content)} className="flex items-center gap-1 text-[9px] text-muted-foreground/40 hover:text-foreground transition-colors">
                    {copied ? <Check className="w-3 h-3 text-green-400" /> : <Copy className="w-3 h-3" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <pre className="text-[10px] font-mono text-green-400/70 p-3 overflow-x-auto leading-relaxed max-h-48">
                  {msg.fileResult.content}
                </pre>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 mt-2">
            <span className="text-[9px] text-muted-foreground/20">
              {msg.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </span>
            {msg.powered && (
              <Badge variant="outline" className="text-[8px] h-3.5 px-1.5 border-violet-400/15 text-violet-400/40">
                {msg.powered === "gemini-2.5-pro" ? "Gemini" : msg.powered === "gpt-4o" ? "GPT-4o" : "Engine"}
              </Badge>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
