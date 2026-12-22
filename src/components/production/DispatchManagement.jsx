import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createProdDispatch, fetchProdDispatches, fetchProdStageStock } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Truck } from "lucide-react";
import { toast } from "sonner";

const todayISO = () => new Date().toISOString().slice(0, 10);

export default function DispatchManagement() {
    const qc = useQueryClient();
    const [form, setForm] = useState({
        dispatch_date: todayISO(),
        customer_name: "",
        customer_po_number: "",
        product_name: "Rebar Coupler",
        product_size_id: "",
        dispatch_qty: "",
        vehicle_number: "",
        transporter_name: "",
        challan_number: "",
        remarks: "",
    });

    const { data: stageStock = [] } = useQuery({ queryKey: ["prod-stage-stock"], queryFn: fetchProdStageStock });
    const { data: dispatches = [] } = useQuery({ queryKey: ["prod-dispatches"], queryFn: fetchProdDispatches });

    const fgStock = stageStock.filter((s) => s.stage === "finished_goods" && Number(s.pending_qty || 0) > 0);

    const saveMut = useMutation({
        mutationFn: createProdDispatch,
        onSuccess: () => {
            toast.success("Material dispatched & Finished Goods stock updated.");
            qc.invalidateQueries({ queryKey: ["prod-dispatches"] });
            qc.invalidateQueries({ queryKey: ["prod-fg-summary"] });
            qc.invalidateQueries({ queryKey: ["prod-stage-stock"] });
            qc.invalidateQueries({ queryKey: ["prod-dashboard"] });
            setForm((f) => ({
                ...f,
                customer_name: "",
                customer_po_number: "",
                product_size_id: "",
                dispatch_qty: "",
                vehicle_number: "",
                transporter_name: "",
                challan_number: "",
                remarks: "",
            }));
        },
        onError: (e) => toast.error(e.message),
    });

    const handleSubmit = (e) => {
        e.preventDefault();
        saveMut.mutate({
            ...form,
            product_size_id: Number(form.product_size_id),
            dispatch_qty: Number(form.dispatch_qty || 0),
        });
    };

    return (
        <div className="space-y-5">
            {/* Finished Goods Stock Summary */}
            <div className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Ready for Dispatch Stock (Finished Goods — Size-Wise)</h3>
                {fgStock.length ? (
                    <div className="flex flex-wrap gap-3">
                        {fgStock.map((s) => (
                            <div key={s.id} className="rounded-lg border border-emerald-200 bg-emerald-50 px-5 py-3 text-center">
                                <p className="text-xs font-semibold text-emerald-700">{s.coupler_size}</p>
                                <p className="text-lg font-bold text-slate-900 tabular-nums">{s.pending_qty} Nos</p>
                            </div>
                        ))}
                    </div>
                ) : (
                    <p className="text-xs text-slate-400">No packed finished goods available for dispatch yet.</p>
                )}
            </div>

            {/* Dispatch Form */}
            <form onSubmit={handleSubmit} className="rounded-xl border bg-white p-5 shadow-sm space-y-4">
                <div className="border-b pb-3">
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <Truck className="h-4 w-4 text-emerald-600" /> Final Dispatch Entry
                    </h3>
                    <p className="text-xs text-slate-500">Only packed Finished Goods stock can be dispatched. Dispatch reduces Finished Goods automatically.</p>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                    <label className="space-y-1">
                        <span className="font-semibold">Dispatch Date *</span>
                        <input type="date" required value={form.dispatch_date} onChange={(e) => setForm((f) => ({ ...f, dispatch_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Customer Name *</span>
                        <input required value={form.customer_name} onChange={(e) => setForm((f) => ({ ...f, customer_name: e.target.value }))} placeholder="Enter customer name" className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Customer PO Number</span>
                        <input value={form.customer_po_number} onChange={(e) => setForm((f) => ({ ...f, customer_po_number: e.target.value }))} placeholder="Optional PO No" className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Finished Goods Size *</span>
                        <select required value={form.product_size_id} onChange={(e) => setForm((f) => ({ ...f, product_size_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                            <option value="">-- Select Ready Stock --</option>
                            {fgStock.map((s) => (
                                <option key={s.id} value={s.product_size_id}>
                                    {s.coupler_size} (Avail: {s.pending_qty} Nos)
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Dispatch Qty (Nos) *</span>
                        <input type="number" required min="1" value={form.dispatch_qty} onChange={(e) => setForm((f) => ({ ...f, dispatch_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Vehicle Number</span>
                        <input value={form.vehicle_number} onChange={(e) => setForm((f) => ({ ...f, vehicle_number: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Transporter Name</span>
                        <input value={form.transporter_name} onChange={(e) => setForm((f) => ({ ...f, transporter_name: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Challan Number</span>
                        <input value={form.challan_number} onChange={(e) => setForm((f) => ({ ...f, challan_number: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                    <label className="col-span-2 sm:col-span-4 space-y-1">
                        <span className="font-semibold">Dispatch Remarks</span>
                        <input value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                    </label>
                </div>

                <div className="flex justify-end">
                    <Button type="submit" size="sm" disabled={saveMut.isPending}>
                        {saveMut.isPending ? "Dispatching…" : "Dispatch Material"}
                    </Button>
                </div>
            </form>

            {/* Dispatch History */}
            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900">Dispatch History</div>
                <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                            <tr>
                                <th className="px-3 py-2.5 text-left">Date</th>
                                <th className="px-3 py-2.5 text-left">Customer / PO</th>
                                <th className="px-3 py-2.5 text-left">Size</th>
                                <th className="px-3 py-2.5 text-right">Dispatched Qty</th>
                                <th className="px-3 py-2.5 text-right">Remaining Stock</th>
                                <th className="px-3 py-2.5 text-left">Vehicle / Transporter</th>
                                <th className="px-3 py-2.5 text-left">Challan</th>
                                <th className="px-3 py-2.5 text-left">By</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {dispatches.length ? dispatches.map((r) => (
                                <tr key={r.id} className="hover:bg-slate-50">
                                    <td className="px-3 py-2.5 whitespace-nowrap">{r.dispatch_date}</td>
                                    <td className="px-3 py-2.5">
                                        <p className="font-semibold">{r.customer_name}</p>
                                        <p className="text-[11px] text-slate-500">{r.customer_po_number || "—"}</p>
                                    </td>
                                    <td className="px-3 py-2.5 font-semibold">{r.coupler_size}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700 font-bold">{r.dispatch_qty}</td>
                                    <td className="px-3 py-2.5 text-right tabular-nums">{r.pending_qty}</td>
                                    <td className="px-3 py-2.5">{r.vehicle_number || "—"} / {r.transporter_name || "—"}</td>
                                    <td className="px-3 py-2.5">{r.challan_number || "—"}</td>
                                    <td className="px-3 py-2.5 text-slate-500">{r.created_by || "—"}</td>
                                </tr>
                            )) : (
                                <tr><td colSpan={8} className="p-8 text-center text-slate-400">No dispatches recorded yet.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
