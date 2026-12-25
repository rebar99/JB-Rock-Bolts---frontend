import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
    createDCPMachineActivity,
    createMachineActivity,
    createMPMachineActivity,
    updateDCPMachineActivity,
    updateMachineActivity,
    updateMPMachineActivity,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

const MODAL_API = {
    coupler: { create: createMachineActivity, update: updateMachineActivity, invalidate: [["prod-machines"], ["prod-machine-activities"]] },
    micropile: { create: createMPMachineActivity, update: updateMPMachineActivity, invalidate: [["mp-machines"], ["mp-machine-activities"]] },
    dcp: { create: createDCPMachineActivity, update: updateDCPMachineActivity, invalidate: [["dcp-machines"], ["dcp-machine-activities"]] },
};

const todayISO = () => new Date().toISOString().slice(0, 10);

const calcHoursDiff = (fromTime, toTime) => {
    if (!fromTime || !toTime || !fromTime.includes(":") || !toTime.includes(":")) return "";
    const [fh, fm] = fromTime.split(":").map(Number);
    const [th, tm] = toTime.split(":").map(Number);
    let diffMins = (th * 60 + tm) - (fh * 60 + fm);
    if (diffMins < 0) diffMins += 24 * 60; // overnight shift support
    return String(Math.round((diffMins / 60) * 100) / 100);
};

const buildInitialForm = (machine, activity) => ({
    activity_date: activity?.activity_date || todayISO(),
    shift: activity?.shift || "Day Shift",
    start_time: activity?.start_time || "",
    stop_time: activity?.stop_time || "",
    operator_name: activity?.operator_name || "",
    running_hours: activity ? String(activity.running_hours ?? 0) : "",
    breaktime_hours: activity ? String(activity.breaktime_hours ?? 0) : "0",
    production_qty: activity ? String(activity.production_qty ?? 0) : "",
    production_unit: activity?.production_unit || "Nos",
    machine_status: activity?.machine_status || "Running",
    downtime_reason: activity?.downtime_reason || "",
    maintenance_details: activity?.maintenance_details || "",
    remarks: activity?.remarks || "",
});

