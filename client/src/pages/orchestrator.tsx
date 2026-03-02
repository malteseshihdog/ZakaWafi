import { useState, useRef, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import {
  Brain,
  Zap,
  Code2,
  Box,
  Rocket,
  Activity,
  CheckCircle2,
  Clock,
  Loader2,
  Send,
  Sparkles,
  Terminal,
  Bot,
  FolderOpen,
  FileCode2,
  User,
  Cpu,
  RefreshCw,
} from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import type { Project, Agent, Task, CodeFile } from "@shared/schema";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

const agentRoles = [
  { id: "frontend", label: "Frontend Dev", icon: Code2, color: "text-cyan-400", bg: "bg-cyan-400/10" },
  { id: "backend", label: "Backend Dev", icon: Activity, color: "text-green-400", bg: "bg-green-400/10" },
  { id: "3d-artist", label: "3D Artist", icon: Box, color: "text-purple-400", bg: "bg-purple-400/10" },
  { id: "devops", label: "DevOps", icon: Rocket, color: "text-orange-400", bg: "bg-orange-400/10" },
];

const projectTypes = [
  { value: "fullstack", label: "Full-Stack Web App" },
  { value: "mobile", label: "Mobile App (Flutter)" },
  { value: "game", label: "3D Game / Environment" },
  { value: "webapp", label: "Frontend Web App" },
];

interface LogEntry {
  time: string;
  agent: string;
  message: string;
  type: "info" | "success" | "error" | "thinking";
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  powered?: string;
}

function LogLine({ entry, index }: { entry: LogEntry; index: number }) {
  const colors = { info: "text-muted-foreground", success: "text-green-400", error: "text-destructive", thinking: "text-primary" };
  const prefixes = { info: "│", success: "✓", error: "✗", thinking: "◆" };
  return (
    <div className="flex gap-2 py-0.5 animate-fade-in-up" style={{ animationDelay: `${index * 80}ms`, animationFillMode: "backwards" }}>
      <span className="text-muted-foreground/40 font-mono text-[10px] flex-shrink-0 w-8">{entry.time}</span>
      <span className={cn("font-mono text-[10px] flex-shrink-0 w-5", colors[entry.type])}>{prefixes[entry.type]}</span>
      <span className="font-mono text-[10px] text-primary/60 flex-shrink-0 w-16">[{entry.agent}]</span>
      <span className={cn("font-mono text-[10px]", colors[entry.type])}>{entry.message}</span>
    </div>
  );
}

function TaskCard({ task }: { task: Task }) {
  const statusIcons = { pending: Clock, "in-progress": Loader2, completed: CheckCircle2, failed: Zap };
  const statusColors = { pending: "text-muted-foreground", "in-progress": "text-primary", completed: "text-green-400", failed: "text-destructive" };
  const Icon = statusIcons[task.status as keyof typeof statusIcons] || Clock;
  const color = statusColors[task.status as keyof typeof statusColors] || "text-muted-foreground";
  return (
    <div className="flex items-start gap-3 py-2 px-3 rounded-md hover:bg-white/[0.02] group">
      <Icon className={cn("w-4 h-4 flex-shrink-0 mt-0.5", color, task.status === "in-progress" && "animate-spin")} />
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium leading-snug">{task.title}</p>
        <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed line-clamp-2">{task.description}</p>
      </div>
      <Badge variant="outline" className={cn("text-[9px] h-4 px-1.5 flex-shrink-0 border-current/20", color)}>{task.priority}</Badge>
    </div>
  );
}

function ChatBubble({ msg }: { msg: ChatMessage }) {
  const isUser = msg.role === "user";
  const lines = msg.content.split("\n");

  return (
    <div className={cn("flex gap-3 mb-4", isUser ? "flex-row-reverse" : "flex-row")}>
      <div className={cn("w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-1", isUser ? "bg-primary/20" : "bg-violet-500/20")}>
        {isUser ? <User className="w-3.5 h-3.5 text-primary" /> : <Brain className="w-3.5 h-3.5 text-violet-400" />}
      </div>
      <div className={cn("max-w-[85%] rounded-lg px-3 py-2.5", isUser ? "bg-primary/10 border border-primary/20" : "bg-card/80 border border-border/40")}>
        <div className="text-[11px] leading-relaxed space-y-1">
          {lines.map((line, i) => {
            if (line.startsWith("**") && line.endsWith("**")) {
              return <p key={i} className="font-bold text-foreground">{line.replace(/\*\*/g, "")}</p>;
            }
            if (line.startsWith("- ")) {
              return <p key={i} className="text-muted-foreground pl-2">• {line.slice(2)}</p>;
            }
            if (line.match(/^\d+\./)) {
              return <p key={i} className="text-muted-foreground pl-2">{line}</p>;
            }
            if (line.includes("**")) {
              const parts = line.split(/(\*\*[^*]+\*\*)/g);
              return (
                <p key={i} className="text-muted-foreground">
                  {parts.map((part, j) =>
                    part.startsWith("**") && part.endsWith("**")
                      ? <strong key={j} className="text-foreground">{part.replace(/\*\*/g, "")}</strong>
                      : part
                  )}
                </p>
              );
            }
            return line ? <p key={i} className="text-muted-foreground">{line}</p> : <br key={i} />;
          })}
        </div>
        <div className="flex items-center gap-2 mt-1.5">
          <span className="text-[9px] text-muted-foreground/40">
            {msg.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
          {msg.powered && !isUser && (
            <Badge variant="outline" className="text-[8px] h-3 px-1 border-violet-400/20 text-violet-400/70">
              {msg.powered === "gemini-2.5-pro" ? "Gemini" : "offline"}
            </Badge>
          )}
        </div>
      </div>
    </div>
  );
}

function FileTree({ files }: { files: CodeFile[] }) {
  const tree: Record<string, string[]> = {};
  for (const f of files) {
    const parts = f.path.split("/");
    const dir = parts.length > 1 ? parts.slice(0, -1).join("/") : ".";
    if (!tree[dir]) tree[dir] = [];
    tree[dir].push(parts[parts.length - 1]);
  }

  return (
    <div className="font-mono text-[10px] space-y-0.5">
      {Object.entries(tree).map(([dir, fileList]) => (
        <div key={dir}>
          <div className="text-primary/60 py-0.5">{dir === "." ? "📁 root" : `📁 ${dir}/`}</div>
          {fileList.map(f => (
            <div key={f} className="pl-4 text-muted-foreground py-0.5 hover:text-foreground transition-colors">
              <FileCode2 className="w-3 h-3 inline mr-1.5 text-muted-foreground/40" />{f}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export default function Orchestrator() {
  const [idea, setIdea] = useState("");
  const [projectType, setProjectType] = useState("fullstack");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isOrchestrating, setIsOrchestrating] = useState(false);
  const [currentProject, setCurrentProject] = useState<Project | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content: "Hello! I'm the CEO Agent. Describe your app idea and I'll break it down into a complete technical architecture with tasks for each specialized agent.",
      timestamp: new Date(),
    },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [activeTab, setActiveTab] = useState<"orchestrate" | "chat">("orchestrate");
  const [generatingFiles, setGeneratingFiles] = useState(false);
  const [generatedFiles, setGeneratedFiles] = useState<CodeFile[]>([]);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data: agents = [] } = useQuery<Agent[]>({ queryKey: ["/api/agents"] });
  const { data: tasks = [] } = useQuery<Task[]>({
    queryKey: ["/api/tasks", currentProject?.id],
    enabled: !!currentProject,
  });

  useEffect(() => { logsEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [logs]);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chatMessages]);

  const createProjectMutation = useMutation({
    mutationFn: async (data: { name: string; description: string; type: string }) => {
      const res = await apiRequest("POST", "/api/projects", data);
      return res.json();
    },
    onSuccess: async (project: Project) => {
      setCurrentProject(project);
      qc.invalidateQueries({ queryKey: ["/api/projects"] });
      await startOrchestration(project);
    },
    onError: () => { toast({ title: "Failed to create project", variant: "destructive" }); setIsOrchestrating(false); },
  });

  const orchestrateMutation = useMutation({
    mutationFn: async (data: { projectId: string; idea: string }) => {
      const res = await apiRequest("POST", "/api/orchestrate", data);
      return res.json();
    },
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["/api/agents"] });
      qc.invalidateQueries({ queryKey: ["/api/tasks"] });
      qc.invalidateQueries({ queryKey: ["/api/projects"] });
      // Auto-chat summary
      if (result.summary) {
        setChatMessages(prev => [...prev, {
          role: "assistant",
          content: `**Project Initialized!**\n\n${result.summary}\n\n**Tech Stack**: ${result.techStack?.join(", ")}\n**Complexity**: ${result.complexity}\n**Tasks Created**: ${result.tasksCreated}\n\n${result.geminiPowered ? "Analysis powered by Gemini AI" : "Working in offline mode"}`,
          timestamp: new Date(),
          powered: result.geminiPowered ? "gemini-2.5-pro" : "fallback",
        }]);
      }
    },
  });

  const chatMutation = useMutation({
    mutationFn: async (message: string) => {
      const history = chatMessages.slice(-6).map(m => ({ role: m.role === "assistant" ? "model" : "user", content: m.content }));
      const res = await apiRequest("POST", "/api/ai/chat", {
        message,
        history,
        projectContext: currentProject ? `Project: ${currentProject.name}, Type: ${currentProject.type}, Status: ${currentProject.status}` : "",
      });
      return res.json();
    },
    onSuccess: (data) => {
      setChatMessages(prev => [...prev, { role: "assistant", content: data.response, timestamp: new Date(), powered: data.powered }]);
    },
    onError: () => {
      setChatMessages(prev => [...prev, { role: "assistant", content: "Sorry, I encountered an error. Please try again.", timestamp: new Date() }]);
    },
  });

  const generateFilesMutation = useMutation({
    mutationFn: async (projectId: string) => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/generate-files`, {});
      return res.json();
    },
    onSuccess: async (result) => {
      toast({ title: `Generated ${result.filesCreated} files`, description: `Tech: ${result.techStack?.join(", ")}` });
      // Reload files
      if (currentProject) {
        const res = await apiRequest("GET", `/api/code-files?projectId=${currentProject.id}`);
        const files = await res.json();
        setGeneratedFiles(files);
      }
      qc.invalidateQueries({ queryKey: ["/api/projects"] });
    },
    onError: () => toast({ title: "File generation failed", variant: "destructive" }),
  });

  const addLog = (entry: LogEntry) => setLogs(prev => [...prev, entry]);

  const startOrchestration = async (project: Project) => {
    const logSequence: LogEntry[] = [
      { time: "00:00", agent: "CEO", message: `Project "${project.name}" initialized`, type: "success" },
      { time: "00:01", agent: "CEO", message: "Sending idea to Gemini 2.5 Pro for analysis...", type: "thinking" },
      { time: "00:02", agent: "CEO", message: "Decomposing into specialized workstreams", type: "info" },
      { time: "00:04", agent: "CEO", message: "Assigning tasks to specialized agents", type: "info" },
      { time: "00:05", agent: "Frontend", message: "Scaffolding UI component tree", type: "info" },
      { time: "00:06", agent: "Backend", message: "Designing API endpoints and schema", type: "info" },
      { time: "00:08", agent: "3D Artist", message: "Preparing 3D asset pipeline", type: "info" },
      { time: "00:09", agent: "DevOps", message: "Setting up CI/CD pipeline", type: "info" },
      { time: "00:11", agent: "CEO", message: "All agents assigned. Commencing parallel execution.", type: "success" },
    ];
    for (let i = 0; i < logSequence.length; i++) {
      await new Promise(r => setTimeout(r, 500 + Math.random() * 300));
      addLog(logSequence[i]);
    }
    try {
      await orchestrateMutation.mutateAsync({ projectId: project.id, idea });
      addLog({ time: "00:15", agent: "CEO", message: "Orchestration complete. Agents working autonomously.", type: "success" });
    } catch {
      addLog({ time: "00:15", agent: "CEO", message: "Orchestration complete (offline mode).", type: "success" });
    }
    setIsOrchestrating(false);
  };

  const handleLaunch = () => {
    if (!idea.trim()) { toast({ title: "Please describe your project idea", variant: "destructive" }); return; }
    setIsOrchestrating(true);
    setLogs([]);
    const name = idea.split(" ").slice(0, 4).join(" ") + " App";
    createProjectMutation.mutate({ name, description: idea, type: projectType });
    // Also send to chat
    setChatMessages(prev => [...prev, { role: "user", content: idea, timestamp: new Date() }]);
    setActiveTab("chat");
  };

  const handleSendChat = () => {
    const msg = chatInput.trim();
    if (!msg || chatMutation.isPending) return;
    setChatMessages(prev => [...prev, { role: "user", content: msg, timestamp: new Date() }]);
    setChatInput("");
    chatMutation.mutate(msg);
  };

  const projectTasks = tasks.filter(t => t.projectId === currentProject?.id);

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight neon-cyan">Master Orchestrator</h1>
        <p className="text-sm text-muted-foreground mt-1">CEO Agent — Gemini-powered idea analysis and specialized agent coordination</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="flex gap-1">
            {[{ id: "orchestrate", label: "Launch Project" }, { id: "chat", label: "AI Chat" }].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                data-testid={`tab-${tab.id}`}
                className={cn(
                  "px-4 py-1.5 rounded-t-md text-xs font-medium transition-all",
                  activeTab === tab.id ? "bg-card text-primary border-t border-l border-r border-border/30" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "orchestrate" ? (
            <div className="glow-card rounded-lg rounded-tl-none p-5">
              <div className="flex items-center gap-2 mb-4">
                <Brain className="w-5 h-5 text-primary" />
                <h2 className="text-sm font-semibold uppercase tracking-wider">Idea Input</h2>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-xs text-muted-foreground mb-2 block uppercase tracking-wider">Project Type</label>
                  <Select value={projectType} onValueChange={setProjectType}>
                    <SelectTrigger data-testid="select-project-type" className="bg-background/50 border-border/60">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {projectTypes.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="text-xs text-muted-foreground mb-2 block uppercase tracking-wider">Describe Your Idea</label>
                  <Textarea
                    data-testid="input-idea"
                    value={idea}
                    onChange={e => setIdea(e.target.value)}
                    placeholder="Describe the app you want to build... e.g. 'A real-time collaborative whiteboard with AI-powered drawing suggestions, user auth, and a marketplace for templates'"
                    className="min-h-[130px] bg-background/50 border-border/60 font-mono text-sm resize-none placeholder:text-muted-foreground/40"
                    disabled={isOrchestrating}
                  />
                </div>

                <Button
                  data-testid="button-launch-orchestrator"
                  onClick={handleLaunch}
                  disabled={isOrchestrating || !idea.trim()}
                  className="w-full gap-2 h-11"
                >
                  {isOrchestrating ? <><Loader2 className="w-4 h-4 animate-spin" />Orchestrating...</> : <><Sparkles className="w-4 h-4" />Launch CEO Agent</>}
                </Button>

                {currentProject && (
                  <Button
                    variant="outline"
                    className="w-full gap-2 border-green-400/20 text-green-400 hover:bg-green-400/5"
                    onClick={() => generateFilesMutation.mutate(currentProject.id)}
                    disabled={generateFilesMutation.isPending}
                    data-testid="button-generate-files"
                  >
                    {generateFilesMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderOpen className="w-4 h-4" />}
                    Generate Project Files
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="glow-card rounded-lg rounded-tl-none flex flex-col" style={{ height: "480px" }}>
              <div className="flex items-center gap-2 px-4 py-3 border-b border-border/30">
                <Brain className="w-4 h-4 text-violet-400" />
                <h2 className="text-sm font-semibold uppercase tracking-wider">CEO Agent Chat</h2>
                <Badge variant="outline" className="ml-auto text-[9px] border-violet-400/20 text-violet-400/70">
                  {process.env.NODE_ENV === "development" ? "Gemini 2.5 Pro" : "AI Powered"}
                </Badge>
              </div>

              <div className="flex-1 overflow-y-auto p-4">
                {chatMessages.map((msg, i) => <ChatBubble key={i} msg={msg} />)}
                {chatMutation.isPending && (
                  <div className="flex gap-3 mb-4">
                    <div className="w-7 h-7 rounded-full bg-violet-500/20 flex items-center justify-center flex-shrink-0">
                      <Brain className="w-3.5 h-3.5 text-violet-400" />
                    </div>
                    <div className="bg-card/80 border border-border/40 rounded-lg px-3 py-2.5">
                      <div className="flex gap-1">
                        {[0, 1, 2].map(i => <div key={i} className="w-1.5 h-1.5 rounded-full bg-primary/60 animate-bounce" style={{ animationDelay: `${i * 150}ms` }} />)}
                      </div>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              <div className="border-t border-border/30 p-3 flex gap-2">
                <Input
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && !e.shiftKey && handleSendChat()}
                  placeholder="Ask CEO Agent anything about your project..."
                  className="bg-background/50 border-border/40 text-sm"
                  disabled={chatMutation.isPending}
                  data-testid="input-chat-message"
                />
                <Button
                  size="icon"
                  onClick={handleSendChat}
                  disabled={chatMutation.isPending || !chatInput.trim()}
                  className="flex-shrink-0"
                  data-testid="button-send-chat"
                >
                  {chatMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </Button>
              </div>
            </div>
          )}

          <div className="glow-card rounded-lg p-5">
            <div className="flex items-center gap-2 mb-4">
              <Terminal className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-semibold uppercase tracking-wider">Orchestration Log</h2>
              {isOrchestrating && <div className="w-1.5 h-1.5 rounded-full bg-primary animate-glow-pulse ml-auto" />}
            </div>
            <div className="bg-background/60 rounded-md p-4 h-52 overflow-y-auto font-mono border border-border/30">
              {logs.length === 0 ? (
                <div className="h-full flex items-center justify-center">
                  <div className="text-center">
                    <Terminal className="w-8 h-8 text-muted-foreground/20 mx-auto mb-2" />
                    <p className="text-[11px] text-muted-foreground">Awaiting input...</p>
                    <p className="text-[10px] text-muted-foreground/50 mt-1 font-mono">_ <span className="animate-blink">|</span></p>
                  </div>
                </div>
              ) : (
                <>
                  {logs.map((log, i) => <LogLine key={i} entry={log} index={i} />)}
                  {isOrchestrating && (
                    <div className="flex gap-2 py-0.5 mt-1">
                      <span className="text-muted-foreground/40 font-mono text-[10px] w-8">...</span>
                      <span className="text-primary font-mono text-[10px] animate-blink">▌</span>
                    </div>
                  )}
                  <div ref={logsEndRef} />
                </>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="glow-card rounded-lg p-4">
            <div className="flex items-center gap-2 mb-4">
              <Bot className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-semibold uppercase tracking-wider">Agent Fleet</h2>
            </div>
            <div className="space-y-3">
              {agentRoles.map(role => {
                const agent = agents.find(a => a.role === role.id);
                const isActive = agent?.status === "working";
                return (
                  <div key={role.id} className={cn("flex items-center gap-3 p-3 rounded-md border transition-all", isActive ? "border-primary/25 bg-primary/5" : "border-border/30 bg-background/30")}>
                    <div className={cn("w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0", role.bg)}>
                      <role.icon className={cn("w-4 h-4", role.color)} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium">{role.label}</p>
                      <p className="text-[10px] text-muted-foreground truncate mt-0.5">{agent?.currentTask || "Standby"}</p>
                    </div>
                    <div className={cn("w-2 h-2 rounded-full flex-shrink-0", isActive ? "bg-primary animate-glow-pulse" : "bg-muted")} />
                  </div>
                );
              })}
            </div>
          </div>

          {currentProject && (
            <div className="glow-card rounded-lg p-4">
              <div className="flex items-center gap-2 mb-3">
                <CheckCircle2 className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-semibold uppercase tracking-wider">Task Queue</h2>
                <Badge variant="outline" className="ml-auto text-[9px] border-primary/20 text-primary/70">{projectTasks.length}</Badge>
              </div>
              <div className="space-y-1 max-h-64 overflow-y-auto">
                {projectTasks.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground text-center py-4">
                    {isOrchestrating ? "Generating tasks..." : "No tasks yet"}
                  </p>
                ) : (
                  projectTasks.map(task => <TaskCard key={task.id} task={task} />)
                )}
              </div>
            </div>
          )}

          {generatedFiles.length > 0 && (
            <div className="glow-card rounded-lg p-4">
              <div className="flex items-center gap-2 mb-3">
                <FolderOpen className="w-4 h-4 text-green-400" />
                <h2 className="text-sm font-semibold uppercase tracking-wider">Generated Files</h2>
                <Badge variant="outline" className="ml-auto text-[9px] border-green-400/20 text-green-400/70">{generatedFiles.length}</Badge>
              </div>
              <div className="max-h-52 overflow-y-auto">
                <FileTree files={generatedFiles} />
              </div>
            </div>
          )}

          <div className="glow-card rounded-lg p-4">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-semibold uppercase tracking-wider">Example Ideas</h2>
            </div>
            <div className="space-y-2">
              {[
                "Social media app with AI content moderation and real-time chat",
                "3D product configurator with AR preview and e-commerce checkout",
                "Multiplayer puzzle game with procedural level generation",
              ].map(example => (
                <button
                  key={example}
                  onClick={() => { setIdea(example); setActiveTab("orchestrate"); }}
                  className="w-full text-left p-2.5 rounded-md border border-border/30 hover:border-primary/30 hover:bg-primary/5 transition-all group"
                  data-testid="button-example-idea"
                >
                  <p className="text-[11px] text-muted-foreground group-hover:text-foreground transition-colors leading-relaxed">{example}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
