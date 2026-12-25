import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
    createProdDowntime,
    createProdMachine,
    deleteMachineCategory,
    deleteProdMachine,
    fetchProdDowntime,
    fetchProdMachines,
    fetchProdSettings,
    fetchProdShifts,
    renameMachineCategory,
    updateProdMachine,
    updateProdSettings,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowLeft, ChevronRight, ClipboardPlus, Cog, Eye, Pencil, Plus, Trash2, Wrench } from "lucide-react";
import { toast } from "sonner";
import MachineDailyActivityModal from "@/components/production/MachineDailyActivityModal";
import { FilterableHeader } from "@/components/FilterableHeader";
import { useResizableColumns } from "@/hooks/useResizableColumns";
import { useColumnFilters } from "@/hooks/useColumnFilters";
import { useSortableRows } from "@/hooks/useSortableRows";

const CAT_COL_WIDTHS = {
    sno: 70,
    category: 260,
    total: 140,
    running: 120,
    idle: 110,
    breakdown: 200,
    open: 110,
};

const CAT_ACCESSORS = {
    category: (r) => r.category,
    total: (r) => r.total,
    running: (r) => r.running,
    idle: (r) => r.idle,
    breakdown: (r) => r.breakdown,
};

const MACH_COL_WIDTHS = {
    sno: 65,
    machine_code: 100,
    machine_name: 170,
    machine_type: 170,
    total_running_hours: 150,
    total_breaktime_hours: 145,
    total_production_qty: 150,
    status: 130,
    breakdown: 135,
    action: 260,
};

const MACH_ACCESSORS = {
    machine_code: (m) => m.machine_code,
    machine_name: (m) => m.machine_name,
    machine_type: (m) => m.machine_type,
    total_running_hours: (m) => m.total_running_hours ?? 0,
    total_breaktime_hours: (m) => m.total_breaktime_hours ?? 0,
    total_production_qty: (m) => m.total_production_qty ?? 0,
    status: (m) => m.status,
    breakdown: (m) => (m.breakdown_count > 0 || m.total_breakdown_hours > 0
        ? (m.total_breakdown_hours > 0 ? `${m.total_breakdown_hours} hrs` : `${m.breakdown_count}`)
        : "—"),
};

const todayISO = () => new Date().toISOString().slice(0, 10);

