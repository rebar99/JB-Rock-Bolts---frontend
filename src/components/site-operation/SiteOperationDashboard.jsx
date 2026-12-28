import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
    AlertTriangle,
    ArrowDownToLine,
    ArrowLeftRight,
    ArrowUpFromLine,
    Building2,
    CalendarDays,
    CheckCircle2,
    ClipboardList,
    Cog,
    FolderKanban,
    Layers,
    Moon,
    Package,
    RotateCcw,
    Sun,
    TrendingUp,
} from "lucide-react";
import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Legend,
    Pie,
    PieChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts";
import { siteApi } from "@/lib/siteOperationApi";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const MONTHS = [
    { value: 1, label: "January" }, { value: 2, label: "February" }, { value: 3, label: "March" },
    { value: 4, label: "April" }, { value: 5, label: "May" }, { value: 6, label: "June" },
    { value: 7, label: "July" }, { value: 8, label: "August" }, { value: 9, label: "September" },
    { value: 10, label: "October" }, { value: 11, label: "November" }, { value: 12, label: "December" },
];

const SHIFT_COLORS = ["#f59e0b", "#4f46e5"];
const TYPE_COLORS = ["#0d9488", "#0284c7"];
const STOCK_COLORS = ["#10b981", "#3b82f6"];

const fmtNum = (v) => Number(v || 0).toLocaleString("en-IN");

function EmptyChart({ message = "No DPR data for this period." }) {
    return (
        <div className="h-[240px] flex flex-col items-center justify-center text-center text-muted-foreground rounded-lg border border-dashed bg-muted/20">
            <TrendingUp className="h-7 w-7 mb-2 opacity-30" />
            <p className="text-xs font-medium">{message}</p>
        </div>
    );
}

function DonutBreakdown({ title, data, colors }) {
    const total = data.reduce((s, d) => s + Number(d.value || 0), 0);
    return (
        <div className="flex flex-col items-center">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">{title}</p>
            {total > 0 ? (
                <>
                    <div className="h-[150px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={data}
                                    dataKey="value"
                                    nameKey="name"
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={40}
                                    outerRadius={62}
                                    paddingAngle={3}
                                >
                                    {data.map((_, idx) => (
                                        <Cell key={idx} fill={colors[idx % colors.length]} />
                                    ))}
                                </Pie>
                                <Tooltip
                                    formatter={(v) => fmtNum(v)}
                                    contentStyle={{ borderRadius: 8, fontSize: 12, borderColor: "#e2e8f0" }}
                                />
                            </PieChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs mt-1">
                        {data.map((item, idx) => {
                            const pct = total > 0 ? Math.round((Number(item.value || 0) / total) * 100) : 0;
                            return (
                                <div key={item.name} className="flex items-center gap-1.5">
                                    <span
                                        className="h-2.5 w-2.5 rounded-full shrink-0"
                                        style={{ backgroundColor: colors[idx % colors.length] }}
                                    />
                                    <span className="text-muted-foreground">{item.name}:</span>
                                    <span className="font-semibold text-foreground">{fmtNum(item.value)}</span>
                                    <span className="text-[11px] text-muted-foreground">({pct}%)</span>
                                </div>
                            );
                        })}
                    </div>
                </>
            ) : (
                <div className="h-[175px] w-full flex items-center justify-center text-xs text-muted-foreground rounded-lg border border-dashed bg-muted/20">
                    No data
                </div>
            )}
        </div>
    );
}

