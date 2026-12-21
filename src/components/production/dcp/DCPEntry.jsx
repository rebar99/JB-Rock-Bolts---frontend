import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    createDCPDispatch,
    createDCPEntry,
    fetchDCPDispatches,
    fetchDCPEntries,
    fetchDCPHREmployees,
    fetchDCPMachines,
    fetchDCPRawMaterials,
    fetchDCPSettings,
    fetchDCPShifts,
    fetchDCPStageStock,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

const todayISO = () => new Date().toISOString().slice(0, 10);

const STAGES = [
    { key: "cutting", label: "Cutting", next: "Chemical Washing" },
    { key: "chemical_washing", label: "Chemical Washing", next: "Zinc Coating" },
    { key: "zinc_coating", label: "Zinc Coating", next: "First Oven" },
    { key: "first_oven", label: "First Oven", next: "Green Epoxy" },
    { key: "green_epoxy", label: "Green Epoxy", next: "Second Oven" },
    { key: "second_oven", label: "Second Oven", next: "Pipe Filling" },
    { key: "pipe_filling", label: "Pipe Filling", next: "Cement Grouting" },
    { key: "cement_grouting", label: "Cement Grouting", next: "Final Packing" },
    { key: "packing", label: "Final Packing", next: "Finished Goods" },
    { key: "dispatch", label: "Final Dispatch", next: "Customer" },
];

const EXTRA_FIELDS = {
    cutting: [
        { k: "required_cutting_length", label: "Required Cutting Length" },
        { k: "raw_material_issued_nos", label: "Raw Material Issued (Nos)", type: "number" },
        { k: "raw_material_issued_kg", label: "Raw Material Issued (KG)", type: "number" },
    ],
    chemical_washing: [
        { k: "chemical_type", label: "Chemical Type" },
        { k: "chemical_batch_no", label: "Chemical Batch No" },
        { k: "washing_duration", label: "Washing Duration" },
    ],
    zinc_coating: [
        { k: "coating_thickness", label: "Coating Thickness / Spec" },
    ],
    first_oven: [
        { k: "temperature", label: "Temperature (°C)" },
        { k: "duration", label: "Heating Duration" },
        { k: "start_time", label: "Start Time", type: "time" },
        { k: "end_time", label: "End Time", type: "time" },
    ],
    green_epoxy: [
        { k: "epoxy_type", label: "Epoxy Type" },
        { k: "epoxy_batch_no", label: "Epoxy Batch No" },
        { k: "colour", label: "Colour" },
    ],
    second_oven: [
        { k: "temperature", label: "Temperature (°C)" },
        { k: "duration", label: "Curing Duration" },
        { k: "start_time", label: "Start Time", type: "time" },
        { k: "end_time", label: "End Time", type: "time" },
    ],
    pipe_filling: [
        { k: "corrugated_pipe_size", label: "Corrugated Pipe Size" },
        { k: "pipe_length", label: "Pipe Length" },
        { k: "corrugated_pipe_qty", label: "Corrugated Pipe Qty", type: "number" },
    ],
    cement_grouting: [
        { k: "corrugated_pipe_size", label: "Corrugated Pipe Size" },
        { k: "cement_type", label: "Cement Type" },
        { k: "water_consumption", label: "Water Consumption" },
        { k: "grouting_batch_no", label: "Grouting Batch No" },
    ],
    packing: [
        { k: "box_bundle_qty", label: "Box / Bundle Qty", type: "number" },
        { k: "pieces_per_box", label: "Pieces Per Box / Bundle", type: "number" },
        { k: "packing_type", label: "Packing Type" },
    ],
};

