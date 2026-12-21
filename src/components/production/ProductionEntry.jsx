import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    approveProdEntry,
    correctProdEntry,
    createProdEntry,
    fetchProdEntries,
    fetchProdMachines,
    fetchProdMyPermissions,
    fetchProdPlans,
    fetchProdRawMaterials,
    fetchProdSettings,
    fetchProdShifts,
    fetchProdSizes,
    fetchProdStageStock,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckCircle2, Edit3, Lock, Plus } from "lucide-react";
import { toast } from "sonner";
import QualityInspection from "./QualityInspection";
import RejectionManagement from "./RejectionManagement";
import PackingManagement from "./PackingManagement";
import DispatchManagement from "./DispatchManagement";

const todayISO = () => new Date().toISOString().slice(0, 10);

const STAGES = [
    { key: "cutting", label: "Rod Cutting Machine", machineType: "Rod Cutting Machine", prevStage: null },
    { key: "drilling", label: "Drilling Machine", machineType: "Drilling Machine", prevStage: "drilling_pending" },
    { key: "cnc", label: "CNC Machine", machineType: "CNC Machine", prevStage: "cnc_pending" },
    { key: "quality", label: "Quality Inspection", isComponent: true },
    { key: "punching", label: "Punching Machine", machineType: "Punching Machine", prevStage: "punching_pending" },
    { key: "packing", label: "Packing Management", isComponent: true },
    { key: "dispatch", label: "Final Dispatch", isComponent: true },
    { key: "rejections", label: "Rejection Management", isComponent: true },
];

