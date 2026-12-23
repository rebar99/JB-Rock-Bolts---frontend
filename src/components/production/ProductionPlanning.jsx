import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    createProdPlan,
    createProdRawMaterialBatch,
    deleteProdRawMaterialBatch,
    fetchProdCustomerOrders,
    fetchProdMachines,
    fetchProdPlans,
    fetchProdRawMaterials,
    fetchProdShifts,
    fetchProdSizes,
    fetchProdStoreRawMaterials,
    updateProdPlanStatus,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Plus, Layers, PackagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import ProductionSettings from "./ProductionSettings";

const todayISO = () => new Date().toISOString().slice(0, 10);

export default function ProductionPlanning() {
    const qc = useQueryClient();
    const { user, applicationRole } = useAuth();
    const isSuperAdmin = Boolean(user?.is_super_admin);
    const canManageSizes = Boolean(isSuperAdmin || applicationRole?.("production") === "admin" || user?.role === "admin");
    const [tab, setTab] = useState("raw");
    const [planOpen, setPlanOpen] = useState(false);
    const [batchOpen, setBatchOpen] = useState(false);
    const [manageSizesOpen, setManageSizesOpen] = useState(false);

    const [planForm, setPlanForm] = useState({
        production_type: "customer_order",
        po_id: "",
        po_line_item_id: "",
        customer_name: "",
        po_number: "",
        product_name: "Rebar Coupler",
        product_size_id: "",
        target_quantity: "",
        delivery_date: "",
        start_date: todayISO(),
        priority: "Normal",
        remarks: "",
    });

    const [batchForm, setBatchForm] = useState({
        store_group: "",
        store_item_id: "",
        material_name: "TMT / Alloy Steel Rod",
        material_grade: "Fe500D / EN8",
        rod_diameter: "",
        rod_length: "6 mtr",
        batch_number: "",
        received_date: todayISO(),
        total_rods_nos: "",
        total_weight_kg: "",
        remarks: "",
    });

    const { data: plans = [] } = useQuery({ queryKey: ["prod-plans"], queryFn: () => fetchProdPlans() });
    const { data: sizes = [] } = useQuery({ queryKey: ["prod-sizes", true], queryFn: () => fetchProdSizes(true) });
    const { data: customerOrders = [] } = useQuery({ queryKey: ["prod-customer-orders"], queryFn: fetchProdCustomerOrders });
    const { data: rawData = { batches: [], issues: [] } } = useQuery({ queryKey: ["prod-raw-materials"], queryFn: fetchProdRawMaterials });
    const { data: storeItems = [] } = useQuery({ queryKey: ["prod-store-raw"], queryFn: fetchProdStoreRawMaterials });

    const createPlanMut = useMutation({
        mutationFn: createProdPlan,
        onSuccess: () => {
            toast.success("Production plan created.");
            qc.invalidateQueries({ queryKey: ["prod-plans"] });
            setPlanOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });

    const statusMut = useMutation({
        mutationFn: ({ id, status }) => updateProdPlanStatus(id, status),
        onSuccess: () => {
            toast.success("Plan status updated.");
            qc.invalidateQueries({ queryKey: ["prod-plans"] });
        },
        onError: (e) => toast.error(e.message),
    });

    const createBatchMut = useMutation({
        mutationFn: createProdRawMaterialBatch,
        onSuccess: () => {
            toast.success("Raw material batch added.");
            qc.invalidateQueries({ queryKey: ["prod-raw-materials"] });
            setBatchOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });

    const deleteBatchMut = useMutation({
        mutationFn: deleteProdRawMaterialBatch,
        onSuccess: (res) => {
            toast.success(res?.message || "Raw material batch deleted.");
            qc.invalidateQueries({ queryKey: ["prod-raw-materials"] });
            qc.invalidateQueries({ queryKey: ["prod-dashboard"] });
        },
        onError: (e) => toast.error(e.message),
    });

    const handleSelectCustomerOrder = (idxStr) => {
        if (idxStr === "") return;
        const ord = customerOrders[Number(idxStr)];
        if (!ord) return;
        const matchedSize = sizes.find((s) => ord.product_name?.toLowerCase().includes(s.coupler_size.toLowerCase()));
        setPlanForm((prev) => ({
            ...prev,
            po_id: String(ord.po_id),
            po_line_item_id: ord.po_line_item_id ? String(ord.po_line_item_id) : "",
            customer_name: ord.customer_name,
            po_number: ord.po_number,
            product_name: ord.product_name,
            target_quantity: String(ord.pending_quantity || ord.quantity || ""),
            delivery_date: ord.delivery_date || "",
            product_size_id: matchedSize ? String(matchedSize.id) : prev.product_size_id,
        }));
    };

    return (
        <div className="space-y-5">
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
                        onClick={() => setTab("plans")}
                        className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${tab === "plans" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`}
                    >
                        Production Plans
                    </button>
                    {isSuperAdmin && (
                        <button
                            type="button"
                            onClick={() => setTab("general")}
                            className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${tab === "general" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`}
                        >
                            Categories, Reasons & Rules
                        </button>
                    )}
                </div>

                <div className="flex gap-2">
                    {tab === "plans" && (
                        <Button size="sm" onClick={() => setPlanOpen(true)}>
                            <Plus className="mr-1.5 h-4 w-4" /> New Production Plan
                        </Button>
                    )}
                    {tab === "raw" && (
                        <Button size="sm" variant="outline" onClick={() => setBatchOpen(true)}>
                            <PackagePlus className="mr-1.5 h-4 w-4" /> Add Raw Material Batch
                        </Button>
                    )}
                </div>
            </div>

            {tab === "general" && isSuperAdmin ? (
                <ProductionSettings forcedTab="general" hideTabs />
            ) : tab === "plans" ? (
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr>
                                    <th className="px-3 py-3 text-left">Plan No</th>
                                    <th className="px-3 py-3 text-left">Production Type</th>
                                    <th className="px-3 py-3 text-left">Customer / PO</th>
                                    <th className="px-3 py-3 text-left">Product & Size</th>
                                    <th className="px-3 py-3 text-right">Target Qty</th>
                                    <th className="px-3 py-3 text-right">Packed Qty</th>
                                    <th className="px-3 py-3 text-right">Pending Qty</th>
                                    <th className="px-3 py-3 text-center">Priority</th>
                                    <th className="px-3 py-3 text-center">Status</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {plans.length ? plans.map((p) => (
                                    <tr key={p.id} className="hover:bg-slate-50">
                                        <td className="px-3 py-2.5 font-bold text-slate-900">{p.plan_number}</td>
                                        <td className="px-3 py-2.5">
                                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                p.production_type === "customer_order" ? "bg-indigo-100 text-indigo-800" : "bg-cyan-100 text-cyan-800"
                                            }`}>
                                                {p.production_type === "customer_order" ? "Customer Order" : "Stock Production"}
                                            </span>
                                        </td>
                                        <td className="px-3 py-2.5">
                                            {p.production_type === "customer_order" ? (
                                                <div>
                                                    <p className="font-semibold text-slate-800">{p.customer_name}</p>
                                                    <p className="text-[11px] text-slate-500">PO: {p.po_number}</p>
                                                </div>
                                            ) : "Internal Stock"}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <p className="font-semibold">{p.product_name}</p>
                                            <p className="text-[11px] text-slate-500">Size: {p.coupler_size}</p>
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{p.target_quantity}</td>
                                        <td className="px-3 py-2.5 text-right text-emerald-700 font-semibold tabular-nums">{p.packed_quantity}</td>
                                        <td className="px-3 py-2.5 text-right text-amber-700 font-bold tabular-nums">{p.pending_quantity}</td>
                                        <td className="px-3 py-2.5 text-center">{p.priority}</td>
                                        <td className="px-3 py-2.5 text-center">
                                            <select
                                                value={p.status}
                                                onChange={(e) => statusMut.mutate({ id: p.id, status: e.target.value })}
                                                className="h-7 rounded border px-1.5 text-[11px] font-semibold bg-white"
                                            >
                                                {["Planned", "In Progress", "Completed", "On Hold", "Cancelled"].map((st) => (
                                                    <option key={st} value={st}>{st}</option>
                                                ))}
                                            </select>
                                        </td>
                                    </tr>
                                )) : (
                                    <tr><td colSpan={9} className="p-8 text-center text-slate-400">No production plans created yet.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : (
                <div className="space-y-4">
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
                                        <th className="px-3 py-2.5 text-right">Consumed (Nos / KG)</th>
                                        <th className="px-3 py-2.5 text-right">Wastage (KG)</th>
                                        <th className="px-3 py-2.5 text-right">Available (Nos / KG)</th>
                                        <th className="px-3 py-2.5 text-center">Status</th>
                                        <th className="px-3 py-2.5 text-center">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {rawData.batches?.length ? rawData.batches.map((b) => (
                                        <tr key={b.id} className="hover:bg-slate-50">
                                            <td className="px-3 py-2.5 font-bold">{b.batch_number}</td>
                                            <td className="px-3 py-2.5">
                                                <p className="font-semibold">{b.material_name}</p>
                                                <p className="text-[11px] text-slate-500">{b.material_grade}</p>
                                            </td>
                                            <td className="px-3 py-2.5 text-center">{b.rod_diameter} / {b.rod_length}</td>
                                            <td className="px-3 py-2.5 text-right tabular-nums">{b.total_rods_nos} Nos / {b.total_weight_kg} KG</td>
                                            <td className="px-3 py-2.5 text-right tabular-nums text-amber-700 font-medium">{b.issued_rods_nos} Nos / {b.issued_weight_kg} KG</td>
                                            <td className="px-3 py-2.5 text-right tabular-nums text-blue-700">{b.consumed_rods_nos} Nos / {b.consumed_weight_kg} KG</td>
                                            <td className="px-3 py-2.5 text-right tabular-nums text-rose-700">{b.wastage_kg} KG</td>
                                            <td className="px-3 py-2.5 text-right tabular-nums font-bold text-emerald-700">{b.available_rods_nos} Nos / {b.available_weight_kg} KG</td>
                                            <td className="px-3 py-2.5 text-center">{b.status === "Exhausted" ? "Complete" : b.status}</td>
                                            <td className="px-3 py-2.5 text-center">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                                    title="Delete Raw Material Batch"
                                                    disabled={deleteBatchMut.isPending}
                                                    onClick={() => {
                                                        if (window.confirm(`Delete raw material batch "${b.batch_number}" (${b.material_name})?`)) {
                                                            deleteBatchMut.mutate(b.id);
                                                        }
                                                    }}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </td>
                                        </tr>
                                    )) : (
                                        <tr><td colSpan={10} className="p-8 text-center text-slate-400">No raw material batches added yet.</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* Create Production Plan Dialog */}
            <Dialog open={planOpen} onOpenChange={setPlanOpen}>
                <DialogContent className="max-w-xl">
                    <DialogHeader><DialogTitle>Create Production Plan</DialogTitle></DialogHeader>
                    <div className="grid gap-3 text-xs">
                        <div className="grid grid-cols-2 gap-2">
                            {["customer_order", "stock"].map((t) => (
                                <button
                                    key={t}
                                    type="button"
                                    onClick={() => setPlanForm((p) => ({ ...p, production_type: t }))}
                                    className={`rounded-lg border py-2 font-bold ${planForm.production_type === t ? "bg-slate-900 text-white" : "bg-slate-50"}`}
                                >
                                    {t === "customer_order" ? "Customer Order Based" : "Stock Based Production"}
                                </button>
                            ))}
                        </div>

                        {planForm.production_type === "customer_order" && (
                            <label className="space-y-1">
                                <span className="font-semibold">Select Customer Order (from Marketing POs)</span>
                                <select
                                    onChange={(e) => handleSelectCustomerOrder(e.target.value)}
                                    className="h-9 w-full rounded-md border px-2 bg-white"
                                >
                                    <option value="">-- Select Customer PO --</option>
                                    {customerOrders.map((o, i) => (
                                        <option key={`${o.po_id}-${o.po_line_item_id || i}`} value={i}>
                                            {o.po_number} | {o.customer_name} | {o.product_name} (Pending: {o.pending_quantity})
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                    <span className="font-semibold">Product Size *</span>
                                    {canManageSizes && (
                                        <button
                                            type="button"
                                            onClick={() => setManageSizesOpen(true)}
                                            className="inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
                                        >
                                            <Plus className="h-2.5 w-2.5" /> Manage
                                        </button>
                                    )}
                                </div>
                                <select
                                    value={planForm.product_size_id}
                                    onChange={(e) => setPlanForm((p) => ({ ...p, product_size_id: e.target.value }))}
                                    className="h-9 w-full rounded-md border px-2 bg-white"
                                >
                                    <option value="">-- Select Size --</option>
                                    {sizes.map((s) => <option key={s.id} value={s.id}>{s.coupler_size} ({s.product_name})</option>)}
                                </select>
                            </div>
                            <label className="space-y-1">
                                <span className="font-semibold">Target Quantity (Nos) *</span>
                                <input
                                    type="number"
                                    value={planForm.target_quantity}
                                    onChange={(e) => setPlanForm((p) => ({ ...p, target_quantity: e.target.value }))}
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1">
                                <span className="font-semibold">{planForm.production_type === "customer_order" ? "Required Delivery Date" : "Start Date"}</span>
                                <input
                                    type="date"
                                    value={planForm.production_type === "customer_order" ? planForm.delivery_date : planForm.start_date}
                                    onChange={(e) => setPlanForm((p) => ({
                                        ...p,
                                        ...(planForm.production_type === "customer_order" ? { delivery_date: e.target.value } : { start_date: e.target.value }),
                                    }))}
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Priority</span>
                                <select
                                    value={planForm.priority}
                                    onChange={(e) => setPlanForm((p) => ({ ...p, priority: e.target.value }))}
                                    className="h-9 w-full rounded-md border px-2 bg-white"
                                >
                                    {["Low", "Normal", "High", "Urgent"].map((pr) => <option key={pr} value={pr}>{pr}</option>)}
                                </select>
                            </label>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setPlanOpen(false)}>Cancel</Button>
                        <Button
                            disabled={createPlanMut.isPending}
                            onClick={() => createPlanMut.mutate({
                                ...planForm,
                                po_id: planForm.po_id ? Number(planForm.po_id) : null,
                                po_line_item_id: planForm.po_line_item_id ? Number(planForm.po_line_item_id) : null,
                                product_size_id: Number(planForm.product_size_id),
                                target_quantity: Number(planForm.target_quantity),
                                delivery_date: planForm.delivery_date || null,
                                start_date: planForm.start_date || null,
                            })}
                        >
                            Save Plan
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Add Raw Material Batch Dialog */}
            <Dialog open={batchOpen} onOpenChange={setBatchOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader><DialogTitle>Add Raw Material Batch (KG & NOS)</DialogTitle></DialogHeader>
                    <div className="grid gap-3 text-xs">
                        <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1">
                                <span className="font-semibold">Store Group (Optional)</span>
                                <select
                                    value={batchForm.store_group}
                                    onChange={(e) => {
                                        setBatchForm((b) => ({
                                            ...b,
                                            store_group: e.target.value,
                                            store_item_id: "",
                                        }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 bg-white"
                                >
                                    <option value="">-- Select Store Group --</option>
                                    {Array.from(new Set(storeItems.map((it) => it.name).filter(Boolean)))
                                        .sort((a, b) => a.localeCompare(b))
                                        .map((grp) => (
                                            <option key={grp} value={grp}>{grp}</option>
                                        ))}
                                </select>
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Store Item</span>
                                <select
                                    value={batchForm.store_item_id}
                                    disabled={!batchForm.store_group}
                                    onChange={(e) => {
                                        const st = storeItems.find((x) => String(x.id) === e.target.value);
                                        setBatchForm((b) => ({
                                            ...b,
                                            store_item_id: e.target.value,
                                            material_name: st ? st.stock_item : b.material_name,
                                        }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 bg-white disabled:bg-slate-100 disabled:text-slate-400"
                                >
                                    <option value="">
                                        {batchForm.store_group ? "-- Select Item --" : "-- Select Group First --"}
                                    </option>
                                    {storeItems
                                        .filter((it) => it.name === batchForm.store_group)
                                        .map((it) => (
                                            <option key={it.id} value={it.id}>
                                                {it.stock_item} (Avail: {it.quantity} {it.uom})
                                            </option>
                                        ))}
                                </select>
                            </label>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1">
                                <span className="font-semibold">Material Name *</span>
                                <input
                                    value={batchForm.material_name}
                                    onChange={(e) => setBatchForm((b) => ({ ...b, material_name: e.target.value }))}
                                    placeholder="e.g. TMT / Alloy Steel Rod"
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Material Grade</span>
                                <input
                                    value={batchForm.material_grade}
                                    onChange={(e) => setBatchForm((b) => ({ ...b, material_grade: e.target.value }))}
                                    placeholder="e.g. Fe500D / EN8"
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Rod Diameter *</span>
                                <input
                                    value={batchForm.rod_diameter}
                                    onChange={(e) => setBatchForm((b) => ({ ...b, rod_diameter: e.target.value }))}
                                    placeholder="e.g. 32 mm"
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Rod Length *</span>
                                <input
                                    value={batchForm.rod_length}
                                    onChange={(e) => setBatchForm((b) => ({ ...b, rod_length: e.target.value }))}
                                    placeholder="6 mtr"
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Batch Number *</span>
                                <input
                                    value={batchForm.batch_number}
                                    onChange={(e) => setBatchForm((b) => ({ ...b, batch_number: e.target.value }))}
                                    placeholder="e.g. B-101"
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Received Date *</span>
                                <input
                                    type="date"
                                    value={batchForm.received_date}
                                    onChange={(e) => setBatchForm((b) => ({ ...b, received_date: e.target.value }))}
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Received Qty (NOS) *</span>
                                <input
                                    type="number"
                                    value={batchForm.total_rods_nos}
                                    onChange={(e) => setBatchForm((b) => ({ ...b, total_rods_nos: e.target.value }))}
                                    placeholder="0"
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Total Weight (KG) *</span>
                                <input
                                    type="number"
                                    step="0.01"
                                    value={batchForm.total_weight_kg}
                                    onChange={(e) => setBatchForm((b) => ({ ...b, total_weight_kg: e.target.value }))}
                                    placeholder="0"
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>
                            <label className="col-span-2 space-y-1">
                                <span className="font-semibold">Remarks</span>
                                <input
                                    value={batchForm.remarks}
                                    onChange={(e) => setBatchForm((b) => ({ ...b, remarks: e.target.value }))}
                                    placeholder="Optional remarks..."
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setBatchOpen(false)}>Cancel</Button>
                        <Button
                            disabled={createBatchMut.isPending}
                            onClick={() => createBatchMut.mutate({
                                ...batchForm,
                                store_item_id: batchForm.store_item_id ? Number(batchForm.store_item_id) : null,
                                material_grade: batchForm.material_grade || null,
                                total_rods_nos: Number(batchForm.total_rods_nos),
                                total_weight_kg: Number(batchForm.total_weight_kg || 0),
                            })}
                        >
                            Save Batch
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Manage Product Sizes Dialog */}
            <Dialog open={manageSizesOpen} onOpenChange={setManageSizesOpen}>
                <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Manage Product Sizes &amp; Specs</DialogTitle>
                    </DialogHeader>
                    <ProductionSettings forcedTab="sizes" hideTabs />
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setManageSizesOpen(false)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
