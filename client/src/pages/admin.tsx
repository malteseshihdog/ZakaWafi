import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from "recharts";
import {
  Users, FolderKanban, DollarSign, Zap, Shield, TrendingUp,
  Activity, Database, AlertTriangle, CheckCircle2, Clock,
  Ban, ArrowUpCircle, Eye, ChevronRight, Cpu, HardDrive,
  RefreshCw, Star, Crown, ExternalLink,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/auth";
import { useLocation } from "wouter";

// ─── Dark Titanium Palette ────────────────────────────────────────────────────
const TI = {
  bg: "#0a0c12",
  card: "#10131d",
  cardAlt: "#13172280",
  border: "#232b42",
  borderGlow: "#3a4a7044",
  text: "#c2cce0",
  textMuted: "#6a7899",
  accent: "#4a8fff",
  accentGlow: "#4a8fff22",
  amber: "#f0a432",
  amberGlow: "#f0a43222",
  green: "#38d9a9",
  red: "#f05252",
  violet: "#a78bfa",
};

const CHART_COLORS = [TI.accent, TI.amber, TI.green, TI.violet, TI.red];

// ─── Types ────────────────────────────────────────────────────────────────────
interface AdminStats {
  totalUsers: number;
  totalProjects: number;
  totalBuilds: number;
  estimatedRevenue: number;
  activeUsers: number;
  suspendedUsers: number;
  tierCounts: Array<{ tier: string; count: number }>;
  totalTokensUsed: number;
  userGrowth: Array<{ week: string; newUsers: number }>;
  projectStatuses: Array<{ status: string; count: number }>;
}

interface AdminUser {
  id: string;
  username: string;
  email: string;
  role: string;
  subscriptionTier: string;
  subscriptionStatus: string;
  stripeCustomerId: string | null;
  createdAt: string;
  projectCount: number;
}

interface AdminProject {
  id: string;
  name: string;
  type: string;
  status: string;
  progress: number;
  createdAt: string;
  userId: string | null;
  ownerUsername: string | null;
  ownerEmail: string | null;
}

interface ApiUsageData {
  summary: Array<{ model: string; endpoint: string | null; totalTokens: number; callCount: number }>;
  topUsers: Array<{ userId: string | null; username: string | null; totalTokens: number; callCount: number }>;
  diskUsageMB: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const statusColor: Record<string, string> = {
  active: TI.green, suspended: TI.red, pending: TI.amber,
  running: TI.accent, completed: TI.green, failed: TI.red,
  initializing: TI.amber, building: TI.accent,
};

const tierBadgeStyle: Record<string, React.CSSProperties> = {
  free: { color: "#6a7899", borderColor: "#2a3450" },
  pro: { color: TI.accent, borderColor: "#2a4a7040" },
  ultra: { color: TI.violet, borderColor: "#4a3a7040" },
  admin: { color: TI.amber, borderColor: "#5a3a0040" },
};

function formatDate(d: string) {
  return new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatWeek(w: string) {
  return new Date(w).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────
function KpiCard({ label, value, icon: Icon, color, sub }: {
  label: string; value: string | number; icon: React.ElementType; color: string; sub?: string;
}) {
  return (
    <div style={{ background: TI.card, border: `1px solid ${TI.border}`, borderRadius: 10, padding: "1.1rem 1.4rem" }}
      className="flex items-start gap-4">
      <div style={{ background: `${color}18`, border: `1px solid ${color}30`, borderRadius: 8 }}
        className="p-2.5 flex-shrink-0">
        <Icon style={{ color }} className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <p style={{ color: TI.textMuted, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em" }}>{label}</p>
        <p style={{ color: TI.text, fontSize: "1.5rem", fontWeight: 700, lineHeight: 1.2, fontFamily: "monospace" }}>
          {value}
        </p>
        {sub && <p style={{ color: TI.textMuted, fontSize: 11 }} className="mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function AdminPage() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<"overview" | "users" | "projects" | "api">("overview");
  const [userSearch, setUserSearch] = useState("");

  // Guard: only admins
  if (user && user.role !== "admin") {
    return (
      <div style={{ background: TI.bg, minHeight: "100vh" }}
        className="flex items-center justify-center p-8">
        <div style={{ background: TI.card, border: `1px solid ${TI.red}44`, borderRadius: 12 }}
          className="p-8 text-center max-w-sm">
          <Shield style={{ color: TI.red }} className="w-12 h-12 mx-auto mb-4" />
          <h2 style={{ color: TI.text }} className="text-lg font-bold mb-2">Access Denied</h2>
          <p style={{ color: TI.textMuted }} className="text-sm mb-4">
            This area is restricted to ZakaWafi administrators only.
          </p>
          <Button size="sm" onClick={() => setLocation("/")}
            style={{ background: TI.accent, color: "#fff" }}>
            Return to Dashboard
          </Button>
        </div>
      </div>
    );
  }

  const { data: stats, isLoading: statsLoading, refetch: refetchStats } = useQuery<AdminStats>({
    queryKey: ["/api/admin/stats"],
    refetchInterval: 30000,
  });

  const { data: adminUsers = [], isLoading: usersLoading, refetch: refetchUsers } = useQuery<AdminUser[]>({
    queryKey: ["/api/admin/users"],
  });

  const { data: adminProjects = [], isLoading: projectsLoading, refetch: refetchProjects } = useQuery<AdminProject[]>({
    queryKey: ["/api/admin/projects"],
  });

  const { data: apiUsage, isLoading: apiLoading, refetch: refetchApi } = useQuery<ApiUsageData>({
    queryKey: ["/api/admin/api-usage"],
  });

  const patchUser = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Record<string, string> }) => {
      const r = await apiRequest("PATCH", `/api/admin/users/${id}`, data);
      return r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/users"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
      toast({ title: "User updated", description: "Changes applied successfully." });
    },
    onError: (e: any) => toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });

  const filteredUsers = adminUsers.filter(u =>
    u.username.toLowerCase().includes(userSearch.toLowerCase()) ||
    u.email.toLowerCase().includes(userSearch.toLowerCase())
  );

  const tabs = [
    { id: "overview", label: "Overview", icon: TrendingUp },
    { id: "users", label: "Users", icon: Users },
    { id: "projects", label: "Projects", icon: FolderKanban },
    { id: "api", label: "API Usage", icon: Cpu },
  ] as const;

  return (
    <div style={{ background: TI.bg, minHeight: "100vh", color: TI.text }} className="flex flex-col">
      {/* Admin Header */}
      <div style={{ background: TI.card, borderBottom: `1px solid ${TI.border}` }}
        className="px-6 py-4 flex items-center gap-4">
        <div style={{ background: `${TI.amber}18`, border: `1px solid ${TI.amber}40`, borderRadius: 8 }}
          className="p-2">
          <Shield style={{ color: TI.amber }} className="w-5 h-5" />
        </div>
        <div>
          <h1 style={{ color: TI.text, fontWeight: 700, fontSize: "1rem", letterSpacing: "0.15em" }}
            className="uppercase tracking-widest">
            Admin Control Center
          </h1>
          <p style={{ color: TI.textMuted, fontSize: 11 }}>ZakaWafi — Dark Titanium Dashboard</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <div style={{ background: `${TI.green}18`, border: `1px solid ${TI.green}30`, borderRadius: 6 }}
            className="flex items-center gap-1.5 px-3 py-1.5">
            <div style={{ background: TI.green }} className="w-1.5 h-1.5 rounded-full animate-pulse" />
            <span style={{ color: TI.green, fontSize: 10, fontFamily: "monospace" }}>SYSTEM LIVE</span>
          </div>
          <Button variant="ghost" size="sm"
            onClick={() => { refetchStats(); refetchUsers(); refetchProjects(); refetchApi(); }}
            style={{ color: TI.textMuted, border: `1px solid ${TI.border}` }}
            data-testid="button-admin-refresh">
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Tab Bar */}
      <div style={{ borderBottom: `1px solid ${TI.border}`, background: `${TI.card}cc` }}
        className="flex px-6 gap-1 pt-2">
        {tabs.map(t => (
          <button key={t.id}
            data-testid={`tab-admin-${t.id}`}
            onClick={() => setActiveTab(t.id)}
            style={{
              color: activeTab === t.id ? TI.accent : TI.textMuted,
              borderBottom: activeTab === t.id ? `2px solid ${TI.accent}` : "2px solid transparent",
              background: "none", border: "none",
              padding: "8px 16px",
              fontSize: 13, fontWeight: activeTab === t.id ? 600 : 400,
              cursor: "pointer", display: "flex", alignItems: "center", gap: 6,
              transition: "color 0.2s",
            }}>
            <t.icon className="w-3.5 h-3.5" />
            {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 p-6 overflow-auto">

        {/* ── OVERVIEW ── */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {statsLoading ? (
              <div className="flex items-center justify-center h-40">
                <RefreshCw style={{ color: TI.accent }} className="w-6 h-6 animate-spin" />
              </div>
            ) : stats ? (
              <>
                {/* KPI Row */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <KpiCard label="Total Users" value={stats.totalUsers}
                    icon={Users} color={TI.accent} sub={`${stats.activeUsers} active`} />
                  <KpiCard label="Est. Revenue" value={`$${stats.estimatedRevenue}/mo`}
                    icon={DollarSign} color={TI.amber} sub="Pro + Ultra subs" />
                  <KpiCard label="Total Projects" value={stats.totalProjects}
                    icon={FolderKanban} color={TI.green} sub={`${stats.totalBuilds} builds`} />
                  <KpiCard label="Tokens Used" value={stats.totalTokensUsed.toLocaleString()}
                    icon={Zap} color={TI.violet} sub="Gemini API" />
                </div>

                {/* Charts Row */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* User Growth */}
                  <div style={{ background: TI.card, border: `1px solid ${TI.border}`, borderRadius: 10 }}
                    className="p-5">
                    <p style={{ color: TI.text, fontWeight: 600, fontSize: 13, marginBottom: 16 }}>
                      User Growth (8 weeks)
                    </p>
                    {stats.userGrowth.length === 0 ? (
                      <div style={{ color: TI.textMuted, fontSize: 12 }} className="h-40 flex items-center justify-center">
                        Not enough data yet
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={200}>
                        <LineChart data={stats.userGrowth.map(g => ({ week: formatWeek(g.week), users: g.newUsers }))}>
                          <CartesianGrid strokeDasharray="3 3" stroke={TI.border} />
                          <XAxis dataKey="week" tick={{ fill: TI.textMuted, fontSize: 11 }} axisLine={false} />
                          <YAxis tick={{ fill: TI.textMuted, fontSize: 11 }} axisLine={false} />
                          <Tooltip
                            contentStyle={{ background: TI.cardAlt, border: `1px solid ${TI.border}`, borderRadius: 8, color: TI.text, fontSize: 12 }}
                          />
                          <Line type="monotone" dataKey="users" stroke={TI.accent} strokeWidth={2}
                            dot={{ fill: TI.accent, r: 4 }} activeDot={{ r: 6 }} />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </div>

                  {/* Tier Distribution */}
                  <div style={{ background: TI.card, border: `1px solid ${TI.border}`, borderRadius: 10 }}
                    className="p-5">
                    <p style={{ color: TI.text, fontWeight: 600, fontSize: 13, marginBottom: 16 }}>
                      Subscription Tier Distribution
                    </p>
                    {stats.tierCounts.length === 0 ? (
                      <div style={{ color: TI.textMuted, fontSize: 12 }} className="h-40 flex items-center justify-center">
                        No data yet
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={200}>
                        <PieChart>
                          <Pie data={stats.tierCounts.map(t => ({ name: t.tier, value: t.count }))}
                            cx="50%" cy="50%" outerRadius={70} dataKey="value" label={({ name, value }) => `${name}: ${value}`}
                            labelLine={false}>
                            {stats.tierCounts.map((_, i) => (
                              <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={{ background: TI.cardAlt, border: `1px solid ${TI.border}`, borderRadius: 8, color: TI.text, fontSize: 12 }} />
                          <Legend wrapperStyle={{ fontSize: 12, color: TI.textMuted }} />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>

                  {/* Project Statuses */}
                  <div style={{ background: TI.card, border: `1px solid ${TI.border}`, borderRadius: 10 }}
                    className="p-5 lg:col-span-2">
                    <p style={{ color: TI.text, fontWeight: 600, fontSize: 13, marginBottom: 16 }}>
                      Project Status Breakdown
                    </p>
                    {stats.projectStatuses.length === 0 ? (
                      <div style={{ color: TI.textMuted, fontSize: 12 }} className="h-32 flex items-center justify-center">
                        No projects yet
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={160}>
                        <BarChart data={stats.projectStatuses.map(p => ({ status: p.status, count: p.count }))}>
                          <CartesianGrid strokeDasharray="3 3" stroke={TI.border} />
                          <XAxis dataKey="status" tick={{ fill: TI.textMuted, fontSize: 11 }} axisLine={false} />
                          <YAxis tick={{ fill: TI.textMuted, fontSize: 11 }} axisLine={false} />
                          <Tooltip contentStyle={{ background: TI.cardAlt, border: `1px solid ${TI.border}`, borderRadius: 8, color: TI.text, fontSize: 12 }} />
                          <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                            {stats.projectStatuses.map((p, i) => (
                              <Cell key={i} fill={statusColor[p.status] ?? TI.accent} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                {/* Suspension Alert */}
                {stats.suspendedUsers > 0 && (
                  <div style={{ background: `${TI.red}10`, border: `1px solid ${TI.red}30`, borderRadius: 8 }}
                    className="flex items-center gap-3 px-4 py-3">
                    <AlertTriangle style={{ color: TI.red }} className="w-4 h-4 flex-shrink-0" />
                    <p style={{ color: TI.text, fontSize: 13 }}>
                      <span style={{ color: TI.red, fontWeight: 700 }}>{stats.suspendedUsers}</span> user(s) currently suspended.
                    </p>
                    <button onClick={() => setActiveTab("users")}
                      style={{ color: TI.accent, fontSize: 12, marginLeft: "auto", background: "none", border: "none", cursor: "pointer" }}>
                      View Users →
                    </button>
                  </div>
                )}
              </>
            ) : (
              <p style={{ color: TI.red }}>Failed to load stats. Ensure you have admin access.</p>
            )}
          </div>
        )}

        {/* ── USERS ── */}
        {activeTab === "users" && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <input
                data-testid="input-user-search"
                value={userSearch}
                onChange={e => setUserSearch(e.target.value)}
                placeholder="Search by username or email…"
                style={{
                  background: TI.card, border: `1px solid ${TI.border}`, borderRadius: 7,
                  color: TI.text, padding: "7px 12px", fontSize: 13, outline: "none", flex: 1,
                }}
              />
              <span style={{ color: TI.textMuted, fontSize: 12 }}>
                {filteredUsers.length} / {adminUsers.length} users
              </span>
            </div>

            {usersLoading ? (
              <div className="flex items-center justify-center h-40">
                <RefreshCw style={{ color: TI.accent }} className="w-6 h-6 animate-spin" />
              </div>
            ) : (
              <div style={{ border: `1px solid ${TI.border}`, borderRadius: 10, overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: `${TI.card}`, borderBottom: `1px solid ${TI.border}` }}>
                      {["User", "Tier", "Status", "Projects", "Joined", "Actions"].map(h => (
                        <th key={h} style={{ color: TI.textMuted, fontSize: 10, fontWeight: 600, textTransform: "uppercase",
                          letterSpacing: "0.1em", padding: "10px 14px", textAlign: "left" }}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.map((u, i) => (
                      <tr key={u.id}
                        data-testid={`row-user-${u.id}`}
                        style={{
                          borderBottom: i < filteredUsers.length - 1 ? `1px solid ${TI.border}` : "none",
                          background: i % 2 === 0 ? TI.card : `${TI.card}cc`,
                          transition: "background 0.15s",
                        }}>
                        <td style={{ padding: "10px 14px" }}>
                          <div>
                            <p style={{ color: TI.text, fontSize: 13, fontWeight: 600 }}>{u.username}</p>
                            <p style={{ color: TI.textMuted, fontSize: 11 }}>{u.email}</p>
                          </div>
                        </td>
                        <td style={{ padding: "10px 14px" }}>
                          <span style={{
                            ...tierBadgeStyle[u.subscriptionTier] ?? {},
                            border: "1px solid", borderRadius: 4, padding: "2px 7px", fontSize: 11, fontWeight: 600,
                          }}>
                            {u.subscriptionTier === "ultra" && "⚡ "}
                            {u.subscriptionTier === "pro" && "✦ "}
                            {u.role === "admin" && "👑 "}
                            {u.subscriptionTier}
                          </span>
                        </td>
                        <td style={{ padding: "10px 14px" }}>
                          <span style={{ color: statusColor[u.subscriptionStatus] ?? TI.textMuted, fontSize: 12, display: "flex", alignItems: "center", gap: 5 }}>
                            <div style={{ width: 6, height: 6, borderRadius: "50%", background: statusColor[u.subscriptionStatus] ?? TI.border }} />
                            {u.subscriptionStatus}
                          </span>
                        </td>
                        <td style={{ padding: "10px 14px", color: TI.text, fontSize: 13, fontFamily: "monospace" }}>
                          {u.projectCount}
                        </td>
                        <td style={{ padding: "10px 14px", color: TI.textMuted, fontSize: 12 }}>
                          {formatDate(u.createdAt)}
                        </td>
                        <td style={{ padding: "10px 14px" }}>
                          <div className="flex items-center gap-1.5">
                            {u.subscriptionStatus === "suspended" ? (
                              <button
                                data-testid={`button-restore-${u.id}`}
                                onClick={() => patchUser.mutate({ id: u.id, data: { subscriptionStatus: "active" } })}
                                style={{ background: `${TI.green}15`, border: `1px solid ${TI.green}40`, color: TI.green,
                                  borderRadius: 5, padding: "4px 10px", fontSize: 11, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                                <CheckCircle2 className="w-3 h-3" /> Restore
                              </button>
                            ) : u.id !== user?.id ? (
                              <button
                                data-testid={`button-suspend-${u.id}`}
                                onClick={() => patchUser.mutate({ id: u.id, data: { subscriptionStatus: "suspended" } })}
                                style={{ background: `${TI.red}15`, border: `1px solid ${TI.red}40`, color: TI.red,
                                  borderRadius: 5, padding: "4px 10px", fontSize: 11, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}>
                                <Ban className="w-3 h-3" /> Suspend
                              </button>
                            ) : null}

                            <Select
                              value={u.subscriptionTier}
                              onValueChange={(tier) => patchUser.mutate({ id: u.id, data: { subscriptionTier: tier } })}>
                              <SelectTrigger
                                data-testid={`select-tier-${u.id}`}
                                style={{ background: `${TI.accent}10`, border: `1px solid ${TI.accent}30`, color: TI.accent,
                                  borderRadius: 5, height: 26, fontSize: 11, padding: "0 8px", width: 90 }}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="free">Free</SelectItem>
                                <SelectItem value="pro">Pro</SelectItem>
                                <SelectItem value="ultra">Ultra</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredUsers.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ padding: "2rem", textAlign: "center", color: TI.textMuted, fontSize: 13 }}>
                          No users found
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── PROJECTS ── */}
        {activeTab === "projects" && (
          <div className="space-y-4">
            <p style={{ color: TI.textMuted, fontSize: 12 }}>
              {adminProjects.length} total project{adminProjects.length !== 1 ? "s" : ""} across all users
            </p>

            {projectsLoading ? (
              <div className="flex items-center justify-center h-40">
                <RefreshCw style={{ color: TI.accent }} className="w-6 h-6 animate-spin" />
              </div>
            ) : (
              <div style={{ border: `1px solid ${TI.border}`, borderRadius: 10, overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ background: TI.card, borderBottom: `1px solid ${TI.border}` }}>
                      {["Project", "Type", "Status", "Progress", "Owner", "Created"].map(h => (
                        <th key={h} style={{ color: TI.textMuted, fontSize: 10, fontWeight: 600, textTransform: "uppercase",
                          letterSpacing: "0.1em", padding: "10px 14px", textAlign: "left" }}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {adminProjects.map((p, i) => (
                      <tr key={p.id}
                        data-testid={`row-project-${p.id}`}
                        style={{ borderBottom: i < adminProjects.length - 1 ? `1px solid ${TI.border}` : "none",
                          background: i % 2 === 0 ? TI.card : `${TI.card}cc` }}>
                        <td style={{ padding: "10px 14px" }}>
                          <p style={{ color: TI.text, fontSize: 13, fontWeight: 600 }}>{p.name}</p>
                          <p style={{ color: TI.textMuted, fontSize: 10, fontFamily: "monospace" }}>{p.id.slice(0, 8)}…</p>
                        </td>
                        <td style={{ padding: "10px 14px" }}>
                          <span style={{ color: TI.textMuted, fontSize: 12, background: `${TI.border}80`, borderRadius: 4,
                            padding: "2px 7px" }}>{p.type}</span>
                        </td>
                        <td style={{ padding: "10px 14px" }}>
                          <span style={{ color: statusColor[p.status] ?? TI.textMuted, fontSize: 12, display: "flex", alignItems: "center", gap: 5 }}>
                            <div style={{ width: 6, height: 6, borderRadius: "50%", background: statusColor[p.status] ?? TI.border }} />
                            {p.status}
                          </span>
                        </td>
                        <td style={{ padding: "10px 14px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <div style={{ flex: 1, height: 4, background: TI.border, borderRadius: 2 }}>
                              <div style={{ width: `${p.progress}%`, height: "100%",
                                background: p.progress >= 100 ? TI.green : TI.accent, borderRadius: 2 }} />
                            </div>
                            <span style={{ color: TI.text, fontSize: 11, fontFamily: "monospace", minWidth: 30 }}>
                              {p.progress}%
                            </span>
                          </div>
                        </td>
                        <td style={{ padding: "10px 14px" }}>
                          <p style={{ color: TI.text, fontSize: 12 }}>{p.ownerUsername ?? "—"}</p>
                          <p style={{ color: TI.textMuted, fontSize: 11 }}>{p.ownerEmail ?? ""}</p>
                        </td>
                        <td style={{ padding: "10px 14px", color: TI.textMuted, fontSize: 12 }}>
                          {formatDate(p.createdAt)}
                        </td>
                      </tr>
                    ))}
                    {adminProjects.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ padding: "2rem", textAlign: "center", color: TI.textMuted, fontSize: 13 }}>
                          No projects generated yet
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── API USAGE ── */}
        {activeTab === "api" && (
          <div className="space-y-6">
            {apiLoading ? (
              <div className="flex items-center justify-center h-40">
                <RefreshCw style={{ color: TI.accent }} className="w-6 h-6 animate-spin" />
              </div>
            ) : apiUsage ? (
              <>
                {/* Summary KPIs */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <KpiCard label="Total API Calls"
                    value={apiUsage.summary.reduce((s, r) => s + r.callCount, 0).toLocaleString()}
                    icon={Activity} color={TI.accent} />
                  <KpiCard label="Total Tokens Used"
                    value={apiUsage.summary.reduce((s, r) => s + r.totalTokens, 0).toLocaleString()}
                    icon={Zap} color={TI.violet} />
                  <KpiCard label="Disk Usage"
                    value={`${apiUsage.diskUsageMB} MB`}
                    icon={HardDrive} color={TI.amber} sub="Projects folder" />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Top endpoints */}
                  <div style={{ background: TI.card, border: `1px solid ${TI.border}`, borderRadius: 10 }}
                    className="p-5">
                    <p style={{ color: TI.text, fontWeight: 600, fontSize: 13, marginBottom: 12 }}>Endpoint Breakdown</p>
                    {apiUsage.summary.length === 0 ? (
                      <p style={{ color: TI.textMuted, fontSize: 12 }} className="text-center py-8">
                        No API calls logged yet
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {apiUsage.summary.slice(0, 8).map((s, i) => (
                          <div key={i} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <div style={{ flex: 1 }}>
                              <p style={{ color: TI.text, fontSize: 12 }}>{s.endpoint ?? s.model}</p>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3 }}>
                                <div style={{ flex: 1, height: 4, background: TI.border, borderRadius: 2 }}>
                                  <div style={{
                                    width: `${Math.min(100, (s.totalTokens / (apiUsage.summary[0]?.totalTokens || 1)) * 100)}%`,
                                    height: "100%", background: CHART_COLORS[i % CHART_COLORS.length], borderRadius: 2,
                                  }} />
                                </div>
                                <span style={{ color: TI.textMuted, fontSize: 11, fontFamily: "monospace", minWidth: 60 }}>
                                  {s.totalTokens.toLocaleString()} tok
                                </span>
                              </div>
                            </div>
                            <span style={{ color: TI.textMuted, fontSize: 11 }}>{s.callCount} calls</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Top users by token usage */}
                  <div style={{ background: TI.card, border: `1px solid ${TI.border}`, borderRadius: 10 }}
                    className="p-5">
                    <p style={{ color: TI.text, fontWeight: 600, fontSize: 13, marginBottom: 12 }}>Top Users by Token Usage</p>
                    {apiUsage.topUsers.length === 0 ? (
                      <p style={{ color: TI.textMuted, fontSize: 12 }} className="text-center py-8">
                        No usage data yet
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {apiUsage.topUsers.map((u, i) => (
                          <div key={i} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <div style={{ width: 22, height: 22, borderRadius: "50%", background: `${CHART_COLORS[i % CHART_COLORS.length]}20`,
                              border: `1px solid ${CHART_COLORS[i % CHART_COLORS.length]}40`, display: "flex", alignItems: "center",
                              justifyContent: "center", fontSize: 10, color: CHART_COLORS[i % CHART_COLORS.length], flexShrink: 0, fontWeight: 700 }}>
                              {i + 1}
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <p style={{ color: TI.text, fontSize: 12 }} className="truncate">{u.username ?? u.userId ?? "anon"}</p>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3 }}>
                                <div style={{ flex: 1, height: 3, background: TI.border, borderRadius: 2 }}>
                                  <div style={{
                                    width: `${Math.min(100, (u.totalTokens / (apiUsage.topUsers[0]?.totalTokens || 1)) * 100)}%`,
                                    height: "100%", background: CHART_COLORS[i % CHART_COLORS.length], borderRadius: 2,
                                  }} />
                                </div>
                                <span style={{ color: TI.textMuted, fontSize: 11, fontFamily: "monospace", minWidth: 60 }}>
                                  {u.totalTokens.toLocaleString()} tok
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Cost Estimate */}
                <div style={{ background: `${TI.amber}08`, border: `1px solid ${TI.amber}30`, borderRadius: 10 }}
                  className="p-5">
                  <div className="flex items-center gap-3 mb-3">
                    <DollarSign style={{ color: TI.amber }} className="w-4 h-4" />
                    <p style={{ color: TI.text, fontWeight: 600, fontSize: 13 }}>Estimated Gemini API Cost</p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {[
                      { label: "Input tokens", value: apiUsage.summary.reduce((s, r) => s + r.totalTokens, 0) },
                    ].map(({ label, value }) => {
                      const costPer1M = 1.25;
                      const est = ((value / 1_000_000) * costPer1M).toFixed(4);
                      return (
                        <div key={label}>
                          <p style={{ color: TI.textMuted, fontSize: 11 }}>{label}</p>
                          <p style={{ color: TI.amber, fontFamily: "monospace", fontWeight: 700, fontSize: "1.1rem" }}>
                            ${est}
                          </p>
                          <p style={{ color: TI.textMuted, fontSize: 10 }}>@ $1.25/1M tokens</p>
                        </div>
                      );
                    })}
                    <div>
                      <p style={{ color: TI.textMuted, fontSize: 11 }}>Disk Usage</p>
                      <p style={{ color: TI.amber, fontFamily: "monospace", fontWeight: 700, fontSize: "1.1rem" }}>
                        {apiUsage.diskUsageMB} MB
                      </p>
                      <p style={{ color: TI.textMuted, fontSize: 10 }}>/projects folder</p>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <p style={{ color: TI.red }}>Failed to load API usage data.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
