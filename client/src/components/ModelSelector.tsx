import { useQuery, useMutation } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sparkles,
  Brain,
  Cpu,
  Check,
  Zap,
  Shield,
  Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AI_MODELS, type AIModelId } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const modelIcons: Record<string, typeof Brain> = {
  "gemini-2.5-pro": Sparkles,
  "gpt-4o": Brain,
  "claude-4.6": Cpu,
};

const providerColors: Record<string, string> = {
  google: "text-cyan-400 bg-cyan-400/10 border-cyan-400/20",
  openai: "text-green-400 bg-green-400/10 border-green-400/20",
  anthropic: "text-violet-400 bg-violet-400/10 border-violet-400/20",
};

interface ModelData {
  models: Array<{ id: AIModelId; name: string; available: boolean; provider: string }>;
  defaultModel: AIModelId;
  buildMode: string;
}

interface ModelSelectorProps {
  isAdmin?: boolean;
  compact?: boolean;
}

export function ModelSelector({ isAdmin = false, compact = false }: ModelSelectorProps) {
  const { toast } = useToast();
  const { data, isLoading } = useQuery<ModelData>({ queryKey: ["/api/ai/models"] });

  const setDefaultMutation = useMutation({
    mutationFn: async (modelId: string) => {
      await apiRequest("POST", "/api/ai/default-model", { modelId });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ai/models"] });
      toast({ title: "Model Updated", description: "Default AI model changed" });
    },
  });

  const setBuildModeMutation = useMutation({
    mutationFn: async (mode: string) => {
      await apiRequest("POST", "/api/ai/build-mode", { mode });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ai/models"] });
      toast({ title: "Build Mode Updated" });
    },
  });

  if (isLoading || !data) {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground p-3">
        <Loader2 className="w-3 h-3 animate-spin" /> Loading models…
      </div>
    );
  }

  if (compact) {
    return (
      <div className="flex items-center gap-2" data-testid="model-selector-compact">
        {data.models.map(m => {
          const Icon = modelIcons[m.id] || Brain;
          const isDefault = m.id === data.defaultModel;
          return (
            <button
              key={m.id}
              onClick={() => isAdmin && m.available && setDefaultMutation.mutate(m.id)}
              className={cn(
                "flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[10px] font-medium transition-all border",
                m.available
                  ? isDefault
                    ? providerColors[m.provider]
                    : "border-white/10 hover:border-white/20 text-muted-foreground"
                  : "border-white/5 text-muted-foreground/30 cursor-not-allowed"
              )}
              disabled={!m.available || !isAdmin}
              data-testid={`model-${m.id}`}
            >
              <Icon className="w-3 h-3" />
              {m.name.split(" ")[0]}
              {isDefault && <Check className="w-2.5 h-2.5" />}
              {!m.available && <span className="text-[8px]">(key needed)</span>}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="model-selector">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">AI Model Configuration</h3>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={data.buildMode === "fast" ? "default" : "outline"}
            onClick={() => setBuildModeMutation.mutate("fast")}
            className={cn("text-xs h-7", data.buildMode === "fast" && "bg-cyan-500 hover:bg-cyan-600 text-black")}
            data-testid="build-mode-fast"
          >
            <Zap className="w-3 h-3 mr-1" /> Fast Build
          </Button>
          <Button
            size="sm"
            variant={data.buildMode === "precision" ? "default" : "outline"}
            onClick={() => setBuildModeMutation.mutate("precision")}
            className={cn("text-xs h-7", data.buildMode === "precision" && "bg-violet-500 hover:bg-violet-600 text-white")}
            data-testid="build-mode-precision"
          >
            <Shield className="w-3 h-3 mr-1" /> Precision
          </Button>
        </div>
      </div>

      <div className="grid gap-3">
        {data.models.map(m => {
          const modelInfo = AI_MODELS[m.id];
          const Icon = modelIcons[m.id] || Brain;
          const isDefault = m.id === data.defaultModel;

          return (
            <Card
              key={m.id}
              className={cn(
                "p-4 transition-all border cursor-pointer",
                m.available
                  ? isDefault
                    ? `${providerColors[m.provider]} shadow-lg`
                    : "border-white/10 bg-white/[0.02] hover:border-white/20"
                  : "border-white/5 bg-white/[0.01] opacity-50 cursor-not-allowed"
              )}
              onClick={() => isAdmin && m.available && setDefaultMutation.mutate(m.id)}
              data-testid={`model-card-${m.id}`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center", `bg-white/5`)}>
                    <Icon className={cn("w-5 h-5", providerColors[m.provider].split(" ")[0])} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium">{m.name}</p>
                      {isDefault && <Badge className="bg-white/10 text-[9px] border-0">Default</Badge>}
                      {!m.available && <Badge variant="outline" className="text-[9px] border-red-500/30 text-red-400">API Key Required</Badge>}
                    </div>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      ${modelInfo.costPer1kTokens}/1k tokens · {(modelInfo.maxTokens / 1000).toFixed(0)}K context · Best for: {modelInfo.bestFor.slice(0, 3).join(", ")}
                    </p>
                  </div>
                </div>
                {isDefault && m.available && <Check className="w-5 h-5 text-green-400" />}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
