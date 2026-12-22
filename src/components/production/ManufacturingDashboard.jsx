import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
    Activity,
    AlertTriangle,
    Boxes,
    Cog,
    Factory,
    Layers,
    PackageCheck,
    RefreshCw,
    Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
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

function SummaryTile({ title, value, sub, Icon, tone = "slate" }) {
    const tones = {
        indigo: "bg-indigo-50 text-indigo-700 border-indigo-100",
        emerald: "bg-emerald-50 text-emerald-700 border-emerald-100",
        amber: "bg-amber-50 text-amber-700 border-amber-100",
        rose: "bg-rose-50 text-rose-700 border-rose-100",
        blue: "bg-blue-50 text-blue-700 border-blue-100",
        teal: "bg-teal-50 text-teal-700 border-teal-100",
        slate: "bg-slate-50 text-slate-700 border-slate-200",
    };
    return (
        <div className={`rounded-xl border bg-white p-4 shadow-sm flex items-start justify-between gap-3`}>
            <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    {title}
                </p>
                <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
                    {fmt(value)}
                </p>
                {sub && (
                    <p className="mt-0.5 text-[11px] text-slate-500 truncate">{sub}</p>
                )}
            </div>
            <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border ${tones[tone] || tones.slate}`}>
                <Icon className="h-4 w-4" />
            </div>
        </div>
    );
}

function UnitCard({ title, badge, accent, metrics, footerLeft, footerRight, isLoading }) {
    return (
        <div className="rounded-xl border bg-white shadow-sm overflow-hidden flex flex-col">
            <div className={`px-4 py-3 border-b ${accent.header}`}>
                <div className="min-w-0">
                    <div className="flex items-center gap-2">
                        <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${accent.dot}`} />
                        <h3 className="text-sm font-bold text-slate-900 truncate">{title}</h3>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">{badge}</p>
                </div>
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
                                <p className="text-[10px] font-medium text-slate-500 truncate">{label}</p>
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
    const now = new Date();
    const [mode, setMode] = useState("day"); // "day" | "month" | "year"
    const [targetDate, setTargetDate] = useState(todayISO);
    const [month, setMonth] = useState(now.getMonth() + 1);
    const [year, setYear] = useState(now.getFullYear());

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

    const isFetching = couplerQuery.isFetching || mpQuery.isFetching || dcpQuery.isFetching;
    const refetchAll = () => {
        couplerQuery.refetch();
        mpQuery.refetch();
        dcpQuery.refetch();
    };

    const cc = couplerQuery.data?.cards || {};
    const cStock = couplerQuery.data?.stock_categories || {};
    const mp = mpQuery.data?.kpis || {};
    const dcp = dcpQuery.data?.kpis || {};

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
    const totalFinishedReady =
        Number(cStock.finished_goods || 0) +
        Number(mp.ready_for_dispatch || 0) +
        Number(dcp.finished_goods || 0);
    const totalRawMaterialAvail =
        Number(cStock.raw_material_available_nos || 0) +
        Number(mp.avail_rm_nos || 0) +
        Number(dcp.avail_rm_nos || 0);

    const comparisonRows = [
        {
            name: "Coupler",
            path: "/production",
            rawAvail: Number(cStock.raw_material_available_nos || 0),
            cutting: Number(cc.cutting_production || 0),
            pending: Number(cc.total_pending_production || 0),
            finished: Number(cStock.finished_goods || 0),
            rejected: Number(cc.rejected_qty || 0),
            activeMachines: Number(cc.active_machines || 0),
            breakdownMachines: Number(cc.breakdown_machines || 0),
        },
        {
            name: "Micropile/Umbrellapipes",
            path: "/production/micropile",
            rawAvail: Number(mp.avail_rm_nos || 0),
            cutting: Number(mp.cutting_production || 0),
            pending: Number(mp.pending_production || 0),
            finished: Number(mp.ready_for_dispatch || 0),
            rejected: Number(mp.rejected_qty || 0),
            activeMachines: Number(mp.active_machines || 0),
            breakdownMachines: Number(mp.breakdown_machines || 0),
        },
        {
            name: "DCP Anchor",
            path: "/production/dcp",
            rawAvail: Number(dcp.avail_rm_nos || 0),
            cutting: Number(dcp.cutting || 0),
            pending: Number(dcp.pending_production || 0),
            finished: Number(dcp.finished_goods || 0),
            rejected: Number(dcp.rejected_qty || 0),
            activeMachines: Number(dcp.active_machines || 0),
            breakdownMachines: Number(dcp.breakdown_machines || 0),
        },
    ];

    return (
        <div className="space-y-6">
            {/* Header Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-xl font-bold text-slate-900">
                        Combined Manufacturing Dashboard
                    </h2>
                    <p className="text-xs text-slate-500">
                        Live summary of Coupler, Micropile/Umbrellapipes &amp; DCP Anchor together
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

            {/* Combined Top KPI Cards */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                <SummaryTile
                    title="Available Raw Material"
                    value={totalRawMaterialAvail}
                    sub="Nos (all 3 units)"
                    Icon={Boxes}
                    tone="blue"
                />
                <SummaryTile
                    title="Finished / Ready"
                    value={totalFinishedReady}
                    sub="FG + Ready Dispatch"
                    Icon={PackageCheck}
                    tone="emerald"
                />
                <SummaryTile
                    title="Total Pending"
                    value={totalPending}
                    sub="WIP across all units"
                    Icon={Layers}
                    tone="amber"
                />
                <SummaryTile
                    title="Total Rejected"
                    value={totalRejected}
                    sub="Combined rejections"
                    Icon={AlertTriangle}
                    tone="rose"
                />
                <SummaryTile
                    title="Active Machines"
                    value={totalActiveMachines}
                    sub="Running / available"
                    Icon={Cog}
                    tone="teal"
                />
                <SummaryTile
                    title="Breakdown Machines"
                    value={totalBreakdownMachines}
                    sub="Needs attention"
                    Icon={Wrench}
                    tone="rose"
                />
            </div>

            {/* Three Unit Cards Side-by-Side */}
            <div className="grid gap-4 lg:grid-cols-3">
                <UnitCard
                    title="Coupler"
                    badge={`${periodLabel} • Cutting → Drilling → CNC → Punching`}
                    accent={{ header: "bg-amber-50/70", dot: "bg-amber-500" }}
                    isLoading={couplerQuery.isLoading}
                    metrics={[
                        { label: mode === "day" ? "Today's Total" : mode === "month" ? "Month Total" : "Year Total", value: cc.todays_total_production },
                        { label: "Cutting", value: cc.cutting_production },
                        { label: "Drilling", value: cc.drilling_production },
                        { label: "CNC Machining", value: cc.cnc_production },
                        { label: "Punching", value: cc.punching_production },
                        { label: "Packed Qty", value: cc.packed_qty, highlight: "emerald" },
                        { label: "Pending WIP", value: cc.total_pending_production, highlight: "amber" },
                        { label: "Rejected Qty", value: cc.rejected_qty, highlight: "rose" },
                    ]}
                    footerLeft={`FG Stock: ${fmt(cStock.finished_goods)}`}
                    footerRight={`Machines: ${fmt(cc.active_machines)} Active / ${fmt(cc.breakdown_machines)} BD`}
                />

                <UnitCard
                    title="Micropile/Umbrellapipes"
                    badge={`${periodLabel} • Raw Pipe → Cutting → Threading → CNC → Painting → Dispatch`}
                    accent={{ header: "bg-teal-50/70", dot: "bg-teal-500" }}
                    isLoading={mpQuery.isLoading}
                    metrics={[
                        { label: "Raw Material Avail", value: mp.avail_rm_nos },
                        { label: "Cutting", value: mp.cutting_production },
                        { label: "Threading", value: mp.threading_production },
                        { label: "CNC Production", value: mp.cnc_production },
                        { label: "Painting Done", value: mp.painting_completed },
                        { label: "Ready Dispatch", value: mp.ready_for_dispatch, highlight: "emerald" },
                        { label: "Pending WIP", value: mp.pending_production, highlight: "amber" },
                        { label: "Rejected Qty", value: mp.rejected_qty, highlight: "rose" },
                    ]}
                    footerLeft={`Dispatched: ${fmt(mp.total_dispatched)}`}
                    footerRight={`Machines: ${fmt(mp.active_machines)} Active / ${fmt(mp.breakdown_machines)} BD`}
                />

                <UnitCard
                    title="DCP Anchor"
                    badge={`${periodLabel} • 9-Stage Workflow: Cutting → Coating → Ovens → Grout → Packing`}
                    accent={{ header: "bg-indigo-50/70", dot: "bg-indigo-500" }}
                    isLoading={dcpQuery.isLoading}
                    metrics={[
                        { label: "Raw Material Avail", value: dcp.avail_rm_nos },
                        { label: "Cutting", value: dcp.cutting },
                        { label: "Chemical Wash", value: dcp.chemical_washing },
                        { label: "Zinc Coating", value: dcp.zinc_coating },
                        { label: "Green Epoxy", value: dcp.green_epoxy },
                        { label: "Packing Done", value: dcp.packing, highlight: "emerald" },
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
                                <th className="px-3 py-2.5 text-right">Raw Material (Nos)</th>
                                <th className="px-3 py-2.5 text-right">Cutting</th>
                                <th className="px-3 py-2.5 text-right">Pending WIP</th>
                                <th className="px-3 py-2.5 text-right">Finished / Ready</th>
                                <th className="px-3 py-2.5 text-right">Rejected</th>
                                <th className="px-3 py-2.5 text-right">Active Machines</th>
                                <th className="px-4 py-2.5 text-right">Breakdown</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {comparisonRows.map((row) => (
                                <tr key={row.name} className="hover:bg-slate-50 transition-colors">
                                    <td className="px-4 py-2.5 font-semibold text-slate-900">{row.name}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.rawAvail)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.cutting)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-medium text-amber-700">{fmt(row.pending)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-emerald-700">{fmt(row.finished)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-medium text-rose-700">{fmt(row.rejected)}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">{fmt(row.activeMachines)}</td>
                                    <td className="px-4 py-2.5 text-right tabular-nums text-rose-700">{fmt(row.breakdownMachines)}</td>
                                </tr>
                            ))}
                        </tbody>
                        <tfoot className="bg-slate-50 border-t-2 font-bold text-slate-900">
                            <tr>
                                <td className="px-4 py-2.5">Total (All 3 Units)</td>
                                <td className="px-3 py-2.5 text-right tabular-nums">{fmt(totalRawMaterialAvail)}</td>
                                <td className="px-3 py-2.5 text-right tabular-nums">
                                    {fmt(comparisonRows.reduce((s, r) => s + r.cutting, 0))}
                                </td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-amber-700">{fmt(totalPending)}</td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">{fmt(totalFinishedReady)}</td>
                                <td className="px-3 py-2.5 text-right tabular-nums text-rose-700">{fmt(totalRejected)}</td>
                                <td className="px-3 py-2.5 text-right tabular-nums">{fmt(totalActiveMachines)}</td>
                                <td className="px-4 py-2.5 text-right tabular-nums text-rose-700">{fmt(totalBreakdownMachines)}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>
            </div>
        </div>
    );
}
