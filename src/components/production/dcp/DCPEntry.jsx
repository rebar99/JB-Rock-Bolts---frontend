import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    createDCPEntry,
    deleteDCPRawMaterialIssue,
    fetchDCPEntries,
    fetchDCPHREmployees,
    fetchDCPMachines,
    fetchDCPRawMaterialIssues,
    fetchDCPRawMaterials,
    fetchDCPSettings,
    fetchDCPShifts,
    fetchDCPStageStock,
    fetchProdSettings,
    issueDCPRawMaterial,
    saveProdOperatorNames,
    updateDCPRawMaterialIssue,
} from "@/lib/api";
import ProductionSettings from "../ProductionSettings";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowRightLeft, History, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { FilterableHeader } from "@/components/FilterableHeader";
import { StickyScrollArea } from "@/components/StickyScrollArea";
import { useResizableColumns } from "@/hooks/useResizableColumns";
import { useColumnFilters } from "@/hooks/useColumnFilters";
import { useSortableRows } from "@/hooks/useSortableRows";

const todayISO = () => new Date().toISOString().slice(0, 10);

const STAGES = [
    { key: "cutting", label: "Cutting", next: "Chemical Washing", hasPrev: false },
    { key: "chemical_washing", label: "Chemical Washing", next: "Zinc Coating", hasPrev: true },
    { key: "zinc_coating", label: "Zinc Coating", next: "First Oven", hasPrev: true },
    { key: "first_oven", label: "First Oven", next: "Green Epoxy", hasPrev: true },
    { key: "green_epoxy", label: "Green Epoxy", next: "Second Oven", hasPrev: true },
    { key: "second_oven", label: "Second Oven", next: "Pipe Filling", hasPrev: true },
    { key: "pipe_filling", label: "Pipe Filling", next: "Cement Grouting", hasPrev: true },
    { key: "cement_grouting", label: "Cement Grouting", next: "Final Packing", hasPrev: true },
    { key: "packing", label: "Final Packing", next: "Finished Goods", hasPrev: true },
];

const STAGE_LABEL = Object.fromEntries(STAGES.map((s) => [s.key, s.label]));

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
};

const MACHINE_STATUSES = ["Working", "Maintenance", "Breakdown", "No Production"];

const STATUS_SELECT_CLASS = {
    Working: "border-emerald-300 bg-emerald-50/70 text-emerald-900 font-semibold",
    Maintenance: "border-amber-300 bg-amber-50/70 text-amber-900 font-semibold",
    Breakdown: "border-rose-300 bg-rose-50/70 text-rose-900 font-semibold",
    "No Production": "border-slate-300 bg-slate-100 text-slate-700 font-semibold",
};

const defaultMachineRow = () => ({
    status: "Working",
    raw_material_id: "",
    stock_key: "",
    processed_qty: "",
    operator_name: "",
    rejected_qty: "0",
    wastage_kg: "0",
});

const DCP_COL_WIDTHS = {
    production_date: 115,
    shift_name: 115,
    stage: 165,
    machine_name: 135,
    size_batch: 165,
    processed_qty: 145,
    rejected_qty: 120,
    wastage_kg: 125,
    operator_name: 145,
    incharge_name: 145,
    actions: 140,
};