export default function DCPEntry() {
    const qc = useQueryClient();
    const [stage, setStage] = useState("cutting");
    const [form, setForm] = useState({
        production_date: todayISO(),
        shift_id: "",
        machine_id: "",
        raw_material_id: "",
        stock_key: "",
        product_size: "",
        batch_number: "",
        processed_qty: "",
        accepted_qty: "",
        rejected_qty: "0",
        wastage_kg: "0",
        chemical_consumption: "0",
        zinc_consumption_kg: "0",
        epoxy_consumption_kg: "0",
        cement_consumption_kg: "0",
        operator_id: "",
        incharge_id: "",
        remarks: "",
        extra: {},
    });

    const { data: shifts = [] } = useQuery({ queryKey: ["dcp-shifts"], queryFn: fetchDCPShifts });
    const { data: machines = [] } = useQuery({ queryKey: ["dcp-machines"], queryFn: () => fetchDCPMachines({ active_only: true }) });
    const { data: hrEmps = [] } = useQuery({ queryKey: ["dcp-hr-emps"], queryFn: fetchDCPHREmployees });
    const { data: rawMaterials = [] } = useQuery({ queryKey: ["dcp-raw"], queryFn: fetchDCPRawMaterials });
    const { data: stageStock = [] } = useQuery({ queryKey: ["dcp-stage-stock"], queryFn: () => fetchDCPStageStock() });
    const { data: entries = [] } = useQuery({ queryKey: ["dcp-entries", stage], queryFn: () => fetchDCPEntries({ stage }), enabled: stage !== "dispatch" });
    const { data: dispatches = [] } = useQuery({ queryKey: ["dcp-dispatches"], queryFn: fetchDCPDispatches, enabled: stage === "dispatch" });
    const { data: settings = {} } = useQuery({ queryKey: ["dcp-settings"], queryFn: fetchDCPSettings });

    const [dispForm, setDispForm] = useState({
        dispatch_date: todayISO(),
        customer_name: "",
        customer_po_number: "",
        product_name: "DCP Anchor",
        stock_key: "",
        dispatch_qty: "",
        vehicle_number: "",
        transporter_name: "",
        challan_number: "",
        remarks: "",
    });

    const dispMut = useMutation({
        mutationFn: createDCPDispatch,
        onSuccess: () => {
            toast.success("Material dispatched & Finished Goods stock updated.");
            ["dcp-dispatches", "dcp-stage-stock", "dcp-dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
            setDispForm((f) => ({
                ...f,
                customer_name: "",
                customer_po_number: "",
                stock_key: "",
                dispatch_qty: "",
                vehicle_number: "",
                transporter_name: "",
                challan_number: "",
                remarks: "",
            }));
        },
        onError: (e) => toast.error(e.message),
    });

    const readyStock = stageStock.filter((s) => s.stage === "finished_goods" && Number(s.pending_qty || 0) > 0);

    useEffect(() => {
        if (stage === "first_oven") {
            setForm((f) => ({ ...f, extra: { ...f.extra, temperature: f.extra.temperature || settings.first_oven_temp || "200", duration: f.extra.duration || settings.first_oven_duration || "30 min" } }));
        } else if (stage === "second_oven") {
            setForm((f) => ({ ...f, extra: { ...f.extra, temperature: f.extra.temperature || settings.second_oven_temp || "220", duration: f.extra.duration || settings.second_oven_duration || "45 min" } }));
        }
    }, [stage, settings]);

    const saveMut = useMutation({
        mutationFn: createDCPEntry,
        onSuccess: (res) => {
            toast.success(`Saved & accepted qty transferred to ${(res?.next_stage || "").replace(/_/g, " ")}.`);
            ["dcp-raw", "dcp-stage-stock", "dcp-entries", "dcp-dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
            setForm((f) => ({ ...f, stock_key: "", processed_qty: "", accepted_qty: "", rejected_qty: "0", remarks: "" }));
        },
        onError: (e) => toast.error(e.message),
    });

    const stageMeta = STAGES.find((s) => s.key === stage);
    const stageMachines = machines.filter((m) => m.category === stage);
    const pendingOptions = stageStock.filter((s) => s.stage === stage && s.pending_qty > 0);
    const extraFields = EXTRA_FIELDS[stage] || [];

    const handleSave = () => {
        let product_size = form.product_size;
        let batch_number = form.batch_number;
        if (stage === "cutting") {
            const rm = rawMaterials.find((r) => String(r.id) === String(form.raw_material_id));
            if (rm) {
                product_size = product_size || `${rm.material_diameter}`;
                batch_number = batch_number || rm.batch_number;
            }
        } else {
            const [sz = "", bn = ""] = (form.stock_key || "").split("|||");
            product_size = sz;
            batch_number = bn;
        }
        saveMut.mutate({
            stage,
            production_date: form.production_date,
            shift_id: Number(form.shift_id),
            machine_id: form.machine_id ? Number(form.machine_id) : null,
            raw_material_id: form.raw_material_id ? Number(form.raw_material_id) : null,
            product_size,
            batch_number,
            processed_qty: Number(form.processed_qty || 0),
            accepted_qty: Number(form.accepted_qty || 0),
            rejected_qty: Number(form.rejected_qty || 0),
            wastage_kg: Number(form.wastage_kg || 0),
            chemical_consumption: Number(form.chemical_consumption || 0),
            zinc_consumption_kg: Number(form.zinc_consumption_kg || 0),
            epoxy_consumption_kg: Number(form.epoxy_consumption_kg || 0),
            cement_consumption_kg: Number(form.cement_consumption_kg || 0),
            extra: form.extra || {},
            operator_id: form.operator_id ? Number(form.operator_id) : null,
            incharge_id: form.incharge_id ? Number(form.incharge_id) : null,
            remarks: form.remarks || null,
        });
    };

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap gap-1.5 rounded-xl border bg-slate-100 p-1.5">
                {STAGES.map((s) => (
                    <button
                        key={s.key}
                        type="button"
                        onClick={() => { setStage(s.key); setForm((f) => ({ ...f, machine_id: "", stock_key: "", extra: {} })); }}
                        className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                            stage === s.key ? "bg-slate-900 text-white shadow-sm" : "text-slate-700 hover:bg-slate-200"
                        }`}
                    >
                        {s.label}
                    </button>
                ))}
            </div>

            {stage === "dispatch" ? (
                <div className="space-y-4">
                    <div className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
                        <h3 className="text-sm font-bold text-slate-900">Final Dispatch Entry <span className="text-xs font-normal text-slate-500">(Only packed Finished Goods stock)</span></h3>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                            <label className="space-y-1"><span className="font-semibold">Dispatch Date *</span><input type="date" value={dispForm.dispatch_date} onChange={(e) => setDispForm((f) => ({ ...f, dispatch_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Customer Name *</span><input value={dispForm.customer_name} onChange={(e) => setDispForm((f) => ({ ...f, customer_name: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Customer PO Number</span><input value={dispForm.customer_po_number} onChange={(e) => setDispForm((f) => ({ ...f, customer_po_number: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Finished Stock (Size / Batch) *</span><select value={dispForm.stock_key} onChange={(e) => setDispForm((f) => ({ ...f, stock_key: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Ready Stock --</option>{readyStock.map((s) => <option key={s.id} value={`${s.product_size}|||${s.batch_number}`}>{s.product_size} | {s.batch_number || "—"} (Ready: {s.pending_qty})</option>)}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Dispatch Qty *</span><input type="number" value={dispForm.dispatch_qty} onChange={(e) => setDispForm((f) => ({ ...f, dispatch_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Vehicle Number</span><input value={dispForm.vehicle_number} onChange={(e) => setDispForm((f) => ({ ...f, vehicle_number: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Transporter Name</span><input value={dispForm.transporter_name} onChange={(e) => setDispForm((f) => ({ ...f, transporter_name: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Challan Number</span><input value={dispForm.challan_number} onChange={(e) => setDispForm((f) => ({ ...f, challan_number: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="col-span-2 sm:col-span-4 space-y-1"><span className="font-semibold">Dispatch Remarks</span><input value={dispForm.remarks} onChange={(e) => setDispForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        </div>
                        <div className="flex justify-end">
                            <Button size="sm" disabled={dispMut.isPending} onClick={() => {
                                const [product_size = "", batch_number = ""] = (dispForm.stock_key || "").split("|||");
                                dispMut.mutate({
                                    dispatch_date: dispForm.dispatch_date,
                                    customer_name: dispForm.customer_name,
                                    customer_po_number: dispForm.customer_po_number || null,
                                    product_name: dispForm.product_name || "DCP Anchor",
                                    product_size,
                                    batch_number,
                                    dispatch_qty: Number(dispForm.dispatch_qty || 0),
                                    vehicle_number: dispForm.vehicle_number || null,
                                    transporter_name: dispForm.transporter_name || null,
                                    challan_number: dispForm.challan_number || null,
                                    remarks: dispForm.remarks || null,
                                });
                            }}>Dispatch Material</Button>
                        </div>
                    </div>

                    <div className="rounded-xl border bg-white shadow-sm overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Customer / PO</th><th className="px-3 py-2 text-left">Size / Batch</th><th className="px-3 py-2 text-right">Dispatched</th><th className="px-3 py-2 text-right">Remaining</th><th className="px-3 py-2 text-left">Vehicle / Transporter</th><th className="px-3 py-2 text-left">Challan</th><th className="px-3 py-2 text-left">By</th></tr>
                            </thead>
                            <tbody className="divide-y">
                                {dispatches.length ? dispatches.map((r) => (
                                    <tr key={r.id}><td className="px-3 py-2">{r.dispatch_date}</td><td className="px-3 py-2"><p className="font-semibold">{r.customer_name}</p><p className="text-[11px] text-slate-500">{r.customer_po_number || "—"}</p></td><td className="px-3 py-2">{r.product_size} / {r.batch_number || "—"}</td><td className="px-3 py-2 text-right tabular-nums text-emerald-700 font-bold">{r.dispatch_qty}</td><td className="px-3 py-2 text-right tabular-nums">{r.pending_qty}</td><td className="px-3 py-2">{r.vehicle_number || "—"} / {r.transporter_name || "—"}</td><td className="px-3 py-2">{r.challan_number || "—"}</td><td className="px-3 py-2 text-slate-500">{r.created_by || "—"}</td></tr>
                                )) : <tr><td colSpan={8} className="p-6 text-center text-slate-400">No dispatches recorded yet.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : (
            <>
            <div className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                    {stageMeta?.label} Entry <span className="text-xs font-normal text-slate-500">(Accepted → {stageMeta?.next})</span>
                </h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                    <label className="space-y-1"><span className="font-semibold">Date *</span><input type="date" value={form.production_date} onChange={(e) => setForm((f) => ({ ...f, production_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                    <label className="space-y-1"><span className="font-semibold">Shift *</span><select value={form.shift_id} onChange={(e) => setForm((f) => ({ ...f, shift_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Shift --</option>{shifts.map((s) => <option key={s.id} value={s.id}>{s.shift_name}</option>)}</select></label>
                    <label className="space-y-1"><span className="font-semibold">Machine / Line</span><select value={form.machine_id} onChange={(e) => setForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Machine --</option>{stageMachines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.machine_name}</option>)}</select></label>

                    {stage === "cutting" ? (
                        <label className="space-y-1"><span className="font-semibold">Raw Material Batch *</span><select value={form.raw_material_id} onChange={(e) => setForm((f) => ({ ...f, raw_material_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Batch --</option>{rawMaterials.filter((r) => r.available_qty_nos > 0).map((r) => <option key={r.id} value={r.id}>{r.batch_number} ({r.material_diameter}) — Avail: {r.available_qty_nos} Nos</option>)}</select></label>
                    ) : (
                        <label className="space-y-1"><span className="font-semibold">Pending Stock (Size / Batch) *</span><select value={form.stock_key} onChange={(e) => setForm((f) => ({ ...f, stock_key: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Pending --</option>{pendingOptions.map((s) => <option key={s.id} value={`${s.product_size}|||${s.batch_number}`}>{s.product_size} | {s.batch_number} (Pending: {s.pending_qty})</option>)}</select></label>
                    )}

                    <label className="space-y-1"><span className="font-semibold">{stage === "packing" ? "Packed Qty *" : "Processed Qty *"}</span><input type="number" value={form.processed_qty} onChange={(e) => setForm((f) => ({ ...f, processed_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                    <label className="space-y-1"><span className="font-semibold">Accepted Qty *</span><input type="number" value={form.accepted_qty} onChange={(e) => setForm((f) => ({ ...f, accepted_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                    <label className="space-y-1"><span className="font-semibold">Rejected Qty</span><input type="number" value={form.rejected_qty} onChange={(e) => setForm((f) => ({ ...f, rejected_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>

                    {stage === "cutting" && <label className="space-y-1"><span className="font-semibold">Wastage (KG)</span><input type="number" value={form.wastage_kg} onChange={(e) => setForm((f) => ({ ...f, wastage_kg: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>}
                    {stage === "chemical_washing" && <label className="space-y-1"><span className="font-semibold">Chemical Consumption</span><input type="number" value={form.chemical_consumption} onChange={(e) => setForm((f) => ({ ...f, chemical_consumption: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>}
                    {stage === "zinc_coating" && <label className="space-y-1"><span className="font-semibold">Zinc Consumption (KG)</span><input type="number" value={form.zinc_consumption_kg} onChange={(e) => setForm((f) => ({ ...f, zinc_consumption_kg: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>}
                    {stage === "green_epoxy" && <label className="space-y-1"><span className="font-semibold">Epoxy Consumption (KG)</span><input type="number" value={form.epoxy_consumption_kg} onChange={(e) => setForm((f) => ({ ...f, epoxy_consumption_kg: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>}
                    {stage === "cement_grouting" && <label className="space-y-1"><span className="font-semibold">Cement Consumption (KG)</span><input type="number" value={form.cement_consumption_kg} onChange={(e) => setForm((f) => ({ ...f, cement_consumption_kg: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>}

                    {extraFields.map((ef) => (
                        <label key={ef.k} className="space-y-1">
                            <span className="font-semibold">{ef.label}</span>
                            <input
                                type={ef.type || "text"}
                                value={form.extra[ef.k] || ""}
                                onChange={(e) => setForm((f) => ({ ...f, extra: { ...f.extra, [ef.k]: e.target.value } }))}
                                className="h-9 w-full rounded-md border px-2"
                            />
                        </label>
                    ))}

                    <label className="space-y-1"><span className="font-semibold">Operator</span><select value={form.operator_id} onChange={(e) => setForm((f) => ({ ...f, operator_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Optional --</option>{hrEmps.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
                    <label className="space-y-1"><span className="font-semibold">Shift Incharge</span><select value={form.incharge_id} onChange={(e) => setForm((f) => ({ ...f, incharge_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Optional --</option>{hrEmps.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
                    <label className="col-span-2 space-y-1"><span className="font-semibold">Remarks</span><input value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                </div>
                <div className="flex justify-end">
                    <Button size="sm" disabled={saveMut.isPending} onClick={handleSave}>Save {stageMeta?.label}</Button>
                </div>
            </div>

            <div className="rounded-xl border bg-white shadow-sm overflow-x-auto">
                <table className="w-full text-xs">
                    <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                        <tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Shift</th><th className="px-3 py-2 text-left">Machine</th><th className="px-3 py-2 text-left">Size / Batch</th><th className="px-3 py-2 text-right">Processed</th><th className="px-3 py-2 text-right">Accepted</th><th className="px-3 py-2 text-right">Rejected</th><th className="px-3 py-2 text-left">Operator</th><th className="px-3 py-2 text-left">By</th></tr>
                    </thead>
                    <tbody className="divide-y">
                        {entries.length ? entries.map((r) => (
                            <tr key={r.id}><td className="px-3 py-2">{r.production_date}</td><td className="px-3 py-2">{r.shift_name}</td><td className="px-3 py-2 font-semibold">{r.machine_name || "—"}</td><td className="px-3 py-2">{r.product_size} / {r.batch_number || "—"}</td><td className="px-3 py-2 text-right tabular-nums">{r.processed_qty}</td><td className="px-3 py-2 text-right tabular-nums text-emerald-700 font-bold">{r.accepted_qty}</td><td className="px-3 py-2 text-right tabular-nums text-rose-700">{r.rejected_qty}</td><td className="px-3 py-2">{r.operator_name || "—"}</td><td className="px-3 py-2 text-slate-500">{r.created_by || "—"}</td></tr>
                        )) : <tr><td colSpan={9} className="p-6 text-center text-slate-400">No entries recorded for this stage yet.</td></tr>}
                    </tbody>
                </table>
            </div>
            </>
            )}
        </div>
    );
}
