import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/auth";
import { SUBSCRIPTION_TIERS, TIER_RANK } from "@shared/schema";
import type { SubscriptionTier } from "@shared/schema";
import { Lock, Zap, Star, ArrowRight, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

interface SubscriptionGateProps {
  /** Minimum tier required ("pro" | "ultra") */
  requiredTier: SubscriptionTier;
  /** Feature name shown in the lock screen */
  featureName: string;
  /** Short description of what the feature does */
  featureDescription?: string;
  /** The actual content to show when access is granted */
  children: React.ReactNode;
  /** Optional CSS class on the gate overlay */
  className?: string;
}

export function SubscriptionGate({
  requiredTier,
  featureName,
  featureDescription,
  children,
  className,
}: SubscriptionGateProps) {
  const { user } = useAuth();

  const currentTier = (user?.subscriptionTier as SubscriptionTier) || "free";
  const userRank = TIER_RANK[currentTier] ?? 0;
  const requiredRank = TIER_RANK[requiredTier] ?? 0;
  const hasAccess = userRank >= requiredRank;

  if (hasAccess) return <>{children}</>;

  const tierInfo = SUBSCRIPTION_TIERS[requiredTier];
  const isPro = requiredTier === "pro";

  return (
    <div className={cn("relative h-full min-h-[400px] flex items-center justify-center", className)}>
      {/* Blurred preview behind the gate */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-20 blur-sm scale-95">
        {children}
      </div>

      {/* Gate overlay */}
      <div className="relative z-10 flex flex-col items-center text-center gap-5 max-w-md px-8 py-10">
        {/* Lock icon */}
        <div className={cn(
          "w-16 h-16 rounded-2xl border flex items-center justify-center",
          isPro
            ? "bg-cyan-500/10 border-cyan-400/30"
            : "bg-violet-500/10 border-violet-400/30"
        )}>
          <Lock className={cn("w-7 h-7", isPro ? "text-cyan-400" : "text-violet-400")} />
        </div>

        {/* Required badge */}
        <Badge variant="outline" className={cn(
          "text-[10px] px-2 py-0.5 gap-1",
          isPro ? "border-cyan-400/30 text-cyan-400" : "border-violet-400/30 text-violet-400"
        )}>
          {isPro ? <Zap className="w-2.5 h-2.5" /> : <Star className="w-2.5 h-2.5" />}
          {tierInfo.name} Plan Required
        </Badge>

        {/* Feature name */}
        <div>
          <h2 className="text-xl font-bold mb-2">{featureName}</h2>
          {featureDescription && (
            <p className="text-sm text-muted-foreground leading-relaxed">{featureDescription}</p>
          )}
        </div>

        {/* What you get */}
        <div className="w-full rounded-xl border border-border/30 bg-card/60 p-4 text-left space-y-2">
          <p className="text-[10px] text-muted-foreground uppercase tracking-widest font-medium mb-3">
            {tierInfo.name} includes
          </p>
          {tierInfo.features.slice(0, 4).map((f) => (
            <div key={f} className="flex items-center gap-2 text-xs text-muted-foreground">
              <Sparkles className={cn("w-3 h-3 flex-shrink-0", isPro ? "text-cyan-400" : "text-violet-400")} />
              {f}
            </div>
          ))}
        </div>

        {/* CTA */}
        <div className="flex gap-3 w-full">
          <Link href="/pricing" className="flex-1">
            <Button
              className={cn(
                "w-full gap-2 h-10",
                isPro
                  ? "bg-primary hover:bg-primary/90 text-primary-foreground"
                  : "bg-violet-600 hover:bg-violet-500 text-white"
              )}
              data-testid={`button-upgrade-gate-${requiredTier}`}
            >
              <ArrowRight className="w-4 h-4" />
              Upgrade to {tierInfo.name} — ${tierInfo.price}/mo
            </Button>
          </Link>
        </div>

        {/* Current plan note */}
        {user && (
          <p className="text-[10px] text-muted-foreground">
            You are on the{" "}
            <span className={cn(SUBSCRIPTION_TIERS[currentTier].color, "font-medium")}>
              {SUBSCRIPTION_TIERS[currentTier].name}
            </span>{" "}
            plan.
          </p>
        )}
      </div>
    </div>
  );
}
