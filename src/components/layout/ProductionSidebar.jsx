import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
    BarChart3,
    Boxes,
    ChevronDown,
    ChevronRight,
    Cog,
    Database,
    Factory,
    Layers,
    LayoutDashboard,
    PlaySquare,
    X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { Sheet, SheetContent } from "@/components/ui/sheet";

const SUB_MENUS = [
    { key: "machines", label: "Machine Management", Icon: Cog },
    { key: "entry", label: "Production Entry", Icon: PlaySquare },
    { key: "stock", label: "Stock Management", Icon: Boxes },
    { key: "reports", label: "Production Reports", Icon: BarChart3 },
];

const PRODUCTS = [
    { id: "coupler", label: "Coupler", basePath: "/production" },
    { id: "micropile", label: "Micropile/Umbrellapipes", basePath: "/production/micropile" },
    { id: "dcp", label: "DCP Anchor", basePath: "/production/dcp" },
];

function getActiveInfo(pathname) {
    const parts = pathname.split("/").filter(Boolean); // ["production", ...]
    const second = parts[1] || "";
    if (!second || second === "overview" || second === "dashboard") {
        return { product: "overview", sub: "" };
    }
    if (second === "micropile") {
        return { product: "micropile", sub: parts[2] || "" };
    }
    if (second === "dcp") {
        return { product: "dcp", sub: parts[2] || "" };
    }
    return { product: "coupler", sub: second };
}

function SidebarContent({ pathname, navigate, onClose }) {
    const { user, applicationRole } = useAuth();
    const isAdmin = Boolean(user?.is_super_admin || applicationRole("production") === "admin");
    const { product: activeProduct, sub: activeSub } = getActiveInfo(pathname);
    const [openGroups, setOpenGroups] = useState(
        activeProduct !== "overview" ? { [activeProduct]: true } : {}
    );

    useEffect(() => {
        if (activeProduct !== "overview") {
            setOpenGroups((prev) => ({ ...prev, [activeProduct]: true }));
        }
    }, [activeProduct]);

    const toggleGroup = (id) => {
        setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    const go = (path) => {
        navigate(path);
        onClose?.();
    };

    return (
        <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
            <div className="border-b border-sidebar-border px-5 py-5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-amber-400/15 text-amber-300">
                        <Factory className="h-5 w-5" />
                    </div>
                    <div>
                        <p className="font-bold text-white leading-tight">Production Dept.</p>
                        <p className="mt-0.5 text-[10px] font-semibold tracking-wide text-amber-300 uppercase">
                            Rebar Couplers India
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
                    Manufacturing Menu
                </p>

                <button
                    type="button"
                    onClick={() => go("/production/overview")}
                    className={cn(
                        "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-semibold transition-all mb-1",
                        activeProduct === "overview"
                            ? "bg-amber-500/20 text-amber-200 border border-amber-400/30"
                            : "text-sidebar-foreground/90 hover:bg-sidebar-accent hover:text-white"
                    )}
                >
                    <LayoutDashboard className="h-4 w-4 shrink-0 text-amber-300" />
                    <span className="truncate">Dashboard</span>
                </button>

                {PRODUCTS.map((prod) => {
                    const isExpanded = !!openGroups[prod.id];
                    const isCurrentProduct = activeProduct === prod.id;
                    return (
                        <div key={prod.id} className="space-y-0.5">
                            <button
                                type="button"
                                onClick={() => toggleGroup(prod.id)}
                                className={cn(
                                    "flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-semibold transition-all",
                                    isCurrentProduct
                                        ? "bg-sidebar-accent text-white"
                                        : "text-sidebar-foreground/85 hover:bg-sidebar-accent/70 hover:text-white"
                                )}
                            >
                                <span className="flex items-center gap-2.5 truncate">
                                    <Layers className="h-4 w-4 shrink-0 text-amber-300" />
                                    <span className="truncate">{prod.label}</span>
                                </span>
                                {isExpanded ? (
                                    <ChevronDown className="h-4 w-4 shrink-0 opacity-70" />
                                ) : (
                                    <ChevronRight className="h-4 w-4 shrink-0 opacity-70" />
                                )}
                            </button>

                            {isExpanded && (
                                <div className="ml-3 border-l border-sidebar-border/60 pl-2 py-0.5 space-y-0.5">
                                    {SUB_MENUS.map(({ key, label, Icon }) => {
                                        const path = key ? `${prod.basePath}/${key}` : prod.basePath;
                                        const active = isCurrentProduct && (activeSub === key || (key === "" && activeSub === "dashboard"));
                                        return (
                                            <button
                                                key={path}
                                                type="button"
                                                onClick={() => go(path)}
                                                className={cn(
                                                    "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] font-medium transition-all",
                                                    active
                                                        ? "bg-amber-500/20 text-amber-200 border border-amber-400/30"
                                                        : "text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-white"
                                                )}
                                            >
                                                <Icon className="h-3.5 w-3.5 shrink-0" />
                                                <span className="truncate">{label}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    );
                })}

                {isAdmin && (
                    <>
                        <div className="px-3 pt-5 pb-2 text-[10px] uppercase tracking-widest text-sidebar-foreground/50">
                            Admin
                        </div>
                        <button
                            type="button"
                            onClick={() => go("/production/system-backup")}
                            className={cn(
                                "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-all",
                                activeProduct === "coupler" && activeSub === "system-backup"
                                    ? "bg-amber-500/20 text-amber-200 border border-amber-400/30"
                                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-white"
                            )}
                        >
                            <Database
                                className={cn(
                                    "h-4 w-4 shrink-0",
                                    activeProduct === "coupler" && activeSub === "system-backup"
                                        ? "text-amber-300"
                                        : "text-sidebar-foreground/70"
                                )}
                            />
                            <span>System Backup</span>
                        </button>
                    </>
                )}
            </nav>
        </div>
    );
}

export default function ProductionSidebar({ mobileOpen, onOpenChange }) {
    const location = useLocation();
    const navigate = useNavigate();

    return (
        <>
            <aside className="hidden lg:block w-64 shrink-0 border-r border-sidebar-border bg-sidebar min-h-screen sticky top-0 h-screen">
                <SidebarContent pathname={location.pathname} navigate={navigate} />
            </aside>

            <Sheet open={mobileOpen} onOpenChange={onOpenChange}>
                <SheetContent side="left" className="p-0 w-72 bg-sidebar border-sidebar-border">
                    <SidebarContent pathname={location.pathname} navigate={navigate} onClose={() => onOpenChange?.(false)} />
                </SheetContent>
            </Sheet>
        </>
    );
}
