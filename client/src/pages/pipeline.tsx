import { useState, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import {
  CheckCircle2, Loader2, Clock, Search, AlertCircle,
  Play, Pause, SkipForward, RotateCcw, Send,
  ChevronRight, Eye, Wrench, Sparkles, Shield,
  Brain, Code2, Box, Rocket, Activity, Bug,
  ShieldCheck, Package, ArrowRight, ThumbsUp, ThumbsDown,
  Zap, Target, ListChecks, Timer,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

type TaskStatus = "pending" | "running" | "evaluating" | "approved" | "rejected" | "done";

interface PipelineTask {
  id: string;
  title: string;
  description: string;
  agent: string;
  status: TaskStatus;
  progress: number;
  evaluationNotes?: string;
  duration?: number;
}

const agentMeta: Record<string, { icon: typeof Brain; color: string }> = {
  ceo: { icon: Brain, color: "text-yellow-400" },
  frontend: { icon: Code2, color: "text-cyan-400" },
  backend: { icon: Activity, color: "text-green-400" },
  "3d-artist": { icon: Box, color: "text-purple-400" },
  devops: { icon: Rocket, color: "text-orange-400" },
  qa: { icon: Bug, color: "text-pink-400" },
  security: { icon: ShieldCheck, color: "text-red-400" },
  asset: { icon: Package, color: "text-teal-400" },
};

const statusConfig: Record<TaskStatus, { label: string; color: string; bg: string; icon: typeof CheckCircle2 }> = {
  pending: { label: "Up Next", color: "text-muted-foreground", bg: "bg-white/5", icon: Clock },
  running: { label: "Building", color: "text-cyan-400", bg: "bg-cyan-400/10", icon: Loader2 },
  evaluating: { label: "Evaluating", color: "text-amber-400", bg: "bg-amber-400/10", icon: Search },
  approved: { label: "Approved", color: "text-green-400", bg: "bg-green-400/10", icon: ThumbsUp },
  rejected: { label: "Rejected", color: "text-red-400", bg: "bg-red-400/10", icon: ThumbsDown },
  done: { label: "Done", color: "text-green-400", bg: "bg-green-400/10", icon: CheckCircle2 },
};

function generateTaskCode() {
  return `ASP-${Math.random().toString(36).slice(2, 8)}`;
}

function decomposeTasks(prompt: string): PipelineTask[] {
  const tasks: PipelineTask[] = [
    { id: generateTaskCode(), title: "Requirements Analysis", description: "CEO Agent decomposes the prompt into architecture plan", agent: "ceo", status: "pending", progress: 0 },
    { id: generateTaskCode(), title: "UI/UX Design System", description: "Create component library, color palette, typography with Tailwind + Shadcn", agent: "frontend", status: "pending", progress: 0 },
    { id: generateTaskCode(), title: "API & Database Layer", description: "Build REST API endpoints, database schema, business logic", agent: "backend", status: "pending", progress: 0 },
    { id: generateTaskCode(), title: "Frontend Implementation", description: "Build all pages, forms, routing, and state management", agent: "frontend", status: "pending", progress: 0 },
    { id: generateTaskCode(), title: "Security Audit", description: "Scan for vulnerabilities, encryption review, auth hardening", agent: "security", status: "pending", progress: 0 },
    { id: generateTaskCode(), title: "QA Testing Suite", description: "Run E2E tests, integration tests, edge case validation", agent: "qa", status: "pending", progress: 0 },
    { id: generateTaskCode(), title: "Asset Generation", description: "Generate icons, images, 3D models, and media assets", agent: "asset", status: "pending", progress: 0 },
    { id: generateTaskCode(), title: "CI/CD & Deployment", description: "Docker setup, GitHub Actions, production deployment config", agent: "devops", status: "pending", progress: 0 },
  ];
  if (prompt.toLowerCase().includes("3d") || prompt.toLowerCase().includes("game")) {
    tasks.splice(4, 0, { id: generateTaskCode(), title: "3D World & Physics", description: "Three.js scene, Cannon.js physics, GLSL shaders, model loading", agent: "3d-artist", status: "pending", progress: 0 });
  }
  return tasks;
}

export default function PipelinePage() {
  const [prompt, setPrompt] = useState("");
  const [tasks, setTasks] = useState<PipelineTask[]>([]);
  const [mode, setMode] = useState<"fast" | "precision">("precision");
  const [isRunning, setIsRunning] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(-1);
  const { toast } = useToast();

  const startPipeline = useCallback(() => {
    if (!prompt.trim()) return;
    const newTasks = decomposeTasks(prompt);
    setTasks(newTasks);
    setIsRunning(true);
    setCurrentIdx(0);
    newTasks[0].status = "running";
    newTasks[0].progress = 0;
    setTasks([...newTasks]);

    const simulate = (idx: number) => {
      if (idx >= newTasks.length) {
        setIsRunning(false);
        toast({ title: "Pipeline Complete", description: "All tasks finished successfully" });
        return;
      }
      newTasks[idx].status = "running";
      setTasks([...newTasks]);
      setCurrentIdx(idx);

      let progress = 0;
      const interval = setInterval(() => {
        progress += Math.random() * 15 + 5;
        if (progress >= 100) {
          progress = 100;
          clearInterval(interval);
          newTasks[idx].progress = 100;
          newTasks[idx].duration = Math.floor(Math.random() * 8000) + 2000;

          if (mode === "precision") {
            newTasks[idx].status = "evaluating";
            newTasks[idx].evaluationNotes = "Checking code quality, theme compliance, and error-free build...";
            setTasks([...newTasks]);
          } else {
            newTasks[idx].status = "done";
            setTasks([...newTasks]);
            setTimeout(() => simulate(idx + 1), 300);
          }
        } else {
          newTasks[idx].progress = Math.min(progress, 99);
          setTasks([...newTasks]);
        }
      }, 400);
    };
    simulate(0);
  }, [prompt, mode, toast]);

  const approveTask = useCallback((idx: number) => {
    const updated = [...tasks];
    updated[idx].status = "done";
    setTasks(updated);

    apiRequest("POST", "/api/task-history", {
      agentRole: updated[idx].agent,
      taskCode: updated[idx].id,
      title: updated[idx].title,
      status: "completed",
      detail: updated[idx].description,
    });

    const nextIdx = idx + 1;
    if (nextIdx < updated.length) {
      setTimeout(() => {
        updated[nextIdx].status = "running";
        setTasks([...updated]);
        setCurrentIdx(nextIdx);

        let progress = 0;
        const interval = setInterval(() => {
          progress += Math.random() * 15 + 5;
          if (progress >= 100) {
            progress = 100;
            clearInterval(interval);
            updated[nextIdx].progress = 100;
            updated[nextIdx].duration = Math.floor(Math.random() * 8000) + 2000;
            if (mode === "precision") {
              updated[nextIdx].status = "evaluating";
              updated[nextIdx].evaluationNotes = "Checking code quality, theme compliance, and error-free build...";
            } else {
              updated[nextIdx].status = "done";
            }
            setTasks([...updated]);
          } else {
            updated[nextIdx].progress = Math.min(progress, 99);
            setTasks([...updated]);
          }
        }, 400);
      }, 300);
    } else {
      setIsRunning(false);
      toast({ title: "Pipeline Complete", description: "All tasks approved and finished" });
    }
  }, [tasks, mode, toast]);

  const rejectTask = useCallback((idx: number) => {
    const updated = [...tasks];
    updated[idx].status = "running";
    updated[idx].progress = 20;
    updated[idx].evaluationNotes = undefined;
    setTasks(updated);
    toast({ title: "Task Rejected", description: `${updated[idx].title} — sent back for rework` });

    let progress = 20;
    const interval = setInterval(() => {
      progress += Math.random() * 15 + 5;
      if (progress >= 100) {
        clearInterval(interval);
        updated[idx].progress = 100;
        updated[idx].status = "evaluating";
        updated[idx].evaluationNotes = "Re-evaluating after rework...";
        setTasks([...updated]);
      } else {
        updated[idx].progress = Math.min(progress, 99);
        setTasks([...updated]);
      }
    }, 400);
  }, [tasks, toast]);

  const doneCount = tasks.filter(t => t.status === "done").length;
  const overallProgress = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight neon-cyan" data-testid="text-pipeline-title">Autonomous Sequential Pipeline</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Task Road Map → Build & Wait → Auto-Evaluation → Manual Override
        </p>
      </div>

      {tasks.length === 0 ? (
        <Card className="p-8 bg-white/[0.02] border-white/5">
          <div className="max-w-lg mx-auto space-y-4">
            <div className="flex items-center gap-2 mb-4">
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant={mode === "fast" ? "default" : "outline"}
                  onClick={() => setMode("fast")}
                  className={cn("text-xs", mode === "fast" && "bg-cyan-500 hover:bg-cyan-600 text-black")}
                  data-testid="pipeline-mode-fast"
                >
                  <Zap className="w-3 h-3 mr-1" /> Fast Build
                </Button>
                <Button
                  size="sm"
                  variant={mode === "precision" ? "default" : "outline"}
                  onClick={() => setMode("precision")}
                  className={cn("text-xs", mode === "precision" && "bg-violet-500 hover:bg-violet-600 text-white")}
                  data-testid="pipeline-mode-precision"
                >
                  <Target className="w-3 h-3 mr-1" /> Precision Mode
                </Button>
              </div>
            </div>
            <Textarea
              placeholder="Describe the app you want to build... e.g., 'Build an encrypted VPN platform with admin dashboard and user management'"
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              className="min-h-[100px] bg-white/[0.03] border-white/10 resize-none"
              data-testid="input-pipeline-prompt"
            />
            <Button
              onClick={startPipeline}
              disabled={!prompt.trim()}
              className="w-full bg-gradient-to-r from-cyan-500 to-violet-500 hover:from-cyan-600 hover:to-violet-600 text-white"
              data-testid="button-start-pipeline"
            >
              <ListChecks className="w-4 h-4 mr-2" /> Generate Task Road Map
            </Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          <Card className="p-4 bg-white/[0.02] border-white/5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-3">
                <Badge className={cn("text-[10px] border-0", mode === "fast" ? "bg-cyan-500/20 text-cyan-400" : "bg-violet-500/20 text-violet-400")}>
                  {mode === "fast" ? "⚡ Fast Build" : "🎯 Precision Mode"}
                </Badge>
                <span className="text-xs text-muted-foreground">{doneCount}/{tasks.length} tasks complete</span>
              </div>
              <div className="flex items-center gap-2">
                {isRunning && <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />}
                <span className="text-sm font-mono text-cyan-400">{overallProgress}%</span>
              </div>
            </div>
            <Progress value={overallProgress} className="h-2 bg-white/5" />
          </Card>

          <div className="space-y-2" data-testid="pipeline-tasks">
            {tasks.map((task, idx) => {
              const agent = agentMeta[task.agent] || agentMeta.ceo;
              const AgentIcon = agent.icon;
              const stCfg = statusConfig[task.status];
              const StIcon = stCfg.icon;
              const isEvaluating = task.status === "evaluating";

              return (
                <Card
                  key={task.id}
                  className={cn(
                    "p-4 border transition-all",
                    task.status === "running" && "border-cyan-400/30 bg-cyan-400/[0.03]",
                    isEvaluating && "border-amber-400/30 bg-amber-400/[0.03]",
                    task.status === "done" && "border-green-400/20 bg-green-400/[0.02]",
                    task.status === "rejected" && "border-red-400/30 bg-red-400/[0.03]",
                    task.status === "pending" && "border-white/5 bg-white/[0.01] opacity-60",
                  )}
                  data-testid={`pipeline-task-${task.id}`}
                >
                  <div className="flex items-start gap-3">
                    <div className={cn("w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0", stCfg.bg)}>
                      <AgentIcon className={cn("w-4 h-4", agent.color)} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <Badge variant="outline" className="text-[9px] border-white/10 px-1.5 py-0 font-mono">{task.id}</Badge>
                        <span className="text-xs font-medium">{task.title}</span>
                        <div className="ml-auto flex items-center gap-1.5">
                          <StIcon className={cn("w-3.5 h-3.5", stCfg.color, task.status === "running" && "animate-spin")} />
                          <span className={cn("text-[10px] font-medium", stCfg.color)}>{stCfg.label}</span>
                        </div>
                      </div>
                      <p className="text-[10px] text-muted-foreground">{task.description}</p>

                      {(task.status === "running" || isEvaluating) && (
                        <div className="mt-2">
                          <Progress value={task.progress} className="h-1 bg-white/5" />
                        </div>
                      )}

                      {task.duration && task.status === "done" && (
                        <div className="flex items-center gap-1 mt-1.5">
                          <Timer className="w-3 h-3 text-muted-foreground/50" />
                          <span className="text-[9px] text-muted-foreground">{(task.duration / 1000).toFixed(1)}s</span>
                        </div>
                      )}

                      {isEvaluating && (
                        <div className="mt-3 p-3 rounded-lg bg-amber-400/5 border border-amber-400/15">
                          <p className="text-[10px] text-amber-400 mb-2 flex items-center gap-1">
                            <Eye className="w-3 h-3" /> {task.evaluationNotes}
                          </p>
                          <div className="flex gap-2">
                            <Button size="sm" className="h-7 text-xs bg-green-500 hover:bg-green-600 text-white gap-1" onClick={() => approveTask(idx)} data-testid={`approve-${task.id}`}>
                              <ThumbsUp className="w-3 h-3" /> Approve
                            </Button>
                            <Button size="sm" variant="outline" className="h-7 text-xs border-amber-400/30 text-amber-400 hover:bg-amber-400/10 gap-1" onClick={() => rejectTask(idx)} data-testid={`reject-${task.id}`}>
                              <Wrench className="w-3 h-3" /> Rework
                            </Button>
                            <Button size="sm" variant="outline" className="h-7 text-xs border-red-400/30 text-red-400 hover:bg-red-400/10 gap-1" onClick={() => rejectTask(idx)}>
                              <ThumbsDown className="w-3 h-3" /> Reject
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>

          {!isRunning && doneCount === tasks.length && tasks.length > 0 && (
            <Card className="p-6 bg-gradient-to-r from-green-500/5 to-cyan-500/5 border-green-400/20 text-center">
              <CheckCircle2 className="w-10 h-10 text-green-400 mx-auto mb-3" />
              <h3 className="text-sm font-semibold mb-1">Pipeline Complete</h3>
              <p className="text-xs text-muted-foreground mb-4">All {tasks.length} tasks approved and built successfully</p>
              <div className="flex gap-2 justify-center">
                <Link href="/publishing">
                  <Button size="sm" className="gap-1.5 bg-green-500 hover:bg-green-600 text-white" data-testid="button-generate-apk">
                    <Rocket className="w-3 h-3" /> Generate APK
                  </Button>
                </Link>
                <Button size="sm" variant="outline" onClick={() => { setTasks([]); setPrompt(""); }} data-testid="button-new-pipeline">
                  <RotateCcw className="w-3 h-3 mr-1" /> New Pipeline
                </Button>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
