import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    deleteDCPMachineActivity,
    deleteMachineActivity,
    deleteMPMachineActivity,
    fetchDCPMachineActivities,
    fetchMachineActivities,
    fetchMPMachineActivities,
} from "@/lib/api";

const DETAILS_CFG = {
    coupler: {
        fetchFn: fetchMachineActivities,
        deleteFn: deleteMachineActivity,
        actKey: "prod-machine-activities",
        machKey: "prod-machines",
        basePath: "/production/machines",
    },
    micropile: {
        fetchFn: fetchMPMachineActivities,
        deleteFn: deleteMPMachineActivity,
        actKey: "mp-machine-activities",
        machKey: "mp-machines",
        basePath: "/production/micropile/machines",
    },
    dcp: {
        fetchFn: fetchDCPMachineActivities,
        deleteFn: deleteDCPMachineActivity,
        actKey: "dcp-machine-activities",
        machKey: "dcp-machines",
        basePath: "/production/dcp/machines",
    },
};
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeft, Calendar, ClipboardPlus, Cog, Eye, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import MachineDailyActivityModal from "@/components/production/MachineDailyActivityModal";
import { FilterableHeader } from "@/components/FilterableHeader";
import { useResizableColumns } from "@/hooks/useResizableColumns";
import { useColumnFilters } from "@/hooks/useColumnFilters";
import { useSortableRows } from "@/hooks/useSortableRows";

const HIST_COL_WIDTHS = {
    activity_date: 120,
    shift: 115,
    operator_name: 150,
    running_hours: 135,
    breaktime_hours: 120,
    production_qty: 140,
    machine_status: 125,
    remarks: 200,
    actions: 115,
};

const pad2 = (n) => String(n).padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const fmtDate = (iso) => {
    if (!iso || !iso.includes("-")) return iso || "—";
    const [y, m, d] = iso.split("-");
    return `${d}-${m}-${y}`;
};

const getPresetRange = (preset) => {
    const now = new Date();
    const today = toISO(now);
    if (preset === "today") return { from: today, to: today };
    if (preset === "yesterday") {
        const y = new Date(now);
        y.setDate(y.getDate() - 1);
        const yIso = toISO(y);
        return { from: yIso, to: yIso };
    }
    if (preset === "week") {
        const day = now.getDay();
        const diff = day === 0 ? 6 : day - 1;
        const mon = new Date(now);
        mon.setDate(now.getDate() - diff);
        return { from: toISO(mon), to: today };
    }
    if (preset === "month") {
        const first = new Date(now.getFullYear(), now.getMonth(), 1);
        return { from: toISO(first), to: today };
    }
    return { from: "", to: "" };
};

const STATUS_BADGE = {
    Running: "bg-emerald-100 text-emerald-800",
    Idle: "bg-slate-100 text-slate-700",
    Maintenance: "bg-amber-100 text-amber-800",
    Breakdown: "bg-rose-100 text-rose-800",
};

