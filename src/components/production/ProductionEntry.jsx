import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    approveProdEntry,
    correctProdEntry,
    createProdEntry,
    deleteProdRawMaterialIssue,
    fetchProdEntries,
    fetchProdMachines,
    fetchProdMyPermissions,
    fetchProdPlans,
    fetchProdRawMaterials,
    fetchProdSettings,
    fetchProdShifts,
    fetchProdSizes,
    fetchProdStageStock,
    issueProdRawMaterial,
    saveProdOperatorNames,
    updateProdRawMaterialIssue,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckCircle2, Edit3, History, Lock, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import ProductionSettings from "./ProductionSettings";
import { useAuth } from "@/context/AuthContext";
import { FilterableHeader } from "@/components/FilterableHeader";
import { useResizableColumns } from "@/hooks/useResizableColumns";
import { useColumnFilters } from "@/hooks/useColumnFilters";
import { useSortableRows } from "@/hooks/useSortableRows";

const STAGE_LABEL = {
    cutting: "Rod Cutting Machine",
    drilling: "Drilling Machine",
    cnc: "CNC Machine",
    punching: "Punching Machine",
};

const matchesStageMachine = (m, stageKey) => {
    if (!stageKey) return true;
    const mt = (m.machine_type || "").toLowerCase();
    if (stageKey === "cutting") return mt.includes("cutting");
    if (stageKey === "drilling") return mt.includes("drilling");
    if (stageKey === "cnc") return mt.includes("cnc");
    if (stageKey === "punching") return mt.includes("punching");
    return mt === (STAGE_LABEL[stageKey] || "").toLowerCase();
};

const findStageByProcess = (cat) => {
    const c = (cat || "").toLowerCase();
    if (c.includes("cutting")) return STAGES.find((s) => s.key === "cutting");
    if (c.includes("drilling")) return STAGES.find((s) => s.key === "drilling");
    if (c.includes("cnc")) return STAGES.find((s) => s.key === "cnc");
    if (c.includes("punching")) return STAGES.find((s) => s.key === "punching");
    return STAGES.find((s) => s.machineType === cat);
};

const STAGE_PREV_KEY = {
    cutting: null,
    drilling: "drilling_pending",
    cnc: "cnc_pending",
    punching: "punching_pending",
};

const ENTRY_COL_WIDTHS = {
    entry_number: 130,
    production_date: 110,
    shift_name: 105,
    stage: 155,
    machine_name: 130,
    coupler_size: 95,
    processed_qty: 105,
    accepted_qty: 100,
    pending_qty: 125,
    rejected_qty: 95,
    operator_name: 140,
    incharge_name: 135,
    remarks: 150,
    actions: 140,
};

const todayISO = () => new Date().toISOString().slice(0, 10);

const STAGES = [
    { key: "cutting", label: "Rod Cutting Machine", machineType: "Rod Cutting Machine", prevStage: null },
    { key: "drilling", label: "Drilling Machine", machineType: "Drilling Machine", prevStage: "drilling_pending" },
    { key: "cnc", label: "CNC Machine", machineType: "CNC Machine", prevStage: "cnc_pending" },
    { key: "quality", label: "Quality Inspection", isComponent: true },
    { key: "punching", label: "Punching Machine", machineType: "Punching Machine", prevStage: "punching_pending" },
    { key: "packing", label: "Packing Management", isComponent: true },
    { key: "rejections", label: "Rejection Management", isComponent: true },
];

