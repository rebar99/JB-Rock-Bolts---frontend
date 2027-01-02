import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
    BarChart3,
    CalendarCheck,
    Check,
    ChevronDown,
    ChevronRight,
    Database,
    FolderCog,
    IndianRupee,
    LayoutDashboard,
    Menu,
    Pencil,
    Plus,
    Trash2,
    Users,
    X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import {
    createHRCategory,
    deleteHRCategory,
    fetchHRCategories,
    fetchHRAttendanceChangeRequests,
    updateHRCategory,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

const DROPDOWN_SECTIONS = [
    { key: "employees", label: "Employee Details", totalLabel: "Total Employee Details", target: "employees", Icon: Users, allowCategoryManage: true },
    { key: "attendance", label: "Attendance", totalLabel: "Total Attendance Employee", target: "attendance", Icon: CalendarCheck },
    { key: "salary", label: "Salary Management", totalLabel: "Total Salary Management", target: "salary", Icon: IndianRupee },
    { key: "attendance-report", label: "Leave Management Report", totalLabel: "Total Leave Management Report", target: "attendance-report", Icon: BarChart3 },
];

const DEFAULT_CATEGORIES = [
    { id: 1, code: "head_office", name: "Rebar Employee" },
    { id: 2, code: "site", name: "Site Employee" },
];

function SidebarContent({ slug, navigate, isAdmin, categories, onOpenManageCategories, onClose }) {
    const { user, activeHRDepartment, hrCategoryAccess, selectHRDepartment } = useAuth();
    const isSuperAdmin = Boolean(user?.is_super_admin);
    const hasAllAccess = isSuperAdmin || (Array.isArray(hrCategoryAccess) && hrCategoryAccess.includes("all"));

    const { data: pendingAttResp } = useQuery({
        queryKey: ["hr-att-change-requests", "pending"],
        queryFn: () => fetchHRAttendanceChangeRequests("pending"),
        refetchInterval: 15_000,
    });
    const pendingAttCount = pendingAttResp?.can_approve ? Number(pendingAttResp?.pending_count || 0) : 0;

    const [openMenus, setOpenMenus] = useState(() => ({
        employees: slug === "employees" || !slug || slug === "dashboard",
        attendance: slug === "attendance",
        "attendance-report": slug === "attendance-report",
        salary: slug === "salary",
    }));

    useEffect(() => {
        if (["employees", "attendance", "attendance-report", "salary"].includes(slug)) {
            setOpenMenus((prev) => ({ ...prev, [slug]: true }));
        }
    }, [slug]);

    const toggleMenu = (key) => {
        setOpenMenus((prev) => ({ ...prev, [key]: !prev[key] }));
    };

    const visibleCategories = useMemo(() => {
        if (hasAllAccess) return categories;
        const allowedSet = new Set(hrCategoryAccess || []);
        const filtered = categories.filter((c) => allowedSet.has(c.code));
        return filtered.length ? filtered : categories.slice(0, 1);
    }, [categories, hasAllAccess, hrCategoryAccess]);

    const canViewTotal = hasAllAccess || visibleCategories.length > 1;

    const activeCat = categories.find((c) => c.code === activeHRDepartment);

    const goDashboard = () => {
        navigate("/hr");
        onClose?.();
    };

    const goCategoryPage = (target, catCode) => {
        selectHRDepartment(catCode);
        navigate(`/hr/${target}`);
        onClose?.();
    };

    const goAdminPage = (target) => {
        navigate(`/hr/${target}`);
        onClose?.();
    };

    const isDashboardActive = !slug || slug === "dashboard";
    const visibleSections = isAdmin
        ? DROPDOWN_SECTIONS
        : DROPDOWN_SECTIONS.filter((s) => s.key === "attendance");

    return (
        <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
            {/* Header */}
            <div className="border-b border-sidebar-border px-5 py-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-cyan-400/15 text-cyan-200">
                        <Users className="h-5 w-5" />
                    </div>
                    <div>
                        <p className="font-bold text-white">HR Department</p>
                        <p className="mt-0.5 text-[11px] font-semibold tracking-wide text-cyan-300 uppercase">
                            {isDashboardActive ? "HR Management" : (activeCat?.name || "HR Management")}
                        </p>
                    </div>
                </div>
                {onClose && (
                    <button onClick={onClose} className="lg:hidden text-sidebar-foreground/60 hover:text-white p-1">
                        <X className="h-5 w-5" />
                    </button>
                )}
            </div>

            {/* Navigation Menu */}
            <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-1">
                <p className="px-3 pb-2 text-[10px] uppercase tracking-widest text-sidebar-foreground/50">Main Menu</p>

                {/* Single Common Dashboard */}
                <button
                    onClick={goDashboard}
                    className={cn(
                        "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-all",
                        isDashboardActive
                            ? "border-l-2 border-cyan-400 bg-sidebar-accent text-white shadow-sm"
                            : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white"
                    )}
                >
                    <LayoutDashboard className={cn("h-4 w-4 shrink-0", isDashboardActive ? "text-cyan-300" : "text-sidebar-foreground/70")} />
                    <span>Dashboard</span>
                </button>

                {/* Category Dropdown Sections */}
                {visibleSections.map(({ key, label, totalLabel, target, Icon, allowCategoryManage }) => {
                    const isSectionActive = slug === target;
                    const isExpanded = Boolean(openMenus[key]);
                    return (
                        <div key={key} className="space-y-0.5">
                            <button
                                type="button"
                                onClick={() => toggleMenu(key)}
                                className={cn(
                                    "flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-all",
                                    isSectionActive
                                        ? "border-l-2 border-cyan-400 bg-sidebar-accent text-white shadow-sm"
                                        : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white"
                                )}
                            >
                                <span className="flex items-center gap-3 min-w-0">
                                    <Icon className={cn("h-4 w-4 shrink-0", isSectionActive ? "text-cyan-300" : "text-sidebar-foreground/70")} />
                                    <span className="leading-snug">{label}</span>
                                    {key === "attendance" && pendingAttCount > 0 && (
                                        <span className="inline-flex items-center justify-center rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white leading-none">
                                            {pendingAttCount}
                                        </span>
                                    )}
                                </span>
                                {isExpanded ? (
                                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-sidebar-foreground/60" />
                                ) : (
                                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-sidebar-foreground/60" />
                                )}
                            </button>

                            {isExpanded && (
                                <div className="ml-4 pl-3 border-l border-sidebar-border/70 space-y-0.5 py-1">
                                    {totalLabel && canViewTotal && (
                                        <button
                                            type="button"
                                            onClick={() => goCategoryPage(target, "all")}
                                            className={cn(
                                                "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-all",
                                                isSectionActive && activeHRDepartment === "all"
                                                    ? "bg-cyan-500/20 text-cyan-200 font-semibold"
                                                    : "text-sidebar-foreground/85 hover:bg-sidebar-accent/70 hover:text-white"
                                            )}
                                        >
                                            <span className="leading-snug">{totalLabel}</span>
                                            {isSectionActive && activeHRDepartment === "all" && (
                                                <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 shrink-0" />
                                            )}
                                        </button>
                                    )}
                                    {visibleCategories.map((cat) => {
                                        const isCatActive = isSectionActive && activeHRDepartment === cat.code;
                                        return (
                                            <button
                                                key={`${key}-${cat.code}`}
                                                type="button"
                                                onClick={() => goCategoryPage(target, cat.code)}
                                                className={cn(
                                                    "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-all",
                                                    isCatActive
                                                        ? "bg-cyan-500/20 text-cyan-200 font-semibold"
                                                        : "text-sidebar-foreground/75 hover:bg-sidebar-accent/70 hover:text-white"
                                                )}
                                            >
                                                <span className="truncate">{cat.name}</span>
                                                {isCatActive && <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 shrink-0" />}
                                            </button>
                                        );
                                    })}

                                    {allowCategoryManage && isSuperAdmin && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onOpenManageCategories();
                                                onClose?.();
                                            }}
                                            className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/15 transition-all mt-1"
                                        >
                                            <FolderCog className="h-3.5 w-3.5 shrink-0" />
                                            <span>Manage Categories</span>
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    );
                })}

                {isAdmin && (
                    <>
                        <div className="px-3 pt-5 pb-2 text-[10px] uppercase tracking-widest text-sidebar-foreground/50">Admin</div>
                        <button
                            onClick={() => goAdminPage("system-backup")}
                            className={cn(
                                "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-all",
                                slug === "system-backup"
                                    ? "border-l-2 border-cyan-400 bg-sidebar-accent text-white shadow-sm"
                                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white"
                            )}
                        >
                            <Database className={cn("h-4 w-4 shrink-0", slug === "system-backup" ? "text-cyan-300" : "text-sidebar-foreground/70")} />
                            <span>System Backup</span>
                        </button>
                    </>
                )}
            </nav>

            {/* Footer */}
            <div className="p-4 border-t border-sidebar-border">
                <div className="rounded-lg bg-sidebar-accent/30 p-2.5">
                    <div className="text-xs font-semibold text-white">HR Department</div>
                    <div className="text-[10px] text-sidebar-foreground/60 mt-0.5">HR Management System</div>
                </div>
            </div>
        </div>
    );
}

export default function HRSidebar() {
    const navigate = useNavigate();
    const location = useLocation();
    const queryClient = useQueryClient();
    const { user, applicationRole } = useAuth();
    const pathParts = location.pathname.split("/");
    const slug = pathParts[2] || "";
    const role = applicationRole("hr");
    const isAdmin = Boolean(user?.is_super_admin || role === "admin");
    const isSuperAdmin = Boolean(user?.is_super_admin);

    const [mobileOpen, setMobileOpen] = useState(false);
    const [manageOpen, setManageOpen] = useState(false);
    const [newCatName, setNewCatName] = useState("");
    const [editingId, setEditingId] = useState(null);
    const [editingName, setEditingName] = useState("");
    const [busy, setBusy] = useState(false);

    const { data: fetchedCategories = [] } = useQuery({
        queryKey: ["hr-categories"],
        queryFn: fetchHRCategories,
        staleTime: 60_000,
    });

    const categories = fetchedCategories.length > 0 ? fetchedCategories : DEFAULT_CATEGORIES;

    const refreshCategories = () => {
        queryClient.invalidateQueries({ queryKey: ["hr-categories"] });
    };

    const handleAddCategory = async (e) => {
        e.preventDefault();
        const trimmed = newCatName.trim();
        if (!trimmed) return;
        setBusy(true);
        try {
            await createHRCategory(trimmed);
            toast.success(`Category "${trimmed}" added.`);
            setNewCatName("");
            refreshCategories();
        } catch (err) {
            toast.error(err.message || "Failed to add category");
        } finally {
            setBusy(false);
        }
    };

    const handleRenameCategory = async (catId) => {
        const trimmed = editingName.trim();
        if (!trimmed) return;
        setBusy(true);
        try {
            await updateHRCategory(catId, trimmed);
            toast.success(`Category renamed to "${trimmed}".`);
            setEditingId(null);
            setEditingName("");
            refreshCategories();
        } catch (err) {
            toast.error(err.message || "Failed to rename category");
        } finally {
            setBusy(false);
        }
    };

    const handleDeleteCategory = async (cat) => {
        setBusy(true);
        try {
            await deleteHRCategory(cat.id);
            toast.success(`Category "${cat.name}" deleted.`);
            refreshCategories();
        } catch (err) {
            toast.error(err.message || "Failed to delete category");
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <button
                onClick={() => setMobileOpen(true)}
                className="fixed top-4 left-4 z-40 lg:hidden flex h-9 w-9 items-center justify-center rounded-lg bg-sidebar text-white shadow-lg"
                aria-label="Open menu"
            >
                <Menu className="h-5 w-5" />
            </button>

            {mobileOpen && (
                <div
                    className="fixed inset-0 z-40 bg-black/50 lg:hidden"
                    onClick={() => setMobileOpen(false)}
                />
            )}

            <div
                className={cn(
                    "fixed inset-y-0 left-0 z-50 w-64 transform transition-transform duration-300 ease-in-out lg:hidden",
                    mobileOpen ? "translate-x-0" : "-translate-x-full"
                )}
            >
                <SidebarContent
                    slug={slug}
                    navigate={navigate}
                    isAdmin={isAdmin}
                    categories={categories}
                    onOpenManageCategories={() => setManageOpen(true)}
                    onClose={() => setMobileOpen(false)}
                />
            </div>

            <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block">
                <SidebarContent
                    slug={slug}
                    navigate={navigate}
                    isAdmin={isAdmin}
                    categories={categories}
                    onOpenManageCategories={() => setManageOpen(true)}
                />
            </aside>

            {isSuperAdmin && (
                <Dialog open={manageOpen} onOpenChange={setManageOpen}>
                    <DialogContent className="sm:max-w-md">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2 text-base">
                                <FolderCog className="h-4 w-4 text-primary" />
                                Manage Employee Categories
                            </DialogTitle>
                            <DialogDescription className="text-xs">
                                Add, rename, or remove HR employee categories. Changes automatically update Employee Details, Attendance, Attendance Report, and Salary Management menus.
                            </DialogDescription>
                        </DialogHeader>

                        <form onSubmit={handleAddCategory} className="flex items-center gap-2">
                            <Input
                                placeholder="New category name (e.g. Plant Staff)"
                                value={newCatName}
                                onChange={(e) => setNewCatName(e.target.value)}
                                className="h-9 text-xs"
                                disabled={busy}
                            />
                            <Button type="submit" size="sm" disabled={busy || !newCatName.trim()} className="shrink-0">
                                <Plus className="mr-1 h-3.5 w-3.5" />
                                Add
                            </Button>
                        </form>

                        <div className="max-h-64 space-y-2 overflow-y-auto py-1">
                            {categories.map((cat) => (
                                <div key={cat.id} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
                                    {editingId === cat.id ? (
                                        <div className="flex flex-1 items-center gap-1.5">
                                            <Input
                                                value={editingName}
                                                onChange={(e) => setEditingName(e.target.value)}
                                                className="h-8 text-xs"
                                                autoFocus
                                                disabled={busy}
                                            />
                                            <Button
                                                type="button"
                                                size="icon"
                                                variant="outline"
                                                className="h-8 w-8 text-emerald-600"
                                                disabled={busy || !editingName.trim()}
                                                onClick={() => handleRenameCategory(cat.id)}
                                            >
                                                <Check className="h-3.5 w-3.5" />
                                            </Button>
                                            <Button
                                                type="button"
                                                size="icon"
                                                variant="ghost"
                                                className="h-8 w-8"
                                                onClick={() => { setEditingId(null); setEditingName(""); }}
                                            >
                                                <X className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                    ) : (
                                        <>
                                            <div className="min-w-0 flex-1">
                                                <p className="truncate text-xs font-semibold text-foreground">{cat.name}</p>
                                                <p className="text-[10px] text-muted-foreground">
                                                    {cat.employee_count ?? 0} employee{cat.employee_count === 1 ? "" : "s"}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-1">
                                                <Button
                                                    type="button"
                                                    size="icon"
                                                    variant="ghost"
                                                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                                                    title="Rename category"
                                                    onClick={() => {
                                                        setEditingId(cat.id);
                                                        setEditingName(cat.name);
                                                    }}
                                                >
                                                    <Pencil className="h-3.5 w-3.5" />
                                                </Button>
                                                {categories.length > 1 && (cat.employee_count ?? 0) === 0 && (
                                                    <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-7 w-7 text-destructive hover:bg-destructive/10"
                                                        title="Delete category"
                                                        disabled={busy}
                                                        onClick={() => handleDeleteCategory(cat)}
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </Button>
                                                )}
                                            </div>
                                        </>
                                    )}
                                </div>
                            ))}
                        </div>

                        <DialogFooter>
                            <Button variant="outline" size="sm" onClick={() => setManageOpen(false)}>
                                Close
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </>
    );
}
