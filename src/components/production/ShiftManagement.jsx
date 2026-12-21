import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    createProdAssignment,
    deactivateProdAssignment,
    fetchProdAssignments,
    fetchProdHREmployees,
    fetchProdMachines,
    fetchProdShifts,
    toggleCloseProdShift,
    updateProdShift,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Clock, Lock, Plus, Trash2, Unlock, Users } from "lucide-react";
import { toast } from "sonner";

export default function ShiftManagement() {
    const qc = useQueryClient();
    const [assignForm, setAssignForm] = useState({ employee_id: "", machine_id: "", shift_id: "", role_type: "Operator" });

    const { data: shifts = [] } = useQuery({ queryKey: ["prod-shifts"], queryFn: fetchProdShifts });
    const { data: hrEmps = [] } = useQuery({ queryKey: ["prod-hr-emps"], queryFn: fetchProdHREmployees });
    const { data: machines = [] } = useQuery({ queryKey: ["prod-machines"], queryFn: () => fetchProdMachines({ active_only: true }) });
    const { data: assignments = [] } = useQuery({ queryKey: ["prod-assignments"], queryFn: () => fetchProdAssignments({ active_only: true }) });

    const updateShiftMut = useMutation({
        mutationFn: ({ id, body }) => updateProdShift(id, body),
        onSuccess: () => {
            toast.success("Shift updated.");
            qc.invalidateQueries({ queryKey: ["prod-shifts"] });
        },
        onError: (e) => toast.error(e.message),
    });

    const closeShiftMut = useMutation({
        mutationFn: ({ id, reopen }) => toggleCloseProdShift(id, reopen),
        onSuccess: () => {
            toast.success("Shift status updated.");
            qc.invalidateQueries({ queryKey: ["prod-shifts"] });
        },
        onError: (e) => toast.error(e.message),
    });

    const assignMut = useMutation({
        mutationFn: createProdAssignment,
        onSuccess: () => {
            toast.success("Employee assigned to machine & shift.");
            qc.invalidateQueries({ queryKey: ["prod-assignments"] });
            setAssignForm({ employee_id: "", machine_id: "", shift_id: "", role_type: "Operator" });
        },
        onError: (e) => toast.error(e.message),
    });

    const unassignMut = useMutation({
        mutationFn: deactivateProdAssignment,
        onSuccess: () => {
            toast.success("Assignment removed.");
            qc.invalidateQueries({ queryKey: ["prod-assignments"] });
        },
        onError: (e) => toast.error(e.message),
    });

    return (
        <div className="space-y-6">
            {/* Shifts Configuration */}
            <div className="grid gap-4 md:grid-cols-2">
                {shifts.map((sh) => (
                    <div key={sh.id} className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Clock className="h-4 w-4 text-amber-600" />
                                <h3 className="text-sm font-bold text-slate-900">{sh.shift_name}</h3>
                            </div>
                            <Button
                                size="sm"
                                variant={sh.is_closed ? "outline" : "destructive"}
                                onClick={() => closeShiftMut.mutate({ id: sh.id, reopen: sh.is_closed })}
                            >
                                {sh.is_closed ? <><Unlock className="mr-1 h-3.5 w-3.5" /> Reopen Shift</> : <><Lock className="mr-1 h-3.5 w-3.5" /> Close Shift</>}
                            </Button>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-xs">
                            <label className="space-y-1">
                                <span className="font-semibold">Start Time</span>
                                <input
                                    type="time"
                                    defaultValue={sh.start_time}
                                    onBlur={(e) => updateShiftMut.mutate({ id: sh.id, body: { shift_name: sh.shift_name, start_time: e.target.value, end_time: sh.end_time, incharge_employee_id: sh.incharge_employee_id, is_active: sh.is_active } })}
                                    className="h-8 w-full rounded border px-2"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">End Time</span>
                                <input
                                    type="time"
                                    defaultValue={sh.end_time}
                                    onBlur={(e) => updateShiftMut.mutate({ id: sh.id, body: { shift_name: sh.shift_name, start_time: sh.start_time, end_time: e.target.value, incharge_employee_id: sh.incharge_employee_id, is_active: sh.is_active } })}
                                    className="h-8 w-full rounded border px-2"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Shift Incharge (HR)</span>
                                <select
                                    value={sh.incharge_employee_id || ""}
                                    onChange={(e) => updateShiftMut.mutate({ id: sh.id, body: { shift_name: sh.shift_name, start_time: sh.start_time, end_time: sh.end_time, incharge_employee_id: e.target.value ? Number(e.target.value) : null, is_active: sh.is_active } })}
                                    className="h-8 w-full rounded border px-1.5 bg-white"
                                >
                                    <option value="">-- Select --</option>
                                    {hrEmps.map((em) => <option key={em.id} value={em.id}>{em.name}</option>)}
                                </select>
                            </label>
                        </div>
                    </div>
                ))}
            </div>

            {/* Employee - Machine Assignment (from HR Employees) */}
            <div className="rounded-xl border bg-white p-4 shadow-sm space-y-4">
                <div className="flex items-center gap-2 border-b pb-2">
                    <Users className="h-4 w-4 text-blue-600" />
                    <h3 className="text-sm font-bold text-slate-900">Employee / Machine Assignment (Fetched from HR Department)</h3>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs items-end">
                    <label className="space-y-1">
                        <span className="font-semibold">HR Employee *</span>
                        <select value={assignForm.employee_id} onChange={(e) => setAssignForm((f) => ({ ...f, employee_id: e.target.value }))} className="h-9 w-full rounded border px-2 bg-white">
                            <option value="">-- Select Employee --</option>
                            {hrEmps.map((em) => <option key={em.id} value={em.id}>{em.name} ({em.employee_code})</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Machine *</span>
                        <select value={assignForm.machine_id} onChange={(e) => setAssignForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded border px-2 bg-white">
                            <option value="">-- Select Machine --</option>
                            {machines.map((m) => <option key={m.id} value={m.id}>{m.machine_name}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Shift *</span>
                        <select value={assignForm.shift_id} onChange={(e) => setAssignForm((f) => ({ ...f, shift_id: e.target.value }))} className="h-9 w-full rounded border px-2 bg-white">
                            <option value="">-- Select Shift --</option>
                            {shifts.map((s) => <option key={s.id} value={s.id}>{s.shift_name}</option>)}
                        </select>
                    </label>
                    <label className="space-y-1">
                        <span className="font-semibold">Role</span>
                        <select value={assignForm.role_type} onChange={(e) => setAssignForm((f) => ({ ...f, role_type: e.target.value }))} className="h-9 w-full rounded border px-2 bg-white">
                            {["Operator", "Helper", "Supervisor"].map((r) => <option key={r} value={r}>{r}</option>)}
                        </select>
                    </label>
                    <Button
                        size="sm"
                        disabled={assignMut.isPending || !assignForm.employee_id || !assignForm.machine_id || !assignForm.shift_id}
                        onClick={() => assignMut.mutate({
                            employee_id: Number(assignForm.employee_id),
                            machine_id: Number(assignForm.machine_id),
                            shift_id: Number(assignForm.shift_id),
                            role_type: assignForm.role_type,
                        })}
                    >
                        <Plus className="mr-1 h-4 w-4" /> Assign
                    </Button>
                </div>

                <div className="overflow-x-auto border rounded-lg">
                    <table className="w-full text-xs">
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                            <tr>
                                <th className="px-3 py-2.5 text-left">Employee Code</th>
                                <th className="px-3 py-2.5 text-left">Employee Name</th>
                                <th className="px-3 py-2.5 text-left">Designation</th>
                                <th className="px-3 py-2.5 text-left">Machine Name</th>
                                <th className="px-3 py-2.5 text-left">Shift</th>
                                <th className="px-3 py-2.5 text-center">Role</th>
                                <th className="px-3 py-2.5 text-center">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {assignments.length ? assignments.map((a) => (
                                <tr key={a.id} className="hover:bg-slate-50">
                                    <td className="px-3 py-2 font-mono">{a.employee_code}</td>
                                    <td className="px-3 py-2 font-semibold">{a.employee_name}</td>
                                    <td className="px-3 py-2">{a.designation || "—"}</td>
                                    <td className="px-3 py-2 font-semibold">{a.machine_name}</td>
                                    <td className="px-3 py-2">{a.shift_name}</td>
                                    <td className="px-3 py-2 text-center">{a.role_type}</td>
                                    <td className="px-3 py-2 text-center">
                                        <Button size="sm" variant="ghost" className="text-rose-600" onClick={() => unassignMut.mutate(a.id)}>
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
                                    </td>
                                </tr>
                            )) : (
                                <tr><td colSpan={7} className="p-6 text-center text-slate-400">No active employee-machine assignments.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}
