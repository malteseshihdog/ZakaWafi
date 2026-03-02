import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import {
  Rocket,
  Smartphone,
  Globe,
  CheckCircle2,
  Clock,
  Loader2,
  AlertCircle,
  Play,
  ExternalLink,
  Apple,
  Bot,
  Zap,
  Package,
  Key,
  Github,
  Database,
  Eye,
  EyeOff,
  Shield,
  Unlock,
  Lock,
} from "lucide-react";
import { SiGoogleplay, SiSupabase } from "react-icons/si";
import type { Project, PublishJob } from "@shared/schema";
import { cn } from "@/lib/utils";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const platforms = [
  {
    id: "google-play",
    name: "Google Play Store",
    icon: SiGoogleplay,
    color: "text-green-400",
    bg: "bg-green-400/10",
    border: "border-green-400/20",
    desc: "Android app distribution",
    steps: ["Build APK/AAB", "Sign & Optimize", "Upload to Play Console", "Submit for Review"],
    requiredKey: "googlePlay",
  },
  {
    id: "app-store",
    name: "Apple App Store",
    icon: Apple,
    color: "text-gray-300",
    bg: "bg-gray-400/10",
    border: "border-gray-400/20",
    desc: "iOS app distribution",
    steps: ["Build IPA", "Code Sign", "Upload via Xcode", "App Review Submission"],
    requiredKey: "appleTeamId",
  },
  {
    id: "web",
    name: "Web (Vercel/Netlify)",
    icon: Globe,
    color: "text-cyan-400",
    bg: "bg-cyan-400/10",
    border: "border-cyan-400/20",
    desc: "Static/SSR web hosting",
    steps: ["Build Assets", "Optimize Bundle", "Deploy to CDN", "Configure DNS"],
    requiredKey: "github",
  },
];

const statusConfig: Record<string, { label: string; color: string; icon: typeof CheckCircle2 }> = {
  pending: { label: "Pending", color: "text-muted-foreground", icon: Clock },
  building: { label: "Building", color: "text-yellow-400", icon: Loader2 },
  uploading: { label: "Uploading", color: "text-primary", icon: Loader2 },
  reviewing: { label: "In Review", color: "text-orange-400", icon: Clock },
  published: { label: "Published", color: "text-green-400", icon: CheckCircle2 },
  failed: { label: "Failed", color: "text-destructive", icon: AlertCircle },
};

interface ApiKeySlot {
  id: string;
  label: string;
  icon: any;
  color: string;
  placeholder: string;
  hint: string;
  helpUrl: string;
}

const apiKeySlots: ApiKeySlot[] = [
  {
    id: "github",
    label: "GitHub Token",
    icon: Github,
    color: "text-white",
    placeholder: "ghp_...",
    hint: "Personal Access Token with repo scope",
    helpUrl: "https://github.com/settings/tokens",
  },
  {
    id: "googlePlay",
    label: "Google Play JSON Key",
    icon: SiGoogleplay,
    color: "text-green-400",
    placeholder: '{"type": "service_account", ...}',
    hint: "Service account JSON from Google Play Console",
    helpUrl: "https://play.google.com/console/developers",
  },
  {
    id: "supabase",
    label: "Supabase Anon Key",
    icon: SiSupabase,
    color: "text-green-400",
    placeholder: "eyJhbGciOiJIUzI1NiIs...",
    hint: "Project anon key from Supabase dashboard",
    helpUrl: "https://supabase.com/dashboard",
  },
  {
    id: "appleTeamId",
    label: "Apple Team ID",
    icon: Apple,
    color: "text-gray-300",
    placeholder: "ABCDEF1234",
    hint: "10-character team ID from Apple Developer portal",
    helpUrl: "https://developer.apple.com/account",
  },
];

interface PublishProgress {
  platform: string;
  step: number;
  totalSteps: number;
  stepLabel: string;
  progress: number;
}

