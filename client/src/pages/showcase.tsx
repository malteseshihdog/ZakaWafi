import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sparkles, Globe, Shield, ShoppingCart, MessageSquare,
  Gamepad2, Smartphone, Brain, Rocket, Search, Play,
  Star, Download, Eye, Code2, Layers, Zap, Lock,
  Wifi, BarChart3, Camera, Music, Map, Heart,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Link } from "wouter";

const templates = [
  {
    id: "sky-blue-super-app",
    name: "Sky Blue Super-App",
    description: "Full-stack super-app with payments, chat, ride-sharing, and food delivery modules. Built with React Native + Node.js.",
    category: "mobile",
    techStack: ["React Native", "Node.js", "PostgreSQL", "Stripe", "Socket.io"],
    stars: 847,
    downloads: 2340,
    icon: Smartphone,
    gradient: "from-sky-500 to-blue-600",
    complexity: "Ultra",
    agents: ["ceo", "frontend", "backend", "devops", "qa", "security"],
  },
  {
    id: "encrypted-vpn",
    name: "Encrypted VPN Platform",
    description: "Military-grade VPN with WireGuard protocol, zero-log policy, kill switch, and multi-hop routing. Full admin dashboard.",
    category: "security",
    techStack: ["Go", "WireGuard", "React", "PostgreSQL", "Docker"],
    stars: 623,
    downloads: 1890,
    icon: Lock,
    gradient: "from-red-500 to-rose-600",
    complexity: "Ultra",
    agents: ["ceo", "backend", "security", "devops"],
  },
  {
    id: "ecommerce-platform",
    name: "NeoCommerce Platform",
    description: "AI-powered e-commerce with product recommendations, inventory management, multi-vendor support, and Stripe checkout.",
    category: "fullstack",
    techStack: ["Next.js", "Prisma", "Stripe", "Redis", "Tailwind"],
    stars: 1203,
    downloads: 4560,
    icon: ShoppingCart,
    gradient: "from-emerald-500 to-green-600",
    complexity: "Pro",
    agents: ["ceo", "frontend", "backend", "devops"],
  },
  {
    id: "ai-chat-platform",
    name: "AI Chat Platform",
    description: "Multi-model AI chatbot with Gemini, GPT-4o, Claude support. RAG pipeline, conversation memory, and real-time streaming.",
    category: "ai",
    techStack: ["React", "FastAPI", "LangChain", "Pinecone", "WebSocket"],
    stars: 956,
    downloads: 3210,
    icon: MessageSquare,
    gradient: "from-violet-500 to-purple-600",
    complexity: "Pro",
    agents: ["ceo", "frontend", "backend", "qa"],
  },
  {
    id: "3d-game-starter",
    name: "CyberQuest 3D Game",
    description: "Multiplayer 3D game with physics engine, procedural terrain, real-time combat, and leaderboard system.",
    category: "3d-game",
    techStack: ["Three.js", "Cannon.js", "WebSocket", "GLSL", "Node.js"],
    stars: 445,
    downloads: 980,
    icon: Gamepad2,
    gradient: "from-orange-500 to-amber-600",
    complexity: "Ultra",
    agents: ["ceo", "frontend", "3d-artist", "backend", "asset"],
  },
  {
    id: "social-dashboard",
    name: "Social Media Dashboard",
    description: "Analytics dashboard for Instagram, Twitter, TikTok with AI-powered content scheduling, engagement tracking, and competitor analysis.",
    category: "fullstack",
    techStack: ["React", "Express", "MongoDB", "Chart.js", "OAuth2"],
    stars: 712,
    downloads: 2100,
    icon: BarChart3,
    gradient: "from-pink-500 to-rose-600",
    complexity: "Pro",
    agents: ["ceo", "frontend", "backend"],
  },
  {
    id: "health-tracker",
    name: "HealthTrack Mobile",
    description: "Cross-platform health app with wearable sync, nutrition tracking, workout plans, and AI health insights.",
    category: "mobile",
    techStack: ["Flutter", "Dart", "Firebase", "TensorFlow Lite", "HealthKit"],
    stars: 534,
    downloads: 1670,
    icon: Heart,
    gradient: "from-red-400 to-pink-500",
    complexity: "Pro",
    agents: ["ceo", "frontend", "backend", "qa"],
  },
  {
    id: "music-streaming",
    name: "WaveStream Audio",
    description: "Music streaming platform with real-time audio processing, playlist AI, social sharing, and artist dashboard.",
    category: "fullstack",
    techStack: ["React", "Node.js", "FFmpeg", "Redis", "AWS S3"],
    stars: 389,
    downloads: 890,
    icon: Music,
    gradient: "from-cyan-500 to-teal-600",
    complexity: "Ultra",
    agents: ["ceo", "frontend", "backend", "devops", "asset"],
  },
  {
    id: "geo-navigator",
    name: "GeoNavigator Pro",
    description: "Real-time navigation app with offline maps, traffic prediction, EV charging stations, and AR street view.",
    category: "mobile",
    techStack: ["Flutter", "Mapbox", "TensorFlow", "GraphQL", "PostgreSQL"],
    stars: 267,
    downloads: 740,
    icon: Map,
    gradient: "from-blue-400 to-indigo-600",
    complexity: "Ultra",
    agents: ["ceo", "frontend", "backend", "3d-artist"],
  },
  {
    id: "wafi-chat",
    name: "WafiChat — WhatsApp Clone",
    description: "Full WhatsApp clone with end-to-end encryption, real-time messaging, voice/video calls, status stories, group chats, media sharing, and read receipts. Built for production scale.",
    category: "fullstack",
    techStack: ["React", "Node.js", "Socket.io", "PostgreSQL", "WebRTC", "Redis"],
    stars: 1842,
    downloads: 5670,
    icon: MessageSquare,
    gradient: "from-green-500 to-emerald-600",
    complexity: "Ultra",
    agents: ["ceo", "frontend", "backend", "devops", "qa", "security", "asset"],
  },
];

