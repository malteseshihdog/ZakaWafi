import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Github,
  Brain,
  Database,
  Smartphone,
  Box,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ExternalLink,
  Key,
  Plus,
  Trash2,
  Loader2,
  Shield,
  Zap,
  RefreshCw,
  Copy,
} from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import type { Project } from "@shared/schema";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { SiGoogleplay, SiSpline, SiSupabase } from "react-icons/si";

interface IntegrationStatus {
  github: { configured: boolean; user: string | null };
  gemini: { configured: boolean };
  supabase: { configured: boolean; projectRef: string | null };
  fastlane: { configured: boolean };
}

interface ProjectApiKey {
  id: string;
  projectId: string;
  keyName: string;
  keyMasked: string;
  service: string;
}

const integrationCards = [
  {
    id: "github",
    name: "GitHub",
    icon: Github,
    color: "text-white",
    bg: "bg-gray-800",
    border: "border-gray-600/30",
    description: "Store project code in private GitHub repositories. Auto-push generated code with commit history.",
    docs: "https://docs.github.com/en/rest",
    statusKey: "github" as const,
  },
  {
    id: "gemini",
    name: "Gemini 2.5 Pro",
    icon: Brain,
    color: "text-blue-400",
    bg: "bg-blue-500/10",
    border: "border-blue-500/25",
    description: "Powers the CEO Agent's reasoning engine. Decomposes complex ideas and generates production-quality code.",
    docs: "https://ai.google.dev/gemini-api",
    statusKey: "gemini" as const,
  },
  {
    id: "supabase",
    name: "Supabase",
    icon: SiSupabase as any,
    color: "text-green-400",
    bg: "bg-green-500/10",
    border: "border-green-500/25",
    description: "Secure PostgreSQL database for user data and project storage. Provides row-level security and encrypted key vault.",
    docs: "https://supabase.com/docs",
    statusKey: "supabase" as const,
  },
  {
    id: "fastlane",
    name: "Fastlane CI/CD",
    icon: Smartphone,
    color: "text-orange-400",
    bg: "bg-orange-500/10",
    border: "border-orange-500/25",
    description: "Automated App Store and Google Play submissions. Manages code signing, screenshots, and review submissions.",
    docs: "https://docs.fastlane.tools",
    statusKey: "fastlane" as const,
  },
  {
    id: "spline",
    name: "Spline 3D",
    icon: Box,
    color: "text-purple-400",
    bg: "bg-purple-500/10",
    border: "border-purple-500/25",
    description: "High-end 3D design tool for engineering visualizations. Renders interactive 3D assets in the browser.",
    docs: "https://spline.design",
    statusKey: null as any,
    alwaysActive: true,
  },
];

function IntegrationCard({ integration, status }: {
  integration: typeof integrationCards[0];
  status: boolean;
}) {
  const Icon = integration.icon;
  const isActive = integration.alwaysActive || status;

  return (
    <div className={cn("glow-card rounded-lg p-5 border transition-all", integration.border, isActive ? "border-opacity-60" : "border-opacity-20")}>
      <div className="flex items-start gap-4 mb-4">
        <div className={cn("w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0", integration.bg)}>
          <Icon className={cn("w-6 h-6", integration.color)} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h3 className="text-sm font-semibold">{integration.name}</h3>
            <Badge
              variant="outline"
              className={cn(
                "text-[9px] h-4 px-1.5 border-current/20",
                isActive ? "text-green-400 border-green-400/30 bg-green-400/5" : "text-muted-foreground"
              )}
            >
              {isActive ? (
                <><CheckCircle2 className="w-2.5 h-2.5 mr-1" />Active</>
              ) : (
                <><XCircle className="w-2.5 h-2.5 mr-1" />Not Connected</>
              )}
            </Badge>
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            {integration.description}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant={isActive ? "outline" : "default"}
          size="sm"
          className={cn("gap-1.5 text-xs flex-1", isActive ? "border-green-400/20 text-green-400" : "")}
          asChild={isActive}
          data-testid={`button-integration-${integration.id}`}
        >
          {isActive ? (
            <a href={integration.docs} target="_blank" rel="noopener noreferrer">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Connected
            </a>
          ) : (
            <span>
              <Plus className="w-3.5 h-3.5" />
              Connect
            </span>
          )}
        </Button>
        <Button variant="ghost" size="icon" className="w-8 h-8 text-muted-foreground" asChild>
          <a href={integration.docs} target="_blank" rel="noopener noreferrer" data-testid={`button-docs-${integration.id}`}>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </Button>
      </div>
    </div>
  );
}

