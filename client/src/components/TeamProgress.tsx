import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Brain,
  Code2,
  Box,
  Rocket,
  Activity,
  ShieldCheck,
  Bug,
  Package,
  CheckCircle2,
  Loader2,
  Clock,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface AgentStatus {
  role: string;
  label: string;
  status: "idle" | "working" | "done" | "error";
  progress: number;
  currentTask?: string;
}

interface TeamProgressProps {
  agents: AgentStatus[];
  buildMode?: "fast" | "precision";
}

const agentMeta: Record<string, { icon: typeof Brain; color: string; bg: string }> = {
  ceo: { icon: Brain, color: "text-yellow-400", bg: "bg-yellow-400" },
  frontend: { icon: Code2, color: "text-cyan-400", bg: "bg-cyan-400" },
  backend: { icon: Activity, color: "text-green-400", bg: "bg-green-400" },
  "3d-artist": { icon: Box, color: "text-purple-400", bg: "bg-purple-400" },
  devops: { icon: Rocket, color: "text-orange-400", bg: "bg-orange-400" },
  qa: { icon: Bug, color: "text-pink-400", bg: "bg-pink-400" },
  security: { icon: ShieldCheck, color: "text-red-400", bg: "bg-red-400" },
  asset: { icon: Package, color: "text-teal-400", bg: "bg-teal-400" },
};

export function TeamProgress({ agents, buildMode = "fast" }: TeamProgressProps) {
  const total = agents.length;
  const done = agents.filter(a => a.status === "done").length;
  const working = agents.filter(a => a.status === "working").length;
  const overallProgress = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <Card className="bg-white/[0.02] border-white/5 overflow-hidden" data-testid="team-progress">
      <div className="p-4 border-b border-white/5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">Agent Pipeline</h3>
            <Badge className={cn(
              "text-[9px] border-0",
              buildMode === "fast" ? "bg-cyan-500/20 text-cyan-400" : "bg-violet-500/20 text-violet-400"
            )}>
              {buildMode === "fast" ? "⚡ Fast" : "🎯 Precision"}
            </Badge>
          </div>
          <span className="text-xs text-muted-foreground">{done}/{total} complete</span>
        </div>
        <Progress value={overallProgress} className="h-1.5 bg-white/5" />
      </div>

      <div className="divide-y divide-white/5">
        {agents.map(agent => {
          const meta = agentMeta[agent.role] || { icon: Brain, color: "text-muted-foreground", bg: "bg-gray-400" };
          const Icon = meta.icon;
          const isWorking = agent.status === "working";
          const isDone = agent.status === "done";
          const isError = agent.status === "error";

          return (
            <div
              key={agent.role}
              className={cn(
                "flex items-center gap-3 px-4 py-2.5 transition-colors",
                isWorking && "bg-cyan-400/[0.03]",
                isError && "bg-red-400/[0.03]"
              )}
              data-testid={`agent-status-${agent.role}`}
            >
              <div className={cn(
                "w-7 h-7 rounded-md flex items-center justify-center",
                isDone ? "bg-green-400/10" : isWorking ? "bg-cyan-400/10" : isError ? "bg-red-400/10" : "bg-white/5"
              )}>
                <Icon className={cn("w-3.5 h-3.5", meta.color)} />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium">{agent.label}</span>
                  {isWorking && <Loader2 className="w-3 h-3 text-cyan-400 animate-spin" />}
                  {isDone && <CheckCircle2 className="w-3 h-3 text-green-400" />}
                  {isError && <span className="text-[9px] text-red-400">Error</span>}
                  {agent.status === "idle" && <Clock className="w-3 h-3 text-muted-foreground/50" />}
                </div>
                {agent.currentTask && (
                  <p className="text-[10px] text-muted-foreground truncate">{agent.currentTask}</p>
                )}
              </div>

              <div className="w-16">
                <Progress
                  value={agent.progress}
                  className="h-1 bg-white/5"
                />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
