import { useState } from "react";
import { Link } from "wouter";
import { useAuth } from "@/contexts/auth";
import { SUBSCRIPTION_TIERS } from "@shared/schema";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import {
  Check, Zap, Brain, Rocket, Star, ChevronRight,
  Shield, Globe, Cpu, Layers, Loader2, CreditCard,
} from "lucide-react";
import { cn } from "@/lib/utils";

const tierIcons = {
  free: Globe,
  pro: Zap,
  ultra: Brain,
};

const tierGlows = {
  free: "hover:border-border/50",
  pro: "hover:border-cyan-400/40 hover:shadow-[0_0_30px_hsl(185_100%_50%/0.1)]",
  ultra: "hover:border-violet-400/40 hover:shadow-[0_0_30px_hsl(265_80%_65%/0.1)]",
};

export default function PricingPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [loadingTier, setLoadingTier] = useState<string | null>(null);
  const [annual, setAnnual] = useState(false);

  const { data: stripeStatus } = useQuery<{ configured: boolean }>({
    queryKey: ["/api/stripe/status"],
  });

  const { data: productsData } = useQuery<{ data: Array<{ id: string; name: string; prices: Array<{ id: string; unit_amount: number; metadata?: any }> }> }>({
    queryKey: ["/api/stripe/products"],
  });

  const currentTier = user?.subscriptionTier || "free";

  // Find real Stripe price ID for a tier from synced products
  const getPriceId = (tier: string): string | undefined => {
    if (!productsData?.data) return undefined;
    for (const product of productsData.data) {
      const productTier = (product as any).metadata?.tier;
      if (productTier === tier && product.prices?.length) {
        return product.prices[0].id;
      }
    }
    return undefined;
  };

  const handleUpgrade = async (tier: string) => {
    if (!user) {
      toast({ title: "Login required", description: "Please sign in to upgrade", variant: "destructive" });
      return;
    }
    if (!stripeStatus?.configured) {
      toast({
        title: "Stripe not configured",
        description: "The administrator needs to connect Stripe to enable payments.",
        variant: "destructive",
      });
      return;
    }
    setLoadingTier(tier);
    try {
      const realPriceId = getPriceId(tier);
      const r = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier, ...(realPriceId ? { priceId: realPriceId } : {}) }),
      });
      const d = await r.json();
      if (d.url) {
        window.location.href = d.url;
      } else {
        throw new Error(d.error || "Could not start checkout");
      }
    } catch (e: any) {
      toast({ title: "Checkout failed", description: e.message, variant: "destructive" });
    } finally {
      setLoadingTier(null);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b border-border/30 bg-card/50 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/">
            <div className="flex items-center gap-2 cursor-pointer">
              <Brain className="w-5 h-5 text-primary" />
              <span className="font-bold text-sm neon-cyan">ZakaWafi</span>
            </div>
          </Link>
          {user ? (
            <div className="flex items-center gap-3">
              <Badge variant="outline" className={cn("text-[9px]", SUBSCRIPTION_TIERS[currentTier as keyof typeof SUBSCRIPTION_TIERS]?.badge)}>
                {SUBSCRIPTION_TIERS[currentTier as keyof typeof SUBSCRIPTION_TIERS]?.name} Plan
              </Badge>
              <Link href="/settings">
                <Button variant="ghost" size="sm" className="text-xs h-7">Billing Settings</Button>
              </Link>
            </div>
          ) : (
            <Link href="/login">
              <Button size="sm" className="text-xs h-7">Sign In</Button>
            </Link>
          )}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-16">
        {/* Hero */}
        <div className="text-center mb-12">
          <Badge variant="outline" className="mb-4 text-[10px] border-primary/30 text-primary">
            <Star className="w-3 h-3 mr-1" /> Monetization
          </Badge>
          <h1 className="text-4xl font-bold mb-4">
            <span className="neon-cyan">Build</span> without limits
          </h1>
          <p className="text-muted-foreground text-sm max-w-xl mx-auto leading-relaxed">
            From a single web app to a full AI-powered software factory. Pick the plan that fits your ambition.
          </p>

          {/* Annual toggle */}
          <div className="flex items-center justify-center gap-3 mt-6">
            <span className={cn("text-xs", !annual ? "text-foreground" : "text-muted-foreground")}>Monthly</span>
            <button
              onClick={() => setAnnual(a => !a)}
              data-testid="toggle-annual-billing"
              className={cn(
                "relative w-10 h-5 rounded-full transition-colors",
                annual ? "bg-primary" : "bg-muted"
              )}
            >
              <div className={cn("absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform",
                annual ? "translate-x-5" : "translate-x-0.5")} />
            </button>
            <span className={cn("text-xs", annual ? "text-foreground" : "text-muted-foreground")}>
              Annual <Badge variant="outline" className="text-[8px] border-green-400/30 text-green-400 ml-1">Save 20%</Badge>
            </span>
          </div>
        </div>

        {/* Pricing cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-16">
          {(Object.entries(SUBSCRIPTION_TIERS) as Array<[keyof typeof SUBSCRIPTION_TIERS, typeof SUBSCRIPTION_TIERS[keyof typeof SUBSCRIPTION_TIERS]]>).map(([tierKey, tier]) => {
            const Icon = tierIcons[tierKey];
            const isCurrentTier = currentTier === tierKey;
            const price = annual ? Math.round(tier.price * 0.8) : tier.price;
            const isPro = tierKey === "pro";
            const isUltra = tierKey === "ultra";

            return (
              <Card key={tierKey}
                data-testid={`pricing-card-${tierKey}`}
                className={cn(
                  "relative border border-border/30 p-6 transition-all duration-300",
                  tierGlows[tierKey],
                  isPro && "border-cyan-400/20 bg-gradient-to-b from-cyan-950/20 to-card",
                  isUltra && "border-violet-400/20 bg-gradient-to-b from-violet-950/20 to-card"
                )}
              >
                {isPro && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <Badge className="bg-primary text-primary-foreground text-[9px] px-2">Most Popular</Badge>
                  </div>
                )}
                {isUltra && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <Badge className="bg-violet-500 text-white text-[9px] px-2">Full Power</Badge>
                  </div>
                )}

                {/* Tier header */}
                <div className="flex items-center gap-3 mb-4">
                  <div className={cn("w-9 h-9 rounded-lg flex items-center justify-center border",
                    isPro ? "bg-cyan-400/10 border-cyan-400/20" :
                      isUltra ? "bg-violet-400/10 border-violet-400/20" :
                        "bg-muted/30 border-border/30"
                  )}>
                    <Icon className={cn("w-4.5 h-4.5", tier.color)} />
                  </div>
                  <div>
                    <h3 className={cn("font-bold text-sm", tier.color)}>{tier.name}</h3>
                    <p className="text-[10px] text-muted-foreground">{tier.description}</p>
                  </div>
                </div>

                {/* Price */}
                <div className="mb-6">
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-bold">${price}</span>
                    {price > 0 && <span className="text-muted-foreground text-xs">/mo</span>}
                    {price === 0 && <span className="text-muted-foreground text-xs">forever</span>}
                  </div>
                  {annual && price > 0 && (
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      Billed ${price * 12}/yr (save ${(tier.price - price) * 12}/yr)
                    </p>
                  )}
                </div>

                {/* Features */}
                <ul className="space-y-2 mb-6">
                  {tier.features.map(f => (
                    <li key={f} className="flex items-start gap-2 text-xs text-muted-foreground">
                      <Check className={cn("w-3.5 h-3.5 flex-shrink-0 mt-0.5", tier.color)} />
                      {f}
                    </li>
                  ))}
                </ul>

                {/* CTA */}
                {isCurrentTier ? (
                  <Button variant="outline" className="w-full h-9 text-xs gap-2 border-border/40" disabled
                    data-testid={`button-current-${tierKey}`}>
                    <Check className="w-3.5 h-3.5" /> Current Plan
                  </Button>
                ) : tierKey === "free" ? (
                  !user ? (
                    <Link href="/login">
                      <Button variant="outline" className="w-full h-9 text-xs" data-testid="button-get-free">
                        Get Started Free <ChevronRight className="w-3.5 h-3.5 ml-1" />
                      </Button>
                    </Link>
                  ) : (
                    <Button variant="outline" className="w-full h-9 text-xs" disabled data-testid="button-downgrade-free">
                      Downgrade via Billing Portal
                    </Button>
                  )
                ) : (
                  <Button
                    className={cn("w-full h-9 text-xs gap-2",
                      isPro ? "bg-primary hover:bg-primary/90 text-primary-foreground" :
                        "bg-violet-600 hover:bg-violet-500 text-white"
                    )}
                    onClick={() => handleUpgrade(tierKey)}
                    disabled={loadingTier === tierKey}
                    data-testid={`button-upgrade-${tierKey}`}
                  >
                    {loadingTier === tierKey ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CreditCard className="w-3.5 h-3.5" />
                    )}
                    {loadingTier === tierKey ? "Redirecting..." : `Upgrade to ${tier.name}`}
                  </Button>
                )}
              </Card>
            );
          })}
        </div>

        {/* Feature comparison table */}
        <div className="glow-card rounded-xl p-6">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground mb-6 flex items-center gap-2">
            <Layers className="w-4 h-4" /> Feature Comparison
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border/20">
                  <th className="text-left py-2 pr-4 text-muted-foreground font-medium">Feature</th>
                  {Object.values(SUBSCRIPTION_TIERS).map(t => (
                    <th key={t.name} className={cn("py-2 px-4 text-center font-semibold", t.color)}>{t.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  ["Web Apps", "1/mo", "Unlimited", "Unlimited"],
                  ["Mobile Apps (Flutter)", "—", "✓", "✓"],
                  ["3D Game / Asset Gen", "—", "✓", "✓"],
                  ["GitHub Integration", "—", "✓", "✓"],
                  ["Fastlane CI/CD", "—", "✓", "✓"],
                  ["4K Streaming Module", "—", "—", "✓"],
                  ["eSIM Integration", "—", "—", "✓"],
                  ["Dedicated CEO Agent", "—", "—", "✓"],
                  ["Private Projects", "—", "✓", "✓"],
                  ["Priority AI Access", "—", "✓", "✓"],
                  ["SLA Guarantee", "—", "—", "99.9%"],
                ].map(([feat, ...vals]) => (
                  <tr key={feat as string} className="border-b border-border/10 hover:bg-white/2">
                    <td className="py-2 pr-4 text-muted-foreground">{feat}</td>
                    {vals.map((v, i) => (
                      <td key={i} className="py-2 px-4 text-center">
                        {v === "✓" ? <Check className="w-3.5 h-3.5 text-green-400 mx-auto" /> :
                          v === "—" ? <span className="text-muted-foreground/30">—</span> :
                            <span className="text-foreground/70">{v}</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Trust badges */}
        <div className="flex items-center justify-center gap-8 mt-12 flex-wrap">
          {[
            { icon: Shield, text: "Secure payments via Stripe" },
            { icon: Cpu, text: "Gemini 2.5 Pro powered" },
            { icon: Rocket, text: "Cancel anytime" },
          ].map(({ icon: Icon, text }) => (
            <div key={text} className="flex items-center gap-2 text-[10px] text-muted-foreground/60">
              <Icon className="w-3.5 h-3.5" /> {text}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