export default function MachineManagement() {
    const qc = useQueryClient();
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [tab, setTab] = useState("machines");
    const selectedCategory = searchParams.get("category") || null;
    const setSelectedCategory = (cat) => {
        if (cat) {
            setSearchParams({ category: cat });
        } else {
            setSearchParams({});
        }
    };
    const [modalOpen, setModalOpen] = useState(false);
    const [dtOpen, setDtOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [dailyModalMachine, setDailyModalMachine] = useState(null);
    const [catModalOpen, setCatModalOpen] = useState(false);
    const [newCategoryName, setNewCategoryName] = useState("");
    const [editingCat, setEditingCat] = useState(null);
    const [editingCatName, setEditingCatName] = useState("");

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
            const isMaintOrBd = (m) =>
                m.status === "Breakdown" ||
                m.status === "Under Maintenance" ||
                m.status === "Maintenance" ||
                (m.breakdown_count || 0) > 0;
            return {
                category: cat,
                total: list.length,
                running: list.filter((m) => m.status === "Running" && !(m.breakdown_count > 0 && m.latest_breakdown_time?.includes("Ongoing"))).length,
                idle: list.filter((m) => m.status === "Idle").length,
                breakdown: list.filter(isMaintOrBd).length,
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

    // Category table filters, sort, resize
    const { filters: catFilters, setFilter: setCatFilter, clearAllFilters: clearCatFilters } = useColumnFilters();
    const { widths: catWidths, startResize: startCatResize } = useResizableColumns("colw:prod-machine-cats-v1", CAT_COL_WIDTHS);
    const filteredCategories = useMemo(
        () =>
            categorySummaries.filter((row) =>
                Object.entries(catFilters).every(([key, allowed]) => {
                    const val = CAT_ACCESSORS[key]?.(row);
                    return !allowed || allowed.has(val == null || val === "" ? "—" : String(val));
                })
            ),
        [categorySummaries, catFilters]
    );
    const { sortedRows: sortedCategories, sortConfig: catSort, setSort: setCatSort } = useSortableRows(filteredCategories);

    // Machine table filters, sort, resize
    const { filters: machFilters, setFilter: setMachFilter, clearAllFilters: clearMachFilters } = useColumnFilters();
    const { widths: machWidths, startResize: startMachResize } = useResizableColumns("colw:prod-machines-v1", MACH_COL_WIDTHS);
    const filteredMachines = useMemo(
        () =>
            visibleMachines.filter((row) =>
                Object.entries(machFilters).every(([key, allowed]) => {
                    const val = MACH_ACCESSORS[key]?.(row);
                    return !allowed || allowed.has(val == null || val === "" ? "—" : String(val));
                })
            ),
        [visibleMachines, machFilters]
    );
    const { sortedRows: sortedMachines, sortConfig: machSort, setSort: setMachSort } = useSortableRows(filteredMachines);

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

    const addCatMut = useMutation({
        mutationFn: (catName) => {
            const trimmed = catName.trim();
            if (!trimmed) throw new Error("Category name is required.");
            const existing = Array.from(new Set([...machineCategories, ...machines.map((m) => m.machine_type).filter(Boolean)]));
            if (existing.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
                throw new Error(`Category '${trimmed}' already exists.`);
            }
            return updateProdSettings({ machine_categories: [...existing, trimmed] });
        },
        onSuccess: () => {
            toast.success("Machine category added.");
            qc.invalidateQueries({ queryKey: ["prod-settings"] });
            setNewCategoryName("");
        },
        onError: (e) => toast.error(e.message || "Failed to add machine category."),
    });

    const renameCatMut = useMutation({
        mutationFn: ({ old_name, new_name }) => renameMachineCategory({ old_name, new_name }),
        onSuccess: () => {
            toast.success("Machine category updated.");
            qc.invalidateQueries({ queryKey: ["prod-settings"] });
            qc.invalidateQueries({ queryKey: ["prod-machines"] });
            setEditingCat(null);
            setEditingCatName("");
        },
        onError: (e) => toast.error(e.message || "Failed to update category."),
    });

    const deleteCatMut = useMutation({
        mutationFn: (name) => deleteMachineCategory(name),
        onSuccess: () => {
            toast.success("Machine category deleted.");
            qc.invalidateQueries({ queryKey: ["prod-settings"] });
        },
        onError: (e) => toast.error(e.message || "Failed to delete category."),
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
                        className="rounded-md px-3.5 py-1.5 text-xs font-semibold bg-slate-900 text-white"
                    >
                        Machines Directory
                    </button>
                </div>

                {!selectedCategory ? (
                    <Button
                        size="sm"
                        onClick={() => {
                            setNewCategoryName("");
                            setCatModalOpen(true);
                        }}
                    >
                        <Plus className="mr-1.5 h-4 w-4" /> Add Machine Category
                    </Button>
                ) : (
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
                )}
            </div>

            {tab === "machines" ? (
                !selectedCategory ? (
                    <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                        <div className="border-b bg-slate-50 px-4 py-3 flex items-center justify-between gap-2">
                            <span className="font-bold text-sm text-slate-900">
                                Machine Categories (Click any category to view its machines)
                            </span>
                            {Object.keys(catFilters).length > 0 && (
                                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={clearCatFilters}>
                                    Clear Filters
                                </Button>
                            )}
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full table-fixed text-xs" style={{ minWidth: Object.values(catWidths).reduce((a, b) => a + b, 0) }}>
                                <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                    <tr>
                                        <th style={{ width: catWidths.sno }} className="relative px-3 py-3 text-center select-none">
                                            Sr. No.
                                            <span onMouseDown={startCatResize("sno")} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40" />
                                        </th>
                                        <FilterableHeader label="Machine Category" columnKey="category" accessor={CAT_ACCESSORS.category} sortConfig={catSort} setSort={setCatSort} width={catWidths.category} onResizeStart={startCatResize("category")} rows={categorySummaries} filterValue={catFilters.category} onApplyFilter={setCatFilter} className="px-3 py-3" />
                                        <FilterableHeader label="Total Machines" columnKey="total" type="number" accessor={CAT_ACCESSORS.total} sortConfig={catSort} setSort={setCatSort} width={catWidths.total} onResizeStart={startCatResize("total")} rows={categorySummaries} filterValue={catFilters.total} onApplyFilter={setCatFilter} className="px-3 py-3" />
                                        <FilterableHeader label="Running" columnKey="running" type="number" accessor={CAT_ACCESSORS.running} sortConfig={catSort} setSort={setCatSort} width={catWidths.running} onResizeStart={startCatResize("running")} rows={categorySummaries} filterValue={catFilters.running} onApplyFilter={setCatFilter} className="px-3 py-3" />
                                        <FilterableHeader label="Idle" columnKey="idle" type="number" accessor={CAT_ACCESSORS.idle} sortConfig={catSort} setSort={setCatSort} width={catWidths.idle} onResizeStart={startCatResize("idle")} rows={categorySummaries} filterValue={catFilters.idle} onApplyFilter={setCatFilter} className="px-3 py-3" />
                                        <FilterableHeader label="Maintenance / Breakdown" columnKey="breakdown" type="number" accessor={CAT_ACCESSORS.breakdown} sortConfig={catSort} setSort={setCatSort} width={catWidths.breakdown} onResizeStart={startCatResize("breakdown")} rows={categorySummaries} filterValue={catFilters.breakdown} onApplyFilter={setCatFilter} className="px-3 py-3" />
                                        <th style={{ width: catWidths.open }} className="relative px-3 py-3 text-center select-none">
                                            Open
                                            <span onMouseDown={startCatResize("open")} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40" />
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {sortedCategories.map((cs, idx) => (
                                        <tr
                                            key={cs.category}
                                            onClick={() => setSelectedCategory(cs.category)}
                                            className="cursor-pointer hover:bg-amber-50/60 transition"
                                        >
                                            <td className="px-4 py-3 text-center font-medium text-slate-500">{idx + 1}</td>
                                            <td className="px-4 py-3 text-center font-bold text-slate-900">
                                                <span className="inline-flex items-center justify-center gap-2">
                                                    <Cog className="h-4 w-4 text-amber-600 shrink-0" />
                                                    <span>{cs.category}</span>
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-center font-bold">{cs.total}</td>
                                            <td className="px-4 py-3 text-center text-emerald-700 font-semibold">{cs.running}</td>
                                            <td className="px-4 py-3 text-center text-slate-600 font-semibold">{cs.idle}</td>
                                            <td className="px-4 py-3 text-center text-rose-700 font-semibold">{cs.breakdown}</td>
                                            <td className="px-4 py-3 text-center">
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
                    <div className="border-b bg-slate-50 px-4 py-3 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                            <Button size="sm" variant="outline" onClick={() => setSelectedCategory(null)} className="h-7 px-2.5 text-xs">
                                <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Back to Categories
                            </Button>
                            <span className="font-bold text-sm text-slate-900">{selectedCategory} ({sortedMachines.length})</span>
                        </div>
                        {Object.keys(machFilters).length > 0 && (
                            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={clearMachFilters}>
                                Clear Filters
                            </Button>
                        )}
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full table-fixed text-xs" style={{ minWidth: Object.values(machWidths).reduce((a, b) => a + b, 0) }}>
                            <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                                <tr>
                                    <th style={{ width: machWidths.sno }} className="relative px-3 py-3 text-center select-none">
                                        S.No.
                                        <span onMouseDown={startMachResize("sno")} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40" />
                                    </th>
                                    <FilterableHeader label="Code" columnKey="machine_code" accessor={MACH_ACCESSORS.machine_code} sortConfig={machSort} setSort={setMachSort} width={machWidths.machine_code} onResizeStart={startMachResize("machine_code")} rows={visibleMachines} filterValue={machFilters.machine_code} onApplyFilter={setMachFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Machine Name" columnKey="machine_name" accessor={MACH_ACCESSORS.machine_name} sortConfig={machSort} setSort={setMachSort} width={machWidths.machine_name} onResizeStart={startMachResize("machine_name")} rows={visibleMachines} filterValue={machFilters.machine_name} onApplyFilter={setMachFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Category" columnKey="machine_type" accessor={MACH_ACCESSORS.machine_type} sortConfig={machSort} setSort={setMachSort} width={machWidths.machine_type} onResizeStart={startMachResize("machine_type")} rows={visibleMachines} filterValue={machFilters.machine_type} onApplyFilter={setMachFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Total Running Hrs" columnKey="total_running_hours" type="number" accessor={(m) => m.total_running_hours ?? 0} sortConfig={machSort} setSort={setMachSort} width={machWidths.total_running_hours} onResizeStart={startMachResize("total_running_hours")} rows={visibleMachines} filterValue={machFilters.total_running_hours} onApplyFilter={setMachFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Total Breaktime" columnKey="total_breaktime_hours" type="number" accessor={(m) => m.total_breaktime_hours ?? 0} sortConfig={machSort} setSort={setMachSort} width={machWidths.total_breaktime_hours} onResizeStart={startMachResize("total_breaktime_hours")} rows={visibleMachines} filterValue={machFilters.total_breaktime_hours} onApplyFilter={setMachFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Total Production" columnKey="total_production_qty" type="number" accessor={(m) => m.total_production_qty ?? 0} sortConfig={machSort} setSort={setMachSort} width={machWidths.total_production_qty} onResizeStart={startMachResize("total_production_qty")} rows={visibleMachines} filterValue={machFilters.total_production_qty} onApplyFilter={setMachFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Current Status" columnKey="status" accessor={MACH_ACCESSORS.status} sortConfig={machSort} setSort={setMachSort} width={machWidths.status} onResizeStart={startMachResize("status")} rows={visibleMachines} filterValue={machFilters.status} onApplyFilter={setMachFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Breakdown" columnKey="breakdown" accessor={MACH_ACCESSORS.breakdown} sortConfig={machSort} setSort={setMachSort} width={machWidths.breakdown} onResizeStart={startMachResize("breakdown")} rows={visibleMachines} filterValue={machFilters.breakdown} onApplyFilter={setMachFilter} className="px-3 py-3" />
                                    <th style={{ width: machWidths.action }} className="relative px-3 py-3 text-center select-none">
                                        Action
                                        <span onMouseDown={startMachResize("action")} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40" />
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {sortedMachines.length ? sortedMachines.map((m, idx) => (
                                    <tr
                                        key={m.id}
                                        onClick={() => navigate(`/production/machines/${m.id}`)}
                                        className="hover:bg-slate-50 cursor-pointer"
                                    >
                                        <td className="px-3 py-2.5 text-center text-slate-500 font-medium tabular-nums">{idx + 1}</td>
                                        <td className="px-3 py-2.5 text-center font-mono font-semibold">{m.machine_code}</td>
                                        <td className="px-3 py-2.5 text-center font-bold text-slate-900">
                                            <span className="inline-flex items-center justify-center gap-1.5 text-blue-700 group">
                                                <Cog className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                                <span>{m.machine_name}</span>
                                                <ChevronRight className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                                            </span>
                                        </td>
                                        <td className="px-3 py-2.5 text-center">{m.machine_type}</td>
                                        <td className="px-3 py-2.5 text-center font-semibold text-emerald-700 tabular-nums">
                                            {m.total_running_hours ?? 0} hrs
                                        </td>
                                        <td className="px-3 py-2.5 text-center font-semibold text-amber-700 tabular-nums">
                                            {m.total_breaktime_hours ?? 0} hrs
                                        </td>
                                        <td className="px-3 py-2.5 text-center font-semibold text-slate-800 tabular-nums">
                                            {m.total_production_qty ?? 0} {m.total_production_unit || "Nos"}
                                        </td>
                                        <td className="px-3 py-2.5 text-center">
                                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                m.status === "Running" ? "bg-emerald-100 text-emerald-800" :
                                                m.status === "Idle" ? "bg-slate-100 text-slate-700" :
                                                m.status === "Maintenance" || m.status === "Under Maintenance" ? "bg-amber-100 text-amber-800" :
                                                "bg-rose-100 text-rose-800"
                                            }`}>{m.status}</span>
                                        </td>
                                        <td className="px-3 py-2.5 text-center tabular-nums">
                                            {m.breakdown_count > 0 || m.total_breakdown_hours > 0 ? (
                                                <div className="inline-flex flex-col items-center">
                                                    <span className="font-semibold text-rose-700">
                                                        {m.total_breakdown_hours > 0 ? `${m.total_breakdown_hours} hrs` : `${m.breakdown_count}`}
                                                    </span>
                                                    {m.latest_breakdown_time && (
                                                        <span className="text-[10px] text-rose-600 font-medium">{m.latest_breakdown_time}</span>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-slate-400">—</span>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                                            <div className="flex items-center justify-center gap-1">
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => navigate(`/production/machines/${m.id}`)}
                                                    title="View Machine Details"
                                                    className="h-7 px-2 text-[11px] font-semibold border-blue-600/30 text-blue-700 hover:bg-blue-50"
                                                >
                                                    <Eye className="h-3.5 w-3.5 mr-1" />
                                                    View
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => setDailyModalMachine(m)}
                                                    title="Add Daily Record"
                                                    className="h-7 px-2 text-[11px] font-semibold border-teal-600/30 text-teal-700 hover:bg-teal-50"
                                                >
                                                    <ClipboardPlus className="h-3.5 w-3.5 mr-1" />
                                                    Add Daily Record
                                                </Button>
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
                                    <tr><td colSpan={10} className="p-8 text-center text-slate-400">No machines added in this category yet.</td></tr>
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
                            <span className="font-semibold">Location</span>
                            <input value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} placeholder="Bay 1" className="h-9 w-full rounded-md border px-2" />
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
            {/* Add / Manage Machine Category Dialog */}
            <Dialog
                open={catModalOpen}
                onOpenChange={(o) => {
                    setCatModalOpen(o);
                    if (!o) {
                        setEditingCat(null);
                        setEditingCatName("");
                    }
                }}
            >
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Manage Machine Categories</DialogTitle>
                    </DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            addCatMut.mutate(newCategoryName);
                        }}
                        className="flex gap-2 items-end"
                    >
                        <label className="space-y-1.5 flex-1 block text-xs">
                            <span className="font-semibold text-slate-700 block">Machine Category Name *</span>
                            <input
                                type="text"
                                value={newCategoryName}
                                onChange={(e) => setNewCategoryName(e.target.value)}
                                placeholder="e.g. Threading Machine"
                                className="h-10 w-full rounded-md border bg-white px-3 text-sm"
                                required
                                autoFocus
                            />
                        </label>
                        <Button type="submit" disabled={addCatMut.isPending} className="h-10 px-4">
                            {addCatMut.isPending ? "Saving..." : "Add Category"}
                        </Button>
                    </form>

                    <div className="border-t pt-3 space-y-2">
                        <p className="text-xs font-semibold text-slate-700">
                            Existing Machine Categories ({categorySummaries.length})
                        </p>
                        <div className="max-h-64 overflow-y-auto divide-y rounded-md border">
                            {categorySummaries.map((cs) => {
                                const isEditing = editingCat === cs.category;
                                return (
                                    <div key={cs.category} className="flex items-center justify-between gap-2 px-3 py-2 text-xs bg-white">
                                        {isEditing ? (
                                            <div className="flex items-center gap-2 flex-1">
                                                <input
                                                    type="text"
                                                    value={editingCatName}
                                                    onChange={(e) => setEditingCatName(e.target.value)}
                                                    className="h-8 flex-1 rounded border px-2 text-xs"
                                                    autoFocus
                                                />
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    className="h-8 px-2.5 text-xs"
                                                    disabled={renameCatMut.isPending || !editingCatName.trim()}
                                                    onClick={() => renameCatMut.mutate({ old_name: cs.category, new_name: editingCatName.trim() })}
                                                >
                                                    Save
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-8 px-2.5 text-xs"
                                                    onClick={() => {
                                                        setEditingCat(null);
                                                        setEditingCatName("");
                                                    }}
                                                >
                                                    Cancel
                                                </Button>
                                            </div>
                                        ) : (
                                            <>
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <Cog className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                                                    <span className="font-semibold text-slate-800 truncate">{cs.category}</span>
                                                    <span className="text-[11px] text-slate-500">({cs.total} machines)</span>
                                                </div>
                                                <div className="flex items-center gap-1 shrink-0">
                                                    <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-7 w-7"
                                                        title="Edit Category"
                                                        onClick={() => {
                                                            setEditingCat(cs.category);
                                                            setEditingCatName(cs.category);
                                                        }}
                                                    >
                                                        <Pencil className="h-3.5 w-3.5 text-blue-600" />
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                                        title="Delete Category"
                                                        disabled={deleteCatMut.isPending || categorySummaries.length <= 1}
                                                        onClick={() => {
                                                            if (window.confirm(`Delete machine category "${cs.category}"?`)) {
                                                                deleteCatMut.mutate(cs.category);
                                                            }
                                                        }}
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </Button>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setCatModalOpen(false)}>
                            Close
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Daily Machine Activity Dialog */}
            <MachineDailyActivityModal
                open={!!dailyModalMachine}
                onOpenChange={(o) => !o && setDailyModalMachine(null)}
                machine={dailyModalMachine}
            />
        </div>
    );
}