export default function SiteOperationDashboard() {
    const now = new Date();
    const [activeView, setActiveView] = useState("dpr"); // "dpr" | "consumable"
    const [clientId, setClientId] = useState("");
    const [projectId, setProjectId] = useState("");
    const [stationId, setStationId] = useState("");
    const [categoryId, setCategoryId] = useState("");
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [year, setYear] = useState(now.getFullYear());

    const years = useMemo(() => {
        const y = now.getFullYear();
        return [y - 2, y - 1, y, y + 1];
    }, []);

    const selectedMonthLabel = MONTHS.find((m) => m.value === month)?.label || month;
    const hasCustomFilters = Boolean(clientId || projectId || stationId || categoryId || month !== now.getMonth() + 1 || year !== now.getFullYear());

    const resetFilters = () => {
        setClientId("");
        setProjectId("");
        setStationId("");
        setCategoryId("");
        setMonth(now.getMonth() + 1);
        setYear(now.getFullYear());
    };

    const { data: clients = [] } = useQuery({
        queryKey: ["so-clients"],
        queryFn: siteApi.getClients,
    });

    const { data: projects = [] } = useQuery({
        queryKey: ["so-projects", clientId],
        queryFn: () => siteApi.getProjects(clientId || undefined),
    });

    const { data: stations = [] } = useQuery({
        queryKey: ["so-stations", projectId, clientId],
        queryFn: () => siteApi.getStations({ project_id: projectId || undefined, client_id: clientId || undefined }),
    });

    const { data: dash, isLoading } = useQuery({
        queryKey: ["so-dashboard", clientId, projectId, stationId, month, year],
        queryFn: () =>
            siteApi.getDashboard({
                client_id: clientId || undefined,
                project_id: projectId || undefined,
                station_id: stationId || undefined,
                month,
                year,
            }),
    });

    // Consumable (Chaser) queries — fetched when Consumable Dashboard is active
    const { data: chaserCategories = [] } = useQuery({
        queryKey: ["chaser-categories"],
        queryFn: siteApi.getChaserCategories,
        enabled: activeView === "consumable",
    });

    const { data: balanceData, isLoading: loadingBalance } = useQuery({
        queryKey: ["chaser-balance"],
        queryFn: siteApi.getChaserBalanceStock,
        enabled: activeView === "consumable",
    });

    const { data: receivedRows = [], isLoading: loadingReceived } = useQuery({
        queryKey: ["chaser-received-dash", categoryId, month, year],
        queryFn: () =>
            siteApi.getChaserReceived({
                category_id: categoryId || undefined,
                month,
                year,
            }),
        enabled: activeView === "consumable",
    });

    const { data: dispatchRows = [], isLoading: loadingDispatch } = useQuery({
        queryKey: ["chaser-dispatch-dash", categoryId, month, year],
        queryFn: () =>
            siteApi.getChaserDispatch({
                category_id: categoryId || undefined,
                month,
                year,
            }),
        enabled: activeView === "consumable",
    });

    const consumableLoading = loadingBalance || loadingReceived || loadingDispatch;

    const consumableMetrics = useMemo(() => {
        const balanceRows = balanceData?.rows || [];
        const filteredBalRows = categoryId
            ? balanceRows.filter((r) => String(r.category_id) === String(categoryId))
            : balanceRows;
        const totalBalance = filteredBalRows.reduce((s, r) => s + Number(r.total_stock || 0), 0);
        const totalReceived = receivedRows.reduce((s, r) => s + Number(r.total_qty || 0), 0);
        const totalDispatched = dispatchRows.reduce((s, r) => s + Number(r.total_qty || 0), 0);
        const netMovement = totalReceived - totalDispatched;

        const sizeSet = new Set(balanceData?.sizes || []);
        receivedRows.forEach((r) => Object.keys(r.qtys || {}).forEach((k) => sizeSet.add(k)));
        dispatchRows.forEach((r) => Object.keys(r.qtys || {}).forEach((k) => sizeSet.add(k)));

        const sizeChart = Array.from(sizeSet).map((sz) => {
            const rec = receivedRows.reduce((s, r) => s + Number(r.qtys?.[sz] || 0), 0);
            const dis = dispatchRows.reduce((s, r) => s + Number(r.qtys?.[sz] || 0), 0);
            const bal = filteredBalRows.reduce((s, r) => s + Number(r.qtys?.[sz] || 0), 0);
            return { size: sz, received: rec, dispatched: dis, balance: bal };
        });

        const categoryChart = [...filteredBalRows].sort((a, b) => Number(b.total_stock || 0) - Number(a.total_stock || 0));

        return {
            totalBalance,
            totalReceived,
            totalDispatched,
            netMovement,
            recVsDis: [
                { name: "Received", value: totalReceived },
                { name: "Dispatched", value: totalDispatched },
            ],
            sizeChart,
            categoryChart,
            allCategoriesCount: balanceRows.length,
        };
    }, [balanceData, receivedRows, dispatchRows, categoryId]);

    const kpis = dash?.kpis || {};
    const charts = dash?.charts || {};
    const lowStockItems = dash?.low_stock_items || [];

    const dailyTrend = charts.daily_production_trend || [];
    const monthlyProd = charts.monthly_production || [];
    const sizeWise = charts.size_wise_production || [];
    const dayVsNight = charts.day_vs_night || [];
    const aVsB = charts.a_vs_b_type || [];
    const projectWise = useMemo(
        () => [...(charts.project_wise_production || [])].sort((a, b) => Number(b.total || 0) - Number(a.total || 0)),
        [charts.project_wise_production]
    );

    const hasDailyData = dailyTrend.some((d) => Number(d.total || 0) > 0);
    const hasMonthlyData = monthlyProd.some((d) => Number(d.total || 0) > 0);
    const hasSizeData = sizeWise.length > 0;
    const totalProjectProd = projectWise.reduce((s, p) => s + Number(p.total || 0), 0);

    const heroKpis = [
        {
            label: `${selectedMonthLabel} DPR Total`,
            sublabel: `${year} cumulative output`,
            value: fmtNum(kpis.current_month_production),
            icon: CalendarDays,
            accent: "border-l-4 border-l-teal-600",
            iconCls: "text-teal-700 bg-teal-50 dark:bg-teal-950/50 dark:text-teal-300",
        },
        {
            label: "Today's DPR Total",
            sublabel: "Day + Night combined",
            value: fmtNum(kpis.todays_production),
            icon: TrendingUp,
            accent: "border-l-4 border-l-emerald-600",
            iconCls: "text-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300",
        },
        {
            label: "Day Shift (Today)",
            sublabel: "Current day output",
            value: fmtNum(kpis.day_shift_production),
            icon: Sun,
            accent: "border-l-4 border-l-amber-500",
            iconCls: "text-amber-700 bg-amber-50 dark:bg-amber-950/50 dark:text-amber-300",
        },
        {
            label: "Night Shift (Today)",
            sublabel: "Current night output",
            value: fmtNum(kpis.night_shift_production),
            icon: Moon,
            accent: "border-l-4 border-l-indigo-600",
            iconCls: "text-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 dark:text-indigo-300",
        },
    ];

    const opsKpis = [
        {
            label: "Total Projects",
            value: fmtNum(kpis.total_projects),
            icon: FolderKanban,
            iconCls: "text-blue-600 bg-blue-50 dark:bg-blue-950/50 dark:text-blue-300",
        },
        {
            label: "Active Stations",
            value: fmtNum(kpis.total_active_stations),
            icon: Building2,
            iconCls: "text-teal-600 bg-teal-50 dark:bg-teal-950/50 dark:text-teal-300",
        },
        {
            label: "Total Equipment",
            value: fmtNum(kpis.total_equipment),
            icon: Cog,
            iconCls: "text-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 dark:text-indigo-300",
        },
        {
            label: "Consumable Stock",
            value: fmtNum(kpis.total_consumable_stock),
            icon: Package,
            iconCls: "text-violet-600 bg-violet-50 dark:bg-violet-950/50 dark:text-violet-300",
        },
        {
            label: "Low Stock Alerts",
            value: fmtNum(kpis.low_stock_alerts_count),
            icon: (kpis.low_stock_alerts_count ?? 0) > 0 ? AlertTriangle : CheckCircle2,
            iconCls:
                (kpis.low_stock_alerts_count ?? 0) > 0
                    ? "text-red-600 bg-red-50 dark:bg-red-950/50 dark:text-red-300"
                    : "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300",
        },
    ];

    return (
        <div className="space-y-5">
            {/* Dashboard View Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center rounded-xl border bg-muted/40 p-1 shadow-xs">
                    <button
                        type="button"
                        onClick={() => setActiveView("dpr")}
                        className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-all ${
                            activeView === "dpr"
                                ? "bg-teal-600 text-white shadow-sm"
                                : "text-muted-foreground hover:text-foreground hover:bg-background/60"
                        }`}
                    >
                        <ClipboardList className="h-4 w-4" />
                        DPR Management
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveView("consumable")}
                        className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold transition-all ${
                            activeView === "consumable"
                                ? "bg-teal-600 text-white shadow-sm"
                                : "text-muted-foreground hover:text-foreground hover:bg-background/60"
                        }`}
                    >
                        <Package className="h-4 w-4" />
                        Consumable Management
                    </button>
                </div>
                <Badge variant="outline" className="text-xs font-medium py-1 px-3 bg-background">
                    Showing: <strong className="ml-1 text-foreground">{activeView === "dpr" ? "DPR Analytics" : "Consumable Stock Analytics"}</strong> • {selectedMonthLabel} {year}
                </Badge>
            </div>

            {activeView === "dpr" ? (
            <>
            {/* Filters Bar */}
            <Card className="border-slate-200/80 shadow-xs">
                <CardContent className="p-4">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 flex-1 min-w-[260px]">
                            <div>
                                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1 block">Client</label>
                                <select
                                    value={clientId}
                                    onChange={(e) => {
                                        setClientId(e.target.value);
                                        setProjectId("");
                                        setStationId("");
                                    }}
                                    className="h-9 w-full rounded-md border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                                >
                                    <option value="">All Clients</option>
                                    {clients.map((c) => (
                                        <option key={c.id} value={c.id}>{c.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1 block">Project</label>
                                <select
                                    value={projectId}
                                    onChange={(e) => {
                                        setProjectId(e.target.value);
                                        setStationId("");
                                    }}
                                    className="h-9 w-full rounded-md border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                                >
                                    <option value="">All Projects</option>
                                    {projects.map((p) => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1 block">Station</label>
                                <select
                                    value={stationId}
                                    onChange={(e) => setStationId(e.target.value)}
                                    className="h-9 w-full rounded-md border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                                >
                                    <option value="">All Stations</option>
                                    {stations.map((s) => (
                                        <option key={s.id} value={s.id}>{s.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1 block">Month</label>
                                <select
                                    value={month}
                                    onChange={(e) => setMonth(Number(e.target.value))}
                                    className="h-9 w-full rounded-md border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                                >
                                    {MONTHS.map((m) => (
                                        <option key={m.value} value={m.value}>{m.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1 block">Year</label>
                                <select
                                    value={year}
                                    onChange={(e) => setYear(Number(e.target.value))}
                                    className="h-9 w-full rounded-md border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                                >
                                    {years.map((y) => (
                                        <option key={y} value={y}>{y}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                        {hasCustomFilters && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={resetFilters}
                                className="h-9 text-xs shrink-0"
                            >
                                <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Reset
                            </Button>
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* Primary Production KPIs (Balanced 4-col) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {heroKpis.map((kpi) => {
                    const Icon = kpi.icon;
                    return (
                        <Card key={kpi.label} className={`hover:shadow-md transition-all ${kpi.accent}`}>
                            <CardContent className="p-4 flex items-center justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="text-xs font-semibold text-muted-foreground truncate">{kpi.label}</p>
                                    <p className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
                                        {isLoading ? "…" : kpi.value}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground mt-0.5">{kpi.sublabel}</p>
                                </div>
                                <div className={`h-11 w-11 rounded-xl grid place-items-center shrink-0 ${kpi.iconCls}`}>
                                    <Icon className="h-5 w-5" />
                                </div>
                            </CardContent>
                        </Card>
                    );
                })}
            </div>

            {/* Secondary Operational Metrics (Balanced 5-col) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {opsKpis.map((kpi) => {
                    const Icon = kpi.icon;
                    return (
                        <Card key={kpi.label} className="hover:shadow-sm transition-shadow">
                            <CardContent className="p-3.5 flex items-center gap-3">
                                <div className={`h-9 w-9 rounded-lg grid place-items-center shrink-0 ${kpi.iconCls}`}>
                                    <Icon className="h-4 w-4" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-[11px] font-medium text-muted-foreground truncate">{kpi.label}</p>
                                    <p className="text-lg font-bold leading-tight mt-0.5">{isLoading ? "…" : kpi.value}</p>
                                </div>
                            </CardContent>
                        </Card>
                    );
                })}
            </div>

            {/* Row 1 Charts: Daily Production Trend + Shift/Type Breakdown */}
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                <Card className="xl:col-span-8">
                    <CardHeader className="pb-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <CardTitle className="text-sm font-bold">Daily DPR Trend</CardTitle>
                                <CardDescription className="text-xs">
                                    Day-wise shift output for {selectedMonthLabel} {year}
                                </CardDescription>
                            </div>
                            <Badge variant="secondary" className="text-xs font-semibold">
                                Total: {fmtNum(kpis.current_month_production)}
                            </Badge>
                        </div>
                    </CardHeader>
                    <CardContent className="pt-2">
                        {hasDailyData ? (
                            <div className="h-[260px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={dailyTrend} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                                        <defs>
                                            <linearGradient id="gradDay" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                                                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                                            </linearGradient>
                                            <linearGradient id="gradNight" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.28} />
                                                <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                                        <XAxis dataKey="day" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                                        <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                                        <Tooltip
                                            formatter={(v, name) => [fmtNum(v), name]}
                                            labelFormatter={(d) => `Day ${d} (${selectedMonthLabel})`}
                                            contentStyle={{ borderRadius: 8, fontSize: 12, borderColor: "#e2e8f0" }}
                                        />
                                        <Legend wrapperStyle={{ fontSize: 12 }} />
                                        <Area type="monotone" dataKey="day_shift" name="Day Shift" stroke="#f59e0b" strokeWidth={2} fill="url(#gradDay)" />
                                        <Area type="monotone" dataKey="night_shift" name="Night Shift" stroke="#4f46e5" strokeWidth={2} fill="url(#gradNight)" />
                                    </AreaChart>
                                </ResponsiveContainer>
                            </div>
                        ) : (
                            <EmptyChart message={`No daily DPR recorded for ${selectedMonthLabel} ${year}.`} />
                        )}
                    </CardContent>
                </Card>

                <Card className="xl:col-span-4">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-bold">DPR Mix</CardTitle>
                        <CardDescription className="text-xs">
                            Shift &amp; Type split for {selectedMonthLabel} {year}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="pt-2 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-4">
                        <DonutBreakdown title="Day vs Night Shift" data={dayVsNight} colors={SHIFT_COLORS} />
                        <div className="border-t sm:border-t-0 xl:border-t pt-3 sm:pt-0 xl:pt-3">
                            <DonutBreakdown title="A Type vs B Type" data={aVsB} colors={TYPE_COLORS} />
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Row 2 Charts: Yearly Monthly Trend + Size-wise Production */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-bold">Monthly DPR ({year})</CardTitle>
                        <CardDescription className="text-xs">A Type vs B Type output across the year</CardDescription>
                    </CardHeader>
                    <CardContent className="pt-2">
                        {hasMonthlyData ? (
                            <div className="h-[250px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={monthlyProd} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                                        <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                                        <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                                        <Tooltip
                                            formatter={(v, name) => [fmtNum(v), name]}
                                            contentStyle={{ borderRadius: 8, fontSize: 12, borderColor: "#e2e8f0" }}
                                        />
                                        <Legend wrapperStyle={{ fontSize: 12 }} />
                                        <Bar dataKey="a_type" name="A Type" stackId="a" fill="#0d9488" radius={[0, 0, 0, 0]} />
                                        <Bar dataKey="b_type" name="B Type" stackId="a" fill="#0284c7" radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        ) : (
                            <EmptyChart message={`No monthly DPR recorded in ${year}.`} />
                        )}
                    </CardContent>
                </Card>

                <Card>
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-bold">Size-wise DPR</CardTitle>
                        <CardDescription className="text-xs">
                            Bolt size output for {selectedMonthLabel} {year}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="pt-2">
                        {hasSizeData ? (
                            <div className="h-[250px] w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={sizeWise} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                                        <XAxis dataKey="size" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                                        <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                                        <Tooltip
                                            formatter={(v, name) => [fmtNum(v), name]}
                                            contentStyle={{ borderRadius: 8, fontSize: 12, borderColor: "#e2e8f0" }}
                                        />
                                        <Legend wrapperStyle={{ fontSize: 12 }} />
                                        <Bar dataKey="day_shift" name="Day Shift" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                                        <Bar dataKey="night_shift" name="Night Shift" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        ) : (
                            <EmptyChart message={`No size-wise DPR for ${selectedMonthLabel} ${year}.`} />
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* Row 3: Project-wise Breakdown + Stock Health */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <Card className="lg:col-span-7">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-bold">Project-wise DPR Summary</CardTitle>
                        <CardDescription className="text-xs">
                            Output contribution by project for {selectedMonthLabel} {year}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="pt-2">
                        {projectWise.length === 0 ? (
                            <p className="text-xs text-muted-foreground py-6 text-center rounded-lg border border-dashed bg-muted/20">
                                No project DPR data for {selectedMonthLabel} {year}.
                            </p>
                        ) : (
                            <div className="space-y-3">
                                {projectWise.map((p) => {
                                    const share = totalProjectProd > 0 ? Math.round((Number(p.total || 0) / totalProjectProd) * 100) : 0;
                                    return (
                                        <div key={p.project_id} className="space-y-1.5">
                                            <div className="flex items-center justify-between gap-2 text-xs">
                                                <span className="font-semibold text-foreground truncate">{p.project_name}</span>
                                                <div className="flex items-center gap-3 shrink-0 text-muted-foreground">
                                                    <span>Day: <strong className="text-amber-600">{fmtNum(p.day_shift)}</strong></span>
                                                    <span>Night: <strong className="text-indigo-600">{fmtNum(p.night_shift)}</strong></span>
                                                    <span className="font-bold text-teal-700">{fmtNum(p.total)} ({share}%)</span>
                                                </div>
                                            </div>
                                            <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                                <div
                                                    className="h-full rounded-full bg-gradient-to-r from-teal-500 to-cyan-500 transition-all"
                                                    style={{ width: `${Math.max(share, 2)}%` }}
                                                />
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </CardContent>
                </Card>

                <Card className={`lg:col-span-5 ${lowStockItems.length > 0 ? "border-red-200 bg-red-50/40" : "border-emerald-200/70 bg-emerald-50/30"}`}>
                    <CardHeader className="pb-2">
                        <CardTitle
                            className={`text-sm font-bold flex items-center gap-2 ${
                                lowStockItems.length > 0 ? "text-red-700" : "text-emerald-700"
                            }`}
                        >
                            {lowStockItems.length > 0 ? (
                                <>
                                    <AlertTriangle className="h-4 w-4" />
                                    Low Stock Material Alerts ({lowStockItems.length})
                                </>
                            ) : (
                                <>
                                    <CheckCircle2 className="h-4 w-4" />
                                    Stock Health Status
                                </>
                            )}
                        </CardTitle>
                        <CardDescription className="text-xs">
                            {lowStockItems.length > 0
                                ? "Materials currently below minimum stock level"
                                : "All tracked materials are above minimum threshold"}
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="pt-2">
                        {lowStockItems.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                                {lowStockItems.map((item) => (
                                    <Badge
                                        key={item.id}
                                        variant="outline"
                                        className="border-red-300 bg-white text-red-700 py-1 px-2.5 text-xs"
                                    >
                                        {item.material_name} ({item.material_code}): {item.available_stock} / Min {item.min_stock_level} {item.unit}
                                    </Badge>
                                ))}
                            </div>
                        ) : (
                            <div className="flex items-center gap-3 rounded-lg border border-emerald-200/80 bg-white/80 dark:bg-background p-3.5 text-xs text-emerald-800 dark:text-emerald-300">
                                <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                                <div>
                                    <p className="font-semibold">No low stock alerts right now</p>
                                    <p className="text-muted-foreground mt-0.5">
                                        Total Consumable Stock: <strong className="text-foreground">{fmtNum(kpis.total_consumable_stock)}</strong>
                                    </p>
                                </div>
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>
            </>
            ) : (
            <>
                {/* Consumable Filters Bar */}
                <Card className="border-slate-200/80 shadow-xs">
                    <CardContent className="p-4">
                        <div className="flex flex-wrap items-end justify-between gap-3">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1 min-w-[240px] max-w-3xl">
                                <div>
                                    <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1 block">Category</label>
                                    <select
                                        value={categoryId}
                                        onChange={(e) => setCategoryId(e.target.value)}
                                        className="h-9 w-full rounded-md border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                                    >
                                        <option value="">All Categories</option>
                                        {chaserCategories.map((c) => (
                                            <option key={c.id} value={c.id}>{c.name}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1 block">Month</label>
                                    <select
                                        value={month}
                                        onChange={(e) => setMonth(Number(e.target.value))}
                                        className="h-9 w-full rounded-md border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                                    >
                                        {MONTHS.map((m) => (
                                            <option key={m.value} value={m.value}>{m.label}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground mb-1 block">Year</label>
                                    <select
                                        value={year}
                                        onChange={(e) => setYear(Number(e.target.value))}
                                        className="h-9 w-full rounded-md border bg-background px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                                    >
                                        {years.map((y) => (
                                            <option key={y} value={y}>{y}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>
                            {hasCustomFilters && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={resetFilters}
                                    className="h-9 text-xs shrink-0"
                                >
                                    <RotateCcw className="h-3.5 w-3.5 mr-1.5" /> Reset
                                </Button>
                            )}
                        </div>
                    </CardContent>
                </Card>

                {/* Consumable Hero KPIs (4-col) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <Card className="hover:shadow-md transition-all border-l-4 border-l-teal-600">
                        <CardContent className="p-4 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-xs font-semibold text-muted-foreground truncate">Total Balance Stock</p>
                                <p className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
                                    {consumableLoading ? "…" : fmtNum(consumableMetrics.totalBalance)}
                                </p>
                                <p className="text-[11px] text-muted-foreground mt-0.5">
                                    {categoryId ? "Selected category balance" : `${consumableMetrics.allCategoriesCount} categories total`}
                                </p>
                            </div>
                            <div className="h-11 w-11 rounded-xl grid place-items-center shrink-0 text-teal-700 bg-teal-50 dark:bg-teal-950/50 dark:text-teal-300">
                                <Layers className="h-5 w-5" />
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="hover:shadow-md transition-all border-l-4 border-l-emerald-600">
                        <CardContent className="p-4 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-xs font-semibold text-muted-foreground truncate">Received ({selectedMonthLabel})</p>
                                <p className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
                                    {consumableLoading ? "…" : fmtNum(consumableMetrics.totalReceived)}
                                </p>
                                <p className="text-[11px] text-muted-foreground mt-0.5">{receivedRows.length} entries in {year}</p>
                            </div>
                            <div className="h-11 w-11 rounded-xl grid place-items-center shrink-0 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 dark:text-emerald-300">
                                <ArrowDownToLine className="h-5 w-5" />
                            </div>
                        </CardContent>
                    </Card>

                    <Card className="hover:shadow-md transition-all border-l-4 border-l-blue-600">
                        <CardContent className="p-4 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-xs font-semibold text-muted-foreground truncate">Dispatched ({selectedMonthLabel})</p>
                                <p className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
                                    {consumableLoading ? "…" : fmtNum(consumableMetrics.totalDispatched)}
                                </p>
                                <p className="text-[11px] text-muted-foreground mt-0.5">{dispatchRows.length} entries in {year}</p>
                            </div>
                            <div className="h-11 w-11 rounded-xl grid place-items-center shrink-0 text-blue-700 bg-blue-50 dark:bg-blue-950/50 dark:text-blue-300">
                                <ArrowUpFromLine className="h-5 w-5" />
                            </div>
                        </CardContent>
                    </Card>

                    <Card className={`hover:shadow-md transition-all border-l-4 ${consumableMetrics.netMovement >= 0 ? "border-l-violet-600" : "border-l-amber-500"}`}>
                        <CardContent className="p-4 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <p className="text-xs font-semibold text-muted-foreground truncate">Net Movement</p>
                                <p className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">
                                    {consumableLoading ? "…" : `${consumableMetrics.netMovement >= 0 ? "+" : ""}${fmtNum(consumableMetrics.netMovement)}`}
                                </p>
                                <p className="text-[11px] text-muted-foreground mt-0.5">Received − Dispatched</p>
                            </div>
                            <div className="h-11 w-11 rounded-xl grid place-items-center shrink-0 text-violet-700 bg-violet-50 dark:bg-violet-950/50 dark:text-violet-300">
                                <ArrowLeftRight className="h-5 w-5" />
                            </div>
                        </CardContent>
                    </Card>
                </div>

                {/* Consumable Charts Row 1: Size-wise Received vs Dispatch + Mix Donut */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
                    <Card className="xl:col-span-8">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-bold">Size-wise Stock Movement</CardTitle>
                            <CardDescription className="text-xs">
                                Received vs Dispatched quantities by size for {selectedMonthLabel} {year}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="pt-2">
                            {consumableMetrics.sizeChart.some((s) => s.received > 0 || s.dispatched > 0) ? (
                                <div className="h-[260px] w-full">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={consumableMetrics.sizeChart} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                                            <XAxis dataKey="size" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                                            <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                                            <Tooltip
                                                formatter={(v, name) => [fmtNum(v), name]}
                                                contentStyle={{ borderRadius: 8, fontSize: 12, borderColor: "#e2e8f0" }}
                                            />
                                            <Legend wrapperStyle={{ fontSize: 12 }} />
                                            <Bar dataKey="received" name="Received" fill="#10b981" radius={[4, 4, 0, 0]} />
                                            <Bar dataKey="dispatched" name="Dispatched" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                </div>
                            ) : (
                                <EmptyChart message={`No received or dispatch movement in ${selectedMonthLabel} ${year}.`} />
                            )}
                        </CardContent>
                    </Card>

                    <Card className="xl:col-span-4">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-bold">Received vs Dispatched</CardTitle>
                            <CardDescription className="text-xs">
                                Movement ratio for {selectedMonthLabel} {year}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="pt-2 flex items-center justify-center">
                            <DonutBreakdown title="Inflow vs Outflow" data={consumableMetrics.recVsDis} colors={STOCK_COLORS} />
                        </CardContent>
                    </Card>
                </div>

                {/* Consumable Charts Row 2: Category-wise Balance + Stock Health */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <Card className="lg:col-span-7">
                        <CardHeader className="pb-2">
                            <CardTitle className="text-sm font-bold">Category-wise Balance Stock</CardTitle>
                            <CardDescription className="text-xs">
                                Live available balance by consumable category
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="pt-2">
                            {consumableMetrics.categoryChart.length === 0 ? (
                                <p className="text-xs text-muted-foreground py-6 text-center rounded-lg border border-dashed bg-muted/20">
                                    No consumable categories found.
                                </p>
                            ) : (
                                <div className="space-y-3">
                                    {consumableMetrics.categoryChart.map((cat) => {
                                        const share = consumableMetrics.totalBalance > 0
                                            ? Math.round((Number(cat.total_stock || 0) / consumableMetrics.totalBalance) * 100)
                                            : 0;
                                        return (
                                            <div key={cat.category_id} className="space-y-1.5">
                                                <div className="flex items-center justify-between gap-2 text-xs">
                                                    <span className="font-semibold text-foreground truncate">{cat.category_name}</span>
                                                    <span className="font-bold text-teal-700 shrink-0">
                                                        {fmtNum(cat.total_stock)} ({share}%)
                                                    </span>
                                                </div>
                                                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                                    <div
                                                        className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all"
                                                        style={{ width: `${Math.max(Number(cat.total_stock || 0) > 0 ? share : 0, Number(cat.total_stock || 0) > 0 ? 2 : 0)}%` }}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </CardContent>
                    </Card>

                    <Card className={`lg:col-span-5 ${lowStockItems.length > 0 ? "border-red-200 bg-red-50/40" : "border-emerald-200/70 bg-emerald-50/30"}`}>
                        <CardHeader className="pb-2">
                            <CardTitle
                                className={`text-sm font-bold flex items-center gap-2 ${
                                    lowStockItems.length > 0 ? "text-red-700" : "text-emerald-700"
                                }`}
                            >
                                {lowStockItems.length > 0 ? (
                                    <>
                                        <AlertTriangle className="h-4 w-4" />
                                        Low Stock Material Alerts ({lowStockItems.length})
                                    </>
                                ) : (
                                    <>
                                        <CheckCircle2 className="h-4 w-4" />
                                        Stock Health Status
                                    </>
                                )}
                            </CardTitle>
                            <CardDescription className="text-xs">
                                {lowStockItems.length > 0
                                    ? "Materials currently below minimum stock level"
                                    : "All tracked materials are above minimum threshold"}
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="pt-2">
                            {lowStockItems.length > 0 ? (
                                <div className="flex flex-wrap gap-2">
                                    {lowStockItems.map((item) => (
                                        <Badge
                                            key={item.id}
                                            variant="outline"
                                            className="border-red-300 bg-white text-red-700 py-1 px-2.5 text-xs"
                                        >
                                            {item.material_name} ({item.material_code}): {item.available_stock} / Min {item.min_stock_level} {item.unit}
                                        </Badge>
                                    ))}
                                </div>
                            ) : (
                                <div className="flex items-center gap-3 rounded-lg border border-emerald-200/80 bg-white/80 dark:bg-background p-3.5 text-xs text-emerald-800 dark:text-emerald-300">
                                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                                    <div>
                                        <p className="font-semibold">No low stock alerts right now</p>
                                        <p className="text-muted-foreground mt-0.5">
                                            Live Balance Stock: <strong className="text-foreground">{fmtNum(consumableMetrics.totalBalance)}</strong>
                                        </p>
                                    </div>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </>
            )}
        </div>
    );
}
