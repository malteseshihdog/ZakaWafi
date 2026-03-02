import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useAuth } from "@/contexts/auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  Brain, Mail, Lock, User, Zap, Eye, EyeOff,
  ArrowRight, Loader2, Link2, Copy, Check, Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

// ─── Schemas ──────────────────────────────────────────────────────────────────
const loginSchema = z.object({
  email: z.string().email("Valid email required"),
  password: z.string().min(1, "Password required"),
});
const registerSchema = z.object({
  email: z.string().email("Valid email required"),
  username: z.string().min(2, "At least 2 characters"),
  password: z.string().min(8, "At least 8 characters"),
  confirm: z.string(),
}).refine(d => d.password === d.confirm, { message: "Passwords don't match", path: ["confirm"] });
const magicSchema = z.object({ email: z.string().email("Valid email required") });

// ─── Login Form ───────────────────────────────────────────────────────────────
function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const { login } = useAuth();
  const { toast } = useToast();
  const [showPwd, setShowPwd] = useState(false);

  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = async (values: z.infer<typeof loginSchema>) => {
    try {
      await login(values.email, values.password);
      toast({ title: "Welcome back!", description: "Logged in successfully" });
      onSuccess();
    } catch (e: any) {
      toast({ title: "Login failed", description: e.message, variant: "destructive" });
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField control={form.control} name="email" render={({ field }) => (
          <FormItem>
            <FormLabel className="text-xs text-muted-foreground">Email</FormLabel>
            <FormControl>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                <Input {...field} type="email" placeholder="you@example.com"
                  data-testid="input-login-email"
                  className="pl-10 bg-background/50 border-border/40 h-10" />
              </div>
            </FormControl>
            <FormMessage />
          </FormItem>
        )} />
        <FormField control={form.control} name="password" render={({ field }) => (
          <FormItem>
            <FormLabel className="text-xs text-muted-foreground">Password</FormLabel>
            <FormControl>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                <Input {...field} type={showPwd ? "text" : "password"} placeholder="••••••••"
                  data-testid="input-login-password"
                  className="pl-10 pr-10 bg-background/50 border-border/40 h-10" />
                <button type="button" onClick={() => setShowPwd(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground/50 hover:text-foreground">
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </FormControl>
            <FormMessage />
          </FormItem>
        )} />
        <Button type="submit" className="w-full gap-2 h-10" disabled={form.formState.isSubmitting} data-testid="button-login-submit">
          {form.formState.isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
          {form.formState.isSubmitting ? "Signing in..." : "Sign In"}
        </Button>
      </form>
    </Form>
  );
}

// ─── Register Form ────────────────────────────────────────────────────────────
function RegisterForm({ onSuccess }: { onSuccess: () => void }) {
  const { register } = useAuth();
  const { toast } = useToast();
  const [showPwd, setShowPwd] = useState(false);

  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: "", username: "", password: "", confirm: "" },
  });

  const onSubmit = async (values: z.infer<typeof registerSchema>) => {
    try {
      await register(values.email, values.username, values.password);
      toast({ title: "Account created!", description: "Welcome to ZakaWafi" });
      onSuccess();
    } catch (e: any) {
      toast({ title: "Registration failed", description: e.message, variant: "destructive" });
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField control={form.control} name="email" render={({ field }) => (
          <FormItem>
            <FormLabel className="text-xs text-muted-foreground">Email</FormLabel>
            <FormControl>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                <Input {...field} type="email" placeholder="you@example.com"
                  data-testid="input-register-email"
                  className="pl-10 bg-background/50 border-border/40 h-10" />
              </div>
            </FormControl>
            <FormMessage />
          </FormItem>
        )} />
        <FormField control={form.control} name="username" render={({ field }) => (
          <FormItem>
            <FormLabel className="text-xs text-muted-foreground">Username</FormLabel>
            <FormControl>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                <Input {...field} placeholder="johndoe"
                  data-testid="input-register-username"
                  className="pl-10 bg-background/50 border-border/40 h-10" />
              </div>
            </FormControl>
            <FormMessage />
          </FormItem>
        )} />
        <FormField control={form.control} name="password" render={({ field }) => (
          <FormItem>
            <FormLabel className="text-xs text-muted-foreground">Password</FormLabel>
            <FormControl>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                <Input {...field} type={showPwd ? "text" : "password"} placeholder="Min. 8 characters"
                  data-testid="input-register-password"
                  className="pl-10 pr-10 bg-background/50 border-border/40 h-10" />
                <button type="button" onClick={() => setShowPwd(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground/50 hover:text-foreground">
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </FormControl>
            <FormMessage />
          </FormItem>
        )} />
        <FormField control={form.control} name="confirm" render={({ field }) => (
          <FormItem>
            <FormLabel className="text-xs text-muted-foreground">Confirm Password</FormLabel>
            <FormControl>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                <Input {...field} type="password" placeholder="Repeat password"
                  data-testid="input-register-confirm"
                  className="pl-10 bg-background/50 border-border/40 h-10" />
              </div>
            </FormControl>
            <FormMessage />
          </FormItem>
        )} />
        <Button type="submit" className="w-full gap-2 h-10" disabled={form.formState.isSubmitting} data-testid="button-register-submit">
          {form.formState.isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {form.formState.isSubmitting ? "Creating account..." : "Create Account"}
        </Button>
      </form>
    </Form>
  );
}

// ─── Magic Link Form ──────────────────────────────────────────────────────────
function MagicLinkForm() {
  const { requestMagicLink } = useAuth();
  const { toast } = useToast();
  const [magicUrl, setMagicUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const form = useForm<z.infer<typeof magicSchema>>({
    resolver: zodResolver(magicSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = async (values: z.infer<typeof magicSchema>) => {
    try {
      const result = await requestMagicLink(values.email);
      setMagicUrl(result.magicUrl);
      toast({ title: "Magic link generated!", description: "Copy the link below to log in" });
    } catch (e: any) {
      toast({ title: "Failed", description: e.message, variant: "destructive" });
    }
  };

  const copyLink = () => {
    if (magicUrl) {
      navigator.clipboard.writeText(magicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-4">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <FormField control={form.control} name="email" render={({ field }) => (
            <FormItem>
              <FormLabel className="text-xs text-muted-foreground">Email address</FormLabel>
              <FormControl>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
                  <Input {...field} type="email" placeholder="you@example.com"
                    data-testid="input-magic-email"
                    className="pl-10 bg-background/50 border-border/40 h-10" />
                </div>
              </FormControl>
              <FormMessage />
            </FormItem>
          )} />
          <Button type="submit" variant="outline" className="w-full gap-2 h-10 border-primary/30 text-primary hover:bg-primary/10"
            disabled={form.formState.isSubmitting} data-testid="button-magic-submit">
            {form.formState.isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />}
            {form.formState.isSubmitting ? "Generating..." : "Send Magic Link"}
          </Button>
        </form>
      </Form>

      {magicUrl && (
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2">
          <div className="flex items-center gap-2">
            <Zap className="w-3.5 h-3.5 text-primary" />
            <p className="text-[10px] font-semibold text-primary uppercase tracking-wider">Magic Link Ready</p>
          </div>
          <p className="text-[10px] text-muted-foreground">
            In production, this link is emailed. In dev mode, copy it manually:
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-[9px] bg-black/30 rounded px-2 py-1.5 font-mono break-all text-muted-foreground truncate">
              {magicUrl}
            </code>
            <Button size="sm" variant="outline" onClick={copyLink}
              className="h-7 flex-shrink-0 border-primary/20 text-primary hover:bg-primary/10"
              data-testid="button-copy-magic-link">
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            </Button>
          </div>
          <a href={magicUrl} className="block">
            <Button size="sm" className="w-full h-7 text-xs gap-1" data-testid="button-open-magic-link">
              <ArrowRight className="w-3 h-3" /> Open Link & Log In
            </Button>
          </a>
        </div>
      )}
    </div>
  );
}

// ─── Main Login Page ──────────────────────────────────────────────────────────
export default function LoginPage() {
  const [, setLocation] = useLocation();
  const { user } = useAuth();

  useEffect(() => {
    if (user) setLocation("/");
  }, [user, setLocation]);

  if (user) return null;

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4"
      style={{ background: "radial-gradient(ellipse 80% 50% at 50% -20%, hsl(185 100% 10% / 0.3), transparent)" }}>
      
      {/* Starfield background dots */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        {Array.from({ length: 60 }).map((_, i) => (
          <div key={i} className="absolute rounded-full bg-white/30 animate-glow-pulse"
            style={{
              width: Math.random() * 2 + 1, height: Math.random() * 2 + 1,
              left: `${Math.random() * 100}%`, top: `${Math.random() * 100}%`,
              animationDelay: `${Math.random() * 3}s`, animationDuration: `${2 + Math.random() * 3}s`,
            }}
          />
        ))}
      </div>

      <div className="w-full max-w-md relative">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-3 mb-3">
            <div className="w-12 h-12 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center">
              <Brain className="w-6 h-6 text-primary" />
            </div>
            <div>
              <h1 className="text-2xl font-bold neon-cyan tracking-tight">ZakaWafi</h1>
              <p className="text-[10px] text-muted-foreground uppercase tracking-widest">AI Software Factory</p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">Build apps at the speed of thought</p>
        </div>

        {/* Auth card */}
        <Card className="border-border/30 bg-card/80 backdrop-blur-lg p-6 shadow-2xl">
          <Tabs defaultValue="login">
            <TabsList className="grid grid-cols-3 mb-6 bg-background/50">
              <TabsTrigger value="login" data-testid="tab-login" className="text-xs">Sign In</TabsTrigger>
              <TabsTrigger value="register" data-testid="tab-register" className="text-xs">Register</TabsTrigger>
              <TabsTrigger value="magic" data-testid="tab-magic" className="text-xs">Magic Link</TabsTrigger>
            </TabsList>

            <TabsContent value="login">
              <div className="mb-4">
                <h2 className="text-sm font-semibold">Welcome back</h2>
                <p className="text-xs text-muted-foreground">Sign in to your ZakaWafi account</p>
              </div>
              <LoginForm onSuccess={() => setLocation("/")} />
            </TabsContent>

            <TabsContent value="register">
              <div className="mb-4">
                <h2 className="text-sm font-semibold">Create account</h2>
                <p className="text-xs text-muted-foreground">Start building AI-generated apps for free</p>
                <Badge variant="outline" className="mt-1.5 text-[9px] border-green-400/30 text-green-400">
                  Free tier — no credit card needed
                </Badge>
              </div>
              <RegisterForm onSuccess={() => setLocation("/")} />
            </TabsContent>

            <TabsContent value="magic">
              <div className="mb-4">
                <h2 className="text-sm font-semibold">Magic Link</h2>
                <p className="text-xs text-muted-foreground">Log in without a password — instant secure access</p>
              </div>
              <MagicLinkForm />
            </TabsContent>
          </Tabs>
        </Card>

        <p className="text-center text-[10px] text-muted-foreground/50 mt-4">
          By continuing you agree to our Terms of Service and Privacy Policy
        </p>
      </div>
    </div>
  );
}
