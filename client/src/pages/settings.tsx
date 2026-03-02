import { useState } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Settings,
  Brain,
  Shield,
  Globe,
  Cpu,
  CheckCircle2,
  ExternalLink,
  CreditCard,
  Star,
  Loader2,
  ArrowUpRight,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/auth";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { SUBSCRIPTION_TIERS } from "@shared/schema";
import { ModelSelector } from "@/components/ModelSelector";

const settingSections = [
  {
    id: "ai",
    label: "AI Configuration",
    icon: Brain,
    color: "text-cyan-400",
  },
  {
    id: "builds",
    label: "Build Settings",
    icon: Cpu,
    color: "text-purple-400",
  },
  {
    id: "billing",
    label: "Billing",
    icon: CreditCard,
    color: "text-yellow-400",
  },
  {
    id: "integrations",
    label: "Integrations",
    icon: Globe,
    color: "text-green-400",
  },
  {
    id: "security",
    label: "Security",
    icon: Shield,
    color: "text-orange-400",
  },
];

function SettingRow({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {description && <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">{description}</p>}
      </div>
      <div className="flex-shrink-0">{children}</div>
    </div>
  );
}

export default function SettingsPage() {
  const [activeSection, setActiveSection] = useState("ai");
  const [selfHealEnabled, setSelfHealEnabled] = useState(true);
  const [autoPublish, setAutoPublish] = useState(false);
  const [parallelAgents, setParallelAgents] = useState(true);
  const [aiModel, setAiModel] = useState("gpt-4");
  const [buildTarget, setBuildTarget] = useState("web");
  const [portalLoading, setPortalLoading] = useState(false);
  const { user } = useAuth();
  const { toast } = useToast();

  const { data: stripeStatus } = useQuery<{ configured: boolean }>({
    queryKey: ["/api/stripe/status"],
  });

  const currentTier = user?.subscriptionTier || "free";
  const tierInfo = SUBSCRIPTION_TIERS[currentTier as keyof typeof SUBSCRIPTION_TIERS];

  const openPortal = async () => {
    setPortalLoading(true);
    try {
      const r = await fetch("/api/stripe/portal", { method: "POST" });
      const d = await r.json();
      if (d.url) {
        window.open(d.url, "_blank");
      } else {
        throw new Error(d.error || "Failed to open billing portal");
      }
    } catch (e: any) {
      toast({ title: "Portal error", description: e.message, variant: "destructive" });
    } finally {
      setPortalLoading(false);
    }
  };

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight neon-cyan">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">Configure ZakaWafi AI Software Factory</p>
      </div>

      <div className="grid grid-cols-5 gap-2">
        {settingSections.map((s) => (
          <button
            key={s.id}
            onClick={() => setActiveSection(s.id)}
            data-testid={`button-settings-${s.id}`}
            className={cn(
              "flex items-center gap-2 px-4 py-3 rounded-lg text-sm transition-all text-left",
              activeSection === s.id
                ? "bg-primary/10 border border-primary/25 text-primary"
                : "border border-border/30 text-muted-foreground hover:border-border/60 hover:text-foreground"
            )}
          >
            <s.icon className={cn("w-4 h-4", activeSection === s.id ? "text-primary" : s.color)} />
            <span className="text-xs font-medium">{s.label}</span>
          </button>
        ))}
      </div>

      <div className="glow-card rounded-lg p-6">
        {activeSection === "ai" && (
          <div>
            <div className="flex items-center gap-2 mb-5">
              <Brain className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-semibold uppercase tracking-wider">AI Configuration</h2>
            </div>

            <ModelSelector isAdmin={user?.role === "admin"} />

            <Separator className="my-5 bg-border/20" />

            <div className="space-y-1 divide-y divide-border/20">
              <SettingRow label="Self-Healing Engine" description="Automatically detect and fix code errors">
                <Switch data-testid="switch-self-heal" checked={selfHealEnabled} onCheckedChange={setSelfHealEnabled} />
              </SettingRow>
              <SettingRow label="Parallel Agent Execution" description="Run multiple agents simultaneously">
                <Switch data-testid="switch-parallel-agents" checked={parallelAgents} onCheckedChange={setParallelAgents} />
              </SettingRow>
              <SettingRow label="Auto-Publish on Completion" description="Automatically publish when all tasks complete">
                <Switch data-testid="switch-auto-publish" checked={autoPublish} onCheckedChange={setAutoPublish} />
              </SettingRow>
            </div>
          </div>
        )}

        {activeSection === "builds" && (
          <div>
            <div className="flex items-center gap-2 mb-5">
              <Cpu className="w-4 h-4 text-purple-400" />
              <h2 className="text-sm font-semibold uppercase tracking-wider">Build Settings</h2>
            </div>
            <div className="space-y-1 divide-y divide-border/20">
              <SettingRow label="Default Build Target" description="Primary deployment platform">
                <Select value={buildTarget} onValueChange={setBuildTarget}>
                  <SelectTrigger data-testid="select-build-target" className="w-36 h-8 text-xs bg-background/50">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="web">Web (Vercel)</SelectItem>
                    <SelectItem value="mobile">Mobile (Flutter)</SelectItem>
                    <SelectItem value="all">All Platforms</SelectItem>
                  </SelectContent>
                </Select>
              </SettingRow>
              <SettingRow label="TypeScript Strict Mode" description="Enable strict type checking">
                <Switch data-testid="switch-ts-strict" defaultChecked />
              </SettingRow>
              <SettingRow label="Bundle Optimization" description="Minify and tree-shake production builds">
                <Switch data-testid="switch-bundle-opt" defaultChecked />
              </SettingRow>
              <SettingRow label="Source Maps" description="Generate source maps for debugging">
                <Switch data-testid="switch-source-maps" />
              </SettingRow>
            </div>
          </div>
        )}

        {activeSection === "billing" && (
          <div className="space-y-5">
            <div className="flex items-center gap-2 mb-5">
              <CreditCard className="w-4 h-4 text-yellow-400" />
              <h2 className="text-sm font-semibold uppercase tracking-wider">Billing & Subscription</h2>
            </div>

            {/* Current plan */}
            <div className="rounded-lg border border-border/30 p-4 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">Current Plan</p>
                  <div className="flex items-center gap-2">
                    <Star className={cn("w-4 h-4", tierInfo?.color)} />
                    <span className="font-semibold text-sm">{tierInfo?.name}</span>
                    <Badge variant="outline" className={cn("text-[9px]", tierInfo?.badge)}>
                      {user?.subscriptionStatus === "active" ? "Active" : user?.subscriptionStatus || "Active"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">{tierInfo?.description}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <span className="text-2xl font-bold">${tierInfo?.price}</span>
                  <span className="text-xs text-muted-foreground">/mo</span>
                </div>
              </div>

              {/* Features */}
              <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-border/20">
                {tierInfo?.features.map(f => (
                  <div key={f} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <CheckCircle2 className="w-3 h-3 text-green-400 flex-shrink-0" />
                    {f}
                  </div>
                ))}
              </div>
            </div>

            {/* Usage bar */}
            <div className="rounded-lg border border-border/30 p-4 space-y-3">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Usage This Month</p>
              {[
                { label: "Web Apps", used: 0, limit: currentTier === "free" ? 1 : -1 },
              ].map(item => (
                <div key={item.label} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">{item.label}</span>
                    <span className={item.limit === -1 ? "text-primary" : "text-foreground"}>
                      {item.used} {item.limit === -1 ? "/ Unlimited" : `/ ${item.limit}`}
                    </span>
                  </div>
                  <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full transition-all"
                      style={{ width: item.limit === -1 ? "20%" : `${(item.used / item.limit) * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Actions */}
            <div className="flex gap-3 flex-wrap">
              {currentTier === "free" && (
                <Link href="/pricing">
                  <Button className="gap-2 h-8 text-xs" data-testid="button-upgrade-plan">
                    <Zap className="w-3.5 h-3.5" /> Upgrade Plan
                  </Button>
                </Link>
              )}
              {currentTier !== "free" && stripeStatus?.configured && user?.stripeCustomerId && (
                <Button variant="outline" onClick={openPortal} disabled={portalLoading}
                  className="gap-2 h-8 text-xs border-border/40" data-testid="button-billing-portal">
                  {portalLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUpRight className="w-3.5 h-3.5" />}
                  Manage Billing
                </Button>
              )}
              <Link href="/pricing">
                <Button variant="ghost" className="gap-2 h-8 text-xs text-muted-foreground" data-testid="button-view-pricing">
                  View All Plans <ArrowUpRight className="w-3 h-3" />
                </Button>
              </Link>
            </div>

            {!stripeStatus?.configured && (
              <div className="rounded-lg border border-orange-500/20 bg-orange-500/5 p-3 text-xs text-orange-400">
                Stripe payments are not yet configured. An administrator needs to connect Stripe to enable subscriptions.
              </div>
            )}
          </div>
        )}

        {activeSection === "integrations" && (
          <div>
            <div className="flex items-center gap-2 mb-5">
              <Globe className="w-4 h-4 text-green-400" />
              <h2 className="text-sm font-semibold uppercase tracking-wider">Integrations</h2>
            </div>
            <div className="space-y-3">
              {[
                { name: "Google Play Console", status: "connected", color: "text-green-400" },
                { name: "Apple Developer Account", status: "disconnected", color: "text-muted-foreground" },
                { name: "GitHub Repository", status: "connected", color: "text-green-400" },
                { name: "Vercel Deployment", status: "connected", color: "text-green-400" },
                { name: "Firebase Analytics", status: "disconnected", color: "text-muted-foreground" },
              ].map((integration) => (
                <div key={integration.name} className="flex items-center gap-3 p-3 rounded-md border border-border/30 hover:border-border/60 transition-colors">
                  <div className={cn("w-2 h-2 rounded-full flex-shrink-0", integration.status === "connected" ? "bg-green-400 animate-glow-pulse" : "bg-muted")} />
                  <span className="text-sm flex-1">{integration.name}</span>
                  <Badge variant="outline" className={cn("text-[10px] border-current/20", integration.color)}>
                    {integration.status}
                  </Badge>
                  <Button variant="ghost" size="sm" className="h-7 text-xs gap-1 text-muted-foreground" data-testid={`button-manage-${integration.name.toLowerCase().replace(/\s+/g, "-")}`}>
                    {integration.status === "connected" ? "Manage" : "Connect"}
                    <ExternalLink className="w-3 h-3" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeSection === "security" && (
          <div>
            <div className="flex items-center gap-2 mb-5">
              <Shield className="w-4 h-4 text-orange-400" />
              <h2 className="text-sm font-semibold uppercase tracking-wider">Security</h2>
            </div>
            <div className="space-y-1 divide-y divide-border/20">
              <SettingRow label="Code Signing" description="Sign builds with production certificates">
                <Badge variant="outline" className="text-green-400 border-green-400/30 text-[10px]">
                  <CheckCircle2 className="w-2.5 h-2.5 mr-1" />
                  Active
                </Badge>
              </SettingRow>
              <SettingRow label="Secrets Encryption" description="All API keys stored encrypted at rest">
                <Switch data-testid="switch-encryption" defaultChecked disabled />
              </SettingRow>
              <SettingRow label="Audit Logging" description="Log all agent actions and code changes">
                <Switch data-testid="switch-audit" defaultChecked />
              </SettingRow>
              <SettingRow label="Vulnerability Scanning" description="Scan dependencies for known CVEs">
                <Switch data-testid="switch-vuln-scan" defaultChecked />
              </SettingRow>
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-3">
        <Button variant="outline" size="sm" data-testid="button-cancel-settings">Cancel</Button>
        <Button size="sm" data-testid="button-save-settings">Save Settings</Button>
      </div>
    </div>
  );
}
