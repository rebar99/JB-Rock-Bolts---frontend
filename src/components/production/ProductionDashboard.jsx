import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchProdDashboard } from "@/lib/api";
import {
    Activity,
    AlertTriangle,
    Boxes,
    CheckCircle2,
    Clock,
    Cog,
    Factory,
    Layers,
    PackageCheck,
    PauseCircle,
    RefreshCw,
    Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";

const todayISO = () => new Date().toISOString().slice(0, 10);

function StatCard({ title, value, icon: Icon, tone = "slate" }) {
    const tones = {
        slate: "bg-slate-50 border-slate-200 text-slate-900",
        blue: "bg-blue-50 border-blue-200 text-blue-900",
        emerald: "bg-emerald-50 border-emerald-200 text-emerald-900",
        amber: "bg-amber-50 border-amber-200 text-amber-900",
        rose: "bg-rose-50 border-rose-200 text-rose-900",
        indigo: "bg-indigo-50 border-indigo-200 text-indigo-900",
    };
    return (
        <div className={`rounded-xl border p-4 shadow-sm ${tones[tone] || tones.slate}`}>
            <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide opacity-75">{title}</span>
                <Icon className="h-4 w-4 opacity-70" />
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">{Number(value || 0).toLocaleString("en-IN")}</p>
        </div>
    );
}

export default function ProductionDashboard() {
    const [targetDate, setTargetDate] = useState(todayISO);

    const { data, isLoading, isFetching, refetch } = useQuery({
        queryKey: ["prod-dashboard", targetDate],
        queryFn: () => fetchProdDashboard(targetDate),
        refetchInterval: 30_000,
    });

    const c = data?.cards || {};
    const machines = data?.machine_live_status || [];
    const shiftProd = data?.shift_wise_production || {};
    const sizeProd = data?.size_wise_production || [];
    const orderProd = data?.order_wise_production || [];
    const stockCats = data?.stock_categories || {};

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-xl font-bold text-slate-900">Live Production Summary</h2>
                    <p className="text-xs text-slate-500">Real-time manufacturing status across all stages, machines & shifts</p>
                </div>
                <div className="flex items-center gap-2">
                    <input
                        type="date"
                        value={targetDate}
                        onChange={(e) => setTargetDate(e.target.value)}
                        className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium"
                    />
                    <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
                        <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
                        Refresh
                    </Button>
                </div>
            </div>

            {isLoading ? (
                <div className="rounded-xl border bg-white p-10 text-center text-sm text-slate-500">Loading production dashboard...</div>
            ) : (
                <>
                    {/* 12 Summary Cards */}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
                        <StatCard title="Today's Total" value={c.todays_total_production} icon={Factory} tone="indigo" />
                        <StatCard title="Cutting" value={c.cutting_production} icon={Activity} tone="blue" />
                        <StatCard title="Drilling" value={c.drilling_production} icon={Activity} tone="blue" />
                        <StatCard title="CNC Machining" value={c.cnc_production} icon={Cog} tone="blue" />
                        <StatCard title="Quality Accepted" value={c.quality_accepted_qty} icon={CheckCircle2} tone="emerald" />
                        <StatCard title="Rejected Qty" value={c.rejected_qty} icon={AlertTriangle} tone="rose" />
                        <StatCard title="Punching" value={c.punching_production} icon={Activity} tone="indigo" />
                        <StatCard title="Packed Qty" value={c.packed_qty} icon={PackageCheck} tone="emerald" />
                        <StatCard title="Total Pending" value={c.total_pending_production} icon={Layers} tone="amber" />
                        <StatCard title="Active Machines" value={c.active_machines} icon={Cog} tone="emerald" />
                        <StatCard title="Idle Machines" value={c.idle_machines} icon={PauseCircle} tone="slate" />
                        <StatCard title="Breakdown" value={c.breakdown_machines} icon={Wrench} tone="rose" />
                    </div>

                    {/* Stage-wise Pending Stock Categories */}
                    <div className="rounded-xl border bg-white p-4 shadow-sm">
                        <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                            <Boxes className="h-4 w-4 text-amber-600" />
                            Production Stock Tracking (Stage-Wise Pending & Finished Goods)
                        </h3>
                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 lg:grid-cols-9">
                            {[
                                ["Raw Material (Nos)", stockCats.raw_material_available_nos],
                                ["Drilling Pending", stockCats.drilling_pending],
                                ["CNC Pending", stockCats.cnc_pending],
                                ["Quality Pending", stockCats.quality_pending],
                                ["Punching Pending", stockCats.punching_pending],
                                ["Packing Pending", stockCats.packing_pending],
                                ["Finished Goods", stockCats.finished_goods],
                                ["Rejected Stock", stockCats.rejected_stock],
                                ["Wastage (KG)", stockCats.wastage_stock],
                            ].map(([label, val]) => (
                                <div key={label} className="rounded-lg border bg-slate-50 p-2.5 text-center">
                                    <p className="text-[11px] font-medium text-slate-500">{label}</p>
                                    <p className="mt-1 text-base font-bold text-slate-900 tabular-nums">{Number(val || 0).toLocaleString("en-IN")}</p>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Machine Live Status & Shift Production */}
                    <div className="grid gap-4 lg:grid-cols-3">
                        <div className="lg:col-span-2 rounded-xl border bg-white shadow-sm overflow-hidden">
                            <div className="border-b bg-slate-50 px-4 py-3 flex items-center justify-between">
                                <h3 className="text-sm font-bold text-slate-900">Machine-wise Live Status</h3>
                                <span className="text-xs text-slate-500">{machines.length} Machines</span>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                    <thead className="bg-slate-50 border-b text-slate-600 uppercase">
                                        <tr>
                                            <th className="px-3 py-2.5 text-left">Machine Name</th>
                                            <th className="px-3 py-2.5 text-left">Shift</th>
                                            <th className="px-3 py-2.5 text-left">Operator</th>
                                            <th className="px-3 py-2.5 text-center">Status</th>
                                            <th className="px-3 py-2.5 text-right">Today's Production</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        {machines.length ? machines.map((m) => (
                                            <tr key={m.machine_id} className="hover:bg-slate-50">
                                                <td className="px-3 py-2.5 font-semibold text-slate-900">{m.machine_name}</td>
                                                <td className="px-3 py-2.5 text-slate-600">{m.shift}</td>
                                                <td className="px-3 py-2.5 text-slate-700">{m.operator}</td>
                                                <td className="px-3 py-2.5 text-center">
                                                    <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                        m.status === "Running" ? "bg-emerald-100 text-emerald-800" :
                                                        m.status === "Idle" ? "bg-slate-100 text-slate-700" :
                                                        "bg-rose-100 text-rose-800"
                                                    }`}>{m.status}</span>
                                                </td>
                                                <td className="px-3 py-2.5 text-right font-bold tabular-nums">{Number(m.todays_production || 0).toLocaleString("en-IN")}</td>
                                            </tr>
                                        )) : (
                                            <tr><td colSpan={5} className="p-6 text-center text-slate-400">No machines configured yet.</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="rounded-xl border bg-white p-4 shadow-sm flex flex-col justify-between">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-4">
                                    <Clock className="h-4 w-4 text-blue-600" />
                                    Shift-wise Production
                                </h3>
                                <div className="space-y-3">
                                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 flex items-center justify-between">
                                        <span className="text-xs font-bold text-amber-900 uppercase">Day Shift Production</span>
                                        <span className="text-xl font-extrabold text-amber-950 tabular-nums">{Number(shiftProd.day_shift || 0).toLocaleString("en-IN")}</span>
                                    </div>
                                    <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3.5 flex items-center justify-between">
                                        <span className="text-xs font-bold text-indigo-900 uppercase">Night Shift Production</span>
                                        <span className="text-xl font-extrabold text-indigo-950 tabular-nums">{Number(shiftProd.night_shift || 0).toLocaleString("en-IN")}</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Size-wise & Order-wise Production */}
                    <div className="grid gap-4 lg:grid-cols-2">
                        <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                            <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900">Size-wise Production</div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                    <thead className="bg-slate-50 border-b text-slate-600 uppercase">
                                        <tr>
                                            <th className="px-3 py-2.5 text-left">Product Size</th>
                                            <th className="px-3 py-2.5 text-right">Target Qty</th>
                                            <th className="px-3 py-2.5 text-right">Produced Qty</th>
                                            <th className="px-3 py-2.5 text-right">Pending Qty</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        {sizeProd.length ? sizeProd.map((s) => (
                                            <tr key={s.coupler_size}>
                                                <td className="px-3 py-2.5 font-semibold">{s.coupler_size}</td>
                                                <td className="px-3 py-2.5 text-right tabular-nums">{s.target_qty}</td>
                                                <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700 font-semibold">{s.produced_qty}</td>
                                                <td className="px-3 py-2.5 text-right tabular-nums text-amber-700 font-semibold">{s.pending_qty}</td>
                                            </tr>
                                        )) : (
                                            <tr><td colSpan={4} className="p-6 text-center text-slate-400">No production plans yet.</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                            <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900">Order-wise Production</div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                    <thead className="bg-slate-50 border-b text-slate-600 uppercase">
                                        <tr>
                                            <th className="px-3 py-2.5 text-left">Customer Name</th>
                                            <th className="px-3 py-2.5 text-left">PO Number</th>
                                            <th className="px-3 py-2.5 text-right">Required</th>
                                            <th className="px-3 py-2.5 text-right">Produced</th>
                                            <th className="px-3 py-2.5 text-right">Pending</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        {orderProd.length ? orderProd.map((o) => (
                                            <tr key={o.plan_number}>
                                                <td className="px-3 py-2.5 font-semibold">{o.customer_name}</td>
                                                <td className="px-3 py-2.5">{o.po_number}</td>
                                                <td className="px-3 py-2.5 text-right tabular-nums">{o.required_qty}</td>
                                                <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700 font-semibold">{o.produced_qty}</td>
                                                <td className="px-3 py-2.5 text-right tabular-nums text-amber-700 font-semibold">{o.pending_qty}</td>
                                            </tr>
                                        )) : (
                                            <tr><td colSpan={5} className="p-6 text-center text-slate-400">No customer order plans yet.</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
