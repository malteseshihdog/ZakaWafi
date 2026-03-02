import { useState, useCallback } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  LogIn, Layout, CreditCard, MessageSquare, Navigation,
  Image, BarChart3, Users, Search, Settings,
  ShoppingCart, Bell, Map, Calendar, FileText,
  GripVertical, Sparkles, Plus, Check, Loader2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

interface UIBlock {
  id: string;
  name: string;
  description: string;
  icon: typeof LogIn;
  category: "auth" | "layout" | "data" | "commerce" | "social";
  color: string;
  code: string;
}

const uiBlocks: UIBlock[] = [
  { id: "login-form", name: "Login Form", description: "Email + password with validation", icon: LogIn, category: "auth", color: "text-cyan-400", code: "LoginForm" },
  { id: "hero-section", name: "Hero Section", description: "Full-width hero with CTA", icon: Layout, category: "layout", color: "text-violet-400", code: "HeroSection" },
  { id: "pricing-table", name: "Pricing Table", description: "3-tier pricing comparison", icon: CreditCard, category: "commerce", color: "text-amber-400", code: "PricingTable" },
  { id: "chat-widget", name: "Chat Widget", description: "Real-time chat interface", icon: MessageSquare, category: "social", color: "text-green-400", code: "ChatWidget" },
  { id: "navbar", name: "Navigation Bar", description: "Responsive nav with mobile menu", icon: Navigation, category: "layout", color: "text-blue-400", code: "Navbar" },
  { id: "image-gallery", name: "Image Gallery", description: "Grid gallery with lightbox", icon: Image, category: "data", color: "text-pink-400", code: "ImageGallery" },
  { id: "dashboard-charts", name: "Analytics Charts", description: "Line, bar, pie chart combo", icon: BarChart3, category: "data", color: "text-orange-400", code: "DashboardCharts" },
  { id: "user-profile", name: "User Profile", description: "Avatar, stats, edit form", icon: Users, category: "auth", color: "text-teal-400", code: "UserProfile" },
  { id: "search-bar", name: "Search Bar", description: "Autocomplete with filters", icon: Search, category: "layout", color: "text-sky-400", code: "SearchBar" },
  { id: "settings-panel", name: "Settings Panel", description: "Toggle switches and selects", icon: Settings, category: "layout", color: "text-gray-400", code: "SettingsPanel" },
  { id: "cart-checkout", name: "Cart & Checkout", description: "Shopping cart with Stripe", icon: ShoppingCart, category: "commerce", color: "text-emerald-400", code: "CartCheckout" },
  { id: "notification-feed", name: "Notification Feed", description: "Real-time notification list", icon: Bell, category: "social", color: "text-red-400", code: "NotificationFeed" },
];

const categoryLabels: Record<string, string> = {
  auth: "Authentication",
  layout: "Layout",
  data: "Data Display",
  commerce: "Commerce",
  social: "Social",
};

interface DraggableBlocksProps {
  onBlockDrop?: (block: UIBlock) => void;
}

export function DraggableBlocks({ onBlockDrop }: DraggableBlocksProps) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [injecting, setInjecting] = useState<string | null>(null);
  const [injected, setInjected] = useState<Set<string>>(new Set());
  const { toast } = useToast();

  const handleInject = useCallback((block: UIBlock) => {
    setInjecting(block.id);
    setTimeout(() => {
      setInjecting(null);
      setInjected(prev => new Set([...prev, block.id]));
      toast({
        title: `${block.name} Injected`,
        description: `Component <${block.code} /> has been added to the project`,
      });
      onBlockDrop?.(block);
    }, 1500);
  }, [onBlockDrop, toast]);

  const categories = [...new Set(uiBlocks.map(b => b.category))];

  return (
    <div className="space-y-4" data-testid="draggable-blocks">
      <div className="flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-violet-400" />
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Component Library</h3>
        <Badge variant="outline" className="text-[9px] border-white/10 ml-auto">{uiBlocks.length} blocks</Badge>
      </div>

      {categories.map(cat => (
        <div key={cat}>
          <p className="text-[9px] text-muted-foreground/60 uppercase tracking-widest mb-1.5 px-1">{categoryLabels[cat]}</p>
          <div className="space-y-1">
            {uiBlocks.filter(b => b.category === cat).map(block => {
              const isInjecting = injecting === block.id;
              const isInjected = injected.has(block.id);
              const Icon = block.icon;

              return (
                <div
                  key={block.id}
                  draggable
                  onDragStart={() => setDragging(block.id)}
                  onDragEnd={() => setDragging(null)}
                  className={cn(
                    "flex items-center gap-2.5 p-2 rounded-lg border cursor-grab active:cursor-grabbing transition-all group",
                    dragging === block.id
                      ? "border-cyan-400/40 bg-cyan-400/5 scale-[1.02] shadow-lg"
                      : isInjected
                      ? "border-green-400/20 bg-green-400/[0.03]"
                      : "border-white/5 bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.04]"
                  )}
                  data-testid={`block-${block.id}`}
                >
                  <GripVertical className="w-3 h-3 text-muted-foreground/30 flex-shrink-0" />
                  <div className={cn("w-7 h-7 rounded-md flex items-center justify-center bg-white/5")}>
                    <Icon className={cn("w-3.5 h-3.5", block.color)} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-medium truncate">{block.name}</p>
                    <p className="text-[9px] text-muted-foreground truncate">{block.description}</p>
                  </div>
                  {isInjecting ? (
                    <Loader2 className="w-3.5 h-3.5 text-cyan-400 animate-spin flex-shrink-0" />
                  ) : isInjected ? (
                    <Check className="w-3.5 h-3.5 text-green-400 flex-shrink-0" />
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
                      onClick={(e) => { e.stopPropagation(); handleInject(block); }}
                      data-testid={`inject-${block.id}`}
                    >
                      <Plus className="w-3 h-3 text-cyan-400" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
