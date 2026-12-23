import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
    AlertTriangle,
    Building2,
    Cog,
    FolderKanban,
    Moon,
    Package,
    Sun,
    TrendingUp,
    CalendarDays,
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const MONTHS = [
    { value: 1, label: "January" }, { value: 2, label: "February" }, { value: 3, label: "March" },
    { value: 4, label: "April" }, { value: 5, label: "May" }, { value: 6, label: "June" },
    { value: 7, label: "July" }, { value: 8, label: "August" }, { value: 9, label: "September" },
    { value: 10, label: "October" }, { value: 11, label: "November" }, { value: 12, label: "December" },
];

const SHIFT_COLORS = ["#0d9488", "#334155"];
const TYPE_COLORS = ["#2563eb", "#f59e0b"];

export default function SiteOperationDashboard() {
    const now = new Date();
    const [clientId, setClientId] = useState("");
    const [projectId, setProjectId] = useState("");
    const [stationId, setStationId] = useState("");
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [year, setYear] = useState(now.getFullYear());

    const years = useMemo(() => {
        const y = now.getFullYear();
        return [y - 2, y - 1, y, y + 1];
    }, []);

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

    const kpis = dash?.kpis || {};
    const charts = dash?.charts || {};
    const lowStockItems = dash?.low_stock_items || [];

    const kpiCards = [
        { label: "Total Projects", value: kpis.total_projects ?? 0, icon: FolderKanban, color: "text-blue-600 bg-blue-50" },
        { label: "Total Active Stations", value: kpis.total_active_stations ?? 0, icon: Building2, color: "text-teal-600 bg-teal-50" },
        { label: "Total Equipment", value: kpis.total_equipment ?? 0, icon: Cog, color: "text-indigo-600 bg-indigo-50" },
        { label: "Today's Production", value: (kpis.todays_production ?? 0).toLocaleString(), icon: TrendingUp, color: "text-emerald-600 bg-emerald-50" },
        { label: "Day Shift Production (Today)", value: (kpis.day_shift_production ?? 0).toLocaleString(), icon: Sun, color: "text-amber-600 bg-amber-50" },
        { label: "Night Shift Production (Today)", value: (kpis.night_shift_production ?? 0).toLocaleString(), icon: Moon, color: "text-slate-700 bg-slate-100" },
        { label: "Selected Month Production", value: (kpis.current_month_production ?? 0).toLocaleString(), icon: CalendarDays, color: "text-cyan-600 bg-cyan-50" },
        { label: "Total Consumable Stock", value: (kpis.total_consumable_stock ?? 0).toLocaleString(), icon: Package, color: "text-violet-600 bg-violet-50" },
        { label: "Low Stock Material Alerts", value: kpis.low_stock_alerts_count ?? 0, icon: AlertTriangle, color: (kpis.low_stock_alerts_count ?? 0) > 0 ? "text-red-600 bg-red-50" : "text-emerald-600 bg-emerald-50" },
    ];

    return (
        <div className="space-y-6">
            {/* Filters Bar */}
            <Card>
                <CardContent className="p-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                        <div>
                            <label className="text-xs font-medium text-muted-foreground mb-1 block">Client</label>
                            <select
                                value={clientId}
                                onChange={(e) => {
                                    setClientId(e.target.value);
                                    setProjectId("");
                                    setStationId("");
                                }}
                                className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                            >
                                <option value="">All Clients</option>
                                {clients.map((c) => (
                                    <option key={c.id} value={c.id}>{c.name}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="text-xs font-medium text-muted-foreground mb-1 block">Project</label>
                            <select
                                value={projectId}
                                onChange={(e) => {
                                    setProjectId(e.target.value);
                                    setStationId("");
                                }}
                                className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                            >
                                <option value="">All Projects</option>
                                {projects.map((p) => (
                                    <option key={p.id} value={p.id}>{p.name}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="text-xs font-medium text-muted-foreground mb-1 block">Station</label>
                            <select
                                value={stationId}
                                onChange={(e) => setStationId(e.target.value)}
                                className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                            >
                                <option value="">All Stations</option>
                                {stations.map((s) => (
                                    <option key={s.id} value={s.id}>{s.name}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="text-xs font-medium text-muted-foreground mb-1 block">Month</label>
                            <select
                                value={month}
                                onChange={(e) => setMonth(Number(e.target.value))}
                                className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                            >
                                {MONTHS.map((m) => (
                                    <option key={m.value} value={m.value}>{m.label}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="text-xs font-medium text-muted-foreground mb-1 block">Year</label>
                            <select
                                value={year}
                                onChange={(e) => setYear(Number(e.target.value))}
                                className="h-9 w-full rounded-md border bg-background px-2.5 text-sm"
                            >
                                {years.map((y) => (
                                    <option key={y} value={y}>{y}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* KPI Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
                {kpiCards.map((kpi) => {
                    const Icon = kpi.icon;
                    return (
                        <Card key={kpi.label} className="hover:shadow-md transition-shadow">
                            <CardContent className="p-4 flex items-center justify-between gap-3">
                                <div>
                                    <p className="text-xs font-medium text-muted-foreground">{kpi.label}</p>
                                    <p className="text-2xl font-bold mt-1">{isLoading ? "…" : kpi.value}</p>
                                </div>
                                <div className={`h-11 w-11 rounded-xl grid place-items-center shrink-0 ${kpi.color}`}>
                                    <Icon className="h-5 w-5" />
                                </div>
                            </CardContent>
                        </Card>
                    );
                })}
            </div>

            {/* Low Stock Alert Banner */}
            {lowStockItems.length > 0 && (
                <Card className="border-red-200 bg-red-50/60">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm font-semibold text-red-700 flex items-center gap-2">
                            <AlertTriangle className="h-4 w-4" />
                            Low Stock Material Alerts ({lowStockItems.length})
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="pt-0">
                        <div className="flex flex-wrap gap-2">
                            {lowStockItems.map((item) => (
                                <Badge key={item.id} variant="outline" className="border-red-300 bg-white text-red-700 py-1 px-2.5">
                                    {item.material_name} ({item.material_code}): {item.available_stock} / Min {item.min_stock_level} {item.unit}
                                </Badge>
                            ))}
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Charts Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* 1. Daily Production Trend */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Daily Production Trend</CardTitle>
                    </CardHeader>
                    <CardContent className="h-72">
                        <ResponsiveContainer width="100%" height="100%">
                            <AreaChart data={charts.daily_production_trend || []}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                                <YAxis tick={{ fontSize: 11 }} />
                                <Tooltip />
                                <Legend />
                                <Area type="monotone" dataKey="day_shift" name="Day Shift" stroke="#0d9488" fill="#99f6e4" />
                                <Area type="monotone" dataKey="night_shift" name="Night Shift" stroke="#334155" fill="#cbd5e1" />
                            </AreaChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>

                {/* 2. Monthly Production */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Monthly Production ({year})</CardTitle>
                    </CardHeader>
                    <CardContent className="h-72">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={charts.monthly_production || []}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                                <YAxis tick={{ fontSize: 11 }} />
                                <Tooltip />
                                <Legend />
                                <Bar dataKey="a_type" name="A Type" stackId="a" fill="#2563eb" radius={[0, 0, 0, 0]} />
                                <Bar dataKey="b_type" name="B Type" stackId="a" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>

                {/* 3. Size-wise Production */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Size-wise Production</CardTitle>
                    </CardHeader>
                    <CardContent className="h-72">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={charts.size_wise_production || []}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                <XAxis dataKey="size" tick={{ fontSize: 12 }} />
                                <YAxis tick={{ fontSize: 11 }} />
                                <Tooltip />
                                <Legend />
                                <Bar dataKey="a_type" name="A Type" fill="#0d9488" radius={[4, 4, 0, 0]} />
                                <Bar dataKey="b_type" name="B Type" fill="#6366f1" radius={[4, 4, 0, 0]} />
                            </BarChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>

                {/* 4. Project-wise Production */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Project-wise Production</CardTitle>
                    </CardHeader>
                    <CardContent className="h-72">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={charts.project_wise_production || []} layout="vertical">
                                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                <XAxis type="number" tick={{ fontSize: 11 }} />
                                <YAxis dataKey="project_name" type="category" width={120} tick={{ fontSize: 11 }} />
                                <Tooltip />
                                <Legend />
                                <Bar dataKey="day_shift" name="Day Shift" stackId="p" fill="#0d9488" />
                                <Bar dataKey="night_shift" name="Night Shift" stackId="p" fill="#475569" />
                            </BarChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>

                {/* 5. Day vs Night Shift Comparison */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">Day vs Night Shift Comparison</CardTitle>
                    </CardHeader>
                    <CardContent className="h-72">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={charts.day_vs_night || []}
                                    dataKey="value"
                                    nameKey="name"
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={55}
                                    outerRadius={90}
                                    label
                                >
                                    {(charts.day_vs_night || []).map((_, idx) => (
                                        <Cell key={idx} fill={SHIFT_COLORS[idx % SHIFT_COLORS.length]} />
                                    ))}
                                </Pie>
                                <Tooltip />
                                <Legend />
                            </PieChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>

                {/* 6. A Type vs B Type Production */}
                <Card>
                    <CardHeader>
                        <CardTitle className="text-base">A Type vs B Type Production</CardTitle>
                    </CardHeader>
                    <CardContent className="h-72">
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={charts.a_vs_b_type || []}
                                    dataKey="value"
                                    nameKey="name"
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={55}
                                    outerRadius={90}
                                    label
                                >
                                    {(charts.a_vs_b_type || []).map((_, idx) => (
                                        <Cell key={idx} fill={TYPE_COLORS[idx % TYPE_COLORS.length]} />
                                    ))}
                                </Pie>
                                <Tooltip />
                                <Legend />
                            </PieChart>
                        </ResponsiveContainer>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
