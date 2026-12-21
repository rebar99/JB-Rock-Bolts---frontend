import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchProdRejections, updateProdRejectionRework } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const DEFAULT_TARGET_BY_STAGE = {
    cutting: "drilling_pending",
    drilling: "cnc_pending",
    cnc: "quality_pending",
    quality_inspection: "quality_pending",
    punching: "packing_pending",
    packing: "packing_pending",
};

const TARGET_STAGE_OPTIONS = [
    { value: "drilling_pending", label: "Drilling Pending" },
    { value: "cnc_pending", label: "CNC Pending" },
    { value: "quality_pending", label: "Quality Inspection Pending" },
    { value: "punching_pending", label: "Punching Pending" },
    { value: "packing_pending", label: "Packing Pending" },
];

export default function RejectionManagement() {
    const qc = useQueryClient();
    const [filterStatus, setFilterStatus] = useState("");
    const [targetByRow, setTargetByRow] = useState({});

    const { data: rejections = [] } = useQuery({
        queryKey: ["prod-rejections", filterStatus],
        queryFn: () => fetchProdRejections(filterStatus || undefined),
    });

    const reworkMut = useMutation({
        mutationFn: ({ id, rework_status, target_stage }) => updateProdRejectionRework(id, { rework_status, target_stage }),
        onSuccess: () => {
            toast.success("Rework status updated.");
            qc.invalidateQueries({ queryKey: ["prod-rejections"] });
            qc.invalidateQueries({ queryKey: ["prod-stage-stock"] });
            qc.invalidateQueries({ queryKey: ["prod-entries"] });
            qc.invalidateQueries({ queryKey: ["prod-qi"] });
            qc.invalidateQueries({ queryKey: ["prod-packing"] });
            qc.invalidateQueries({ queryKey: ["prod-dashboard"] });
        },
        onError: (e) => toast.error(e.message),
    });

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-bold text-slate-900">Rejection & Rework Management</h2>
                    <p className="text-xs text-slate-500">Rejected pieces cannot return to production flow without authorized rework approval.</p>
                </div>
                <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="h-9 rounded-lg border px-3 text-xs bg-white">
                    <option value="">All Rework Statuses</option>
                    {["Pending", "Approved for Rework", "Rework Completed", "Scrap"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
            </div>

            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                            <tr>
                                <th className="px-3 py-2.5 text-left">Date</th>
                                <th className="px-3 py-2.5 text-left">Stage</th>
                                <th className="px-3 py-2.5 text-left">Machine</th>
                                <th className="px-3 py-2.5 text-left">Size</th>
                                <th className="px-3 py-2.5 text-right">Rejected Qty</th>
                                <th className="px-3 py-2.5 text-left">Defect Reason</th>
                                <th className="px-3 py-2.5 text-left">Employee / Shift</th>
                                <th className="px-3 py-2.5 text-center">Rework Status</th>
                                <th className="px-3 py-2.5 text-center">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {rejections.length ? rejections.map((r) => (
                                <tr key={r.id} className="hover:bg-slate-50">
                                    <td className="px-3 py-2.5">{r.rejection_date}</td>
                                    <td className="px-3 py-2.5 uppercase font-semibold">{r.stage}</td>
                                    <td className="px-3 py-2.5">{r.machine_name || "—"}</td>
                                    <td className="px-3 py-2.5 font-semibold">{r.coupler_size}</td>
                                    <td className="px-3 py-2.5 text-right font-bold text-rose-700">{r.rejected_qty}</td>
                                    <td className="px-3 py-2.5">{r.defect_reason}</td>
                                    <td className="px-3 py-2.5">{r.employee_name || "—"} ({r.shift_name || "—"})</td>
                                    <td className="px-3 py-2.5 text-center">
                                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                            r.rework_status === "Rework Completed" ? "bg-emerald-100 text-emerald-800" :
                                            r.rework_status === "Scrap" ? "bg-rose-100 text-rose-800" :
                                            "bg-amber-100 text-amber-800"
                                        }`}>{r.rework_status}</span>
                                    </td>
                                    <td className="px-3 py-2.5 text-center">
                                        {r.rework_status === "Pending" && (
                                            <div className="flex justify-center gap-1">
                                                <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => reworkMut.mutate({ id: r.id, rework_status: "Approved for Rework" })}>
                                                    Approve Rework
                                                </Button>
                                                <Button size="sm" variant="destructive" className="h-6 px-2 text-[10px]" onClick={() => reworkMut.mutate({ id: r.id, rework_status: "Scrap" })}>
                                                    Scrap
                                                </Button>
                                            </div>
                                        )}
                                        {r.rework_status === "Approved for Rework" && (
                                            <div className="flex items-center justify-center gap-1.5">
                                                <select
                                                    value={targetByRow[r.id] || DEFAULT_TARGET_BY_STAGE[r.stage] || "quality_pending"}
                                                    onChange={(e) => setTargetByRow((prev) => ({ ...prev, [r.id]: e.target.value }))}
                                                    className="h-6 rounded border px-1 text-[10px] bg-white"
                                                >
                                                    {TARGET_STAGE_OPTIONS.map((opt) => (
                                                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                    ))}
                                                </select>
                                                <Button
                                                    size="sm"
                                                    className="h-6 px-2 text-[10px]"
                                                    onClick={() =>
                                                        reworkMut.mutate({
                                                            id: r.id,
                                                            rework_status: "Rework Completed",
                                                            target_stage: targetByRow[r.id] || DEFAULT_TARGET_BY_STAGE[r.stage] || "quality_pending",
                                                        })
                                                    }
                                                >
                                                    Complete Rework
                                                </Button>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            )) : (
                                <tr><td colSpan={9} className="p-8 text-center text-slate-400">No rejections recorded.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
