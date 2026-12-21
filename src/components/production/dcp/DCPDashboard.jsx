import { useQuery } from "@tanstack/react-query";
import { fetchDCPDashboard } from "@/lib/api";
import {
    Activity,
    AlertTriangle,
    Boxes,
    CheckCircle2,
    Droplets,
    Flame,
    Layers,
    PackageCheck,
    Paintbrush,
    Scissors,
    ShieldCheck,
    Wrench,
} from "lucide-react";

const KPI_CARDS = [
    { key: "total_rm_nos", kgKey: "total_rm_kg", label: "Total Raw Material Received", Icon: Boxes, color: "text-slate-800 bg-slate-100" },
    { key: "avail_rm_nos", kgKey: "avail_rm_kg", label: "Available Raw Material", Icon: Layers, color: "text-emerald-700 bg-emerald-50" },
    { key: "cutting", label: "Cutting Production", Icon: Scissors, color: "text-amber-700 bg-amber-50" },
    { key: "chemical_washing", label: "Chemical Washing Completed", Icon: Droplets, color: "text-cyan-700 bg-cyan-50" },
    { key: "zinc_coating", label: "Zinc Coating Completed", Icon: ShieldCheck, color: "text-sky-700 bg-sky-50" },
    { key: "first_oven", label: "First Oven Completed", Icon: Flame, color: "text-orange-700 bg-orange-50" },
    { key: "green_epoxy", label: "Green Epoxy Completed", Icon: Paintbrush, color: "text-green-700 bg-green-50" },
    { key: "second_oven", label: "Second Oven Completed", Icon: Flame, color: "text-red-700 bg-red-50" },
    { key: "pipe_filling", label: "Corrugated Pipe Filling", Icon: Layers, color: "text-indigo-700 bg-indigo-50" },
    { key: "cement_grouting", label: "Cement Grouting Completed", Icon: Wrench, color: "text-stone-700 bg-stone-100" },
    { key: "packing", label: "Final Packing Completed", Icon: PackageCheck, color: "text-purple-700 bg-purple-50" },
    { key: "finished_goods", label: "Finished Goods Stock", Icon: PackageCheck, color: "text-emerald-700 bg-emerald-50" },
    { key: "pending_production", label: "Total Pending Production", Icon: Activity, color: "text-amber-700 bg-amber-50" },
    { key: "rejected_qty", label: "Total Rejected Quantity", Icon: AlertTriangle, color: "text-rose-700 bg-rose-50" },
    { key: "active_machines", label: "Active Machines", Icon: CheckCircle2, color: "text-green-700 bg-green-50" },
    { key: "breakdown_machines", label: "Breakdown Machines", Icon: AlertTriangle, color: "text-red-700 bg-red-50" },
];

export default function DCPDashboard() {
    const { data, isLoading } = useQuery({
        queryKey: ["dcp-dashboard"],
        queryFn: fetchDCPDashboard,
    });

    const kpis = data?.kpis || {};
    const machineSummary = data?.machine_summary || [];
    const shiftSummary = data?.shift_summary || [];
    const sizeSummary = data?.size_summary || [];

    return (
        <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {KPI_CARDS.map(({ key, kgKey, label, Icon, color }) => (
                    <div key={key} className="rounded-xl border bg-white p-4 shadow-sm flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</p>
                            <p className="mt-1.5 text-2xl font-bold tabular-nums text-slate-900">
                                {isLoading ? "…" : (kpis[key] ?? 0)}
                                {kgKey && <span className="ml-1 text-xs font-medium text-slate-500">Nos</span>}
                            </p>
                            {kgKey && !isLoading && (
                                <p className="text-[11px] text-slate-500 tabular-nums">{kpis[kgKey] ?? 0} KG</p>
                            )}
                        </div>
                        <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${color}`}>
                            <Icon className="h-4 w-4" />
                        </div>
                    </div>
                ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="border-b bg-slate-50 px-4 py-3 text-sm font-bold text-slate-900">Machine-wise Summary</div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr><th className="px-3 py-2 text-left">Machine</th><th className="px-3 py-2 text-left">Stage</th><th className="px-3 py-2 text-right">Accepted</th><th className="px-3 py-2 text-right">Rejected</th></tr>
                            </thead>
                            <tbody className="divide-y">
                                {machineSummary.length ? machineSummary.map((r, i) => (
                                    <tr key={i}><td className="px-3 py-2 font-semibold">{r.machine}</td><td className="px-3 py-2 capitalize">{r.stage.replace(/_/g, " ")}</td><td className="px-3 py-2 text-right text-emerald-700 font-semibold">{r.accepted}</td><td className="px-3 py-2 text-right text-rose-700">{r.rejected}</td></tr>
                                )) : <tr><td colSpan={4} className="p-6 text-center text-slate-400">No entries yet.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="border-b bg-slate-50 px-4 py-3 text-sm font-bold text-slate-900">Shift-wise Summary</div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr><th className="px-3 py-2 text-left">Shift</th><th className="px-3 py-2 text-right">Accepted</th><th className="px-3 py-2 text-right">Rejected</th></tr>
                            </thead>
                            <tbody className="divide-y">
                                {shiftSummary.length ? shiftSummary.map((r, i) => (
                                    <tr key={i}><td className="px-3 py-2 font-semibold">{r.shift}</td><td className="px-3 py-2 text-right text-emerald-700 font-semibold">{r.accepted}</td><td className="px-3 py-2 text-right text-rose-700">{r.rejected}</td></tr>
                                )) : <tr><td colSpan={3} className="p-6 text-center text-slate-400">No entries yet.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="border-b bg-slate-50 px-4 py-3 text-sm font-bold text-slate-900">Size-wise Status</div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr><th className="px-3 py-2 text-left">Product Size</th><th className="px-3 py-2 text-right">Pending WIP</th><th className="px-3 py-2 text-right">Finished Goods</th></tr>
                            </thead>
                            <tbody className="divide-y">
                                {sizeSummary.length ? sizeSummary.map((r, i) => (
                                    <tr key={i}><td className="px-3 py-2 font-semibold">{r.size}</td><td className="px-3 py-2 text-right text-amber-700 font-semibold">{r.pending}</td><td className="px-3 py-2 text-right text-emerald-700 font-bold">{r.finished}</td></tr>
                                )) : <tr><td colSpan={3} className="p-6 text-center text-slate-400">No stock yet.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
}
