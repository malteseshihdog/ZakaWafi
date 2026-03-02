import { useQuery } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Clock,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Brain,
  Code2,
  Box,
  Rocket,
  Activity,
  ShieldCheck,
  Bug,
  Package,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { TaskHistory } from "@shared/schema";

const agentIcons: Record<string, typeof Brain> = {
  ceo: Brain,
  frontend: Code2,
  backend: Activity,
  "3d-artist": Box,
  devops: Rocket,
  qa: Bug,
  security: ShieldCheck,
  asset: Package,
};

const agentColors: Record<string, string> = {
  ceo: "text-yellow-400",
  frontend: "text-cyan-400",
  backend: "text-green-400",
  "3d-artist": "text-purple-400",
  devops: "text-orange-400",
  qa: "text-pink-400",
  security: "text-red-400",
  asset: "text-teal-400",
};

const statusIcons: Record<string, typeof CheckCircle2> = {
  pending: Clock,
  running: Loader2,
  completed: CheckCircle2,
  failed: AlertCircle,
};

interface TaskTimelineProps {
  projectId?: string;
  limit?: number;
}

export function TaskTimeline({ projectId, limit = 10 }: TaskTimelineProps) {
  const { data: tasks = [], isLoading } = useQuery<TaskHistory[]>({
    queryKey: ["/api/task-history", projectId],
  });

  const displayTasks = tasks.slice(0, limit);

  if (isLoading) {
    return (
      <Card className="p-4 bg-white/[0.02] border-white/5">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-3 h-3 animate-spin" /> Loading pipeline…
        </div>
      </Card>
    );
  }

  if (displayTasks.length === 0) {
    return (
      <Card className="p-5 bg-white/[0.02] border-white/5 text-center">
        <Sparkles className="w-8 h-8 mx-auto text-muted-foreground/30 mb-2" />
        <p className="text-xs text-muted-foreground">No tasks yet — start a build to see the pipeline</p>
      </Card>
    );
  }

  return (
    <div className="space-y-1" data-testid="task-timeline">
      {displayTasks.map((task, i) => {
        const AgentIcon = agentIcons[task.agentRole] || Brain;
        const agentColor = agentColors[task.agentRole] || "text-muted-foreground";
        const StatusIcon = statusIcons[task.status] || Clock;
        const isActive = task.status === "running";
        const isDone = task.status === "completed";
        const isFailed = task.status === "failed";

        return (
          <div
            key={task.id}
            className={cn(
              "flex items-start gap-3 p-3 rounded-lg transition-colors relative",
              isActive && "bg-cyan-400/5 border border-cyan-400/20",
              isDone && "bg-white/[0.02]",
              isFailed && "bg-red-500/5 border border-red-500/20",
              !isActive && !isFailed && "hover:bg-white/[0.03]"
            )}
            data-testid={`task-item-${task.id}`}
          >
            {i < displayTasks.length - 1 && (
              <div className="absolute left-[27px] top-[42px] w-px h-[calc(100%-20px)] bg-white/5" />
            )}
            <div className={cn(
              "w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0",
              isActive ? "bg-cyan-400/20" : isDone ? "bg-green-400/10" : isFailed ? "bg-red-500/10" : "bg-white/5"
            )}>
              <AgentIcon className={cn("w-4 h-4", agentColor)} />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-xs font-medium truncate">{task.title}</p>
                <StatusIcon className={cn(
                  "w-3 h-3 flex-shrink-0",
                  isActive && "text-cyan-400 animate-spin",
                  isDone && "text-green-400",
                  isFailed && "text-red-400",
                  !isActive && !isDone && !isFailed && "text-muted-foreground"
                )} />
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <Badge variant="outline" className="text-[9px] border-white/10 px-1.5 py-0">
                  {task.taskCode}
                </Badge>
                {task.model && (
                  <span className="text-[9px] text-muted-foreground">{task.model}</span>
                )}
                {task.tokensUsed && task.tokensUsed > 0 && (
                  <span className="text-[9px] text-muted-foreground">{task.tokensUsed.toLocaleString()} tok</span>
                )}
              </div>
              {task.detail && (
                <p className="text-[10px] text-muted-foreground mt-1 line-clamp-2">{task.detail}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