function ProjectApiKeysPanel({ projectId }: { projectId: string }) {
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyValue, setNewKeyValue] = useState("");
  const [newKeyService, setNewKeyService] = useState("github");
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: keys = [], isLoading } = useQuery<ProjectApiKey[]>({
    queryKey: ["/api/projects", projectId, "api-keys"],
  });

  const addKeyMutation = useMutation({
    mutationFn: async (data: { keyName: string; keyValue: string; service: string }) => {
      const res = await apiRequest("POST", `/api/projects/${projectId}/api-keys`, data);
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/projects", projectId, "api-keys"] });
      setNewKeyName("");
      setNewKeyValue("");
      toast({ title: "API key saved securely" });
    },
    onError: () => toast({ title: "Failed to save key", variant: "destructive" }),
  });

  const deleteKeyMutation = useMutation({
    mutationFn: async (keyId: string) => {
      await apiRequest("DELETE", `/api/projects/${projectId}/api-keys/${keyId}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/projects", projectId, "api-keys"] }),
  });

  const services = [
    { value: "github", label: "GitHub" },
    { value: "gemini", label: "Gemini AI" },
    { value: "supabase", label: "Supabase" },
    { value: "google-play", label: "Google Play" },
    { value: "apple", label: "Apple Dev" },
    { value: "stripe", label: "Stripe" },
    { value: "custom", label: "Custom" },
  ];

  return (
    <div className="space-y-4">
      <div className="glow-card rounded-lg p-4">
        <div className="flex items-center gap-2 mb-4">
          <Key className="w-4 h-4 text-yellow-400" />
          <h3 className="text-sm font-semibold uppercase tracking-wider">Add API Key</h3>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] text-muted-foreground uppercase tracking-wider block mb-1.5">Service</label>
              <Select value={newKeyService} onValueChange={setNewKeyService}>
                <SelectTrigger data-testid="select-key-service" className="h-8 text-xs bg-background/50">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {services.map(s => <SelectItem key={s.value} value={s.value} className="text-xs">{s.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[10px] text-muted-foreground uppercase tracking-wider block mb-1.5">Key Name</label>
              <Input
                data-testid="input-key-name"
                value={newKeyName}
                onChange={e => setNewKeyName(e.target.value)}
                placeholder="e.g. GITHUB_TOKEN"
                className="h-8 text-xs font-mono bg-background/50"
              />
            </div>
          </div>
          <div>
            <label className="text-[10px] text-muted-foreground uppercase tracking-wider block mb-1.5">Key Value</label>
            <div className="flex gap-2">
              <Input
                data-testid="input-key-value"
                value={newKeyValue}
                onChange={e => setNewKeyValue(e.target.value)}
                type="password"
                placeholder="Paste your API key..."
                className="h-8 text-xs font-mono bg-background/50 flex-1"
              />
              <Button
                size="sm"
                className="h-8 gap-1.5 text-xs px-3"
                onClick={() => {
                  if (!newKeyName || !newKeyValue) return;
                  addKeyMutation.mutate({ keyName: newKeyName, keyValue: newKeyValue, service: newKeyService });
                }}
                disabled={addKeyMutation.isPending || !newKeyName || !newKeyValue}
                data-testid="button-add-key"
              >
                {addKeyMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Shield className="w-3 h-3" />}
                Secure
              </Button>
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground">
            Keys are encrypted and stored per-project. Values are masked after saving.
          </p>
        </div>
      </div>

      <div className="glow-card rounded-lg">
        <div className="flex items-center gap-2 px-4 py-3 border-b border-border/30">
          <Key className="w-3.5 h-3.5 text-primary" />
          <span className="text-xs font-semibold uppercase tracking-wider">Saved Keys</span>
          <Badge variant="outline" className="ml-auto text-[10px] border-primary/20 text-primary/70">
            {keys.length}
          </Badge>
        </div>

        {isLoading ? (
          <div className="p-4 space-y-2">
            {[1, 2, 3].map(i => <div key={i} className="h-10 bg-muted/20 rounded animate-pulse" />)}
          </div>
        ) : keys.length === 0 ? (
          <div className="py-8 text-center">
            <Key className="w-8 h-8 text-muted-foreground/10 mx-auto mb-2" />
            <p className="text-xs text-muted-foreground">No keys stored yet</p>
          </div>
        ) : (
          <div className="divide-y divide-border/20">
            {keys.map(key => (
              <div key={key.id} className="flex items-center gap-3 px-4 py-3" data-testid={`row-key-${key.id}`}>
                <div className="w-2 h-2 rounded-full bg-green-400/60 flex-shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-semibold">{key.keyName}</span>
                    <Badge variant="outline" className="text-[9px] h-3.5 px-1 border-border/40 text-muted-foreground">
                      {key.service}
                    </Badge>
                  </div>
                  <p className="text-[10px] font-mono text-muted-foreground mt-0.5">{key.keyMasked}</p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="w-6 h-6 text-muted-foreground/40"
                  onClick={() => deleteKeyMutation.mutate(key.id)}
                  data-testid={`button-delete-key-${key.id}`}
                >
                  <Trash2 className="w-3 h-3" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Integrations() {
  const [selectedProject, setSelectedProject] = useState<string>("");

  const { data: projects = [] } = useQuery<Project[]>({ queryKey: ["/api/projects"] });
  const { data: status, isLoading: loadingStatus } = useQuery<IntegrationStatus>({
    queryKey: ["/api/integrations/status"],
    refetchInterval: 30000,
  });

  const getStatus = (key: string | null): boolean => {
    if (!key || !status) return false;
    const s = status[key as keyof IntegrationStatus];
    if (!s) return false;
    return 'configured' in s ? (s as any).configured : false;
  };

  const { data: githubRepos = [], isLoading: loadingRepos } = useQuery<any[]>({
    queryKey: ["/api/github/repos"],
    enabled: status?.github?.configured,
  });

  const { toast } = useToast();
  const qc = useQueryClient();

  const pushToGithubMutation = useMutation({
    mutationFn: async (data: { projectId: string; repoName: string }) => {
      const res = await apiRequest("POST", "/api/github/push", data);
      return res.json();
    },
    onSuccess: (result) => {
      toast({ title: "Pushed to GitHub", description: `Commit: ${result.sha?.substring(0, 7)}` });
    },
    onError: () => toast({ title: "Push failed", variant: "destructive" }),
  });

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight neon-cyan">Integrations</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Connect ZakaWafi to external services — GitHub, Gemini AI, Supabase, and Fastlane CI/CD
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "GitHub", connected: getStatus("github"), color: "text-white" },
          { label: "Gemini AI", connected: getStatus("gemini"), color: "text-blue-400" },
          { label: "Supabase", connected: getStatus("supabase"), color: "text-green-400" },
          { label: "Fastlane", connected: getStatus("fastlane"), color: "text-orange-400" },
        ].map(s => (
          <div key={s.label} className="glow-card rounded-lg p-3 text-center">
            <div className={cn("w-2 h-2 rounded-full mx-auto mb-2", s.connected ? "bg-green-400 animate-glow-pulse" : "bg-muted")} />
            <p className={cn("text-xs font-semibold", s.connected ? s.color : "text-muted-foreground")}>{s.label}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">{s.connected ? "Connected" : "Not set up"}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {integrationCards.map(card => (
          <IntegrationCard
            key={card.id}
            integration={card}
            status={getStatus(card.statusKey)}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Key className="w-4 h-4 text-yellow-400" />
            <h2 className="text-sm font-semibold uppercase tracking-wider">Per-Project API Keys</h2>
          </div>

          <div className="glow-card rounded-lg p-4 mb-4">
            <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-2">Select Project</label>
            <Select value={selectedProject} onValueChange={setSelectedProject}>
              <SelectTrigger data-testid="select-project-keys" className="bg-background/50 border-border/60">
                <SelectValue placeholder="Choose a project..." />
              </SelectTrigger>
              <SelectContent>
                {projects.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {selectedProject ? (
            <ProjectApiKeysPanel projectId={selectedProject} />
          ) : (
            <div className="glow-card rounded-lg p-12 text-center">
              <Key className="w-10 h-10 text-muted-foreground/10 mx-auto mb-3" />
              <p className="text-xs text-muted-foreground">Select a project to manage its API keys</p>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Github className="w-4 h-4 text-white" />
            <h2 className="text-sm font-semibold uppercase tracking-wider">GitHub Repositories</h2>
          </div>

          {!status?.github?.configured ? (
            <div className="glow-card rounded-lg p-12 text-center">
              <Github className="w-10 h-10 text-muted-foreground/10 mx-auto mb-3" />
              <p className="text-sm text-muted-foreground mb-2">GitHub not connected</p>
              <p className="text-xs text-muted-foreground">Connect GitHub to push generated code to repositories</p>
            </div>
          ) : loadingRepos ? (
            <div className="glow-card rounded-lg p-6 space-y-3">
              {[1,2,3].map(i => <div key={i} className="h-12 bg-muted/20 rounded animate-pulse" />)}
            </div>
          ) : (
            <div className="glow-card rounded-lg divide-y divide-border/20">
              {githubRepos.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-xs text-muted-foreground">No repositories found</p>
                </div>
              ) : (
                githubRepos.slice(0, 8).map(repo => (
                  <div key={repo.name} className="flex items-center gap-3 px-4 py-3" data-testid={`row-repo-${repo.name}`}>
                    <Github className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium truncate">{repo.name}</p>
                      <p className="text-[10px] text-muted-foreground">{repo.private ? "Private" : "Public"} · {repo.defaultBranch}</p>
                    </div>
                    <Button variant="ghost" size="icon" className="w-6 h-6" asChild>
                      <a href={repo.url} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </Button>
                  </div>
                ))
              )}
            </div>
          )}

          {status?.github?.configured && selectedProject && (
            <Button
              className="w-full gap-2"
              variant="outline"
              onClick={() => pushToGithubMutation.mutate({ projectId: selectedProject, repoName: "zakawafi-project" })}
              disabled={pushToGithubMutation.isPending}
              data-testid="button-push-github"
            >
              {pushToGithubMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Github className="w-4 h-4" />}
              Push to GitHub
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
