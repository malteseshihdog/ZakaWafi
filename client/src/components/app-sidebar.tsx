import { useLocation, Link } from "wouter";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
} from "@/components/ui/sidebar";
import {
  LayoutDashboard,
  Brain,
  Code2,
  Box,
  Rocket,
  FolderKanban,
  Settings,
  Zap,
  ChevronRight,
  Plug,
  Smartphone,
  Cpu,
  CreditCard,
  LogOut,
  User,
  Star,
  Shield,
  Sparkles,
  ListChecks,
  Layers,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/auth";
import { SUBSCRIPTION_TIERS } from "@shared/schema";
import { useToast } from "@/hooks/use-toast";

const navItems = [
  {
    group: "Core",
    items: [
      { title: "Dashboard", url: "/", icon: LayoutDashboard, badge: null },
      { title: "Orchestrator", url: "/orchestrator", icon: Brain, badge: "CEO" },
      { title: "Projects", url: "/projects", icon: FolderKanban, badge: null },
    ],
  },
  {
    group: "Workspace",
    items: [
      { title: "Code Editor", url: "/editor", icon: Code2, badge: null },
      { title: "3D Workspace", url: "/workspace", icon: Box, badge: "3D" },
      { title: "Engine", url: "/engine", icon: Cpu, badge: "NEW" },
      { title: "Pipeline", url: "/pipeline", icon: ListChecks, badge: "ASP" },
    ],
  },
  {
    group: "Deploy",
    items: [
      { title: "Publishing", url: "/publishing", icon: Rocket, badge: null },
      { title: "Fastlane", url: "/fastlane", icon: Smartphone, badge: "CI/CD" },
      { title: "Showcase", url: "/showcase", icon: Layers, badge: "NEW" },
    ],
  },
  {
    group: "Config",
    items: [
      { title: "Integrations", url: "/integrations", icon: Plug, badge: null },
      { title: "Pricing", url: "/pricing", icon: CreditCard, badge: null },
      { title: "Settings", url: "/settings", icon: Settings, badge: null },
    ],
  },
];

export function AppSidebar() {
  const [location] = useLocation();
  const { user, logout } = useAuth();
  const { toast } = useToast();

  const currentTier = user?.subscriptionTier || "free";
  const tierInfo = SUBSCRIPTION_TIERS[currentTier as keyof typeof SUBSCRIPTION_TIERS];
  const isAdmin = (user as any)?.role === "admin";

  const handleLogout = async () => {
    await logout();
    toast({ title: "Signed out", description: "See you next time!" });
  };

  return (
    <Sidebar>
      <SidebarHeader className="px-4 py-5">
        <div className="flex items-center gap-3">
          <div className="relative w-9 h-9 flex-shrink-0">
            <div className="absolute inset-0 rounded-md bg-primary/20 border border-primary/40 flex items-center justify-center">
              <Zap className="w-5 h-5 text-primary" />
            </div>
            <div className="absolute inset-0 rounded-md border border-primary/20 animate-glow-pulse" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-bold tracking-widest text-primary neon-cyan leading-none">
              ZAKAWAFI
            </span>
            <span className="text-[10px] text-muted-foreground tracking-wider uppercase mt-0.5">
              AI Software Factory
            </span>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent>
        {navItems.map((group) => (
          <SidebarGroup key={group.group}>
            <SidebarGroupLabel className="text-[10px] tracking-widest uppercase text-muted-foreground/60 px-3 mb-1">
              {group.group}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const isActive = location === item.url || (item.url !== "/" && location.startsWith(item.url));
                  return (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton
                        asChild
                        data-active={isActive}
                        className={cn(
                          "group relative flex items-center gap-3 px-3 py-2 rounded-md transition-all duration-200",
                          isActive
                            ? "bg-primary/10 text-primary border border-primary/25"
                            : "text-sidebar-foreground"
                        )}
                      >
                        <Link href={item.url} data-testid={`nav-${item.title.toLowerCase().replace(" ", "-")}`}>
                          <item.icon
                            className={cn(
                              "w-4 h-4 flex-shrink-0 transition-colors",
                              isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                            )}
                          />
                          <span className={cn("text-sm flex-1", isActive ? "font-medium" : "")}>
                            {item.title}
                          </span>
                          {item.badge && (
                            <Badge
                              variant="outline"
                              className="text-[9px] px-1.5 py-0 h-4 border-primary/30 text-primary/80 bg-primary/5"
                            >
                              {item.badge}
                            </Badge>
                          )}
                          {isActive && (
                            <ChevronRight className="w-3 h-3 text-primary/60 ml-auto" />
                          )}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}

        {/* Admin link — only visible to admins */}
        {isAdmin && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-[10px] tracking-widest uppercase px-3 mb-1"
              style={{ color: "#f0a43280" }}>
              Admin
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    data-active={location === "/admin"}
                    className={cn(
                      "group relative flex items-center gap-3 px-3 py-2 rounded-md transition-all duration-200",
                      location === "/admin"
                        ? "border"
                        : ""
                    )}
                    style={location === "/admin"
                      ? { background: "#f0a43215", color: "#f0a432", borderColor: "#f0a43240" }
                      : { color: "#f0a432cc" }}
                  >
                    <Link href="/admin" data-testid="nav-admin">
                      <Shield className="w-4 h-4 flex-shrink-0" style={{ color: "#f0a432" }} />
                      <span className={cn("text-sm flex-1", location === "/admin" ? "font-medium" : "")}>
                        Admin Panel
                      </span>
                      <Badge variant="outline" className="text-[9px] px-1.5 py-0 h-4"
                        style={{ borderColor: "#f0a43240", color: "#f0a432" }}>
                        OWNER
                      </Badge>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter className="px-4 py-3 space-y-3">
        {/* User info */}
        {user ? (
          <div className="glass rounded-md p-3 space-y-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0">
                <User className="w-3.5 h-3.5 text-primary" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium truncate">{user.username}</p>
                <p className="text-[9px] text-muted-foreground truncate">{user.email}</p>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <Badge variant="outline" className={cn("text-[9px] px-1.5 py-0 h-4", tierInfo?.badge)}>
                <Star className="w-2.5 h-2.5 mr-1" />
                {tierInfo?.name}
              </Badge>
              <Button
                variant="ghost"
                size="sm"
                className="h-5 px-1.5 text-[9px] text-muted-foreground hover:text-foreground hover:bg-red-500/10 hover:text-red-400"
                onClick={handleLogout}
                data-testid="button-logout"
              >
                <LogOut className="w-2.5 h-2.5 mr-1" /> Sign out
              </Button>
            </div>
          </div>
        ) : (
          <Link href="/login">
            <Button size="sm" className="w-full h-7 text-xs" data-testid="button-sidebar-login">
              Sign In
            </Button>
          </Link>
        )}

        {/* System status */}
        <div className="glass rounded-md p-3">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-2 h-2 rounded-full bg-status-working animate-glow-pulse" />
            <span className="text-[10px] text-primary tracking-wider uppercase">System Online</span>
          </div>
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span>Agents Ready</span>
            <span className="text-primary font-mono">4/4</span>
          </div>
          <div className="mt-2 h-1 bg-muted rounded-full overflow-hidden">
            <div className="h-full w-full progress-shimmer rounded-full" />
          </div>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