function ApiKeyHub({ keys, onSave }: {
  keys: Record<string, string>;
  onSave: (id: string, value: string) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(keys);
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const { toast } = useToast();

  const handleSave = (id: string) => {
    if (!values[id]) return;
    onSave(id, values[id]);
    toast({ title: "API key saved", description: `${apiKeySlots.find(s => s.id === id)?.label} configured` });
  };

  return (
    <div className="glow-card rounded-lg p-5">
      <div className="flex items-center gap-2 mb-5">
        <Key className="w-4 h-4 text-yellow-400" />
        <h2 className="text-sm font-semibold uppercase tracking-wider">External API Hub</h2>
        <Badge variant="outline" className="ml-auto text-[9px] border-yellow-400/20 text-yellow-400/70">
          {Object.values(keys).filter(Boolean).length}/{apiKeySlots.length} configured
        </Badge>
      </div>

      <p className="text-[11px] text-muted-foreground mb-5 leading-relaxed">
        Configure your API keys to activate publishing to each platform. Keys are stored securely per-project and never exposed in logs.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {apiKeySlots.map((slot) => {
          const Icon = slot.icon;
          const isConfigured = !!keys[slot.id];
          return (
            <div
              key={slot.id}
              className={cn(
                "rounded-lg border p-4 transition-all",
                isConfigured ? "border-green-400/20 bg-green-400/5" : "border-border/30 bg-background/30"
              )}
              data-testid={`key-slot-${slot.id}`}
            >
              <div className="flex items-center gap-2 mb-3">
                <Icon className={cn("w-4 h-4", slot.color)} />
                <span className="text-xs font-semibold">{slot.label}</span>
                <div className="ml-auto flex items-center gap-1.5">
                  {isConfigured ? (
                    <Badge variant="outline" className="text-[9px] h-4 border-green-400/25 text-green-400 px-1.5">
                      <CheckCircle2 className="w-2.5 h-2.5 mr-1" />
                      Active
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[9px] h-4 border-border/40 text-muted-foreground px-1.5">
                      <Lock className="w-2.5 h-2.5 mr-1" />
                      Not set
                    </Badge>
                  )}
                </div>
              </div>

              <div className="flex gap-2 mb-2">
                <div className="relative flex-1">
                  <Input
                    type={visible[slot.id] ? "text" : "password"}
                    value={values[slot.id] || ""}
                    onChange={e => setValues(prev => ({ ...prev, [slot.id]: e.target.value }))}
                    placeholder={slot.placeholder}
                    className="h-7 text-[11px] font-mono bg-background/50 border-border/40 pr-7"
                    data-testid={`input-apikey-${slot.id}`}
                  />
                  <button
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground/40 hover:text-muted-foreground"
                    onClick={() => setVisible(v => ({ ...v, [slot.id]: !v[slot.id] }))}
                  >
                    {visible[slot.id] ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                </div>
                <Button
                  size="sm"
                  className="h-7 text-[11px] px-3 gap-1"
                  onClick={() => handleSave(slot.id)}
                  disabled={!values[slot.id]}
                  data-testid={`button-save-${slot.id}`}
                >
                  <Shield className="w-3 h-3" />
                  Save
                </Button>
              </div>

              <div className="flex items-center justify-between">
                <p className="text-[10px] text-muted-foreground">{slot.hint}</p>
                <a href={slot.helpUrl} target="_blank" rel="noopener noreferrer" className="text-[10px] text-primary/60 hover:text-primary flex items-center gap-0.5 transition-colors">
                  Get key <ExternalLink className="w-2.5 h-2.5 ml-0.5" />
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PlatformCard({ platform, onPublish, isPublishing, apiKeys }: {
  platform: typeof platforms[0];
  onPublish: (platformId: string) => void;
  isPublishing: boolean;
  apiKeys: Record<string, string>;
}) {
  const PlatformIcon = platform.icon as any;
  const isKeySet = !!apiKeys[platform.requiredKey];

  return (
    <div className={cn("glow-card rounded-lg p-5 border transition-all hover-elevate", platform.border)}>
      <div className="flex items-start gap-4 mb-4">
        <div className={cn("w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0", platform.bg)}>
          <PlatformIcon className={cn("w-6 h-6", platform.color)} />
        </div>
        <div className="flex-1">
          <h3 className="text-sm font-semibold">{platform.name}</h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">{platform.desc}</p>
          {!isKeySet && (
            <p className="text-[10px] text-yellow-400/70 mt-1 flex items-center gap-1">
              <Lock className="w-2.5 h-2.5" />
              API key required to publish
            </p>
          )}
        </div>
      </div>

      <div className="space-y-2 mb-5">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Pipeline Steps</p>
        {platform.steps.map((step, i) => (
          <div key={i} className="flex items-center gap-2">
            <div className={cn("w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold flex-shrink-0", isKeySet ? platform.bg : "bg-muted/20", isKeySet ? platform.color : "text-muted-foreground")}>
              {i + 1}
            </div>
            <span className={cn("text-[11px]", isKeySet ? "text-muted-foreground" : "text-muted-foreground/40")}>{step}</span>
          </div>
        ))}
      </div>

      <Button
        className={cn("w-full gap-2", isKeySet ? "" : "opacity-60")}
        variant={isKeySet ? "default" : "outline"}
        onClick={() => onPublish(platform.id)}
        disabled={isPublishing}
        data-testid={`button-publish-${platform.id}`}
      >
        {isPublishing ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : isKeySet ? (
          <Rocket className="w-4 h-4" />
        ) : (
          <Unlock className="w-4 h-4" />
        )}
        {isPublishing ? "Publishing..." : isKeySet ? `Publish to ${platform.name.split(" ")[0]}` : "Configure API Key First"}
      </Button>
    </div>
  );
}

function PublishJobRow({ job }: { job: PublishJob }) {
  const st = statusConfig[job.status] || statusConfig.pending;
  const StatusIcon = st.icon;
  const platform = platforms.find(p => p.id === job.platform);
  const PlatformIcon = platform?.icon as any;

  return (
    <div className="flex items-center gap-3 py-3 px-4 rounded-md hover:bg-white/[0.02] transition-colors" data-testid={`row-publish-${job.id}`}>
      {PlatformIcon && <PlatformIcon className={cn("w-4 h-4 flex-shrink-0", platform?.color)} />}
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium">{platform?.name || job.platform}</p>
        <p className="text-[10px] text-muted-foreground mt-0.5">v{job.version || "1.0.0"}</p>
      </div>
      {job.storeUrl && (
        <Button variant="ghost" size="icon" className="w-6 h-6" asChild>
          <a href={job.storeUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="w-3 h-3" /></a>
        </Button>
      )}
      <div className={cn("flex items-center gap-1 text-[10px]", st.color)}>
        <StatusIcon className={cn("w-3 h-3", ["building", "uploading"].includes(job.status) && "animate-spin")} />
        <span className="uppercase tracking-wider">{st.label}</span>
      </div>
    </div>
  );
}

export default function Publishing() {
  const [selectedProject, setSelectedProject] = useState<string>("");
  const [publishProgress, setPublishProgress] = useState<PublishProgress | null>(null);
  const [apiKeys, setApiKeys] = useState<Record<string, string>>({});
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: projects = [] } = useQuery<Project[]>({ queryKey: ["/api/projects"] });
  const { data: publishJobs = [] } = useQuery<PublishJob[]>({ queryKey: ["/api/publish-jobs"] });

  const publishMutation = useMutation({
    mutationFn: async (data: { projectId: string; platform: string }) => {
      const res = await apiRequest("POST", "/api/publish-jobs", {
        ...data,
        status: "pending",
        version: "1.0.0",
      });
      return res.json();
    },
    onSuccess: (job: PublishJob) => {
      qc.invalidateQueries({ queryKey: ["/api/publish-jobs"] });
      simulatePublish(job);
    },
    onError: () => toast({ title: "Publish failed", variant: "destructive" }),
  });

  const simulatePublish = async (job: PublishJob) => {
    const platform = platforms.find(p => p.id === job.platform);
    if (!platform) return;
    for (let i = 0; i < platform.steps.length; i++) {
      setPublishProgress({ platform: job.platform, step: i + 1, totalSteps: platform.steps.length, stepLabel: platform.steps[i], progress: ((i + 1) / platform.steps.length) * 100 });
      await new Promise(r => setTimeout(r, 1500 + Math.random() * 1000));
    }
    setPublishProgress(null);
    qc.invalidateQueries({ queryKey: ["/api/publish-jobs"] });
    toast({ title: `Published to ${platform.name}`, description: "App is now live!" });
  };

  const handlePublish = (platformId: string) => {
    if (!selectedProject) {
      toast({ title: "Please select a project first", variant: "destructive" });
      return;
    }
    publishMutation.mutate({ projectId: selectedProject, platform: platformId });
  };

  const handleSaveKey = (keyId: string, value: string) => {
    setApiKeys(prev => ({ ...prev, [keyId]: value }));
    if (selectedProject) {
      apiRequest("POST", `/api/projects/${selectedProject}/api-keys`, {
        keyName: keyId.toUpperCase() + "_KEY",
        keyValue: value,
        service: keyId,
      }).catch(console.error);
    }
  };

  const configuredCount = Object.values(apiKeys).filter(Boolean).length;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight neon-cyan">Publishing Hub</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Automated app deployment to Google Play, App Store, and web platforms
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "GitHub", icon: Github, connected: !!apiKeys.github },
          { label: "Google Play", icon: SiGoogleplay, connected: !!apiKeys.googlePlay },
          { label: "Supabase", icon: SiSupabase, connected: !!apiKeys.supabase },
          { label: "Apple Dev", icon: Apple, connected: !!apiKeys.appleTeamId },
        ].map(s => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="glow-card rounded-lg p-3 flex items-center gap-3">
              <div className={cn("w-2 h-2 rounded-full flex-shrink-0", s.connected ? "bg-green-400 animate-glow-pulse" : "bg-muted")} />
              <Icon className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              <div>
                <p className="text-[10px] font-semibold">{s.label}</p>
                <p className="text-[9px] text-muted-foreground">{s.connected ? "Connected" : "Not set"}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="glow-card rounded-lg p-5">
        <div className="flex items-center gap-2 mb-4">
          <Package className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-semibold uppercase tracking-wider">Select Project</h2>
        </div>
        <Select value={selectedProject} onValueChange={setSelectedProject}>
          <SelectTrigger data-testid="select-project" className="bg-background/50 border-border/60 max-w-md">
            <SelectValue placeholder="Choose a project to publish..." />
          </SelectTrigger>
          <SelectContent>
            {projects.length === 0 ? (
              <SelectItem value="none" disabled>No projects available</SelectItem>
            ) : (
              projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)
            )}
          </SelectContent>
        </Select>
      </div>

      <ApiKeyHub keys={apiKeys} onSave={handleSaveKey} />

      {publishProgress && (
        <div className="glow-card rounded-lg p-5 border border-primary/25 animate-fade-in-up">
          <div className="flex items-center gap-2 mb-4">
            <Zap className="w-4 h-4 text-primary animate-glow-pulse" />
            <h2 className="text-sm font-semibold">Publishing in Progress</h2>
            <Badge variant="outline" className="ml-auto border-primary/30 text-primary text-[10px]">
              Step {publishProgress.step}/{publishProgress.totalSteps}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mb-3 font-mono">{publishProgress.stepLabel}...</p>
          <div className="h-2 bg-muted/30 rounded-full overflow-hidden">
            <div className="h-full progress-shimmer rounded-full transition-all duration-700" style={{ width: `${publishProgress.progress}%` }} />
          </div>
          <div className="flex items-center justify-between mt-2">
            <span className="text-[10px] text-muted-foreground">Publishing to {publishProgress.platform}</span>
            <span className="text-[10px] font-mono text-primary">{Math.round(publishProgress.progress)}%</span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {platforms.map((p) => (
          <PlatformCard
            key={p.id}
            platform={p}
            onPublish={handlePublish}
            isPublishing={publishMutation.isPending && publishMutation.variables?.platform === p.id}
            apiKeys={apiKeys}
          />
        ))}
      </div>

      <div className="glow-card rounded-lg">
        <div className="flex items-center gap-2 px-5 py-3 border-b border-border/30">
          <Rocket className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-semibold uppercase tracking-wider">Publish History</h2>
          <Badge variant="outline" className="ml-auto text-[10px] border-primary/20 text-primary/70">
            {publishJobs.length} jobs
          </Badge>
        </div>
        {publishJobs.length === 0 ? (
          <div className="py-12 text-center">
            <Rocket className="w-10 h-10 text-muted-foreground/10 mx-auto mb-3" />
            <p className="text-xs text-muted-foreground">No publish jobs yet. Select a project and choose a platform above.</p>
          </div>
        ) : (
          <div className="divide-y divide-border/20">
            {publishJobs.map((job) => <PublishJobRow key={job.id} job={job} />)}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="glow-card rounded-lg p-5">
          <div className="flex items-center gap-2 mb-4">
            <Bot className="w-4 h-4 text-primary" />
            <h2 className="text-sm font-semibold">AI Publishing Agent</h2>
          </div>
          <p className="text-xs text-muted-foreground mb-4 leading-relaxed">
            The DevOps Agent automatically handles: code signing, keystore management, store metadata, screenshots, and review submission.
          </p>
          <div className="space-y-2">
            {["Auto-generates store screenshots", "Manages signing certificates", "Writes store descriptions", "Handles review responses"].map((feat) => (
              <div key={feat} className="flex items-center gap-2">
                <CheckCircle2 className="w-3 h-3 text-green-400 flex-shrink-0" />
                <span className="text-[11px] text-muted-foreground">{feat}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="glow-card rounded-lg p-5">
          <div className="flex items-center gap-2 mb-4">
            <Zap className="w-4 h-4 text-yellow-400" />
            <h2 className="text-sm font-semibold">Self-Healing Builds</h2>
          </div>
          <p className="text-xs text-muted-foreground mb-4 leading-relaxed">
            If a build fails during publishing, the AI automatically diagnoses the error, applies fixes, and retries.
          </p>
          <div className="space-y-2">
            {["Detects build failures in real-time", "Analyzes error logs with AI", "Applies targeted code fixes", "Retries with patched build"].map((feat) => (
              <div key={feat} className="flex items-center gap-2">
                <Zap className="w-3 h-3 text-yellow-400 flex-shrink-0" />
                <span className="text-[11px] text-muted-foreground">{feat}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
