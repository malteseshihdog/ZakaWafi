import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  Code2,
  Box,
  Rocket,
  Brain,
  Clock,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Trash2,
  ExternalLink,
  Play,
  Plus,
} from "lucide-react";
import type { Project } from "@shared/schema";
import { cn } from "@/lib/utils";
import { Link } from "wouter";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const typeConfig: Record<string, { label: string; icon: typeof Code2; color: string; bg: string }> = {
  webapp: { label: "Web App", icon: Code2, color: "text-cyan-400", bg: "bg-cyan-400/10" },
  mobile: { label: "Mobile", icon: Rocket, color: "text-purple-400", bg: "bg-purple-400/10" },
  game: { label: "3D Game", icon: Box, color: "text-yellow-400", bg: "bg-yellow-400/10" },
  fullstack: { label: "Full-Stack", icon: Brain, color: "text-green-400", bg: "bg-green-400/10" },
};

const statusConfig: Record<string, { label: string; color: string; icon: typeof CheckCircle2 }> = {
  initializing: { label: "Initializing", color: "text-yellow-400", icon: Loader2 },
  building: { label: "Building", color: "text-primary", icon: Loader2 },
  testing: { label: "Testing", color: "text-orange-400", icon: Activity },
  deployed: { label: "Live", color: "text-green-400", icon: CheckCircle2 },
  completed: { label: "Completed", color: "text-green-400", icon: CheckCircle2 },
  error: { label: "Error", color: "text-destructive", icon: AlertCircle },
  idle: { label: "Idle", color: "text-muted-foreground", icon: Clock },
};

function Activity(props: any) {
  return (
    <svg {...props} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
    </svg>
  );
}

function ProjectRow({ project }: { project: Project }) {
  const type = typeConfig[project.type] || typeConfig.webapp;
  const status = statusConfig[project.status] || statusConfig.idle;
  const StatusIcon = status.icon;
  const TypeIcon = type.icon;
  const qc = useQueryClient();
  const { toast } = useToast();

  const deleteMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("DELETE", `/api/projects/${project.id}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/projects"] });
      toast({ title: "Project deleted" });
    },
  });

  return (
    <div className="glow-card rounded-lg p-5 hover-elevate transition-all duration-300 group" data-testid={`card-project-${project.id}`}>
      <div className="flex items-start gap-4">
        <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0", type.bg)}>
          <TypeIcon className={cn("w-5 h-5", type.color)} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <h3 className="text-sm font-semibold">{project.name}</h3>
            <Badge variant="outline" className="text-[9px] border-border/50 text-muted-foreground h-4 px-1.5">
              {type.label}
            </Badge>
            <div className={cn("flex items-center gap-1 text-[10px] ml-auto", status.color)}>
              <StatusIcon className={cn("w-3 h-3", (project.status === "building" || project.status === "initializing") && "animate-spin")} />
              <span className="uppercase tracking-wider">{status.label}</span>
            </div>
          </div>

          <p className="text-xs text-muted-foreground line-clamp-2 mb-3 leading-relaxed">{project.description}</p>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px] text-muted-foreground">
              <span>Build Progress</span>
              <span className="font-mono text-primary">{project.progress}%</span>
            </div>
            <div className="h-1.5 bg-muted/40 rounded-full overflow-hidden">
              <div
                className={cn("h-full rounded-full transition-all duration-700", project.progress === 100 ? "bg-green-400" : "progress-shimmer")}
                style={{ width: `${project.progress}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 mt-4 pt-3 border-t border-border/20">
        <Link href={`/editor?project=${project.id}`}>
          <Button variant="ghost" size="sm" className="gap-1.5 text-xs text-muted-foreground" data-testid={`button-open-editor-${project.id}`}>
            <Code2 className="w-3 h-3" />
            Editor
          </Button>
        </Link>
        <Link href="/workspace">
          <Button variant="ghost" size="sm" className="gap-1.5 text-xs text-muted-foreground" data-testid={`button-open-workspace-${project.id}`}>
            <Box className="w-3 h-3" />
            3D View
          </Button>
        </Link>
        <Link href="/publishing">
          <Button variant="ghost" size="sm" className="gap-1.5 text-xs text-muted-foreground" data-testid={`button-publish-${project.id}`}>
            <Rocket className="w-3 h-3" />
            Publish
          </Button>
        </Link>
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto text-muted-foreground/40"
          onClick={() => deleteMutation.mutate()}
          disabled={deleteMutation.isPending}
          data-testid={`button-delete-${project.id}`}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  );
}

export default function Projects() {
  const { data: projects = [], isLoading } = useQuery<Project[]>({
    queryKey: ["/api/projects"],
  });

  const byStatus = {
    active: projects.filter((p) => !["deployed", "completed"].includes(p.status)),
    completed: projects.filter((p) => ["deployed", "completed"].includes(p.status)),
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight neon-cyan">Projects</h1>
          <p className="text-sm text-muted-foreground mt-1">
            All AI-generated projects managed by the factory
          </p>
        </div>
        <Link href="/orchestrator">
          <Button className="gap-2" data-testid="button-new-project-link">
            <Plus className="w-4 h-4" />
            New Project
          </Button>
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {[
          { label: "Total", value: projects.length, color: "text-foreground" },
          { label: "In Progress", value: byStatus.active.length, color: "text-primary" },
          { label: "Completed", value: byStatus.completed.length, color: "text-green-400" },
        ].map((stat) => (
          <div key={stat.label} className="glow-card rounded-lg p-4 text-center">
            <p className={cn("text-3xl font-bold font-mono", stat.color)}>{stat.value}</p>
            <p className="text-[11px] text-muted-foreground mt-1 uppercase tracking-wider">{stat.label}</p>
          </div>
        ))}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="glow-card rounded-lg p-5 animate-pulse">
              <div className="flex gap-4 mb-4">
                <div className="w-10 h-10 rounded-lg bg-muted/30" />
                <div className="flex-1">
                  <div className="h-4 bg-muted/30 rounded mb-2" />
                  <div className="h-2 bg-muted/20 rounded w-3/4" />
                </div>
              </div>
              <div className="h-1.5 bg-muted/20 rounded-full" />
            </div>
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="glow-card rounded-lg p-16 text-center">
          <Brain className="w-16 h-16 text-primary/10 mx-auto mb-4" />
          <h3 className="text-sm font-semibold mb-2">No projects yet</h3>
          <p className="text-xs text-muted-foreground mb-6">
            Use the Orchestrator to describe an idea and the AI will build it automatically
          </p>
          <Link href="/orchestrator">
            <Button className="gap-2">
              <Play className="w-4 h-4" />
              Launch Orchestrator
            </Button>
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {byStatus.active.length > 0 && (
            <div>
              <h2 className="text-xs uppercase tracking-widest text-muted-foreground mb-3">In Progress</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {byStatus.active.map((p) => <ProjectRow key={p.id} project={p} />)}
              </div>
            </div>
          )}
          {byStatus.completed.length > 0 && (
            <div>
              <h2 className="text-xs uppercase tracking-widest text-muted-foreground mb-3">Completed</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {byStatus.completed.map((p) => <ProjectRow key={p.id} project={p} />)}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
