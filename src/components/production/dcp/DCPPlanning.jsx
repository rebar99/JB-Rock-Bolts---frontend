import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    createDCPRawMaterial,
    fetchDCPRawMaterials,
    fetchDCPSettings,
    fetchDCPStageStock,
    saveDCPSettings,
    updateDCPRawMaterial,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Layers, PackagePlus, Pencil, Settings } from "lucide-react";
import { toast } from "sonner";

const todayISO = () => new Date().toISOString().slice(0, 10);

const EMPTY_RM = {
    material_name: "",
    material_type: "",
    material_grade: "",
    material_diameter: "",
    material_length: "6 mtr",
    material_thickness: "",
    received_qty_nos: "",
    total_weight_kg: "",
    supplier_name: "",
    received_date: todayISO(),
    batch_number: "",
    remarks: "",
};

export default function DCPPlanning() {
    const qc = useQueryClient();
    const [tab, setTab] = useState("raw");
    const [open, setOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [form, setForm] = useState(EMPTY_RM);
    const [cfg, setCfg] = useState({ first_oven_temp: "200", first_oven_duration: "30 min", second_oven_temp: "220", second_oven_duration: "45 min" });

    const { data: rawMaterials = [] } = useQuery({ queryKey: ["dcp-raw"], queryFn: fetchDCPRawMaterials });
    const { data: stageStock = [] } = useQuery({ queryKey: ["dcp-stage-stock"], queryFn: () => fetchDCPStageStock() });
    const { data: settingsData } = useQuery({ queryKey: ["dcp-settings"], queryFn: fetchDCPSettings });

    useEffect(() => {
        if (settingsData) setCfg((prev) => ({ ...prev, ...settingsData }));
    }, [settingsData]);

    const saveRmMut = useMutation({
        mutationFn: (payload) => (editingId ? updateDCPRawMaterial(editingId, payload) : createDCPRawMaterial(payload)),
        onSuccess: () => {
            toast.success(editingId ? "Raw material batch updated." : "Raw material batch saved.");
            qc.invalidateQueries({ queryKey: ["dcp-raw"] });
            qc.invalidateQueries({ queryKey: ["dcp-dashboard"] });
            setOpen(false);
            setEditingId(null);
            setForm(EMPTY_RM);
        },
        onError: (e) => toast.error(e.message),
    });

    const saveCfgMut = useMutation({
        mutationFn: () => saveDCPSettings(cfg),
        onSuccess: () => toast.success("Oven temperature & duration settings saved."),
        onError: (e) => toast.error(e.message),
    });

    const openEdit = (r) => {
        setEditingId(r.id);
        setForm({
            material_name: r.material_name || "",
            material_type: r.material_type || "",
            material_grade: r.material_grade || "",
            material_diameter: r.material_diameter || "",
            material_length: r.material_length || "",
            material_thickness: r.material_thickness || "",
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
                    <button type="button" onClick={() => setTab("raw")} className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${tab === "raw" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`}>
                        Raw Material Management (KG & NOS)
                    </button>
                    <button type="button" onClick={() => setTab("stock")} className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${tab === "stock" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`}>
                        Stage Pending Stock
                    </button>
                    <button type="button" onClick={() => setTab("settings")} className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${tab === "settings" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`}>
                        Oven & Admin Settings
                    </button>
                </div>

                {tab === "raw" && (
                    <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => { setEditingId(null); setForm({ ...EMPTY_RM, received_date: todayISO() }); setOpen(true); }}>
                            <PackagePlus className="mr-1.5 h-4 w-4" /> Add Raw Material Batch
                        </Button>
                    </div>
                )}
            </div>

            {tab === "raw" && (
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900 flex items-center gap-2">
                        <Layers className="h-4 w-4 text-amber-600" /> Raw Material Batches (NOS & KG)
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr>
                                    <th className="px-3 py-2.5 text-left">Batch No</th>
                                    <th className="px-3 py-2.5 text-left">Material & Grade</th>
                                    <th className="px-3 py-2.5 text-center">Dia / Length</th>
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
                                            <p className="text-[11px] text-slate-500">{r.material_type || "—"} {r.material_grade ? `• ${r.material_grade}` : ""}</p>
                                        </td>
                                        <td className="px-3 py-2.5 text-center">{r.material_diameter} / {r.material_length}</td>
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
            )}

            {tab === "stock" && (
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900 flex items-center gap-2">
                        <Layers className="h-4 w-4 text-amber-600" /> Stage-Wise Pending & Finished Goods Stock
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr>
                                    <th className="px-3 py-2.5 text-left">Product Size</th>
                                    <th className="px-3 py-2.5 text-left">Batch Number</th>
                                    <th className="px-3 py-2.5 text-left">Stage</th>
                                    <th className="px-3 py-2.5 text-right">Received</th>
                                    <th className="px-3 py-2.5 text-right">Processed</th>
                                    <th className="px-3 py-2.5 text-right">Accepted</th>
                                    <th className="px-3 py-2.5 text-right">Rejected</th>
                                    <th className="px-3 py-2.5 text-right">Pending / Stock</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {stageStock.length ? stageStock.map((s) => (
                                    <tr key={s.id} className="hover:bg-slate-50">
                                        <td className="px-3 py-2.5 font-semibold">{s.product_size}</td>
                                        <td className="px-3 py-2.5 font-mono">{s.batch_number || "—"}</td>
                                        <td className="px-3 py-2.5 capitalize">{s.stage.replace(/_/g, " ")}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">{s.received_qty}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">{s.processed_qty}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">{s.accepted_qty}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-rose-700">{s.rejected_qty}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums font-bold text-amber-700">{s.pending_qty}</td>
                                    </tr>
                                )) : (
                                    <tr><td colSpan={8} className="p-8 text-center text-slate-400">No stage stock yet.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {tab === "settings" && (
                <div className="rounded-xl border bg-white p-5 shadow-sm max-w-2xl space-y-4">
                    <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                        <Settings className="h-4 w-4 text-amber-600" /> Admin Oven Temperature & Duration Settings
                    </div>
                    <div className="grid grid-cols-2 gap-4 text-xs">
                        <label className="space-y-1"><span className="font-semibold">First Oven Default Temp (°C)</span><input value={cfg.first_oven_temp || ""} onChange={(e) => setCfg((c) => ({ ...c, first_oven_temp: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">First Oven Heating Duration</span><input value={cfg.first_oven_duration || ""} onChange={(e) => setCfg((c) => ({ ...c, first_oven_duration: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">Second Oven Default Temp (°C)</span><input value={cfg.second_oven_temp || ""} onChange={(e) => setCfg((c) => ({ ...c, second_oven_temp: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">Second Oven Curing Duration</span><input value={cfg.second_oven_duration || ""} onChange={(e) => setCfg((c) => ({ ...c, second_oven_duration: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                    </div>
                    <Button size="sm" disabled={saveCfgMut.isPending} onClick={() => saveCfgMut.mutate()}>Save Admin Settings</Button>
                </div>
            )}

            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-w-xl">
                    <DialogHeader><DialogTitle>{editingId ? "Edit Raw Material Batch" : "Add Raw Material Batch (KG & NOS)"}</DialogTitle></DialogHeader>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <label className="space-y-1"><span className="font-semibold">Material Name *</span><input value={form.material_name} onChange={(e) => setForm((f) => ({ ...f, material_name: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">Material Type</span><input value={form.material_type} onChange={(e) => setForm((f) => ({ ...f, material_type: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">Material Grade</span><input value={form.material_grade} onChange={(e) => setForm((f) => ({ ...f, material_grade: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">Material Diameter *</span><input value={form.material_diameter} onChange={(e) => setForm((f) => ({ ...f, material_diameter: e.target.value }))} placeholder="e.g. 32 mm" className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">Material Length *</span><input value={form.material_length} onChange={(e) => setForm((f) => ({ ...f, material_length: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">Thickness (if applicable)</span><input value={form.material_thickness} onChange={(e) => setForm((f) => ({ ...f, material_thickness: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">Received Qty (NOS) *</span><input type="number" value={form.received_qty_nos} onChange={(e) => setForm((f) => ({ ...f, received_qty_nos: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">Total Weight (KG) *</span><input type="number" value={form.total_weight_kg} onChange={(e) => setForm((f) => ({ ...f, total_weight_kg: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">Supplier Name</span><input value={form.supplier_name} onChange={(e) => setForm((f) => ({ ...f, supplier_name: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">Received Date *</span><input type="date" value={form.received_date} onChange={(e) => setForm((f) => ({ ...f, received_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        <label className="space-y-1"><span className="font-semibold">Batch Number *</span><input value={form.batch_number} disabled={!!editingId} onChange={(e) => setForm((f) => ({ ...f, batch_number: e.target.value }))} className="h-9 w-full rounded-md border px-2 disabled:bg-slate-100" /></label>
                        <label className="space-y-1"><span className="font-semibold">Remarks</span><input value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                        <Button disabled={saveRmMut.isPending} onClick={() => saveRmMut.mutate({ ...form, received_qty_nos: Number(form.received_qty_nos || 0), total_weight_kg: Number(form.total_weight_kg || 0) })}>
                            {editingId ? "Save Changes" : "Save Batch"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