const categories = [
  { id: "all", label: "All Templates", icon: Layers },
  { id: "fullstack", label: "Full-Stack", icon: Globe },
  { id: "mobile", label: "Mobile", icon: Smartphone },
  { id: "ai", label: "AI / ML", icon: Brain },
  { id: "3d-game", label: "3D Games", icon: Gamepad2 },
  { id: "security", label: "Security", icon: Shield },
];

const complexityColors: Record<string, string> = {
  Free: "bg-green-500/20 text-green-400",
  Pro: "bg-cyan-500/20 text-cyan-400",
  Ultra: "bg-violet-500/20 text-violet-400",
};

export default function ShowcasePage() {
  const [activeCategory, setActiveCategory] = useState("all");
  const [search, setSearch] = useState("");

  const filtered = templates.filter(t => {
    if (activeCategory !== "all" && t.category !== activeCategory) return false;
    if (search && !t.name.toLowerCase().includes(search.toLowerCase()) && !t.description.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight neon-cyan" data-testid="text-showcase-title">Production Templates</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Pre-built, production-ready app templates — click to deploy with ZakaWafi AI agents
          </p>
        </div>
        <Badge className="bg-violet-500/20 text-violet-400 border-0 text-xs">
          {templates.length} Templates
        </Badge>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search templates..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-10 bg-white/[0.03] border-white/10"
            data-testid="input-search-templates"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {categories.map(cat => (
            <Button
              key={cat.id}
              size="sm"
              variant={activeCategory === cat.id ? "default" : "outline"}
              onClick={() => setActiveCategory(cat.id)}
              className={cn("text-xs h-8 gap-1.5", activeCategory === cat.id && "bg-cyan-500 hover:bg-cyan-600 text-black")}
              data-testid={`filter-${cat.id}`}
            >
              <cat.icon className="w-3 h-3" />
              {cat.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map(template => (
          <Card
            key={template.id}
            className="overflow-hidden border-white/5 bg-white/[0.02] hover:border-white/15 transition-all group"
            data-testid={`template-${template.id}`}
          >
            <div className={cn("h-2 bg-gradient-to-r", template.gradient)} />
            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className={cn("w-11 h-11 rounded-xl flex items-center justify-center bg-gradient-to-br", template.gradient)}>
                    <template.icon className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold">{template.name}</h3>
                    <Badge className={cn("text-[9px] border-0 mt-0.5", complexityColors[template.complexity])}>
                      {template.complexity}
                    </Badge>
                  </div>
                </div>
                <div className="flex items-center gap-1 text-yellow-400">
                  <Star className="w-3 h-3 fill-current" />
                  <span className="text-[10px]">{template.stars}</span>
                </div>
              </div>

              <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3">{template.description}</p>

              <div className="flex flex-wrap gap-1">
                {template.techStack.slice(0, 4).map(tech => (
                  <Badge key={tech} variant="outline" className="text-[9px] border-white/10 px-1.5 py-0">{tech}</Badge>
                ))}
                {template.techStack.length > 4 && (
                  <Badge variant="outline" className="text-[9px] border-white/10 px-1.5 py-0">+{template.techStack.length - 4}</Badge>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/5">
                <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
                  <span className="flex items-center gap-1"><Download className="w-3 h-3" />{template.downloads}</span>
                  <span className="flex items-center gap-1"><Zap className="w-3 h-3" />{template.agents.length} agents</span>
                </div>
                <Link href={`/orchestrator?idea=${encodeURIComponent(`Build a ${template.name}: ${template.description}`)}`}>
                  <Button size="sm" className="h-7 text-xs gap-1.5 bg-gradient-to-r from-cyan-500 to-violet-500 hover:from-cyan-600 hover:to-violet-600 text-white" data-testid={`deploy-${template.id}`}>
                    <Play className="w-3 h-3" /> Deploy
                  </Button>
                </Link>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-16">
          <Search className="w-10 h-10 text-muted-foreground/20 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">No templates match your search</p>
        </div>
      )}
    </div>
  );
}
