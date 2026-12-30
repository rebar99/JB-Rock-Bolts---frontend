import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    approveProdEntry,
    correctProdEntry,
    createProdEntry,
    createProdSize,
    deleteProdEntry,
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
import { StickyScrollArea } from "@/components/StickyScrollArea";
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
    production_date: 115,
    shift_name: 115,
    stage: 165,
    machine_name: 160,
    coupler_size: 90,
    processed_qty: 145,
    rejected_qty: 120,
    accepted_qty: 120,
    wastage_kg: 125,
    operator_name: 145,
    incharge_name: 145,
    actions: 145,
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
    product_size_id: "",
    processed_qty: "",
    operator_name: "",
    rejected_qty: "0",
    rejection_reason: "",
    wastage_kg: "0",
});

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
    const [corrForm, setCorrForm] = useState({
        production_date: "",
        shift_id: "",
        incharge_name: "",
        status: "Working",
        product_size_id: "",
        processed_qty: "",
        accepted_qty: "",
        rejected_qty: "0",
        rejection_reason: "",
        operator_name: "",
        wastage_kg: "0",
        reason: "",
    });
    const [issueOpen, setIssueOpen] = useState(false);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [manageSizesOpen, setManageSizesOpen] = useState(false);
    const [addSizeModalOpen, setAddSizeModalOpen] = useState(false);
    const [newSizeForm, setNewSizeForm] = useState({ coupler_size: "", required_rod_diameter: "", cutting_length: "" });
    const [machineRowState, setMachineRowState] = useState({});
    const [isSavingBatch, setIsSavingBatch] = useState(false);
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
        production_date: (e) => e.production_date,
        shift_name: (e) => e.shift_name,
        stage: (e) => STAGE_LABEL[e.stage] || e.stage,
        machine_name: (e) => (e.machine_code ? `${e.machine_name} (${e.machine_code})` : e.machine_name),
        coupler_size: (e) => e.coupler_size,
        processed_qty: (e) => e.processed_qty ?? 0,
        rejected_qty: (e) => e.rejected_qty ?? 0,
        accepted_qty: (e) => e.accepted_qty ?? 0,
        wastage_kg: (e) => (e.stage === "cutting" ? (e.wastage_kg ?? 0) : "—"),
        operator_name: (e) => e.operator_name || "—",
        incharge_name: (e) => e.incharge_name || "—",
    }), []);

    const { filters: colFilters, setFilter: setColFilter, clearAllFilters: clearColFilters } = useColumnFilters();
    const { widths: colWidths, startResize: startColResize } = useResizableColumns("colw:prod-entries-v5", ENTRY_COL_WIDTHS);

    const searchedEntries = useMemo(() => {
        const s = searchText.trim().toLowerCase();
        if (!s) return entries;
        return entries.filter((e) =>
            (e.entry_number || "").toLowerCase().includes(s) ||
            (e.machine_name || "").toLowerCase().includes(s) ||
            (e.machine_code || "").toLowerCase().includes(s) ||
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

    const historySummary = useMemo(() => {
        return sortedEntries.reduce(
            (acc, e) => {
                acc.totalProd += Number(e.processed_qty || 0);
                acc.totalAcc += Number(e.accepted_qty || 0);
                acc.totalRej += Number(e.rejected_qty || 0);
                if (e.stage === "cutting") {
                    acc.totalWastage += Number(e.wastage_kg || 0);
                }
                return acc;
            },
            { totalProd: 0, totalAcc: 0, totalRej: 0, totalWastage: 0 }
        );
    }, [sortedEntries]);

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

    const createSizeMut = useMutation({
        mutationFn: (body) => createProdSize(body),
        onSuccess: (res) => {
            toast.success(`Size '${res.coupler_size}' added.`);
            qc.invalidateQueries({ queryKey: ["prod-sizes"] });
            setNewSizeForm({ coupler_size: "", required_rod_diameter: "", cutting_length: "" });
            setAddSizeModalOpen(false);
        },
        onError: (e) => toast.error(e.message || "Failed to add size."),
    });

    const isCuttingProcess = useMemo(() => {
        const c = (processCategory || "").toLowerCase();
        return Boolean(processCategory) && (c.includes("cutting") || stage === "cutting");
    }, [processCategory, stage]);

    const getRowState = (machineId) => machineRowState[String(machineId)] || defaultMachineRow();

    const updateRowState = (machineId, patch) => {
        const key = String(machineId);
        setMachineRowState((prev) => ({
            ...prev,
            [key]: {
                ...(prev[key] || defaultMachineRow()),
                ...patch,
            },
        }));
    };

    const stageMachines = useMemo(() => {
        if (!processCategory) return [];
        const targetType = processCategory;
        return machines
            .filter((m) => m.machine_type === targetType)
            .sort((a, b) =>
                (a.machine_code || "").localeCompare(b.machine_code || "", undefined, { numeric: true, sensitivity: "base" }) ||
                (a.machine_name || "").localeCompare(b.machine_name || "", undefined, { numeric: true, sensitivity: "base" })
            );
    }, [machines, processCategory]);

    const sizePendingMap = useMemo(() => {
        const map = new Map();
        if (!currentStageMeta?.prevStage) return map;
        stageStock
            .filter((r) => r.stage === currentStageMeta.prevStage)
            .forEach((r) => map.set(String(r.product_size_id), Number(r.pending_qty || 0)));
        return map;
    }, [stageStock, currentStageMeta]);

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
        return {
            machineCount: stageMachines.length,
            entriesToSave,
            totalProd,
            totalRej,
            totalAcc,
            totalWastage,
        };
    }, [stageMachines, machineRowState, isCuttingProcess]);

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

    const deleteEntryMut = useMutation({
        mutationFn: deleteProdEntry,
        onSuccess: (res) => {
            toast.success(res?.message || "Production entry deleted & stock updated.");
            qc.invalidateQueries({ queryKey: ["prod-entries"] });
            qc.invalidateQueries({ queryKey: ["prod-stage-stock"] });
            qc.invalidateQueries({ queryKey: ["prod-raw-materials"] });
            qc.invalidateQueries({ queryKey: ["prod-dashboard"] });
            qc.invalidateQueries({ queryKey: ["prod-coupler-stock"] });
        },
        onError: (e) => toast.error(e.message || "Failed to delete entry."),
    });

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!form.production_date) {
            toast.error("Please select Production Date.");
            return;
        }
        if (!form.shift_id) {
            toast.error("Please select Shift.");
            return;
        }
        if (!processCategory) {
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

            if (prodQty <= 0) {
                continue;
            }
            if (!row.product_size_id) {
                toast.error(`Please select Size for ${m.machine_name}.`);
                return;
            }
            if (rejQty < 0) {
                toast.error(`Rejected Qty cannot be negative for ${m.machine_name}.`);
                return;
            }
            if (rejQty > prodQty) {
                toast.error(`Rejected Qty cannot exceed Production Qty for ${m.machine_name}.`);
                return;
            }
            if (rejQty > 0 && !(row.rejection_reason || "").trim()) {
                toast.error(`Please select Rejection Reason for ${m.machine_name}.`);
                return;
            }
            if (isCuttingProcess && wastageKg < 0) {
                toast.error(`Wastage cannot be negative for ${m.machine_name}.`);
                return;
            }
            const acceptedQty = Math.max(0, prodQty - rejQty);
            const statusNote = status !== "Working" ? `Status: ${status}` : null;

            payloads.push({
                machine: m,
                body: {
                    stage,
                    production_date: form.production_date,
                    shift_id: Number(form.shift_id),
                    machine_id: Number(m.id),
                    plan_id: null,
                    production_type: "stock",
                    product_size_id: Number(row.product_size_id),
                    batch_id: null,
                    batch_number: null,
                    rods_issued_nos: 0,
                    rod_weight_kg: 0,
                    wastage_kg: isCuttingProcess ? wastageKg : 0,
                    processed_qty: prodQty,
                    accepted_qty: acceptedQty,
                    rejected_qty: rejQty,
                    rejection_reason: rejQty > 0 ? row.rejection_reason : null,
                    operator_name: (row.operator_name || "").trim() || null,
                    incharge_name: (form.incharge_name || "").trim() || null,
                    remarks: statusNote,
                },
            });
        }

        if (payloads.length === 0) {
            toast.warning("Enter Production Qty (> 0) for at least one machine to save.");
            return;
        }

        setIsSavingBatch(true);
        const savedNumbers = [];
        const savedMachineIds = [];
        const errors = [];

        try {
            for (const item of payloads) {
                try {
                    const res = await createProdEntry(item.body);
                    savedNumbers.push(res.entry_number);
                    savedMachineIds.push(String(item.machine.id));
                } catch (err) {
                    errors.push(`${item.machine.machine_name}: ${err?.message || "Failed to save"}`);
                }
            }

            if (savedNumbers.length > 0) {
                qc.invalidateQueries({ queryKey: ["prod-entries"] });
                qc.invalidateQueries({ queryKey: ["prod-stage-stock"] });
                qc.invalidateQueries({ queryKey: ["prod-raw-materials"] });
                qc.invalidateQueries({ queryKey: ["prod-dashboard"] });
                qc.invalidateQueries({ queryKey: ["coupler-stock-overview"] });
                qc.invalidateQueries({ queryKey: ["coupler-stock-ledger"] });
            }

            if (errors.length === 0) {
                toast.success(
                    savedNumbers.length === 1
                        ? `Entry ${savedNumbers[0]} saved & stock transferred.`
                        : `${savedNumbers.length} machine entries saved (${savedNumbers.join(", ")}).`
                );
                setMachineRowState({});
                setEntryModalOpen(false);
            } else {
                // Reset already-saved rows so retry does not duplicate them
                if (savedMachineIds.length > 0) {
                    setMachineRowState((prev) => {
                        const next = { ...prev };
                        savedMachineIds.forEach((id) => {
                            next[id] = defaultMachineRow();
                        });
                        return next;
                    });
                    toast.success(`Saved ${savedNumbers.length} entry(ies): ${savedNumbers.join(", ")}`);
                }
                toast.error(errors.join(" | "));
            }
        } finally {
            setIsSavingBatch(false);
        }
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
                        setMachineRowState({});
                        setForm((f) => ({
                            ...f,
                            machine_id: "",
                            product_size_id: "",
                            production_date: f.production_date || todayISO(),
                        }));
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
                            placeholder="Machine, size, operator..."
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
                                <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
                                    Accepted Qty: <strong className="tabular-nums">{historySummary.totalAcc.toLocaleString("en-IN")}</strong>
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
                                <FilterableHeader label="Size" columnKey="coupler_size" accessor={entryAccessors.coupler_size} sortConfig={sortConfig} setSort={setSort} width={colWidths.coupler_size} onResizeStart={startColResize("coupler_size")} rows={searchedEntries} filterValue={colFilters.coupler_size} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Production Qty" columnKey="processed_qty" type="number" accessor={entryAccessors.processed_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.processed_qty} onResizeStart={startColResize("processed_qty")} rows={searchedEntries} filterValue={colFilters.processed_qty} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Rejected Qty" columnKey="rejected_qty" type="number" accessor={entryAccessors.rejected_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.rejected_qty} onResizeStart={startColResize("rejected_qty")} rows={searchedEntries} filterValue={colFilters.rejected_qty} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Accepted Qty" columnKey="accepted_qty" type="number" accessor={entryAccessors.accepted_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.accepted_qty} onResizeStart={startColResize("accepted_qty")} rows={searchedEntries} filterValue={colFilters.accepted_qty} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Wastage (KG)" columnKey="wastage_kg" type="number" accessor={entryAccessors.wastage_kg} sortConfig={sortConfig} setSort={setSort} width={colWidths.wastage_kg} onResizeStart={startColResize("wastage_kg")} rows={searchedEntries} filterValue={colFilters.wastage_kg} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Operator" columnKey="operator_name" accessor={entryAccessors.operator_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.operator_name} onResizeStart={startColResize("operator_name")} rows={searchedEntries} filterValue={colFilters.operator_name} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <FilterableHeader label="Incharge" columnKey="incharge_name" accessor={entryAccessors.incharge_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.incharge_name} onResizeStart={startColResize("incharge_name")} rows={searchedEntries} filterValue={colFilters.incharge_name} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                <th style={{ width: colWidths.actions }} className="relative px-2.5 py-2.5 text-center select-none whitespace-nowrap">
                                    Actions
                                    <span onMouseDown={startColResize("actions")} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40" />
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {loadingEntries ? (
                                <tr><td colSpan={12} className="p-8 text-center text-slate-400">Loading production entries...</td></tr>
                            ) : sortedEntries.length ? sortedEntries.map((e) => (
                                <tr key={e.id} className="hover:bg-slate-50">
                                    <td className="px-2.5 py-2.5 text-center whitespace-nowrap font-medium text-slate-800">{e.production_date}</td>
                                    <td className="px-2.5 py-2.5 text-center whitespace-nowrap">{e.shift_name}</td>
                                    <td className="px-2.5 py-2.5 text-center whitespace-nowrap">{STAGE_LABEL[e.stage] || e.stage}</td>
                                    <td className="px-2.5 py-2.5 text-center">
                                        <div className="font-medium text-slate-900 whitespace-nowrap">{e.machine_name}</div>
                                        {e.machine_code && (
                                            <div className="text-[10px] font-semibold text-slate-500 whitespace-nowrap">{e.machine_code}</div>
                                        )}
                                    </td>
                                    <td className="px-2.5 py-2.5 text-center whitespace-nowrap font-semibold">{e.coupler_size}</td>
                                    <td className="px-2.5 py-2.5 text-center font-semibold tabular-nums whitespace-nowrap">{e.processed_qty}</td>
                                    <td className="px-2.5 py-2.5 text-center text-rose-700 font-bold tabular-nums whitespace-nowrap">{e.rejected_qty}</td>
                                    <td className="px-2.5 py-2.5 text-center text-emerald-700 font-bold tabular-nums whitespace-nowrap">{e.accepted_qty ?? 0}</td>
                                    <td className="px-2.5 py-2.5 text-center tabular-nums whitespace-nowrap">
                                        {e.stage === "cutting" ? (
                                            <span className={Number(e.wastage_kg || 0) > 0 ? "font-bold text-amber-800" : "text-slate-500"}>
                                                {e.wastage_kg ?? 0}
                                            </span>
                                        ) : (
                                            <span className="text-slate-400">—</span>
                                        )}
                                    </td>
                                    <td className="px-2.5 py-2.5 text-center truncate" title={e.operator_name || ""}>{e.operator_name || "—"}</td>
                                    <td className="px-2.5 py-2.5 text-center truncate" title={e.incharge_name || ""}>{e.incharge_name || "—"}</td>
                                    <td className="px-2.5 py-2.5 text-center">
                                        <div className="flex items-center justify-center gap-1">
                                            {perms.can_correct_entries ? (
                                                <>
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        className="h-6 px-1.5"
                                                        title="Edit Entry"
                                                        onClick={() => {
                                                            setCorrectModal(e);
                                                            setCorrForm({
                                                                production_date: e.production_date ? String(e.production_date).slice(0, 10) : "",
                                                                shift_id: e.shift_id ? String(e.shift_id) : "",
                                                                incharge_name: e.incharge_name || "",
                                                                status: Number(e.processed_qty || 0) > 0 ? "Working" : "No Production",
                                                                product_size_id: e.product_size_id ? String(e.product_size_id) : "",
                                                                processed_qty: String(e.processed_qty ?? 0),
                                                                accepted_qty: String(e.accepted_qty ?? 0),
                                                                rejected_qty: String(e.rejected_qty ?? 0),
                                                                rejection_reason: e.rejection_reason || "",
                                                                operator_name: e.operator_name || "",
                                                                wastage_kg: String(e.wastage_kg || 0),
                                                                reason: "",
                                                            });
                                                        }}
                                                    >
                                                        <Edit3 className="h-3 w-3" />
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        className="h-6 px-1.5 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                                                        title="Delete Entry"
                                                        disabled={deleteEntryMut.isPending}
                                                        onClick={() => {
                                                            if (window.confirm(`Delete this production entry (${STAGE_LABEL[e.stage] || e.stage} · ${e.coupler_size} · ${e.processed_qty} Qty)? Stock will be recalculated.`)) {
                                                                deleteEntryMut.mutate(e.id);
                                                            }
                                                        }}
                                                    >
                                                        <Trash2 className="h-3 w-3" />
                                                    </Button>
                                                </>
                                            ) : (
                                                <span className="text-[11px] text-slate-400">—</span>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            )) : (
                                <tr><td colSpan={12} className="p-8 text-center text-slate-400">No production entries found.</td></tr>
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
                                    {processCategory ? `${processCategory} — Production Entry` : "Production Entry"}
                                </DialogTitle>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    Enter common shift details above, then record machine-wise production below. Accepted quantity transfers automatically to the next stage.
                                </p>
                            </div>
                            {currentStageMeta?.prevStage && (
                                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900">
                                    {currentStageMeta.key === "punching" ? "Semi Finished Pending for Punching" : "Available Pending Qty"}:{" "}
                                    {prevStageTotalPending.toLocaleString("en-IN")} Nos
                                    {prevStageRows.length > 0 && (
                                        <span className="ml-2 font-normal text-amber-800">
                                            ({prevStageRows.map((r) => `${r.coupler_size}: ${r.pending_qty}`).join(", ")})
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                    </DialogHeader>

                    <form onSubmit={handleSubmit} className="flex flex-1 flex-col min-h-0 overflow-hidden">
                        {/* Top Section: Common Details in exact required sequence */}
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
                                        onChange={(e) => {
                                            setForm((f) => ({
                                                ...f,
                                                shift_id: e.target.value,
                                            }));
                                        }}
                                        className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                    >
                                        <option value="">-- Select Shift --</option>
                                        {shifts.filter((s) => s.is_active !== false).map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {s.shift_name} ({s.start_time}-{s.end_time})
                                            </option>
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
                                        value={processCategory}
                                        onChange={(e) => {
                                            const cat = e.target.value;
                                            setProcessCategory(cat);
                                            const matchedStage = findStageByProcess(cat);
                                            if (matchedStage) {
                                                setStage(matchedStage.key);
                                            }
                                            setMachineRowState({});
                                        }}
                                        className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-medium focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                    >
                                        <option value="">-- Select Process --</option>
                                        {processCategories.map((c) => (
                                            <option key={c} value={c}>{c}</option>
                                        ))}
                                    </select>
                                </label>
                            </div>
                        </div>

                        {/* Dynamic Machine-Wise Production Table */}
                        <div className="flex-1 min-h-0 overflow-hidden bg-slate-50/60 px-6 py-4 flex flex-col">
                            {!processCategory ? (
                                <div className="flex flex-1 min-h-[240px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-white p-8 text-center">
                                    <p className="text-sm font-semibold text-slate-700">Select a Process to Load Machines</p>
                                    <p className="mt-1 text-xs text-slate-500">
                                        All active machines under the selected process will appear here for bulk shift entry.
                                    </p>
                                </div>
                            ) : stageMachines.length === 0 ? (
                                <div className="flex flex-1 min-h-[240px] flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50/50 p-8 text-center">
                                    <p className="text-sm font-semibold text-amber-900">No active machines found for "{processCategory}"</p>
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
                                                    <th className="px-3 py-3 font-bold border-r border-slate-300/70 w-[200px]">
                                                        Machine Name
                                                    </th>
                                                    <th className="px-3 py-3 font-bold border-r border-slate-300/70 w-[160px]">
                                                        Status
                                                    </th>
                                                    <th className="px-3 py-3 font-bold border-r border-slate-300/70 w-[210px]">
                                                        <div className="flex items-center justify-between gap-2">
                                                            <span>Size</span>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setNewSizeForm({ coupler_size: "", required_rod_diameter: "", cutting_length: "" });
                                                                    setAddSizeModalOpen(true);
                                                                }}
                                                                className="inline-flex items-center gap-0.5 rounded border border-indigo-300 bg-white px-2 py-0.5 text-[10px] font-bold normal-case tracking-normal text-indigo-700 hover:bg-indigo-50"
                                                            >
                                                                <Plus className="h-3 w-3" /> Add Size
                                                            </button>
                                                        </div>
                                                    </th>
                                                    <th className="px-3 py-3 font-bold border-r border-slate-300/70 w-[150px]">
                                                        Production Qty
                                                    </th>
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
                                                    <th className={`px-3 py-3 font-bold ${isCuttingProcess ? "border-r border-slate-300/70" : ""} w-[170px]`}>
                                                        Rejected Qty
                                                    </th>
                                                    {isCuttingProcess && (
                                                        <th className="px-3 py-3 font-bold w-[140px]">
                                                            Wastage (KG)
                                                        </th>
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
                                                    const rowPending = currentStageMeta?.prevStage && row.product_size_id
                                                        ? sizePendingMap.get(String(row.product_size_id)) ?? 0
                                                        : null;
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
                                                            {/* Machine Name */}
                                                            <td className="px-3 py-3 border-r border-slate-200/80">
                                                                <div className="font-bold text-slate-900 text-sm leading-tight">
                                                                    {m.machine_name}
                                                                </div>
                                                                {m.machine_code && (
                                                                    <div className="mt-0.5 text-[11px] font-medium text-slate-500">
                                                                        Code: {m.machine_code}
                                                                    </div>
                                                                )}
                                                            </td>

                                                            {/* Status */}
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
                                                                                rejection_reason: "",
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

                                                            {/* Size */}
                                                            <td className="px-3 py-2.5 border-r border-slate-200/80">
                                                                <select
                                                                    value={row.product_size_id}
                                                                    onChange={(e) => updateRowState(m.id, { product_size_id: e.target.value })}
                                                                    disabled={isRowDisabled}
                                                                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs disabled:bg-slate-100 disabled:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                                                >
                                                                    <option value="">-- Select Size --</option>
                                                                    {availableSizes.map((s) => {
                                                                        const pQty = currentStageMeta?.prevStage ? sizePendingMap.get(String(s.id)) : null;
                                                                        return (
                                                                            <option key={s.id} value={s.id}>
                                                                                {s.coupler_size}{pQty !== null ? ` (Pend: ${pQty})` : ""}
                                                                            </option>
                                                                        );
                                                                    })}
                                                                </select>
                                                                {rowPending !== null && (
                                                                    <div className="mt-1 text-[10px] font-semibold text-amber-700">
                                                                        Pending: {rowPending.toLocaleString("en-IN")} Nos
                                                                    </div>
                                                                )}
                                                            </td>

                                                            {/* Production Qty */}
                                                            <td className="px-3 py-2.5 border-r border-slate-200/80">
                                                                <input
                                                                    type="number"
                                                                    step="any"
                                                                    min="0"
                                                                    value={isRowDisabled ? "0" : row.processed_qty}
                                                                    onChange={(e) => updateRowState(m.id, { processed_qty: e.target.value })}
                                                                    disabled={isRowDisabled}
                                                                    placeholder="0"
                                                                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm font-bold text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-500 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                                                />
                                                                {!isRowDisabled && prodVal > 0 && (
                                                                    <div className={`mt-1 text-[10px] font-bold tabular-nums ${rejVal > prodVal ? "text-rose-600" : "text-emerald-700"}`}>
                                                                        {rejVal > prodVal ? "Rejected > Prod!" : `Accepted: ${accVal}`}
                                                                    </div>
                                                                )}
                                                            </td>

                                                            {/* Operator Name */}
                                                            <td className="px-3 py-2.5 border-r border-slate-200/80">
                                                                <select
                                                                    value={row.operator_name}
                                                                    onChange={(e) => updateRowState(m.id, { operator_name: e.target.value })}
                                                                    disabled={isRowDisabled}
                                                                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs disabled:bg-slate-100 disabled:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                                                >
                                                                    <option value="">-- Select Operator --</option>
                                                                    {operatorNames.map((n) => (
                                                                        <option key={n} value={n}>{n}</option>
                                                                    ))}
                                                                </select>
                                                            </td>

                                                            {/* Rejected Qty */}
                                                            <td className={`px-3 py-2.5 ${isCuttingProcess ? "border-r border-slate-200/80" : ""}`}>
                                                                <input
                                                                    type="number"
                                                                    step="any"
                                                                    min="0"
                                                                    value={isRowDisabled ? "0" : row.rejected_qty}
                                                                    onChange={(e) => {
                                                                        const nextRej = e.target.value;
                                                                        updateRowState(m.id, {
                                                                            rejected_qty: nextRej,
                                                                            ...(Number(nextRej || 0) <= 0 ? { rejection_reason: "" } : {}),
                                                                        });
                                                                    }}
                                                                    disabled={isRowDisabled}
                                                                    placeholder="0"
                                                                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm font-bold text-rose-700 tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-rose-400 focus:outline-none focus:ring-1 focus:ring-rose-400"
                                                                />
                                                                {!isRowDisabled && rejVal > 0 && (
                                                                    <select
                                                                        value={row.rejection_reason}
                                                                        onChange={(e) => updateRowState(m.id, { rejection_reason: e.target.value })}
                                                                        className="mt-1.5 h-8 w-full rounded border border-rose-300 bg-rose-50 px-1.5 text-[11px] text-rose-900 focus:outline-none"
                                                                    >
                                                                        <option value="">Rejection Reason *</option>
                                                                        {(settings.rejection_reasons || []).map((r) => (
                                                                            <option key={r} value={r}>{r}</option>
                                                                        ))}
                                                                    </select>
                                                                )}
                                                            </td>

                                                            {/* Wastage - ONLY for Cutting Machine */}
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
                                                                        className="h-9 w-full rounded-md border border-amber-300 bg-amber-50/40 px-2.5 text-sm font-semibold text-amber-900 tabular-nums disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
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

                        {/* Bottom Footer: Summary + Actions */}
                        <DialogFooter className="shrink-0 border-t bg-slate-50 px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                {processCategory && stageMachines.length > 0 && (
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
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setEntryModalOpen(false)}
                                    disabled={isSavingBatch}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type="submit"
                                    disabled={isSavingBatch || !processCategory || stageMachines.length === 0}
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

            {/* Authorized Correction Dialog — Same Wide Machine-Wise Pattern */}
            <Dialog open={!!correctModal} onOpenChange={(o) => !o && setCorrectModal(null)}>
                <DialogContent className="w-[96vw] max-w-[1520px] max-h-[92vh] flex flex-col overflow-hidden p-0 gap-0">
                    {(() => {
                        const isEditCutting = (correctModal?.stage || "").toLowerCase() === "cutting";
                        const isEditRowDisabled = corrForm.status !== "Working";
                        const editProdVal = Number(corrForm.processed_qty || 0);
                        const editRejVal = Number(corrForm.rejected_qty || 0);
                        const editAccVal = Math.max(0, editProdVal - editRejVal);
                        return (
                            <>
                                <DialogHeader className="shrink-0 border-b bg-slate-50 px-6 py-4 pr-12">
                                    <div>
                                        <DialogTitle className="text-lg font-bold text-slate-900">
                                            Edit Production Entry — {STAGE_LABEL[correctModal?.stage] || correctModal?.stage || ""}
                                            {correctModal?.entry_number ? ` (${correctModal.entry_number})` : ""}
                                        </DialogTitle>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            Update shift details and machine-wise production below. Stock will be automatically recalculated on save.
                                        </p>
                                    </div>
                                </DialogHeader>

                                <div className="flex flex-1 flex-col min-h-0 overflow-hidden">
                                    {/* Top Section: Common Details */}
                                    <div className="shrink-0 border-b bg-white px-6 py-4">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                                            <label className="space-y-1.5">
                                                <span className="font-semibold text-slate-700 block">
                                                    1. Production Date <span className="text-rose-500">*</span>
                                                </span>
                                                <input
                                                    type="date"
                                                    value={corrForm.production_date}
                                                    onChange={(e) => setCorrForm((c) => ({ ...c, production_date: e.target.value }))}
                                                    className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                                />
                                            </label>
                                            <label className="space-y-1.5">
                                                <span className="font-semibold text-slate-700 block">
                                                    2. Shift <span className="text-rose-500">*</span>
                                                </span>
                                                <select
                                                    value={corrForm.shift_id}
                                                    onChange={(e) => setCorrForm((c) => ({ ...c, shift_id: e.target.value }))}
                                                    className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                                >
                                                    <option value="">-- Select Shift --</option>
                                                    {shifts.filter((s) => s.is_active !== false || String(s.id) === String(corrForm.shift_id)).map((s) => (
                                                        <option key={s.id} value={s.id}>
                                                            {s.shift_name} ({s.start_time}-{s.end_time})
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                            <label className="space-y-1.5">
                                                <span className="font-semibold text-slate-700 block">
                                                    3. Shift Incharge Name
                                                </span>
                                                <input
                                                    type="text"
                                                    value={corrForm.incharge_name}
                                                    onChange={(e) => setCorrForm((c) => ({ ...c, incharge_name: e.target.value }))}
                                                    placeholder="Enter shift incharge name"
                                                    className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                                />
                                            </label>
                                            <label className="space-y-1.5">
                                                <span className="font-semibold text-slate-700 block">
                                                    4. Process
                                                </span>
                                                <input
                                                    type="text"
                                                    readOnly
                                                    value={STAGE_LABEL[correctModal?.stage] || correctModal?.stage || ""}
                                                    className="h-10 w-full rounded-md border border-slate-200 bg-slate-100 px-3 text-sm font-semibold text-slate-700 cursor-not-allowed"
                                                />
                                            </label>
                                        </div>
                                    </div>

                                    {/* Machine-Wise Edit Table */}
                                    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-slate-50/40 px-6 py-4 gap-3">
                                        <div className="flex flex-col rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden">
                                            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b bg-slate-100/80 px-4 py-2.5 text-xs">
                                                <span className="font-bold text-slate-800 uppercase tracking-wide">
                                                    Machine-Wise Production Entry (1 Machine)
                                                </span>
                                                <span className="text-slate-500">
                                                    {isEditCutting
                                                        ? "Cutting process selected — Wastage (KG) column enabled."
                                                        : "Update machine production details below."}
                                                </span>
                                            </div>
                                            <div className="overflow-x-auto">
                                                <table className={`w-full border-collapse text-xs ${isEditCutting ? "min-w-[1120px]" : "min-w-[980px]"}`}>
                                                    <thead className="bg-slate-200 text-slate-800 border-b border-slate-300">
                                                        <tr className="text-left uppercase tracking-wider text-[11px]">
                                                            <th className="px-3 py-3 font-bold border-r border-slate-300/70 w-[200px]">Machine Name</th>
                                                            <th className="px-3 py-3 font-bold border-r border-slate-300/70 w-[160px]">Status</th>
                                                            <th className="px-3 py-3 font-bold border-r border-slate-300/70 w-[210px]">
                                                                <div className="flex items-center justify-between gap-2">
                                                                    <span>Size</span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setNewSizeForm({ coupler_size: "", required_rod_diameter: "", cutting_length: "" });
                                                                            setAddSizeModalOpen(true);
                                                                        }}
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
                                                            <th className={`px-3 py-3 font-bold ${isEditCutting ? "border-r border-slate-300/70" : ""} w-[170px]`}>Rejected Qty</th>
                                                            {isEditCutting && (
                                                                <th className="px-3 py-3 font-bold w-[140px]">Wastage (KG)</th>
                                                            )}
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-slate-200">
                                                        <tr className={`${isEditRowDisabled ? "bg-slate-50/90 opacity-85" : "bg-white"} align-top`}>
                                                            <td className="px-3 py-3 border-r border-slate-200/80">
                                                                <div className="font-bold text-slate-900 text-sm leading-tight">
                                                                    {correctModal?.machine_name || "—"}
                                                                </div>
                                                                {correctModal?.machine_code && (
                                                                    <div className="mt-0.5 text-[11px] font-medium text-slate-500">
                                                                        Code: {correctModal.machine_code}
                                                                    </div>
                                                                )}
                                                            </td>
                                                            <td className="px-3 py-2.5 border-r border-slate-200/80">
                                                                <select
                                                                    value={corrForm.status}
                                                                    onChange={(e) => {
                                                                        const nextStatus = e.target.value;
                                                                        if (nextStatus !== "Working") {
                                                                            setCorrForm((c) => ({
                                                                                ...c,
                                                                                status: nextStatus,
                                                                                processed_qty: "0",
                                                                                accepted_qty: "0",
                                                                                rejected_qty: "0",
                                                                                rejection_reason: "",
                                                                                wastage_kg: "0",
                                                                            }));
                                                                        } else {
                                                                            setCorrForm((c) => ({ ...c, status: nextStatus }));
                                                                        }
                                                                    }}
                                                                    className={`h-9 w-full rounded-md border px-2 text-xs focus:outline-none focus:ring-1 focus:ring-slate-400 ${STATUS_SELECT_CLASS[corrForm.status] || "bg-white"}`}
                                                                >
                                                                    {MACHINE_STATUSES.map((st) => (
                                                                        <option key={st} value={st}>{st}</option>
                                                                    ))}
                                                                </select>
                                                            </td>
                                                            <td className="px-3 py-2.5 border-r border-slate-200/80">
                                                                <select
                                                                    value={corrForm.product_size_id}
                                                                    onChange={(e) => setCorrForm((c) => ({ ...c, product_size_id: e.target.value }))}
                                                                    disabled={isEditRowDisabled}
                                                                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs disabled:bg-slate-100 disabled:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                                                >
                                                                    <option value="">-- Select Size --</option>
                                                                    {sizes.map((s) => (
                                                                        <option key={s.id} value={s.id}>{s.coupler_size}</option>
                                                                    ))}
                                                                </select>
                                                            </td>
                                                            <td className="px-3 py-2.5 border-r border-slate-200/80">
                                                                <input
                                                                    type="number"
                                                                    step="any"
                                                                    min="0"
                                                                    value={isEditRowDisabled ? "0" : corrForm.processed_qty}
                                                                    onChange={(e) => {
                                                                        const p = e.target.value;
                                                                        const acc = Math.max(0, Number(p || 0) - Number(corrForm.rejected_qty || 0));
                                                                        setCorrForm((c) => ({ ...c, processed_qty: p, accepted_qty: String(acc) }));
                                                                    }}
                                                                    disabled={isEditRowDisabled}
                                                                    placeholder="0"
                                                                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm font-bold text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-500 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                                                />
                                                                {!isEditRowDisabled && editProdVal > 0 && (
                                                                    <div className={`mt-1 text-[10px] font-bold tabular-nums ${editRejVal > editProdVal ? "text-rose-600" : "text-emerald-700"}`}>
                                                                        {editRejVal > editProdVal ? "Rejected > Prod!" : `Accepted: ${editAccVal}`}
                                                                    </div>
                                                                )}
                                                            </td>
                                                            <td className="px-3 py-2.5 border-r border-slate-200/80">
                                                                <select
                                                                    value={corrForm.operator_name}
                                                                    onChange={(e) => setCorrForm((c) => ({ ...c, operator_name: e.target.value }))}
                                                                    disabled={isEditRowDisabled}
                                                                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs disabled:bg-slate-100 disabled:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                                                                >
                                                                    <option value="">-- Select Operator --</option>
                                                                    {operatorNames.map((n) => (
                                                                        <option key={n} value={n}>{n}</option>
                                                                    ))}
                                                                </select>
                                                            </td>
                                                            <td className={`px-3 py-2.5 ${isEditCutting ? "border-r border-slate-200/80" : ""}`}>
                                                                <input
                                                                    type="number"
                                                                    step="any"
                                                                    min="0"
                                                                    value={isEditRowDisabled ? "0" : corrForm.rejected_qty}
                                                                    onChange={(e) => {
                                                                        const r = e.target.value;
                                                                        const acc = Math.max(0, Number(corrForm.processed_qty || 0) - Number(r || 0));
                                                                        setCorrForm((c) => ({
                                                                            ...c,
                                                                            rejected_qty: r,
                                                                            accepted_qty: String(acc),
                                                                            ...(Number(r || 0) <= 0 ? { rejection_reason: "" } : {}),
                                                                        }));
                                                                    }}
                                                                    disabled={isEditRowDisabled}
                                                                    placeholder="0"
                                                                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2.5 text-sm font-bold text-rose-700 tabular-nums disabled:bg-slate-100 disabled:text-slate-400 focus:border-rose-400 focus:outline-none focus:ring-1 focus:ring-rose-400"
                                                                />
                                                                {!isEditRowDisabled && editRejVal > 0 && (
                                                                    <select
                                                                        value={corrForm.rejection_reason}
                                                                        onChange={(e) => setCorrForm((c) => ({ ...c, rejection_reason: e.target.value }))}
                                                                        className="mt-1.5 h-8 w-full rounded border border-rose-300 bg-rose-50 px-1.5 text-[11px] text-rose-900 focus:outline-none"
                                                                    >
                                                                        <option value="">Rejection Reason *</option>
                                                                        {(settings.rejection_reasons || []).map((r) => (
                                                                            <option key={r} value={r}>{r}</option>
                                                                        ))}
                                                                    </select>
                                                                )}
                                                            </td>
                                                            {isEditCutting && (
                                                                <td className="px-3 py-2.5">
                                                                    <input
                                                                        type="number"
                                                                        step="any"
                                                                        min="0"
                                                                        value={isEditRowDisabled ? "0" : corrForm.wastage_kg}
                                                                        onChange={(e) => setCorrForm((c) => ({ ...c, wastage_kg: e.target.value }))}
                                                                        disabled={isEditRowDisabled}
                                                                        placeholder="0"
                                                                        className="h-9 w-full rounded-md border border-amber-300 bg-amber-50/40 px-2.5 text-sm font-semibold text-amber-900 tabular-nums disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-400 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                                                                    />
                                                                </td>
                                                            )}
                                                        </tr>
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>

                                        <label className="block max-w-xl space-y-1 text-xs">
                                            <span className="font-semibold text-slate-700">Correction Reason (Audit Log)</span>
                                            <input
                                                value={corrForm.reason}
                                                onChange={(e) => setCorrForm((c) => ({ ...c, reason: e.target.value }))}
                                                placeholder="Optional reason for edit audit log..."
                                                className="h-9 w-full rounded-md border border-slate-300 bg-white px-3 text-xs focus:border-slate-500 focus:outline-none"
                                            />
                                        </label>
                                    </div>
                                </div>

                                <DialogFooter className="shrink-0 border-t bg-slate-50 px-6 py-3.5 flex items-center justify-end gap-2">
                                    <Button variant="outline" onClick={() => setCorrectModal(null)}>Cancel</Button>
                                    <Button
                                        disabled={correctMut.isPending || editRejVal > editProdVal}
                                        onClick={() => {
                                            if (editRejVal > editProdVal) {
                                                toast.error("Rejected Qty cannot exceed Production Qty.");
                                                return;
                                            }
                                            correctMut.mutate({
                                                id: correctModal.id,
                                                body: {
                                                    production_date: corrForm.production_date || undefined,
                                                    shift_id: corrForm.shift_id ? Number(corrForm.shift_id) : undefined,
                                                    product_size_id: corrForm.product_size_id ? Number(corrForm.product_size_id) : undefined,
                                                    incharge_name: corrForm.incharge_name || undefined,
                                                    operator_name: corrForm.operator_name || undefined,
                                                    processed_qty: isEditRowDisabled ? 0 : editProdVal,
                                                    accepted_qty: isEditRowDisabled ? 0 : editAccVal,
                                                    rejected_qty: isEditRowDisabled ? 0 : editRejVal,
                                                    rejection_reason: corrForm.rejection_reason || undefined,
                                                    wastage_kg: isEditCutting && !isEditRowDisabled ? Number(corrForm.wastage_kg || 0) : 0,
                                                    reason: corrForm.reason?.trim() || "Edited via Production Entry form",
                                                },
                                            });
                                        }}
                                    >
                                        {correctMut.isPending ? "Saving..." : "Apply & Recalculate Stock"}
                                    </Button>
                                </DialogFooter>
                            </>
                        );
                    })()}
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

            {/* Quick Add Size Dialog */}
            <Dialog open={addSizeModalOpen} onOpenChange={setAddSizeModalOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Add New Coupler Size</DialogTitle>
                    </DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            const couplerSize = newSizeForm.coupler_size.trim();
                            if (!couplerSize) {
                                toast.error("Please enter a size name.");
                                return;
                            }
                            createSizeMut.mutate({
                                unit: "coupler",
                                product_name: "Rebar Coupler",
                                product_category: "Standard Coupler",
                                coupler_size: couplerSize,
                                required_rod_diameter: newSizeForm.required_rod_diameter.trim(),
                                cutting_length: newSizeForm.cutting_length.trim(),
                                is_active: true,
                            });
                        }}
                        className="space-y-3 text-xs"
                    >
                        <label className="block space-y-1">
                            <span className="font-semibold text-slate-700">Size Name *</span>
                            <input
                                type="text"
                                required
                                autoFocus
                                value={newSizeForm.coupler_size}
                                onChange={(e) => setNewSizeForm((f) => ({ ...f, coupler_size: e.target.value }))}
                                placeholder="e.g. 25mm, 32mm, M20"
                                className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                            />
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                            <label className="block space-y-1">
                                <span className="font-semibold text-slate-700">Rod Diameter (optional)</span>
                                <input
                                    type="text"
                                    value={newSizeForm.required_rod_diameter}
                                    onChange={(e) => setNewSizeForm((f) => ({ ...f, required_rod_diameter: e.target.value }))}
                                    placeholder="e.g. 40mm"
                                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
                                />
                            </label>
                            <label className="block space-y-1">
                                <span className="font-semibold text-slate-700">Cutting Length (optional)</span>
                                <input
                                    type="text"
                                    value={newSizeForm.cutting_length}
                                    onChange={(e) => setNewSizeForm((f) => ({ ...f, cutting_length: e.target.value }))}
                                    placeholder="e.g. 75mm"
                                    className="h-9 w-full rounded-md border border-slate-300 px-3 text-sm"
                                />
                            </label>
                        </div>
                        <DialogFooter className="pt-2 flex items-center justify-between sm:justify-between">
                            {canManageSizes ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setAddSizeModalOpen(false);
                                        setManageSizesOpen(true);
                                    }}
                                    className="text-xs font-medium text-indigo-600 hover:underline"
                                >
                                    Manage all sizes
                                </button>
                            ) : (
                                <span />
                            )}
                            <div className="flex gap-2">
                                <Button type="button" variant="outline" onClick={() => setAddSizeModalOpen(false)}>
                                    Cancel
                                </Button>
                                <Button type="submit" disabled={createSizeMut.isPending}>
                                    {createSizeMut.isPending ? "Adding..." : "Add Size"}
                                </Button>
                            </div>
                        </DialogFooter>
                    </form>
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
