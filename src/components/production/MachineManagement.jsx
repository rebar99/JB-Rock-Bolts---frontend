import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    createProdDowntime,
    createProdMachine,
    deleteProdMachine,
    fetchProdDowntime,
    fetchProdMachines,
    fetchProdSettings,
    fetchProdShifts,
    updateProdMachine,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeft, ChevronRight, Cog, Pencil, Plus, Trash2, Wrench } from "lucide-react";
import { toast } from "sonner";

const todayISO = () => new Date().toISOString().slice(0, 10);

export default function MachineManagement() {
    const qc = useQueryClient();
    const [tab, setTab] = useState("machines");
    const [selectedCategory, setSelectedCategory] = useState(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [dtOpen, setDtOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);

    const [form, setForm] = useState({
        machine_name: "",
        machine_code: "",
        machine_type: "Rod Cutting Machine",
        capacity: "",
        location: "",
        installation_date: "",
        status: "Running",
        maintenance_details: "",
        description: "",
        daily_working_hours: "8",
        is_active: true,
    });

    const [dtForm, setDtForm] = useState({
        machine_id: "",
        downtime_date: todayISO(),
        shift_id: "",
        start_time: "10:00",
        end_time: "11:00",
        breakdown_reason: "",
        maintenance_work: "",
        responsible_person: "",
        remarks: "",
    });

    const { data: machines = [] } = useQuery({ queryKey: ["prod-machines"], queryFn: () => fetchProdMachines() });
    const { data: downtimes = [] } = useQuery({ queryKey: ["prod-downtime"], queryFn: () => fetchProdDowntime() });
    const { data: settings = {} } = useQuery({ queryKey: ["prod-settings"], queryFn: fetchProdSettings });
    const { data: shifts = [] } = useQuery({ queryKey: ["prod-shifts"], queryFn: fetchProdShifts });

    const machineCategories = settings.machine_categories || ["Rod Cutting Machine", "Drilling Machine", "CNC Machine", "Punching Machine"];

    const categorySummaries = useMemo(() => {
        const allCats = Array.from(new Set([...machineCategories, ...machines.map((m) => m.machine_type).filter(Boolean)]));
        return allCats.map((cat) => {
            const list = machines.filter((m) => m.machine_type === cat);
            return {
                category: cat,
                total: list.length,
                running: list.filter((m) => m.status === "Running").length,
                idle: list.filter((m) => m.status === "Idle").length,
                breakdown: list.filter((m) => m.status === "Breakdown" || m.status === "Under Maintenance").length,
            };
        });
    }, [machineCategories, machines]);

    const visibleMachines = useMemo(() => {
        const list = selectedCategory ? machines.filter((m) => m.machine_type === selectedCategory) : [...machines];
        return [...list].sort((a, b) => {
            const byCode = (a.machine_code || "").localeCompare(b.machine_code || "", undefined, { numeric: true, sensitivity: "base" });
            if (byCode !== 0) return byCode;
            return (a.machine_name || "").localeCompare(b.machine_name || "", undefined, { numeric: true, sensitivity: "base" });
        });
    }, [machines, selectedCategory]);

    const saveMut = useMutation({
        mutationFn: (payload) => (editingId ? updateProdMachine(editingId, payload) : createProdMachine(payload)),
        onSuccess: () => {
            toast.success(editingId ? "Machine updated." : "Machine added.");
            qc.invalidateQueries({ queryKey: ["prod-machines"] });
            setModalOpen(false);
            setEditingId(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const dtMut = useMutation({
        mutationFn: createProdDowntime,
        onSuccess: () => {
            toast.success("Downtime recorded.");
            qc.invalidateQueries({ queryKey: ["prod-downtime"] });
            qc.invalidateQueries({ queryKey: ["prod-machines"] });
            setDtOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });

    const deleteMut = useMutation({
        mutationFn: deleteProdMachine,
        onSuccess: (res) => {
            toast.success(res?.message || "Machine deleted.");
            qc.invalidateQueries({ queryKey: ["prod-machines"] });
            qc.invalidateQueries({ queryKey: ["prod-dashboard"] });
        },
        onError: (e) => toast.error(e.message),
    });

    const openEdit = (m) => {
        setEditingId(m.id);
        setForm({
            machine_name: m.machine_name,
            machine_code: m.machine_code,
            machine_type: m.machine_type,
            capacity: m.capacity || "",
            location: m.location || "",
            installation_date: m.installation_date || "",
            status: m.status,
            maintenance_details: m.maintenance_details || "",
            description: m.description || "",
            daily_working_hours: String(m.daily_working_hours || 8),
            is_active: m.is_active,
        });
        setModalOpen(true);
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
                            setForm({
                                machine_name: "", machine_code: "", machine_type: selectedCategory || machineCategories[0],
                                capacity: "", location: "", installation_date: "", status: "Running",
                                maintenance_details: "", description: "", daily_working_hours: "8", is_active: true,
                            });
                            setModalOpen(true);
                        }}
                    >
                        <Plus className="mr-1.5 h-4 w-4" /> Add Machine
                    </Button>
                ) : (
                    <Button size="sm" onClick={() => setDtOpen(true)}>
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
                                            key={cs.category}
                                            onClick={() => setSelectedCategory(cs.category)}
                                            className="cursor-pointer hover:bg-amber-50/60 transition"
                                        >
                                            <td className="px-4 py-3 font-medium text-slate-500">{idx + 1}</td>
                                            <td className="px-4 py-3 font-bold text-slate-900 flex items-center gap-2">
                                                <Cog className="h-4 w-4 text-amber-600" />
                                                {cs.category}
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
                            <span className="font-bold text-sm text-slate-900">{selectedCategory} ({visibleMachines.length})</span>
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
                                    <th className="px-3 py-3 text-center">Working Hrs</th>
                                    <th className="px-3 py-3 text-center">Today Downtime</th>
                                    <th className="px-3 py-3 text-center">Status</th>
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
                                        <td className="px-3 py-2.5">{m.machine_type}</td>
                                        <td className="px-3 py-2.5">{m.capacity || "—"} / {m.location || "—"}</td>
                                        <td className="px-3 py-2.5 text-center">{m.daily_working_hours} hrs</td>
                                        <td className="px-3 py-2.5 text-center text-rose-700 font-semibold">{m.today_downtime_minutes || 0} min</td>
                                        <td className="px-3 py-2.5 text-center">
                                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                m.status === "Running" ? "bg-emerald-100 text-emerald-800" :
                                                m.status === "Idle" ? "bg-slate-100 text-slate-700" :
                                                "bg-rose-100 text-rose-800"
                                            }`}>{m.status}</span>
                                        </td>
                                        <td className="px-3 py-2.5 text-center">
                                            <div className="flex items-center justify-center gap-1">
                                                <Button size="sm" variant="ghost" onClick={() => openEdit(m)} title="Edit Machine">
                                                    <Pencil className="h-3.5 w-3.5" />
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    className="text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                                    title="Delete Machine"
                                                    disabled={deleteMut.isPending}
                                                    onClick={() => {
                                                        if (window.confirm(`Delete machine "${m.machine_name}" (${m.machine_code})?`)) {
                                                            deleteMut.mutate(m.id);
                                                        }
                                                    }}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                )) : (
                                    <tr><td colSpan={9} className="p-8 text-center text-slate-400">No machines added in this category yet.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
                )
            ) : (
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr>
                                    <th className="px-3 py-3 text-left">Date</th>
                                    <th className="px-3 py-3 text-left">Machine</th>
                                    <th className="px-3 py-3 text-left">Shift</th>
                                    <th className="px-3 py-3 text-center">Start - End</th>
                                    <th className="px-3 py-3 text-right">Downtime (Min)</th>
                                    <th className="px-3 py-3 text-left">Reason</th>
                                    <th className="px-3 py-3 text-left">Maintenance Work</th>
                                    <th className="px-3 py-3 text-left">Responsible</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {downtimes.length ? downtimes.map((d) => (
                                    <tr key={d.id} className="hover:bg-slate-50">
                                        <td className="px-3 py-2.5">{d.downtime_date}</td>
                                        <td className="px-3 py-2.5 font-semibold">{d.machine_name}</td>
                                        <td className="px-3 py-2.5">{d.shift_name || "—"}</td>
                                        <td className="px-3 py-2.5 text-center">{d.start_time} - {d.end_time}</td>
                                        <td className="px-3 py-2.5 text-right font-bold text-rose-700">{d.total_downtime_minutes}</td>
                                        <td className="px-3 py-2.5">{d.breakdown_reason}</td>
                                        <td className="px-3 py-2.5">{d.maintenance_work || "—"}</td>
                                        <td className="px-3 py-2.5">{d.responsible_person || "—"}</td>
                                    </tr>
                                )) : (
                                    <tr><td colSpan={8} className="p-8 text-center text-slate-400">No downtime entries logged.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            {/* Add/Edit Machine Dialog */}
            <Dialog open={modalOpen} onOpenChange={setModalOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader><DialogTitle>{editingId ? "Edit Machine" : "Add Machine"}</DialogTitle></DialogHeader>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <label className="space-y-1">
                            <span className="font-semibold">Machine Name *</span>
                            <input value={form.machine_name} onChange={(e) => setForm((f) => ({ ...f, machine_name: e.target.value }))} placeholder="e.g. Cutting Machine 1" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Machine Code *</span>
                            <input value={form.machine_code} onChange={(e) => setForm((f) => ({ ...f, machine_code: e.target.value }))} placeholder="e.g. CM-01" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Machine Category *</span>
                            <select value={form.machine_type} onChange={(e) => setForm((f) => ({ ...f, machine_type: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                {machineCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Status</span>
                            <select value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                {["Running", "Idle", "Under Maintenance", "Breakdown", "Inactive"].map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Capacity</span>
                            <input value={form.capacity} onChange={(e) => setForm((f) => ({ ...f, capacity: e.target.value }))} placeholder="e.g. 500 pcs/shift" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Location</span>
                            <input value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} placeholder="Bay 1" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Daily Working Hours</span>
                            <input type="number" value={form.daily_working_hours} onChange={(e) => setForm((f) => ({ ...f, daily_working_hours: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Installation Date</span>
                            <input type="date" value={form.installation_date} onChange={(e) => setForm((f) => ({ ...f, installation_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
                        <Button disabled={saveMut.isPending} onClick={() => saveMut.mutate({ ...form, daily_working_hours: Number(form.daily_working_hours || 8), installation_date: form.installation_date || null })}>
                            Save Machine
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Log Downtime Dialog */}
            <Dialog open={dtOpen} onOpenChange={setDtOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader><DialogTitle>Log Machine Breakdown / Downtime</DialogTitle></DialogHeader>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <label className="space-y-1">
                            <span className="font-semibold">Machine *</span>
                            <select value={dtForm.machine_id} onChange={(e) => setDtForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                <option value="">-- Select Machine --</option>
                                {machines.map((m) => <option key={m.id} value={m.id}>{m.machine_name}</option>)}
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Date *</span>
                            <input type="date" value={dtForm.downtime_date} onChange={(e) => setDtForm((f) => ({ ...f, downtime_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Start Time *</span>
                            <input type="time" value={dtForm.start_time} onChange={(e) => setDtForm((f) => ({ ...f, start_time: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">End Time *</span>
                            <input type="time" value={dtForm.end_time} onChange={(e) => setDtForm((f) => ({ ...f, end_time: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="col-span-2 space-y-1">
                            <span className="font-semibold">Breakdown Reason *</span>
                            <input value={dtForm.breakdown_reason} onChange={(e) => setDtForm((f) => ({ ...f, breakdown_reason: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Maintenance Work</span>
                            <input value={dtForm.maintenance_work} onChange={(e) => setDtForm((f) => ({ ...f, maintenance_work: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Responsible Person</span>
                            <input value={dtForm.responsible_person} onChange={(e) => setDtForm((f) => ({ ...f, responsible_person: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDtOpen(false)}>Cancel</Button>
                        <Button disabled={dtMut.isPending} onClick={() => dtMut.mutate({ ...dtForm, machine_id: Number(dtForm.machine_id), shift_id: dtForm.shift_id ? Number(dtForm.shift_id) : null })}>
                            Save Downtime
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
