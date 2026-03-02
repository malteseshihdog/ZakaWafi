import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { StarField } from "@/components/StarField";
import Dashboard from "@/pages/dashboard";
import Orchestrator from "@/pages/orchestrator";
import Projects from "@/pages/projects";
import Editor from "@/pages/editor";
import Workspace from "@/pages/workspace";
import Publishing from "@/pages/publishing";
import SettingsPage from "@/pages/settings";
import Integrations from "@/pages/integrations";
import FastlanePage from "@/pages/fastlane";
import Engine from "@/pages/engine";
import LoginPage from "@/pages/login";
import PricingPage from "@/pages/pricing";
import AdminPage from "@/pages/admin";
import ShowcasePage from "@/pages/showcase";
import PipelinePage from "@/pages/pipeline";
import { useEffect } from "react";
import { Zap, Loader2 } from "lucide-react";
import { AuthProvider, useAuth } from "@/contexts/auth";
import { cn } from "@/lib/utils";

// Routes that don't require the sidebar shell
const PUBLIC_ROUTES = ["/login", "/pricing"];

function AppShell() {
  const { user, loading } = useAuth();
  const [location, setLocation] = useLocation();

  const isPublicRoute = PUBLIC_ROUTES.some(r => location.startsWith(r));

  useEffect(() => {
    // Only redirect after loading is complete, not on public routes
    if (!loading && !user && !isPublicRoute) {
      setLocation("/login");
    }
  }, [user, loading, isPublicRoute, setLocation]);

  // Full-screen loading spinner while checking session
  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
          <p className="text-xs text-muted-foreground">Initializing ZakaWafi…</p>
        </div>
      </div>
    );
  }

  // Public routes (login, pricing) — no sidebar
  if (isPublicRoute) {
    return (
      <Switch>
        <Route path="/login" component={LoginPage} />
        <Route path="/pricing" component={PricingPage} />
      </Switch>
    );
  }

  // Authenticated shell
  const style = {
    "--sidebar-width": "15rem",
    "--sidebar-width-icon": "3.5rem",
  };

  return (
    <SidebarProvider style={style as React.CSSProperties}>
      <div className="flex h-screen w-full relative z-10">
        <AppSidebar />
        <div className="flex flex-col flex-1 min-w-0">
          {location !== "/" && (
            <header className="flex items-center gap-3 px-4 py-2 border-b border-primary/10 bg-background/80 backdrop-blur-sm sticky top-0 z-50">
              <SidebarTrigger
                data-testid="button-sidebar-toggle"
                className="text-muted-foreground"
              />
              <div className="flex items-center gap-2 flex-1">
                <div className="h-px flex-1 bg-gradient-to-r from-primary/20 to-transparent" />
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5 px-3 py-1 rounded-md bg-primary/5 border border-primary/15">
                  <Zap className="w-3 h-3 text-primary animate-glow-pulse" />
                  <span className="text-[10px] font-mono text-primary tracking-wider">SYSTEM ACTIVE</span>
                </div>
              </div>
            </header>
          )}
          {location === "/" && (
            <header className="flex items-center gap-1.5 px-2 py-1 border-b border-border/10 bg-[hsl(232,22%,5%)] flex-shrink-0 sticky top-0 z-50">
              <SidebarTrigger
                data-testid="button-sidebar-toggle"
                className="text-muted-foreground h-7 w-7"
              />
            </header>
          )}
          <main className={cn("flex-1", location === "/" ? "overflow-hidden" : "overflow-auto")}>
            <Switch>
              <Route path="/" component={Dashboard} />
              <Route path="/orchestrator" component={Orchestrator} />
              <Route path="/projects" component={Projects} />
              <Route path="/editor" component={Editor} />
              <Route path="/workspace" component={Workspace} />
              <Route path="/publishing" component={Publishing} />
              <Route path="/integrations" component={Integrations} />
              <Route path="/fastlane" component={FastlanePage} />
              <Route path="/engine" component={Engine} />
              <Route path="/settings" component={SettingsPage} />
              <Route path="/showcase" component={ShowcasePage} />
              <Route path="/pipeline" component={PipelinePage} />
              <Route path="/admin" component={AdminPage} />
              <Route component={NotFound} />
            </Switch>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

function App() {
  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <StarField />
          <AppShell />
          <Toaster />
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
