import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
    fetchApplicationAccessUsers, updateApplicationAccess, updateApplicationAccessUserName, deleteApplicationAccessUser,
    fetchPendingUsers, approveUser, rejectUser, updateUserWorkspace, updateHRDepartmentAccess, updateHRCategoryAccess, fetchHRCategories,
    fetchProdUserPermissions, updateProdUserPermissions,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
    ShieldCheck, UserCheck, UserX, Mail, Clock, Megaphone,
    Warehouse, LayoutGrid, ArrowLeft, Users, ClipboardList, PenLine, Landmark, Check, X, Building2, HardHat, Factory,
} from "lucide-react";
import { fmtDateTime } from "@/lib/format";

const roles = [["user", "User / View Only"], ["admin", "Admin"]];
const RoleSelect = ({ value, onChange }) => (
    <select value={value === "admin" ? "admin" : "user"} onChange={e => onChange(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm">
        {roles.map(([v, l]) => <option value={v} key={v}>{l}</option>)}
    </select>
);

const INDIVIDUAL_WORKSPACES = [
    { value: "marketing", label: "Marketing", icon: Megaphone, color: "from-violet-600 to-indigo-700", bg: "bg-violet-50", text: "text-violet-700" },
    { value: "store", label: "Store", icon: Warehouse, color: "from-cyan-600 to-blue-700", bg: "bg-cyan-50", text: "text-cyan-700" },
    { value: "accounts", label: "Accounts", icon: Landmark, color: "from-emerald-600 to-teal-700", bg: "bg-emerald-50", text: "text-emerald-700" },
    { value: "hr", label: "HR", icon: Users, color: "from-blue-600 to-indigo-800", bg: "bg-blue-50", text: "text-blue-700" },
    { value: "production", label: "Production", icon: Factory, color: "from-amber-500 to-orange-600", bg: "bg-amber-50", text: "text-amber-700" },
    { value: "site_operation", label: "Site Operation", icon: HardHat, color: "from-teal-600 to-cyan-700", bg: "bg-teal-50", text: "text-teal-700" },
];

const ALL_WORKSPACE_KEYS = ["marketing", "store", "accounts", "hr", "production", "site_operation"];

function parseWorkspaceValue(val) {
    if (!val) return new Set(ALL_WORKSPACE_KEYS);
    if (val instanceof Set) return new Set(val);
    if (Array.isArray(val)) return new Set(val);
    const raw = String(val).toLowerCase().trim();
    if (raw === "all" || raw === "both") {
        return new Set(ALL_WORKSPACE_KEYS);
    }
    const parts = raw.split(/[,+]/).map(s => s.trim()).filter(Boolean);
    return new Set(parts);
}

function normalizeWs(val) {
    const s = parseWorkspaceValue(val);
    const list = ALL_WORKSPACE_KEYS.filter(w => s.has(w));
    return list.length === ALL_WORKSPACE_KEYS.length ? "all" : list.join(",");
}

// Derive current workspace combination from application_access
function getWorkspace(access) {
    const set = new Set();
    if (access?.marketing && access.marketing !== "none") set.add("marketing");
    if (access?.store_purchase && access.store_purchase !== "none") set.add("store");
    if (access?.accounts && access.accounts !== "none") set.add("accounts");
    if (access?.hr && access.hr !== "none") set.add("hr");
    if (access?.production && access.production !== "none") set.add("production");
    if (access?.site_operation && access.site_operation !== "none") set.add("site_operation");
    const list = ALL_WORKSPACE_KEYS.filter(w => set.has(w));
    if (list.length === ALL_WORKSPACE_KEYS.length) return "all";
    if (list.length === 0) return "all";
    return list.join(",");
}

function getWorkspaceLabel(val) {
    const set = parseWorkspaceValue(val);
    const names = [];
    if (set.has("marketing")) names.push("Marketing");
    if (set.has("store")) names.push("Store");
    if (set.has("accounts")) names.push("Accounts");
    if (set.has("hr")) names.push("HR");
    if (set.has("production")) names.push("Production");
    if (set.has("site_operation")) names.push("Site Operation");
    if (names.length === ALL_WORKSPACE_KEYS.length) return "All (Marketing + Store + Accounts + HR + Production + Site Operation)";
    if (names.length === 0) return "No Access";
    return names.join(" + ");
}

function getWorkspaceBadgeClass(val) {
    const set = parseWorkspaceValue(val);
    if (set.size === ALL_WORKSPACE_KEYS.length) return "bg-slate-900 text-white";
    if (set.size > 1) return "bg-indigo-100 text-indigo-800 border border-indigo-200";
    if (set.has("marketing")) return "bg-violet-100 text-violet-700 border border-violet-200";
    if (set.has("store")) return "bg-cyan-100 text-cyan-700 border border-cyan-200";
    if (set.has("accounts")) return "bg-emerald-100 text-emerald-700 border border-emerald-200";
    if (set.has("hr")) return "bg-blue-100 text-blue-700 border border-blue-200";
    if (set.has("production")) return "bg-amber-100 text-amber-700 border border-amber-200";
    if (set.has("site_operation")) return "bg-teal-100 text-teal-700 border border-teal-200";
    return "bg-slate-100 text-slate-700";
}

function WorkspacePicker({ selected, onChange }) {
    const currentSet = parseWorkspaceValue(selected);
    const isAll = currentSet.size === ALL_WORKSPACE_KEYS.length;

    const toggle = (val) => {
        const next = new Set(currentSet);
        if (next.has(val)) {
            if (next.size > 1) {
                next.delete(val);
            } else {
                toast.error("At least one workspace must remain selected.");
                return;
            }
        } else {
            next.add(val);
        }
        onChange(normalizeWs(next));
    };

    const toggleAll = () => {
        if (isAll) {
            onChange("marketing");
        } else {
            onChange("all");
        }
    };

    return (
        <div className="flex gap-1.5 flex-wrap items-center">
            {INDIVIDUAL_WORKSPACES.map(({ value, label, icon: Icon, bg, text, color }) => {
                const isSelected = currentSet.has(value);
                return (
                    <button
                        key={value}
                        type="button"
                        onClick={() => toggle(value)}
                        className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold border transition-all ${
                            isSelected
                                ? `bg-gradient-to-r ${color} text-white border-transparent shadow-sm ring-2 ring-offset-1 ring-cyan-500`
                                : `${bg} ${text} border-slate-200 opacity-60 hover:opacity-100 hover:border-slate-300`
                        }`}
                        title={isSelected ? `Click to remove ${label}` : `Click to add ${label}`}
                    >
                        <Icon className="h-3.5 w-3.5" />
                        {label}
                        {isSelected && <span className="ml-0.5 text-[10px] font-bold">✓</span>}
                    </button>
                );
            })}
            <button
                type="button"
                onClick={toggleAll}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold border transition-all ${
                    isAll
                        ? "bg-slate-900 text-white border-slate-900 shadow-sm ring-2 ring-offset-1 ring-slate-800"
                        : "bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200"
                }`}
                title={isAll ? "Deselect all (reset to Marketing)" : "Select all 5 workspaces"}
            >
                <LayoutGrid className="h-3.5 w-3.5" />
                {isAll ? "All Workspaces ✓" : "All Workspaces"}
            </button>
        </div>
    );
}

// ── Pending Approvals Tab ─────────────────────────────────────────────────────
function ApprovalsTab() {
    const qc = useQueryClient();
    const [workspaceMap, setWorkspaceMap] = useState({});

    const { data: pendingUsers = [], isLoading } = useQuery({
        queryKey: ["pending-users"],
        queryFn: fetchPendingUsers,
    });

    const approveMutation = useMutation({
        mutationFn: ({ id, workspace }) => approveUser(id, workspace),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["pending-users"] });
            qc.invalidateQueries({ queryKey: ["application-access-users"] });
        },
    });

    const rejectMutation = useMutation({
        mutationFn: (id) => rejectUser(id),
        onSuccess: () => qc.invalidateQueries({ queryKey: ["pending-users"] }),
    });

    const handleApprove = async (user) => {
        const workspace = normalizeWs(workspaceMap[user.id] || "all");
        try {
            await approveMutation.mutateAsync({ id: user.id, workspace });
            toast.success(`${user.name} approved with ${getWorkspaceLabel(workspace)}.`);
        } catch (e) { toast.error(e.message); }
    };

    const handleReject = async (user) => {
        try {
            await rejectMutation.mutateAsync(user.id);
            toast.success(`${user.name}'s request was rejected.`);
        } catch (e) { toast.error(e.message); }
    };

    if (isLoading) return <p className="text-sm text-muted-foreground p-4">Loading...</p>;

    if (pendingUsers.length === 0) return (
        <div className="rounded-xl border bg-card p-12 text-center">
            <UserCheck className="mx-auto h-10 w-10 text-muted-foreground/40 mb-3" />
            <p className="text-muted-foreground">No pending registration requests.</p>
        </div>
    );

    return (
        <div className="rounded-xl border bg-card overflow-hidden">
            <div className="divide-y divide-border">
                {pendingUsers.map((user) => (
                    <div key={user.id} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-4">
                            <div className="min-w-0 flex-1">
                                <div className="font-semibold text-foreground">{user.name}</div>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-muted-foreground">
                                    <span className="flex items-center gap-1"><Mail className="h-3 w-3" /> {user.email}</span>
                                    <span className="flex items-center gap-1"><Clock className="h-3 w-3" /> Requested {fmtDateTime(user.created_at)}</span>
                                </div>
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleReject(user)}
                                disabled={approveMutation.isPending || rejectMutation.isPending}
                                className="gap-1.5 text-destructive border-destructive/40 hover:bg-destructive/10 hover:text-destructive shrink-0"
                            >
                                <UserX className="h-4 w-4" /> Reject
                            </Button>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                            <span className="text-xs font-medium text-muted-foreground shrink-0">Workspace:</span>
                            <WorkspacePicker
                                selected={workspaceMap[user.id] || "all"}
                                onChange={(ws) => setWorkspaceMap((prev) => ({ ...prev, [user.id]: ws }))}
                            />
                            <Button
                                size="sm"
                                onClick={() => handleApprove(user)}
                                disabled={approveMutation.isPending || rejectMutation.isPending}
                                className="gap-1.5 ml-auto"
                            >
                                <UserCheck className="h-4 w-4" /> Approve
                            </Button>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

// ── Access Management Tab ─────────────────────────────────────────────────────
function AccessTab() {
    const qc = useQueryClient();
    // wsMap persists picker selections in sessionStorage so they survive navigation
    const WS_SESSION_KEY = "access_ws_map";
    const [wsMap, setWsMap] = useState(() => {
        try { return JSON.parse(sessionStorage.getItem(WS_SESSION_KEY) || "{}"); } catch { return {}; }
    });
    const [savedConfirm, setSavedConfirm] = useState({});
    const [editingUserId, setEditingUserId] = useState(null);
    const [editingName, setEditingName] = useState("");

    // Sync wsMap to sessionStorage whenever it changes
    const updateWsMap = (updater) => setWsMap((prev) => {
        const next = typeof updater === "function" ? updater(prev) : updater;
        try { sessionStorage.setItem(WS_SESSION_KEY, JSON.stringify(next)); } catch {}
        return next;
    });

    const { data: users = [], isLoading } = useQuery({
        queryKey: ["application-access-users"],
        queryFn: fetchApplicationAccessUsers,
    });

    const mutation = useMutation({
        mutationFn: ({ id, body }) => updateApplicationAccess(id, body),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["application-access-users"] });
            toast.success("Application access updated.");
        },
        onError: (e) => toast.error(e.message),
    });

    const wsMutation = useMutation({
        mutationFn: ({ id, workspace }) => updateUserWorkspace(id, workspace),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["application-access-users"] });
            toast.success("Workspace access updated.");
        },
        onError: (e) => toast.error(e.message),
    });

    const removeUser = useMutation({
        mutationFn: deleteApplicationAccessUser,
        onSuccess: (result) => {
            qc.invalidateQueries({ queryKey: ["application-access-users"] });
            toast.success(result.message || "User deleted.");
        },
        onError: (e) => toast.error(e.message),
    });

    const nameMutation = useMutation({
        mutationFn: ({ id, name }) => updateApplicationAccessUserName(id, name),
        onSuccess: () => {
            qc.invalidateQueries({ queryKey: ["application-access-users"] });
            qc.invalidateQueries({ queryKey: ["store-orders"] });
            qc.invalidateQueries({ queryKey: ["my-access"] });
            setEditingUserId(null);
            setEditingName("");
            toast.success("User name updated.");
        },
        onError: (e) => toast.error(e.message || "Failed to update name."),
    });

    const changeRole = (user, field, value) =>
        mutation.mutate({
            id: user.id,
            body: {
                marketing: user.application_access?.marketing === "admin" ? "admin" : "user",
                store_purchase: user.application_access?.store_purchase === "admin" ? "admin" : "user",
                accounts: user.application_access?.accounts === "admin" ? "admin" : "user",
                hr: user.application_access?.hr === "admin" ? "admin" : "user",
                production: user.application_access?.production || "none",
                site_operation: user.application_access?.site_operation || "none",
                is_super_admin: !!user.is_super_admin,
                [field]: value,
            },
        });

    const applyWorkspace = (userId, ws) => {
        const payloadWs = normalizeWs(ws);
        wsMutation.mutate(
            { id: userId, workspace: payloadWs },
            {
                onSuccess: () => {
                    // Keep wsMap so picker stays on saved value
                    updateWsMap((prev) => ({ ...prev, [userId]: payloadWs }));
                    // Show "Saved!" briefly then clear
                    setSavedConfirm((prev) => ({ ...prev, [userId]: payloadWs }));
                    setTimeout(() => setSavedConfirm((prev) => { const n={...prev}; delete n[userId]; return n; }), 3000);
                },
            }
        );
    };

    return (
        <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
                Change workspace access (Marketing / Store / Accounts / HR / Production / All) or adjust admin roles per application.
            </p>
            <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full text-sm">
                    <thead className="bg-muted/50">
                        <tr>
                            <th className="p-3 text-left">User</th>
                            <th className="p-3 text-left">Workspace</th>
                            <th className="p-3 text-left">Marketing Role</th>
                            <th className="p-3 text-left">Store Role</th>
                            <th className="p-3 text-left">Accounts Role</th>
                            <th className="p-3 text-left">HR Role</th>
                            <th className="p-3 text-left">Production Role</th>
                            <th className="p-3 text-left">Site Op Role</th>
                            <th className="p-3 text-left">Super Admin</th>
                            <th className="p-3 text-center">Delete</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <tr><td className="p-4" colSpan="9">Loading…</td></tr>
                        ) : users.map((user) => {
                            // dbWs = what the database currently says for this user
                            const dbWs = getWorkspace(user.application_access);
                            // pickerWs = what the user has selected in the picker
                            // (initialise from DB on first load, then track user clicks)
                            const pickerWs = wsMap[user.id] ?? dbWs;
                            // Changed = picker differs from DB (save button should be active)
                            const hasChange = normalizeWs(pickerWs) !== normalizeWs(dbWs);
                            // Display label uses pickerWs so it shows selected value optimistically
                            const displayWs = wsMap[user.id] || dbWs;
                            return (
                                <tr key={user.id} className="border-t">
                                    <td className="p-3">
                                        {editingUserId === user.id ? (
                                            <div className="flex items-center gap-1.5">
                                                <input
                                                    autoFocus
                                                    type="text"
                                                    value={editingName}
                                                    onChange={(e) => setEditingName(e.target.value)}
                                                    onKeyDown={(e) => {
                                                        if (e.key === "Enter" && editingName.trim()) {
                                                            nameMutation.mutate({ id: user.id, name: editingName.trim() });
                                                        } else if (e.key === "Escape") {
                                                            setEditingUserId(null);
                                                            setEditingName("");
                                                        }
                                                    }}
                                                    className="h-8 w-44 rounded-md border border-cyan-500 bg-white px-2 text-sm font-medium outline-none ring-2 ring-cyan-100"
                                                />
                                                <button
                                                    type="button"
                                                    disabled={nameMutation.isPending || !editingName.trim()}
                                                    onClick={() => nameMutation.mutate({ id: user.id, name: editingName.trim() })}
                                                    title="Save name"
                                                    className="rounded-md bg-emerald-600 p-1.5 text-white hover:bg-emerald-700 disabled:opacity-50"
                                                >
                                                    <Check className="h-3.5 w-3.5" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => { setEditingUserId(null); setEditingName(""); }}
                                                    title="Cancel"
                                                    className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100"
                                                >
                                                    <X className="h-3.5 w-3.5" />
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="font-medium flex items-center gap-1.5">
                                                <span>{user.name}</span>
                                                <button
                                                    type="button"
                                                    onClick={() => { setEditingUserId(user.id); setEditingName(user.name || ""); }}
                                                    title="Edit user name"
                                                    className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-cyan-700"
                                                >
                                                    <PenLine className="h-3.5 w-3.5" />
                                                </button>
                                                {hasChange && (
                                                    <span className="rounded-full bg-amber-100 text-amber-700 text-[9px] font-bold px-1.5 py-0.5 uppercase tracking-wide">Unsaved</span>
                                                )}
                                            </div>
                                        )}
                                        <div className="text-xs text-muted-foreground">{user.email}</div>
                                    </td>
                                    <td className="p-3 min-w-[280px]">
                                        <div className="space-y-2">
                                            {/* Current / selected workspace label */}
                                            <div className="flex items-center gap-1.5 text-xs">
                                                <span className="font-medium text-foreground">Current:</span>
                                                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${getWorkspaceBadgeClass(displayWs)}`}>
                                                    {getWorkspaceLabel(displayWs)}
                                                </span>
                                                {savedConfirm[user.id] && (
                                                    <span className="text-emerald-600 font-bold text-[10px] animate-pulse">✓ Saved!</span>
                                                )}
                                            </div>
                                            {/* Workspace picker pills */}
                                            <WorkspacePicker
                                                selected={pickerWs}
                                                onChange={(ws) => {
                                                    updateWsMap((prev) => ({ ...prev, [user.id]: ws }));
                                                    setSavedConfirm((prev) => { const n={...prev}; delete n[user.id]; return n; });
                                                }}
                                            />
                                            {/* Save button — active when picker differs from DB */}
                                            <Button
                                                size="sm"
                                                variant={hasChange ? "default" : "outline"}
                                                className={`text-xs h-7 w-full transition-colors ${hasChange ? "shadow-sm" : "opacity-60"}`}
                                                disabled={wsMutation.isPending || !hasChange}
                                                onClick={() => applyWorkspace(user.id, pickerWs)}
                                            >
                                                {wsMutation.isPending ? "Saving…" : hasChange ? `Save → ${getWorkspaceLabel(pickerWs)}` : "Save Workspace"}
                                            </Button>
                                        </div>
                                    </td>
                                    <td className="p-3">
                                        <RoleSelect
                                            value={user.application_access?.marketing}
                                            onChange={(v) => changeRole(user, "marketing", v)}
                                        />
                                    </td>
                                    <td className="p-3">
                                        <RoleSelect
                                            value={user.application_access?.store_purchase}
                                            onChange={(v) => changeRole(user, "store_purchase", v)}
                                        />
                                    </td>
                                    <td className="p-3">
                                        <RoleSelect
                                            value={user.application_access?.accounts}
                                            onChange={(v) => changeRole(user, "accounts", v)}
                                        />
                                    </td>
                                    <td className="p-3">
                                        <RoleSelect
                                            value={user.application_access?.hr}
                                            onChange={(v) => changeRole(user, "hr", v)}
                                        />
                                    </td>
                                    <td className="p-3">
                                        <RoleSelect
                                            value={user.application_access?.production}
                                            onChange={(v) => changeRole(user, "production", v)}
                                        />
                                    </td>
                                    <td className="p-3">
                                        <RoleSelect
                                            value={user.application_access?.site_operation}
                                            onChange={(v) => changeRole(user, "site_operation", v)}
                                        />
                                    </td>
                                    <td className="p-3 text-center">
                                        <input
                                            type="checkbox"
                                            checked={!!user.is_super_admin}
                                            onChange={(e) => changeRole(user, "is_super_admin", e.target.checked)}
                                            aria-label={`Super Admin for ${user.name}`}
                                        />
                                    </td>
                                    <td className="p-3 text-center">
                                        <Button
                                            type="button"
                                            variant="destructive"
                                            size="sm"
                                            disabled={removeUser.isPending}
                                            onClick={() => {
                                                if (window.confirm(`Delete ${user.name} (${user.email})? Their login, application access and PO approval assignments will be removed.`))
                                                    removeUser.mutate(user.id);
                                            }}
                                        >
                                            Delete
                                        </Button>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
            <p className="text-xs text-muted-foreground">
                Workspace controls which apps a user can access. Role controls read-only vs. admin within that app.
            </p>
        </div>
    );
}

const HR_DEPT_OPTIONS = [
    {
        value: "head_office",
        label: "Head Office Department",
        icon: Building2,
        activeClass: "bg-blue-600 text-white border-blue-600 shadow-sm",
        idleClass: "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100",
    },
    {
        value: "site",
        label: "Site Department",
        icon: HardHat,
        activeClass: "bg-emerald-600 text-white border-emerald-600 shadow-sm",
        idleClass: "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100",
    },
    {
        value: "both",
        label: "Both Departments",
        icon: LayoutGrid,
        activeClass: "bg-indigo-600 text-white border-indigo-600 shadow-sm",
        idleClass: "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100",
    },
];

function HRDepartmentAccessTab() {
    const qc = useQueryClient();
    const { data: users = [], isLoading } = useQuery({
        queryKey: ["application-access-users"],
        queryFn: fetchApplicationAccessUsers,
    });
    const { data: categories = [] } = useQuery({
        queryKey: ["hr-categories"],
        queryFn: fetchHRCategories,
    });

    const catList = categories.length > 0
        ? categories
        : [
            { code: "head_office", name: "Rebar Employee" },
            { code: "site", name: "Site Employee" },
        ];

    const catMutation = useMutation({
        mutationFn: ({ id, categories: cats, hr_role, hr_can_manage_masters }) =>
            updateHRCategoryAccess(id, cats, hr_role, hr_can_manage_masters),
        onSuccess: (updated) => {
            qc.invalidateQueries({ queryKey: ["application-access-users"] });
            toast.success(`${updated?.name || "User"} HR permissions updated.`);
        },
        onError: (e) => toast.error(e.message || "Failed to update HR permissions."),
    });

    const toggleUserCategory = (user, catCode) => {
        const current = Array.isArray(user.hr_category_access) && user.hr_category_access.length > 0
            ? user.hr_category_access
            : [user.hr_department_access === "site" ? "site" : "head_office"];

        if (catCode === "all") {
            catMutation.mutate({ id: user.id, categories: ["all"] });
            return;
        }

        let next;
        if (current.includes("all")) {
            next = [catCode];
        } else if (current.includes(catCode)) {
            if (current.length <= 1) {
                toast.info("At least one category must remain selected.");
                return;
            }
            next = current.filter((c) => c !== catCode);
        } else {
            next = [...current, catCode];
        }
        catMutation.mutate({ id: user.id, categories: next });
    };

    const setUserHRRole = (user, nextRole) => {
        const current = Array.isArray(user.hr_category_access) && user.hr_category_access.length > 0
            ? user.hr_category_access
            : [user.hr_department_access === "site" ? "site" : "head_office"];
        catMutation.mutate({ id: user.id, categories: current, hr_role: nextRole });
    };

    const toggleManageMasters = (user) => {
        const current = Array.isArray(user.hr_category_access) && user.hr_category_access.length > 0
            ? user.hr_category_access
            : [user.hr_department_access === "site" ? "site" : "head_office"];
        catMutation.mutate({
            id: user.id,
            categories: current,
            hr_can_manage_masters: !user.hr_can_manage_masters,
        });
    };

    return (
        <div className="space-y-4">
            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-4 text-sm text-blue-950">
                <p className="font-semibold">HR Category &amp; Admin Access Management (Super Admin Only)</p>
                <p className="mt-1 text-xs text-blue-800">
                    Dashboard is visible to all HR users. Choose who is <strong>HR Admin</strong> vs <strong>Read-Only User</strong>, and assign either <strong>All Categories (Total)</strong> or any combination of specific employee categories (e.g. Rebar only, Site only, JBEC only, or multiple).
                </p>
            </div>

            <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full text-sm">
                    <thead className="bg-muted/50">
                        <tr>
                            <th className="p-3 text-left">User</th>
                            <th className="p-3 text-left">HR Role</th>
                            <th className="p-3 text-left">Assigned HR Employee Categories</th>
                            <th className="p-3 text-center">+ Manage (Group / Location)</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <tr><td className="p-4" colSpan="4">Loading…</td></tr>
                        ) : users.map((user) => {
                            const hrRole = user.is_super_admin ? "super_admin" : (user.application_access?.hr || "none");
                            const currentCats = user.is_super_admin
                                ? ["all"]
                                : (Array.isArray(user.hr_category_access) && user.hr_category_access.length > 0
                                    ? user.hr_category_access
                                    : (user.hr_department_access === "both" ? ["all"] : [user.hr_department_access || "head_office"]));
                            const isAll = currentCats.includes("all");

                            return (
                                <tr key={user.id} className="border-t">
                                    <td className="p-3">
                                        <div className="font-semibold text-foreground">{user.name}</div>
                                        <div className="text-xs text-muted-foreground">{user.email}</div>
                                    </td>
                                    <td className="p-3">
                                        {user.is_super_admin ? (
                                            <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                                                Super Admin
                                            </span>
                                        ) : (
                                            <select
                                                value={hrRole}
                                                disabled={catMutation.isPending}
                                                onChange={(e) => setUserHRRole(user, e.target.value)}
                                                className="h-8 rounded-md border bg-background px-2 text-xs font-semibold"
                                            >
                                                <option value="admin">HR Admin</option>
                                                <option value="user">HR User (Read-Only)</option>
                                                <option value="none">No HR Access</option>
                                            </select>
                                        )}
                                    </td>
                                    <td className="p-3">
                                        {user.is_super_admin ? (
                                            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-3 py-1 text-xs font-semibold text-indigo-800">
                                                <LayoutGrid className="h-3.5 w-3.5" />
                                                All Categories (Super Admin)
                                            </span>
                                        ) : (
                                            <div className="flex flex-wrap gap-1.5">
                                                <button
                                                    type="button"
                                                    disabled={catMutation.isPending}
                                                    onClick={() => toggleUserCategory(user, "all")}
                                                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                                                        isAll
                                                            ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                                                            : "bg-background text-slate-700 border-slate-300 hover:border-indigo-400"
                                                    }`}
                                                >
                                                    <LayoutGrid className="h-3 w-3" />
                                                    All Categories (Total)
                                                    {isAll && <Check className="h-3 w-3" />}
                                                </button>
                                                {catList.map((cat) => {
                                                    const active = !isAll && currentCats.includes(cat.code);
                                                    return (
                                                        <button
                                                            key={cat.code}
                                                            type="button"
                                                            disabled={catMutation.isPending}
                                                            onClick={() => toggleUserCategory(user, cat.code)}
                                                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                                                                active
                                                                    ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                                                                    : "bg-background text-slate-700 border-slate-300 hover:border-blue-400"
                                                            }`}
                                                        >
                                                            {cat.name}
                                                            {active && <Check className="h-3 w-3" />}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </td>
                                    <td className="p-3 text-center">
                                        {user.is_super_admin ? (
                                            <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                                Always
                                            </span>
                                        ) : (
                                            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none text-xs font-medium text-slate-700">
                                                <input
                                                    type="checkbox"
                                                    checked={Boolean(user.hr_can_manage_masters)}
                                                    disabled={catMutation.isPending || hrRole === "none"}
                                                    onChange={() => toggleManageMasters(user)}
                                                    className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                                />
                                                <span>{user.hr_can_manage_masters ? "Allowed" : "No"}</span>
                                            </label>
                                        )}
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ── Production Role Permissions Tab ──────────────────────────────────────────
function ProductionRolePermissionsTab() {
    const qc = useQueryClient();
    const { data: userPerms = [], isLoading } = useQuery({
        queryKey: ["prod-user-perms"],
        queryFn: fetchProdUserPermissions,
    });
    const permMut = useMutation({
        mutationFn: ({ userId, body }) => updateProdUserPermissions(userId, body),
        onSuccess: () => {
            toast.success("Production role permissions updated.");
            qc.invalidateQueries({ queryKey: ["prod-user-perms"] });
        },
        onError: (e) => toast.error(e.message),
    });

    if (isLoading) return <div className="p-8 text-center text-sm text-muted-foreground">Loading production permissions...</div>;

    return (
        <div className="rounded-xl border bg-card shadow-card overflow-hidden">
            <div className="border-b px-4 py-3 bg-muted/30">
                <p className="font-semibold text-sm">Production Department — User Role Permissions (Super Admin Only)</p>
                <p className="text-xs text-muted-foreground">Assign Production roles and granular module permissions per user.</p>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-xs">
                    <thead className="bg-slate-900 text-white uppercase">
                        <tr>
                            <th className="px-3 py-2.5 text-left">User</th>
                            <th className="px-3 py-2.5 text-left">Production Role</th>
                            <th className="px-2 py-2.5 text-center">Machines</th>
                            <th className="px-2 py-2.5 text-center">Plans</th>
                            <th className="px-2 py-2.5 text-center">Entry</th>
                            <th className="px-2 py-2.5 text-center">QC</th>
                            <th className="px-2 py-2.5 text-center">Packing</th>
                            <th className="px-2 py-2.5 text-center">Approve</th>
                            <th className="px-2 py-2.5 text-center">Correct</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {userPerms.map((u) => (
                            <tr key={u.user_id} className="hover:bg-muted/30">
                                <td className="px-3 py-2.5 font-semibold">{u.name} <span className="text-muted-foreground">({u.email})</span></td>
                                <td className="px-3 py-2.5">
                                    <select
                                        disabled={u.is_super_admin}
                                        value={u.prod_role}
                                        onChange={(e) => permMut.mutate({ userId: u.user_id, body: { ...u, prod_role: e.target.value } })}
                                        className="h-7 rounded border px-1.5 bg-background text-[11px]"
                                    >
                                        <option value="admin">Admin</option>
                                        <option value="production_manager">Production Manager</option>
                                        <option value="machine_operator">Machine Operator</option>
                                        <option value="quality_inspector">Quality Inspector</option>
                                        <option value="packing_operator">Packing Operator</option>
                                    </select>
                                </td>
                                {["can_manage_machines", "can_create_plan", "can_enter_production", "can_quality_inspect", "can_packing", "can_approve_entries", "can_correct_entries"].map((pk) => (
                                    <td key={pk} className="px-2 py-2.5 text-center">
                                        <input
                                            type="checkbox"
                                            disabled={u.is_super_admin}
                                            checked={Boolean(u[pk])}
                                            onChange={(e) => permMut.mutate({ userId: u.user_id, body: { ...u, [pk]: e.target.checked } })}
                                        />
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

// ── Main Page ──────────────────────────────────────────────────────────────────
export default function ApplicationAccessManagement() {
    const [tab, setTab] = useState("approvals");
    const navigate = useNavigate();

    const { data: pendingUsers = [] } = useQuery({
        queryKey: ["pending-users"],
        queryFn: fetchPendingUsers,
    });

    const tabs = [
        { id: "approvals", label: "Approvals", icon: ClipboardList, badge: pendingUsers.length },
        { id: "access", label: "Access Management", icon: Users },
        { id: "hr-department", label: "HR Department Access Management", icon: Building2 },
        { id: "production-roles", label: "Production Role Permissions", icon: Factory },
    ];

    return (
        <main className="min-h-screen bg-background">
            {/* Header */}
            <div className="border-b bg-card">
                <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
                    <div className="flex items-center gap-4 py-4">
                        <Button variant="ghost" size="sm" onClick={() => navigate("/")} className="gap-1.5 text-muted-foreground">
                            <ArrowLeft className="h-4 w-4" /> Back
                        </Button>
                        <div className="flex items-center gap-2">
                            <ShieldCheck className="h-6 w-6 text-primary" />
                            <div>
                                <h1 className="text-xl font-bold">Super Admin</h1>
                                <p className="text-xs text-muted-foreground">Manage user approvals and workspace access</p>
                            </div>
                        </div>
                    </div>

                    {/* Tabs */}
                    <div className="flex gap-1 pb-0">
                        {tabs.map(({ id, label, icon: Icon, badge }) => (
                            <button
                                key={id}
                                onClick={() => setTab(id)}
                                className={`relative flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                                    tab === id
                                        ? "border-primary text-primary"
                                        : "border-transparent text-muted-foreground hover:text-foreground"
                                }`}
                            >
                                <Icon className="h-4 w-4" />
                                {label}
                                {badge > 0 && (
                                    <span className="ml-1 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-white">
                                        {badge}
                                    </span>
                                )}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Content */}
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-6">
                {tab === "approvals" && <ApprovalsTab />}
                {tab === "access" && <AccessTab />}
                {tab === "hr-department" && <HRDepartmentAccessTab />}
                {tab === "production-roles" && <ProductionRolePermissionsTab />}
            </div>
        </main>
    );
}
