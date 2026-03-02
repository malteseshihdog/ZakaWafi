import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import Editor from "@monaco-editor/react";
import {
  Smartphone,
  Play,
  Download,
  CheckCircle2,
  Loader2,
  Apple,
  Copy,
  FileCode2,
  Zap,
  ChevronRight,
  Github,
  Terminal,
} from "lucide-react";
import { SiGoogleplay, SiFastlane } from "react-icons/si";
import { apiRequest } from "@/lib/queryClient";
import type { Project } from "@shared/schema";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { SubscriptionGate } from "@/components/SubscriptionGate";

const fileTypes = [
  { value: "fastfile", label: "Fastfile" },
  { value: "appfile", label: "Appfile" },
  { value: "matchfile", label: "Matchfile" },
  { value: "gradle", label: "build.gradle" },
  { value: "github-actions", label: "GitHub Actions Workflow" },
];

interface FastlaneResult {
  fastfile?: string;
  appfile?: string;
  matchfile?: string;
  gradleScript?: string;
  githubActionsWorkflow?: string;
  lanes?: Array<{ name: string; description: string; script: string; platform: string }>;
}

export default function FastlanePage() {
  const [selectedProject, setSelectedProject] = useState<string>("");
  const [appIdentifier, setAppIdentifier] = useState("com.zakawafi.app");
  const [teamId, setTeamId] = useState("TEAM123456");
  const [schemeName, setSchemeName] = useState("MyApp");
  const [platform, setPlatform] = useState<"ios" | "android" | "both">("both");
  const [submitForReview, setSubmitForReview] = useState(true);
  const [activeFile, setActiveFile] = useState("fastfile");
  const [generatedFiles, setGeneratedFiles] = useState<FastlaneResult | null>(null);
  const { toast } = useToast();

  const { data: projects = [] } = useQuery<Project[]>({ queryKey: ["/api/projects"] });

  const generateMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await apiRequest("POST", "/api/fastlane/generate", data);
      return res.json();
    },
    onSuccess: (result: FastlaneResult) => {
      setGeneratedFiles(result);
      toast({ title: "Fastlane config generated", description: "All pipeline files ready" });
    },
    onError: () => toast({ title: "Generation failed", variant: "destructive" }),
  });

  const getActiveContent = (): string => {
    if (!generatedFiles) return "";
    switch (activeFile) {
      case "fastfile": return generatedFiles.fastfile || "";
      case "appfile": return generatedFiles.appfile || "";
      case "matchfile": return generatedFiles.matchfile || "";
      case "gradle": return generatedFiles.gradleScript || "";
      case "github-actions": return generatedFiles.githubActionsWorkflow || "";
      default: return "";
    }
  };

  const getLanguage = (): string => {
    switch (activeFile) {
      case "gradle": return "groovy";
      case "github-actions": return "yaml";
      default: return "ruby";
    }
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(getActiveContent());
    toast({ title: "Copied to clipboard" });
  };

  return (
    <SubscriptionGate
      requiredTier="pro"
      featureName="Mobile App Build"
      featureDescription="Generate Fastlane pipelines to automatically submit iOS and Android apps to the App Store and Google Play."
    >
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight neon-cyan">Fastlane CI/CD</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Automated App Store and Google Play submission pipelines
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="space-y-4">
          <div className="glow-card rounded-lg p-5">
            <div className="flex items-center gap-2 mb-4">
              <Smartphone className="w-4 h-4 text-orange-400" />
              <h2 className="text-sm font-semibold uppercase tracking-wider">Pipeline Config</h2>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1.5">Project</label>
                <Select value={selectedProject} onValueChange={setSelectedProject}>
                  <SelectTrigger data-testid="select-fastlane-project" className="bg-background/50 h-8 text-xs">
                    <SelectValue placeholder="Select project..." />
                  </SelectTrigger>
                  <SelectContent>
                    {projects.map(p => <SelectItem key={p.id} value={p.id} className="text-xs">{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1.5">Platform</label>
                <Select value={platform} onValueChange={(v: any) => setPlatform(v)}>
                  <SelectTrigger data-testid="select-platform" className="bg-background/50 h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="both">iOS + Android</SelectItem>
                    <SelectItem value="ios">iOS only</SelectItem>
                    <SelectItem value="android">Android only</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1.5">App Identifier</label>
                <Input data-testid="input-app-identifier" value={appIdentifier} onChange={e => setAppIdentifier(e.target.value)} className="h-8 text-xs font-mono bg-background/50" placeholder="com.company.app" />
              </div>

              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1.5">Team ID</label>
                <Input data-testid="input-team-id" value={teamId} onChange={e => setTeamId(e.target.value)} className="h-8 text-xs font-mono bg-background/50" placeholder="ABCDEF1234" />
              </div>

              <div>
                <label className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-1.5">Xcode Scheme</label>
                <Input data-testid="input-scheme" value={schemeName} onChange={e => setSchemeName(e.target.value)} className="h-8 text-xs font-mono bg-background/50" placeholder="MyApp" />
              </div>

              <div className="flex items-center justify-between py-2">
                <div>
                  <p className="text-xs font-medium">Auto Submit for Review</p>
                  <p className="text-[10px] text-muted-foreground">Submit directly to review queue</p>
                </div>
                <Switch data-testid="switch-submit-review" checked={submitForReview} onCheckedChange={setSubmitForReview} />
              </div>

              <Button
                className="w-full gap-2"
                onClick={() => generateMutation.mutate({ appIdentifier, teamId, scheme: schemeName, platform, submitForReview, incrementBuildNumber: true })}
                disabled={generateMutation.isPending}
                data-testid="button-generate-fastlane"
              >
                {generateMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Zap className="w-4 h-4" />
                )}
                Generate Pipeline
              </Button>
            </div>
          </div>

          {generatedFiles?.lanes && (
            <div className="glow-card rounded-lg p-4">
              <div className="flex items-center gap-2 mb-3">
                <Terminal className="w-4 h-4 text-primary" />
                <h3 className="text-xs font-semibold uppercase tracking-wider">Available Lanes</h3>
              </div>
              <div className="space-y-2">
                {generatedFiles.lanes.map(lane => (
                  <div key={lane.name} className="rounded-md border border-border/30 p-3">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-mono font-semibold text-primary">{lane.name}</span>
                      <Badge variant="outline" className="text-[9px] h-3.5 px-1 border-border/40 text-muted-foreground ml-auto">
                        {lane.platform}
                      </Badge>
                    </div>
                    <p className="text-[10px] text-muted-foreground">{lane.description}</p>
                    <code className="text-[10px] text-green-400/70 font-mono mt-1 block">{lane.script}</code>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-2 flex flex-col space-y-2">
          {!generatedFiles ? (
            <div className="glow-card rounded-lg flex-1 flex items-center justify-center p-12">
              <div className="text-center">
                <Smartphone className="w-16 h-16 text-primary/10 mx-auto mb-4" />
                <h3 className="text-sm font-semibold mb-2">Configure Your Pipeline</h3>
                <p className="text-xs text-muted-foreground max-w-xs mx-auto leading-relaxed">
                  Fill in the config on the left and click "Generate Pipeline" to auto-create your Fastlane setup for App Store and Google Play.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <div className="flex gap-1 overflow-x-auto">
                  {fileTypes.map(ft => (
                    <button
                      key={ft.value}
                      onClick={() => setActiveFile(ft.value)}
                      data-testid={`button-file-${ft.value}`}
                      className={cn(
                        "px-3 py-1.5 rounded-md text-[11px] font-mono whitespace-nowrap transition-all",
                        activeFile === ft.value
                          ? "bg-primary/10 text-primary border border-primary/25"
                          : "text-muted-foreground border border-border/30 hover:border-border/60"
                      )}
                    >
                      {ft.label}
                    </button>
                  ))}
                </div>
                <Button variant="ghost" size="icon" className="w-8 h-8 ml-auto flex-shrink-0" onClick={copyToClipboard} data-testid="button-copy-fastlane">
                  <Copy className="w-3.5 h-3.5" />
                </Button>
              </div>

              <div className="glow-card rounded-lg overflow-hidden flex-1" style={{ minHeight: "500px" }}>
                <Editor
                  height="100%"
                  language={getLanguage()}
                  value={getActiveContent()}
                  theme="vs-dark"
                  options={{
                    readOnly: true,
                    fontSize: 12,
                    fontFamily: "'JetBrains Mono', monospace",
                    fontLigatures: true,
                    minimap: { enabled: false },
                    scrollBeyondLastLine: false,
                    padding: { top: 16 },
                    lineNumbers: "on",
                  }}
                />
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 text-xs text-green-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Pipeline generated successfully</span>
                </div>
                <Button variant="outline" size="sm" className="gap-1.5 text-xs ml-auto border-primary/20" onClick={copyToClipboard} data-testid="button-copy-all">
                  <Download className="w-3.5 h-3.5" />
                  Copy to Clipboard
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
    </SubscriptionGate>
  );
}
