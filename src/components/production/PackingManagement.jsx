import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    createProdPacking,
    fetchProdPacking,
    fetchProdPlans,
    fetchProdSettings,
    fetchProdSizes,
    fetchProdStageStock,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { PackageCheck } from "lucide-react";
import { toast } from "sonner";

const todayISO = () => new Date().toISOString().slice(0, 10);

export default function PackingManagement() {
    const qc = useQueryClient();
    const [form, setForm] = useState({
        packing_date: todayISO(),
        plan_id: "",
        production_type: "stock",
        product_name: "Rebar Coupler",
        product_size_id: "",
        packed_qty: "",
        rejected_qty: "0",
        box_quantity: "0",
        pieces_per_box: "0",
        packing_type: "Corrugated Box",
        employee_name: "",
        batch_number: "",
        remarks: "",
    });

    const { data: sizes = [] } = useQuery({ queryKey: ["prod-sizes", true], queryFn: () => fetchProdSizes(true) });
    const { data: plans = [] } = useQuery({ queryKey: ["prod-plans"], queryFn: () => fetchProdPlans() });
    const { data: stageStock = [] } = useQuery({ queryKey: ["prod-stage-stock"], queryFn: fetchProdStageStock });
    const { data: settings = {} } = useQuery({ queryKey: ["prod-settings"], queryFn: fetchProdSettings });
    const { data: packings = [] } = useQuery({ queryKey: ["prod-packing"], queryFn: fetchProdPacking });

    const packingPendingQty = useMemo(() => {
        if (!form.product_size_id) return null;
        const row = stageStock.find((r) => String(r.product_size_id) === String(form.product_size_id) && r.stage === "packing_pending");
        return row ? Number(row.pending_qty || 0) : 0;
    }, [form.product_size_id, stageStock]);

    const finishedGoodsRows = useMemo(
        () => stageStock.filter((r) => r.stage === "finished_goods"),
        [stageStock]
    );

    const mut = useMutation({
        mutationFn: createProdPacking,
        onSuccess: (res) => {
            toast.success(`Packing ${res.packing_number} completed & Finished Goods updated.`);
            qc.invalidateQueries({ queryKey: ["prod-packing"] });
            qc.invalidateQueries({ queryKey: ["prod-stage-stock"] });
            qc.invalidateQueries({ queryKey: ["prod-plans"] });
            setForm((f) => ({ ...f, packed_qty: "", rejected_qty: "0", box_quantity: "0", remarks: "" }));
        },
        onError: (e) => toast.error(e.message),
    });

    const handleSubmit = (e) => {
        e.preventDefault();
        mut.mutate({
            ...form,
            plan_id: form.plan_id ? Number(form.plan_id) : null,
            product_size_id: Number(form.product_size_id),
            packed_qty: Number(form.packed_qty),
            rejected_qty: Number(form.rejected_qty || 0),
            box_quantity: Number(form.box_quantity || 0),
            pieces_per_box: Number(form.pieces_per_box || 0),
            employee_name: form.employee_name || null,
        });
    };

    return (
        <div className="space-y-5">
            {/* Finished Goods Summary */}
            <div className="rounded-xl border bg-white p-4 shadow-sm">
                <h3 className="text-sm font-bold text-slate-900 mb-3">Finished Goods Stock (Size-Wise)</h3>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    {finishedGoodsRows.length ? finishedGoodsRows.map((fg) => (
                        <div key={fg.id} className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-center">
                            <p className="text-xs font-bold text-emerald-900">{fg.coupler_size}</p>
                            <p className="mt-1 text-lg font-extrabold text-emerald-950 tabular-nums">{fg.pending_qty} Nos</p>
                        </div>
                    )) : (
                        <p className="col-span-5 text-xs text-slate-400">No finished goods packed yet.</p>
                    )}
                </div>
            </div>

            <form onSubmit={handleSubmit} className="rounded-xl border bg-white p-5 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                    <div>
                        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <PackageCheck className="h-4 w-4 text-emerald-600" /> Final Packing Entry
                        </h3>
                        <p className="text-xs text-slate-500">Completing packing updates Finished Goods stock and Production Plan progress.</p>
                    </div>
                    {packingPendingQty !== null && (
                        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                            Available Packing Pending Qty: {packingPendingQty} Nos
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                    <label className="space-y-1">
                        <span className="font-semibold">Packing Date *</span>
                        <input type="date" required value={form.packing_date} onChange={(e) => setForm((f) => ({ ...f, packing_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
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
                                    product_name: pl ? pl.product_name : f.product_name,
                                }));
                            }}
                            className="h-9 w-full rounded-md border px-2 bg-white"
                        >
                            <option value="">-- Direct / Stock --</option>
                            {plans.filter((p) => p.status !== "Cancelled").map((p) => (
                                <option key={p.id} value={p.id}>{p.plan_number} | {p.coupler_size} ({p.production_type === "customer_order" ? p.po_number : "Stock"})</option>
                            ))}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Product Size *</span>
                        <select required value={form.product_size_id} onChange={(e) => setForm((f) => ({ ...f, product_size_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                            <option value="">-- Select Size --</option>
                            {sizes.map((s) => <option key={s.id} value={s.id}>{s.coupler_size}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Production Type</span>
                        <select value={form.production_type} onChange={(e) => setForm((f) => ({ ...f, production_type: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                            <option value="stock">Stock Production</option>
                            <option value="customer_order">Customer Order</option>
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold flex items-center justify-between gap-1">
                            <span>Actual Packed Qty *</span>
                            {packingPendingQty !== null && (
                                <span className="text-[11px] font-bold text-amber-700">
                                    (Total Avail: {packingPendingQty} Nos)
                                </span>
                            )}
                        </span>
                        <input type="number" required min="1" value={form.packed_qty} onChange={(e) => setForm((f) => ({ ...f, packed_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2 font-bold text-emerald-700" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Rejected Qty</span>
                        <input type="number" min="0" value={form.rejected_qty} onChange={(e) => setForm((f) => ({ ...f, rejected_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Box Quantity</span>
                        <input type="number" min="0" value={form.box_quantity} onChange={(e) => setForm((f) => ({ ...f, box_quantity: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Pieces Per Box</span>
                        <input type="number" min="0" value={form.pieces_per_box} onChange={(e) => setForm((f) => ({ ...f, pieces_per_box: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Packing Type</span>
                        <select value={form.packing_type} onChange={(e) => setForm((f) => ({ ...f, packing_type: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                            {(settings.packing_types || ["Corrugated Box", "Gunny Bag"]).map((pt) => <option key={pt} value={pt}>{pt}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Packing Employee</span>
                        <input
                            type="text"
                            value={form.employee_name}
                            onChange={(e) => setForm((f) => ({ ...f, employee_name: e.target.value }))}
                            placeholder="Enter packing employee name"
                            className="h-9 w-full rounded-md border px-2"
                        />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Batch Number</span>
                        <input value={form.batch_number} onChange={(e) => setForm((f) => ({ ...f, batch_number: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Remarks</span>
                        <input value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                </div>

                <div className="flex justify-end">
                    <Button type="submit" disabled={mut.isPending}>Complete Packing</Button>
                </div>
            </form>

            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900">Packing History</div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                            <tr>
                                <th className="px-3 py-2.5 text-left">Packing No</th>
                                <th className="px-3 py-2.5 text-left">Date</th>
                                <th className="px-3 py-2.5 text-left">Type / Customer</th>
                                <th className="px-3 py-2.5 text-left">Size</th>
                                <th className="px-3 py-2.5 text-right">Packed Qty</th>
                                <th className="px-3 py-2.5 text-center">Boxes (Pcs/Box)</th>
                                <th className="px-3 py-2.5 text-left">Packing Type</th>
                                <th className="px-3 py-2.5 text-left">Employee</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {packings.length ? packings.map((p) => (
                                <tr key={p.id} className="hover:bg-slate-50">
                                    <td className="px-3 py-2.5 font-bold">{p.packing_number}</td>
                                    <td className="px-3 py-2.5">{p.packing_date}</td>
                                    <td className="px-3 py-2.5">{p.production_type === "customer_order" ? `${p.customer_name} (${p.po_number})` : "Stock Production"}</td>
                                    <td className="px-3 py-2.5 font-semibold">{p.coupler_size}</td>
                                    <td className="px-3 py-2.5 text-right text-emerald-700 font-bold">{p.packed_qty}</td>
                                    <td className="px-3 py-2.5 text-center">{p.box_quantity} ({p.pieces_per_box})</td>
                                    <td className="px-3 py-2.5">{p.packing_type}</td>
                                    <td className="px-3 py-2.5">{p.employee_name || "—"}</td>
                                </tr>
                            )) : (
                                <tr><td colSpan={8} className="p-8 text-center text-slate-400">No packing records yet.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
