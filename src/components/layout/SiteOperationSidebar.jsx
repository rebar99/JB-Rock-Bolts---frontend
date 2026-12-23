import { useLocation, useNavigate } from "react-router-dom";
import {
    ClipboardList,
    HardHat,
    LayoutDashboard,
    Package,
    X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useAuth } from "@/context/AuthContext";

const NAV_ITEMS = [
    { path: "/site-operation/dashboard", label: "Dashboard", Icon: LayoutDashboard },
    { path: "/site-operation/dpr", label: "DPR Management", Icon: ClipboardList },
    { path: "/site-operation/consumables", label: "Consumable Management", Icon: Package },
];

function SidebarContent({ pathname, navigate, onClose, isAdmin }) {
    const go = (path) => {
        navigate(path);
        onClose?.();
    };

    const isActive = (path) => {
        if (path.endsWith("/dashboard")) {
            return pathname === "/site-operation" || pathname === "/site-operation/" || pathname === "/site-operation/dashboard";
        }
        return pathname.startsWith(path);
    };

    return (
        <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
            <div className="border-b border-sidebar-border px-5 py-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-teal-400/15 text-teal-300">
                        <HardHat className="h-5 w-5" />
                    </div>
                    <div>
                        <p className="font-bold text-white leading-tight">Site Operation</p>
                        <p className="mt-0.5 text-[10px] font-semibold tracking-wide text-teal-300 uppercase">
                            DPR & Consumables
                        </p>
                    </div>
                </div>
                {onClose && (
                    <button onClick={onClose} className="lg:hidden text-sidebar-foreground/60 hover:text-white p-1">
                        <X className="h-5 w-5" />
                    </button>
                )}
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
                <p className="px-3 pb-1 text-[10px] uppercase tracking-widest text-sidebar-foreground/50">
                    Site Operation Menu
                </p>

                {NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin).map((item) => {
                    const active = isActive(item.path);
                    const Icon = item.Icon;
                    return (
                        <button
                            key={item.path}
                            type="button"
                            onClick={() => go(item.path)}
                            className={cn(
                                "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-all",
                                active
                                    ? "bg-teal-500/20 text-white border border-teal-400/30"
                                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white"
                            )}
                        >
                            <Icon className="h-4 w-4 shrink-0 text-teal-300" />
                            <span>{item.label}</span>
                        </button>
                    );
                })}
            </nav>

            <div className="border-t border-sidebar-border p-3">
                <button
                    type="button"
                    onClick={() => go("/")}
                    className="w-full rounded-lg border border-sidebar-border px-3 py-2 text-xs font-medium text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white transition"
                >
                    ← Switch Workspace
                </button>
            </div>
        </div>
    );
}

export default function SiteOperationSidebar({ mobileOpen, onOpenChange }) {
    const location = useLocation();
    const navigate = useNavigate();
    const { user, applicationRole } = useAuth();
    const isAdmin = Boolean(user?.is_super_admin || applicationRole("site_operation") === "admin");

    return (
        <>
            <aside className="hidden lg:block w-64 shrink-0 border-r border-sidebar-border bg-sidebar">
                <SidebarContent pathname={location.pathname} navigate={navigate} isAdmin={isAdmin} />
            </aside>
            <Sheet open={mobileOpen} onOpenChange={onOpenChange}>
                <SheetContent side="left" className="w-64 p-0 bg-sidebar border-sidebar-border">
                    <SidebarContent
                        pathname={location.pathname}
                        navigate={navigate}
                        onClose={() => onOpenChange(false)}
                        isAdmin={isAdmin}
                    />
                </SheetContent>
            </Sheet>
        </>
    );
}