export default function ProductionEntry() {
    const qc = useQueryClient();
    const [stage, setStage] = useState("cutting");
    const [correctModal, setCorrectModal] = useState(null);
    const [corrForm, setCorrForm] = useState({ processed_qty: "", accepted_qty: "", rejected_qty: "0", wastage_kg: "0", reason: "" });

    const [form, setForm] = useState({
        production_date: todayISO(),
        shift_id: "",
        machine_id: "",
        plan_id: "",
        production_type: "stock",
        product_size_id: "",
        batch_id: "",
        rods_issued_nos: "0",
        rod_weight_kg: "0",
        wastage_kg: "0",
        processed_qty: "",
        accepted_qty: "",
        rejected_qty: "0",
        rejection_reason: "",
        operator_name: "",
        incharge_name: "",
        remarks: "",
    });

    const { data: perms = {} } = useQuery({ queryKey: ["prod-my-perms"], queryFn: fetchProdMyPermissions });
    const { data: shifts = [] } = useQuery({ queryKey: ["prod-shifts"], queryFn: fetchProdShifts });
    const { data: machines = [] } = useQuery({ queryKey: ["prod-machines"], queryFn: () => fetchProdMachines({ active_only: true }) });
    const { data: sizes = [] } = useQuery({ queryKey: ["prod-sizes", true], queryFn: () => fetchProdSizes(true) });
    const { data: plans = [] } = useQuery({ queryKey: ["prod-plans"], queryFn: () => fetchProdPlans() });
    const { data: rawData = { batches: [] } } = useQuery({ queryKey: ["prod-raw-materials"], queryFn: fetchProdRawMaterials });
    const { data: stageStock = [] } = useQuery({ queryKey: ["prod-stage-stock"], queryFn: fetchProdStageStock });
    const { data: settings = {} } = useQuery({ queryKey: ["prod-settings"], queryFn: fetchProdSettings });
    const currentStageMeta = STAGES.find((s) => s.key === stage);
    const isMachineStage = !currentStageMeta?.isComponent;
    const { data: entries = [] } = useQuery({
        queryKey: ["prod-entries", stage],
        queryFn: () => fetchProdEntries({ stage }),
        enabled: isMachineStage,
    });

    const stageMachines = useMemo(
        () => (isMachineStage ? machines.filter((m) => m.machine_type === currentStageMeta.machineType) : []),
        [machines, currentStageMeta, isMachineStage]
    );
    const selectedSize = useMemo(
        () => sizes.find((s) => String(s.id) === String(form.product_size_id)),
        [sizes, form.product_size_id]
    );
    const prevPendingQty = useMemo(() => {
        if (!currentStageMeta.prevStage || !form.product_size_id) return null;
        const row = stageStock.find(
            (r) => String(r.product_size_id) === String(form.product_size_id) && r.stage === currentStageMeta.prevStage
        );
        return row ? Number(row.pending_qty || 0) : 0;
    }, [currentStageMeta, form.product_size_id, stageStock]);

    const createMut = useMutation({
        mutationFn: createProdEntry,
        onSuccess: (res) => {
            toast.success(`Entry ${res.entry_number} saved & stock transferred.`);
            qc.invalidateQueries({ queryKey: ["prod-entries"] });
            qc.invalidateQueries({ queryKey: ["prod-stage-stock"] });
            qc.invalidateQueries({ queryKey: ["prod-raw-materials"] });
            qc.invalidateQueries({ queryKey: ["prod-dashboard"] });
            setForm((f) => ({ ...f, processed_qty: "", accepted_qty: "", rejected_qty: "0", wastage_kg: "0", rejection_reason: "", remarks: "" }));
        },
        onError: (e) => toast.error(e.message),
    });

    const approveMut = useMutation({
        mutationFn: approveProdEntry,
        onSuccess: () => {
            toast.success("Entry approved and locked.");
            qc.invalidateQueries({ queryKey: ["prod-entries"] });
        },
        onError: (e) => toast.error(e.message),
    });

    const correctMut = useMutation({
        mutationFn: ({ id, body }) => correctProdEntry(id, body),
        onSuccess: () => {
            toast.success("Authorized correction saved & stock recalculated.");
            qc.invalidateQueries({ queryKey: ["prod-entries"] });
            qc.invalidateQueries({ queryKey: ["prod-stage-stock"] });
            setCorrectModal(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const handleSubmit = (e) => {
        e.preventDefault();
        createMut.mutate({
            stage,
            production_date: form.production_date,
            shift_id: Number(form.shift_id),
            machine_id: Number(form.machine_id),
            plan_id: form.plan_id ? Number(form.plan_id) : null,
            production_type: form.production_type,
            product_size_id: Number(form.product_size_id),
            batch_id: form.batch_id ? Number(form.batch_id) : null,
            rods_issued_nos: Number(form.rods_issued_nos || 0),
            rod_weight_kg: Number(form.rod_weight_kg || 0),
            wastage_kg: Number(form.wastage_kg || 0),
            processed_qty: Number(form.processed_qty),
            accepted_qty: Number(form.accepted_qty),
            rejected_qty: Number(form.rejected_qty || 0),
            rejection_reason: form.rejection_reason || null,
            operator_name: form.operator_name || null,
            incharge_name: form.incharge_name || null,
            remarks: form.remarks || null,
        });
    };

    return (
        <div className="space-y-5">
            {/* Stage Selector Tabs */}
            <div className="flex flex-wrap gap-1.5 rounded-xl border bg-slate-100 p-1.5">
                {STAGES.map((s) => (
                    <button
                        key={s.key}
                        type="button"
                        onClick={() => {
                            setStage(s.key);
                            setForm((f) => ({ ...f, machine_id: "" }));
                        }}
                        className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                            stage === s.key ? "bg-slate-900 text-white shadow-sm" : "text-slate-700 hover:bg-slate-200"
                        }`}
                    >
                        {s.label}
                    </button>
                ))}
            </div>

            {stage === "quality" ? (
                <QualityInspection />
            ) : stage === "packing" ? (
                <PackingManagement />
            ) : stage === "dispatch" ? (
                <DispatchManagement />
            ) : stage === "rejections" ? (
                <RejectionManagement />
            ) : (
                <>
            {/* Entry Form */}
            <form onSubmit={handleSubmit} className="rounded-xl border bg-white p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">{currentStageMeta.label} Entry</h3>
                        <p className="text-xs text-slate-500">Accepted pieces automatically transfer to the next production stage.</p>
                    </div>
                    {prevPendingQty !== null && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                            Available Pending Qty: {prevPendingQty} Nos
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                    <label className="space-y-1">
                        <span className="font-semibold">Production Date *</span>
                        <input type="date" required value={form.production_date} onChange={(e) => setForm((f) => ({ ...f, production_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Shift *</span>
                        <select required value={form.shift_id} onChange={(e) => setForm((f) => ({ ...f, shift_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                            <option value="">-- Select Shift --</option>
                            {shifts.filter((s) => !s.is_closed).map((s) => <option key={s.id} value={s.id}>{s.shift_name} ({s.start_time}-{s.end_time})</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Machine *</span>
                        <select required value={form.machine_id} onChange={(e) => setForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                            <option value="">-- Select Machine --</option>
                            {stageMachines.map((m) => <option key={m.id} value={m.id}>{m.machine_name} ({m.machine_code})</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Product Size *</span>
                        <select required value={form.product_size_id} onChange={(e) => setForm((f) => ({ ...f, product_size_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                            <option value="">-- Select Size --</option>
                            {sizes.map((s) => <option key={s.id} value={s.id}>{s.coupler_size} ({s.product_name})</option>)}
                        </select>
                    </label>

                    <label className="space-y-1">
                        <span className="font-semibold">Production Plan (Optional)</span>
                        <select
                            value={form.plan_id}
                            onChange={(e) => {
                                const pl = plans.find((p) => String(p.id) === e.target.value);
                                setForm((f) => ({
                                    ...f,
                                    plan_id: e.target.value,
                                    production_type: pl ? pl.production_type : f.production_type,
                                    product_size_id: pl ? String(pl.product_size_id) : f.product_size_id,
                                }));
                            }}
                            className="h-9 w-full rounded-md border px-2 bg-white"
                        >
                            <option value="">-- Direct / Stock --</option>
                            {plans.filter((p) => p.status !== "Completed" && p.status !== "Cancelled").map((p) => (
                                <option key={p.id} value={p.id}>{p.plan_number} | {p.coupler_size} ({p.production_type === "customer_order" ? p.po_number : "Stock"})</option>
                            ))}
                        </select>
                    </label>

                    <label className="space-y-1">
                        <span className="font-semibold">Production Type</span>
                        <select value={form.production_type} onChange={(e) => setForm((f) => ({ ...f, production_type: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                            <option value="stock">Stock Production</option>
                            <option value="customer_order">Customer Order</option>
                        </select>
                    </label>

                    {stage === "cutting" && (
                        <>
                            <label className="space-y-1">
                                <span className="font-semibold">Rod Batch Number</span>
                                <select value={form.batch_id} onChange={(e) => setForm((f) => ({ ...f, batch_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                    <option value="">-- Select Batch --</option>
                                    {(rawData.batches || []).filter((b) => b.available_rods_nos > 0).map((b) => (
                                        <option key={b.id} value={b.id}>{b.batch_number} ({b.rod_diameter}) — {b.available_rods_nos} Nos</option>
                                    ))}
                                </select>
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Rods Used (Nos)</span>
                                <input type="number" step="any" min="0" value={form.rods_issued_nos} onChange={(e) => setForm((f) => ({ ...f, rods_issued_nos: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Rod Weight (KG)</span>
                                <input type="number" step="any" min="0" value={form.rod_weight_kg} onChange={(e) => setForm((f) => ({ ...f, rod_weight_kg: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Cutting Wastage (KG)</span>
                                <input type="number" step="any" min="0" value={form.wastage_kg} onChange={(e) => setForm((f) => ({ ...f, wastage_kg: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                        </>
                    )}

                    <label className="space-y-1">
                        <span className="font-semibold">Total Processed Qty *</span>
                        <input
                            type="number"
                            step="any"
                            min="1"
                            required
                            value={form.processed_qty}
                            onChange={(e) => {
                                const tot = e.target.value;
                                const rej = Number(form.rejected_qty || 0);
                                const acc = Math.max(0, Number(tot || 0) - rej);
                                setForm((f) => ({ ...f, processed_qty: tot, accepted_qty: tot ? String(acc) : "" }));
                            }}
                            className="h-9 w-full rounded-md border px-2 font-bold"
                        />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Accepted Qty *</span>
                        <input type="number" step="any" min="0" required value={form.accepted_qty} onChange={(e) => setForm((f) => ({ ...f, accepted_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2 text-emerald-700 font-bold" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Rejected Qty</span>
                        <input type="number" step="any" min="0" value={form.rejected_qty} onChange={(e) => setForm((f) => ({ ...f, rejected_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2 text-rose-700 font-bold" />
                    </label>
                    {Number(form.rejected_qty || 0) > 0 && (
                        <label className="space-y-1">
                            <span className="font-semibold text-rose-700">Rejection Reason *</span>
                            <select required value={form.rejection_reason} onChange={(e) => setForm((f) => ({ ...f, rejection_reason: e.target.value }))} className="h-9 w-full rounded-md border border-rose-300 px-2 bg-white">
                                <option value="">-- Select Reason --</option>
                                {(settings.rejection_reasons || []).map((r) => <option key={r} value={r}>{r}</option>)}
                            </select>
                        </label>
                    )}

                    <label className="space-y-1">
                        <span className="font-semibold">Operator</span>
                        <input
                            type="text"
                            value={form.operator_name}
                            onChange={(e) => setForm((f) => ({ ...f, operator_name: e.target.value }))}
                            placeholder="Enter operator name"
                            className="h-9 w-full rounded-md border px-2"
                        />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Shift Incharge</span>
                        <input
                            type="text"
                            value={form.incharge_name}
                            onChange={(e) => setForm((f) => ({ ...f, incharge_name: e.target.value }))}
                            placeholder="Enter shift incharge name"
                            className="h-9 w-full rounded-md border px-2"
                        />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Remarks</span>
                        <input value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                </div>

                {selectedSize && (
                    <div className="rounded-lg bg-slate-50 border p-3 text-xs text-slate-700 flex flex-wrap gap-4">
                        <span><strong>Rod Dia:</strong> {selectedSize.required_rod_diameter || "—"}</span>
                        <span><strong>Cutting Length:</strong> {selectedSize.cutting_length || "—"}</span>
                        {stage === "drilling" && <span><strong>Drilling Specs:</strong> {selectedSize.drilling_specs || "—"}</span>}
                        {stage === "cnc" && <span><strong>CNC Specs:</strong> {selectedSize.cnc_specs || "—"}</span>}
                        {stage === "punching" && <span><strong>Punching Specs:</strong> {selectedSize.punching_specs || "—"}</span>}
                    </div>
                )}

                <div className="flex justify-end">
                    <Button type="submit" disabled={createMut.isPending}>
                        <Plus className="mr-1.5 h-4 w-4" />
                        {createMut.isPending ? "Saving..." : "Save Production Entry"}
                    </Button>
                </div>
            </form>

            {/* Entries Table */}
            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900">
                    {currentStageMeta.label} — Production Entries
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                            <tr>
                                <th className="px-3 py-2.5 text-left">Entry No</th>
                                <th className="px-3 py-2.5 text-left">Date / Shift</th>
                                <th className="px-3 py-2.5 text-left">Machine</th>
                                <th className="px-3 py-2.5 text-left">Size</th>
                                <th className="px-3 py-2.5 text-right">Processed</th>
                                <th className="px-3 py-2.5 text-right">Accepted</th>
                                <th className="px-3 py-2.5 text-right">Rejected</th>
                                <th className="px-3 py-2.5 text-left">Operator</th>
                                <th className="px-3 py-2.5 text-center">Status / Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {entries.length ? entries.map((e) => (
                                <tr key={e.id} className="hover:bg-slate-50">
                                    <td className="px-3 py-2.5 font-bold">{e.entry_number}</td>
                                    <td className="px-3 py-2.5">{e.production_date} / {e.shift_name}</td>
                                    <td className="px-3 py-2.5">{e.machine_name}</td>
                                    <td className="px-3 py-2.5 font-semibold">{e.coupler_size}</td>
                                    <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{e.processed_qty}</td>
                                    <td className="px-3 py-2.5 text-right text-emerald-700 font-bold tabular-nums">{e.accepted_qty}</td>
                                    <td className="px-3 py-2.5 text-right text-rose-700 font-bold tabular-nums">{e.rejected_qty}</td>
                                    <td className="px-3 py-2.5">{e.operator_name || "—"}</td>
                                    <td className="px-3 py-2.5 text-center">
                                        <div className="flex items-center justify-center gap-1">
                                            {e.is_locked ? (
                                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                                    <Lock className="h-3 w-3" /> Locked
                                                </span>
                                            ) : perms.can_approve_entries ? (
                                                <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => approveMut.mutate(e.id)}>
                                                    <CheckCircle2 className="mr-1 h-3 w-3" /> Approve
                                                </Button>
                                            ) : (
                                                <span className="text-[11px] text-slate-500">Saved</span>
                                            )}
                                            {perms.can_correct_entries && (
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-6 px-1.5"
                                                    onClick={() => {
                                                        setCorrectModal(e);
                                                        setCorrForm({
                                                            processed_qty: String(e.processed_qty),
                                                            accepted_qty: String(e.accepted_qty),
                                                            rejected_qty: String(e.rejected_qty),
                                                            wastage_kg: String(e.wastage_kg || 0),
                                                            reason: "",
                                                        });
                                                    }}
                                                >
                                                    <Edit3 className="h-3 w-3" />
                                                </Button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            )) : (
                                <tr><td colSpan={9} className="p-8 text-center text-slate-400">No entries recorded for this stage yet.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Authorized Correction Dialog */}
            <Dialog open={!!correctModal} onOpenChange={(o) => !o && setCorrectModal(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader><DialogTitle>Authorized Entry Correction ({correctModal?.entry_number})</DialogTitle></DialogHeader>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <label className="space-y-1">
                            <span className="font-semibold">Processed Qty</span>
                            <input type="number" value={corrForm.processed_qty} onChange={(e) => setCorrForm((c) => ({ ...c, processed_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Accepted Qty</span>
                            <input type="number" value={corrForm.accepted_qty} onChange={(e) => setCorrForm((c) => ({ ...c, accepted_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Rejected Qty</span>
                            <input type="number" value={corrForm.rejected_qty} onChange={(e) => setCorrForm((c) => ({ ...c, rejected_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Wastage (KG)</span>
                            <input type="number" value={corrForm.wastage_kg} onChange={(e) => setCorrForm((c) => ({ ...c, wastage_kg: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="col-span-2 space-y-1">
                            <span className="font-semibold text-rose-700">Correction Reason (Audit Log) *</span>
                            <input value={corrForm.reason} onChange={(e) => setCorrForm((c) => ({ ...c, reason: e.target.value }))} placeholder="Mandatory audit reason" className="h-9 w-full rounded-md border px-2" />
                        </label>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setCorrectModal(null)}>Cancel</Button>
                        <Button
                            disabled={correctMut.isPending}
                            onClick={() => correctMut.mutate({
                                id: correctModal.id,
                                body: {
                                    processed_qty: Number(corrForm.processed_qty),
                                    accepted_qty: Number(corrForm.accepted_qty),
                                    rejected_qty: Number(corrForm.rejected_qty || 0),
                                    wastage_kg: Number(corrForm.wastage_kg || 0),
                                    reason: corrForm.reason,
                                },
                            })}
                        >
                            Apply & Recalculate Stock
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
                </>
            )}
        </div>
    );
}