export default function MachinePerformanceDetails({ workspace = "coupler" }) {
    const { machineId } = useParams();
    const navigate = useNavigate();
    const qc = useQueryClient();
    const cfg = DETAILS_CFG[workspace] || DETAILS_CFG.coupler;

    const [rangePreset, setRangePreset] = useState("month");
    const [customFrom, setCustomFrom] = useState(() => getPresetRange("month").from);
    const [customTo, setCustomTo] = useState(() => getPresetRange("month").to);
    const [shiftFilter, setShiftFilter] = useState("");
    const [statusFilter, setStatusFilter] = useState("");

    const [entryModalOpen, setEntryModalOpen] = useState(false);
    const [editingActivity, setEditingActivity] = useState(null);
    const [viewTarget, setViewTarget] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);

    const activeRange = useMemo(() => {
        if (rangePreset === "custom") {
            return { from: customFrom, to: customTo };
        }
        return getPresetRange(rangePreset);
    }, [rangePreset, customFrom, customTo]);

    const { data, isLoading } = useQuery({
        queryKey: [cfg.actKey, machineId, activeRange.from, activeRange.to, shiftFilter, statusFilter],
        queryFn: () =>
            cfg.fetchFn({
                machine_id: Number(machineId),
                date_from: activeRange.from || undefined,
                date_to: activeRange.to || undefined,
                shift: shiftFilter || undefined,
                status: statusFilter || undefined,
            }),
        enabled: !!machineId,
    });

    const deleteMut = useMutation({
        mutationFn: (id) => cfg.deleteFn(id),
        onSuccess: () => {
            toast.success("Daily activity record deleted.");
            setDeleteTarget(null);
            qc.invalidateQueries({ queryKey: [cfg.actKey] });
            qc.invalidateQueries({ queryKey: [cfg.machKey] });
        },
        onError: (e) => toast.error(e.message || "Failed to delete record."),
    });

    const machine = data?.machine;
    const summary = data?.summary || {};
    const activities = data?.activities || [];

    const histAccessors = useMemo(() => ({
        activity_date: (a) => fmtDate(a.activity_date),
        shift: (a) => a.shift,
        operator_name: (a) => a.operator_name || "—",
        running_hours: (a) => a.running_hours ?? 0,
        breaktime_hours: (a) => a.breaktime_hours ?? 0,
        production_qty: (a) => a.production_qty ?? 0,
        machine_status: (a) => a.machine_status,
        remarks: (a) => a.remarks || "—",
    }), []);

    const { filters: histFilters, setFilter: setHistFilter, clearAllFilters: clearHistFilters } = useColumnFilters();
    const { widths: histWidths, startResize: startHistResize } = useResizableColumns("colw:prod-machine-history-v1", HIST_COL_WIDTHS);
    const filteredActivities = useMemo(
        () =>
            activities.filter((row) =>
                Object.entries(histFilters).every(([key, allowed]) => {
                    const val = histAccessors[key]?.(row);
                    return !allowed || allowed.has(val == null || val === "" ? "—" : String(val));
                })
            ),
        [activities, histFilters, histAccessors]
    );
    const { sortedRows: sortedActivities, sortConfig: histSort, setSort: setHistSort } = useSortableRows(filteredActivities);

    const handleBack = () => {
        if (machine?.machine_type) {
            navigate(`${cfg.basePath}?category=${encodeURIComponent(machine.machine_type)}`);
        } else {
            navigate(-1);
        }
    };

    const handlePresetClick = (preset) => {
        setRangePreset(preset);
        if (preset !== "custom") {
            const r = getPresetRange(preset);
            setCustomFrom(r.from);
            setCustomTo(r.to);
        }
    };

    return (
        <div className="space-y-5">
            {/* Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <Button size="sm" variant="outline" onClick={handleBack}>
                        <ArrowLeft className="mr-1.5 h-4 w-4" /> Back to Machines
                    </Button>
                    <div>
                        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                            <Cog className="h-5 w-5 text-amber-600" />
                            Machine Performance Details
                        </h2>
                        <p className="text-xs text-muted-foreground">
                            Complete daily running hours, downtime, and production history
                        </p>
                    </div>
                </div>

                {machine && (
                    <Button
                        size="sm"
                        className="bg-teal-600 hover:bg-teal-700 text-white"
                        onClick={() => {
                            setEditingActivity(null);
                            setEntryModalOpen(true);
                        }}
                    >
                        <ClipboardPlus className="mr-1.5 h-4 w-4" /> Add Daily Record
                    </Button>
                )}
            </div>

            {/* A. Machine Overview */}
            {machine && (
                <Card>
                    <CardContent className="p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
                                <div>
                                    <span className="text-muted-foreground block">Machine Name</span>
                                    <span className="text-sm font-bold text-slate-900">{machine.machine_name}</span>
                                </div>
                                <div>
                                    <span className="text-muted-foreground block">Machine Code</span>
                                    <span className="font-mono font-semibold text-slate-800">{machine.machine_code}</span>
                                </div>
                                <div>
                                    <span className="text-muted-foreground block">Category</span>
                                    <span className="font-semibold text-slate-800">{machine.machine_type}</span>
                                </div>
                                <div>
                                    <span className="text-muted-foreground block">Capacity</span>
                                    <span className="font-semibold text-slate-800">{machine.capacity || "—"}</span>
                                </div>
                                <div>
                                    <span className="text-muted-foreground block">Location</span>
                                    <span className="font-semibold text-slate-800">{machine.location || "—"}</span>
                                </div>
                            </div>
                            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${STATUS_BADGE[machine.status] || "bg-slate-100 text-slate-700"}`}>
                                {machine.status}
                            </span>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* C. Filters */}
            <Card>
                <CardContent className="p-3.5 flex flex-wrap items-center gap-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                        {[
                            { key: "today", label: "Today" },
                            { key: "yesterday", label: "Yesterday" },
                            { key: "week", label: "This Week" },
                            { key: "month", label: "This Month" },
                            { key: "all", label: "All Time" },
                            { key: "custom", label: "Custom Date Range" },
                        ].map((p) => (
                            <button
                                key={p.key}
                                type="button"
                                onClick={() => handlePresetClick(p.key)}
                                className={`rounded-md px-2.5 py-1.5 font-semibold border transition ${
                                    rangePreset === p.key
                                        ? "bg-slate-900 text-white border-slate-900"
                                        : "bg-white text-slate-700 hover:bg-slate-100"
                                }`}
                            >
                                {p.label}
                            </button>
                        ))}
                    </div>

                    {rangePreset === "custom" && (
                        <div className="flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                            <input
                                type="date"
                                value={customFrom}
                                onChange={(e) => setCustomFrom(e.target.value)}
                                className="h-8 rounded-md border bg-white px-2 text-xs"
                            />
                            <span className="text-muted-foreground">to</span>
                            <input
                                type="date"
                                value={customTo}
                                onChange={(e) => setCustomTo(e.target.value)}
                                className="h-8 rounded-md border bg-white px-2 text-xs"
                            />
                        </div>
                    )}

                    <div className="flex items-center gap-2 ml-auto">
                        <select
                            value={shiftFilter}
                            onChange={(e) => setShiftFilter(e.target.value)}
                            className="h-8 rounded-md border bg-white px-2 text-xs"
                        >
                            <option value="">All Shifts</option>
                            <option value="Day Shift">Day Shift</option>
                            <option value="Night Shift">Night Shift</option>
                        </select>

                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value)}
                            className="h-8 rounded-md border bg-white px-2 text-xs"
                        >
                            <option value="">All Status</option>
                            <option value="Running">Running</option>
                            <option value="Idle">Idle</option>
                            <option value="Maintenance">Maintenance</option>
                            <option value="Breakdown">Breakdown</option>
                        </select>
                    </div>
                </CardContent>
            </Card>

            {/* B. Daily Activity History Table */}
            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                {Object.keys(histFilters).length > 0 && (
                    <div className="border-b bg-slate-50 px-4 py-2 flex items-center justify-end">
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={clearHistFilters}>
                            Clear Column Filters
                        </Button>
                    </div>
                )}
                <div className="overflow-x-auto">
                    <table className="w-full table-fixed text-xs" style={{ minWidth: Object.values(histWidths).reduce((a, b) => a + b, 0) }}>
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                            <tr>
                                <FilterableHeader label="Date" columnKey="activity_date" type="date" accessor={histAccessors.activity_date} sortConfig={histSort} setSort={setHistSort} width={histWidths.activity_date} onResizeStart={startHistResize("activity_date")} rows={activities} filterValue={histFilters.activity_date} onApplyFilter={setHistFilter} className="px-3 py-3" />
                                <FilterableHeader label="Shift" columnKey="shift" accessor={histAccessors.shift} sortConfig={histSort} setSort={setHistSort} width={histWidths.shift} onResizeStart={startHistResize("shift")} rows={activities} filterValue={histFilters.shift} onApplyFilter={setHistFilter} className="px-3 py-3" />
                                <FilterableHeader label="Operator" columnKey="operator_name" accessor={histAccessors.operator_name} sortConfig={histSort} setSort={setHistSort} width={histWidths.operator_name} onResizeStart={startHistResize("operator_name")} rows={activities} filterValue={histFilters.operator_name} onApplyFilter={setHistFilter} className="px-3 py-3" />
                                <FilterableHeader label="Running Hours" columnKey="running_hours" type="number" accessor={histAccessors.running_hours} sortConfig={histSort} setSort={setHistSort} width={histWidths.running_hours} onResizeStart={startHistResize("running_hours")} rows={activities} filterValue={histFilters.running_hours} onApplyFilter={setHistFilter} className="px-3 py-3" />
                                <FilterableHeader label="Breaktime" columnKey="breaktime_hours" type="number" accessor={histAccessors.breaktime_hours} sortConfig={histSort} setSort={setHistSort} width={histWidths.breaktime_hours} onResizeStart={startHistResize("breaktime_hours")} rows={activities} filterValue={histFilters.breaktime_hours} onApplyFilter={setHistFilter} className="px-3 py-3" />
                                <FilterableHeader label="Production Qty" columnKey="production_qty" type="number" accessor={histAccessors.production_qty} sortConfig={histSort} setSort={setHistSort} width={histWidths.production_qty} onResizeStart={startHistResize("production_qty")} rows={activities} filterValue={histFilters.production_qty} onApplyFilter={setHistFilter} className="px-3 py-3" />
                                <FilterableHeader label="Status" columnKey="machine_status" accessor={histAccessors.machine_status} sortConfig={histSort} setSort={setHistSort} width={histWidths.machine_status} onResizeStart={startHistResize("machine_status")} rows={activities} filterValue={histFilters.machine_status} onApplyFilter={setHistFilter} className="px-3 py-3" />
                                <FilterableHeader label="Remarks" columnKey="remarks" accessor={histAccessors.remarks} sortConfig={histSort} setSort={setHistSort} width={histWidths.remarks} onResizeStart={startHistResize("remarks")} rows={activities} filterValue={histFilters.remarks} onApplyFilter={setHistFilter} className="px-3 py-3" />
                                <th style={{ width: histWidths.actions }} className="relative px-3 py-3 text-center select-none">
                                    Actions
                                    <span onMouseDown={startHistResize("actions")} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40" />
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {isLoading ? (
                                <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">Loading machine activity history...</td></tr>
                            ) : sortedActivities.length === 0 ? (
                                <tr><td colSpan={9} className="p-8 text-center text-muted-foreground">No daily activity records found for the selected filters.</td></tr>
                            ) : (
                                sortedActivities.map((act) => (
                                    <tr key={act.id} className="hover:bg-slate-50">
                                        <td className="px-3 py-2.5 text-center font-medium whitespace-nowrap">{fmtDate(act.activity_date)}</td>
                                        <td className="px-3 py-2.5 text-center whitespace-nowrap">{act.shift}</td>
                                        <td className="px-3 py-2.5 text-center whitespace-nowrap">{act.operator_name || "—"}</td>
                                        <td className="px-3 py-2.5 text-center font-semibold text-emerald-700 tabular-nums">{act.running_hours} hrs</td>
                                        <td className="px-3 py-2.5 text-center font-semibold text-rose-700 tabular-nums">{act.breaktime_hours} hrs</td>
                                        <td className="px-3 py-2.5 text-center font-bold tabular-nums">{act.production_qty} {act.production_unit}</td>
                                        <td className="px-3 py-2.5 text-center">
                                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[act.machine_status] || "bg-slate-100 text-slate-700"}`}>
                                                {act.machine_status}
                                            </span>
                                        </td>
                                        <td className="px-3 py-2.5 text-center max-w-[200px] truncate" title={act.remarks || ""}>{act.remarks || "—"}</td>
                                        <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                            <div className="inline-flex items-center gap-1">
                                                <Button size="icon" variant="ghost" className="h-7 w-7" title="View Details" onClick={() => setViewTarget(act)}>
                                                    <Eye className="h-3.5 w-3.5 text-slate-700" />
                                                </Button>
                                                <Button
                                                    size="icon"
                                                    variant="ghost"
                                                    className="h-7 w-7"
                                                    title="Edit"
                                                    onClick={() => {
                                                        setEditingActivity(act);
                                                        setEntryModalOpen(true);
                                                    }}
                                                >
                                                    <Pencil className="h-3.5 w-3.5 text-blue-600" />
                                                </Button>
                                                <Button
                                                    size="icon"
                                                    variant="ghost"
                                                    className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                                    title="Delete"
                                                    onClick={() => setDeleteTarget(act)}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Add / Edit Daily Activity Modal */}
            <MachineDailyActivityModal
                open={entryModalOpen}
                onOpenChange={(o) => {
                    setEntryModalOpen(o);
                    if (!o) setEditingActivity(null);
                }}
                machine={machine}
                editingActivity={editingActivity}
                workspace={workspace}
            />

            {/* View Details Dialog */}
            <Dialog open={!!viewTarget} onOpenChange={(o) => !o && setViewTarget(null)}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Daily Activity Details — {fmtDate(viewTarget?.activity_date)}</DialogTitle>
                    </DialogHeader>
                    {viewTarget && (
                        <div className="grid grid-cols-2 gap-3 text-xs">
                            <div><span className="text-muted-foreground block">Machine</span><span className="font-semibold">{viewTarget.machine_name} ({viewTarget.machine_code})</span></div>
                            <div><span className="text-muted-foreground block">Category</span><span className="font-semibold">{viewTarget.machine_type}</span></div>
                            <div><span className="text-muted-foreground block">Shift</span><span className="font-semibold">{viewTarget.shift}</span></div>
                            <div><span className="text-muted-foreground block">Operator</span><span className="font-semibold">{viewTarget.operator_name}</span></div>
                            <div><span className="text-muted-foreground block">Status</span><span className="font-semibold">{viewTarget.machine_status}</span></div>
                            {(viewTarget.start_time || viewTarget.stop_time) && (
                                <div><span className="text-muted-foreground block">Breakdown Time</span><span className="font-semibold text-rose-700">{viewTarget.start_time || "—"} – {viewTarget.stop_time || "Ongoing"}</span></div>
                            )}
                            <div><span className="text-muted-foreground block">Running Hours</span><span className="font-semibold text-emerald-700">{viewTarget.running_hours} hrs</span></div>
                            <div><span className="text-muted-foreground block">Breaktime</span><span className="font-semibold text-rose-700">{viewTarget.breaktime_hours} hrs</span></div>
                            <div><span className="text-muted-foreground block">Production</span><span className="font-bold text-sm">{viewTarget.production_qty} {viewTarget.production_unit}</span></div>
                            <div className="col-span-2"><span className="text-muted-foreground block">Breaktime Reason</span><span>{viewTarget.downtime_reason || "—"}</span></div>
                            <div className="col-span-2"><span className="text-muted-foreground block">Maintenance Details</span><span>{viewTarget.maintenance_details || "—"}</span></div>
                            <div className="col-span-2"><span className="text-muted-foreground block">Remarks</span><span>{viewTarget.remarks || "—"}</span></div>
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setViewTarget(null)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Dialog */}
            <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Confirm Delete Daily Record</DialogTitle>
                    </DialogHeader>
                    <p className="text-sm text-muted-foreground">
                        Are you sure you want to delete the daily activity record for <strong>{fmtDate(deleteTarget?.activity_date)}</strong> ({deleteTarget?.shift})?
                    </p>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
                        <Button
                            variant="destructive"
                            disabled={deleteMut.isPending}
                            onClick={() => deleteMut.mutate(deleteTarget.id)}
                        >
                            {deleteMut.isPending ? "Deleting..." : "Delete"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
