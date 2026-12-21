import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createMPRawMaterial, fetchMPRawMaterials, fetchMPStageStock, updateMPRawMaterial } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Layers, PackagePlus, Pencil } from "lucide-react";
import { toast } from "sonner";

const todayISO = () => new Date().toISOString().slice(0, 10);

const EMPTY_FORM = {
    material_name: "",
    pipe_type: "",
    pipe_diameter: "",
    pipe_thickness: "",
    pipe_length: "6 mtr",
    received_qty_nos: "",
    total_weight_kg: "",
    supplier_name: "",
    received_date: todayISO(),
    batch_number: "",
    remarks: "",
};

const STAGE_LABELS = {
    threading: "Threading Pending",
    cnc: "CNC Pending",
    painting: "Painting Pending",
    ready_dispatch: "Ready for Dispatch",
};

export default function MicropilePlanning() {
    const qc = useQueryClient();
    const [tab, setTab] = useState("raw");
    const [open, setOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);

    const { data: rawMaterials = [] } = useQuery({ queryKey: ["mp-raw"], queryFn: fetchMPRawMaterials });
    const { data: stageStock = [] } = useQuery({ queryKey: ["mp-stage-stock"], queryFn: () => fetchMPStageStock() });

    const saveMut = useMutation({
        mutationFn: (payload) => (editingId ? updateMPRawMaterial(editingId, payload) : createMPRawMaterial(payload)),
        onSuccess: () => {
            toast.success(editingId ? "Raw material batch updated." : "Raw material pipe received saved.");
            qc.invalidateQueries({ queryKey: ["mp-raw"] });
            qc.invalidateQueries({ queryKey: ["mp-dashboard"] });
            setOpen(false);
            setEditingId(null);
            setForm(EMPTY_FORM);
        },
        onError: (e) => toast.error(e.message),
    });

    const openNew = () => {
        setEditingId(null);
        setForm({ ...EMPTY_FORM, received_date: todayISO() });
        setOpen(true);
    };

    const openEdit = (r) => {
        setEditingId(r.id);
        setForm({
            material_name: r.material_name || "",
            pipe_type: r.pipe_type || "",
            pipe_diameter: r.pipe_diameter || "",
            pipe_thickness: r.pipe_thickness || "",
            pipe_length: r.pipe_length || "",
            received_qty_nos: String(r.received_qty_nos ?? ""),
            total_weight_kg: String(r.total_weight_kg ?? ""),
            supplier_name: r.supplier_name || "",
            received_date: r.received_date || todayISO(),
            batch_number: r.batch_number || "",
            remarks: r.remarks || "",
        });
        setOpen(true);
    };

    return (
        <div className="space-y-5">
            {/* Same top pill tabs & action button pattern as Coupler */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-1.5 rounded-lg border bg-slate-100 p-1">
                    <button
                        type="button"
                        onClick={() => setTab("raw")}
                        className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${tab === "raw" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`}
                    >
                        Raw Material Management (KG & NOS)
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab("stock")}
                        className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${tab === "stock" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`}
                    >
                        Stage Pending Stock
                    </button>
                </div>

                {tab === "raw" && (
                    <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={openNew}>
                            <PackagePlus className="mr-1.5 h-4 w-4" /> Add Raw Material Batch
                        </Button>
                    </div>
                )}
            </div>

            {tab === "raw" ? (
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900 flex items-center gap-2">
                        <Layers className="h-4 w-4 text-amber-600" /> Raw Material Batches (NOS & KG)
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr>
                                    <th className="px-3 py-2.5 text-left">Batch No</th>
                                    <th className="px-3 py-2.5 text-left">Material & Type</th>
                                    <th className="px-3 py-2.5 text-center">Dia / Thk / Length</th>
                                    <th className="px-3 py-2.5 text-right">Total (Nos / KG)</th>
                                    <th className="px-3 py-2.5 text-right">Issued (Nos / KG)</th>
                                    <th className="px-3 py-2.5 text-right">Available (Nos / KG)</th>
                                    <th className="px-3 py-2.5 text-center">Status</th>
                                    <th className="px-3 py-2.5 text-center">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {rawMaterials.length ? rawMaterials.map((r) => (
                                    <tr key={r.id} className="hover:bg-slate-50">
                                        <td className="px-3 py-2.5 font-bold">{r.batch_number}</td>
                                        <td className="px-3 py-2.5">
                                            <p className="font-semibold">{r.material_name}</p>
                                            <p className="text-[11px] text-slate-500">{r.pipe_type || "—"} {r.supplier_name ? `• ${r.supplier_name}` : ""}</p>
                                        </td>
                                        <td className="px-3 py-2.5 text-center">{r.pipe_diameter} / {r.pipe_thickness || "—"} / {r.pipe_length}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">{r.received_qty_nos} Nos / {r.total_weight_kg} KG</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-amber-700 font-medium">{r.issued_qty_nos} Nos / {r.issued_weight_kg} KG</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums font-bold text-emerald-700">{r.available_qty_nos} Nos / {r.available_weight_kg} KG</td>
                                        <td className="px-3 py-2.5 text-center">{r.status === "Exhausted" ? "Complete" : r.status}</td>
                                        <td className="px-3 py-2.5 text-center">
                                            <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => openEdit(r)}>
                                                <Pencil className="mr-1 h-3 w-3" /> Edit
                                            </Button>
                                        </td>
                                    </tr>
                                )) : (
                                    <tr><td colSpan={8} className="p-8 text-center text-slate-400">No raw material batches added yet.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : (
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900 flex items-center gap-2">
                        <Layers className="h-4 w-4 text-amber-600" /> Stage-Wise Pending & Finished Stock
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr>
                                    <th className="px-3 py-2.5 text-left">Pipe Diameter</th>
                                    <th className="px-3 py-2.5 text-left">Length</th>
                                    <th className="px-3 py-2.5 text-left">Stage</th>
                                    <th className="px-3 py-2.5 text-right">Received</th>
                                    <th className="px-3 py-2.5 text-right">Processed</th>
                                    <th className="px-3 py-2.5 text-right">Accepted</th>
                                    <th className="px-3 py-2.5 text-right">Rejected</th>
                                    <th className="px-3 py-2.5 text-right">Dispatched</th>
                                    <th className="px-3 py-2.5 text-right">Pending / Ready</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {stageStock.length ? stageStock.map((s) => (
                                    <tr key={s.id} className="hover:bg-slate-50">
                                        <td className="px-3 py-2.5 font-semibold">{s.pipe_diameter}</td>
                                        <td className="px-3 py-2.5">{s.pipe_length || "—"}</td>
                                        <td className="px-3 py-2.5">{STAGE_LABELS[s.stage] || s.stage}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">{s.received_qty}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">{s.processed_qty}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">{s.accepted_qty}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-rose-700">{s.rejected_qty}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-blue-700">{s.dispatched_qty}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums font-bold text-amber-700">{s.pending_qty}</td>
                                    </tr>
                                )) : (
                                    <tr><td colSpan={9} className="p-8 text-center text-slate-400">No stage stock yet. Enter Pipe Cutting to start the workflow.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-w-xl">
                    <DialogHeader><DialogTitle>{editingId ? "Edit Raw Material Batch" : "Add Raw Material Batch (KG & NOS)"}</DialogTitle></DialogHeader>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <label className="space-y-1">
                            <span className="font-semibold">Material Name *</span>
                            <input value={form.material_name} onChange={(e) => setForm((f) => ({ ...f, material_name: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Pipe Type</span>
                            <input value={form.pipe_type} onChange={(e) => setForm((f) => ({ ...f, pipe_type: e.target.value }))} placeholder="e.g. Seamless / ERW" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Pipe Diameter *</span>
                            <input value={form.pipe_diameter} onChange={(e) => setForm((f) => ({ ...f, pipe_diameter: e.target.value }))} placeholder="e.g. 50 mm" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Pipe Thickness</span>
                            <input value={form.pipe_thickness} onChange={(e) => setForm((f) => ({ ...f, pipe_thickness: e.target.value }))} placeholder="e.g. 5 mm" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Pipe Length *</span>
                            <input value={form.pipe_length} onChange={(e) => setForm((f) => ({ ...f, pipe_length: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Batch Number *</span>
                            <input value={form.batch_number} onChange={(e) => setForm((f) => ({ ...f, batch_number: e.target.value }))} disabled={!!editingId} className="h-9 w-full rounded-md border px-2 disabled:bg-slate-100" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Received Qty (NOS) *</span>
                            <input type="number" value={form.received_qty_nos} onChange={(e) => setForm((f) => ({ ...f, received_qty_nos: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Total Weight (KG) *</span>
                            <input type="number" value={form.total_weight_kg} onChange={(e) => setForm((f) => ({ ...f, total_weight_kg: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Supplier Name</span>
                            <input value={form.supplier_name} onChange={(e) => setForm((f) => ({ ...f, supplier_name: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Received Date *</span>
                            <input type="date" value={form.received_date} onChange={(e) => setForm((f) => ({ ...f, received_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="col-span-2 space-y-1">
                            <span className="font-semibold">Remarks</span>
                            <input value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                        <Button
                            disabled={saveMut.isPending}
                            onClick={() => saveMut.mutate({
                                ...form,
                                received_qty_nos: Number(form.received_qty_nos || 0),
                                total_weight_kg: Number(form.total_weight_kg || 0),
                            })}
                        >
                            {editingId ? "Save Changes" : "Save Batch"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
