import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    createMPCNC,
    createMPCutting,
    createMPPainting,
    createMPThreading,
    deleteMPRawMaterialIssue,
    fetchMPCNC,
    fetchMPCutting,
    fetchMPHREmployees,
    fetchMPMachines,
    fetchMPPainting,
    fetchMPRawMaterialIssues,
    fetchMPRawMaterials,
    fetchMPShifts,
    fetchMPStageStock,
    fetchMPThreading,
    fetchProdSettings,
    issueMPRawMaterial,
    saveProdOperatorNames,
    updateMPRawMaterialIssue,
} from "@/lib/api";
import ProductionSettings from "../ProductionSettings";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { ArrowRightLeft, History, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { FilterableHeader } from "@/components/FilterableHeader";
import { useResizableColumns } from "@/hooks/useResizableColumns";
import { useColumnFilters } from "@/hooks/useColumnFilters";
import { useSortableRows } from "@/hooks/useSortableRows";

const todayISO = () => new Date().toISOString().slice(0, 10);

const PROCESS_STAGES = [
    { key: "cutting", label: "Pipe Cutting (Grinder)", machineCat: "cutting", prevStage: null },
    { key: "threading", label: "Threading", machineCat: "threading", prevStage: "threading" },
    { key: "cnc", label: "CNC Machine", machineCat: "cnc", prevStage: "cnc" },
    { key: "painting", label: "Painting", machineCat: "painting", prevStage: "painting" },
];

const STAGE_LABEL = {
    cutting: "Pipe Cutting (Grinder)",
    threading: "Threading",
    cnc: "CNC Machine",
    painting: "Painting",
};

const STAGE_PREV_KEY = {
    cutting: null,
    threading: "threading",
    cnc: "cnc",
    painting: "painting",
};

const MP_COL_WIDTHS = {
    production_date: 115,
    shift_name: 110,
    stage: 165,
    machine_name: 135,
    size_label: 160,
    processed_qty: 110,
    accepted_qty: 105,
    pending_qty: 120,
    rejected_qty: 100,
    operator_name: 135,
    remarks: 160,
};

export default function MicropileEntry() {
    const qc = useQueryClient();

    const { data: shifts = [] } = useQuery({ queryKey: ["mp-shifts"], queryFn: fetchMPShifts });
    const { data: machines = [] } = useQuery({ queryKey: ["mp-machines"], queryFn: () => fetchMPMachines({ active_only: true }) });
    const { data: hrEmps = [] } = useQuery({ queryKey: ["mp-hr-emps"], queryFn: fetchMPHREmployees });
    const { data: rawMaterials = [] } = useQuery({ queryKey: ["mp-raw"], queryFn: fetchMPRawMaterials });
    const { data: stageStock = [] } = useQuery({ queryKey: ["mp-stage-stock"], queryFn: () => fetchMPStageStock() });

    const { data: cuttingRows = [] } = useQuery({ queryKey: ["mp-cutting"], queryFn: fetchMPCutting });
    const { data: threadingRows = [] } = useQuery({ queryKey: ["mp-threading"], queryFn: fetchMPThreading });
    const { data: cncRows = [] } = useQuery({ queryKey: ["mp-cnc"], queryFn: fetchMPCNC });
    const { data: paintingRows = [] } = useQuery({ queryKey: ["mp-painting"], queryFn: fetchMPPainting });
    const { data: rawIssues = [] } = useQuery({ queryKey: ["mp-raw-issues"], queryFn: fetchMPRawMaterialIssues });
    const { data: prodSettings = {} } = useQuery({ queryKey: ["prod-settings"], queryFn: fetchProdSettings });
    const operatorNames = useMemo(() => prodSettings.operator_names_micropile || [], [prodSettings.operator_names_micropile]);

    const saveOperatorsMut = useMutation({
        mutationFn: (names) => saveProdOperatorNames(names, "micropile"),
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
    const [processStage, setProcessStage] = useState("");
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
        required_cutting_length: "",
        total_pipes_issued: "",
        total_weight_issued: "",
        thread_size: "",
        thread_length: "",
        paint_type: "",
        paint_colour: "",
        processed_qty: "",
        accepted_qty: "",
        rejected_qty: "0",
        wastage: "0",
        rejection_reason: "",
        operator_id: "",
        operator_name: "",
        incharge_id: "",
        incharge_name: "",
        remarks: "",
    });

    const invalidateAll = () => {
        ["mp-raw", "mp-raw-issues", "mp-fg-summary", "mp-stage-stock", "mp-cutting", "mp-threading", "mp-cnc", "mp-painting", "mp-dispatches", "mp-dashboard"].forEach((k) =>
            qc.invalidateQueries({ queryKey: [k] })
        );
    };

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

    const resetEntryForm = () => {
        setForm((f) => ({
            ...f,
            machine_id: "",
            raw_material_id: "",
            stock_key: "",
            processed_qty: "",
            accepted_qty: "",
            rejected_qty: "0",
            wastage: "0",
            rejection_reason: "",
            remarks: "",
        }));
    };

    const cutMut = useMutation({
        mutationFn: createMPCutting,
        onSuccess: () => {
            toast.success("Cutting saved & accepted qty transferred to Threading.");
            invalidateAll();
            resetEntryForm();
            setEntryModalOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });
    const thrMut = useMutation({
        mutationFn: createMPThreading,
        onSuccess: () => {
            toast.success("Threading saved & accepted qty transferred to CNC.");
            invalidateAll();
            resetEntryForm();
            setEntryModalOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });
    const cncMut = useMutation({
        mutationFn: createMPCNC,
        onSuccess: () => {
            toast.success("CNC saved & accepted qty transferred to Painting.");
            invalidateAll();
            resetEntryForm();
            setEntryModalOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });
    const paintMut = useMutation({
        mutationFn: createMPPainting,
        onSuccess: () => {
            toast.success("Painting saved & accepted qty transferred to Ready for Dispatch.");
            invalidateAll();
            resetEntryForm();
            setEntryModalOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });

    const parseStockKey = (key) => {
        const [pipe_diameter = "", pipe_length = ""] = (key || "").split("|||");
        return { pipe_diameter, pipe_length };
    };

    // Unified All-Process Entries
    const allEntries = useMemo(() => {
        const list = [
            ...cuttingRows.map((r) => ({
                uid: `cut-${r.id}`,
                id: r.id,
                stage: "cutting",
                production_date: r.production_date,
                shift_id: r.shift_id,
                shift_name: r.shift_name,
                machine_id: r.machine_id,
                machine_name: r.machine_name,
                pipe_diameter: r.pipe_diameter,
                pipe_length: r.required_cutting_length,
                size_label: `${r.pipe_diameter || ""} / ${r.required_cutting_length || ""}`.replace(/^\s*\/\s*|\s*\/\s*$/g, "") || r.batch_number || "—",
                processed_qty: r.total_pieces_cut ?? 0,
                accepted_qty: r.accepted_qty ?? 0,
                rejected_qty: r.rejected_qty ?? 0,
                operator_name: r.operator_name || "—",
                remarks: r.remarks || "—",
            })),
            ...threadingRows.map((r) => ({
                uid: `thr-${r.id}`,
                id: r.id,
                stage: "threading",
                production_date: r.production_date,
                shift_id: r.shift_id,
                shift_name: r.shift_name,
                machine_id: r.machine_id,
                machine_name: r.machine_name,
                pipe_diameter: r.pipe_diameter,
                pipe_length: r.pipe_length,
                size_label: `${r.pipe_diameter || ""} / ${r.pipe_length || ""}`.replace(/^\s*\/\s*|\s*\/\s*$/g, "") || "—",
                processed_qty: r.actual_threading_qty ?? 0,
                accepted_qty: r.accepted_qty ?? 0,
                rejected_qty: r.rejected_qty ?? 0,
                operator_name: r.operator_name || "—",
                remarks: r.remarks || "—",
            })),
            ...cncRows.map((r) => ({
                uid: `cnc-${r.id}`,
                id: r.id,
                stage: "cnc",
                production_date: r.production_date,
                shift_id: r.shift_id,
                shift_name: r.shift_name,
                machine_id: r.machine_id,
                machine_name: r.machine_name,
                pipe_diameter: r.pipe_diameter,
                pipe_length: r.pipe_length,
                size_label: r.pipe_size || `${r.pipe_diameter || ""} / ${r.pipe_length || ""}`.replace(/^\s*\/\s*|\s*\/\s*$/g, "") || "—",
                processed_qty: r.actual_processed_qty ?? 0,
                accepted_qty: r.accepted_qty ?? 0,
                rejected_qty: r.rejected_qty ?? 0,
                operator_name: r.operator_name || "—",
                remarks: r.remarks || "—",
            })),
            ...paintingRows.map((r) => ({
                uid: `pnt-${r.id}`,
                id: r.id,
                stage: "painting",
                production_date: r.painting_date,
                shift_id: r.shift_id,
                shift_name: r.shift_name,
                machine_id: null,
                machine_name: "Painting Line",
                pipe_diameter: r.pipe_diameter,
                pipe_length: r.pipe_length,
                size_label: r.product_size || `${r.pipe_diameter || ""} / ${r.pipe_length || ""}`.replace(/^\s*\/\s*|\s*\/\s*$/g, "") || "—",
                processed_qty: r.actual_painted_qty ?? 0,
                accepted_qty: r.accepted_qty ?? 0,
                rejected_qty: r.rejected_qty ?? 0,
                operator_name: r.operator_name || "—",
                remarks: r.remarks || "—",
            })),
        ];
        return list.sort((a, b) => (b.production_date || "").localeCompare(a.production_date || "") || Number(b.id) - Number(a.id));
    }, [cuttingRows, threadingRows, cncRows, paintingRows]);

    const pendingMap = useMemo(() => {
        const m = new Map();
        stageStock.forEach((s) => {
            m.set(`${s.stage}:${s.pipe_diameter}|||${s.pipe_length}`, Number(s.pending_qty || 0));
        });
        return m;
    }, [stageStock]);

    const getPendingQty = (e) => {
        const prev = STAGE_PREV_KEY[e.stage];
        if (!prev) return 0;
        return pendingMap.get(`${prev}:${e.pipe_diameter || ""}|||${e.pipe_length || ""}`) ?? 0;
    };

    const uniqueSizes = useMemo(() => {
        const set = new Set();
        allEntries.forEach((e) => {
            if (e.size_label && e.size_label !== "—") set.add(e.size_label);
        });
        return Array.from(set).sort();
    }, [allEntries]);

    const searchedEntries = useMemo(() => {
        const q = searchText.trim().toLowerCase();
        return allEntries.filter((e) => {
            if (filterDateFrom && (e.production_date || "") < filterDateFrom) return false;
            if (filterDateTo && (e.production_date || "") > filterDateTo) return false;
            if (filterShiftId && String(e.shift_id) !== String(filterShiftId)) return false;
            if (filterStage && e.stage !== filterStage) return false;
            if (filterMachineId && String(e.machine_id) !== String(filterMachineId)) return false;
            if (filterSize && e.size_label !== filterSize) return false;
            if (!q) return true;
            return (
                (e.machine_name || "").toLowerCase().includes(q) ||
                (e.size_label || "").toLowerCase().includes(q) ||
                (e.operator_name || "").toLowerCase().includes(q) ||
                (e.remarks || "").toLowerCase().includes(q) ||
                (STAGE_LABEL[e.stage] || "").toLowerCase().includes(q)
            );
        });
    }, [allEntries, filterDateFrom, filterDateTo, filterShiftId, filterStage, filterMachineId, filterSize, searchText]);

    const entryAccessors = useMemo(() => ({
        production_date: (e) => e.production_date,
        shift_name: (e) => e.shift_name,
        stage: (e) => STAGE_LABEL[e.stage] || e.stage,
        machine_name: (e) => e.machine_name || "—",
        size_label: (e) => e.size_label,
        processed_qty: (e) => e.processed_qty ?? 0,
        accepted_qty: (e) => e.accepted_qty ?? 0,
        pending_qty: (e) => {
            const prev = STAGE_PREV_KEY[e.stage];
            return prev ? (pendingMap.get(`${prev}:${e.pipe_diameter || ""}|||${e.pipe_length || ""}`) ?? 0) : 0;
        },
        rejected_qty: (e) => e.rejected_qty ?? 0,
        operator_name: (e) => e.operator_name || "—",
        remarks: (e) => e.remarks || "—",
    }), [pendingMap]);

    const { filters: colFilters, setFilter: setColFilter, clearAllFilters: clearColFilters } = useColumnFilters();
    const { widths: colWidths, startResize: startColResize } = useResizableColumns("colw:mp-entries-v1", MP_COL_WIDTHS);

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

    const currentStageMeta = PROCESS_STAGES.find((s) => s.key === processStage);
    const modalMachines = useMemo(
        () => (processStage ? machines.filter((m) => (m.category || "").toLowerCase() === processStage) : []),
        [machines, processStage]
    );
    const pendingOptions = useMemo(
        () => (currentStageMeta?.prevStage ? stageStock.filter((s) => s.stage === currentStageMeta.prevStage && Number(s.pending_qty || 0) > 0) : []),
        [stageStock, currentStageMeta]
    );
    const totalPrevPending = useMemo(
        () => pendingOptions.reduce((sum, s) => sum + Number(s.pending_qty || 0), 0),
        [pendingOptions]
    );
    const selectedPendingQty = useMemo(() => {
        if (!currentStageMeta?.prevStage || !form.stock_key) return null;
        const { pipe_diameter, pipe_length } = parseStockKey(form.stock_key);
        const match = pendingOptions.find((s) => s.pipe_diameter === pipe_diameter && s.pipe_length === pipe_length);
        return match ? Number(match.pending_qty || 0) : 0;
    }, [currentStageMeta, form.stock_key, pendingOptions]);

    const handleModalSubmit = (e) => {
        e.preventDefault();
        if (!processStage) {
            toast.error("Please select a Process.");
            return;
        }
        if (processStage === "cutting") {
            cutMut.mutate({
                production_date: form.production_date,
                shift_id: Number(form.shift_id),
                machine_id: Number(form.machine_id),
                raw_material_id: Number(form.raw_material_id),
                required_cutting_length: form.required_cutting_length,
                total_pipes_issued: Number(form.total_pipes_issued || 0),
                total_weight_issued: Number(form.total_weight_issued || 0),
                total_pieces_cut: Number(form.processed_qty || 0),
                accepted_qty: Number(form.accepted_qty || 0),
                rejected_qty: Number(form.rejected_qty || 0),
                wastage: Number(form.wastage || 0),
                operator_name: (form.operator_name || "").trim() || null,
                incharge_name: (form.incharge_name || "").trim() || null,
                remarks: form.remarks || null,
            });
            return;
        }
        const { pipe_diameter, pipe_length } = parseStockKey(form.stock_key);
        if (processStage === "threading") {
            thrMut.mutate({
                production_date: form.production_date,
                shift_id: Number(form.shift_id),
                machine_id: Number(form.machine_id),
                pipe_diameter,
                pipe_length,
                thread_size: form.thread_size || null,
                thread_length: form.thread_length || null,
                actual_threading_qty: Number(form.processed_qty || 0),
                accepted_qty: Number(form.accepted_qty || 0),
                rejected_qty: Number(form.rejected_qty || 0),
                rejection_reason: form.rejection_reason || null,
                operator_name: (form.operator_name || "").trim() || null,
                incharge_name: (form.incharge_name || "").trim() || null,
                remarks: form.remarks || null,
            });
        } else if (processStage === "cnc") {
            cncMut.mutate({
                production_date: form.production_date,
                shift_id: Number(form.shift_id),
                machine_id: Number(form.machine_id),
                pipe_diameter,
                pipe_length,
                actual_processed_qty: Number(form.processed_qty || 0),
                accepted_qty: Number(form.accepted_qty || 0),
                rejected_qty: Number(form.rejected_qty || 0),
                rejection_reason: form.rejection_reason || null,
                operator_name: (form.operator_name || "").trim() || null,
                incharge_name: (form.incharge_name || "").trim() || null,
                remarks: form.remarks || null,
            });
        } else if (processStage === "painting") {
            paintMut.mutate({
                painting_date: form.production_date,
                shift_id: Number(form.shift_id),
                pipe_diameter,
                pipe_length,
                paint_type: form.paint_type || null,
                paint_colour: form.paint_colour || null,
                actual_painted_qty: Number(form.processed_qty || 0),
                accepted_qty: Number(form.accepted_qty || 0),
                rejected_qty: Number(form.rejected_qty || 0),
                operator_name: (form.operator_name || "").trim() || null,
                remarks: form.remarks || null,
            });
        }
    };

    const empOptions = hrEmps.map((e) => <option key={e.id} value={e.id}>{e.name}</option>);
    const shiftOptions = shifts.filter((s) => s.is_active !== false).map((s) => (
        <option key={s.id} value={s.id}>{s.shift_name} ({s.start_time}-{s.end_time})</option>
    ));

    return (
        <div className="space-y-4">
            {/* Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 className="text-lg font-bold text-slate-900">Micropile / Umbrellapipes — Production Entry &amp; History</h2>
                    <p className="text-xs text-slate-500">All-process production records with filters, sorting &amp; stage-wise pending tracking</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        size="sm"
                        className="bg-slate-900 hover:bg-slate-800 text-white"
                        onClick={() => {
                            setProcessStage("");
                            resetEntryForm();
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
                        {PROCESS_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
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
                            placeholder="Machine, operator..."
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
                                <FilterableHeader label="Date" columnKey="production_date" type="date" accessor={entryAccessors.production_date} sortConfig={sortConfig} setSort={setSort} width={colWidths.production_date} onResizeStart={startColResize("production_date")} rows={searchedEntries} filterValue={colFilters.production_date} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Shift" columnKey="shift_name" accessor={entryAccessors.shift_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.shift_name} onResizeStart={startColResize("shift_name")} rows={searchedEntries} filterValue={colFilters.shift_name} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Process" columnKey="stage" accessor={entryAccessors.stage} sortConfig={sortConfig} setSort={setSort} width={colWidths.stage} onResizeStart={startColResize("stage")} rows={searchedEntries} filterValue={colFilters.stage} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Machine" columnKey="machine_name" accessor={entryAccessors.machine_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.machine_name} onResizeStart={startColResize("machine_name")} rows={searchedEntries} filterValue={colFilters.machine_name} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Size / Length" columnKey="size_label" accessor={entryAccessors.size_label} sortConfig={sortConfig} setSort={setSort} width={colWidths.size_label} onResizeStart={startColResize("size_label")} rows={searchedEntries} filterValue={colFilters.size_label} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Total Qty" columnKey="processed_qty" type="number" accessor={entryAccessors.processed_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.processed_qty} onResizeStart={startColResize("processed_qty")} rows={searchedEntries} filterValue={colFilters.processed_qty} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Accepted" columnKey="accepted_qty" type="number" accessor={entryAccessors.accepted_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.accepted_qty} onResizeStart={startColResize("accepted_qty")} rows={searchedEntries} filterValue={colFilters.accepted_qty} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Pending Qty" columnKey="pending_qty" type="number" accessor={entryAccessors.pending_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.pending_qty} onResizeStart={startColResize("pending_qty")} rows={searchedEntries} filterValue={colFilters.pending_qty} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Rejected" columnKey="rejected_qty" type="number" accessor={entryAccessors.rejected_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.rejected_qty} onResizeStart={startColResize("rejected_qty")} rows={searchedEntries} filterValue={colFilters.rejected_qty} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Operator" columnKey="operator_name" accessor={entryAccessors.operator_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.operator_name} onResizeStart={startColResize("operator_name")} rows={searchedEntries} filterValue={colFilters.operator_name} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                                <FilterableHeader label="Remarks" columnKey="remarks" accessor={entryAccessors.remarks} sortConfig={sortConfig} setSort={setSort} width={colWidths.remarks} onResizeStart={startColResize("remarks")} rows={searchedEntries} filterValue={colFilters.remarks} onApplyFilter={setColFilter} className="px-3 py-2.5" />
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {sortedEntries.length ? sortedEntries.map((e) => (
                                <tr key={e.uid} className="hover:bg-slate-50">
                                    <td className="px-3 py-2.5 text-center whitespace-nowrap">{e.production_date}</td>
                                    <td className="px-3 py-2.5 text-center whitespace-nowrap">{e.shift_name}</td>
                                    <td className="px-3 py-2.5 text-center font-medium">{STAGE_LABEL[e.stage] || e.stage}</td>
                                    <td className="px-3 py-2.5 text-center font-semibold">{e.machine_name || "—"}</td>
                                    <td className="px-3 py-2.5 text-center font-semibold">{e.size_label}</td>
                                    <td className="px-3 py-2.5 text-center font-semibold tabular-nums">{e.processed_qty}</td>
                                    <td className="px-3 py-2.5 text-center text-emerald-700 font-bold tabular-nums">{e.accepted_qty}</td>
                                    <td className="px-3 py-2.5 text-center text-amber-700 font-bold tabular-nums">{getPendingQty(e)}</td>
                                    <td className="px-3 py-2.5 text-center text-rose-700 font-bold tabular-nums">{e.rejected_qty}</td>
                                    <td className="px-3 py-2.5 text-center">{e.operator_name || "—"}</td>
                                    <td className="px-3 py-2.5 text-center truncate" title={e.remarks || ""}>{e.remarks || "—"}</td>
                                </tr>
                            )) : (
                                <tr><td colSpan={11} className="p-8 text-center text-slate-400">No production entries found.</td></tr>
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
                                    {currentStageMeta ? `${currentStageMeta.label} Entry` : "Production Entry"}
                                </DialogTitle>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Accepted pieces automatically transfer to the next production stage.
                                </p>
                            </div>
                            {selectedPendingQty !== null ? (
                                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                                    Available Pending Qty: {selectedPendingQty.toLocaleString("en-IN")} Nos
                                </div>
                            ) : currentStageMeta?.prevStage ? (
                                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                                    Available Pending Qty: {totalPrevPending.toLocaleString("en-IN")} Nos
                                    {pendingOptions.length > 0 && (
                                        <span className="ml-2 font-normal text-amber-800">
                                            ({pendingOptions.map((s) => `${s.pipe_diameter}/${s.pipe_length}: ${s.pending_qty}`).join(", ")})
                                        </span>
                                    )}
                                </div>
                            ) : null}
                        </div>
                    </DialogHeader>

                    <form onSubmit={handleModalSubmit} className="space-y-4 pt-1">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                            {/* Row 1: Production Date, Shift, Process, Machine */}
                            <label className="space-y-1">
                                <span className="font-semibold">Production Date *</span>
                                <input type="date" required value={form.production_date} onChange={(e) => setForm((f) => ({ ...f, production_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Shift *</span>
                                <select required value={form.shift_id} onChange={(e) => setForm((f) => ({ ...f, shift_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                    <option value="">-- Select Shift --</option>
                                    {shiftOptions}
                                </select>
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Process *</span>
                                <select
                                    required
                                    value={processStage}
                                    onChange={(e) => {
                                        setProcessStage(e.target.value);
                                        setForm((f) => ({ ...f, machine_id: "", stock_key: "" }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 bg-white"
                                >
                                    <option value="">-- Select Process --</option>
                                    {PROCESS_STAGES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                                </select>
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Machine{processStage !== "painting" ? " *" : ""}</span>
                                <select
                                    required={processStage !== "painting"}
                                    disabled={processStage === "painting"}
                                    value={form.machine_id}
                                    onChange={(e) => setForm((f) => ({ ...f, machine_id: e.target.value }))}
                                    className="h-9 w-full rounded-md border px-2 bg-white disabled:bg-slate-100"
                                >
                                    <option value="">{processStage === "painting" ? "Painting Line" : "-- Select Machine --"}</option>
                                    {modalMachines.map((m) => <option key={m.id} value={m.id}>{m.machine_code} — {m.machine_name}</option>)}
                                </select>
                            </label>

                            {/* Row 2: Product Size / Pending Stock, Shift Incharge Name, Lot No., Total Production Qty */}
                            <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                    <span className="font-semibold">Product Size *</span>
                                    <button
                                        type="button"
                                        onClick={() => setManageSizesOpen(true)}
                                        className="inline-flex items-center gap-0.5 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
                                    >
                                        <Plus className="h-2.5 w-2.5" /> Manage
                                    </button>
                                </div>
                                {processStage === "cutting" ? (
                                    <select required value={form.raw_material_id} onChange={(e) => setForm((f) => ({ ...f, raw_material_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                        <option value="">-- Select Size --</option>
                                        {rawMaterials.filter((r) => r.available_qty_nos > 0).map((r) => (
                                            <option key={r.id} value={r.id}>{r.pipe_diameter} — {r.batch_number} (Avail: {r.available_qty_nos})</option>
                                        ))}
                                    </select>
                                ) : (
                                    <select required value={form.stock_key} onChange={(e) => setForm((f) => ({ ...f, stock_key: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                        <option value="">-- Select Size --</option>
                                        {pendingOptions.map((s) => (
                                            <option key={s.id} value={`${s.pipe_diameter}|||${s.pipe_length}`}>{s.pipe_diameter} / {s.pipe_length} (Pending: {s.pending_qty})</option>
                                        ))}
                                    </select>
                                )}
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
                            <label className="space-y-1">
                                <span className="font-semibold">Lot No.</span>
                                <input
                                    type="text"
                                    value={form.required_cutting_length}
                                    onChange={(e) => setForm((f) => ({ ...f, required_cutting_length: e.target.value }))}
                                    placeholder={processStage === "cutting" ? "Cut Length / Lot No." : "Enter Lot No."}
                                    className="h-9 w-full rounded-md border px-2"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Total Production Qty *</span>
                                <input
                                    type="number"
                                    min="1"
                                    required
                                    value={form.processed_qty}
                                    onChange={(e) => {
                                        const proc = e.target.value;
                                        const acc = proc ? Math.max(0, Number(proc) - Number(form.rejected_qty || 0)) : "";
                                        setForm((f) => ({ ...f, processed_qty: proc, accepted_qty: acc === "" ? "" : String(acc) }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 font-bold"
                                />
                            </label>

                            {/* Row 3: Accepted Qty, Rejected Qty, Operator Name, Remarks */}
                            <label className="space-y-1">
                                <span className="font-semibold">Accepted Qty *</span>
                                <input
                                    type="number"
                                    min="0"
                                    required
                                    value={form.accepted_qty}
                                    onChange={(e) => {
                                        const acc = e.target.value;
                                        const rej = form.processed_qty ? Math.max(0, Number(form.processed_qty) - Number(acc || 0)) : "0";
                                        setForm((f) => ({ ...f, accepted_qty: acc, rejected_qty: String(rej) }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 font-bold text-emerald-700"
                                />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Rejected Qty</span>
                                <input
                                    type="number"
                                    min="0"
                                    value={form.rejected_qty}
                                    onChange={(e) => {
                                        const rej = e.target.value;
                                        const acc = form.processed_qty ? Math.max(0, Number(form.processed_qty) - Number(rej || 0)) : "";
                                        setForm((f) => ({ ...f, rejected_qty: rej, accepted_qty: acc === "" ? "" : String(acc) }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 font-bold text-rose-700"
                                />
                            </label>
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

                            {/* Stage-specific extra fields if applicable */}
                            {processStage === "cutting" && (
                                <>
                                    <label className="space-y-1">
                                        <span className="font-semibold">Total Pipes Issued (Nos) *</span>
                                        <input type="number" required value={form.total_pipes_issued} onChange={(e) => setForm((f) => ({ ...f, total_pipes_issued: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold">Total Weight Issued (KG)</span>
                                        <input type="number" value={form.total_weight_issued} onChange={(e) => setForm((f) => ({ ...f, total_weight_issued: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold">Wastage (KG)</span>
                                        <input type="number" value={form.wastage} onChange={(e) => setForm((f) => ({ ...f, wastage: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                </>
                            )}
                            {processStage === "threading" && (
                                <>
                                    <label className="space-y-1">
                                        <span className="font-semibold">Thread Size</span>
                                        <input value={form.thread_size} onChange={(e) => setForm((f) => ({ ...f, thread_size: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold">Thread Length</span>
                                        <input value={form.thread_length} onChange={(e) => setForm((f) => ({ ...f, thread_length: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                </>
                            )}
                            {processStage === "painting" && (
                                <>
                                    <label className="space-y-1">
                                        <span className="font-semibold">Paint Type</span>
                                        <input value={form.paint_type} onChange={(e) => setForm((f) => ({ ...f, paint_type: e.target.value }))} placeholder="e.g. Epoxy / Primer" className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold">Paint Colour</span>
                                        <input value={form.paint_colour} onChange={(e) => setForm((f) => ({ ...f, paint_colour: e.target.value }))} placeholder="e.g. Red Oxide" className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                </>
                            )}
                        </div>

                        <DialogFooter className="pt-2">
                            <Button type="button" variant="outline" onClick={() => setEntryModalOpen(false)}>Cancel</Button>
                            <Button type="submit" disabled={cutMut.isPending || thrMut.isPending || cncMut.isPending || paintMut.isPending} className="bg-slate-900 hover:bg-slate-800 text-white">
                                <Plus className="mr-1.5 h-4 w-4" /> Save Production Entry
                            </Button>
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
                                    <option key={b.id} value={b.id}>{b.batch_number} ({b.pipe_diameter}) — Avail: {b.available_qty_nos} Nos / {b.available_weight_kg} KG</option>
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
                        <DialogTitle>Manage Micropile Sizes &amp; Specs</DialogTitle>
                    </DialogHeader>
                    <ProductionSettings forcedTab="sizes" hideTabs unit="micropile" />
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setManageSizesOpen(false)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Manage Operator Names Dialog */}
            <Dialog open={operatorModalOpen} onOpenChange={setOperatorModalOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Manage Micropile Operator Names</DialogTitle>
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
