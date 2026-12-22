import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    addMPOpeningFG,
    createMPCNC,
    createMPCutting,
    createMPDispatch,
    createMPPainting,
    createMPThreading,
    deleteMPRawMaterialIssue,
    fetchMPCNC,
    fetchMPCutting,
    fetchMPDispatches,
    fetchMPFGSummary,
    fetchMPHREmployees,
    fetchMPMachines,
    fetchMPPainting,
    fetchMPRawMaterialIssues,
    fetchMPRawMaterials,
    fetchMPShifts,
    fetchMPStageStock,
    fetchMPThreading,
    issueMPRawMaterial,
    updateMPRawMaterialIssue,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { ArrowRightLeft, Cog, History, PackageCheck, Paintbrush, Pencil, Plus, Scissors, Trash2, Truck, Wrench } from "lucide-react";

const todayISO = () => new Date().toISOString().slice(0, 10);

const TABS = [
    { key: "cutting", label: "Pipe Cutting (Grinder)", Icon: Scissors },
    { key: "threading", label: "Threading", Icon: Wrench },
    { key: "cnc", label: "CNC Machine", Icon: Cog },
    { key: "painting", label: "Painting", Icon: Paintbrush },
    { key: "dispatch", label: "Final Dispatch", Icon: Truck },
];

