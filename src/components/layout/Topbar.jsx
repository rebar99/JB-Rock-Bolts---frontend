import { useState, useEffect, useMemo } from "react";
import { ArrowLeftRight, Bell, Building2, HardHat, LogOut, Menu, Moon, Search, Sun, Users, Activity, Circle, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/context/ThemeContext";
import { useAuth } from "@/context/AuthContext";
import { useNavigate } from "react-router-dom";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { fetchLogs, openLogStream, fetchOnlineUsers, fetchRecentLogins } from "@/lib/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { relativeTimeIST, fmtDateTimeIST } from "@/lib/timezone";
import { toast } from "sonner";

// ── Entity-type colour map ────────────────────────────────────────────────────
const ENTITY_COLORS = {
    User:               { bg: "bg-violet-500/15",  text: "text-violet-600 dark:text-violet-400",  dot: "bg-violet-500" },
    Client:             { bg: "bg-blue-500/15",    text: "text-blue-600 dark:text-blue-400",      dot: "bg-blue-500"   },
    Project:            { bg: "bg-cyan-500/15",    text: "text-cyan-600 dark:text-cyan-400",      dot: "bg-cyan-500"   },
    PurchaseOrder:      { bg: "bg-amber-500/15",   text: "text-amber-600 dark:text-amber-400",    dot: "bg-amber-500"  },
    Sale:               { bg: "bg-green-500/15",   text: "text-green-600 dark:text-green-400",    dot: "bg-green-500"  },
    Product:            { bg: "bg-orange-500/15",  text: "text-orange-600 dark:text-orange-400",  dot: "bg-orange-500" },
    WorkOrder:          { bg: "bg-indigo-500/15",  text: "text-indigo-600 dark:text-indigo-400",  dot: "bg-indigo-500" },
    WorkOrderSale:      { bg: "bg-emerald-500/15", text: "text-emerald-600 dark:text-emerald-400", dot: "bg-emerald-500" },
    CreditNote:         { bg: "bg-rose-500/15",    text: "text-rose-600 dark:text-rose-400",      dot: "bg-rose-500"   },
    StorePurchaseOrder: { bg: "bg-amber-500/15",   text: "text-amber-600 dark:text-amber-400",    dot: "bg-amber-500"  },
    StoreInventory:     { bg: "bg-teal-500/15",    text: "text-teal-600 dark:text-teal-400",      dot: "bg-teal-500"   },
    StoreVendor:        { bg: "bg-purple-500/15",  text: "text-purple-600 dark:text-purple-400",  dot: "bg-purple-500" },
    HREmployee:         { bg: "bg-blue-500/15",    text: "text-blue-600 dark:text-blue-400",      dot: "bg-blue-500"   },
    HRAttendance:       { bg: "bg-emerald-500/15", text: "text-emerald-600 dark:text-emerald-400", dot: "bg-emerald-500" },
    HRAttendanceClose:  { bg: "bg-purple-500/15",  text: "text-purple-600 dark:text-purple-400",  dot: "bg-purple-500" },
    HRAttendanceTrackedEmployee: { bg: "bg-indigo-500/15", text: "text-indigo-600 dark:text-indigo-400", dot: "bg-indigo-500" },
    HRGroup:            { bg: "bg-cyan-500/15",    text: "text-cyan-600 dark:text-cyan-400",      dot: "bg-cyan-500"   },
    HRLocation:         { bg: "bg-teal-500/15",    text: "text-teal-600 dark:text-teal-400",      dot: "bg-teal-500"   },
    HRLeave:            { bg: "bg-rose-500/15",    text: "text-rose-600 dark:text-rose-400",      dot: "bg-rose-500"   },
    HRSalary:           { bg: "bg-amber-500/15",   text: "text-amber-600 dark:text-amber-400",    dot: "bg-amber-500"  },
    HRSalaryConfig:     { bg: "bg-pink-500/15",    text: "text-pink-600 dark:text-pink-400",      dot: "bg-pink-500"   },
};
const entityStyle = (type) =>
    ENTITY_COLORS[type] || { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground" };

// ── Activity Log Item ─────────────────────────────────────────────────────────
function LogItem({ log, isNew }) {
    const style = entityStyle(log.entity_type);
    return (
        <div className={`flex flex-col gap-1.5 px-3 py-2.5 border-b border-border last:border-0 transition-colors ${
            isNew ? "bg-accent/10 hover:bg-accent/15" : "hover:bg-muted/40"
        }`}>
            <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`inline-block h-1.5 w-1.5 rounded-full shrink-0 ${style.dot}`} />
                    <span className={`text-[11px] font-semibold ${style.text} truncate`}>
                        {log.action}
                    </span>
                </div>
                <span className="text-[10px] text-muted-foreground whitespace-nowrap shrink-0"
                    title={fmtDateTimeIST(log.created_at)}>
                    {relativeTimeIST(log.created_at)}
                </span>
            </div>
            {log.entity_name && (
                <span className={`text-[11px] font-medium px-1.5 py-0.5 rounded w-fit ${style.bg} ${style.text}`}>
                    {log.entity_name}
                </span>
            )}
            {log.details && (
                <p className="text-[11px] text-muted-foreground line-clamp-3 leading-relaxed break-words">
                    {log.details}
                </p>
            )}
            {log.changed_fields && (
                <div className="text-[10px] text-muted-foreground bg-muted/40 px-2 py-1 rounded border border-border/50 break-words mt-0.5">
                    <span className="font-semibold text-foreground/80">Changes:</span>{" "}
                    {log.changed_fields}
                </div>
            )}
            <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-muted-foreground">
                    By: <span className="font-medium text-foreground/80">{log.user || "System"}</span>
                </span>
                <div className="flex items-center gap-1.5">
                    {log.workspace && log.workspace.startsWith("HR") && (
                        <span className="text-[9px] font-medium px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                            {log.workspace}
                        </span>
                    )}
                    {log.status && log.status !== "Success" && (
                        <span className="text-[10px] font-medium text-destructive">{log.status}</span>
                    )}
                </div>
            </div>
        </div>
    );
}

// ── Online User Row ───────────────────────────────────────────────────────────
function OnlineUserRow({ session, isCurrentUser, showWorkspace = false, preferHrLabel = false }) {
    const initials = (session.user_name || "?")
        .split(" ").map((n) => n[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";
    const badgeLabel = preferHrLabel ? (session.hr_label || session.workspace) : session.workspace;

    return (
        <div className="flex items-start gap-3 px-3 py-2.5 border-b border-border last:border-0 hover:bg-muted/40 transition-colors">
            <div className="relative shrink-0 mt-0.5">
                <div className={`h-8 w-8 rounded-full grid place-items-center text-xs font-bold text-white ${
                    isCurrentUser
                        ? "bg-gradient-to-br from-primary to-primary/70"
                        : "bg-gradient-to-br from-slate-500 to-slate-400"
                }`}>
                    {initials}
                </div>
                {session.is_active ? (
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-green-500 border-2 border-card" />
                ) : (
                    <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-slate-400 border-2 border-card" />
                )}
            </div>
            <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-xs font-semibold text-foreground truncate">
                        {session.user_name}
                    </p>
                    {isCurrentUser && (
                        <span className="text-[9px] font-medium text-primary bg-primary/10 px-1 py-0.5 rounded">
                            You
                        </span>
                    )}
                    {showWorkspace && badgeLabel && (
                        <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
                            {badgeLabel}
                        </span>
                    )}
                </div>
                <p className="text-[10px] text-muted-foreground truncate">{session.user_email}</p>
                {(session.login_at || session.connected_at) && (
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                        <span className="text-green-600 dark:text-green-400 font-medium">Login:</span>{" "}
                        {fmtDateTimeIST(session.login_at || session.connected_at)}
                    </p>
                )}
                {!session.is_active && session.logout_at && (
                    <p className="text-[10px] text-muted-foreground">
                        <span className="text-slate-500 dark:text-slate-400 font-medium">Logout:</span>{" "}
                        {fmtDateTimeIST(session.logout_at)}
                    </p>
                )}
            </div>
            <div className="text-right shrink-0">
                {session.is_active ? (
                    <p className="text-[10px] text-green-600 dark:text-green-400 font-medium flex items-center gap-1 justify-end">
                        <Circle className="h-1.5 w-1.5 fill-current" /> Online
                    </p>
                ) : (
                    <p className="text-[10px] text-muted-foreground font-medium flex items-center gap-1 justify-end">
                        <Circle className="h-1.5 w-1.5 fill-current" /> Offline
                    </p>
                )}
            </div>
        </div>
    );
}

// ── Main Topbar ───────────────────────────────────────────────────────────────
export const Topbar = ({ onMenu, title = "JB Engineering Dashboard", subtitle = "Marketing & Sales Management System", searchPlaceholder = "Search clients, orders, invoices..." }) => {
    const { theme, toggle } = useTheme();
    const { user, logout, selectApplication, hrDepartmentAccess, activeHRDepartment, clearHRDepartment } = useAuth();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
    const [activeTab, setActiveTab] = useState("activity");
    const displayName = user?.name || "Admin User";

    const [sseBuffer, setSseBuffer] = useState([]);
    const [newCount, setNewCount] = useState(0);

    // ── Derive current workspace FIRST — used by hooks below ─────────────────
    // Must match the normalized workspace names used by the backend (notifications.py
    // _normalize_workspace). "Store" = Store Purchase module, "Marketing" = Marketing.
    const currentWorkspace = useMemo(() => {
        if (typeof window !== "undefined") {
            if (window.location.pathname.startsWith("/store-purchase") || title.includes("Store")) {
                return "Store";
            }
            if (window.location.pathname.startsWith("/accounts") || title.toLowerCase().includes("account")) {
                return "Accounts";
            }
            if (window.location.pathname.startsWith("/production")) {
                return "Production";
            }
            if (window.location.pathname.startsWith("/site-operation")) {
                return "Site Operation";
            }
            if (
                window.location.pathname.startsWith("/hr") ||
                title.toLowerCase().includes("employee") ||
                title.toLowerCase().includes("attendance") ||
                title.toLowerCase().includes("salary") ||
                title.toLowerCase().includes("hr department") ||
                title.toLowerCase().includes("head office department") ||
                title.toLowerCase().includes("site department")
            ) {
                if (activeHRDepartment === "all") return "HR";
                return activeHRDepartment === "site" ? "HR - Site" : "HR - Head Office";
            }
        }
        return "Marketing";
    }, [title, activeHRDepartment]);

    const isHRWorkspace = currentWorkspace === "HR" || currentWorkspace.startsWith("HR -");
    const canViewAllHR = Boolean(user?.is_super_admin || hrDepartmentAccess === "both");
    const hrLogWorkspace = isHRWorkspace && canViewAllHR ? "HR" : currentWorkspace;

    const canViewHistory = Boolean(
        user?.is_super_admin ||
        user?.is_admin ||
        user?.application_access?.hr === "admin" ||
        user?.application_access?.store_purchase === "admin" ||
        user?.application_access?.marketing === "admin" ||
        user?.application_access?.accounts === "admin" ||
        user?.application_access?.production === "admin" ||
        user?.application_access?.site_operation === "admin"
    );

    // ── Polled logs (workspace-filtered to match the SSE stream) ─────────────
    const { data: queryLogs = [] } = useQuery({
        queryKey: ["system_logs", hrLogWorkspace],
        queryFn: () => fetchLogs(100, hrLogWorkspace),
        refetchInterval: 30_000,
        staleTime: 25_000,
        enabled: !!user,
    });

    // ── Online users (SSE-tracked, polled every 10 s as fallback) ─────────────
    // All users see who is online; admins/HR users see which workspace they are in.
    const { data: apiOnline = [] } = useQuery({
        queryKey: ["online_users"],
        queryFn: fetchOnlineUsers,
        refetchInterval: 10_000,
        staleTime: 0,
        refetchOnWindowFocus: true,
        enabled: !!user,
    });

    // ── Recent Logins (polled every 60s, workspace-filtered by backend) ─────────
    // Backend uses system_logs & permissions to decide which workspace each user belongs to.
    const { data: recentLogins = [] } = useQuery({
        queryKey: ["recent_logins", hrLogWorkspace],
        queryFn: () => fetchRecentLogins(hrLogWorkspace),
        refetchInterval: 60_000,
        staleTime: 30_000,
        enabled: !!canViewHistory,
    });

    // Backend already filters by workspace — just use the result directly.
    const filteredRecentLogins = recentLogins;

    // ── SSE connection — passing user registers this browser as "online" ──────
    // The server adds the user to its in-memory online dict when the SSE
    // connection opens, and removes them when it closes (tab close / logout).
    useEffect(() => {
        if (!user) return;
        // Clear stale notifications from the previous workspace
        setSseBuffer([]);
        setNewCount(0);

        const es = openLogStream(
            (log) => {
                if (log.type === "PO_NOTIFICATION") {
                    toast(log.title || "Purchase Order Update", { description: log.message, duration: 10000 });
                    queryClient.invalidateQueries({ queryKey: ["store-orders"] });
                    queryClient.invalidateQueries({ queryKey: ["my-pending-po-approvals"] });
                    return;
                }
                if (log.type === "GP_NOTIFICATION") {
                    toast(log.title || "Gate Pass Update", { description: log.message, duration: 10000 });
                    queryClient.invalidateQueries({ queryKey: ["gp-list"] });
                    queryClient.invalidateQueries({ queryKey: ["gp-summary"] });
                    queryClient.invalidateQueries({ queryKey: ["gp-my-pending"] });
                    queryClient.invalidateQueries({ queryKey: ["gp-detail"] });
                    return;
                }
                setSseBuffer((prev) => [log, ...prev].slice(0, 100));
                setNewCount((n) => n + 1);
                // Refresh the online list AND history whenever any user logs in or out
                if (log.entity_type === "User" && canViewHistory) {
                    queryClient.invalidateQueries({ queryKey: ["online_users"] });
                    queryClient.invalidateQueries({ queryKey: ["recent_logins", hrLogWorkspace] });
                }
            },
            null,
            user,   // <── registers this browser as online via SSE query params
            currentWorkspace,
            isHRWorkspace && canViewAllHR,
        );

        // Also trigger an immediate refresh after the SSE connection is established
        // (tiny delay to let the server process the new connection)
        const t = setTimeout(() => {
            queryClient.invalidateQueries({ queryKey: ["online_users"] });
            queryClient.invalidateQueries({ queryKey: ["recent_logins", hrLogWorkspace] });
        }, 800);

        return () => {
            clearTimeout(t);
            es.close();
        };
    // Re-run when the logged-in user changes OR when workspace changes (Marketing ↔ Store ↔ HR)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, currentWorkspace, hrLogWorkspace]);


    // ── Always show current user even before server confirms ──────────────────
    // Inject the current user from AuthContext so they appear instantly, then
    // deduplicate once the API confirms the SSE connection is registered.
    const activeSessions = useMemo(() => {
        if (!user) return [];
        const isHRWs = (ws) => ws === "HR" || ws.startsWith("HR -");
        // Only show users who are in the same workspace (or any HR workspace for multi-HR users)
        const filtered = apiOnline.filter((s) => {
            const wsList = Array.isArray(s.workspaces) && s.workspaces.length > 0
                ? s.workspaces
                : [s.workspace || "Marketing"];
            if (isHRWorkspace && canViewAllHR) {
                return wsList.some(isHRWs);
            }
            if (isHRWorkspace) {
                return wsList.includes(currentWorkspace) || wsList.includes("HR");
            }
            return wsList.includes(currentWorkspace);
        });
        const alreadyIn = filtered.some((s) => s.user_id === user.id);
        if (alreadyIn) return filtered;
        return [
            { user_id: user.id, user_name: user.name, user_email: user.email, connected_at: null, is_active: true, workspace: currentWorkspace },
            ...filtered,
        ];
    }, [apiOnline, user, currentWorkspace, isHRWorkspace, canViewAllHR]);

    // ── Merged log list ───────────────────────────────────────────────────────
    const logs = useMemo(() => {
        const merged = [...sseBuffer, ...queryLogs];
        const seen = new Set();
        return merged.filter((l) => { if (seen.has(l.id)) return false; seen.add(l.id); return true; })
            .slice(0, 100);
    }, [sseBuffer, queryLogs]);

    const handleOpenChange = (open) => { if (open) setNewCount(0); };

    const handleLogout = async () => {
        await logout(currentWorkspace);
        navigate("/login", { replace: true });
    };

    const handleSwitchSoftware = () => {
        selectApplication(null);
        navigate("/");
    };

    const showSwitchHRDept = false;

    const handleSwitchHRDepartment = () => {
        clearHRDepartment();
        navigate("/hr");
    };

    const initials = displayName.split(" ").map((n) => n[0]).filter(Boolean)
        .slice(0, 2).join("").toUpperCase() || "AU";

    const onlineCount = activeSessions.length;

    return (
        <header className="sticky top-0 z-30 bg-card/80 backdrop-blur-md border-b border-border">
            {showLogoutConfirm && (
                <div className="fixed inset-0 z-[100] flex items-start justify-center pt-32 bg-background/80 backdrop-blur-sm">
                    <div className="w-[90%] max-w-sm rounded-xl border border-border bg-card p-6 shadow-2xl">
                        <h3 className="text-lg font-bold text-foreground">Confirm Logout</h3>
                        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                            Are you sure you want to logout?
                        </p>
                        <div className="mt-6 flex flex-col sm:flex-row gap-3">
                            <Button variant="outline" className="flex-1" onClick={() => setShowLogoutConfirm(false)}>
                                Cancel
                            </Button>
                            <Button variant="destructive" className="flex-1 shadow-sm font-semibold" onClick={handleLogout}>
                                Logout
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
                <Button variant="ghost" size="icon" className="lg:hidden" onClick={onMenu}>
                    <Menu className="h-5 w-5" />
                </Button>

                <div className="hidden md:flex flex-col leading-tight mr-4">
                    <h1 className="font-bold text-base text-foreground">{title}</h1>
                    <p className="text-[11px] text-muted-foreground">{subtitle}</p>
                </div>

                <div className={`flex-1 ml-auto md:ml-0 ${showSwitchHRDept ? "max-w-[220px] xl:max-w-[260px]" : "max-w-md"}`}>
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input placeholder={searchPlaceholder}
                            className="pl-9 bg-secondary/60 border-transparent focus-visible:bg-card" />
                    </div>
                </div>

                <Button variant="ghost" size="icon" onClick={toggle} aria-label="Toggle theme">
                    {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
                </Button>

                <Popover onOpenChange={handleOpenChange}>
                    <PopoverTrigger asChild>
                        <Button variant="ghost" size="icon" className="relative">
                            <Bell className="h-5 w-5" />
                            {newCount > 0 ? (
                                <span className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-0.5 rounded-full bg-accent text-white text-[9px] font-bold grid place-items-center leading-none">
                                    {newCount > 9 ? "9+" : newCount}
                                </span>
                            ) : logs.length > 0 && (
                                <span className="absolute top-2 right-2 h-2 w-2 rounded-full bg-accent animate-pulse" />
                            )}
                        </Button>
                    </PopoverTrigger>

                    <PopoverContent className="w-[340px] p-0 mr-4 mt-2 shadow-xl" align="end">
                        {/* Header */}
                        <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/30">
                            <h4 className="font-semibold text-sm">Notifications</h4>
                            <div className="flex items-center gap-1.5">
                                {onlineCount > 0 && (
                                    <span className="flex items-center gap-1 text-[10px] text-green-600 dark:text-green-400 font-medium bg-green-500/10 px-1.5 py-0.5 rounded-full">
                                        <Circle className="h-1.5 w-1.5 fill-current" />
                                        {onlineCount} online
                                    </span>
                                )}
                                <span className="text-[10px] text-muted-foreground uppercase tracking-wider">
                                    {logs.length} logs
                                </span>
                            </div>
                        </div>

                        {/* Tabs */}
                        <div className="flex border-b border-border bg-muted/20">
                            <button onClick={() => setActiveTab("activity")}
                                className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors ${
                                    activeTab === "activity"
                                        ? "text-primary border-b-2 border-primary bg-background"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}>
                                <Activity className="h-3.5 w-3.5" /> Activity
                            </button>
                            <button onClick={() => setActiveTab("online")}
                                className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors ${
                                    activeTab === "online"
                                        ? "text-primary border-b-2 border-primary bg-background"
                                        : "text-muted-foreground hover:text-foreground"
                                }`}>
                                <Users className="h-3.5 w-3.5" />
                                Online{onlineCount > 0 && ` (${onlineCount})`}
                            </button>
                            {canViewHistory && (
                                <button onClick={() => setActiveTab("logins")}
                                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors ${
                                        activeTab === "logins"
                                            ? "text-primary border-b-2 border-primary bg-background"
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}>
                                    <History className="h-3.5 w-3.5" /> History
                                </button>
                            )}
                        </div>

                        <div className="max-h-[420px] overflow-y-auto">
                            {activeTab === "activity" && (
                                logs.length === 0
                                    ? <div className="p-6 text-center text-sm text-muted-foreground">No recent activities.</div>
                                    : <div className="flex flex-col">
                                        {logs.map((log) => (
                                            <LogItem key={log.id} log={log}
                                                isNew={sseBuffer.some((s) => s.id === log.id)} />
                                        ))}
                                    </div>
                            )}

                            {activeTab === "online" && (
                                <>
                                    {activeSessions.length === 0
                                        ? <div className="p-6 text-center text-sm text-muted-foreground">No users currently online.</div>
                                        : <div className="flex flex-col">
                                            {activeSessions.map((s) => (
                                                <OnlineUserRow key={s.user_id} session={s}
                                                    isCurrentUser={s.user_id === user?.id}
                                                    showWorkspace={!!canViewHistory || isHRWorkspace}
                                                    preferHrLabel={isHRWorkspace} />
                                            ))}
                                        </div>
                                    }
                                    <div className="px-3 py-2 border-t border-border bg-muted/20 text-[10px] text-muted-foreground text-center">
                                        Live via SSE · refreshes every 10 s
                                    </div>
                                </>
                            )}
                            
                            {activeTab === "logins" && (() => {
                                const loginList = filteredRecentLogins;
                                return loginList.length === 0
                                    ? <div className="p-6 text-center text-sm text-muted-foreground">No recent logins in this workspace.</div>
                                    : <div className="flex flex-col">
                                        {loginList.map((s) => (
                                            <OnlineUserRow key={s.id} session={s}
                                                isCurrentUser={s.user_id === user?.id}
                                                showWorkspace={!!canViewHistory} />
                                        ))}
                                    </div>;
                            })()}
                        </div>
                    </PopoverContent>
                </Popover>

                <div className="flex items-center gap-2 pl-3 border-l border-border ml-2">
                    {/* Inline Online Avatars - visible to all users */}
                    {activeSessions.length > 0 && (
                        <div className="hidden sm:flex items-center -space-x-2 mr-3 pr-3 border-r border-border">
                            {activeSessions.slice(0, 5).map((session, i) => {
                                const sInitials = (session.user_name || "?")
                                    .split(" ").map((n) => n[0]).filter(Boolean).slice(0, 2).join("").toUpperCase() || "?";
                                const isCur = session.user_id === user?.id;
                                const displayWs = isHRWorkspace ? (session.hr_label || session.workspace) : session.workspace;
                                const wsLabel = ((user?.is_super_admin || canViewHistory) && displayWs) ? ` - ${displayWs}` : '';
                                return (
                                    <div key={session.user_id} 
                                         className={`relative h-8 w-8 rounded-full border-2 border-background grid place-items-center text-[10px] font-bold text-white shadow-sm hover:z-10 hover:scale-110 transition-transform cursor-default ${
                                             isCur ? "bg-gradient-to-br from-primary to-primary/70" : "bg-gradient-to-br from-slate-500 to-slate-400"
                                         }`}
                                         title={`${session.user_name} (${isCur ? 'You' : 'Online'}${wsLabel})`}
                                         style={{ zIndex: 10 - i }}
                                    >
                                        {sInitials}
                                        <span className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full bg-green-500 border-2 border-background" />
                                    </div>
                                );
                            })}
                            {activeSessions.length > 5 && (
                                <div className="relative h-8 w-8 rounded-full border-2 border-background bg-muted grid place-items-center text-[10px] font-bold text-muted-foreground shadow-sm z-0">
                                    +{activeSessions.length - 5}
                                </div>
                            )}
                        </div>
                    )}
                    
                    <div className="hidden sm:block text-right leading-tight">
                        <div className="text-sm font-semibold text-foreground">{displayName}</div>
                        <div className="text-[11px] text-muted-foreground">{user?.email || "Active User"}</div>
                    </div>
                    <div className="h-9 w-9 rounded-full bg-gradient-primary grid place-items-center text-primary-foreground font-semibold text-sm shrink-0">
                        {initials}
                    </div>
                    {showSwitchHRDept && (
                        <Button
                            variant="outline"
                            onClick={handleSwitchHRDepartment}
                            title="Switch HR Department"
                            className="hidden lg:flex items-center gap-1.5 px-2.5 h-8 rounded-md text-xs font-semibold border-cyan-500/30 bg-cyan-500/10 text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300"
                        >
                            {activeHRDepartment === "site" ? <Building2 className="h-3.5 w-3.5 shrink-0" /> : <HardHat className="h-3.5 w-3.5 shrink-0" />}
                            <span>Switch HR Department</span>
                        </Button>
                    )}
                    <Button variant="outline" onClick={handleSwitchSoftware} title="Switch Software"
                        className="hidden lg:flex items-center gap-2 px-3 h-9 rounded-md font-semibold">
                        <ArrowLeftRight className="h-4 w-4" />
                        <span className="text-sm">Switch Software</span>
                    </Button>
                    <Button variant="outline" onClick={() => setShowLogoutConfirm(true)} title="Sign out"
                        className="border-destructive/30 text-destructive hover:bg-destructive hover:text-white flex items-center gap-2 px-3 h-9 rounded-md transition-all shadow-sm ml-2 font-bold">
                        <LogOut className="h-4 w-4" />
                        <span className="hidden md:inline text-sm font-medium">Logout</span>
                    </Button>
                </div>
            </div>
        </header>
    );
};