export default function MachineDailyActivityModal({ open, onOpenChange, machine, editingActivity = null, workspace = "coupler" }) {
    const qc = useQueryClient();
    const apiCfg = MODAL_API[workspace] || MODAL_API.coupler;
    const [form, setForm] = useState(() => buildInitialForm(machine, editingActivity));

    useEffect(() => {
        if (open) {
            setForm(buildInitialForm(machine, editingActivity));
        }
    }, [open, machine, editingActivity]);

    const saveMut = useMutation({
        mutationFn: (payload) =>
            editingActivity
                ? apiCfg.update(editingActivity.id, payload)
                : apiCfg.create(payload),
        onSuccess: () => {
            toast.success(editingActivity ? "Daily activity updated." : "Daily activity saved.");
            apiCfg.invalidate.forEach((qk) => qc.invalidateQueries({ queryKey: qk }));
            onOpenChange(false);
        },
        onError: (e) => toast.error(e.message || "Failed to save daily activity."),
    });

    const handleBreakdownTimeChange = (field, value) => {
        setForm((prev) => {
            const next = { ...prev, [field]: value };
            const calc = calcHoursDiff(
                field === "start_time" ? value : prev.start_time,
                field === "stop_time" ? value : prev.stop_time
            );
            if (calc !== "") {
                next.breaktime_hours = calc;
            }
            return next;
        });
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!machine?.id) return;
        if (!form.activity_date) {
            toast.error("Date is required.");
            return;
        }
        if (!form.operator_name.trim()) {
            toast.error("Operator name is required.");
            return;
        }

        const isRunning = form.machine_status === "Running";
        const isMaintenance = form.machine_status === "Maintenance";
        const isBreakdown = form.machine_status === "Breakdown";

        let runHrs = 0;
        let breakHrs = 0;
        let prodQty = 0;

        if (isRunning) {
            runHrs = form.running_hours === "" ? 0 : Number(form.running_hours);
            breakHrs = form.breaktime_hours === "" ? 0 : Number(form.breaktime_hours);
            prodQty = form.production_qty === "" ? 0 : Number(form.production_qty);
            if (!Number.isFinite(runHrs) || runHrs < 0 || !Number.isFinite(breakHrs) || breakHrs < 0 || !Number.isFinite(prodQty) || prodQty < 0) {
                toast.error("Running Hours, Breaktime, and Production Quantity must be valid non-negative numbers.");
                return;
            }
        } else if (isBreakdown) {
            if (!form.start_time) {
                toast.error("Please select Breakdown From time.");
                return;
            }
            if (!form.downtime_reason.trim()) {
                toast.error("Please enter Breakdown Reason.");
                return;
            }
            const autoCalc = form.stop_time ? calcHoursDiff(form.start_time, form.stop_time) : "0";
            breakHrs = form.breaktime_hours === "" ? Number(autoCalc || 0) : Number(form.breaktime_hours);
            if (!Number.isFinite(breakHrs) || breakHrs < 0) {
                toast.error("Breaktime must be a valid non-negative number.");
                return;
            }
        } else if (isMaintenance) {
            if (!form.maintenance_details.trim()) {
                toast.error("Please enter Maintenance Details (what maintenance was performed).");
                return;
            }
            breakHrs = form.breaktime_hours === "" ? 0 : Number(form.breaktime_hours);
        } else {
            breakHrs = form.breaktime_hours === "" ? 0 : Number(form.breaktime_hours);
        }

        saveMut.mutate({
            machine_id: machine.id,
            activity_date: form.activity_date,
            shift: form.shift,
            start_time: isBreakdown ? form.start_time || null : null,
            stop_time: isBreakdown ? form.stop_time || null : null,
            operator_name: form.operator_name.trim(),
            running_hours: runHrs,
            breaktime_hours: breakHrs,
            production_qty: prodQty,
            production_unit: form.production_unit,
            machine_status: form.machine_status,
            downtime_reason: (isBreakdown || form.machine_status === "Idle") ? (form.downtime_reason.trim() || null) : null,
            maintenance_details: isMaintenance ? (form.maintenance_details.trim() || null) : null,
            remarks: form.remarks.trim() || null,
        });
    };

    const status = form.machine_status;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-6">
                <DialogHeader className="border-b pb-3">
                    <DialogTitle className="text-xl font-bold text-slate-900">
                        {editingActivity ? "Edit Daily Machine Activity" : "Add Daily Machine Activity"}
                    </DialogTitle>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-5 pt-1">
                    {/* Auto-filled Machine Info + Date */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 rounded-xl border bg-slate-50/80 p-4">
                        <label className="space-y-1.5 block">
                            <span className="text-xs font-semibold text-slate-700 block">Date *</span>
                            <input
                                type="date"
                                value={form.activity_date}
                                onChange={(e) => setForm((f) => ({ ...f, activity_date: e.target.value }))}
                                className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                required
                            />
                        </label>
                        <label className="space-y-1.5 block">
                            <span className="text-xs font-semibold text-slate-700 block">Machine Category</span>
                            <input
                                type="text"
                                value={machine?.machine_type || machine?.category_label || machine?.category || ""}
                                readOnly
                                className="h-10 w-full rounded-md border bg-slate-100 px-3 text-sm text-slate-700"
                            />
                        </label>
                        <label className="space-y-1.5 block">
                            <span className="text-xs font-semibold text-slate-700 block">Machine Name</span>
                            <input
                                type="text"
                                value={machine?.machine_name || ""}
                                readOnly
                                className="h-10 w-full rounded-md border bg-slate-100 px-3 text-sm font-semibold text-slate-900"
                            />
                        </label>
                        <label className="space-y-1.5 block">
                            <span className="text-xs font-semibold text-slate-700 block">Machine Code</span>
                            <input
                                type="text"
                                value={machine?.machine_code || ""}
                                readOnly
                                className="h-10 w-full rounded-md border bg-slate-100 px-3 text-sm font-mono text-slate-700"
                            />
                        </label>
                    </div>

                    {/* Shift, Operator & Machine Status */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <label className="space-y-1.5 block">
                            <span className="text-xs font-semibold text-slate-700 block">Shift *</span>
                            <select
                                value={form.shift}
                                onChange={(e) => setForm((f) => ({ ...f, shift: e.target.value }))}
                                className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                            >
                                <option value="Day Shift">Day Shift</option>
                                <option value="Night Shift">Night Shift</option>
                            </select>
                        </label>
                        <label className="space-y-1.5 block">
                            <span className="text-xs font-semibold text-slate-700 block">Operator *</span>
                            <input
                                type="text"
                                value={form.operator_name}
                                onChange={(e) => setForm((f) => ({ ...f, operator_name: e.target.value }))}
                                placeholder="Enter operator name"
                                className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                required
                            />
                        </label>
                        <label className="space-y-1.5 block">
                            <span className="text-xs font-semibold text-slate-700 block">Machine Status *</span>
                            <select
                                value={form.machine_status}
                                onChange={(e) => setForm((f) => ({ ...f, machine_status: e.target.value }))}
                                className="h-10 w-full rounded-md border bg-white px-3 text-sm font-medium"
                            >
                                <option value="Running">Running</option>
                                <option value="Idle">Idle</option>
                                <option value="Maintenance">Maintenance</option>
                                <option value="Breakdown">Breakdown</option>
                            </select>
                        </label>
                    </div>

                    {/* Conditional Fields by Machine Status */}
                    {status === "Running" && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4">
                            <label className="space-y-1.5 block">
                                <span className="text-xs font-semibold text-slate-700 block whitespace-nowrap">Total Running Hours *</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={form.running_hours}
                                    onChange={(e) => setForm((f) => ({ ...f, running_hours: e.target.value }))}
                                    placeholder="e.g. 8"
                                    className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                    required
                                />
                            </label>
                            <label className="space-y-1.5 block">
                                <span className="text-xs font-semibold text-slate-700 block whitespace-nowrap">Total Breaktime (hrs) *</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={form.breaktime_hours}
                                    onChange={(e) => setForm((f) => ({ ...f, breaktime_hours: e.target.value }))}
                                    placeholder="e.g. 1"
                                    className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                    required
                                />
                            </label>
                            <label className="space-y-1.5 block">
                                <span className="text-xs font-semibold text-slate-700 block whitespace-nowrap">Production Quantity *</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={form.production_qty}
                                    onChange={(e) => setForm((f) => ({ ...f, production_qty: e.target.value }))}
                                    placeholder="e.g. 500"
                                    className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                    required
                                />
                            </label>
                            <label className="space-y-1.5 block">
                                <span className="text-xs font-semibold text-slate-700 block whitespace-nowrap">Production Unit *</span>
                                <select
                                    value={form.production_unit}
                                    onChange={(e) => setForm((f) => ({ ...f, production_unit: e.target.value }))}
                                    className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                >
                                    <option value="Nos">Nos</option>
                                    <option value="Kg">Kg</option>
                                    <option value="Mtr">Mtr</option>
                                </select>
                            </label>
                        </div>
                    )}

                    {status === "Maintenance" && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                            <label className="sm:col-span-2 space-y-1.5 block">
                                <span className="text-xs font-semibold text-slate-700 block">Maintenance Details (What was done) *</span>
                                <input
                                    type="text"
                                    value={form.maintenance_details}
                                    onChange={(e) => setForm((f) => ({ ...f, maintenance_details: e.target.value }))}
                                    placeholder="Describe maintenance work performed..."
                                    className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                    required
                                />
                            </label>
                            <label className="space-y-1.5 block">
                                <span className="text-xs font-semibold text-slate-700 block whitespace-nowrap">Maintenance Duration (hrs)</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={form.breaktime_hours}
                                    onChange={(e) => setForm((f) => ({ ...f, breaktime_hours: e.target.value }))}
                                    placeholder="e.g. 2"
                                    className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                />
                            </label>
                        </div>
                    )}

                    {status === "Breakdown" && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl border border-rose-200 bg-rose-50/40 p-4">
                            <label className="space-y-1.5 block">
                                <span className="text-xs font-semibold text-slate-700 block">Breakdown From (Time) *</span>
                                <input
                                    type="time"
                                    value={form.start_time}
                                    onChange={(e) => handleBreakdownTimeChange("start_time", e.target.value)}
                                    className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                    required
                                />
                            </label>
                            <label className="space-y-1.5 block">
                                <span className="text-xs font-semibold text-slate-700 block">Breakdown To (Time - Optional)</span>
                                <input
                                    type="time"
                                    value={form.stop_time}
                                    onChange={(e) => handleBreakdownTimeChange("stop_time", e.target.value)}
                                    className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                />
                            </label>
                            <label className="space-y-1.5 block">
                                <span className="text-xs font-semibold text-slate-700 block whitespace-nowrap">Total Breakdown Hours</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={form.breaktime_hours}
                                    onChange={(e) => setForm((f) => ({ ...f, breaktime_hours: e.target.value }))}
                                    placeholder="Auto-calculated"
                                    className="h-10 w-full rounded-md border bg-white px-3 text-sm font-semibold text-rose-700"
                                />
                            </label>
                            <label className="sm:col-span-3 space-y-1.5 block">
                                <span className="text-xs font-semibold text-slate-700 block">Breakdown Reason *</span>
                                <input
                                    type="text"
                                    value={form.downtime_reason}
                                    onChange={(e) => setForm((f) => ({ ...f, downtime_reason: e.target.value }))}
                                    placeholder="Enter reason for machine breakdown..."
                                    className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                    required
                                />
                            </label>
                        </div>
                    )}

                    {status === "Idle" && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                            <label className="sm:col-span-2 space-y-1.5 block">
                                <span className="text-xs font-semibold text-slate-700 block">Breaktime Reason (if machine stopped)</span>
                                <input
                                    type="text"
                                    value={form.downtime_reason}
                                    onChange={(e) => setForm((f) => ({ ...f, downtime_reason: e.target.value }))}
                                    placeholder="Optional reason why machine was idle"
                                    className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                />
                            </label>
                            <label className="space-y-1.5 block">
                                <span className="text-xs font-semibold text-slate-700 block whitespace-nowrap">Idle Hours</span>
                                <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={form.breaktime_hours}
                                    onChange={(e) => setForm((f) => ({ ...f, breaktime_hours: e.target.value }))}
                                    placeholder="e.g. 2"
                                    className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                />
                            </label>
                        </div>
                    )}

                    {/* Remarks */}
                    <label className="space-y-1.5 block">
                        <span className="text-xs font-semibold text-slate-700 block">Remarks (Optional)</span>
                        <input
                            type="text"
                            value={form.remarks}
                            onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))}
                            placeholder="Optional remarks"
                            className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                        />
                    </label>

                    <DialogFooter className="border-t pt-4">
                        <Button type="button" variant="outline" className="h-10 px-5" onClick={() => onOpenChange(false)}>
                            Cancel
                        </Button>
                        <Button type="submit" disabled={saveMut.isPending} className="h-10 px-6 bg-teal-600 hover:bg-teal-700 text-white font-semibold">
                            {saveMut.isPending ? "Saving..." : (editingActivity ? "Update Daily Record" : "Save Daily Record")}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
