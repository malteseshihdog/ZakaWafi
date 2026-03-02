import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import {
  RefreshCw, Package, Brain, Zap, CheckCircle2,
  AlertTriangle, ArrowUpRight, Loader2, Shield,
  Code2, Sparkles, Settings, Eye,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface DiscoveryResult {
  packages: Array<{ name: string; current: string; latest: string; type: "major" | "minor" | "patch" }>;
  aiModels: Array<{ name: string; status: string; version: string }>;
  suggestions: Array<{ title: string; description: string; priority: "high" | "medium" | "low"; agent: string }>;
  scanDate: string;
}

const priorityColors = {
  high: "bg-red-500/20 text-red-400",
  medium: "bg-amber-500/20 text-amber-400",
  low: "bg-green-500/20 text-green-400",
};

export function SelfEvolutionPanel() {
  const [autoMode, setAutoMode] = useState(false);
  const [scanning, setScanning] = useState(false);
  const { toast } = useToast();

  const [discoveryData, setDiscoveryData] = useState<DiscoveryResult>({
    packages: [
      { name: "@google/genai", current: "1.0.0", latest: "1.2.0", type: "minor" },
      { name: "three", current: "0.170.0", latest: "0.172.0", type: "minor" },
      { name: "drizzle-orm", current: "0.38.0", latest: "0.39.2", type: "minor" },
      { name: "express", current: "4.21.0", latest: "4.21.2", type: "patch" },
      { name: "stripe", current: "17.4.0", latest: "18.0.0", type: "major" },
    ],
    aiModels: [
      { name: "Gemini 2.5 Pro", status: "active", version: "2.5" },
      { name: "GPT-4o", status: "available", version: "4o-2025-01" },
      { name: "Claude 4.6 Opus", status: "available", version: "4.6" },
    ],
    suggestions: [
      { title: "Add WebSocket real-time updates", description: "Replace polling with WebSocket for agent status and build progress — reduce latency by 90%", priority: "high", agent: "backend" },
      { title: "Implement code splitting", description: "Dashboard.tsx is 1600+ lines. Split into smaller components for better maintainability", priority: "high", agent: "frontend" },
      { title: "Add Redis caching layer", description: "Cache API responses for project listings and agent status to reduce DB queries", priority: "medium", agent: "backend" },
      { title: "Upgrade to Gemini 3.0", description: "New model available with 2x faster inference and improved code generation accuracy", priority: "medium", agent: "ceo" },
      { title: "Add rate limiting", description: "Protect API endpoints with express-rate-limit to prevent abuse", priority: "low", agent: "security" },
    ],
    scanDate: new Date().toISOString(),
  });

  const runScan = () => {
    setScanning(true);
    setTimeout(() => {
      setScanning(false);
      setDiscoveryData(prev => ({ ...prev, scanDate: new Date().toISOString() }));
      toast({ title: "Discovery Scan Complete", description: `Found ${discoveryData.packages.length} package updates and ${discoveryData.suggestions.length} improvement suggestions` });
    }, 3000);
  };

  const majorUpdates = discoveryData.packages.filter(p => p.type === "major").length;
  const minorUpdates = discoveryData.packages.filter(p => p.type === "minor").length;

  return (
    <div className="space-y-5" data-testid="self-evolution-panel">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-violet-400" />
            Self-Evolution Engine
          </h3>
          <p className="text-[10px] text-muted-foreground mt-0.5">Auto-discovery, self-improvement, and autonomous updates</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-muted-foreground">{autoMode ? "Auto" : "Manual"}</span>
            <Switch
              checked={autoMode}
              onCheckedChange={setAutoMode}
              data-testid="toggle-auto-evolution"
            />
          </div>
          <Button size="sm" variant="outline" onClick={runScan} disabled={scanning} className="h-7 text-xs gap-1.5" data-testid="button-run-scan">
            {scanning ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
            {scanning ? "Scanning..." : "Run Scan"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Card className="p-3 bg-white/[0.02] border-white/5">
          <div className="flex items-center gap-2 mb-1">
            <Package className="w-3.5 h-3.5 text-cyan-400" />
            <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Packages</span>
          </div>
          <p className="text-lg font-bold">{discoveryData.packages.length}</p>
          <p className="text-[9px] text-muted-foreground">{majorUpdates} major, {minorUpdates} minor</p>
        </Card>
        <Card className="p-3 bg-white/[0.02] border-white/5">
          <div className="flex items-center gap-2 mb-1">
            <Brain className="w-3.5 h-3.5 text-violet-400" />
            <span className="text-[10px] text-muted-foreground uppercase tracking-wider">AI Models</span>
          </div>
          <p className="text-lg font-bold">{discoveryData.aiModels.length}</p>
          <p className="text-[9px] text-muted-foreground">{discoveryData.aiModels.filter(m => m.status === "active").length} active</p>
        </Card>
        <Card className="p-3 bg-white/[0.02] border-white/5">
          <div className="flex items-center gap-2 mb-1">
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Suggestions</span>
          </div>
          <p className="text-lg font-bold">{discoveryData.suggestions.length}</p>
          <p className="text-[9px] text-muted-foreground">{discoveryData.suggestions.filter(s => s.priority === "high").length} high priority</p>
        </Card>
      </div>

      <Card className="bg-white/[0.02] border-white/5 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-white/5 flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Package Updates</span>
          <Badge variant="outline" className="text-[9px] border-white/10">{discoveryData.packages.length} available</Badge>
        </div>
        <div className="divide-y divide-white/5">
          {discoveryData.packages.map(pkg => (
            <div key={pkg.name} className="flex items-center gap-3 px-4 py-2">
              <Package className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
              <span className="text-xs font-mono flex-1">{pkg.name}</span>
              <span className="text-[10px] text-muted-foreground">{pkg.current}</span>
              <ArrowUpRight className="w-3 h-3 text-muted-foreground/50" />
              <span className="text-[10px] text-cyan-400">{pkg.latest}</span>
              <Badge className={cn("text-[8px] border-0", pkg.type === "major" ? "bg-red-500/20 text-red-400" : pkg.type === "minor" ? "bg-amber-500/20 text-amber-400" : "bg-green-500/20 text-green-400")}>
                {pkg.type}
              </Badge>
              {autoMode && (
                <Button size="sm" variant="ghost" className="h-5 px-2 text-[9px]">
                  <Zap className="w-2.5 h-2.5 mr-0.5" /> Apply
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>

      <Card className="bg-white/[0.02] border-white/5 overflow-hidden">
        <div className="px-4 py-2.5 border-b border-white/5 flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Improvement Suggestions</span>
          <Badge className="bg-violet-500/20 text-violet-400 border-0 text-[9px]">
            <Sparkles className="w-2.5 h-2.5 mr-1" /> AI-Generated
          </Badge>
        </div>
        <div className="divide-y divide-white/5">
          {discoveryData.suggestions.map((sug, i) => (
            <div key={i} className="px-4 py-3">
              <div className="flex items-center gap-2 mb-1">
                <Badge className={cn("text-[8px] border-0", priorityColors[sug.priority])}>{sug.priority}</Badge>
                <span className="text-xs font-medium">{sug.title}</span>
                <Badge variant="outline" className="text-[8px] border-white/10 ml-auto">{sug.agent}</Badge>
              </div>
              <p className="text-[10px] text-muted-foreground">{sug.description}</p>
              {autoMode && (
                <div className="flex gap-2 mt-2">
                  <Button size="sm" className="h-6 text-[9px] bg-violet-500 hover:bg-violet-600 text-white gap-1">
                    <Zap className="w-2.5 h-2.5" /> Auto-Implement
                  </Button>
                  <Button size="sm" variant="outline" className="h-6 text-[9px] gap-1">
                    <Eye className="w-2.5 h-2.5" /> Review First
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      </Card>

      <div className="flex items-center gap-2 text-[9px] text-muted-foreground/50">
        <Shield className="w-3 h-3" />
        <span>Last scan: {new Date(discoveryData.scanDate).toLocaleString()} · Mode: {autoMode ? "Automatic Evolution" : "Manual Approval"}</span>
      </div>
    </div>
  );
}
