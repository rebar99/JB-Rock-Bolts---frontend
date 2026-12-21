import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    createProdQualityInspection,
    fetchProdMachines,
    fetchProdQualityInspections,
    fetchProdShifts,
    fetchProdSizes,
    fetchProdStageStock,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";

const todayISO = () => new Date().toISOString().slice(0, 10);
const DEFECT_TYPES = ["Size Not OK", "Thread Defect", "Drilling Defect", "Surface Defect", "Dimension Mismatch", "Other"];

export default function QualityInspection() {
    const qc = useQueryClient();
    const [form, setForm] = useState({
        inspection_date: todayISO(),
        shift_id: "",
        machine_id: "",
        product_size_id: "",
        received_qty: "",
        accepted_qty: "",
        rejected_qty: "0",
        defect_type: "",
        actual_size: "",
        required_size: "",
        inspector_name: "",
        remarks: "",
    });

    const { data: shifts = [] } = useQuery({ queryKey: ["prod-shifts"], queryFn: fetchProdShifts });
    const { data: machines = [] } = useQuery({ queryKey: ["prod-machines"], queryFn: () => fetchProdMachines({ active_only: true }) });
    const { data: sizes = [] } = useQuery({ queryKey: ["prod-sizes", true], queryFn: () => fetchProdSizes(true) });
    const { data: stageStock = [] } = useQuery({ queryKey: ["prod-stage-stock"], queryFn: fetchProdStageStock });
    const { data: inspections = [] } = useQuery({ queryKey: ["prod-qi"], queryFn: fetchProdQualityInspections });

    const pendingQty = useMemo(() => {
        if (!form.product_size_id) return null;
        const row = stageStock.find((r) => String(r.product_size_id) === String(form.product_size_id) && r.stage === "quality_pending");
        return row ? Number(row.pending_qty || 0) : 0;
    }, [form.product_size_id, stageStock]);

    const mut = useMutation({
        mutationFn: createProdQualityInspection,
        onSuccess: (res) => {
            toast.success(`Quality Inspection ${res.inspection_number} recorded.`);
            qc.invalidateQueries({ queryKey: ["prod-qi"] });
            qc.invalidateQueries({ queryKey: ["prod-stage-stock"] });
            qc.invalidateQueries({ queryKey: ["prod-rejections"] });
            setForm((f) => ({ ...f, received_qty: "", accepted_qty: "", rejected_qty: "0", defect_type: "", actual_size: "", remarks: "" }));
        },
        onError: (e) => toast.error(e.message),
    });

    const handleSubmit = (e) => {
        e.preventDefault();
        mut.mutate({
            ...form,
            shift_id: Number(form.shift_id),
            machine_id: form.machine_id ? Number(form.machine_id) : null,
            product_size_id: Number(form.product_size_id),
            received_qty: Number(form.received_qty),
            accepted_qty: Number(form.accepted_qty),
            rejected_qty: Number(form.rejected_qty || 0),
            inspector_name: form.inspector_name || null,
        });
    };

    return (
        <div className="space-y-5">
            <form onSubmit={handleSubmit} className="rounded-xl border bg-white p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                    <div>
                        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <ShieldCheck className="h-4 w-4 text-emerald-600" /> Quality Inspection / Size Checking
                        </h3>
                        <p className="text-xs text-slate-500">Mandatory inspection after CNC. Approved qty transfers to Punching; rejected qty moves to Rejection Management.</p>
                    </div>
                    {pendingQty !== null && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                            Quality Pending Qty: {pendingQty} Nos
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                    <label className="space-y-1">
                        <span className="font-semibold">Inspection Date *</span>
                        <input type="date" required value={form.inspection_date} onChange={(e) => setForm((f) => ({ ...f, inspection_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Shift *</span>
                        <select required value={form.shift_id} onChange={(e) => setForm((f) => ({ ...f, shift_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                            <option value="">-- Select Shift --</option>
                            {shifts.map((s) => <option key={s.id} value={s.id}>{s.shift_name}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Product Size *</span>
                        <select
                            required
                            value={form.product_size_id}
                            onChange={(e) => {
                                const sz = sizes.find((x) => String(x.id) === e.target.value);
                                setForm((f) => ({ ...f, product_size_id: e.target.value, required_size: sz ? sz.coupler_size : "" }));
                            }}
                            className="h-9 w-full rounded-md border px-2 bg-white"
                        >
                            <option value="">-- Select Size --</option>
                            {sizes.map((s) => <option key={s.id} value={s.id}>{s.coupler_size}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">CNC Machine</span>
                        <select value={form.machine_id} onChange={(e) => setForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                            <option value="">-- Optional --</option>
                            {machines.filter((m) => m.machine_type === "CNC Machine").map((m) => <option key={m.id} value={m.id}>{m.machine_name}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Received Qty *</span>
                        <input
                            type="number"
                            required
                            value={form.received_qty}
                            onChange={(e) => {
                                const tot = e.target.value;
                                const rej = Number(form.rejected_qty || 0);
                                setForm((f) => ({ ...f, received_qty: tot, accepted_qty: tot ? String(Math.max(0, Number(tot) - rej)) : "" }));
                            }}
                            className="h-9 w-full rounded-md border px-2 font-bold"
                        />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Accepted Qty *</span>
                        <input type="number" required value={form.accepted_qty} onChange={(e) => setForm((f) => ({ ...f, accepted_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2 text-emerald-700 font-bold" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Rejected Qty</span>
                        <input type="number" value={form.rejected_qty} onChange={(e) => setForm((f) => ({ ...f, rejected_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2 text-rose-700 font-bold" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Defect Type {Number(form.rejected_qty || 0) > 0 ? "*" : ""}</span>
                        <select required={Number(form.rejected_qty || 0) > 0} value={form.defect_type} onChange={(e) => setForm((f) => ({ ...f, defect_type: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                            <option value="">-- Select Defect --</option>
                            {DEFECT_TYPES.map((d) => <option key={d} value={d}>{d}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Actual Size</span>
                        <input value={form.actual_size} onChange={(e) => setForm((f) => ({ ...f, actual_size: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Required Size</span>
                        <input value={form.required_size} onChange={(e) => setForm((f) => ({ ...f, required_size: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Inspector</span>
                        <input
                            type="text"
                            value={form.inspector_name}
                            onChange={(e) => setForm((f) => ({ ...f, inspector_name: e.target.value }))}
                            placeholder="Enter inspector name"
                            className="h-9 w-full rounded-md border px-2"
                        />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Remarks</span>
                        <input value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                </div>

                <div className="flex justify-end">
                    <Button type="submit" disabled={mut.isPending}>Submit Inspection</Button>
                </div>
            </form>

            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900">Quality Inspection History</div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                            <tr>
                                <th className="px-3 py-2.5 text-left">Insp. No</th>
                                <th className="px-3 py-2.5 text-left">Date / Shift</th>
                                <th className="px-3 py-2.5 text-left">Size</th>
                                <th className="px-3 py-2.5 text-right">Received</th>
                                <th className="px-3 py-2.5 text-right">Accepted</th>
                                <th className="px-3 py-2.5 text-right">Rejected</th>
                                <th className="px-3 py-2.5 text-left">Defect Type</th>
                                <th className="px-3 py-2.5 text-left">Inspector</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {inspections.length ? inspections.map((q) => (
                                <tr key={q.id} className="hover:bg-slate-50">
                                    <td className="px-3 py-2.5 font-bold">{q.inspection_number}</td>
                                    <td className="px-3 py-2.5">{q.inspection_date} / {q.shift_name}</td>
                                    <td className="px-3 py-2.5 font-semibold">{q.coupler_size}</td>
                                    <td className="px-3 py-2.5 text-right">{q.received_qty}</td>
                                    <td className="px-3 py-2.5 text-right text-emerald-700 font-bold">{q.accepted_qty}</td>
                                    <td className="px-3 py-2.5 text-right text-rose-700 font-bold">{q.rejected_qty}</td>
                                    <td className="px-3 py-2.5">{q.defect_type || "—"}</td>
                                    <td className="px-3 py-2.5">{q.inspector_name || "—"}</td>
                                </tr>
                            )) : (
                                <tr><td colSpan={8} className="p-8 text-center text-slate-400">No quality inspections recorded yet.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