export default function ProductionEntry() {
    const qc = useQueryClient();
    const { user, applicationRole } = useAuth();
    const [stage, setStage] = useState("cutting");
    const [correctModal, setCorrectModal] = useState(null);
    const [corrForm, setCorrForm] = useState({ processed_qty: "", accepted_qty: "", rejected_qty: "0", wastage_kg: "0", reason: "" });
    const [issueOpen, setIssueOpen] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [manageSizesOpen, setManageSizesOpen] = useState(false);
    const [entryModalOpen, setEntryModalOpen] = useState(false);
    const [operatorModalOpen, setOperatorModalOpen] = useState(false);
    const [newOperatorName, setNewOperatorName] = useState("");
    const [newOperatorCode, setNewOperatorCode] = useState("");
    const [processCategory, setProcessCategory] = useState("");
    const [editingIssueId, setEditingIssueId] = useState(null);

    // History Filters
    const [filterDateFrom, setFilterDateFrom] = useState("");
    const [filterDateTo, setFilterDateTo] = useState("");
    const [filterStage, setFilterStage] = useState("");
    const [filterShiftId, setFilterShiftId] = useState("");
    const [filterMachineId, setFilterMachineId] = useState("");
    const [filterSizeId, setFilterSizeId] = useState("");
    const [searchText, setSearchText] = useState("");
    const [issueForm, setIssueForm] = useState({
        batch_id: "",
        plan_id: "",
        machine_id: "",
        shift_id: "",
        issue_date: todayISO(),
        issued_rods_nos: "",
        issued_weight_kg: "",
        remarks: "",
    });

    const [form, setForm] = useState({
        production_date: todayISO(),
        shift_id: "",
        machine_id: "",
        plan_id: "",
        production_type: "stock",
        product_size_id: "",
        batch_id: "",
        batch_number: "",
        rods_issued_nos: "0",
        rod_weight_kg: "0",
        wastage_kg: "0",
        processed_qty: "",
        accepted_qty: "",
        rejected_qty: "0",
        rejection_reason: "",
        operator_name: "",
        incharge_name: "",
        remarks: "",
    });

    const { data: perms = {} } = useQuery({ queryKey: ["prod-my-perms"], queryFn: fetchProdMyPermissions });
    const canManageSizes = Boolean(
        user?.is_super_admin ||
        applicationRole?.("production") === "admin" ||
        user?.role === "admin" ||
        perms?.can_manage_settings
    );
    const { data: shifts = [] } = useQuery({ queryKey: ["prod-shifts"], queryFn: fetchProdShifts });
    const { data: machines = [] } = useQuery({ queryKey: ["prod-machines"], queryFn: () => fetchProdMachines({ active_only: true }) });
    const { data: sizes = [] } = useQuery({ queryKey: ["prod-sizes", true], queryFn: () => fetchProdSizes(true) });
    const { data: plans = [] } = useQuery({ queryKey: ["prod-plans"], queryFn: () => fetchProdPlans() });
    const { data: rawData = { batches: [] } } = useQuery({ queryKey: ["prod-raw-materials"], queryFn: fetchProdRawMaterials });
    const { data: stageStock = [] } = useQuery({ queryKey: ["prod-stage-stock"], queryFn: fetchProdStageStock });
    const { data: settings = {} } = useQuery({ queryKey: ["prod-settings"], queryFn: fetchProdSettings });
    const currentStageMeta = STAGES.find((s) => s.key === stage);
    const isMachineStage = !currentStageMeta?.isComponent;
    const { data: entries = [], isLoading: loadingEntries } = useQuery({
        queryKey: ["prod-entries", "all", filterDateFrom, filterDateTo, filterStage, filterShiftId, filterMachineId, filterSizeId],
        queryFn: () =>
            fetchProdEntries({
                stage: filterStage || undefined,
                date_from: filterDateFrom || undefined,
                date_to: filterDateTo || undefined,
                shift_id: filterShiftId || undefined,
                machine_id: filterMachineId || undefined,
                product_size_id: filterSizeId || undefined,
            }),
    });

    const pendingMap = useMemo(() => {
        const m = new Map();
        stageStock.forEach((r) => {
            m.set(`${r.stage}:${r.product_size_id}`, Number(r.pending_qty || 0));
        });
        return m;
    }, [stageStock]);

    const getPendingQty = (e) => {
        const prevStage = STAGE_PREV_KEY[e.stage];
        if (!prevStage) return 0;
        return pendingMap.get(`${prevStage}:${e.product_size_id}`) ?? 0;
    };

    const entryAccessors = useMemo(() => ({
        entry_number: (e) => e.entry_number,
        production_date: (e) => e.production_date,
        shift_name: (e) => e.shift_name,
        stage: (e) => STAGE_LABEL[e.stage] || e.stage,
        machine_name: (e) => e.machine_name,
        coupler_size: (e) => e.coupler_size,
        processed_qty: (e) => e.processed_qty ?? 0,
        accepted_qty: (e) => e.accepted_qty ?? 0,
        pending_qty: (e) => {
            const prevStage = STAGE_PREV_KEY[e.stage];
            return prevStage ? (pendingMap.get(`${prevStage}:${e.product_size_id}`) ?? 0) : 0;
        },
        rejected_qty: (e) => e.rejected_qty ?? 0,
        operator_name: (e) => e.operator_name || "—",
        incharge_name: (e) => e.incharge_name || "—",
        remarks: (e) => e.remarks || "—",
    }), [pendingMap]);

    const { filters: colFilters, setFilter: setColFilter, clearAllFilters: clearColFilters } = useColumnFilters();
    const { widths: colWidths, startResize: startColResize } = useResizableColumns("colw:prod-entries-v1", ENTRY_COL_WIDTHS);

    const searchedEntries = useMemo(() => {
        const s = searchText.trim().toLowerCase();
        if (!s) return entries;
        return entries.filter((e) =>
            (e.entry_number || "").toLowerCase().includes(s) ||
            (e.machine_name || "").toLowerCase().includes(s) ||
            (e.coupler_size || "").toLowerCase().includes(s) ||
            (e.operator_name || "").toLowerCase().includes(s) ||
            (e.incharge_name || "").toLowerCase().includes(s) ||
            (e.remarks || "").toLowerCase().includes(s) ||
            (STAGE_LABEL[e.stage] || e.stage || "").toLowerCase().includes(s)
        );
    }, [entries, searchText]);

    const colFilteredEntries = useMemo(
        () =>
            searchedEntries.filter((row) =>
                Object.entries(colFilters).every(([key, allowed]) => {
                    const val = entryAccessors[key]?.(row);
                    return !allowed || allowed.has(val == null || val === "" ? "—" : String(val));
                })
            ),
        [searchedEntries, colFilters, entryAccessors]
    );

    const { sortedRows: sortedEntries, sortConfig, setSort } = useSortableRows(colFilteredEntries);

    const processCategories = useMemo(
        () => settings.machine_categories || ["Rod Cutting Machine", "Drilling Machine", "CNC Machine", "Punching Machine"],
        [settings.machine_categories]
    );
    const operatorNames = useMemo(() => settings.operator_names || [], [settings.operator_names]);

    const saveOperatorsMut = useMutation({
        mutationFn: (names) => saveProdOperatorNames(names, "coupler"),
        onSuccess: () => {
            toast.success("Operator list updated.");
            qc.invalidateQueries({ queryKey: ["prod-settings"] });
        },
        onError: (e) => toast.error(e.message || "Failed to update operator names."),
    });

    const stageMachines = useMemo(() => {
        if (!isMachineStage || !processCategory) return [];
        const targetType = processCategory;
        return machines
            .filter((m) => m.machine_type === targetType)
            .sort((a, b) =>
                (a.machine_code || "").localeCompare(b.machine_code || "", undefined, { numeric: true, sensitivity: "base" }) ||
                (a.machine_name || "").localeCompare(b.machine_name || "", undefined, { numeric: true, sensitivity: "base" })
            );
    }, [machines, currentStageMeta, isMachineStage, processCategory]);

    const availableSizes = useMemo(() => {
        if (!currentStageMeta?.prevStage) return sizes;
        const allowedSizeIds = new Set(
            stageStock
                .filter((r) => r.stage === currentStageMeta.prevStage && Number(r.pending_qty || 0) > 0)
                .map((r) => String(r.product_size_id))
        );
        return sizes.filter((s) => allowedSizeIds.has(String(s.id)));
    }, [sizes, stageStock, currentStageMeta]);
    const selectedSize = useMemo(
        () => sizes.find((s) => String(s.id) === String(form.product_size_id)),
        [sizes, form.product_size_id]
    );
    const prevStageRows = useMemo(() => {
        if (!currentStageMeta?.prevStage) return [];
        return stageStock.filter(
            (r) => r.stage === currentStageMeta.prevStage && Number(r.pending_qty || 0) > 0
        );
    }, [currentStageMeta, stageStock]);
    const prevStageTotalPending = useMemo(
        () => prevStageRows.reduce((acc, r) => acc + Number(r.pending_qty || 0), 0),
        [prevStageRows]
    );
    const prevPendingQty = useMemo(() => {
        if (!currentStageMeta.prevStage || !form.product_size_id) return null;
        const row = stageStock.find(
            (r) => String(r.product_size_id) === String(form.product_size_id) && r.stage === currentStageMeta.prevStage
        );
        return row ? Number(row.pending_qty || 0) : 0;
    }, [currentStageMeta, form.product_size_id, stageStock]);

    const createMut = useMutation({
        mutationFn: createProdEntry,
        onSuccess: (res) => {
            toast.success(`Entry ${res.entry_number} saved & stock transferred.`);
            qc.invalidateQueries({ queryKey: ["prod-entries"] });
            qc.invalidateQueries({ queryKey: ["prod-stage-stock"] });
            qc.invalidateQueries({ queryKey: ["prod-raw-materials"] });
            qc.invalidateQueries({ queryKey: ["prod-dashboard"] });
            qc.invalidateQueries({ queryKey: ["coupler-stock-overview"] });
            qc.invalidateQueries({ queryKey: ["coupler-stock-ledger"] });
            setForm((f) => ({ ...f, processed_qty: "", accepted_qty: "", rejected_qty: "0", wastage_kg: "0", rejection_reason: "", remarks: "" }));
            setEntryModalOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });

    const approveMut = useMutation({
        mutationFn: approveProdEntry,
        onSuccess: () => {
            toast.success("Entry approved and locked.");
            qc.invalidateQueries({ queryKey: ["prod-entries"] });
        },
        onError: (e) => toast.error(e.message),
    });

    const issueMut = useMutation({
        mutationFn: issueProdRawMaterial,
        onSuccess: () => {
            toast.success("Raw material issued to production.");
            qc.invalidateQueries({ queryKey: ["prod-raw-materials"] });
            qc.invalidateQueries({ queryKey: ["prod-dashboard"] });
            setIssueOpen(false);
            setEditingIssueId(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const updateIssueMut = useMutation({
        mutationFn: ({ id, body }) => updateProdRawMaterialIssue(id, body),
        onSuccess: () => {
            toast.success("Issued raw material updated.");
            qc.invalidateQueries({ queryKey: ["prod-raw-materials"] });
            qc.invalidateQueries({ queryKey: ["prod-dashboard"] });
            setIssueOpen(false);
            setEditingIssueId(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const deleteIssueMut = useMutation({
        mutationFn: deleteProdRawMaterialIssue,
        onSuccess: (res) => {
            toast.success(res?.message || "Issued raw material deleted.");
            qc.invalidateQueries({ queryKey: ["prod-raw-materials"] });
            qc.invalidateQueries({ queryKey: ["prod-dashboard"] });
        },
        onError: (e) => toast.error(e.message),
    });

    const openNewIssue = () => {
        setEditingIssueId(null);
        setIssueForm({
            batch_id: "",
            plan_id: "",
            machine_id: "",
            shift_id: "",
            issue_date: todayISO(),
            issued_rods_nos: "",
            issued_weight_kg: "",
            remarks: "",
        });
        setIssueOpen(true);
    };

    const openEditIssue = (iss) => {
        setEditingIssueId(iss.id);
        setIssueForm({
            batch_id: String(iss.batch_id || ""),
            plan_id: iss.plan_id ? String(iss.plan_id) : "",
            machine_id: iss.machine_id ? String(iss.machine_id) : "",
            shift_id: iss.shift_id ? String(iss.shift_id) : "",
            issue_date: iss.issue_date || todayISO(),
            issued_rods_nos: String(iss.issued_rods_nos ?? ""),
            issued_weight_kg: String(iss.issued_weight_kg ?? ""),
            remarks: iss.remarks || "",
        });
        setHistoryOpen(false);
        setIssueOpen(true);
    };

    const correctMut = useMutation({
        mutationFn: ({ id, body }) => correctProdEntry(id, body),
        onSuccess: () => {
            toast.success("Authorized correction saved & stock recalculated.");
            qc.invalidateQueries({ queryKey: ["prod-entries"] });
            qc.invalidateQueries({ queryKey: ["prod-stage-stock"] });
            setCorrectModal(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const handleSubmit = (e) => {
        e.preventDefault();
        createMut.mutate({
            stage,
            production_date: form.production_date,
            shift_id: Number(form.shift_id),
            machine_id: Number(form.machine_id),
            plan_id: null,
            production_type: "stock",
            product_size_id: Number(form.product_size_id),
            batch_id: form.batch_id ? Number(form.batch_id) : null,
            batch_number: (form.batch_number || "").trim() || null,
            rods_issued_nos: 0,
            rod_weight_kg: 0,
            wastage_kg: 0,
            processed_qty: Number(form.processed_qty),
            accepted_qty: Number(form.accepted_qty),
            rejected_qty: Number(form.rejected_qty || 0),
            rejection_reason: form.rejection_reason || null,
            operator_name: form.operator_name || null,
            incharge_name: form.incharge_name || null,
            remarks: form.remarks || null,
        });
    };

    return (
        <div className="space-y-4">
            {/* Top Header + Production Entry Button */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4 shadow-sm">
                <div>
                    <h2 className="text-lg font-bold text-slate-900">Production Entry &amp; History</h2>
                    <p className="text-xs text-slate-500">
                        View and filter all production entries across Cutting, Drilling, CNC, and Punching.
                    </p>
                </div>
                <Button
                    type="button"
                    onClick={() => {
                        setProcessCategory("");
                        setForm((f) => ({ ...f, machine_id: "", product_size_id: "" }));
                        setEntryModalOpen(true);
                    }}
                    className="bg-slate-900 hover:bg-slate-800 text-white"
                >
                    <Plus className="mr-1.5 h-4 w-4" /> Production Entry
                </Button>
            </div>

            {/* Filter Bar */}
            <div className="rounded-xl border bg-white p-3.5 shadow-sm grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs items-end">
                <label className="space-y-1">
                    <span className="font-semibold text-slate-600 block">From Date</span>
                    <input
                        type="date"
                        value={filterDateFrom}
                        onChange={(e) => setFilterDateFrom(e.target.value)}
                        className="h-9 w-full rounded-md border px-2 bg-white"
                    />
                </label>
                <label className="space-y-1">
                    <span className="font-semibold text-slate-600 block">To Date</span>
                    <input
                        type="date"
                        value={filterDateTo}
                        onChange={(e) => setFilterDateTo(e.target.value)}
                        className="h-9 w-full rounded-md border px-2 bg-white"
                    />
                </label>
                <label className="space-y-1">
                    <span className="font-semibold text-slate-600 block">Shift</span>
                    <select
                        value={filterShiftId}
                        onChange={(e) => setFilterShiftId(e.target.value)}
                        className="h-9 w-full rounded-md border px-2 bg-white"
                    >
                        <option value="">All Shifts</option>
                        {shifts.map((s) => (
                            <option key={s.id} value={s.id}>{s.shift_name}</option>
                        ))}
                    </select>
                </label>
                <label className="space-y-1">
                    <span className="font-semibold text-slate-600 block">Process</span>
                    <select
                        value={filterStage}
                        onChange={(e) => {
                            setFilterStage(e.target.value);
                            setFilterMachineId("");
                        }}
                        className="h-9 w-full rounded-md border px-2 bg-white"
                    >
                        <option value="">All Processes</option>
                        <option value="cutting">Rod Cutting Machine</option>
                        <option value="drilling">Drilling Machine</option>
                        <option value="cnc">CNC Machine</option>
                        <option value="punching">Punching Machine</option>
                    </select>
                </label>
                <label className="space-y-1">
                    <span className="font-semibold text-slate-600 block">Machine</span>
                    <select
                        value={filterMachineId}
                        onChange={(e) => setFilterMachineId(e.target.value)}
                        className="h-9 w-full rounded-md border px-2 bg-white"
                    >
                        <option value="">All Machines</option>
                        {machines.filter((m) => matchesStageMachine(m, filterStage)).map((m) => (
                            <option key={m.id} value={m.id}>{m.machine_name} ({m.machine_code})</option>
                        ))}
                    </select>
                </label>
                <label className="space-y-1">
                    <span className="font-semibold text-slate-600 block">Size</span>
                    <select
                        value={filterSizeId}
                        onChange={(e) => setFilterSizeId(e.target.value)}
                        className="h-9 w-full rounded-md border px-2 bg-white"
                    >
                        <option value="">All Sizes</option>
                        {sizes.map((s) => (
                            <option key={s.id} value={s.id}>{s.coupler_size}</option>
                        ))}
                    </select>
                </label>
                <label className="space-y-1">
                    <span className="font-semibold text-slate-600 block">Search</span>
                    <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                        <input
                            type="text"
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                            placeholder="Entry, operator..."
                            className="h-9 w-full rounded-md border pl-7 pr-2 bg-white"
                        />
                    </div>
                </label>
                <div className="flex gap-1.5">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 w-full text-xs"
                        onClick={() => {
                            setFilterDateFrom("");
                            setFilterDateTo("");
                            setFilterStage("");
                            setFilterShiftId("");
                            setFilterMachineId("");
                            setFilterSizeId("");
                            setSearchText("");
                            clearColFilters();
                        }}
                    >
                        Reset All
                    </Button>
                </div>
            </div>

            {/* All-Process Production History Table */}
            <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                <div className="border-b bg-slate-50 px-4 py-3 flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-slate-900">
                        Production Entries History ({sortedEntries.length})
                    </span>
                    {Object.keys(colFilters).length > 0 && (
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={clearColFilters}>
                            Clear Column Filters
                        </Button>
                    )}
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full table-fixed text-xs" style={{ minWidth: Object.values(colWidths).reduce((a, b) => a + b, 0) }}>
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider">
                            <tr>
                                <FilterableHeader label="Entry No" columnKey="entry_number" accessor={entryAccessors.entry_number} sortConfig={sortConfig} setSort={setSort} width={colWidths.entry_number} onResizeStart={startColResize("entry_number")} rows={searchedEntries} filterValue={colFilters.entry_number} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Date" columnKey="production_date" type="date" accessor={entryAccessors.production_date} sortConfig={sortConfig} setSort={setSort} width={colWidths.production_date} onResizeStart={startColResize("production_date")} rows={searchedEntries} filterValue={colFilters.production_date} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Shift" columnKey="shift_name" accessor={entryAccessors.shift_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.shift_name} onResizeStart={startColResize("shift_name")} rows={searchedEntries} filterValue={colFilters.shift_name} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Process" columnKey="stage" accessor={entryAccessors.stage} sortConfig={sortConfig} setSort={setSort} width={colWidths.stage} onResizeStart={startColResize("stage")} rows={searchedEntries} filterValue={colFilters.stage} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Machine" columnKey="machine_name" accessor={entryAccessors.machine_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.machine_name} onResizeStart={startColResize("machine_name")} rows={searchedEntries} filterValue={colFilters.machine_name} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Size" columnKey="coupler_size" accessor={entryAccessors.coupler_size} sortConfig={sortConfig} setSort={setSort} width={colWidths.coupler_size} onResizeStart={startColResize("coupler_size")} rows={searchedEntries} filterValue={colFilters.coupler_size} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Total Qty" columnKey="processed_qty" type="number" accessor={entryAccessors.processed_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.processed_qty} onResizeStart={startColResize("processed_qty")} rows={searchedEntries} filterValue={colFilters.processed_qty} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Accepted" columnKey="accepted_qty" type="number" accessor={entryAccessors.accepted_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.accepted_qty} onResizeStart={startColResize("accepted_qty")} rows={searchedEntries} filterValue={colFilters.accepted_qty} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Pending Qty" columnKey="pending_qty" type="number" accessor={entryAccessors.pending_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.pending_qty} onResizeStart={startColResize("pending_qty")} rows={searchedEntries} filterValue={colFilters.pending_qty} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Rejected" columnKey="rejected_qty" type="number" accessor={entryAccessors.rejected_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.rejected_qty} onResizeStart={startColResize("rejected_qty")} rows={searchedEntries} filterValue={colFilters.rejected_qty} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Operator" columnKey="operator_name" accessor={entryAccessors.operator_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.operator_name} onResizeStart={startColResize("operator_name")} rows={searchedEntries} filterValue={colFilters.operator_name} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Incharge" columnKey="incharge_name" accessor={entryAccessors.incharge_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.incharge_name} onResizeStart={startColResize("incharge_name")} rows={searchedEntries} filterValue={colFilters.incharge_name} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Remarks" columnKey="remarks" accessor={entryAccessors.remarks} sortConfig={sortConfig} setSort={setSort} width={colWidths.remarks} onResizeStart={startColResize("remarks")} rows={searchedEntries} filterValue={colFilters.remarks} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <th style={{ width: colWidths.actions }} className="relative px-3 py-2.5 text-center select-none">
                                    Status / Actions
                                    <span onMouseDown={startColResize("actions")} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40" />
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {loadingEntries ? (
                                <tr><td colSpan={14} className="p-8 text-center text-slate-400">Loading production entries...</td></tr>
                            ) : sortedEntries.length ? sortedEntries.map((e) => (
                                <tr key={e.id} className="hover:bg-slate-50">
                                    <td className="px-3 py-2.5 text-center font-bold">{e.entry_number}</td>
                                    <td className="px-3 py-2.5 text-center whitespace-nowrap">{e.production_date}</td>
                                    <td className="px-3 py-2.5 text-center whitespace-nowrap">{e.shift_name}</td>
                                    <td className="px-3 py-2.5 text-center">{STAGE_LABEL[e.stage] || e.stage}</td>
                                    <td className="px-3 py-2.5 text-center">{e.machine_name}</td>
                                    <td className="px-3 py-2.5 text-center font-semibold">{e.coupler_size}</td>
                                    <td className="px-3 py-2.5 text-center font-semibold tabular-nums">{e.processed_qty}</td>
                                    <td className="px-3 py-2.5 text-center text-emerald-700 font-bold tabular-nums">{e.accepted_qty}</td>
                                    <td className="px-3 py-2.5 text-center text-amber-700 font-bold tabular-nums">{getPendingQty(e)}</td>
                                    <td className="px-3 py-2.5 text-center text-rose-700 font-bold tabular-nums">{e.rejected_qty}</td>
                                    <td className="px-3 py-2.5 text-center">{e.operator_name || "—"}</td>
                                    <td className="px-3 py-2.5 text-center">{e.incharge_name || "—"}</td>
                                    <td className="px-3 py-2.5 text-center truncate" title={e.remarks || ""}>{e.remarks || "—"}</td>
                                    <td className="px-3 py-2.5 text-center">
                                        <div className="flex items-center justify-center gap-1">
                                            {e.is_locked ? (
                                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                                    <Lock className="h-3 w-3" /> Locked
                                                </span>
                                            ) : perms.can_approve_entries ? (
                                                <Button size="sm" variant="outline" className="h-6 px-2 text-[10px]" onClick={() => approveMut.mutate(e.id)}>
                                                    <CheckCircle2 className="mr-1 h-3 w-3" /> Approve
                                                </Button>
                                            ) : (
                                                <span className="text-[11px] text-slate-500">Saved</span>
                                            )}
                                            {perms.can_correct_entries && (
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-6 px-1.5"
                                                    onClick={() => {
                                                        setCorrectModal(e);
                                                        setCorrForm({
                                                            processed_qty: String(e.processed_qty),
                                                            accepted_qty: String(e.accepted_qty),
                                                            rejected_qty: String(e.rejected_qty),
                                                            wastage_kg: String(e.wastage_kg || 0),
                                                            reason: "",
                                                        });
                                                    }}
                                                >
                                                    <Edit3 className="h-3 w-3" />
                                                </Button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            )) : (
                                <tr><td colSpan={14} className="p-8 text-center text-slate-400">No production entries found.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Production Entry Form Modal */}
            <Dialog open={entryModalOpen} onOpenChange={setEntryModalOpen}>
                <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-6">
                    <DialogHeader className="border-b pb-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                            <div>
                                <DialogTitle className="text-lg font-bold text-slate-900">
                                    {processCategory ? `${currentStageMeta.label} Entry` : "Production Entry"}
                                </DialogTitle>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Accepted pieces automatically transfer to the next production stage.
                                </p>
                            </div>
                            {prevPendingQty !== null ? (
                                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                                    Available Pending Qty ({selectedSize?.coupler_size}): {prevPendingQty.toLocaleString("en-IN")} Nos
                                </div>
                            ) : currentStageMeta?.prevStage ? (
                                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                                    {currentStageMeta.key === "punching" ? "Semi Finished Pending for Punching" : "Available Pending Qty"}:{" "}
                                    {prevStageTotalPending.toLocaleString("en-IN")} Nos
                                    {prevStageRows.length > 0 && (
                                        <span className="ml-2 font-normal text-amber-800">
                                            ({prevStageRows.map((r) => `${r.coupler_size}: ${r.pending_qty}`).join(", ")})
                                        </span>
                                    )}
                                </div>
                            ) : null}
                        </div>
                    </DialogHeader>

                    <form onSubmit={handleSubmit} className="space-y-4 pt-1">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                            <label className="space-y-1">
                                <span className="font-semibold">Production Date *</span>
                                <input type="date" required value={form.production_date} onChange={(e) => setForm((f) => ({ ...f, production_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Shift *</span>
                                <select
                                    required
                                    value={form.shift_id}
                                    onChange={(e) => {
                                        const sh = shifts.find((s) => String(s.id) === e.target.value);
                                        setForm((f) => ({
                                            ...f,
                                            shift_id: e.target.value,
                                            incharge_name: sh?.incharge_name || f.incharge_name,
                                        }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 bg-white"
                                >
                                    <option value="">-- Select Shift --</option>
                                    {shifts.filter((s) => s.is_active !== false).map((s) => (
                                        <option key={s.id} value={s.id}>
                                            {s.shift_name} ({s.start_time}-{s.end_time})
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Process *</span>
                                <select
                                    required
                                    value={processCategory}
                                    onChange={(e) => {
                                        const cat = e.target.value;
                                        setProcessCategory(cat);
                                        const matchedStage = findStageByProcess(cat);
                                        if (matchedStage) {
                                            setStage(matchedStage.key);
                                        }
                                        setForm((f) => ({ ...f, machine_id: "", product_size_id: "" }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 bg-white"
                                >
                                    <option value="">-- Select Process --</option>
                                    {processCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                                </select>
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Machine *</span>
                                <select required value={form.machine_id} onChange={(e) => setForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                    <option value="">-- Select Machine --</option>
                                    {stageMachines.map((m) => <option key={m.id} value={m.id}>{m.machine_name} ({m.machine_code})</option>)}
                                </select>
                            </label>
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
                                <select required value={form.product_size_id} onChange={(e) => setForm((f) => ({ ...f, product_size_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                    <option value="">-- Select Size --</option>
                                    {availableSizes.map((s) => <option key={s.id} value={s.id}>{s.coupler_size} ({s.product_name})</option>)}
                                </select>
                            </div>
                            <label className="space-y-1">
                                <span className="font-semibold">Shift Incharge Name</span>
                                <input
                                    type="text"
                                    value={form.incharge_name}
                                    onChange={(e) => setForm((f) => ({ ...f, incharge_name: e.target.value }))}
                                    placeholder="Enter shift incharge name"
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>

                            {stage === "cutting" && (
                                <label className="space-y-1">
                                    <span className="font-semibold">Lot No.</span>
                                    <input
                                        type="text"
                                        value={form.batch_number}
                                        onChange={(e) => setForm((f) => ({ ...f, batch_number: e.target.value }))}
                                        placeholder="Enter Lot No."
                                        className="h-9 w-full rounded-md border px-2"
                                    />
                                </label>
                            )}

                            <label className="space-y-1">
                                <span className="font-semibold">Total Production Qty *</span>
                                <input
                                    type="number"
                                    step="any"
                                    min="1"
                                    required
                                    value={form.processed_qty}
                                    onChange={(e) => {
                                        const tot = e.target.value;
                                        const rej = Number(form.rejected_qty || 0);
                                        const acc = Math.max(0, Number(tot || 0) - rej);
                                        setForm((f) => ({ ...f, processed_qty: tot, accepted_qty: tot ? String(acc) : "" }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 font-bold"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Accepted Qty *</span>
                                <input
                                    type="number"
                                    step="any"
                                    min="0"
                                    required
                                    value={form.accepted_qty}
                                    onChange={(e) => setForm((f) => ({ ...f, accepted_qty: e.target.value }))}
                                    className="h-9 w-full rounded-md border px-2 text-emerald-700 font-bold"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Rejected Qty</span>
                                <input
                                    type="number"
                                    step="any"
                                    min="0"
                                    value={form.rejected_qty}
                                    onChange={(e) => {
                                        const rej = e.target.value;
                                        const tot = Number(form.processed_qty || 0);
                                        const acc = form.processed_qty ? Math.max(0, tot - Number(rej || 0)) : "";
                                        setForm((f) => ({ ...f, rejected_qty: rej, accepted_qty: acc === "" ? "" : String(acc) }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 text-rose-700 font-bold"
                                />
                            </label>
                            {Number(form.rejected_qty || 0) > 0 && (
                                <label className="space-y-1">
                                    <span className="font-semibold text-rose-700">Rejection Reason *</span>
                                    <select required value={form.rejection_reason} onChange={(e) => setForm((f) => ({ ...f, rejection_reason: e.target.value }))} className="h-9 w-full rounded-md border border-rose-300 px-2 bg-white">
                                        <option value="">-- Select Reason --</option>
                                        {(settings.rejection_reasons || []).map((r) => <option key={r} value={r}>{r}</option>)}
                                    </select>
                                </label>
                            )}

                            <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                    <span className="font-semibold">Operator Name</span>
                                    <button
                                        type="button"
                                        onClick={() => setOperatorModalOpen(true)}
                                        className="inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
                                    >
                                        <Plus className="h-2.5 w-2.5" /> Name
                                    </button>
                                </div>
                                <select
                                    value={form.operator_name}
                                    onChange={(e) => setForm((f) => ({ ...f, operator_name: e.target.value }))}
                                    className="h-9 w-full rounded-md border px-2 bg-white"
                                >
                                    <option value="">-- Select Operator --</option>
                                    {operatorNames.map((n) => (
                                        <option key={n} value={n}>{n}</option>
                                    ))}
                                </select>
                            </div>
                            <label className="space-y-1">
                                <span className="font-semibold">Remarks</span>
                                <input value={form.remarks} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                        </div>

                        {selectedSize && (
                            <div className="rounded-lg bg-slate-50 border p-3 text-xs text-slate-700 flex flex-wrap gap-4">
                                <span><strong>Rod Dia:</strong> {selectedSize.required_rod_diameter || "—"}</span>
                                <span><strong>Cutting Length:</strong> {selectedSize.cutting_length || "—"}</span>
                                {stage === "drilling" && <span><strong>Drilling Specs:</strong> {selectedSize.drilling_specs || "—"}</span>}
                                {stage === "cnc" && <span><strong>CNC Specs:</strong> {selectedSize.cnc_specs || "—"}</span>}
                                {stage === "punching" && <span><strong>Punching Specs:</strong> {selectedSize.punching_specs || "—"}</span>}
                            </div>
                        )}

                        <DialogFooter className="border-t pt-4">
                            <Button type="button" variant="outline" onClick={() => setEntryModalOpen(false)}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={createMut.isPending}>
                                <Plus className="mr-1.5 h-4 w-4" />
                                {createMut.isPending ? "Saving..." : "Save Production Entry"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Authorized Correction Dialog */}
            <Dialog open={!!correctModal} onOpenChange={(o) => !o && setCorrectModal(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader><DialogTitle>Authorized Entry Correction ({correctModal?.entry_number})</DialogTitle></DialogHeader>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                        <label className="space-y-1">
                            <span className="font-semibold">Processed Qty</span>
                            <input type="number" value={corrForm.processed_qty} onChange={(e) => setCorrForm((c) => ({ ...c, processed_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Accepted Qty</span>
                            <input type="number" value={corrForm.accepted_qty} onChange={(e) => setCorrForm((c) => ({ ...c, accepted_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Rejected Qty</span>
                            <input type="number" value={corrForm.rejected_qty} onChange={(e) => setCorrForm((c) => ({ ...c, rejected_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold">Wastage (KG)</span>
                            <input type="number" value={corrForm.wastage_kg} onChange={(e) => setCorrForm((c) => ({ ...c, wastage_kg: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="col-span-2 space-y-1">
                            <span className="font-semibold text-rose-700">Correction Reason (Audit Log) *</span>
                            <input value={corrForm.reason} onChange={(e) => setCorrForm((c) => ({ ...c, reason: e.target.value }))} placeholder="Mandatory audit reason" className="h-9 w-full rounded-md border px-2" />
                        </label>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setCorrectModal(null)}>Cancel</Button>
                        <Button
                            disabled={correctMut.isPending}
                            onClick={() => correctMut.mutate({
                                id: correctModal.id,
                                body: {
                                    processed_qty: Number(corrForm.processed_qty),
                                    accepted_qty: Number(corrForm.accepted_qty),
                                    rejected_qty: Number(corrForm.rejected_qty || 0),
                                    wastage_kg: Number(corrForm.wastage_kg || 0),
                                    reason: corrForm.reason,
                                },
                            })}
                        >
                            Apply & Recalculate Stock
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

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
                                {rawData.issues?.length ? rawData.issues.map((iss) => {
                                    const machineLabel = iss.machine_name || machines.find((m) => m.id === iss.machine_id)?.machine_name || "—";
                                    const shiftLabel = iss.shift_name || shifts.find((s) => s.id === iss.shift_id)?.shift_name || "—";
                                    return (
                                        <tr key={iss.id} className="hover:bg-slate-50">
                                            <td className="px-3 py-2.5 whitespace-nowrap">{iss.issue_date}</td>
                                            <td className="px-3 py-2.5">
                                                <p className="font-bold">{iss.batch_number || `Batch #${iss.batch_id}`}</p>
                                                <p className="text-[11px] text-slate-500">{iss.material_name || ""}</p>
                                            </td>
                                            <td className="px-3 py-2.5 font-medium">{machineLabel}</td>
                                            <td className="px-3 py-2.5">{shiftLabel}</td>
                                            <td className="px-3 py-2.5 text-right tabular-nums font-semibold">
                                                {iss.issued_rods_nos} Nos / {iss.issued_weight_kg} KG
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
                                                            if (window.confirm(`Delete this issued record (${iss.issued_rods_nos} Nos) and restore stock?`)) {
                                                                deleteIssueMut.mutate(iss.id);
                                                            }
                                                        }}
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                }) : (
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
                            <select value={issueForm.batch_id} onChange={(e) => setIssueForm((f) => ({ ...f, batch_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                <option value="">-- Select Batch --</option>
                                {(rawData.batches || []).filter((b) => b.available_rods_nos > 0 || (editingIssueId && String(b.id) === String(issueForm.batch_id))).map((b) => (
                                    <option key={b.id} value={b.id}>{b.batch_number} ({b.rod_diameter}) — Avail: {b.available_rods_nos} Nos / {b.available_weight_kg} KG</option>
                                ))}
                            </select>
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1">
                                <span className="font-semibold">Machine</span>
                                <select value={issueForm.machine_id} onChange={(e) => setIssueForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                    <option value="">-- Optional --</option>
                                    {stageMachines.map((m) => <option key={m.id} value={m.id}>{m.machine_name} ({m.machine_code})</option>)}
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
                                <span className="font-semibold">Issue Rods (NOS) *</span>
                                <input type="number" value={issueForm.issued_rods_nos} onChange={(e) => setIssueForm((f) => ({ ...f, issued_rods_nos: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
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
                                    ...issueForm,
                                    batch_id: Number(issueForm.batch_id),
                                    plan_id: issueForm.plan_id ? Number(issueForm.plan_id) : null,
                                    machine_id: issueForm.machine_id ? Number(issueForm.machine_id) : null,
                                    shift_id: issueForm.shift_id ? Number(issueForm.shift_id) : null,
                                    issued_rods_nos: Number(issueForm.issued_rods_nos),
                                    issued_weight_kg: Number(issueForm.issued_weight_kg),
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

            {/* Manage Product Sizes Dialog */}
            <Dialog open={manageSizesOpen} onOpenChange={setManageSizesOpen}>
                <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Manage Coupler Sizes &amp; Specs</DialogTitle>
                    </DialogHeader>
                    <ProductionSettings forcedTab="sizes" hideTabs unit="coupler" />
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setManageSizesOpen(false)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Manage Operator Names Dialog */}
            <Dialog open={operatorModalOpen} onOpenChange={setOperatorModalOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Manage Coupler Operator Names</DialogTitle>
                    </DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            const name = newOperatorName.trim();
                            const code = newOperatorCode.trim();
                            if (!name) return;
                            const label = code ? `${name} (${code})` : name;
                            if (operatorNames.some((n) => n.toLowerCase() === label.toLowerCase())) {
                                toast.error(`'${label}' is already in the list.`);
                                return;
                            }
                            saveOperatorsMut.mutate([...operatorNames, label]);
                            setNewOperatorName("");
                            setNewOperatorCode("");
                        }}
                        className="flex flex-wrap sm:flex-nowrap items-center gap-2"
                    >
                        <input
                            type="text"
                            value={newOperatorName}
                            onChange={(e) => setNewOperatorName(e.target.value)}
                            placeholder="Operator name *"
                            className="h-9 min-w-0 flex-1 rounded-md border px-2.5 text-sm"
                            required
                            autoFocus
                        />
                        <input
                            type="text"
                            value={newOperatorCode}
                            onChange={(e) => setNewOperatorCode(e.target.value)}
                            placeholder="Code (optional)"
                            className="h-9 w-28 shrink-0 rounded-md border px-2.5 text-sm"
                        />
                        <Button type="submit" disabled={saveOperatorsMut.isPending} className="shrink-0">
                            {saveOperatorsMut.isPending ? "Adding..." : "Add Name"}
                        </Button>
                    </form>
                    <div className="max-h-60 overflow-y-auto divide-y rounded-md border">
                        {operatorNames.length === 0 ? (
                            <div className="p-4 text-center text-xs text-muted-foreground">No operator names added yet.</div>
                        ) : (
                            operatorNames.map((name) => (
                                <div key={name} className="flex items-center justify-between px-3 py-2 text-xs">
                                    <span className="font-medium text-slate-800">{name}</span>
                                    <Button
                                        type="button"
                                        size="icon"
                                        variant="ghost"
                                        className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                                        disabled={saveOperatorsMut.isPending}
                                        onClick={() => saveOperatorsMut.mutate(operatorNames.filter((n) => n !== name))}
                                        title="Remove Name"
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                </div>
                            ))
                        )}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setOperatorModalOpen(false)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