export default function DCPEntry() {
    const qc = useQueryClient();

    const { data: shifts = [] } = useQuery({ queryKey: ["dcp-shifts"], queryFn: fetchDCPShifts });
    const { data: machines = [] } = useQuery({ queryKey: ["dcp-machines"], queryFn: () => fetchDCPMachines({ active_only: true }) });
    const { data: hrEmps = [] } = useQuery({ queryKey: ["dcp-hr-emps"], queryFn: fetchDCPHREmployees });
    const { data: rawMaterials = [] } = useQuery({ queryKey: ["dcp-raw"], queryFn: fetchDCPRawMaterials });
    const { data: stageStock = [] } = useQuery({ queryKey: ["dcp-stage-stock"], queryFn: () => fetchDCPStageStock() });
    const { data: entries = [], isFetching: loadingEntries } = useQuery({
        queryKey: ["dcp-entries", "all"],
        queryFn: () => fetchDCPEntries({}),
    });
    const { data: settings = {} } = useQuery({ queryKey: ["dcp-settings"], queryFn: fetchDCPSettings });
    const { data: rawIssues = [] } = useQuery({ queryKey: ["dcp-raw-issues"], queryFn: fetchDCPRawMaterialIssues });
    const { data: prodSettings = {} } = useQuery({ queryKey: ["prod-settings"], queryFn: fetchProdSettings });
    const operatorNames = useMemo(() => prodSettings.operator_names_dcp || [], [prodSettings.operator_names_dcp]);

    const saveOperatorsMut = useMutation({
        mutationFn: (names) => saveProdOperatorNames(names, "dcp"),
        onSuccess: () => {
            toast.success("Operator list updated.");
            qc.invalidateQueries({ queryKey: ["prod-settings"] });
        },
        onError: (e) => toast.error(e.message || "Failed to update operator names."),
    });

    // Top Filter Bar State
    const [filterDateFrom, setFilterDateFrom] = useState("");
    const [filterDateTo, setFilterDateTo] = useState("");
    const [filterShiftId, setFilterShiftId] = useState("");
    const [filterStage, setFilterStage] = useState("");
    const [filterMachineId, setFilterMachineId] = useState("");
    const [filterSize, setFilterSize] = useState("");
    const [searchText, setSearchText] = useState("");

    // Modals
    const [entryModalOpen, setEntryModalOpen] = useState(false);
    const [stage, setStage] = useState("");
    const [machineRowState, setMachineRowState] = useState({});
    const [isSavingBatch, setIsSavingBatch] = useState(false);
    const [manageSizesOpen, setManageSizesOpen] = useState(false);
    const [operatorModalOpen, setOperatorModalOpen] = useState(false);
    const [newOperatorName, setNewOperatorName] = useState("");
    const [newOperatorCode, setNewOperatorCode] = useState("");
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
        operator_name: "",
        incharge_id: "",
        incharge_name: "",
        remarks: "",
        extra: {},
    });

    const issueMut = useMutation({
        mutationFn: issueDCPRawMaterial,
        onSuccess: () => {
            toast.success("Raw material issued to DCP Cutting.");
            ["dcp-raw", "dcp-raw-issues", "dcp-dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
            setIssueOpen(false);
            setEditingIssueId(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const updateIssueMut = useMutation({
        mutationFn: ({ id, body }) => updateDCPRawMaterialIssue(id, body),
        onSuccess: () => {
            toast.success("Issued raw material updated.");
            ["dcp-raw", "dcp-raw-issues", "dcp-dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
            setIssueOpen(false);
            setEditingIssueId(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const deleteIssueMut = useMutation({
        mutationFn: deleteDCPRawMaterialIssue,
        onSuccess: (res) => {
            toast.success(res?.message || "Issued raw material deleted.");
            ["dcp-raw", "dcp-raw-issues", "dcp-dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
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
            ["dcp-raw", "dcp-stage-stock", "dcp-entries", "dcp-fg-summary", "dcp-dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
            setForm((f) => ({ ...f, stock_key: "", processed_qty: "", accepted_qty: "", rejected_qty: "0", remarks: "", extra: {} }));
            setEntryModalOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });

    const pendingMap = useMemo(() => {
        const m = new Map();
        stageStock.forEach((s) => {
            m.set(`${s.stage}:${s.product_size || ""}|||${s.batch_number || ""}`, Number(s.pending_qty || 0));
        });
        return m;
    }, [stageStock]);

    const getPendingQty = (e) => {
        if (e.stage === "cutting") return 0;
        return pendingMap.get(`${e.stage}:${e.product_size || ""}|||${e.batch_number || ""}`) ?? 0;
    };

    const uniqueSizes = useMemo(() => {
        const set = new Set();
        entries.forEach((e) => {
            if (e.product_size) set.add(e.product_size);
        });
        return Array.from(set).sort();
    }, [entries]);

    const searchedEntries = useMemo(() => {
        const q = searchText.trim().toLowerCase();
        return entries.filter((e) => {
            if (filterDateFrom && (e.production_date || "") < filterDateFrom) return false;
            if (filterDateTo && (e.production_date || "") > filterDateTo) return false;
            if (filterShiftId && String(e.shift_id) !== String(filterShiftId)) return false;
            if (filterStage && e.stage !== filterStage) return false;
            if (filterMachineId && String(e.machine_id) !== String(filterMachineId)) return false;
            if (filterSize && e.product_size !== filterSize) return false;
            if (!q) return true;
            return (
                (e.machine_name || "").toLowerCase().includes(q) ||
                (e.product_size || "").toLowerCase().includes(q) ||
                (e.batch_number || "").toLowerCase().includes(q) ||
                (e.operator_name || "").toLowerCase().includes(q) ||
                (e.remarks || "").toLowerCase().includes(q) ||
                (STAGE_LABEL[e.stage] || e.stage || "").toLowerCase().includes(q)
            );
        });
    }, [entries, filterDateFrom, filterDateTo, filterShiftId, filterStage, filterMachineId, filterSize, searchText]);

    const entryAccessors = useMemo(() => ({
        production_date: (e) => e.production_date,
        shift_name: (e) => e.shift_name,
        stage: (e) => STAGE_LABEL[e.stage] || e.stage,
        machine_name: (e) => e.machine_name || "—",
        size_batch: (e) => `${e.product_size || "—"} / ${e.batch_number || "—"}`,
        processed_qty: (e) => e.processed_qty ?? 0,
        rejected_qty: (e) => e.rejected_qty ?? 0,
        wastage_kg: (e) => (e.stage === "cutting" ? (e.wastage_kg ?? 0) : "—"),
        operator_name: (e) => e.operator_name || "—",
        incharge_name: (e) => e.incharge_name || "—",
    }), []);

    const { filters: colFilters, setFilter: setColFilter, clearAllFilters: clearColFilters } = useColumnFilters();
    const { widths: colWidths, startResize: startColResize } = useResizableColumns("colw:dcp-entries-v3", DCP_COL_WIDTHS);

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

    const historySummary = useMemo(() => {
        return sortedEntries.reduce(
            (acc, e) => {
                acc.totalProd += Number(e.processed_qty || 0);
                acc.totalRej += Number(e.rejected_qty || 0);
                if (e.stage === "cutting") {
                    acc.totalWastage += Number(e.wastage_kg || 0);
                }
                return acc;
            },
            { totalProd: 0, totalRej: 0, totalWastage: 0 }
        );
    }, [sortedEntries]);

    const stageMeta = STAGES.find((s) => s.key === stage);
    const isCuttingProcess = stage === "cutting";

    const getRowState = (machineId) => machineRowState[String(machineId)] || defaultMachineRow();
    const updateRowState = (machineId, patch) => {
        const key = String(machineId);
        setMachineRowState((prev) => ({
            ...prev,
            [key]: { ...(prev[key] || defaultMachineRow()), ...patch },
        }));
    };

    const stageMachines = useMemo(() => {
        if (!stage) return [];
        const matched = machines.filter((m) => (m.category || "").toLowerCase() === stage);
        if (matched.length === 0 && stage === "packing") {
            return [{ id: "packing-line", machine_name: "Final Packing Line", machine_code: "LINE", isVirtual: true }];
        }
        return matched;
    }, [machines, stage]);

    const pendingOptions = useMemo(
        () => (stage && stage !== "cutting" ? stageStock.filter((s) => s.stage === stage && Number(s.pending_qty || 0) > 0) : []),
        [stageStock, stage]
    );
    const totalPending = useMemo(
        () => pendingOptions.reduce((sum, s) => sum + Number(s.pending_qty || 0), 0),
        [pendingOptions]
    );

    const batchSummary = useMemo(() => {
        let entriesToSave = 0;
        let totalProd = 0;
        let totalRej = 0;
        let totalAcc = 0;
        let totalWastage = 0;
        for (const m of stageMachines) {
            const row = machineRowState[String(m.id)] || defaultMachineRow();
            const prod = Number(row.processed_qty || 0);
            const rej = Number(row.rejected_qty || 0);
            const wast = isCuttingProcess ? Number(row.wastage_kg || 0) : 0;
            if (row.status === "Working" && prod > 0) {
                entriesToSave += 1;
                totalProd += prod;
                totalRej += Math.max(0, rej);
                totalAcc += Math.max(0, prod - Math.max(0, rej));
                totalWastage += Math.max(0, wast);
            }
        }
        return { machineCount: stageMachines.length, entriesToSave, totalProd, totalRej, totalAcc, totalWastage };
    }, [stageMachines, machineRowState, isCuttingProcess]);

    const handleSave = async (e) => {
        e.preventDefault();
        if (!form.production_date) {
            toast.error("Please select Production Date.");
            return;
        }
        if (!form.shift_id) {
            toast.error("Please select Shift.");
            return;
        }
        if (!stage) {
            toast.error("Please select Process.");
            return;
        }
        if (stageMachines.length === 0) {
            toast.error("No active machines found for the selected process.");
            return;
        }

        const payloads = [];
        for (const m of stageMachines) {
            const row = getRowState(m.id);
            const status = row.status || "Working";
            const prodQty = status !== "Working" ? 0 : Number(row.processed_qty || 0);
            const rejQty = Number(row.rejected_qty || 0);
            const wastageKg = isCuttingProcess ? Number(row.wastage_kg || 0) : 0;

            if (prodQty <= 0) continue;

            let product_size = "";
            let batch_number = "";
            let raw_material_id = null;

            if (stage === "cutting") {
                if (!row.raw_material_id) {
                    toast.error(`Please select Size for ${m.machine_name}.`);
                    return;
                }
                raw_material_id = Number(row.raw_material_id);
                const rm = rawMaterials.find((r) => String(r.id) === String(row.raw_material_id));
                if (rm) {
                    product_size = `${rm.material_diameter}`;
                    batch_number = rm.batch_number;
                }
            } else {
                if (!row.stock_key) {
                    toast.error(`Please select Size for ${m.machine_name}.`);
                    return;
                }
                const [sz = "", bn = ""] = (row.stock_key || "").split("|||");
                product_size = sz;
                batch_number = bn;
            }

            if (rejQty < 0 || rejQty > prodQty) {
                toast.error(`Rejected Qty must be between 0 and Production Qty for ${m.machine_name}.`);
                return;
            }
            if (isCuttingProcess && wastageKg < 0) {
                toast.error(`Wastage cannot be negative for ${m.machine_name}.`);
                return;
            }

            const acceptedQty = Math.max(0, prodQty - rejQty);
            payloads.push({
                machine: m,
                body: {
                    stage,
                    production_date: form.production_date,
                    shift_id: Number(form.shift_id),
                    machine_id: m.isVirtual ? null : Number(m.id),
                    raw_material_id,
                    product_size,
                    batch_number,
                    processed_qty: prodQty,
                    accepted_qty: acceptedQty,
                    rejected_qty: rejQty,
                    wastage_kg: isCuttingProcess ? wastageKg : 0,
                    chemical_consumption: 0,
                    zinc_consumption_kg: 0,
                    epoxy_consumption_kg: 0,
                    cement_consumption_kg: 0,
                    extra: {},
                    operator_name: (row.operator_name || "").trim() || null,
                    incharge_name: (form.incharge_name || "").trim() || null,
                    remarks: null,
                },
            });
        }

        if (payloads.length === 0) {
            toast.warning("Enter Production Qty (> 0) for at least one machine to save.");
            return;
        }

        setIsSavingBatch(true);
        const savedIds = [];
        const errors = [];
        try {
            for (const item of payloads) {
                try {
                    await createDCPEntry(item.body);
                    savedIds.push(String(item.machine.id));
                } catch (err) {
                    errors.push(`${item.machine.machine_name}: ${err?.message || "Failed to save"}`);
                }
            }
            if (savedIds.length > 0) {
                ["dcp-raw", "dcp-stage-stock", "dcp-entries", "dcp-fg-summary", "dcp-dashboard"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
            }
            if (errors.length === 0) {
                toast.success(savedIds.length === 1 ? "Production entry saved & stock transferred." : `${savedIds.length} machine entries saved & stock transferred.`);
                setMachineRowState({});
                setEntryModalOpen(false);
            } else {
                if (savedIds.length > 0) {
                    setMachineRowState((prev) => {
                        const next = { ...prev };
                        savedIds.forEach((id) => { next[id] = defaultMachineRow(); });
                        return next;
                    });
                    toast.success(`Saved ${savedIds.length} entry(ies).`);
                }
                toast.error(errors.join(" | "));
            }
        } finally {
            setIsSavingBatch(false);
        }
    };

    return (
        <div className="space-y-4">
            {/* Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="text-lg font-bold text-slate-900">DCP Anchor — Production Entry &amp; History</h2>
                    <p className="text-xs text-slate-500">All-process production records with filters, sorting &amp; stage-wise pending tracking</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        size="sm"
                        className="bg-slate-900 hover:bg-slate-800 text-white"
                        onClick={() => {
                            setStage("");
                            setMachineRowState({});
                            setForm((f) => ({ ...f, machine_id: "", stock_key: "", extra: {} }));
                            setEntryModalOpen(true);
                        }}
                    >
                        <Plus className="mr-1.5 h-4 w-4" /> Production Entry
                    </Button>
                </div>
            </div>

            {/* Unified Filter Bar (From Date, To Date, Shift, Process, Machine, Size, Search, Reset All) */}
            <div className="rounded-xl border bg-white p-3 shadow-sm grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs items-end">
                <label className="space-y-1">
                    <span className="font-semibold text-slate-600 block">From Date</span>
                    <input type="date" value={filterDateFrom} onChange={(e) => setFilterDateFrom(e.target.value)} className="h-9 w-full rounded-md border px-2 bg-white" />
                </label>
                <label className="space-y-1">
                    <span className="font-semibold text-slate-600 block">To Date</span>
                    <input type="date" value={filterDateTo} onChange={(e) => setFilterDateTo(e.target.value)} className="h-9 w-full rounded-md border px-2 bg-white" />
                </label>
                <label className="space-y-1">
                    <span className="font-semibold text-slate-600 block">Shift</span>
                    <select value={filterShiftId} onChange={(e) => setFilterShiftId(e.target.value)} className="h-9 w-full rounded-md border px-2 bg-white">
                        <option value="">All Shifts</option>
                        {shifts.map((s) => <option key={s.id} value={s.id}>{s.shift_name}</option>)}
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
                        {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                    </select>
                </label>
                <label className="space-y-1">
                    <span className="font-semibold text-slate-600 block">Machine</span>
                    <select value={filterMachineId} onChange={(e) => setFilterMachineId(e.target.value)} className="h-9 w-full rounded-md border px-2 bg-white">
                        <option value="">All Machines</option>
                        {machines
                            .filter((m) => !filterStage || (m.category || "").toLowerCase() === filterStage)
                            .map((m) => <option key={m.id} value={m.id}>{m.machine_name} ({m.machine_code})</option>)}
                    </select>
                </label>
                <label className="space-y-1">
                    <span className="font-semibold text-slate-600 block">Size</span>
                    <select value={filterSize} onChange={(e) => setFilterSize(e.target.value)} className="h-9 w-full rounded-md border px-2 bg-white">
                        <option value="">All Sizes</option>
                        {uniqueSizes.map((sz) => <option key={sz} value={sz}>{sz}</option>)}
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
                            placeholder="Size, batch, operator..."
                            className="h-9 w-full rounded-md border pl-7 pr-2 bg-white"
                        />
                    </div>
                </label>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 w-full text-xs"
                    onClick={() => {
                        setFilterDateFrom("");
                        setFilterDateTo("");
                        setFilterShiftId("");
                        setFilterStage("");
                        setFilterMachineId("");
                        setFilterSize("");
                        setSearchText("");
                        clearColFilters();
                    }}
                >
                    Reset All
                </Button>
            </div>

            {/* All-Process Production History Table */}
            <div className="rounded-xl border bg-white shadow-sm">
                <div className="rounded-t-xl border-b bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">
                            Production Entries History ({sortedEntries.length})
                        </span>
                        {sortedEntries.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                <span className="rounded-md border bg-white px-2.5 py-0.5 font-semibold text-slate-700">
                                    Production Qty: <strong className="tabular-nums text-slate-900">{historySummary.totalProd.toLocaleString("en-IN")}</strong>
                                </span>
                                <span className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-0.5 font-semibold text-rose-800">
                                    Rejected Qty: <strong className="tabular-nums">{historySummary.totalRej.toLocaleString("en-IN")}</strong>
                                </span>
                                {historySummary.totalWastage > 0 && (
                                    <span className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-semibold text-amber-800">
                                        Wastage: <strong className="tabular-nums">{historySummary.totalWastage.toLocaleString("en-IN")} KG</strong>
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                    {Object.keys(colFilters).length > 0 && (
                        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={clearColFilters}>
                            Clear Column Filters
                        </Button>
                    )}
                </div>
                <StickyScrollArea>
                    <table className="w-full table-fixed text-xs" style={{ minWidth: Object.values(colWidths).reduce((a, b) => a + b, 0) }}>
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 uppercase tracking-wider text-[11px]">
                            <tr>
                                <FilterableHeader label="Date" columnKey="production_date" type="date" accessor={entryAccessors.production_date} sortConfig={sortConfig} setSort={setSort} width={colWidths.production_date} onResizeStart={startColResize("production_date")} rows={searchedEntries} filterValue={colFilters.production_date} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Shift" columnKey="shift_name" accessor={entryAccessors.shift_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.shift_name} onResizeStart={startColResize("shift_name")} rows={searchedEntries} filterValue={colFilters.shift_name} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Process" columnKey="stage" accessor={entryAccessors.stage} sortConfig={sortConfig} setSort={setSort} width={colWidths.stage} onResizeStart={startColResize("stage")} rows={searchedEntries} filterValue={colFilters.stage} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Machine" columnKey="machine_name" accessor={entryAccessors.machine_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.machine_name} onResizeStart={startColResize("machine_name")} rows={searchedEntries} filterValue={colFilters.machine_name} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Size / Batch" columnKey="size_batch" accessor={entryAccessors.size_batch} sortConfig={sortConfig} setSort={setSort} width={colWidths.size_batch} onResizeStart={startColResize("size_batch")} rows={searchedEntries} filterValue={colFilters.size_batch} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Production Qty" columnKey="processed_qty" type="number" accessor={entryAccessors.processed_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.processed_qty} onResizeStart={startColResize("processed_qty")} rows={searchedEntries} filterValue={colFilters.processed_qty} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Rejected Qty" columnKey="rejected_qty" type="number" accessor={entryAccessors.rejected_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.rejected_qty} onResizeStart={startColResize("rejected_qty")} rows={searchedEntries} filterValue={colFilters.rejected_qty} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Wastage (KG)" columnKey="wastage_kg" type="number" accessor={entryAccessors.wastage_kg} sortConfig={sortConfig} setSort={setSort} width={colWidths.wastage_kg} onResizeStart={startColResize("wastage_kg")} rows={searchedEntries} filterValue={colFilters.wastage_kg} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Operator" columnKey="operator_name" accessor={entryAccessors.operator_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.operator_name} onResizeStart={startColResize("operator_name")} rows={searchedEntries} filterValue={colFilters.operator_name} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Incharge" columnKey="incharge_name" accessor={entryAccessors.incharge_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.incharge_name} onResizeStart={startColResize("incharge_name")} rows={searchedEntries} filterValue={colFilters.incharge_name} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <th style={{ width: colWidths.actions }} className="relative px-2.5 py-2.5 text-center select-none whitespace-nowrap">
                                    Status / Actions
                                    <span onMouseDown={startColResize("actions")} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40" />
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {loadingEntries ? (
                                <tr><td colSpan={11} className="p-8 text-center text-slate-400">Loading production entries...</td></tr>
                            ) : sortedEntries.length ? sortedEntries.map((r) => (
                                <tr key={r.id} className="hover:bg-slate-50">
                                    <td className="px-2.5 py-2.5 text-center whitespace-nowrap font-medium text-slate-800">{r.production_date}</td>
                                    <td className="px-2.5 py-2.5 text-center whitespace-nowrap">{r.shift_name}</td>
                                    <td className="px-2.5 py-2.5 text-center font-medium whitespace-nowrap">{STAGE_LABEL[r.stage] || r.stage}</td>
                                    <td className="px-2.5 py-2.5 text-center font-semibold whitespace-nowrap">{r.machine_name || "—"}</td>
                                    <td className="px-2.5 py-2.5 text-center font-semibold whitespace-nowrap">{r.product_size} / {r.batch_number || "—"}</td>
                                    <td className="px-2.5 py-2.5 text-center font-semibold tabular-nums whitespace-nowrap">{r.processed_qty}</td>
                                    <td className="px-2.5 py-2.5 text-center text-rose-700 font-bold tabular-nums whitespace-nowrap">{r.rejected_qty}</td>
                                    <td className="px-2.5 py-2.5 text-center tabular-nums whitespace-nowrap">
                                        {r.stage === "cutting" ? (
                                            <span className={Number(r.wastage_kg || 0) > 0 ? "font-bold text-amber-800" : "text-slate-500"}>
                                                {r.wastage_kg ?? 0}
                                            </span>
                                        ) : (
                                            <span className="text-slate-400">—</span>
                                        )}
                                    </td>
                                    <td className="px-2.5 py-2.5 text-center truncate" title={r.operator_name || ""}>{r.operator_name || "—"}</td>
                                    <td className="px-2.5 py-2.5 text-center truncate" title={r.incharge_name || ""}>{r.incharge_name || "—"}</td>
                                    <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                                        <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                            Saved
                                        </span>
                                    </td>
                                </tr>
                            )) : (
                                <tr><td colSpan={11} className="p-8 text-center text-slate-400">No production entries found.</td></tr>
                            )}
                        </tbody>
                    </table>
                </StickyScrollArea>
            </div>

            {/* Production Entry Form Modal - Wide ERP Machine-Wise Layout */}
            <Dialog open={entryModalOpen} onOpenChange={setEntryModalOpen}>
                <DialogContent className="w-[96vw] max-w-[1520px] max-h-[92vh] flex flex-col overflow-hidden p-0 gap-0">
                    <DialogHeader className="shrink-0 border-b bg-slate-50 px-6 py-4 pr-12">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                                <DialogTitle className="text-lg font-bold text-slate-900">
                                    {stageMeta ? `${stageMeta.label} — Production Entry` : "Production Entry"}
                                </DialogTitle>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Enter common shift details above, then record machine-wise production below. Accepted quantity transfers automatically to the next stage.
                                </p>
                            </div>
                            {stageMeta?.hasPrev && (
                                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                                    Available Pending Qty: {totalPending.toLocaleString("en-IN")} Nos
                                    {pendingOptions.length > 0 && (
                                        <span className="ml-2 font-normal text-amber-800">
                                            ({pendingOptions.map((s) => `${s.product_size}: ${s.pending_qty}`).join(", ")})
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                    </DialogHeader>

                    <form onSubmit={handleSave} className="flex flex-1 flex-col min-h-0 overflow-hidden">
                        {/* Top Section: Exact Sequence */}
                        <div className="shrink-0 border-b bg-white px-6 py-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                                <label className="space-y-1.5">
                                    <span className="font-semibold text-slate-700 block">
                                        1. Production Date <span className="text-rose-500">*</span>
                                    </span>
                                    <input
                                        type="date"
                                        required
                                        value={form.production_date}
                                        onChange={(e) => setForm((f) => ({ ...f, production_date: e.target.value }))}
                                        className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                    />
                                </label>
                                <label className="space-y-1.5">
                                    <span className="font-semibold text-slate-700 block">
                                        2. Shift <span className="text-rose-500">*</span>
                                    </span>
                                    <select
                                        required
                                        value={form.shift_id}
                                        onChange={(e) => setForm((f) => ({ ...f, shift_id: e.target.value }))}
                                        className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                    >
                                        <option value="">-- Select Shift --</option>
                                        {shifts.filter((s) => s.is_active !== false).map((s) => (
                                            <option key={s.id} value={s.id}>{s.shift_name} ({s.start_time}-{s.end_time})</option>
                                        ))}
                                    </select>
                                </label>
                                <label className="space-y-1.5">
                                    <span className="font-semibold text-slate-700 block">
                                        3. Shift Incharge Name
                                    </span>
                                    <input
                                        type="text"
                                        value={form.incharge_name}
                                        onChange={(e) => setForm((f) => ({ ...f, incharge_name: e.target.value }))}
                                        placeholder="Enter shift incharge name"
                                        className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                    />
                                </label>
                                <label className="space-y-1.5">
                                    <span className="font-semibold text-slate-700 block">
                                        4. Process <span className="text-rose-500">*</span>
                                    </span>
                                    <select
                                        required
                                        value={stage}
                                        onChange={(e) => {
                                            setStage(e.target.value);
                                            setMachineRowState({});
                                        }}
                                        className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-medium focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                    >
                                        <option value="">-- Select Process --</option>
                                        {STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                                    </select>
                                </label>
                            </div>
                        </div>

                        {/* Dynamic Machine-Wise Production Table */}
                        <div className="flex-1 min-h-0 overflow-hidden bg-slate-50/60 px-6 py-4 flex flex-col">
                            {!stage ? (
                                <div className="flex flex-1 min-h-[240px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white p-8 text-center">
                                    <p className="text-sm font-semibold text-slate-700">Select a Process to Load Machines</p>
                                    <p className="mt-1 text-xs text-slate-500">
                                        All active machines under the selected process will appear here for bulk shift entry.
                                    </p>
                                </div>
                            ) : stageMachines.length === 0 ? (
                                <div className="flex flex-1 min-h-[240px] flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50/50 p-8 text-center">
                                    <p className="text-sm font-semibold text-amber-900">No active machines found for "{stageMeta?.label}"</p>
                                    <p className="mt-1 text-xs text-amber-700">
                                        Add or activate machines under this process in Machine Management.
                                    </p>
                                </div>
                            ) : (
                                <div className="flex flex-1 min-h-0 flex-col rounded-xl border border-slate-300 bg-white shadow-sm overflow-hidden">
                                    <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b bg-slate-100/80 px-4 py-2.5 text-xs">
                                        <span className="font-bold text-slate-800 uppercase tracking-wide">
                                            Machine-Wise Production Entry ({stageMachines.length} Machine{stageMachines.length !== 1 ? "s" : ""})
                                        </span>
                                        <span className="text-slate-500">
                                            {isCuttingProcess
                                                ? "Cutting process selected — Wastage (KG) column enabled."
                                                : "Rows with Maintenance, Breakdown, No Production, or Qty 0 are skipped on save."}
                                        </span>
                                    </div>
                                    <div className="flex-1 min-h-0 overflow-auto">
                                        <table className={`w-full border-collapse text-xs ${isCuttingProcess ? "min-w-[1120px]" : "min-w-[980px]"}`}>
                                            <thead className="sticky top-0 z-10 bg-slate-200 text-slate-800 border-b border-slate-300">
                                                <tr className="text-left uppercase tracking-wider text-[11px]">
                                                    <th className="px-3 py-3 font-bold border-r border-slate-300/70 w-[200px]">Machine Name</th>
                                                    <th className="px-3 py-3 font-bold border-r border-slate-300/70 w-[160px]">Status</th>
                                                    <th className="px-3 py-3 font-bold border-r border-slate-300/70 w-[230px]">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span>Size</span>
                                                            <button
                                                                type="button"
                                                                onClick={() => setManageSizesOpen(true)}
                                                                className="inline-flex items-center gap-0.5 rounded border border-indigo-300 bg-white px-2 py-0.5 text-[10px] font-bold normal-case tracking-normal text-indigo-700 hover:bg-indigo-50"
                                                            >
                                                                <Plus className="h-3 w-3" /> Add Size
                                                            </button>
                                                        </div>
                                                    </th>
                                                    <th className="px-3 py-3 font-bold border-r border-slate-300/70 w-[150px]">Production Qty</th>
                                                    <th className="px-3 py-3 font-bold border-r border-slate-300/70 w-[210px]">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span>Operator Name</span>
                                                            <button
                                                                type="button"
                                                                onClick={() => setOperatorModalOpen(true)}
                                                                className="inline-flex items-center gap-0.5 rounded border border-indigo-300 bg-white px-2 py-0.5 text-[10px] font-bold normal-case tracking-normal text-indigo-700 hover:bg-indigo-50"
                                                            >
                                                                <Plus className="h-3 w-3" /> Add Name
                                                            </button>
                                                        </div>
                                                    </th>
                                                    <th className={`px-3 py-3 font-bold ${isCuttingProcess ? "border-r border-slate-300/70" : ""} w-[150px]`}>Rejected Qty</th>
                                                    {isCuttingProcess && (
                                                        <th className="px-3 py-3 font-bold w-[140px]">Wastage (KG)</th>
                                                    )}
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-200">
                                                {stageMachines.map((m, idx) => {
                                                    const row = getRowState(m.id);
                                                    const isRowDisabled = row.status !== "Working";
                                                    const prodVal = Number(row.processed_qty || 0);
                                                    const rejVal = Number(row.rejected_qty || 0);
                                                    const accVal = Math.max(0, prodVal - rejVal);
                                                    return (
                                                        <tr
                                                            key={m.id}
                                                            className={`${
                                                                isRowDisabled
                                                                    ? "bg-slate-50/90 opacity-85"
                                                                    : idx % 2 === 0
                                                                        ? "bg-white hover:bg-blue-50/30"
                                                                        : "bg-slate-50/40 hover:bg-blue-50/30"
                                                            } transition-colors align-top`}
                                                        >
                                                            <td className="px-3 py-3 border-r border-slate-200/80">
                                                                <div className="font-bold text-slate-900 text-sm leading-tight">{m.machine_name}</div>
                                                                {m.machine_code && (
                                                                    <div className="mt-0.5 text-[11px] font-medium text-slate-500">Code: {m.machine_code}</div>
                                                                )}
                                                            </td>
                                                            <td className="px-3 py-2.5 border-r border-slate-200/80">
                                                                <select
                                                                    value={row.status}
                                                                    onChange={(e) => {
                                                                        const nextStatus = e.target.value;
                                                                        if (nextStatus !== "Working") {
                                                                            updateRowState(m.id, {
                                                                                status: nextStatus,
                                                                                processed_qty: "0",
                                                                                rejected_qty: "0",
                                                                                wastage_kg: "0",
                                                                            });
                                                                        } else {
                                                                            updateRowState(m.id, {
                                                                                status: nextStatus,
                                                                                processed_qty: row.processed_qty === "0" ? "" : row.processed_qty,
                                                                            });
                                                                        }
                                                                    }}
                                                                    className={`h-9 w-full rounded-md border px-2 text-xs focus:outline-none focus:ring-1 focus:ring-slate-400 ${STATUS_SELECT_CLASS[row.status] || "bg-white"}`}
                                                                >
                                                                    {MACHINE_STATUSES.map((st) => (
                                                                        <option key={st} value={st}>{st}</option>
                                                                    ))}
                                                                </select>
                                                            </td>
                                                            <td className="px-3 py-2.5 border-r border-slate-200/80">
                                                                {isCuttingProcess ? (
                                                                    <select
                                                                        value={row.raw_material_id}
                                                                        onChange={(e) => updateRowState(m.id, { raw_material_id: e.target.value })}
                                                                        disabled={isRowDisabled}
                                                                        className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs disabled:bg-slate-100 disabled:text-slate-400"
                                                                    >
                                                                        <option value="">-- Select Size --</option>
                                                                        {rawMaterials.filter((r) => r.available_qty_nos > 0).map((r) => (
                                                                            <option key={r.id} value={r.id}>{r.material_diameter} ({r.batch_number}) — Avail: {r.available_qty_nos}</option>
                                                                        ))}
                                                                    </select>
                                                                ) : (
                                                                    <select
                                                                        value={row.stock_key}
                                                                        onChange={(e) => updateRowState(m.id, { stock_key: e.target.value })}
                                                                        disabled={isRowDisabled}
                                                                        className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs disabled:bg-slate-100 disabled:text-slate-400"
                                                                    >
                                                                        <option value="">-- Select Size --</option>
                                                                        {pendingOptions.map((s) => (
                                                                            <option key={s.id} value={`${s.product_size}|||${s.batch_number}`}>{s.product_size} | {s.batch_number} (Pend: {s.pending_qty})</option>
                                                                        ))}
                                                                    </select>
                                                                )}
                                                            </td>
                                                            <td className="px-3 py-2.5 border-r border-slate-200/80">
                                                                <input
                                                                    type="number"
                                                                    step="any"
                                                                    min="0"
                                                                    value={isRowDisabled ? "0" : row.processed_qty}
                                                                    onChange={(e) => updateRowState(m.id, { processed_qty: e.target.value })}
                                                                    disabled={isRowDisabled}
                                                                    placeholder="0"
                                                                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm font-bold text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-500"
                                                                />
                                                                {!isRowDisabled && prodVal > 0 && (
                                                                    <div className={`mt-1 text-[10px] font-bold tabular-nums ${rejVal > prodVal ? "text-rose-600" : "text-emerald-700"}`}>
                                                                        {rejVal > prodVal ? "Rejected > Prod!" : `Accepted: ${accVal}`}
                                                                    </div>
                                                                )}
                                                            </td>
                                                            <td className="px-3 py-2.5 border-r border-slate-200/80">
                                                                <select
                                                                    value={row.operator_name}
                                                                    onChange={(e) => updateRowState(m.id, { operator_name: e.target.value })}
                                                                    disabled={isRowDisabled}
                                                                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs disabled:bg-slate-100 disabled:text-slate-400"
                                                                >
                                                                    <option value="">-- Select Operator --</option>
                                                                    {operatorNames.map((n) => (
                                                                        <option key={n} value={n}>{n}</option>
                                                                    ))}
                                                                </select>
                                                            </td>
                                                            <td className={`px-3 py-2.5 ${isCuttingProcess ? "border-r border-slate-200/80" : ""}`}>
                                                                <input
                                                                    type="number"
                                                                    step="any"
                                                                    min="0"
                                                                    value={isRowDisabled ? "0" : row.rejected_qty}
                                                                    onChange={(e) => updateRowState(m.id, { rejected_qty: e.target.value })}
                                                                    disabled={isRowDisabled}
                                                                    placeholder="0"
                                                                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm font-bold text-rose-700 tabular-nums disabled:bg-slate-100 disabled:text-slate-400"
                                                                />
                                                            </td>
                                                            {isCuttingProcess && (
                                                                <td className="px-3 py-2.5">
                                                                    <input
                                                                        type="number"
                                                                        step="any"
                                                                        min="0"
                                                                        value={isRowDisabled ? "0" : row.wastage_kg}
                                                                        onChange={(e) => updateRowState(m.id, { wastage_kg: e.target.value })}
                                                                        disabled={isRowDisabled}
                                                                        placeholder="0"
                                                                        className="h-9 w-full rounded-md border border-amber-300 bg-amber-50/40 px-2.5 text-sm font-semibold text-amber-900 tabular-nums disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-400"
                                                                    />
                                                                </td>
                                                            )}
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </div>

                        <DialogFooter className="shrink-0 border-t bg-slate-50 px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                {stage && stageMachines.length > 0 && (
                                    <>
                                        <span className="rounded-md border bg-white px-2.5 py-1 font-semibold text-slate-700">
                                            Entries to Save: <strong className="text-slate-900">{batchSummary.entriesToSave}</strong> / {batchSummary.machineCount}
                                        </span>
                                        <span className="rounded-md border bg-white px-2.5 py-1 font-semibold text-slate-700">
                                            Total Prod: <strong className="tabular-nums text-slate-900">{batchSummary.totalProd.toLocaleString("en-IN")}</strong>
                                        </span>
                                        <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                                            Accepted: <strong className="tabular-nums">{batchSummary.totalAcc.toLocaleString("en-IN")}</strong>
                                        </span>
                                        <span className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 font-semibold text-rose-800">
                                            Rejected: <strong className="tabular-nums">{batchSummary.totalRej.toLocaleString("en-IN")}</strong>
                                        </span>
                                        {isCuttingProcess && (
                                            <span className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
                                                Wastage: <strong className="tabular-nums">{batchSummary.totalWastage.toLocaleString("en-IN")} KG</strong>
                                            </span>
                                        )}
                                    </>
                                )}
                            </div>
                            <div className="flex items-center justify-end gap-2">
                                <Button type="button" variant="outline" onClick={() => setEntryModalOpen(false)} disabled={isSavingBatch}>
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={isSavingBatch || !stage || stageMachines.length === 0}
                                    className="bg-slate-900 hover:bg-slate-800 text-white min-w-[180px]"
                                >
                                    <Plus className="mr-1.5 h-4 w-4" />
                                    {isSavingBatch ? "Saving Entries..." : "Save Production Entry"}
                                </Button>
                            </div>
                        </DialogFooter>
                    </form>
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
                                                <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => openEditIssue(iss)}>
                                                    <Pencil className="mr-1 h-3 w-3" /> Edit
                                                </Button>
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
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
                                    <option key={b.id} value={b.id}>{b.batch_number} ({b.material_diameter}) — Avail: {b.available_qty_nos} Nos / {b.available_weight_kg} KG</option>
                                ))}
                            </select>
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1">
                                <span className="font-semibold">Machine</span>
                                <select value={issueForm.machine_id} onChange={(e) => setIssueForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                    <option value="">-- Optional --</option>
                                    {machines.filter((m) => m.category === "cutting").map((m) => <option key={m.id} value={m.id}>{m.machine_name}</option>)}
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
                                <input value={issueForm.remarks} onChange={(e) => setIssueForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => { setIssueOpen(false); setEditingIssueId(null); }}>Cancel</Button>
                        <Button
                            disabled={issueMut.isPending || updateIssueMut.isPending}
                            onClick={() => {
                                const payload = {
                                    raw_material_id: Number(issueForm.raw_material_id),
                                    machine_id: issueForm.machine_id ? Number(issueForm.machine_id) : null,
                                    shift_id: issueForm.shift_id ? Number(issueForm.shift_id) : null,
                                    issue_date: issueForm.issue_date,
                                    issued_qty_nos: Number(issueForm.issued_qty_nos || 0),
                                    issued_weight_kg: Number(issueForm.issued_weight_kg || 0),
                                    remarks: issueForm.remarks || null,
                                };
                                if (editingIssueId) updateIssueMut.mutate({ id: editingIssueId, body: payload });
                                else issueMut.mutate(payload);
                            }}
                        >
                            {editingIssueId ? "Update Issued Stock" : "Issue Raw Material"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Manage Product Sizes Dialog */}
            <Dialog open={manageSizesOpen} onOpenChange={setManageSizesOpen}>
                <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Manage DCP Sizes &amp; Specs</DialogTitle>
                    </DialogHeader>
                    <ProductionSettings forcedTab="sizes" hideTabs unit="dcp" />
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setManageSizesOpen(false)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Manage Operator Names Dialog */}
            <Dialog open={operatorModalOpen} onOpenChange={setOperatorModalOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Manage DCP Operator Names</DialogTitle>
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
