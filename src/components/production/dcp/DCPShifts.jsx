import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    createDCPAssignment,
    deleteDCPAssignment,
    fetchDCPAssignments,
    fetchDCPHREmployees,
    fetchDCPMachines,
    fetchDCPShifts,
    updateDCPShift,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Clock, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";

const todayISO = () => new Date().toISOString().slice(0, 10);

export default function DCPShifts() {
    const qc = useQueryClient();
    const [assignOpen, setAssignOpen] = useState(false);
    const [form, setForm] = useState({ machine_id: "", shift_id: "", employee_id: "", role: "Operator", assigned_date: todayISO() });

    const { data: shifts = [] } = useQuery({ queryKey: ["dcp-shifts"], queryFn: fetchDCPShifts });
    const { data: machines = [] } = useQuery({ queryKey: ["dcp-machines"], queryFn: () => fetchDCPMachines({ active_only: true }) });
    const { data: hrEmps = [] } = useQuery({ queryKey: ["dcp-hr-emps"], queryFn: fetchDCPHREmployees });
    const { data: assignments = [] } = useQuery({ queryKey: ["dcp-assignments"], queryFn: fetchDCPAssignments });

    const shiftMut = useMutation({
        mutationFn: ({ id, body }) => updateDCPShift(id, body),
        onSuccess: () => { toast.success("Shift timing updated."); qc.invalidateQueries({ queryKey: ["dcp-shifts"] }); },
        onError: (e) => toast.error(e.message),
    });

    const assignMut = useMutation({
        mutationFn: createDCPAssignment,
        onSuccess: () => { toast.success("Employee assigned."); qc.invalidateQueries({ queryKey: ["dcp-assignments"] }); setAssignOpen(false); },
        onError: (e) => toast.error(e.message),
    });

    const delMut = useMutation({
        mutationFn: deleteDCPAssignment,
        onSuccess: () => { toast.success("Assignment removed."); qc.invalidateQueries({ queryKey: ["dcp-assignments"] }); },
        onError: (e) => toast.error(e.message),
    });

    return (
        <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
                {shifts.map((s) => (
                    <div key={s.id} className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
                        <div className="flex items-center gap-2 font-bold text-slate-900"><Clock className="h-4 w-4 text-amber-600" /> {s.shift_name}</div>
                        <div className="grid grid-cols-2 gap-3 text-xs">
                            <label className="space-y-1"><span className="font-semibold">Start Time</span><input type="time" defaultValue={s.start_time} onBlur={(e) => shiftMut.mutate({ id: s.id, body: { ...s, start_time: e.target.value } })} className="h-9 w-full rounded-md border px-2" /></label>
                            <label className="space-y-1"><span className="font-semibold">End Time</span><input type="time" defaultValue={s.end_time} onBlur={(e) => shiftMut.mutate({ id: s.id, body: { ...s, end_time: e.target.value } })} className="h-9 w-full rounded-md border px-2" /></label>
                        </div>
                    </div>
                ))}
            </div>

            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                <div className="border-b bg-slate-50 px-4 py-3 flex items-center justify-between">
                    <div className="font-bold text-sm text-slate-900 flex items-center gap-2"><Users className="h-4 w-4 text-blue-600" /> HR Employee-Machine Assignments</div>
                    <Button size="sm" onClick={() => setAssignOpen(true)}><Plus className="mr-1.5 h-4 w-4" /> Assign Employee</Button>
                </div>
                <table className="w-full text-xs">
                    <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider"><tr><th className="px-3 py-2.5 text-left">Date</th><th className="px-3 py-2.5 text-left">Machine</th><th className="px-3 py-2.5 text-left">Shift</th><th className="px-3 py-2.5 text-left">Employee</th><th className="px-3 py-2.5 text-left">Role</th><th className="px-3 py-2.5 text-center">Action</th></tr></thead>
                    <tbody className="divide-y">
                        {assignments.length ? assignments.map((a) => (
                            <tr key={a.id}><td className="px-3 py-2">{a.assigned_date}</td><td className="px-3 py-2 font-semibold">{a.machine_name}</td><td className="px-3 py-2">{a.shift_name}</td><td className="px-3 py-2">{a.employee_name}</td><td className="px-3 py-2">{a.role}</td><td className="px-3 py-2 text-center"><Button size="sm" variant="ghost" className="h-7 px-2 text-rose-600" onClick={() => delMut.mutate(a.id)}><Trash2 className="h-3.5 w-3.5" /></Button></td></tr>
                        )) : <tr><td colSpan={6} className="p-6 text-center text-slate-400">No assignments yet.</td></tr>}
                    </tbody>
                </table>
            </div>

            <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader><DialogTitle>Assign HR Employee (DCP Anchor)</DialogTitle></DialogHeader>
                    <div className="grid gap-3 text-xs">
                        <label className="space-y-1"><span className="font-semibold">Machine *</span><select value={form.machine_id} onChange={(e) => setForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Machine --</option>{machines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.machine_name}</option>)}</select></label>
                        <label className="space-y-1"><span className="font-semibold">Shift *</span><select value={form.shift_id} onChange={(e) => setForm((f) => ({ ...f, shift_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Shift --</option>{shifts.map((s) => <option key={s.id} value={s.id}>{s.shift_name}</option>)}</select></label>
                        <label className="space-y-1"><span className="font-semibold">Employee (HR) *</span><select value={form.employee_id} onChange={(e) => setForm((f) => ({ ...f, employee_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option value="">-- Select Employee --</option>{hrEmps.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
                        <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1"><span className="font-semibold">Role *</span><select value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white"><option>Operator</option><option>Helper</option><option>Shift Incharge</option></select></label>
                            <label className="space-y-1"><span className="font-semibold">Date *</span><input type="date" value={form.assigned_date} onChange={(e) => setForm((f) => ({ ...f, assigned_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" /></label>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setAssignOpen(false)}>Cancel</Button>
                        <Button disabled={assignMut.isPending} onClick={() => assignMut.mutate({ ...form, machine_id: Number(form.machine_id), shift_id: Number(form.shift_id), employee_id: Number(form.employee_id) })}>Save Assignment</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