export default function MicropileEntry() {
    const qc = useQueryClient();
    const [tab, setTab] = useState("cutting");

    const { data: shifts = [] } = useQuery({ queryKey: ["mp-shifts"], queryFn: fetchMPShifts });
    const { data: machines = [] } = useQuery({ queryKey: ["mp-machines"], queryFn: () => fetchMPMachines({ active_only: true }) });
    const { data: hrEmps = [] } = useQuery({ queryKey: ["mp-hr-emps"], queryFn: fetchMPHREmployees });
    const { data: rawMaterials = [] } = useQuery({ queryKey: ["mp-raw"], queryFn: fetchMPRawMaterials });
    const { data: stageStock = [] } = useQuery({ queryKey: ["mp-stage-stock"], queryFn: () => fetchMPStageStock() });

    const { data: cuttingRows = [] } = useQuery({ queryKey: ["mp-cutting"], queryFn: fetchMPCutting });
    const { data: threadingRows = [] } = useQuery({ queryKey: ["mp-threading"], queryFn: fetchMPThreading });
    const { data: cncRows = [] } = useQuery({ queryKey: ["mp-cnc"], queryFn: fetchMPCNC });
    const { data: paintingRows = [] } = useQuery({ queryKey: ["mp-painting"], queryFn: fetchMPPainting });
    const { data: dispatchRows = [] } = useQuery({ queryKey: ["mp-dispatches"], queryFn: fetchMPDispatches });
    const { data: fgSummary = [] } = useQuery({ queryKey: ["mp-fg-summary"], queryFn: fetchMPFGSummary });
    const { data: rawIssues = [] } = useQuery({ queryKey: ["mp-raw-issues"], queryFn: fetchMPRawMaterialIssues });

    const [openModal, setOpenModal] = useState(false);
    const [openForm, setOpenForm] = useState({ pipe_diameter: "", pipe_length: "6 mtr", quantity: "", remarks: "" });

    const [issueOpen, setIssueOpen] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [editingIssueId, setEditingIssueId] = useState(null);
    const [issueForm, setIssueForm] = useState({
        raw_material_id: "",
        machine_id: "",
        shift_id: "",
        issue_date: todayISO(),
        issued_qty_nos: "",
        issued_weight_kg: "",
        remarks: "",
    });

    const invalidateAll = () => {
        ["mp-raw", "mp-raw-issues", "mp-fg-summary", "mp-stage-stock", "mp-cutting", "mp-threading", "mp-cnc", "mp-painting", "mp-dispatches", "mp-dashboard"].forEach((k) =>
            qc.invalidateQueries({ queryKey: [k] })
        );
    };

    const openMut = useMutation({
        mutationFn: addMPOpeningFG,
        onSuccess: () => {
            toast.success("Micropile opening ready stock added.");
            invalidateAll();
            setOpenModal(false);
            setOpenForm({ pipe_diameter: "", pipe_length: "6 mtr", quantity: "", remarks: "" });
        },
        onError: (e) => toast.error(e.message),
    });

    const issueMut = useMutation({
        mutationFn: issueMPRawMaterial,
        onSuccess: () => {
            toast.success("Raw material issued to Pipe Cutting.");
            invalidateAll();
            setIssueOpen(false);
            setEditingIssueId(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const updateIssueMut = useMutation({
        mutationFn: ({ id, body }) => updateMPRawMaterialIssue(id, body),
        onSuccess: () => {
            toast.success("Issued raw material updated.");
            invalidateAll();
            setIssueOpen(false);
            setEditingIssueId(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const deleteIssueMut = useMutation({
        mutationFn: deleteMPRawMaterialIssue,
        onSuccess: (res) => {
            toast.success(res?.message || "Issued raw material deleted.");
            invalidateAll();
        },
        onError: (e) => toast.error(e.message),
    });

    const openNewIssue = () => {
        setEditingIssueId(null);
        setIssueForm({
            raw_material_id: "",
            machine_id: "",
            shift_id: "",
            issue_date: todayISO(),
            issued_qty_nos: "",
            issued_weight_kg: "",
            remarks: "",
        });
        setIssueOpen(true);
    };

    const openEditIssue = (iss) => {
        setEditingIssueId(iss.id);
        setIssueForm({
            raw_material_id: String(iss.raw_material_id || ""),
            machine_id: iss.machine_id ? String(iss.machine_id) : "",
            shift_id: iss.shift_id ? String(iss.shift_id) : "",
            issue_date: iss.issue_date || todayISO(),
            issued_qty_nos: String(iss.issued_qty_nos ?? ""),
            issued_weight_kg: String(iss.issued_weight_kg ?? ""),
            remarks: iss.remarks || "",
        });
        setHistoryOpen(false);
        setIssueOpen(true);
    };

    const [cutForm, setCutForm] = useState({
        production_date: todayISO(), shift_id: "", machine_id: "", raw_material_id: "",
        required_cutting_length: "", total_pipes_issued: "", total_weight_issued: "",
        total_pieces_cut: "", accepted_qty: "", rejected_qty: "0", wastage: "0",
        operator_id: "", incharge_id: "", remarks: "",
    });
    const [thrForm, setThrForm] = useState({
        production_date: todayISO(), shift_id: "", machine_id: "", stock_key: "",
        thread_size: "", thread_length: "", actual_threading_qty: "", accepted_qty: "", rejected_qty: "0",
        rejection_reason: "", operator_id: "", incharge_id: "", remarks: "",
    });
    const [cncForm, setCncForm] = useState({
        production_date: todayISO(), shift_id: "", machine_id: "", stock_key: "",
        actual_processed_qty: "", accepted_qty: "", rejected_qty: "0",
        rejection_reason: "", operator_id: "", incharge_id: "", remarks: "",
    });
    const [paintForm, setPaintForm] = useState({
        painting_date: todayISO(), shift_id: "", stock_key: "",
        paint_type: "", paint_colour: "", actual_painted_qty: "", accepted_qty: "", rejected_qty: "0",
        operator_id: "", remarks: "",
    });
    const [dispForm, setDispForm] = useState({
        dispatch_date: todayISO(), customer_name: "", customer_po_number: "",
        product_name: "Micropile", stock_key: "", dispatch_qty: "",
        vehicle_number: "", transporter_name: "", challan_number: "", remarks: "",
    });

    const cutMut = useMutation({
        mutationFn: createMPCutting,
        onSuccess: () => { toast.success("Cutting saved & accepted qty transferred to Threading."); invalidateAll(); },
        onError: (e) => toast.error(e.message),
    });
    const thrMut = useMutation({
        mutationFn: createMPThreading,
        onSuccess: () => { toast.success("Threading saved & accepted qty transferred to CNC."); invalidateAll(); },
        onError: (e) => toast.error(e.message),
    });
    const cncMut = useMutation({
        mutationFn: createMPCNC,
        onSuccess: () => { toast.success("CNC saved & accepted qty transferred to Painting."); invalidateAll(); },
        onError: (e) => toast.error(e.message),
    });
    const paintMut = useMutation({
        mutationFn: createMPPainting,
        onSuccess: () => { toast.success("Painting saved & accepted qty transferred to Ready for Dispatch."); invalidateAll(); },
        onError: (e) => toast.error(e.message),
    });
    const dispMut = useMutation({
        mutationFn: createMPDispatch,
        onSuccess: () => { toast.success("Dispatch saved & finished stock updated."); invalidateAll(); },
        onError: (e) => toast.error(e.message),
    });

    const cuttingMachines = machines.filter((m) => m.category === "cutting");
    const threadingMachines = machines.filter((m) => m.category === "threading");
    const cncMachines = machines.filter((m) => m.category === "cnc");

    const thrPending = stageStock.filter((s) => s.stage === "threading" && s.pending_qty > 0);
    const cncPending = stageStock.filter((s) => s.stage === "cnc" && s.pending_qty > 0);
    const paintPending = stageStock.filter((s) => s.stage === "painting" && s.pending_qty > 0);
    const readyStock = stageStock.filter((s) => s.stage === "ready_dispatch" && s.pending_qty > 0);

    const parseStockKey = (key) => {
        const [pipe_diameter = "", pipe_length = ""] = (key || "").split("|||");
        return { pipe_diameter, pipe_length };
    };

    const empOptions = hrEmps.map((e) => <option key={e.id} value={e.id}>{e.name}</option>);
    const shiftOptions = shifts.map((s) => <option key={s.id} value={s.id}>{s.shift_name}</option>);

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap gap-1.5 rounded-xl border bg-slate-100 p-1.5">
                {TABS.map(({ key, label }) => (
                    <button
                        key={key}
                        type="button"
                        onClick={() => setTab(key)}
                        className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                            tab === key ? "bg-slate-900 text-white shadow-sm" : "text-slate-700 hover:bg-slate-200"
                        }`}
                    >
                        {label}
                    </button>
                ))}
            </div>

            {tab === "cutting" && (
                <div className="space-y-4">
                    <div className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                            <h3 className="text-sm font-bold text-slate-900">Pipe Cutting Entry (Accepted → Threading Pending)</h3>
                            <div className="flex flex-wrap items-center gap-2">
                                <Button type="button" size="sm" variant="outline" onClick={() => setHistoryOpen(true)}>
                                    <History className="mr-1.5 h-4 w-4" /> Issued Raw Material History
                                </Button>
                                <Button type="button" size="sm" onClick={openNewIssue}>
                                    <ArrowRightLeft className="mr-1.5 h-4 w-4" /> Issue Raw Material
                                </Button>
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                            <label className="space-y-1"><span className="font-semibold">Production Date *</span><input type="date" value={cutForm.production_date} onChange={(e) => setCutForm((f) => ({ ...f, production_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Shift *</span><select value={cutForm.shift_id} onChange={(e) => setCutForm((f) => ({ ...f, shift_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Shift --</option>{shiftOptions}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Cutting Machine *</span><select value={cutForm.machine_id} onChange={(e) => setCutForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Machine --</option>{cuttingMachines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.machine_name}</option>)}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Raw Material Batch *</span><select value={cutForm.raw_material_id} onChange={(e) => setCutForm((f) => ({ ...f, raw_material_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Batch --</option>{rawMaterials.filter((r) => r.available_qty_nos > 0).map((r) => <option key={r.id} value={r.id}>{r.batch_number} ({r.pipe_diameter}) — Avail: {r.available_qty_nos} Nos / {r.available_weight_kg} KG</option>)}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Required Cutting Length *</span><input value={cutForm.required_cutting_length} onChange={(e) => setCutForm((f) => ({ ...f, required_cutting_length: e.target.value }))} placeholder="e.g. 1.5 mtr" className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Total Pipes Issued (Nos) *</span><input type="number" value={cutForm.total_pipes_issued} onChange={(e) => setCutForm((f) => ({ ...f, total_pipes_issued: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Total Weight Issued (KG)</span><input type="number" value={cutForm.total_weight_issued} onChange={(e) => setCutForm((f) => ({ ...f, total_weight_issued: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Total Pieces Cut *</span><input type="number" value={cutForm.total_pieces_cut} onChange={(e) => setCutForm((f) => ({ ...f, total_pieces_cut: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Accepted Qty *</span><input type="number" value={cutForm.accepted_qty} onChange={(e) => setCutForm((f) => ({ ...f, accepted_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Rejected Qty</span><input type="number" value={cutForm.rejected_qty} onChange={(e) => setCutForm((f) => ({ ...f, rejected_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Wastage</span><input type="number" value={cutForm.wastage} onChange={(e) => setCutForm((f) => ({ ...f, wastage: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Operator</span><select value={cutForm.operator_id} onChange={(e) => setCutForm((f) => ({ ...f, operator_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Optional --</option>{empOptions}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Shift Incharge</span><select value={cutForm.incharge_id} onChange={(e) => setCutForm((f) => ({ ...f, incharge_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Optional --</option>{empOptions}</select></label>
                            <label className="col-span-2 sm:col-span-3 space-y-1"><span className="font-semibold">Remarks</span><input value={cutForm.remarks} onChange={(e) => setCutForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        </div>
                        <div className="flex justify-end">
                            <Button size="sm" disabled={cutMut.isPending} onClick={() => cutMut.mutate({
                                production_date: cutForm.production_date,
                                shift_id: Number(cutForm.shift_id),
                                machine_id: Number(cutForm.machine_id),
                                raw_material_id: Number(cutForm.raw_material_id),
                                required_cutting_length: cutForm.required_cutting_length,
                                total_pipes_issued: Number(cutForm.total_pipes_issued || 0),
                                total_weight_issued: Number(cutForm.total_weight_issued || 0),
                                total_pieces_cut: Number(cutForm.total_pieces_cut || 0),
                                accepted_qty: Number(cutForm.accepted_qty || 0),
                                rejected_qty: Number(cutForm.rejected_qty || 0),
                                wastage: Number(cutForm.wastage || 0),
                                operator_id: cutForm.operator_id ? Number(cutForm.operator_id) : null,
                                incharge_id: cutForm.incharge_id ? Number(cutForm.incharge_id) : null,
                                remarks: cutForm.remarks || null,
                            })}>Save Cutting Entry</Button>
                        </div>
                    </div>

                    <div className="rounded-xl border bg-white shadow-sm overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider"><tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Shift</th><th className="px-3 py-2 text-left">Machine</th><th className="px-3 py-2 text-left">Batch / Dia / Cut Len</th><th className="px-3 py-2 text-right">Issued</th><th className="px-3 py-2 text-right">Pieces Cut</th><th className="px-3 py-2 text-right">Accepted</th><th className="px-3 py-2 text-right">Rejected</th><th className="px-3 py-2 text-right">Wastage</th><th className="px-3 py-2 text-left">Operator</th></tr></thead>
                            <tbody className="divide-y">
                                {cuttingRows.length ? cuttingRows.map((r) => (
                                    <tr key={r.id}><td className="px-3 py-2">{r.production_date}</td><td className="px-3 py-2">{r.shift_name}</td><td className="px-3 py-2 font-semibold">{r.machine_name}</td><td className="px-3 py-2">{r.batch_number} / {r.pipe_diameter} / {r.required_cutting_length}</td><td className="px-3 py-2 text-right tabular-nums">{r.total_pipes_issued} Nos</td><td className="px-3 py-2 text-right tabular-nums">{r.total_pieces_cut}</td><td className="px-3 py-2 text-right tabular-nums text-emerald-700 font-bold">{r.accepted_qty}</td><td className="px-3 py-2 text-right tabular-nums text-rose-700">{r.rejected_qty}</td><td className="px-3 py-2 text-right tabular-nums">{r.wastage}</td><td className="px-3 py-2">{r.operator_name || "—"}</td></tr>
                                )) : <tr><td colSpan={10} className="p-6 text-center text-slate-400">No cutting entries yet.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {tab === "threading" && (
                <div className="space-y-4">
                    <div className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
                        <h3 className="text-sm font-bold text-slate-900">Threading Entry (Accepted → CNC Pending)</h3>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                            <label className="space-y-1"><span className="font-semibold">Production Date *</span><input type="date" value={thrForm.production_date} onChange={(e) => setThrForm((f) => ({ ...f, production_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Shift *</span><select value={thrForm.shift_id} onChange={(e) => setThrForm((f) => ({ ...f, shift_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Shift --</option>{shiftOptions}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Threading Machine *</span><select value={thrForm.machine_id} onChange={(e) => setThrForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Machine --</option>{threadingMachines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.machine_name}</option>)}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Pending Stock (Dia / Cut Len) *</span><select value={thrForm.stock_key} onChange={(e) => setThrForm((f) => ({ ...f, stock_key: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Pending --</option>{thrPending.map((s) => <option key={s.id} value={`${s.pipe_diameter}|||${s.pipe_length}`}>{s.pipe_diameter} / {s.pipe_length} (Pending: {s.pending_qty})</option>)}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Thread Size</span><input value={thrForm.thread_size} onChange={(e) => setThrForm((f) => ({ ...f, thread_size: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Thread Length</span><input value={thrForm.thread_length} onChange={(e) => setThrForm((f) => ({ ...f, thread_length: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Actual Threading Qty *</span><input type="number" value={thrForm.actual_threading_qty} onChange={(e) => setThrForm((f) => ({ ...f, actual_threading_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Accepted Qty *</span><input type="number" value={thrForm.accepted_qty} onChange={(e) => setThrForm((f) => ({ ...f, accepted_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Rejected Qty</span><input type="number" value={thrForm.rejected_qty} onChange={(e) => setThrForm((f) => ({ ...f, rejected_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Rejection Reason</span><input value={thrForm.rejection_reason} onChange={(e) => setThrForm((f) => ({ ...f, rejection_reason: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Operator</span><select value={thrForm.operator_id} onChange={(e) => setThrForm((f) => ({ ...f, operator_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Optional --</option>{empOptions}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Shift Incharge</span><select value={thrForm.incharge_id} onChange={(e) => setThrForm((f) => ({ ...f, incharge_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Optional --</option>{empOptions}</select></label>
                            <label className="col-span-2 sm:col-span-4 space-y-1"><span className="font-semibold">Remarks</span><input value={thrForm.remarks} onChange={(e) => setThrForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        </div>
                        <div className="flex justify-end">
                            <Button size="sm" disabled={thrMut.isPending} onClick={() => {
                                const { pipe_diameter, pipe_length } = parseStockKey(thrForm.stock_key);
                                thrMut.mutate({
                                    production_date: thrForm.production_date,
                                    shift_id: Number(thrForm.shift_id),
                                    machine_id: Number(thrForm.machine_id),
                                    pipe_diameter,
                                    pipe_length,
                                    thread_size: thrForm.thread_size || null,
                                    thread_length: thrForm.thread_length || null,
                                    actual_threading_qty: Number(thrForm.actual_threading_qty || 0),
                                    accepted_qty: Number(thrForm.accepted_qty || 0),
                                    rejected_qty: Number(thrForm.rejected_qty || 0),
                                    rejection_reason: thrForm.rejection_reason || null,
                                    operator_id: thrForm.operator_id ? Number(thrForm.operator_id) : null,
                                    incharge_id: thrForm.incharge_id ? Number(thrForm.incharge_id) : null,
                                    remarks: thrForm.remarks || null,
                                });
                            }}>Save Threading Entry</Button>
                        </div>
                    </div>

                    <div className="rounded-xl border bg-white shadow-sm overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider"><tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Shift</th><th className="px-3 py-2 text-left">Machine</th><th className="px-3 py-2 text-left">Dia / Len</th><th className="px-3 py-2 text-left">Thread Spec</th><th className="px-3 py-2 text-right">Processed</th><th className="px-3 py-2 text-right">Accepted</th><th className="px-3 py-2 text-right">Rejected</th><th className="px-3 py-2 text-left">Operator</th></tr></thead>
                            <tbody className="divide-y">
                                {threadingRows.length ? threadingRows.map((r) => (
                                    <tr key={r.id}><td className="px-3 py-2">{r.production_date}</td><td className="px-3 py-2">{r.shift_name}</td><td className="px-3 py-2 font-semibold">{r.machine_name}</td><td className="px-3 py-2">{r.pipe_diameter} / {r.pipe_length}</td><td className="px-3 py-2">{r.thread_size || "—"} / {r.thread_length || "—"}</td><td className="px-3 py-2 text-right tabular-nums">{r.actual_threading_qty}</td><td className="px-3 py-2 text-right tabular-nums text-emerald-700 font-bold">{r.accepted_qty}</td><td className="px-3 py-2 text-right tabular-nums text-rose-700">{r.rejected_qty}</td><td className="px-3 py-2">{r.operator_name || "—"}</td></tr>
                                )) : <tr><td colSpan={9} className="p-6 text-center text-slate-400">No threading entries yet.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {tab === "cnc" && (
                <div className="space-y-4">
                    <div className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
                        <h3 className="text-sm font-bold text-slate-900">CNC Entry (Accepted → Painting Pending)</h3>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                            <label className="space-y-1"><span className="font-semibold">Production Date *</span><input type="date" value={cncForm.production_date} onChange={(e) => setCncForm((f) => ({ ...f, production_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Shift *</span><select value={cncForm.shift_id} onChange={(e) => setCncForm((f) => ({ ...f, shift_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Shift --</option>{shiftOptions}</select></label>
                            <label className="space-y-1"><span className="font-semibold">CNC Machine *</span><select value={cncForm.machine_id} onChange={(e) => setCncForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Machine --</option>{cncMachines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.machine_name}</option>)}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Pending Stock (Pipe Size) *</span><select value={cncForm.stock_key} onChange={(e) => setCncForm((f) => ({ ...f, stock_key: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Pending --</option>{cncPending.map((s) => <option key={s.id} value={`${s.pipe_diameter}|||${s.pipe_length}`}>{s.pipe_diameter} / {s.pipe_length} (Pending: {s.pending_qty})</option>)}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Actual CNC Processed *</span><input type="number" value={cncForm.actual_processed_qty} onChange={(e) => setCncForm((f) => ({ ...f, actual_processed_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Accepted Qty *</span><input type="number" value={cncForm.accepted_qty} onChange={(e) => setCncForm((f) => ({ ...f, accepted_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Rejected Qty</span><input type="number" value={cncForm.rejected_qty} onChange={(e) => setCncForm((f) => ({ ...f, rejected_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Rejection Reason</span><input value={cncForm.rejection_reason} onChange={(e) => setCncForm((f) => ({ ...f, rejection_reason: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Operator</span><select value={cncForm.operator_id} onChange={(e) => setCncForm((f) => ({ ...f, operator_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Optional --</option>{empOptions}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Shift Incharge</span><select value={cncForm.incharge_id} onChange={(e) => setCncForm((f) => ({ ...f, incharge_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Optional --</option>{empOptions}</select></label>
                            <label className="col-span-2 space-y-1"><span className="font-semibold">Remarks</span><input value={cncForm.remarks} onChange={(e) => setCncForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        </div>
                        <div className="flex justify-end">
                            <Button size="sm" disabled={cncMut.isPending} onClick={() => {
                                const { pipe_diameter, pipe_length } = parseStockKey(cncForm.stock_key);
                                cncMut.mutate({
                                    production_date: cncForm.production_date,
                                    shift_id: Number(cncForm.shift_id),
                                    machine_id: Number(cncForm.machine_id),
                                    pipe_diameter,
                                    pipe_length,
                                    actual_processed_qty: Number(cncForm.actual_processed_qty || 0),
                                    accepted_qty: Number(cncForm.accepted_qty || 0),
                                    rejected_qty: Number(cncForm.rejected_qty || 0),
                                    rejection_reason: cncForm.rejection_reason || null,
                                    operator_id: cncForm.operator_id ? Number(cncForm.operator_id) : null,
                                    incharge_id: cncForm.incharge_id ? Number(cncForm.incharge_id) : null,
                                    remarks: cncForm.remarks || null,
                                });
                            }}>Save CNC Entry</Button>
                        </div>
                    </div>

                    <div className="rounded-xl border bg-white shadow-sm overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider"><tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Shift</th><th className="px-3 py-2 text-left">Machine</th><th className="px-3 py-2 text-left">Pipe Size</th><th className="px-3 py-2 text-right">Processed</th><th className="px-3 py-2 text-right">Accepted</th><th className="px-3 py-2 text-right">Rejected</th><th className="px-3 py-2 text-left">Operator</th></tr></thead>
                            <tbody className="divide-y">
                                {cncRows.length ? cncRows.map((r) => (
                                    <tr key={r.id}><td className="px-3 py-2">{r.production_date}</td><td className="px-3 py-2">{r.shift_name}</td><td className="px-3 py-2 font-semibold">{r.machine_name}</td><td className="px-3 py-2">{r.pipe_size}</td><td className="px-3 py-2 text-right tabular-nums">{r.actual_processed_qty}</td><td className="px-3 py-2 text-right tabular-nums text-emerald-700 font-bold">{r.accepted_qty}</td><td className="px-3 py-2 text-right tabular-nums text-rose-700">{r.rejected_qty}</td><td className="px-3 py-2">{r.operator_name || "—"}</td></tr>
                                )) : <tr><td colSpan={8} className="p-6 text-center text-slate-400">No CNC entries yet.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {tab === "painting" && (
                <div className="space-y-4">
                    <div className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
                        <h3 className="text-sm font-bold text-slate-900">Painting Entry (Accepted → Ready for Dispatch)</h3>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                            <label className="space-y-1"><span className="font-semibold">Painting Date *</span><input type="date" value={paintForm.painting_date} onChange={(e) => setPaintForm((f) => ({ ...f, painting_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Shift *</span><select value={paintForm.shift_id} onChange={(e) => setPaintForm((f) => ({ ...f, shift_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Shift --</option>{shiftOptions}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Pending Stock (Product Size) *</span><select value={paintForm.stock_key} onChange={(e) => setPaintForm((f) => ({ ...f, stock_key: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Pending --</option>{paintPending.map((s) => <option key={s.id} value={`${s.pipe_diameter}|||${s.pipe_length}`}>{s.pipe_diameter} / {s.pipe_length} (Pending: {s.pending_qty})</option>)}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Paint Type</span><input value={paintForm.paint_type} onChange={(e) => setPaintForm((f) => ({ ...f, paint_type: e.target.value }))} placeholder="e.g. Epoxy / Primer" className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Paint Colour</span><input value={paintForm.paint_colour} onChange={(e) => setPaintForm((f) => ({ ...f, paint_colour: e.target.value }))} placeholder="e.g. Red Oxide" className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Actual Painted Qty *</span><input type="number" value={paintForm.actual_painted_qty} onChange={(e) => setPaintForm((f) => ({ ...f, actual_painted_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Accepted Qty *</span><input type="number" value={paintForm.accepted_qty} onChange={(e) => setPaintForm((f) => ({ ...f, accepted_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Rejected Qty</span><input type="number" value={paintForm.rejected_qty} onChange={(e) => setPaintForm((f) => ({ ...f, rejected_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Painting Operator</span><select value={paintForm.operator_id} onChange={(e) => setPaintForm((f) => ({ ...f, operator_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Optional --</option>{empOptions}</select></label>
                            <label className="col-span-2 sm:col-span-3 space-y-1"><span className="font-semibold">Remarks</span><input value={paintForm.remarks} onChange={(e) => setPaintForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        </div>
                        <div className="flex justify-end">
                            <Button size="sm" disabled={paintMut.isPending} onClick={() => {
                                const { pipe_diameter, pipe_length } = parseStockKey(paintForm.stock_key);
                                paintMut.mutate({
                                    painting_date: paintForm.painting_date,
                                    shift_id: Number(paintForm.shift_id),
                                    pipe_diameter,
                                    pipe_length,
                                    paint_type: paintForm.paint_type || null,
                                    paint_colour: paintForm.paint_colour || null,
                                    actual_painted_qty: Number(paintForm.actual_painted_qty || 0),
                                    accepted_qty: Number(paintForm.accepted_qty || 0),
                                    rejected_qty: Number(paintForm.rejected_qty || 0),
                                    operator_id: paintForm.operator_id ? Number(paintForm.operator_id) : null,
                                    remarks: paintForm.remarks || null,
                                });
                            }}>Save Painting Entry</Button>
                        </div>
                    </div>

                    <div className="rounded-xl border bg-white shadow-sm overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider"><tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Shift</th><th className="px-3 py-2 text-left">Product Size</th><th className="px-3 py-2 text-left">Paint / Colour</th><th className="px-3 py-2 text-right">Painted</th><th className="px-3 py-2 text-right">Accepted</th><th className="px-3 py-2 text-right">Rejected</th><th className="px-3 py-2 text-left">Operator</th></tr></thead>
                            <tbody className="divide-y">
                                {paintingRows.length ? paintingRows.map((r) => (
                                    <tr key={r.id}><td className="px-3 py-2">{r.painting_date}</td><td className="px-3 py-2">{r.shift_name}</td><td className="px-3 py-2 font-semibold">{r.product_size}</td><td className="px-3 py-2">{r.paint_type || "—"} / {r.paint_colour || "—"}</td><td className="px-3 py-2 text-right tabular-nums">{r.actual_painted_qty}</td><td className="px-3 py-2 text-right tabular-nums text-emerald-700 font-bold">{r.accepted_qty}</td><td className="px-3 py-2 text-right tabular-nums text-rose-700">{r.rejected_qty}</td><td className="px-3 py-2">{r.operator_name || "—"}</td></tr>
                                )) : <tr><td colSpan={8} className="p-6 text-center text-slate-400">No painting entries yet.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {tab === "dispatch" && (
                <div className="space-y-4">
                    <div className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
                        <h3 className="text-sm font-bold text-slate-900">Final Dispatch (Only Painting-Approved Finished Stock)</h3>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                            <label className="space-y-1"><span className="font-semibold">Dispatch Date *</span><input type="date" value={dispForm.dispatch_date} onChange={(e) => setDispForm((f) => ({ ...f, dispatch_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Customer Name *</span><input value={dispForm.customer_name} onChange={(e) => setDispForm((f) => ({ ...f, customer_name: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Customer PO Number</span><input value={dispForm.customer_po_number} onChange={(e) => setDispForm((f) => ({ ...f, customer_po_number: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Ready Stock (Dia / Len) *</span><select value={dispForm.stock_key} onChange={(e) => setDispForm((f) => ({ ...f, stock_key: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Ready Stock --</option>{readyStock.map((s) => <option key={s.id} value={`${s.pipe_diameter}|||${s.pipe_length}`}>{s.pipe_diameter} / {s.pipe_length} (Ready: {s.pending_qty})</option>)}</select></label>
                            <label className="space-y-1"><span className="font-semibold">Dispatch Qty *</span><input type="number" value={dispForm.dispatch_qty} onChange={(e) => setDispForm((f) => ({ ...f, dispatch_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Vehicle Number</span><input value={dispForm.vehicle_number} onChange={(e) => setDispForm((f) => ({ ...f, vehicle_number: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Transporter Name</span><input value={dispForm.transporter_name} onChange={(e) => setDispForm((f) => ({ ...f, transporter_name: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">Challan Number</span><input value={dispForm.challan_number} onChange={(e) => setDispForm((f) => ({ ...f, challan_number: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="col-span-2 sm:col-span-4 space-y-1"><span className="font-semibold">Dispatch Remarks</span><input value={dispForm.remarks} onChange={(e) => setDispForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        </div>
                        <div className="flex justify-end">
                            <Button size="sm" disabled={dispMut.isPending} onClick={() => {
                                const { pipe_diameter, pipe_length } = parseStockKey(dispForm.stock_key);
                                dispMut.mutate({
                                    dispatch_date: dispForm.dispatch_date,
                                    customer_name: dispForm.customer_name,
                                    customer_po_number: dispForm.customer_po_number || null,
                                    product_name: dispForm.product_name || "Micropile",
                                    pipe_diameter,
                                    pipe_length,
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
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider"><tr><th className="px-3 py-2 text-left">Date</th><th className="px-3 py-2 text-left">Customer / PO</th><th className="px-3 py-2 text-left">Dia / Len</th><th className="px-3 py-2 text-right">Dispatched</th><th className="px-3 py-2 text-right">Remaining</th><th className="px-3 py-2 text-left">Vehicle / Transporter</th><th className="px-3 py-2 text-left">Challan</th></tr></thead>
                            <tbody className="divide-y">
                                {dispatchRows.length ? dispatchRows.map((r) => (
                                    <tr key={r.id}><td className="px-3 py-2">{r.dispatch_date}</td><td className="px-3 py-2"><p className="font-semibold">{r.customer_name}</p><p className="text-[11px] text-slate-500">{r.customer_po_number || "—"}</p></td><td className="px-3 py-2">{r.pipe_diameter} / {r.pipe_length}</td><td className="px-3 py-2 text-right tabular-nums text-emerald-700 font-bold">{r.dispatch_qty}</td><td className="px-3 py-2 text-right tabular-nums">{r.pending_qty}</td><td className="px-3 py-2">{r.vehicle_number || "—"} / {r.transporter_name || "—"}</td><td className="px-3 py-2">{r.challan_number || "—"}</td></tr>
                                )) : <tr><td colSpan={7} className="p-6 text-center text-slate-400">No dispatches recorded yet.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Issued Raw Material History Dialog */}
            <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
                <DialogContent className="max-w-4xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <History className="h-4 w-4 text-blue-600" /> Issued Raw Material History
                        </DialogTitle>
                    </DialogHeader>
                    <div className="max-h-[65vh] overflow-auto rounded-lg border">
                        <table className="w-full text-xs">
                            <thead className="sticky top-0 bg-slate-200 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr>
                                    <th className="px-3 py-2.5 text-left">Issue Date</th>
                                    <th className="px-3 py-2.5 text-left">Batch &amp; Material</th>
                                    <th className="px-3 py-2.5 text-left">Machine</th>
                                    <th className="px-3 py-2.5 text-left">Shift</th>
                                    <th className="px-3 py-2.5 text-right">Issued (Nos / KG)</th>
                                    <th className="px-3 py-2.5 text-left">Issued By</th>
                                    <th className="px-3 py-2.5 text-center">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {rawIssues.length ? rawIssues.map((iss) => (
                                    <tr key={iss.id} className="hover:bg-slate-50">
                                        <td className="px-3 py-2.5 whitespace-nowrap">{iss.issue_date}</td>
                                        <td className="px-3 py-2.5">
                                            <p className="font-bold">{iss.batch_number || `Batch #${iss.raw_material_id}`}</p>
                                            <p className="text-[11px] text-slate-500">{iss.material_name || ""}</p>
                                        </td>
                                        <td className="px-3 py-2.5 font-medium">{iss.machine_name || "—"}</td>
                                        <td className="px-3 py-2.5">{iss.shift_name || "—"}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums font-semibold">
                                            {iss.issued_qty_nos} Nos / {iss.issued_weight_kg} KG
                                        </td>
                                        <td className="px-3 py-2.5 text-slate-600">{iss.issued_by || "—"}</td>
                                        <td className="px-3 py-2.5 text-center">
                                            <div className="inline-flex items-center gap-1">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-7 px-2 text-[11px]"
                                                    onClick={() => openEditIssue(iss)}
                                                >
                                                    <Pencil className="mr-1 h-3 w-3" /> Edit
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                                    title="Delete Issued Record"
                                                    disabled={deleteIssueMut.isPending}
                                                    onClick={() => {
                                                        if (window.confirm(`Delete this issued record (${iss.issued_qty_nos} Nos) and restore stock?`)) {
                                                            deleteIssueMut.mutate(iss.id);
                                                        }
                                                    }}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                )) : (
                                    <tr><td colSpan={7} className="p-8 text-center text-slate-400">No raw material issued yet.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setHistoryOpen(false)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Issue / Edit Raw Material Dialog */}
            <Dialog open={issueOpen} onOpenChange={(open) => { setIssueOpen(open); if (!open) setEditingIssueId(null); }}>
                <DialogContent className="max-w-lg">
                    <DialogHeader><DialogTitle>{editingIssueId ? "Edit Issued Raw Material" : "Issue Raw Material to Production"}</DialogTitle></DialogHeader>
                    <div className="grid gap-3 text-xs">
                        <label className="space-y-1">
                            <span className="font-semibold">Select Batch *</span>
                            <select value={issueForm.raw_material_id} onChange={(e) => setIssueForm((f) => ({ ...f, raw_material_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                <option value="">-- Select Batch --</option>
                                {rawMaterials.filter((b) => b.available_qty_nos > 0 || (editingIssueId && String(b.id) === String(issueForm.raw_material_id))).map((b) => (
                                    <option key={b.id} value={b.id}>{b.batch_number} ({b.pipe_diameter}) — Avail: {b.available_qty_nos} Nos / {b.available_weight_kg} KG</option>
                                ))}
                            </select>
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1">
                                <span className="font-semibold">Machine</span>
                                <select value={issueForm.machine_id} onChange={(e) => setIssueForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                    <option value="">-- Optional --</option>
                                    {cuttingMachines.map((m) => <option key={m.id} value={m.id}>{m.machine_name}</option>)}
                                </select>
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Shift</span>
                                <select value={issueForm.shift_id} onChange={(e) => setIssueForm((f) => ({ ...f, shift_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                    <option value="">-- Optional --</option>
                                    {shifts.map((s) => <option key={s.id} value={s.id}>{s.shift_name}</option>)}
                                </select>
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Issue Qty (NOS) *</span>
                                <input type="number" value={issueForm.issued_qty_nos} onChange={(e) => setIssueForm((f) => ({ ...f, issued_qty_nos: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Issue Weight (KG) *</span>
                                <input type="number" value={issueForm.issued_weight_kg} onChange={(e) => setIssueForm((f) => ({ ...f, issued_weight_kg: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Issue Date</span>
                                <input type="date" value={issueForm.issue_date} onChange={(e) => setIssueForm((f) => ({ ...f, issue_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Remarks</span>
                                <input value={issueForm.remarks} onChange={(e) => setIssueForm((f) => ({ ...f, remarks: e.target.value }))} placeholder="Optional note" className="h-9 w-full rounded-md border px-2" />
                            </label>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => { setIssueOpen(false); setEditingIssueId(null); }}>Cancel</Button>
                        <Button
                            type="button"
                            disabled={issueMut.isPending || updateIssueMut.isPending}
                            onClick={() => {
                                const payload = {
                                    raw_material_id: Number(issueForm.raw_material_id),
                                    machine_id: issueForm.machine_id ? Number(issueForm.machine_id) : null,
                                    shift_id: issueForm.shift_id ? Number(issueForm.shift_id) : null,
                                    issue_date: issueForm.issue_date,
                                    issued_qty_nos: Number(issueForm.issued_qty_nos),
                                    issued_weight_kg: Number(issueForm.issued_weight_kg || 0),
                                    remarks: issueForm.remarks || null,
                                };
                                if (editingIssueId) {
                                    updateIssueMut.mutate({ id: editingIssueId, body: payload });
                                } else {
                                    issueMut.mutate(payload);
                                }
                            }}
                        >
                            {editingIssueId ? "Save Changes" : "Issue Material"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Opening Ready Stock Modal (Micropile) */}
            <Dialog open={openModal} onOpenChange={setOpenModal}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Add Micropile Opening Ready Stock</DialogTitle>
                    </DialogHeader>
                    <div className="grid gap-3 text-xs">
                        <label className="space-y-1">
                            <span className="font-semibold">Pipe Diameter *</span>
                            <input
                                value={openForm.pipe_diameter}
                                onChange={(e) => setOpenForm((f) => ({ ...f, pipe_diameter: e.target.value }))}
                                placeholder="e.g. 50 mm"
                                className="h-9 w-full rounded-md border px-2"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Pipe Length *</span>
                            <input
                                value={openForm.pipe_length}
                                onChange={(e) => setOpenForm((f) => ({ ...f, pipe_length: e.target.value }))}
                                placeholder="e.g. 6 mtr"
                                className="h-9 w-full rounded-md border px-2"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Opening Ready Qty (Nos) *</span>
                            <input
                                type="number"
                                min="1"
                                value={openForm.quantity}
                                onChange={(e) => setOpenForm((f) => ({ ...f, quantity: e.target.value }))}
                                placeholder="e.g. 100"
                                className="h-9 w-full rounded-md border px-2"
                            />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Remarks</span>
                            <input
                                value={openForm.remarks}
                                onChange={(e) => setOpenForm((f) => ({ ...f, remarks: e.target.value }))}
                                placeholder="e.g. Purana ready stock"
                                className="h-9 w-full rounded-md border px-2"
                            />
                        </label>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOpenModal(false)}>Cancel</Button>
                        <Button
                            type="button"
                            disabled={openMut.isPending}
                            onClick={() => openMut.mutate({
                                pipe_diameter: openForm.pipe_diameter,
                                pipe_length: openForm.pipe_length || "6 mtr",
                                quantity: Number(openForm.quantity || 0),
                                remarks: openForm.remarks || null,
                            })}
                        >
                            Save Opening Stock
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
