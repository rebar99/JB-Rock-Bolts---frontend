import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    createMPMachine,
    createMPMaintenance,
    fetchMPMachines,
    fetchMPMaintenance,
    updateMPMachine,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeft, ChevronRight, Cog, Pencil, Plus, Wrench } from "lucide-react";
import { toast } from "sonner";

const CATEGORIES = [
    { value: "cutting", label: "Pipe Cutting / Grinder Machine" },
    { value: "threading", label: "Threading Machine" },
    { value: "cnc", label: "CNC Machine" },
];
const CAT_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label]));
const STATUSES = ["Running", "Idle", "Under Maintenance", "Breakdown", "Inactive"];

const EMPTY_M = {
    machine_name: "",
    machine_code: "",
    category: "cutting",
    capacity: "",
    location: "",
    installation_date: "",
    status: "Running",
    maintenance_details: "",
    is_active: true,
};

const todayISO = () => new Date().toISOString().slice(0, 10);

export default function MicropileMachines() {
    const qc = useQueryClient();
    const [tab, setTab] = useState("machines");
    const [selectedCategory, setSelectedCategory] = useState(null);
    const [mOpen, setMOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [mForm, setMForm] = useState(EMPTY_M);
    const [maintOpen, setMaintOpen] = useState(false);
    const [maintForm, setMaintForm] = useState({
        machine_id: "",
        maintenance_date: todayISO(),
        issue_description: "",
        action_taken: "",
        downtime_minutes: "0",
        status: "Completed",
        performed_by: "",
        remarks: "",
    });

    const { data: machines = [] } = useQuery({ queryKey: ["mp-machines"], queryFn: () => fetchMPMachines() });
    const { data: logs = [] } = useQuery({ queryKey: ["mp-maintenance"], queryFn: () => fetchMPMaintenance() });

    const categorySummaries = useMemo(() => {
        return CATEGORIES.map((c) => {
            const list = machines.filter((m) => m.category === c.value);
            return {
                value: c.value,
                label: c.label,
                total: list.length,
                running: list.filter((m) => m.status === "Running").length,
                idle: list.filter((m) => m.status === "Idle").length,
                breakdown: list.filter((m) => m.status === "Breakdown" || m.status === "Under Maintenance").length,
            };
        });
    }, [machines]);

    const visibleMachines = useMemo(() => {
        const list = selectedCategory ? machines.filter((m) => m.category === selectedCategory) : [...machines];
        return [...list].sort((a, b) => {
            const byCode = (a.machine_code || "").localeCompare(b.machine_code || "", undefined, { numeric: true, sensitivity: "base" });
            if (byCode !== 0) return byCode;
            return (a.machine_name || "").localeCompare(b.machine_name || "", undefined, { numeric: true, sensitivity: "base" });
        });
    }, [machines, selectedCategory]);

    const saveMachineMut = useMutation({
        mutationFn: (payload) => (editingId ? updateMPMachine(editingId, payload) : createMPMachine(payload)),
        onSuccess: () => {
            toast.success(editingId ? "Machine updated." : "Machine added.");
            qc.invalidateQueries({ queryKey: ["mp-machines"] });
            qc.invalidateQueries({ queryKey: ["mp-dashboard"] });
            setMOpen(false);
            setEditingId(null);
            setMForm(EMPTY_M);
        },
        onError: (e) => toast.error(e.message),
    });

    const saveMaintMut = useMutation({
        mutationFn: createMPMaintenance,
        onSuccess: () => {
            toast.success("Maintenance log saved.");
            qc.invalidateQueries({ queryKey: ["mp-maintenance"] });
            setMaintOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });

    const openEdit = (m) => {
        setEditingId(m.id);
        setMForm({
            machine_name: m.machine_name || "",
            machine_code: m.machine_code || "",
            category: m.category || "cutting",
            capacity: m.capacity || "",
            location: m.location || "",
            installation_date: m.installation_date || "",
            status: m.status || "Running",
            maintenance_details: m.maintenance_details || "",
            is_active: m.is_active !== false,
        });
        setMOpen(true);
    };

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-1.5 rounded-lg border bg-slate-100 p-1">
                    <button
                        type="button"
                        onClick={() => setTab("machines")}
                        className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${tab === "machines" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`}
                    >
                        Machines Directory
                    </button>
                    <button
                        type="button"
                        onClick={() => setTab("downtime")}
                        className={`rounded-md px-3.5 py-1.5 text-xs font-semibold ${tab === "downtime" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-200"}`}
                    >
                        Downtime & Maintenance
                    </button>
                </div>

                {tab === "machines" ? (
                    <Button
                        size="sm"
                        onClick={() => {
                            setEditingId(null);
                            setMForm({ ...EMPTY_M, category: selectedCategory || "cutting" });
                            setMOpen(true);
                        }}
                    >
                        <Plus className="mr-1.5 h-4 w-4" /> Add Machine
                    </Button>
                ) : (
                    <Button size="sm" onClick={() => setMaintOpen(true)}>
                        <Wrench className="mr-1.5 h-4 w-4" /> Log Downtime
                    </Button>
                )}
            </div>

            {tab === "machines" ? (
                !selectedCategory ? (
                    <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                        <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900">
                            Machine Categories (Click any category to view its machines)
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                    <tr>
                                        <th className="px-4 py-3 text-left">Sr. No.</th>
                                        <th className="px-4 py-3 text-left">Machine Category</th>
                                        <th className="px-4 py-3 text-center">Total Machines</th>
                                        <th className="px-4 py-3 text-center">Running</th>
                                        <th className="px-4 py-3 text-center">Idle</th>
                                        <th className="px-4 py-3 text-center">Maintenance / Breakdown</th>
                                        <th className="px-4 py-3 text-right">Open</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {categorySummaries.map((cs, idx) => (
                                        <tr
                                            key={cs.value}
                                            onClick={() => setSelectedCategory(cs.value)}
                                            className="cursor-pointer hover:bg-amber-50/60 transition"
                                        >
                                            <td className="px-4 py-3 font-medium text-slate-500">{idx + 1}</td>
                                            <td className="px-4 py-3 font-bold text-slate-900 flex items-center gap-2">
                                                <Cog className="h-4 w-4 text-amber-600" />
                                                {cs.label}
                                            </td>
                                            <td className="px-4 py-3 text-center font-bold">{cs.total}</td>
                                            <td className="px-4 py-3 text-center text-emerald-700 font-semibold">{cs.running}</td>
                                            <td className="px-4 py-3 text-center text-slate-600 font-semibold">{cs.idle}</td>
                                            <td className="px-4 py-3 text-center text-rose-700 font-semibold">{cs.breakdown}</td>
                                            <td className="px-4 py-3 text-right">
                                                <Button size="sm" variant="ghost" className="h-7 text-xs">
                                                    View <ChevronRight className="ml-1 h-3.5 w-3.5" />
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                ) : (
                    <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                        <div className="border-b bg-slate-50 px-4 py-3 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Button size="sm" variant="outline" onClick={() => setSelectedCategory(null)} className="h-7 px-2.5 text-xs">
                                    <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Back to Categories
                                </Button>
                                <span className="font-bold text-sm text-slate-900">
                                    {CAT_LABEL[selectedCategory] || selectedCategory} ({visibleMachines.length})
                                </span>
                            </div>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                                <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                    <tr>
                                        <th className="px-3 py-3 text-left">S.No.</th>
                                        <th className="px-3 py-3 text-left">Code</th>
                                        <th className="px-3 py-3 text-left">Machine Name</th>
                                        <th className="px-3 py-3 text-left">Category</th>
                                        <th className="px-3 py-3 text-left">Capacity / Location</th>
                                        <th className="px-3 py-3 text-left">Install Date</th>
                                        <th className="px-3 py-3 text-center">Status</th>
                                        <th className="px-3 py-3 text-left">Maintenance Details</th>
                                        <th className="px-3 py-3 text-center">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {visibleMachines.length ? visibleMachines.map((m, idx) => (
                                        <tr key={m.id} className="hover:bg-slate-50">
                                            <td className="px-3 py-2.5 text-slate-500 font-medium tabular-nums">{idx + 1}</td>
                                            <td className="px-3 py-2.5 font-mono font-semibold">{m.machine_code}</td>
                                            <td className="px-3 py-2.5 font-bold text-slate-900 flex items-center gap-1.5">
                                                <Cog className="h-3.5 w-3.5 text-slate-400" /> {m.machine_name}
                                            </td>
                                            <td className="px-3 py-2.5">{CAT_LABEL[m.category] || m.category}</td>
                                            <td className="px-3 py-2.5">{m.capacity || "—"} / {m.location || "—"}</td>
                                            <td className="px-3 py-2.5">{m.installation_date || "—"}</td>
                                            <td className="px-3 py-2.5 text-center">
                                                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                    m.status === "Running" ? "bg-emerald-100 text-emerald-800" :
                                                    m.status === "Idle" ? "bg-slate-100 text-slate-700" :
                                                    "bg-rose-100 text-rose-800"
                                                }`}>{m.status}</span>
                                            </td>
                                            <td className="px-3 py-2.5 text-slate-600">{m.maintenance_details || "—"}</td>
                                            <td className="px-3 py-2.5 text-center">
                                                <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => openEdit(m)}>
                                                    <Pencil className="mr-1 h-3 w-3" /> Edit
                                                </Button>
                                            </td>
                                        </tr>
                                    )) : (
                                        <tr><td colSpan={9} className="p-8 text-center text-slate-400">No machines in this category yet.</td></tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )
            ) : (
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="border-b bg-slate-50 px-4 py-3 font-bold text-sm text-slate-900">
                        Maintenance & Breakdown History
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr>
                                    <th className="px-3 py-3 text-left">Date</th>
                                    <th className="px-3 py-3 text-left">Machine</th>
                                    <th className="px-3 py-3 text-left">Issue</th>
                                    <th className="px-3 py-3 text-left">Action Taken</th>
                                    <th className="px-3 py-3 text-right">Downtime (Min)</th>
                                    <th className="px-3 py-3 text-left">Performed By</th>
                                    <th className="px-3 py-3 text-center">Status</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {logs.length ? logs.map((l) => (
                                    <tr key={l.id} className="hover:bg-slate-50">
                                        <td className="px-3 py-2.5">{l.maintenance_date}</td>
                                        <td className="px-3 py-2.5 font-semibold">{l.machine_name}</td>
                                        <td className="px-3 py-2.5">{l.issue_description}</td>
                                        <td className="px-3 py-2.5">{l.action_taken || "—"}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-rose-700 font-semibold">{l.downtime_minutes}</td>
                                        <td className="px-3 py-2.5">{l.performed_by || "—"}</td>
                                        <td className="px-3 py-2.5 text-center">{l.status}</td>
                                    </tr>
                                )) : (
                                    <tr><td colSpan={7} className="p-8 text-center text-slate-400">No downtime or maintenance logs yet.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <Dialog open={mOpen} onOpenChange={setMOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader><DialogTitle>{editingId ? "Edit Micropile Machine" : "Add Micropile Machine"}</DialogTitle></DialogHeader>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <label className="space-y-1">
                            <span className="font-semibold">Machine Name *</span>
                            <input value={mForm.machine_name} onChange={(e) => setMForm((f) => ({ ...f, machine_name: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Machine Code *</span>
                            <input value={mForm.machine_code} onChange={(e) => setMForm((f) => ({ ...f, machine_code: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Category *</span>
                            <select value={mForm.category} onChange={(e) => setMForm((f) => ({ ...f, category: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Status *</span>
                            <select value={mForm.status} onChange={(e) => setMForm((f) => ({ ...f, status: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Capacity</span>
                            <input value={mForm.capacity} onChange={(e) => setMForm((f) => ({ ...f, capacity: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Location</span>
                            <input value={mForm.location} onChange={(e) => setMForm((f) => ({ ...f, location: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="col-span-2 space-y-1">
                            <span className="font-semibold">Installation Date</span>
                            <input type="date" value={mForm.installation_date} onChange={(e) => setMForm((f) => ({ ...f, installation_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="col-span-2 space-y-1">
                            <span className="font-semibold">Maintenance Details</span>
                            <input value={mForm.maintenance_details} onChange={(e) => setMForm((f) => ({ ...f, maintenance_details: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setMOpen(false)}>Cancel</Button>
                        <Button
                            disabled={saveMachineMut.isPending}
                            onClick={() => saveMachineMut.mutate({ ...mForm, installation_date: mForm.installation_date || null })}
                        >
                            {editingId ? "Save Changes" : "Add Machine"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={maintOpen} onOpenChange={setMaintOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader><DialogTitle>Log Machine Downtime & Maintenance</DialogTitle></DialogHeader>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <label className="col-span-2 space-y-1">
                            <span className="font-semibold">Machine *</span>
                            <select value={maintForm.machine_id} onChange={(e) => setMaintForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                <option value="">-- Select Machine --</option>
                                {machines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.machine_name}</option>)}
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Date *</span>
                            <input type="date" value={maintForm.maintenance_date} onChange={(e) => setMaintForm((f) => ({ ...f, maintenance_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Downtime (Min)</span>
                            <input type="number" value={maintForm.downtime_minutes} onChange={(e) => setMaintForm((f) => ({ ...f, downtime_minutes: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="col-span-2 space-y-1">
                            <span className="font-semibold">Issue Description *</span>
                            <input value={maintForm.issue_description} onChange={(e) => setMaintForm((f) => ({ ...f, issue_description: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="col-span-2 space-y-1">
                            <span className="font-semibold">Action Taken</span>
                            <input value={maintForm.action_taken} onChange={(e) => setMaintForm((f) => ({ ...f, action_taken: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Performed By</span>
                            <input value={maintForm.performed_by} onChange={(e) => setMaintForm((f) => ({ ...f, performed_by: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Status</span>
                            <select value={maintForm.status} onChange={(e) => setMaintForm((f) => ({ ...f, status: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                <option value="Completed">Completed</option>
                                <option value="In Progress">In Progress</option>
                                <option value="Pending">Pending</option>
                            </select>
                        </label>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setMaintOpen(false)}>Cancel</Button>
                        <Button
                            disabled={saveMaintMut.isPending}
                            onClick={() => saveMaintMut.mutate({
                                ...maintForm,
                                machine_id: Number(maintForm.machine_id),
                                downtime_minutes: Number(maintForm.downtime_minutes || 0),
                            })}
                        >
                            Save Log
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
