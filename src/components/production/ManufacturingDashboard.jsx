import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
    Activity,
    AlertTriangle,
    ArrowRight,
    Boxes,
    Cog,
    Factory,
    Layers,
    PackageCheck,
    RefreshCw,
    Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
    fetchCouplerStockOverview,
    fetchDCPDashboard,
    fetchMPDashboard,
    fetchProdDashboard,
} from "@/lib/api";

function todayISO() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

const MONTH_OPTIONS = [
    { value: 1, label: "January" },
    { value: 2, label: "February" },
    { value: 3, label: "March" },
    { value: 4, label: "April" },
    { value: 5, label: "May" },
    { value: 6, label: "June" },
    { value: 7, label: "July" },
    { value: 8, label: "August" },
    { value: 9, label: "September" },
    { value: 10, label: "October" },
    { value: 11, label: "November" },
    { value: 12, label: "December" },
];

const YEAR_OPTIONS = [2024, 2025, 2026, 2027, 2028, 2029, 2030];

const fmt = (val) => Number(val || 0).toLocaleString("en-IN");

function SummaryTile({ title, value, sub, Icon, tone = "slate", onClick }) {
    const tones = {
        blue: "bg-blue-50 text-blue-700 border-blue-200",
        emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
        amber: "bg-amber-50 text-amber-700 border-amber-200",
        rose: "bg-rose-50 text-rose-700 border-rose-200",
        teal: "bg-teal-50 text-teal-700 border-teal-200",
        slate: "bg-slate-50 text-slate-700 border-slate-200",
    };
    const ringHover = {
        blue: "hover:border-blue-400 hover:shadow-md",
        emerald: "hover:border-emerald-400 hover:shadow-md",
        amber: "hover:border-amber-400 hover:shadow-md",
        rose: "hover:border-rose-400 hover:shadow-md",
        teal: "hover:border-teal-400 hover:shadow-md",
        slate: "hover:border-slate-400 hover:shadow-md",
    };
    return (
        <button
            type="button"
            onClick={onClick}
            className={`w-full text-left rounded-xl border bg-white p-4 shadow-sm transition-all flex items-start justify-between gap-3 cursor-pointer ${ringHover[tone] || ringHover.slate}`}
        >
            <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    {title}
                </p>
                <p className="mt-1.5 text-2xl font-extrabold tabular-nums text-slate-900">
                    {fmt(value)}
                </p>
                <p className="mt-1 text-[11px] text-slate-500 flex items-center gap-1 truncate">
                    <span>{sub}</span>
                    <ArrowRight className="h-3 w-3 opacity-60 shrink-0" />
                </p>
            </div>
            <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border ${tones[tone] || tones.slate}`}>
                <Icon className="h-5 w-5" />
            </div>
        </button>
    );
}

function UnitCard({ title, badge, accent, metrics, footerLeft, footerRight, isLoading, onOpen }) {
    return (
        <div className="rounded-xl border bg-white shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col">
            <div className={`px-4 py-3 border-b flex items-center justify-between gap-2 ${accent.header}`}>
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${accent.dot}`} />
                        <h3 className="text-sm font-bold text-slate-900 truncate">{title}</h3>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5 truncate">{badge}</p>
                </div>
                {onOpen && (
                    <button
                        type="button"
                        onClick={onOpen}
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-slate-300/80 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-900 hover:text-white transition-colors"
                    >
                        Open <ArrowRight className="h-3 w-3" />
                    </button>
                )}
            </div>

            <div className="p-4 flex-1">
                {isLoading ? (
                    <div className="py-8 text-center text-xs text-slate-400">Loading {title}...</div>
                ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                        {metrics.map(({ label, value, highlight }) => (
                            <div
                                key={label}
                                className={`rounded-lg border p-2.5 ${
                                    highlight === "emerald"
                                        ? "bg-emerald-50/60 border-emerald-200"
                                        : highlight === "amber"
                                        ? "bg-amber-50/60 border-amber-200"
                                        : highlight === "rose"
                                        ? "bg-rose-50/60 border-rose-200"
                                        : "bg-slate-50/80 border-slate-200/80"
                                }`}
                            >
                                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 truncate">{label}</p>
                                <p
                                    className={`mt-0.5 text-base font-bold tabular-nums ${
                                        highlight === "emerald"
                                            ? "text-emerald-700"
                                            : highlight === "amber"
                                            ? "text-amber-700"
                                            : highlight === "rose"
                                            ? "text-rose-700"
                                            : "text-slate-900"
                                    }`}
                                >
                                    {fmt(value)}
                                </p>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <div className="px-4 py-2.5 border-t bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-600">
                <span>{footerLeft}</span>
                <span className="font-semibold text-slate-800">{footerRight}</span>
            </div>
        </div>
    );
}

export default function ManufacturingDashboard() {
    const navigate = useNavigate();
    const now = new Date();
    const [mode, setMode] = useState("day"); // "day" | "month" | "year"
    const [targetDate, setTargetDate] = useState(todayISO);
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [year, setYear] = useState(now.getFullYear());
    const [selectedKpi, setSelectedKpi] = useState(null); // "finished" | "pending" | "rejected" | "active" | "breakdown" | null

    const queryParams = useMemo(() => {
        if (mode === "year") return { mode: "year", year };
        if (mode === "month") return { mode: "month", month, year };
        return { mode: "day", target_date: targetDate };
    }, [mode, targetDate, month, year]);

    const periodLabel = useMemo(() => {
        if (mode === "year") return `Year ${year}`;
        if (mode === "month") {
            const mName = MONTH_OPTIONS.find((m) => m.value === month)?.label || month;
            return `${mName} ${year}`;
        }
        return targetDate;
    }, [mode, targetDate, month, year]);

    const couplerQuery = useQuery({
        queryKey: ["prod-dashboard", queryParams],
        queryFn: () => fetchProdDashboard(queryParams),
        refetchInterval: 30_000,
    });

    const mpQuery = useQuery({
        queryKey: ["mp-dashboard", queryParams],
        queryFn: () => fetchMPDashboard(queryParams),
        refetchInterval: 30_000,
    });

    const dcpQuery = useQuery({
        queryKey: ["dcp-dashboard", queryParams],
        queryFn: () => fetchDCPDashboard(queryParams),
        refetchInterval: 30_000,
    });

    const couplerStockQuery = useQuery({
        queryKey: ["coupler-stock-overview", "dashboard"],
        queryFn: () => fetchCouplerStockOverview({}),
        refetchInterval: 30_000,
    });

    const isFetching = couplerQuery.isFetching || mpQuery.isFetching || dcpQuery.isFetching || couplerStockQuery.isFetching;
    const refetchAll = () => {
        couplerQuery.refetch();
        mpQuery.refetch();
        dcpQuery.refetch();
        couplerStockQuery.refetch();
    };

    const cc = couplerQuery.data?.cards || {};
    const cStock = couplerQuery.data?.stock_categories || {};
    const cStockKpis = couplerStockQuery.data?.kpis || {};
    const mp = mpQuery.data?.kpis || {};
    const dcp = dcpQuery.data?.kpis || {};

    const couplerSemiFinished = Number(cStockKpis.total_semi_finished ?? cStock.punching_pending ?? 0);
    const couplerFinalFinished = Number(cStockKpis.total_final_finished ?? cStock.finished_goods ?? 0);

    // Combined totals across all 3 manufacturing units
    const totalActiveMachines =
        Number(cc.active_machines || 0) +
        Number(mp.active_machines || 0) +
        Number(dcp.active_machines || 0);
    const totalBreakdownMachines =
        Number(cc.breakdown_machines || 0) +
        Number(mp.breakdown_machines || 0) +
        Number(dcp.breakdown_machines || 0);
    const totalPending =
        Number(cc.total_pending_production || 0) +
        Number(mp.pending_production || 0) +
        Number(dcp.pending_production || 0);
    const totalRejected =
        Number(cc.rejected_qty || 0) +
        Number(mp.rejected_qty || 0) +
        Number(dcp.rejected_qty || 0);
    const totalDispatched =
        Number(cStockKpis.total_dispatched || 0) +
        Number(mp.total_dispatched || 0) +
        Number(dcp.total_dispatched || 0);
    const totalSemiFinished =
        couplerSemiFinished +
        Number(mp.pending_production || 0) +
        Number(dcp.pending_production || 0);
    const totalFinishedReady =
        couplerFinalFinished +
        Number(mp.ready_for_dispatch || 0) +
        Number(dcp.finished_goods || 0);

    const comparisonRows = [
        {
            name: "Coupler",
            entryPath: "/production/entry",
            stockPath: "/production/stock",
            machinePath: "/production/machines",
            cutting: Number(cc.cutting_production || 0),
            pending: Number(cc.total_pending_production || 0),
            semiFinished: couplerSemiFinished,
            finished: couplerFinalFinished,
            rejected: Number(cc.rejected_qty || 0),
            dispatched: Number(cStockKpis.total_dispatched || 0),
            activeMachines: Number(cc.active_machines || 0),
            breakdownMachines: Number(cc.breakdown_machines || 0),
        },
        {
            name: "Micropile/Umbrellapipes",
            entryPath: "/production/micropile/entry",
            stockPath: "/production/micropile/stock",
            machinePath: "/production/micropile/machines",
            cutting: Number(mp.cutting_production || 0),
            pending: Number(mp.pending_production || 0),
            semiFinished: Number(mp.pending_production || 0),
            finished: Number(mp.ready_for_dispatch || 0),
            rejected: Number(mp.rejected_qty || 0),
            dispatched: Number(mp.total_dispatched || 0),
            activeMachines: Number(mp.active_machines || 0),
            breakdownMachines: Number(mp.breakdown_machines || 0),
        },
        {
            name: "DCP Anchor",
            entryPath: "/production/dcp/entry",
            stockPath: "/production/dcp/stock",
            machinePath: "/production/dcp/machines",
            cutting: Number(dcp.cutting || 0),
            pending: Number(dcp.pending_production || 0),
            semiFinished: Number(dcp.pending_production || 0),
            finished: Number(dcp.finished_goods || 0),
            rejected: Number(dcp.rejected_qty || 0),
            dispatched: Number(dcp.total_dispatched || 0),
            activeMachines: Number(dcp.active_machines || 0),
            breakdownMachines: Number(dcp.breakdown_machines || 0),
        },
    ];

    const kpiBreakdownMeta = {
        semi: {
            title: "Semi Finished Stock — Unit-Wise Details",
            subtitle: "Select any unit to open its Stock Management",
            accent: "text-blue-700",
            units: [
                {
                    name: "Coupler",
                    dot: "bg-amber-500",
                    primaryLabel: "Semi Finished Stock",
                    primaryVal: couplerSemiFinished,
                    details: [
                        ["Today's CNC Prod.", cStockKpis.todays_cnc_production || 0],
                        ["Rejected / Returned", cStockKpis.rejected_returned || 0],
                    ],
                    path: "/production/stock",
                },
                {
                    name: "Micropile/Umbrellapipes",
                    dot: "bg-teal-500",
                    primaryLabel: "Semi Finished (WIP)",
                    primaryVal: mp.pending_production || 0,
                    details: [
                        ["Threading", mp.threading_production || 0],
                        ["CNC Production", mp.cnc_production || 0],
                    ],
                    path: "/production/micropile/stock",
                },
                {
                    name: "DCP Anchor",
                    dot: "bg-indigo-500",
                    primaryLabel: "Semi Finished (WIP)",
                    primaryVal: dcp.pending_production || 0,
                    details: [
                        ["Cutting", dcp.cutting || 0],
                        ["Chemical Wash", dcp.chemical_washing || 0],
                    ],
                    path: "/production/dcp/stock",
                },
            ],
        },
        finished: {
            title: "Finished / Ready Stock — Unit-Wise Details",
            subtitle: "Select any unit to open its Stock Management",
            accent: "text-emerald-700",
            units: [
                {
                    name: "Coupler",
                    dot: "bg-amber-500",
                    primaryLabel: "Final Finished Stock",
                    primaryVal: couplerFinalFinished,
                    details: [
                        ["Dispatch Qty", cStockKpis.total_dispatched || 0],
                        ["Semi Finished", couplerSemiFinished],
                    ],
                    path: "/production/stock",
                },
                {
                    name: "Micropile/Umbrellapipes",
                    dot: "bg-teal-500",
                    primaryLabel: "Ready for Dispatch",
                    primaryVal: mp.ready_for_dispatch || 0,
                    details: [
                        ["Painting Done", mp.painting_completed || 0],
                        ["Dispatched", mp.total_dispatched || 0],
                    ],
                    path: "/production/micropile/stock",
                },
                {
                    name: "DCP Anchor",
                    dot: "bg-indigo-500",
                    primaryLabel: "Finished Goods",
                    primaryVal: dcp.finished_goods || 0,
                    details: [
                        ["Packing Done", dcp.packing || 0],
                        ["Dispatched", dcp.total_dispatched || 0],
                    ],
                    path: "/production/dcp/stock",
                },
            ],
        },
        pending: {
            title: "Total Pending WIP — Unit-Wise Details",
            subtitle: "Select any unit to open its Production Entry",
            accent: "text-amber-700",
            units: [
                {
                    name: "Coupler",
                    dot: "bg-amber-500",
                    primaryLabel: "Pending WIP",
                    primaryVal: cc.total_pending_production || 0,
                    details: [
                        ["Drilling Pending", cStock.drilling_pending || 0],
                        ["CNC Pending", cStock.cnc_pending || 0],
                    ],
                    path: "/production/entry",
                },
                {
                    name: "Micropile/Umbrellapipes",
                    dot: "bg-teal-500",
                    primaryLabel: "Pending WIP",
                    primaryVal: mp.pending_production || 0,
                    details: [
                        ["Cutting", mp.cutting_production || 0],
                        ["Threading", mp.threading_production || 0],
                    ],
                    path: "/production/micropile/entry",
                },
                {
                    name: "DCP Anchor",
                    dot: "bg-indigo-500",
                    primaryLabel: "Pending WIP",
                    primaryVal: dcp.pending_production || 0,
                    details: [
                        ["Cutting", dcp.cutting || 0],
                        ["Chemical Wash", dcp.chemical_washing || 0],
                    ],
                    path: "/production/dcp/entry",
                },
            ],
        },
        rejected: {
            title: "Total Rejected Qty — Unit-Wise Details",
            subtitle: "Select any unit to inspect rejections & entries",
            accent: "text-rose-700",
            units: [
                {
                    name: "Coupler",
                    dot: "bg-amber-500",
                    primaryLabel: "Rejected Qty",
                    primaryVal: cc.rejected_qty || 0,
                    details: [
                        ["Total Production", cc.todays_total_production || 0],
                        ["Punching", cc.punching_production || 0],
                    ],
                    path: "/production/entry",
                },
                {
                    name: "Micropile/Umbrellapipes",
                    dot: "bg-teal-500",
                    primaryLabel: "Rejected Qty",
                    primaryVal: mp.rejected_qty || 0,
                    details: [
                        ["Cutting", mp.cutting_production || 0],
                        ["CNC Production", mp.cnc_production || 0],
                    ],
                    path: "/production/micropile/entry",
                },
                {
                    name: "DCP Anchor",
                    dot: "bg-indigo-500",
                    primaryLabel: "Rejected Qty",
                    primaryVal: dcp.rejected_qty || 0,
                    details: [
                        ["Cutting", dcp.cutting || 0],
                        ["Packing Done", dcp.packing || 0],
                    ],
                    path: "/production/dcp/entry",
                },
            ],
        },
        active: {
            title: "Active Machines — Unit-Wise Details",
            subtitle: "Select any unit to open its Machine Management",
            accent: "text-teal-700",
            units: [
                {
                    name: "Coupler",
                    dot: "bg-amber-500",
                    primaryLabel: "Active Machines",
                    primaryVal: cc.active_machines || 0,
                    details: [
                        ["Idle", cc.idle_machines || 0],
                        ["Breakdown", cc.breakdown_machines || 0],
                    ],
                    path: "/production/machines",
                },
                {
                    name: "Micropile/Umbrellapipes",
                    dot: "bg-teal-500",
                    primaryLabel: "Active Machines",
                    primaryVal: mp.active_machines || 0,
                    details: [
                        ["Breakdown", mp.breakdown_machines || 0],
                        ["Cutting Prod.", mp.cutting_production || 0],
                    ],
                    path: "/production/micropile/machines",
                },
                {
                    name: "DCP Anchor",
                    dot: "bg-indigo-500",
                    primaryLabel: "Active Machines",
                    primaryVal: dcp.active_machines || 0,
                    details: [
                        ["Breakdown", dcp.breakdown_machines || 0],
                        ["Cutting Prod.", dcp.cutting || 0],
                    ],
                    path: "/production/dcp/machines",
                },
            ],
        },
        breakdown: {
            title: "Breakdown Machines — Unit-Wise Details",
            subtitle: "Select any unit to check breakdown & maintenance",
            accent: "text-rose-700",
            units: [
                {
                    name: "Coupler",
                    dot: "bg-amber-500",
                    primaryLabel: "Breakdown Machines",
                    primaryVal: cc.breakdown_machines || 0,
                    details: [
                        ["Active Machines", cc.active_machines || 0],
                        ["Idle Machines", cc.idle_machines || 0],
                    ],
                    path: "/production/machines",
                },
                {
                    name: "Micropile/Umbrellapipes",
                    dot: "bg-teal-500",
                    primaryLabel: "Breakdown Machines",
                    primaryVal: mp.breakdown_machines || 0,
                    details: [
                        ["Active Machines", mp.active_machines || 0],
                        ["Pending WIP", mp.pending_production || 0],
                    ],
                    path: "/production/micropile/machines",
                },
                {
                    name: "DCP Anchor",
                    dot: "bg-indigo-500",
                    primaryLabel: "Breakdown Machines",
                    primaryVal: dcp.breakdown_machines || 0,
                    details: [
                        ["Active Machines", dcp.active_machines || 0],
                        ["Pending WIP", dcp.pending_production || 0],
                    ],
                    path: "/production/dcp/machines",
                },
            ],
        },
    };

    const activeModalData = selectedKpi ? kpiBreakdownMeta[selectedKpi] : null;

    return (
        <div className="space-y-6">
            {/* Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-xl font-bold text-slate-900">
                        Combined Manufacturing Dashboard
                    </h2>
                    <p className="text-xs text-slate-500">
                        Live summary of Coupler, Micropile/Umbrellapipes &amp; DCP Anchor — click any card to inspect all 3 units
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                        {[
                            { value: "day", label: "Day-wise" },
                            { value: "month", label: "Month-wise" },
                            { value: "year", label: "Year-wise" },
                        ].map((opt) => (
                            <button
                                key={opt.value}
                                type="button"
                                onClick={() => setMode(opt.value)}
                                className={`h-7 px-3 rounded-md text-xs font-semibold transition ${
                                    mode === opt.value
                                        ? "bg-slate-900 text-white"
                                        : "text-slate-600 hover:bg-slate-100"
                                }`}
                            >
                                {opt.label}
                            </button>
                        ))}
                    </div>

                    {mode === "day" && (
                        <input
                            type="date"
                            value={targetDate}
                            onChange={(e) => setTargetDate(e.target.value)}
                            title="Select date"
                            className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium"
                        />
                    )}

                    {mode === "month" && (
                        <select
                            value={month}
                            onChange={(e) => setMonth(Number(e.target.value))}
                            className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium"
                        >
                            {MONTH_OPTIONS.map((m) => (
                                <option key={m.value} value={m.value}>
                                    {m.label}
                                </option>
                            ))}
                        </select>
                    )}

                    {(mode === "month" || mode === "year") && (
                        <select
                            value={year}
                            onChange={(e) => setYear(Number(e.target.value))}
                            className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold"
                        >
                            {YEAR_OPTIONS.map((y) => (
                                <option key={y} value={y}>
                                    {y}
                                </option>
                            ))}
                        </select>
                    )}

                    <Button
                        variant="outline"
                        size="sm"
                        onClick={refetchAll}
                        disabled={isFetching}
                        className="h-8"
                    >
                        <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
                        Refresh All
                    </Button>
                </div>
            </div>

            {/* Combined Top KPI Cards (Clickable — opens 3-unit details) */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <SummaryTile
                    title="Semi Finished Stock"
                    value={totalSemiFinished}
                    sub="Click for 3-unit semi"
                    Icon={Boxes}
                    tone="blue"
                    onClick={() => setSelectedKpi("semi")}
                />
                <SummaryTile
                    title="Finished / Ready"
                    value={totalFinishedReady}
                    sub="Click for 3-unit stock"
                    Icon={PackageCheck}
                    tone="emerald"
                    onClick={() => setSelectedKpi("finished")}
                />
                <SummaryTile
                    title="Total Pending"
                    value={totalPending}
                    sub="Click for 3-unit WIP"
                    Icon={Layers}
                    tone="amber"
                    onClick={() => setSelectedKpi("pending")}
                />
                <SummaryTile
                    title="Total Rejected"
                    value={totalRejected}
                    sub="Click for 3-unit details"
                    Icon={AlertTriangle}
                    tone="rose"
                    onClick={() => setSelectedKpi("rejected")}
                />
                <SummaryTile
                    title="Active Machines"
                    value={totalActiveMachines}
                    sub="Click for 3-unit machines"
                    Icon={Cog}
                    tone="teal"
                    onClick={() => setSelectedKpi("active")}
                />
                <SummaryTile
                    title="Breakdown Machines"
                    value={totalBreakdownMachines}
                    sub="Click for 3-unit status"
                    Icon={Wrench}
                    tone="rose"
                    onClick={() => setSelectedKpi("breakdown")}
                />
            </div>

            {/* Three Unit Cards Side-by-Side */}
            <div className="grid gap-4 lg:grid-cols-3">
                <UnitCard
                    title="Coupler"
                    badge={`${periodLabel} • Cutting → Drilling → CNC → Punching`}
                    accent={{ header: "bg-amber-50/70", dot: "bg-amber-500" }}
                    isLoading={couplerQuery.isLoading}
                    onOpen={() => navigate("/production/entry")}
                    metrics={[
                        { label: mode === "day" ? "Today's Total" : mode === "month" ? "Month Total" : "Year Total", value: cc.todays_total_production },
                        { label: "Cutting", value: cc.cutting_production },
                        { label: "Drilling", value: cc.drilling_production },
                        { label: "CNC Machining", value: cc.cnc_production },
                        { label: "Semi Finished", value: couplerSemiFinished },
                        { label: "Punching", value: cc.punching_production },
                        { label: "Dispatch Qty", value: cStockKpis.total_dispatched ?? 0, highlight: "emerald" },
                        { label: "Pending WIP", value: cc.total_pending_production, highlight: "amber" },
                        { label: "Rejected Qty", value: cc.rejected_qty, highlight: "rose" },
                    ]}
                    footerLeft={`FG Stock: ${fmt(couplerFinalFinished)}`}
                    footerRight={`Machines: ${fmt(cc.active_machines)} Active / ${fmt(cc.breakdown_machines)} BD`}
                />

                <UnitCard
                    title="Micropile/Umbrellapipes"
                    badge={`${periodLabel} • Cutting → Threading → CNC → Painting`}
                    accent={{ header: "bg-teal-50/70", dot: "bg-teal-500" }}
                    isLoading={mpQuery.isLoading}
                    onOpen={() => navigate("/production/micropile/entry")}
                    metrics={[
                        { label: "Cutting", value: mp.cutting_production },
                        { label: "Threading", value: mp.threading_production },
                        { label: "CNC Production", value: mp.cnc_production },
                        { label: "Semi Finished", value: mp.pending_production },
                        { label: "Painting Done", value: mp.painting_completed },
                        { label: "Dispatched", value: mp.total_dispatched, highlight: "emerald" },
                        { label: "Pending WIP", value: mp.pending_production, highlight: "amber" },
                        { label: "Rejected Qty", value: mp.rejected_qty, highlight: "rose" },
                    ]}
                    footerLeft={`Dispatched: ${fmt(mp.total_dispatched)}`}
                    footerRight={`Machines: ${fmt(mp.active_machines)} Active / ${fmt(mp.breakdown_machines)} BD`}
                />

                <UnitCard
                    title="DCP Anchor"
                    badge={`${periodLabel} • 9-Stage Workflow: Cutting → Coating → Packing`}
                    accent={{ header: "bg-indigo-50/70", dot: "bg-indigo-500" }}
                    isLoading={dcpQuery.isLoading}
                    onOpen={() => navigate("/production/dcp/entry")}
                    metrics={[
                        { label: "Cutting", value: dcp.cutting },
                        { label: "Chemical Wash", value: dcp.chemical_washing },
                        { label: "Zinc Coating", value: dcp.zinc_coating },
                        { label: "Green Epoxy", value: dcp.green_epoxy },
                        { label: "Semi Finished", value: dcp.pending_production },
                        { label: "Packing Done", value: dcp.packing },
                        { label: "Dispatched", value: dcp.total_dispatched, highlight: "emerald" },
                        { label: "Pending WIP", value: dcp.pending_production, highlight: "amber" },
                        { label: "Rejected Qty", value: dcp.rejected_qty, highlight: "rose" },
                    ]}
                    footerLeft={`FG Stock: ${fmt(dcp.finished_goods)}`}
                    footerRight={`Machines: ${fmt(dcp.active_machines)} Active / ${fmt(dcp.breakdown_machines)} BD`}
                />
            </div>

            {/* Combined Comparison Table */}
            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                <div className="border-b bg-slate-50 px-4 py-3 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                        <Factory className="h-4 w-4 text-amber-600" />
                        All 3 Units — Side-by-Side Comparison
                    </h3>
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                        <Activity className="h-3.5 w-3.5" /> Auto-refreshes every 30s
                    </span>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead className="bg-slate-100 border-b text-slate-600 uppercase tracking-wider text-[11px]">
                            <tr>
                                <th className="px-4 py-2.5 text-left">Manufacturing Unit</th>
                                <th className="px-3 py-2.5 text-right">Cutting</th>
                                <th className="px-3 py-2.5 text-right">Pending WIP</th>
                                <th className="px-3 py-2.5 text-right">Semi Finished</th>
                                <th className="px-3 py-2.5 text-right">Finished / Ready</th>
                                <th className="px-3 py-2.5 text-right">Rejected</th>
                                <th className="px-3 py-2.5 text-right">Dispatch</th>
                                <th className="px-3 py-2.5 text-right">Active Machines</th>
                                <th className="px-4 py-2.5 text-right">Breakdown</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {comparisonRows.map((row) => (
                                <tr
                                    key={row.name}
                                    onClick={() => navigate(row.entryPath)}
                                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                                >
                                    <td className="px-4 py-2.5 font-semibold text-slate-900 flex items-center gap-1.5">
                                        {row.name}
                                        <ArrowRight className="h-3 w-3 text-slate-400" />
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.cutting)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-medium text-amber-700">{fmt(row.pending)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-blue-700">{fmt(row.semiFinished)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-emerald-700">{fmt(row.finished)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-medium text-rose-700">{fmt(row.rejected)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-amber-700">{fmt(row.dispatched)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.activeMachines)}</td>
                                    <td className="px-4 py-2.5 text-right tabular-nums text-rose-700">{fmt(row.breakdownMachines)}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 border-t-2 font-bold text-slate-900">
                            <tr>
                                <td className="px-4 py-2.5">Total (All 3 Units)</td>
                                <td className="px-3 py-2.5 text-right tabular-nums">
                                    {fmt(comparisonRows.reduce((s, r) => s + r.cutting, 0))}
                                </td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">{fmt(totalPending)}</td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-blue-700">{fmt(totalSemiFinished)}</td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">{fmt(totalFinishedReady)}</td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-rose-700">{fmt(totalRejected)}</td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">{fmt(totalDispatched)}</td>
                                <td className="px-3 py-2.5 text-right tabular-nums">{fmt(totalActiveMachines)}</td>
                                <td className="px-4 py-2.5 text-right tabular-nums text-rose-700">{fmt(totalBreakdownMachines)}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>

            {/* 3-Unit Detail Modal when clicking any Top KPI Card */}
            <Dialog open={Boolean(activeModalData)} onOpenChange={(o) => !o && setSelectedKpi(null)}>
                <DialogContent className="max-w-3xl">
                    <DialogHeader>
                        <DialogTitle className="text-lg font-bold text-slate-900">
                            {activeModalData?.title}
                        </DialogTitle>
                        <p className="text-xs text-slate-500">{activeModalData?.subtitle}</p>
                    </DialogHeader>
                    {activeModalData && (
                        <div className="grid gap-3 sm:grid-cols-3 pt-1">
                            {activeModalData.units.map((u) => (
                                <button
                                    key={u.name}
                                    type="button"
                                    onClick={() => {
                                        setSelectedKpi(null);
                                        navigate(u.path);
                                    }}
                                    className="text-left rounded-xl border bg-slate-50/70 hover:bg-white hover:border-slate-400 hover:shadow-md transition-all p-4 flex flex-col justify-between gap-3"
                                >
                                    <div>
                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-2">
                                                <span className={`h-2.5 w-2.5 rounded-full ${u.dot}`} />
                                                <span className="font-bold text-sm text-slate-900">{u.name}</span>
                                            </div>
                                            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                                        </div>
                                        <p className="mt-3 text-[11px] font-semibold uppercase text-slate-500">{u.primaryLabel}</p>
                                        <p className={`text-2xl font-extrabold tabular-nums ${activeModalData.accent}`}>
                                            {fmt(u.primaryVal)}
                                        </p>
                                    </div>
                                    <div className="border-t pt-2.5 space-y-1">
                                        {u.details.map(([lbl, val]) => (
                                            <div key={lbl} className="flex items-center justify-between text-xs">
                                                <span className="text-slate-500">{lbl}</span>
                                                <span className="font-semibold text-slate-800 tabular-nums">{fmt(val)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </button>
                            ))}
                        </div>
                    )}
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setSelectedKpi(null)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
