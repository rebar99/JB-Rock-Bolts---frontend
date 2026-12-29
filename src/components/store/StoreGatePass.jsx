import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    approveGatePass,
    closeGatePassDispatch,
    createGatePass,
    exportGatePassReportExcel,
    fetchGatePassConfig,
    fetchGatePassDetail,
    fetchGatePasses,
    fetchGatePassReport,
    fetchGatePassSummary,
    fetchGatePassUsers,
    fetchMyPendingGatePassApprovals,
    openLogStream,
    receiveGatePassReturn,
    updateGatePass,
    updateGatePassConfig,
} from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
    CheckCircle2,
    Download,
    Eye,
    FileBarChart2,
    FileSpreadsheet,
    Lock,
    PackageCheck,
    Pencil,
    Plus,
    Printer,
    Search,
    Settings2,
    Trash2,
    Truck,
    XCircle,
} from "lucide-react";
import { printGatePassDocument, GatePassPrintButtons, GatePassDocumentSheet } from "./GatePassPrintView";
import { FilterableHeader } from "@/components/FilterableHeader";
import { useResizableColumns } from "@/hooks/useResizableColumns";
import { useColumnFilters } from "@/hooks/useColumnFilters";
import { useSortableRows } from "@/hooks/useSortableRows";

const GP_COL_WIDTHS = {
    gate_pass_no: 150,
    gate_pass_date: 115,
    company_name: 175,
    gate_pass_type: 130,
    material_summary: 205,
    total_qty: 120,
    expected_return_date: 135,
    actual_return_date: 150,
    status: 165,
    actions: 135,
};

const todayIST = () => {
    const now = new Date();
    const istOffsetMs = 5.5 * 60 * 60 * 1000;
    const ist = new Date(now.getTime() + (now.getTimezoneOffset() * 60000) + istOffsetMs);
    return ist.toISOString().slice(0, 10);
};

const addDaysISO = (dateStr, days) => {
    if (!dateStr || days === "" || days === null || days === undefined) return "";
    const d = new Date(`${dateStr}T00:00:00`);
    if (Number.isNaN(d.getTime())) return "";
    d.setDate(d.getDate() + Number(days));
    return d.toISOString().slice(0, 10);
};

const diffDays = (fromStr, toStr) => {
    if (!fromStr || !toStr) return "";
    const d1 = new Date(`${fromStr}T00:00:00`);
    const d2 = new Date(`${toStr}T00:00:00`);
    if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return "";
    return Math.max(0, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)));
};

const EXIT_OPTIONS = ["Hand Carry", "Company Vehicle", "Transport", "Courier / Parcel", "Other"];
const UNIT_OPTIONS = ["Nos", "Pcs", "KG", "MT", "Meter", "Box", "Set", "Roll", "Bundle", "Other"];
const REPORT_TYPES = [
    { key: "returnable", label: "Returnable Gate Pass Report" },
    { key: "non_returnable", label: "Non-Returnable Gate Pass Report" },
    { key: "pending_return", label: "Pending Material Return Report" },
    { key: "overdue", label: "Overdue Gate Pass Report" },
    { key: "closed", label: "Closed Gate Pass Report" },
];

const STATUS_BADGE = {
    "Issued / Return Pending": "bg-amber-100 text-amber-800 border-amber-200",
    "Partially Returned": "bg-blue-100 text-blue-800 border-blue-200",
    Overdue: "bg-rose-100 text-rose-800 border-rose-200",
    "Returned / Closed": "bg-emerald-100 text-emerald-800 border-emerald-200",
    Issued: "bg-slate-100 text-slate-800 border-slate-200",
    Closed: "bg-emerald-100 text-emerald-800 border-emerald-200",
};

const emptyItem = (sNo = 1) => ({
    s_no: sNo,
    material_description: "",
    quantity: "",
    unit: "Nos",
    approx_value: "",
    remarks: "",
});

const emptyForm = () => ({
    gate_pass_no: "",
    gate_pass_date: todayIST(),
    company_name: "",
    gate_pass_type: "Returnable",
    party_company_name: "",
    party_gstin: "",
    reason_for_sending: "",
    purchase_ref_no: "",
    reference_date: "",
    vehicle_no: "",
    contact_number: "",
    material_received_by: "",
    prepared_by_signature: "",
    exit_through: "Hand Carry",
    courier_company_name: "",
    awb_tracking_no: "",
    parcel_dispatch_date: "",
    expected_return_date: "",
    return_within_days: "",
    return_remarks: "",
    items: [emptyItem(1)],
    correction_reason: "",
});

function SignatureInput({ value, onChange, label = "Signature" }) {
    const canvasRef = useRef(null);
    const drawingRef = useRef(false);

    const startDraw = (e) => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        drawingRef.current = true;
        const rect = canvas.getBoundingClientRect();
        const ctx = canvas.getContext("2d");
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        const pt = e.touches ? e.touches[0] : e;
        ctx.moveTo(pt.clientX - rect.left, pt.clientY - rect.top);
    };

    const draw = (e) => {
        if (!drawingRef.current) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const ctx = canvas.getContext("2d");
        const pt = e.touches ? e.touches[0] : e;
        ctx.lineTo(pt.clientX - rect.left, pt.clientY - rect.top);
        ctx.stroke();
    };

    const endDraw = () => {
        if (!drawingRef.current) return;
        drawingRef.current = false;
        const canvas = canvasRef.current;
        if (canvas) onChange(canvas.toDataURL("image/png"));
    };

    const clearSig = () => {
        const canvas = canvasRef.current;
        if (canvas) {
            const ctx = canvas.getContext("2d");
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
        onChange("");
    };

    const handleFile = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => onChange(String(reader.result || ""));
        reader.readAsDataURL(file);
    };

    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-700">{label}</span>
                <div className="flex items-center gap-2">
                    <label className="cursor-pointer rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100">
                        Upload Image
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleFile} />
                    </label>
                    <button type="button" onClick={clearSig} className="text-[10px] font-semibold text-rose-600 hover:underline">
                        Clear
                    </button>
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
                <canvas
                    ref={canvasRef}
                    width={280}
                    height={72}
                    onMouseDown={startDraw}
                    onMouseMove={draw}
                    onMouseUp={endDraw}
                    onMouseLeave={endDraw}
                    onTouchStart={startDraw}
                    onTouchMove={draw}
                    onTouchEnd={endDraw}
                    className="rounded-md border border-dashed border-slate-400 bg-white cursor-crosshair touch-none"
                />
                {value && value.startsWith("data:image") && (
                    <div className="rounded border bg-slate-50 p-1.5 text-center">
                        <img src={value} alt="Signature preview" className="h-12 max-w-[140px] object-contain" />
                        <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">Saved</p>
                    </div>
                )}
            </div>
        </div>
    );
}

export default function StoreGatePass({ admin = false }) {
    const qc = useQueryClient();
    const { user } = useAuth();
    const isSuperAdmin = Boolean(user?.is_super_admin);

    const [activeTab, setActiveTab] = useState("list"); // list | reports

    // Filters
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [filterNo, setFilterNo] = useState("");
    const [filterCompany, setFilterCompany] = useState("");
    const [filterType, setFilterType] = useState("");
    const [filterStatus, setFilterStatus] = useState("");
    const [searchText, setSearchText] = useState("");

    // Modals
    const [formOpen, setFormOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [editingLocked, setEditingLocked] = useState(false);
    const [form, setForm] = useState(emptyForm());

    const [detailId, setDetailId] = useState(null);
    const [returnOpen, setReturnOpen] = useState(false);
    const [returnForm, setReturnForm] = useState({
        return_date: todayIST(),
        returned_qty: "",
        material_received_by: "",
        remarks: "",
    });
    const [dispatchOpen, setDispatchOpen] = useState(false);
    const [dispatchForm, setDispatchForm] = useState({
        dispatch_date: todayIST(),
        courier_company_name: "",
        awb_tracking_no: "",
        parcel_dispatch_date: todayIST(),
        dispatch_remarks: "",
    });
    const [approvalModal, setApprovalModal] = useState(null); // { role: 'store_manager' | 'authorized' }
    const [approvalSig, setApprovalSig] = useState("");
    const [approvalRemarks, setApprovalRemarks] = useState("");
    const [approvalPopupOpen, setApprovalPopupOpen] = useState(false);
    const [dismissedThisSession, setDismissedThisSession] = useState(false);
    const [realtimePopup, setRealtimePopup] = useState(null);

    const [configOpen, setConfigOpen] = useState(false);
    const [configForm, setConfigForm] = useState({
        number_prefix: "GP",
        next_sequence_override: "",
        prepared_by_1_user_id: "",
        prepared_by_1_signature: "",
        prepared_by_2_user_id: "",
        prepared_by_2_signature: "",
        store_manager_user_id: "",
        store_manager_signature: "",
        authorized_user_id: "",
        authorized_signature: "",
    });

    // Reports state
    const [reportType, setReportType] = useState("returnable");
    const [repFrom, setRepFrom] = useState("");
    const [repTo, setRepTo] = useState("");

    // Queries
    const { data: summary = {} } = useQuery({ queryKey: ["gp-summary"], queryFn: fetchGatePassSummary });
    const { data: config = {} } = useQuery({ queryKey: ["gp-config"], queryFn: fetchGatePassConfig });
    const { data: myPendingApprovals = [] } = useQuery({
        queryKey: ["gp-my-pending"],
        queryFn: fetchMyPendingGatePassApprovals,
        refetchInterval: 30000,
    });
    const { data: users = [] } = useQuery({ queryKey: ["gp-users"], queryFn: fetchGatePassUsers, enabled: isSuperAdmin && configOpen });
    const { data: list = [], isLoading } = useQuery({
        queryKey: ["gp-list", dateFrom, dateTo, filterNo, filterCompany, filterType, filterStatus, searchText],
        queryFn: () =>
            fetchGatePasses({
                date_from: dateFrom || undefined,
                date_to: dateTo || undefined,
                gate_pass_no: filterNo || undefined,
                company_name: filterCompany || undefined,
                gate_pass_type: filterType || undefined,
                status: filterStatus || undefined,
                search: searchText || undefined,
            }),
    });
    const { data: detail, isFetching: loadingDetail } = useQuery({
        queryKey: ["gp-detail", detailId],
        queryFn: () => fetchGatePassDetail(detailId),
        enabled: Boolean(detailId),
    });
    const { data: reportData, isFetching: loadingReport } = useQuery({
        queryKey: ["gp-report", reportType, repFrom, repTo],
        queryFn: () => fetchGatePassReport(reportType, { date_from: repFrom || undefined, date_to: repTo || undefined }),
        enabled: activeTab === "reports",
    });

    const invalidateAll = () => {
        ["gp-summary", "gp-list", "gp-detail", "gp-report", "gp-config", "gp-my-pending"].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    };

    // Match PO approval popup behavior: auto-open once per session if user has pending Gate Passes
    useEffect(() => {
        if (myPendingApprovals.length > 0 && !dismissedThisSession) {
            setApprovalPopupOpen(true);
        }
    }, [myPendingApprovals.length, dismissedThisSession]);

    // Real-time SSE notification popup (matching StorePurchaseOrders PO_NOTIFICATION flow)
    useEffect(() => {
        if (!user) return;
        const es = openLogStream((data) => {
            if (data?.type === "GP_NOTIFICATION") {
                setRealtimePopup(data);
                invalidateAll();
                toast.info(`${data.title}: ${data.message}`);
            }
        }, undefined, user, "Store");
        return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id]);

    const createMut = useMutation({
        mutationFn: createGatePass,
        onSuccess: (res) => {
            toast.success(`Gate Pass ${res.gate_pass_no} created.`);
            invalidateAll();
            setFormOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });

    const updateMut = useMutation({
        mutationFn: ({ id, body }) => updateGatePass(id, body),
        onSuccess: (res) => {
            toast.success(`Gate Pass ${res.gate_pass_no} updated.`);
            invalidateAll();
            setFormOpen(false);
            setEditingId(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const returnMut = useMutation({
        mutationFn: ({ id, body }) => receiveGatePassReturn(id, body),
        onSuccess: (res) => {
            toast.success(`Return recorded. Status: ${res.status}`);
            invalidateAll();
            setReturnOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });

    const closeMut = useMutation({
        mutationFn: ({ id, body }) => closeGatePassDispatch(id, body),
        onSuccess: () => {
            toast.success("Gate Pass marked as Dispatched & Closed.");
            invalidateAll();
            setDispatchOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });

    const approveMut = useMutation({
        mutationFn: ({ id, body }) => approveGatePass(id, body),
        onSuccess: (res) => {
            toast.success(`Approval updated. Overall: ${res.approval_status}`);
            invalidateAll();
            setApprovalModal(null);
            setApprovalSig("");
            setApprovalRemarks("");
        },
        onError: (e) => toast.error(e.message),
    });

    const saveConfigMut = useMutation({
        mutationFn: updateGatePassConfig,
        onSuccess: () => {
            toast.success("Gate Pass numbering & approval settings saved.");
            invalidateAll();
            setConfigOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });

    const openNewForm = () => {
        setEditingId(null);
        setEditingLocked(false);
        setForm({
            ...emptyForm(),
            gate_pass_no: config.next_gate_pass_no || "",
        });
        setFormOpen(true);
    };

    const openEditForm = async (gpRow) => {
        try {
            const full = await fetchGatePassDetail(gpRow.id);
            setEditingId(full.id);
            setEditingLocked(Boolean(full.is_locked));
            setForm({
                gate_pass_no: full.gate_pass_no,
                gate_pass_date: full.gate_pass_date || todayIST(),
                company_name: full.company_name || "",
                gate_pass_type: full.gate_pass_type || "Returnable",
                party_company_name: full.party_company_name || "",
                party_gstin: full.party_gstin || "",
                reason_for_sending: full.reason_for_sending || "",
                purchase_ref_no: full.purchase_ref_no || "",
                reference_date: full.reference_date || "",
                vehicle_no: full.vehicle_no || "",
                contact_number: full.contact_number || "",
                material_received_by: full.material_received_by || "",
                prepared_by_signature: full.prepared_by_signature || "",
                exit_through: full.exit_through || "Hand Carry",
                courier_company_name: full.courier_company_name || "",
                awb_tracking_no: full.awb_tracking_no || "",
                parcel_dispatch_date: full.parcel_dispatch_date || "",
                expected_return_date: full.expected_return_date || "",
                return_within_days: full.return_within_days != null ? String(full.return_within_days) : "",
                return_remarks: full.return_remarks || "",
                items: (full.items || []).length
                    ? full.items.map((i, idx) => ({
                          s_no: idx + 1,
                          material_description: i.material_description,
                          quantity: String(i.quantity),
                          unit: i.unit || "Nos",
                          approx_value: String(i.approx_value || ""),
                          remarks: i.remarks || "",
                      }))
                    : [emptyItem(1)],
                correction_reason: "",
            });
            setFormOpen(true);
        } catch (err) {
            toast.error(err.message || "Failed to load Gate Pass details.");
        }
    };

    const handleSubmitForm = (e) => {
        e.preventDefault();
        const validItems = form.items
            .filter((i) => (i.material_description || "").trim() && Number(i.quantity || 0) > 0)
            .map((i, idx) => ({
                s_no: idx + 1,
                material_description: i.material_description.trim(),
                quantity: Number(i.quantity),
                unit: i.unit || "Nos",
                approx_value: Number(i.approx_value || 0),
                remarks: i.remarks || "",
            }));

        if (validItems.length === 0) {
            toast.error("Please add at least one material item with quantity > 0.");
            return;
        }
        if (editingLocked && !form.correction_reason.trim()) {
            toast.error("Correction reason is required for editing a closed Gate Pass.");
            return;
        }

        const payload = {
            gate_pass_no: null,
            gate_pass_date: form.gate_pass_date,
            company_name: form.company_name.trim(),
            gate_pass_type: form.gate_pass_type,
            party_company_name: (form.party_company_name || form.company_name).trim(),
            party_gstin: form.party_gstin || null,
            reason_for_sending: form.reason_for_sending || null,
            purchase_ref_no: form.purchase_ref_no || null,
            reference_date: form.reference_date || null,
            vehicle_no: form.vehicle_no || null,
            contact_number: form.contact_number || null,
            material_received_by: form.material_received_by || null,
            prepared_by_signature: form.prepared_by_signature || null,
            exit_through: form.exit_through,
            courier_company_name: form.exit_through === "Courier / Parcel" ? form.courier_company_name || null : null,
            awb_tracking_no: form.exit_through === "Courier / Parcel" ? form.awb_tracking_no || null : null,
            parcel_dispatch_date: form.exit_through === "Courier / Parcel" ? form.parcel_dispatch_date || null : null,
            expected_return_date: form.gate_pass_type === "Returnable" ? form.expected_return_date || null : null,
            return_within_days: form.gate_pass_type === "Returnable" && form.return_within_days !== "" ? Number(form.return_within_days) : null,
            return_remarks: form.gate_pass_type === "Returnable" ? form.return_remarks || null : null,
            items: validItems,
            correction_reason: editingLocked ? form.correction_reason.trim() : null,
        };

        if (editingId) updateMut.mutate({ id: editingId, body: payload });
        else createMut.mutate(payload);
    };

    const formTotalQty = useMemo(
        () => form.items.reduce((sum, i) => sum + Number(i.quantity || 0), 0),
        [form.items]
    );
    const formTotalValue = useMemo(
        () => form.items.reduce((sum, i) => sum + Number(i.approx_value || 0), 0),
        [form.items]
    );

    const printReportTable = () => {
        if (!reportData) return;
        const rowsHtml = (reportData.rows || [])
            .map(
                (r) => `<tr>
                    <td>${r.gate_pass_no}</td>
                    <td>${r.gate_pass_date || ""}</td>
                    <td>${r.company_name || ""}</td>
                    <td>${r.gate_pass_type}</td>
                    <td>${r.material_summary || ""}</td>
                    <td style="text-align:right;">${r.total_qty}</td>
                    <td style="text-align:right;">${r.total_returned_qty}</td>
                    <td style="text-align:right;">${r.pending_qty}</td>
                    <td>${r.expected_return_date || "—"}</td>
                    <td>${r.actual_return_date || "—"}</td>
                    <td>${r.status}</td>
                </tr>`
            )
            .join("");
        const html = `<!doctype html><html><head><title>${reportData.title}</title>
            <style>@page{size:A4 landscape;margin:10mm;}body{font-family:Arial,sans-serif;font-size:11px;color:#0f172a;}h1,h2{margin:0 0 4px;}table{width:100%;border-collapse:collapse;margin-top:10px;}th,td{border:1px solid #cbd5e1;padding:5px 6px;}th{background:#1e293b;color:#fff;text-align:left;font-size:10px;}</style></head>
            <body><h1>Re-bar Couplers India Private Ltd.</h1><h2>${reportData.title}</h2>
            <p>Total Records: <strong>${reportData.count}</strong> | Total Qty: <strong>${reportData.total_qty}</strong> | Returned: <strong>${reportData.total_returned_qty}</strong> | Pending: <strong>${reportData.total_pending_qty}</strong></p>
            <table><thead><tr><th>Gate Pass No.</th><th>Date</th><th>Company</th><th>Type</th><th>Material</th><th>Qty</th><th>Returned</th><th>Pending</th><th>Exp. Return</th><th>Actual Return</th><th>Status</th></tr></thead><tbody>${rowsHtml}</tbody></table>
            <script>window.onload=function(){setTimeout(function(){window.print();},200);};</script></body></html>`;
        const win = window.open("", "_blank", "width=1100,height=720");
        if (!win) {
            toast.error("Popup blocked. Allow popups to print/export PDF.");
            return;
        }
        win.document.open();
        win.document.write(html);
        win.document.close();
    };

    const kpiCards = [
        { label: "Total Gate Pass", value: summary.total ?? 0, tone: "border-slate-200 bg-white text-slate-900" },
        { label: "Returnable", value: summary.returnable ?? 0, tone: "border-cyan-200 bg-cyan-50/70 text-cyan-900" },
        { label: "Non-Returnable", value: summary.non_returnable ?? 0, tone: "border-indigo-200 bg-indigo-50/70 text-indigo-900" },
        { label: "Return Pending", value: summary.return_pending ?? 0, tone: "border-amber-200 bg-amber-50/70 text-amber-900" },
        { label: "Closed", value: summary.closed ?? 0, tone: "border-emerald-200 bg-emerald-50/70 text-emerald-900" },
    ];

    const getInitials = (name, fallback = "—") => {
        const clean = String(name || "").trim();
        if (!clean) return fallback;
        const parts = clean.split(/\s+/).filter(Boolean);
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    };

    const canApproveSM =
        detail &&
        Number(detail.store_manager_user_id || config.store_manager_user_id) === Number(user?.id);
    const canApproveAuth =
        detail &&
        Number(detail.authorized_user_id || config.authorized_user_id) === Number(user?.id);

    const allPendingApprovals = useMemo(
        () => list.filter((gp) => (gp.approval_status || "Pending") === "Pending"),
        [list]
    );

    const gpAccessors = useMemo(() => ({
        gate_pass_no: (gp) => gp.gate_pass_no || "—",
        gate_pass_date: (gp) => gp.gate_pass_date || "—",
        company_name: (gp) => gp.company_name || "—",
        gate_pass_type: (gp) => gp.gate_pass_type || "—",
        material_summary: (gp) => gp.material_summary || "—",
        total_qty: (gp) => gp.total_qty ?? 0,
        expected_return_date: (gp) => gp.expected_return_date || "—",
        actual_return_date: (gp) => gp.actual_return_date || "—",
        status: (gp) => gp.status || "—",
    }), []);

    const { filters: colFilters, setFilter: setColFilter, clearAllFilters: clearColFilters } = useColumnFilters();
    const { widths: colWidths, startResize: startColResize } = useResizableColumns("colw:gate-pass-v2", GP_COL_WIDTHS);

    const colFilteredList = useMemo(
        () =>
            list.filter((row) =>
                Object.entries(colFilters).every(([key, allowed]) => {
                    const val = gpAccessors[key]?.(row);
                    return !allowed || allowed.has(val == null || val === "" ? "—" : String(val));
                })
            ),
        [list, colFilters, gpAccessors]
    );

    const { sortedRows: sortedList, sortConfig, setSort } = useSortableRows(colFilteredList);

    const renderStackedStatus = (gp) => {
        const smName = gp.store_manager_name || config.store_manager_name || "Store Manager";
        const authName = gp.authorized_name || config.authorized_name || "Authorized Signatory";
        const smInit = getInitials(smName, "SM");
        const authInit = getInitials(authName, "AS");
        return (
            <div className="flex flex-col items-center gap-1">
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${STATUS_BADGE[gp.status] || "bg-slate-100 text-slate-700"}`}>
                    {gp.is_locked && <Lock className="h-2.5 w-2.5" />} {gp.status}
                </span>
                {gp.approval_status === "Approved" ? (
                    <span className="inline-flex rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        Approved
                    </span>
                ) : gp.approval_status === "Rejected" ? (
                    <span className="inline-flex rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        Rejected
                    </span>
                ) : gp.store_manager_status === "Pending" ? (
                    <>
                        <span
                            className="inline-flex rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700"
                            title={`Pending Store Manager: ${smName}`}
                        >
                            Pending: {smInit}
                        </span>
                        <span
                            className="inline-flex rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600"
                            title={`Waiting Authorized Signatory: ${authName}`}
                        >
                            Waiting: {authInit}
                        </span>
                    </>
                ) : (
                    <>
                        <span
                            className="inline-flex rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700"
                            title={`Approved by Store Manager: ${smName}`}
                        >
                            Approved: {smInit}
                        </span>
                        <span
                            className="inline-flex rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-700"
                            title={`Pending Authorized Signatory: ${authName}`}
                        >
                            Pending: {authInit}
                        </span>
                    </>
                )}
            </div>
        );
    };

    return (
        <main className="p-4 sm:p-6 space-y-5">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4 shadow-sm">
                <div>
                    <h1 className="text-xl font-bold text-slate-900">Gate Pass Management</h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Returnable &amp; Non-Returnable material movement, separate approvals, return tracking &amp; reports (IST)
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button
                        type="button"
                        variant={activeTab === "approvals" ? "default" : "outline"}
                        size="sm"
                        className={activeTab === "approvals" ? "bg-amber-600 hover:bg-amber-700 text-white" : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"}
                        onClick={() => setActiveTab((t) => (t === "approvals" ? "list" : "approvals"))}
                    >
                        <CheckCircle2 className="mr-1.5 h-4 w-4" /> Gate Pass Pending Approval
                        <span className={`ml-1.5 inline-flex min-w-[20px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold ${activeTab === "approvals" ? "bg-white/25 text-white" : "bg-amber-600 text-white"}`}>
                            {myPendingApprovals.length > 0 ? myPendingApprovals.length : allPendingApprovals.length}
                        </span>
                    </Button>
                    {isSuperAdmin && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                setConfigForm({
                                    number_prefix: config.number_prefix || "GP",
                                    next_sequence_override: config.next_sequence_override ? String(config.next_sequence_override) : "",
                                    prepared_by_1_user_id: config.prepared_by_1_user_id ? String(config.prepared_by_1_user_id) : "",
                                    prepared_by_1_signature: config.prepared_by_1_signature || "",
                                    prepared_by_2_user_id: config.prepared_by_2_user_id ? String(config.prepared_by_2_user_id) : "",
                                    prepared_by_2_signature: config.prepared_by_2_signature || "",
                                    store_manager_user_id: config.store_manager_user_id ? String(config.store_manager_user_id) : "",
                                    store_manager_signature: config.store_manager_signature || "",
                                    authorized_user_id: config.authorized_user_id ? String(config.authorized_user_id) : "",
                                    authorized_signature: config.authorized_signature || "",
                                });
                                setConfigOpen(true);
                            }}
                        >
                            <Settings2 className="mr-1.5 h-4 w-4" /> Approval &amp; No. Settings
                        </Button>
                    )}
                    <Button type="button" size="sm" className="bg-slate-900 hover:bg-slate-800 text-white" onClick={openNewForm}>
                        <Plus className="mr-1.5 h-4 w-4" /> Add Gate Pass
                    </Button>
                </div>
            </div>

            {activeTab === "list" ? (
                <>
                    {/* Pending Approvals Banner (Sequential: Store Manager -> Authorized Signatory) */}
                    {myPendingApprovals.length > 0 && (
                        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 shadow-sm space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-amber-900 uppercase tracking-wide">
                                    Pending Your Approval ({myPendingApprovals.length})
                                </span>
                                <span className="text-[11px] text-amber-800">
                                    Workflow: Store Manager → Authorized Signatory
                                </span>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {myPendingApprovals.map((gp) => (
                                    <div
                                        key={gp.id}
                                        className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-white px-3 py-1.5 text-xs shadow-sm"
                                    >
                                        <span className="font-bold text-slate-900">GP #{gp.gate_pass_no}</span>
                                        <span className="text-slate-600">{gp.company_name}</span>
                                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                                            {gp.action_role === "store_manager" ? "Step 1: Store Manager" : "Step 2: Authorized Signatory"}
                                        </span>
                                        <Button
                                            type="button"
                                            size="sm"
                                            className="h-6 px-2 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                                            onClick={() => setDetailId(gp.id)}
                                        >
                                            Review &amp; Approve
                                        </Button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* 5 KPI Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                        {kpiCards.map((card) => (
                            <div key={card.label} className={`rounded-xl border p-3.5 shadow-sm ${card.tone}`}>
                                <p className="text-[10px] font-bold uppercase tracking-wider opacity-75">{card.label}</p>
                                <p className="mt-1.5 text-2xl font-extrabold tabular-nums">{card.value}</p>
                            </div>
                        ))}
                    </div>

                    {/* Filters */}
                    <div className="rounded-xl border bg-white p-3.5 shadow-sm grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs items-end">
                        <label className="space-y-1">
                            <span className="font-semibold text-slate-600 block">From Date</span>
                            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-9 w-full rounded-md border px-2 bg-white" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold text-slate-600 block">To Date</span>
                            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-9 w-full rounded-md border px-2 bg-white" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold text-slate-600 block">Gate Pass No.</span>
                            <input value={filterNo} onChange={(e) => setFilterNo(e.target.value)} placeholder="GP-2026-..." className="h-9 w-full rounded-md border px-2 bg-white" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold text-slate-600 block">Company Name</span>
                            <input value={filterCompany} onChange={(e) => setFilterCompany(e.target.value)} placeholder="Company..." className="h-9 w-full rounded-md border px-2 bg-white" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold text-slate-600 block">Type</span>
                            <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className="h-9 w-full rounded-md border px-2 bg-white">
                                <option value="">All Types</option>
                                <option value="Returnable">Returnable</option>
                                <option value="Non-Returnable">Non-Returnable</option>
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold text-slate-600 block">Status</span>
                            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="h-9 w-full rounded-md border px-2 bg-white">
                                <option value="">All Status</option>
                                <option value="Return Pending">Return Pending</option>
                                <option value="Issued / Return Pending">Issued / Return Pending</option>
                                <option value="Partially Returned">Partially Returned</option>
                                <option value="Overdue">Overdue</option>
                                <option value="Issued">Issued (Non-Returnable)</option>
                                <option value="Closed">Closed</option>
                            </select>
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold text-slate-600 block">Search</span>
                            <div className="relative">
                                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                                <input value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Material, vehicle..." className="h-9 w-full rounded-md border pl-7 pr-2 bg-white" />
                            </div>
                        </label>
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 text-xs"
                            onClick={() => {
                                setDateFrom("");
                                setDateTo("");
                                setFilterNo("");
                                setFilterCompany("");
                                setFilterType("");
                                setFilterStatus("");
                                setSearchText("");
                                clearColFilters();
                            }}
                        >
                            Reset All
                        </Button>
                    </div>

                    {/* Listing Table */}
                    <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                        <div className="border-b bg-slate-50 px-4 py-2.5 flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-slate-900">Gate Pass Records ({sortedList.length})</span>
                            {Object.keys(colFilters).length > 0 && (
                                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={clearColFilters}>
                                    Clear Column Filters
                                </Button>
                            )}
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full table-fixed text-xs" style={{ minWidth: Object.values(colWidths).reduce((a, b) => a + b, 0) }}>
                                <thead className="bg-slate-200/80 text-slate-800 border-b uppercase tracking-wider text-[11px]">
                                    <tr>
                                        <FilterableHeader label="Gate Pass No." columnKey="gate_pass_no" accessor={gpAccessors.gate_pass_no} sortConfig={sortConfig} setSort={setSort} width={colWidths.gate_pass_no} onResizeStart={startColResize("gate_pass_no")} rows={list} filterValue={colFilters.gate_pass_no} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                        <FilterableHeader label="Date" columnKey="gate_pass_date" type="date" accessor={gpAccessors.gate_pass_date} sortConfig={sortConfig} setSort={setSort} width={colWidths.gate_pass_date} onResizeStart={startColResize("gate_pass_date")} rows={list} filterValue={colFilters.gate_pass_date} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                        <FilterableHeader label="Company Name" columnKey="company_name" accessor={gpAccessors.company_name} sortConfig={sortConfig} setSort={setSort} width={colWidths.company_name} onResizeStart={startColResize("company_name")} rows={list} filterValue={colFilters.company_name} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                        <FilterableHeader label="Type" columnKey="gate_pass_type" accessor={gpAccessors.gate_pass_type} sortConfig={sortConfig} setSort={setSort} width={colWidths.gate_pass_type} onResizeStart={startColResize("gate_pass_type")} rows={list} filterValue={colFilters.gate_pass_type} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                        <FilterableHeader label="Material Description" columnKey="material_summary" accessor={gpAccessors.material_summary} sortConfig={sortConfig} setSort={setSort} width={colWidths.material_summary} onResizeStart={startColResize("material_summary")} rows={list} filterValue={colFilters.material_summary} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                        <FilterableHeader label="Total Qty" columnKey="total_qty" type="number" accessor={gpAccessors.total_qty} sortConfig={sortConfig} setSort={setSort} width={colWidths.total_qty} onResizeStart={startColResize("total_qty")} rows={list} filterValue={colFilters.total_qty} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                        <FilterableHeader label="Exp. Return" columnKey="expected_return_date" type="date" accessor={gpAccessors.expected_return_date} sortConfig={sortConfig} setSort={setSort} width={colWidths.expected_return_date} onResizeStart={startColResize("expected_return_date")} rows={list} filterValue={colFilters.expected_return_date} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                        <FilterableHeader label="Actual Return" columnKey="actual_return_date" type="date" accessor={gpAccessors.actual_return_date} sortConfig={sortConfig} setSort={setSort} width={colWidths.actual_return_date} onResizeStart={startColResize("actual_return_date")} rows={list} filterValue={colFilters.actual_return_date} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                        <FilterableHeader label="Status" columnKey="status" accessor={gpAccessors.status} sortConfig={sortConfig} setSort={setSort} width={colWidths.status} onResizeStart={startColResize("status")} rows={list} filterValue={colFilters.status} onApplyFilter={setColFilter} className="px-2.5 py-2.5 whitespace-nowrap" />
                                        <th style={{ width: colWidths.actions }} className="relative px-2.5 py-2.5 text-center select-none whitespace-nowrap">
                                            Action
                                            <span onMouseDown={startColResize("actions")} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-primary/40" />
                                        </th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {isLoading ? (
                                        <tr><td colSpan={10} className="p-8 text-center text-slate-400">Loading gate passes...</td></tr>
                                    ) : sortedList.length === 0 ? (
                                        <tr><td colSpan={10} className="p-8 text-center text-slate-400">No Gate Pass records found. Click "+ Add Gate Pass" to create one.</td></tr>
                                    ) : (
                                        sortedList.map((gp) => (
                                            <tr key={gp.id} className="hover:bg-slate-50">
                                                <td className="px-2.5 py-2.5 text-center font-bold text-slate-900 whitespace-nowrap">{gp.gate_pass_no}</td>
                                                <td className="px-2.5 py-2.5 text-center whitespace-nowrap">{gp.gate_pass_date}</td>
                                                <td className="px-2.5 py-2.5 text-center font-medium truncate" title={gp.company_name}>{gp.company_name}</td>
                                                <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                                                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${gp.gate_pass_type === "Returnable" ? "bg-cyan-100 text-cyan-800" : "bg-indigo-100 text-indigo-800"}`}>
                                                        {gp.gate_pass_type}
                                                    </span>
                                                </td>
                                                <td className="px-2.5 py-2.5 text-center truncate" title={gp.material_summary}>{gp.material_summary || "—"}</td>
                                                <td className="px-2.5 py-2.5 text-center font-bold tabular-nums whitespace-nowrap">
                                                    {gp.total_qty}
                                                    {gp.gate_pass_type === "Returnable" && gp.pending_qty > 0 && (
                                                        <span className="block text-[10px] font-semibold text-amber-700">Pend: {gp.pending_qty}</span>
                                                    )}
                                                </td>
                                                <td className="px-2.5 py-2.5 text-center whitespace-nowrap">{gp.expected_return_date || "—"}</td>
                                                <td className="px-2.5 py-2.5 text-center whitespace-nowrap">{gp.actual_return_date || "—"}</td>
                                                <td className="px-2.5 py-2 text-center whitespace-nowrap">
                                                    {renderStackedStatus(gp)}
                                                </td>
                                                <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-1">
                                                        <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => setDetailId(gp.id)} title="View Details">
                                                            <Eye className="h-3.5 w-3.5" />
                                                        </Button>
                                                        {(!gp.is_locked || admin || isSuperAdmin) && (
                                                            <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => openEditForm(gp)} title="Edit">
                                                                <Pencil className="h-3.5 w-3.5" />
                                                            </Button>
                                                        )}
                                                        {gp.approval_status === "Approved" && (
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                className="h-7 px-2 text-[11px]"
                                                                title="Print Gate Pass"
                                                                onClick={async () => {
                                                                    const full = await fetchGatePassDetail(gp.id);
                                                                    printGatePassDocument(full, false);
                                                                }}
                                                            >
                                                                <Printer className="h-3.5 w-3.5" />
                                                            </Button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            ) : activeTab === "approvals" ? (
                /* Pending Approvals Tab (PO-style) */
                <div className="rounded-xl border bg-white shadow-sm overflow-hidden">
                    <div className="border-b bg-amber-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <span className="font-bold text-sm text-amber-900">
                                Gate Pass Pending Approvals ({allPendingApprovals.length})
                            </span>
                            <p className="text-[11px] text-amber-800 mt-0.5">
                                Sequential workflow: Step 1 Store Manager → Step 2 Authorized Signatory
                            </p>
                        </div>
                        {myPendingApprovals.length > 0 && (
                            <span className="rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                                {myPendingApprovals.length} awaiting your action
                            </span>
                        )}
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[980px] text-xs">
                            <thead className="bg-slate-200/80 text-slate-800 border-b uppercase tracking-wider text-[11px]">
                                <tr>
                                    <th className="px-3 py-2.5 text-left">Gate Pass No.</th>
                                    <th className="px-3 py-2.5 text-center">Date</th>
                                    <th className="px-3 py-2.5 text-left">Company Name</th>
                                    <th className="px-3 py-2.5 text-center">Type</th>
                                    <th className="px-3 py-2.5 text-right">Total Qty</th>
                                    <th className="px-3 py-2.5 text-left">Prepared By</th>
                                    <th className="px-3 py-2.5 text-center">Status &amp; Pending With</th>
                                    <th className="px-3 py-2.5 text-center">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {allPendingApprovals.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="p-8 text-center text-slate-400">
                                            No pending Gate Pass approvals right now.
                                        </td>
                                    </tr>
                                ) : (
                                    allPendingApprovals.map((gp) => {
                                        const isMyTurnSM =
                                            gp.store_manager_status === "Pending" &&
                                            Number(gp.store_manager_user_id || config.store_manager_user_id) === Number(user?.id);
                                        const isMyTurnAuth =
                                            gp.store_manager_status === "Approved" &&
                                            gp.authorized_status === "Pending" &&
                                            Number(gp.authorized_user_id || config.authorized_user_id) === Number(user?.id);
                                        return (
                                            <tr key={gp.id} className="hover:bg-slate-50">
                                                <td className="px-3 py-2.5 font-bold text-slate-900 whitespace-nowrap">{gp.gate_pass_no}</td>
                                                <td className="px-3 py-2.5 text-center whitespace-nowrap">{gp.gate_pass_date}</td>
                                                <td className="px-3 py-2.5 font-medium">{gp.company_name}</td>
                                                <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                                    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${gp.gate_pass_type === "Returnable" ? "bg-cyan-100 text-cyan-800" : "bg-indigo-100 text-indigo-800"}`}>
                                                        {gp.gate_pass_type}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2.5 text-right font-bold tabular-nums">{gp.total_qty}</td>
                                                <td className="px-3 py-2.5">{gp.created_by_name || "—"}</td>
                                                <td className="px-3 py-2 text-center">{renderStackedStatus(gp)}</td>
                                                <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        className={`h-7 px-3 text-[11px] ${isMyTurnSM || isMyTurnAuth ? "bg-emerald-600 hover:bg-emerald-700 text-white" : "bg-slate-100 hover:bg-slate-200 text-slate-800"}`}
                                                        onClick={() => setDetailId(gp.id)}
                                                    >
                                                        {isMyTurnSM || isMyTurnAuth ? "Review & Approve" : "View"}
                                                    </Button>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : null}

            {/* Add / Edit Gate Pass Wide Modal */}
            <Dialog open={formOpen} onOpenChange={setFormOpen}>
                <DialogContent className="w-[96vw] max-w-[1440px] max-h-[92vh] flex flex-col overflow-hidden p-0 gap-0">
                    <DialogHeader className="shrink-0 border-b bg-slate-50 px-6 py-4 pr-12">
                        <DialogTitle className="text-lg font-bold text-slate-900">
                            {editingId ? `Edit Gate Pass — ${form.gate_pass_no}` : "Add New Gate Pass"}
                        </DialogTitle>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Re-bar Couplers India Private Ltd. — Material Returnable / Non-Returnable Gate Pass
                        </p>
                    </DialogHeader>

                    <form onSubmit={handleSubmitForm} className="flex flex-1 flex-col min-h-0 overflow-hidden">
                        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5 text-xs">
                            {/* Section 1: Basic Details */}
                            <section className="rounded-xl border bg-white p-4 space-y-3">
                                <h3 className="text-sm font-bold text-slate-900 border-b pb-2">1. Basic Details</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                                    <label className="space-y-1">
                                        <span className="font-semibold text-slate-700">
                                            Gate Pass No.
                                        </span>
                                        <input
                                            value={form.gate_pass_no || "01"}
                                            readOnly
                                            className="h-9 w-full rounded-md border px-2.5 font-bold bg-slate-100 text-slate-700 cursor-not-allowed"
                                        />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold text-slate-700">Gate Pass Date *</span>
                                        <input
                                            type="date"
                                            required
                                            value={form.gate_pass_date}
                                            onChange={(e) => setForm((f) => ({ ...f, gate_pass_date: e.target.value }))}
                                            className="h-9 w-full rounded-md border px-2.5 bg-white"
                                        />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold text-slate-700">Company Name *</span>
                                        <input
                                            required
                                            value={form.company_name}
                                            onChange={(e) => setForm((f) => ({ ...f, company_name: e.target.value }))}
                                            placeholder="Enter company name manually"
                                            className="h-9 w-full rounded-md border px-2.5 bg-white"
                                        />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold text-slate-700">Gate Pass Type *</span>
                                        <select
                                            value={form.gate_pass_type}
                                            onChange={(e) => setForm((f) => ({ ...f, gate_pass_type: e.target.value }))}
                                            className="h-9 w-full rounded-md border px-2.5 bg-white font-semibold"
                                        >
                                            <option value="Returnable">Returnable</option>
                                            <option value="Non-Returnable">Non-Returnable</option>
                                        </select>
                                    </label>
                                </div>
                            </section>

                            {/* Section 2: Material Details */}
                            <section className="rounded-xl border bg-white overflow-hidden">
                                <div className="flex items-center justify-between border-b bg-slate-50 px-4 py-2.5">
                                    <h3 className="text-sm font-bold text-slate-900">2. Material Details</h3>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => setForm((f) => ({ ...f, items: [...f.items, emptyItem(f.items.length + 1)] }))}
                                    >
                                        <Plus className="mr-1 h-3.5 w-3.5" /> Add Row
                                    </Button>
                                </div>
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[820px] text-xs">
                                        <thead className="bg-slate-100 border-b text-slate-700 uppercase text-[11px]">
                                            <tr>
                                                <th className="px-3 py-2 w-[60px] text-center">S.No.</th>
                                                <th className="px-3 py-2 text-left">Material Description *</th>
                                                <th className="px-3 py-2 w-[115px] text-right">Quantity *</th>
                                                <th className="px-3 py-2 w-[110px]">Unit</th>
                                                <th className="px-3 py-2 w-[140px] text-right">Approx. Value (₹)</th>
                                                <th className="px-3 py-2 w-[180px] text-left">Remarks</th>
                                                <th className="px-3 py-2 w-[64px] text-center">Del</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y">
                                            {form.items.map((item, idx) => (
                                                <tr key={idx}>
                                                    <td className="px-3 py-2 text-center font-bold text-slate-600">{idx + 1}</td>
                                                    <td className="px-3 py-2">
                                                        <input
                                                            required
                                                            value={item.material_description}
                                                            onChange={(e) => {
                                                                const next = [...form.items];
                                                                next[idx] = { ...next[idx], material_description: e.target.value };
                                                                setForm((f) => ({ ...f, items: next }));
                                                            }}
                                                            placeholder="Enter material name / spec"
                                                            className="h-9 w-full rounded border px-2.5"
                                                        />
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <input
                                                            type="number"
                                                            step="any"
                                                            min="0.01"
                                                            required
                                                            value={item.quantity}
                                                            onChange={(e) => {
                                                                const next = [...form.items];
                                                                next[idx] = { ...next[idx], quantity: e.target.value };
                                                                setForm((f) => ({ ...f, items: next }));
                                                            }}
                                                            className="h-9 w-full rounded border px-2 text-right font-bold tabular-nums"
                                                        />
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <select
                                                            value={item.unit}
                                                            onChange={(e) => {
                                                                const next = [...form.items];
                                                                next[idx] = { ...next[idx], unit: e.target.value };
                                                                setForm((f) => ({ ...f, items: next }));
                                                            }}
                                                            className="h-9 w-full rounded border px-1.5 bg-white"
                                                        >
                                                            {UNIT_OPTIONS.map((u) => <option key={u} value={u}>{u}</option>)}
                                                        </select>
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <input
                                                            type="number"
                                                            step="any"
                                                            min="0"
                                                            value={item.approx_value}
                                                            onChange={(e) => {
                                                                const next = [...form.items];
                                                                next[idx] = { ...next[idx], approx_value: e.target.value };
                                                                setForm((f) => ({ ...f, items: next }));
                                                            }}
                                                            placeholder="0.00"
                                                            className="h-9 w-full rounded border px-2 text-right tabular-nums"
                                                        />
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <input
                                                            value={item.remarks}
                                                            onChange={(e) => {
                                                                const next = [...form.items];
                                                                next[idx] = { ...next[idx], remarks: e.target.value };
                                                                setForm((f) => ({ ...f, items: next }));
                                                            }}
                                                            placeholder="Optional"
                                                            className="h-9 w-full rounded border px-2"
                                                        />
                                                    </td>
                                                    <td className="px-3 py-2 text-center">
                                                        <Button
                                                            type="button"
                                                            size="icon"
                                                            variant="ghost"
                                                            className="h-8 w-8 text-rose-600 hover:bg-rose-50"
                                                            disabled={form.items.length === 1}
                                                            onClick={() => setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))}
                                                        >
                                                            <Trash2 className="h-4 w-4" />
                                                        </Button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                <div className="border-t bg-slate-50 px-4 py-2 flex justify-end gap-6 text-xs font-bold">
                                    <span>Total Qty: <strong className="tabular-nums">{formTotalQty}</strong></span>
                                    <span>Total Approx. Value: <strong className="tabular-nums">₹{formTotalValue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
                                </div>
                            </section>

                            {/* Section 3: Sending Details */}
                            <section className="rounded-xl border bg-white p-4 space-y-3">
                                <h3 className="text-sm font-bold text-slate-900 border-b pb-2">3. Sending Details</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                                    <label className="space-y-1">
                                        <span className="font-semibold text-slate-700">Party / Company Name</span>
                                        <input value={form.party_company_name} onChange={(e) => setForm((f) => ({ ...f, party_company_name: e.target.value }))} placeholder="Same as Company Name if blank" className="h-9 w-full rounded-md border px-2.5" />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold text-slate-700">Party GSTIN</span>
                                        <input value={form.party_gstin} onChange={(e) => setForm((f) => ({ ...f, party_gstin: e.target.value.toUpperCase() }))} placeholder="e.g. 27ABCDE1234F1Z5" className="h-9 w-full rounded-md border px-2.5" />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold text-slate-700">Purchase Ref. Bill No. / GR No.</span>
                                        <input value={form.purchase_ref_no} onChange={(e) => setForm((f) => ({ ...f, purchase_ref_no: e.target.value }))} className="h-9 w-full rounded-md border px-2.5" />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold text-slate-700">Reference Date</span>
                                        <input type="date" value={form.reference_date} onChange={(e) => setForm((f) => ({ ...f, reference_date: e.target.value }))} className="h-9 w-full rounded-md border px-2.5" />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold text-slate-700">Vehicle No.</span>
                                        <input value={form.vehicle_no} onChange={(e) => setForm((f) => ({ ...f, vehicle_no: e.target.value.toUpperCase() }))} placeholder="e.g. MH12AB1234" className="h-9 w-full rounded-md border px-2.5" />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold text-slate-700">Contact Number</span>
                                        <input value={form.contact_number} onChange={(e) => setForm((f) => ({ ...f, contact_number: e.target.value }))} className="h-9 w-full rounded-md border px-2.5" />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold text-slate-700">Material Received By</span>
                                        <input value={form.material_received_by} onChange={(e) => setForm((f) => ({ ...f, material_received_by: e.target.value }))} className="h-9 w-full rounded-md border px-2.5" />
                                    </label>
                                    <label className="space-y-1">
                                        <span className="font-semibold text-slate-700">Reason for Sending</span>
                                        <input value={form.reason_for_sending} onChange={(e) => setForm((f) => ({ ...f, reason_for_sending: e.target.value }))} placeholder="Repair, calibration, job work..." className="h-9 w-full rounded-md border px-2.5" />
                                    </label>
                                </div>
                            </section>

                            {/* Section 4: Returnable Details (conditional) */}
                            {form.gate_pass_type === "Returnable" && (
                                <section className="rounded-xl border border-cyan-200 bg-cyan-50/40 p-4 space-y-3">
                                    <h3 className="text-sm font-bold text-cyan-900 border-b border-cyan-200 pb-2">4. Returnable Details</h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                                        <label className="space-y-1">
                                            <span className="font-semibold text-slate-700">Return Within (Days)</span>
                                            <input
                                                type="number"
                                                min="0"
                                                value={form.return_within_days}
                                                onChange={(e) => {
                                                    const days = e.target.value;
                                                    setForm((f) => ({
                                                        ...f,
                                                        return_within_days: days,
                                                        expected_return_date: days !== "" ? addDaysISO(f.gate_pass_date, days) : f.expected_return_date,
                                                    }));
                                                }}
                                                placeholder="e.g. 15"
                                                className="h-9 w-full rounded-md border px-2.5 bg-white"
                                            />
                                        </label>
                                        <label className="space-y-1">
                                            <span className="font-semibold text-slate-700">Expected Return Date</span>
                                            <input
                                                type="date"
                                                value={form.expected_return_date}
                                                onChange={(e) => {
                                                    const exp = e.target.value;
                                                    setForm((f) => ({
                                                        ...f,
                                                        expected_return_date: exp,
                                                        return_within_days: exp ? String(diffDays(f.gate_pass_date, exp)) : "",
                                                    }));
                                                }}
                                                className="h-9 w-full rounded-md border px-2.5 bg-white"
                                            />
                                        </label>
                                        <label className="space-y-1">
                                            <span className="font-semibold text-slate-700">Return Remarks</span>
                                            <input value={form.return_remarks} onChange={(e) => setForm((f) => ({ ...f, return_remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2.5 bg-white" />
                                        </label>
                                    </div>
                                </section>
                            )}

                            {editingLocked && (
                                <section className="rounded-xl border border-rose-300 bg-rose-50 p-4">
                                    <label className="block space-y-1">
                                        <span className="font-bold text-rose-800">Admin Correction Reason (Audit Log) *</span>
                                        <input
                                            required
                                            value={form.correction_reason}
                                            onChange={(e) => setForm((f) => ({ ...f, correction_reason: e.target.value }))}
                                            placeholder="Mandatory reason for editing a closed Gate Pass"
                                            className="h-9 w-full rounded-md border border-rose-300 bg-white px-2.5"
                                        />
                                    </label>
                                </section>
                            )}
                        </div>

                        <DialogFooter className="shrink-0 border-t bg-slate-50 px-6 py-3.5">
                            <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>
                            <Button type="submit" disabled={createMut.isPending || updateMut.isPending} className="bg-slate-900 hover:bg-slate-800 text-white min-w-[160px]">
                                {createMut.isPending || updateMut.isPending ? "Saving..." : editingId ? "Update Gate Pass" : "Save Gate Pass"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Gate Pass Detail Modal */}
            <Dialog open={Boolean(detailId)} onOpenChange={(o) => !o && setDetailId(null)}>
                <DialogContent className="w-[95vw] max-w-[1200px] max-h-[92vh] overflow-y-auto p-6">
                    {loadingDetail || !detail ? (
                        <div className="p-10 text-center text-slate-400">Loading Gate Pass details...</div>
                    ) : (
                        <div className="space-y-5 text-xs">
                            <DialogHeader className="border-b pb-3 pr-8">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <DialogTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
                                            {detail.gate_pass_no}
                                            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${STATUS_BADGE[detail.status] || "bg-slate-100"}`}>
                                                {detail.status}
                                            </span>
                                        </DialogTitle>
                                        <p className="text-xs text-slate-500 mt-1">
                                            {detail.gate_pass_type} • Date: {detail.gate_pass_date} • Company: <strong>{detail.company_name}</strong>
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        {detail.approval_status === "Approved" ? (
                                            <GatePassPrintButtons gatePass={detail} />
                                        ) : detail.store_manager_status === "Pending" && canApproveSM ? (
                                            <Button
                                                type="button"
                                                size="sm"
                                                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                                onClick={() => {
                                                    setApprovalSig("");
                                                    setApprovalRemarks("");
                                                    setApprovalModal({ role: "store_manager", label: "Store Manager" });
                                                }}
                                            >
                                                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Approve (Store Manager)
                                            </Button>
                                        ) : detail.store_manager_status === "Approved" && detail.authorized_status === "Pending" && canApproveAuth ? (
                                            <Button
                                                type="button"
                                                size="sm"
                                                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                                onClick={() => {
                                                    setApprovalSig("");
                                                    setApprovalRemarks("");
                                                    setApprovalModal({ role: "authorized", label: "Authorized Signatory" });
                                                }}
                                            >
                                                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Approve (Authorized Signatory)
                                            </Button>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800">
                                                <Lock className="h-3 w-3" />{" "}
                                                {detail.store_manager_status === "Pending"
                                                    ? "Waiting: Store Manager Approval First"
                                                    : detail.approval_status === "Rejected"
                                                        ? "Gate Pass Rejected"
                                                        : "Waiting: Authorized Signatory Approval"}
                                            </span>
                                        )}
                                        {detail.gate_pass_type === "Returnable" && detail.pending_qty > 0 && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                                onClick={() => {
                                                    setReturnForm({
                                                        return_date: todayIST(),
                                                        returned_qty: String(detail.pending_qty),
                                                        material_received_by: "",
                                                        remarks: "",
                                                    });
                                                    setReturnOpen(true);
                                                }}
                                            >
                                                <PackageCheck className="mr-1.5 h-3.5 w-3.5" /> Receive Material Back
                                            </Button>
                                        )}
                                        {detail.gate_pass_type === "Non-Returnable" && !detail.is_locked && (
                                            <Button
                                                type="button"
                                                size="sm"
                                                className="bg-slate-900 hover:bg-slate-800 text-white"
                                                onClick={() => {
                                                    setDispatchForm({
                                                        dispatch_date: todayIST(),
                                                        courier_company_name: detail.courier_company_name || "",
                                                        awb_tracking_no: detail.awb_tracking_no || "",
                                                        parcel_dispatch_date: detail.parcel_dispatch_date || todayIST(),
                                                        dispatch_remarks: "",
                                                    });
                                                    setDispatchOpen(true);
                                                }}
                                            >
                                                <Truck className="mr-1.5 h-3.5 w-3.5" /> Mark Dispatched / Close
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            </DialogHeader>

                            {/* Gate Pass Document Preview (Matches Print Format) */}
                            <GatePassDocumentSheet
                                gatePass={detail}
                                canApproveSM={canApproveSM}
                                canApproveAuth={canApproveAuth}
                                onApproveClick={(role, label) => {
                                    setApprovalSig("");
                                    setApprovalRemarks("");
                                    setApprovalModal({ role, label });
                                }}
                            />

                            {/* Return History (Returnable) */}
                            {detail.gate_pass_type === "Returnable" && (
                                <div className="rounded-lg border overflow-hidden">
                                    <div className="bg-cyan-50 px-3 py-2 font-bold text-cyan-900">Return History ({detail.returns?.length || 0})</div>
                                    <table className="w-full text-xs">
                                        <thead className="bg-slate-50 border-b text-[11px]">
                                            <tr>
                                                <th className="px-3 py-2 text-center">Return Date</th>
                                                <th className="px-3 py-2 text-right">Returned Qty</th>
                                                <th className="px-3 py-2 text-right">Pending After</th>
                                                <th className="px-3 py-2 text-left">Received By</th>
                                                <th className="px-3 py-2 text-left">Remarks</th>
                                                <th className="px-3 py-2 text-left">Recorded By</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y">
                                            {(detail.returns || []).length === 0 ? (
                                                <tr><td colSpan={6} className="p-4 text-center text-slate-400">No material returned yet.</td></tr>
                                            ) : (
                                                detail.returns.map((r) => (
                                                    <tr key={r.id}>
                                                        <td className="px-3 py-2 text-center whitespace-nowrap">{r.return_date}</td>
                                                        <td className="px-3 py-2 text-right font-bold text-emerald-700">{r.returned_qty}</td>
                                                        <td className="px-3 py-2 text-right font-bold text-amber-700">{r.pending_after_return}</td>
                                                        <td className="px-3 py-2">{r.material_received_by || "—"}</td>
                                                        <td className="px-3 py-2">{r.remarks || "—"}</td>
                                                        <td className="px-3 py-2 text-slate-500">{r.created_by_name}</td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            )}

                            {/* Audit History */}
                            <div className="rounded-lg border overflow-hidden">
                                <div className="bg-slate-100 px-3 py-2 font-bold">Audit History</div>
                                <div className="divide-y max-h-48 overflow-y-auto">
                                    {(detail.audit_logs || []).map((a) => (
                                        <div key={a.id} className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <span className="font-bold text-slate-800 mr-2">{a.action}</span>
                                                <span className="text-slate-600">{a.summary}</span>
                                                {a.reason && <span className="ml-2 text-rose-700">(Reason: {a.reason})</span>}
                                            </div>
                                            <span className="text-[10px] text-slate-500 whitespace-nowrap">{a.performed_by} • {a.created_at} IST</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            {/* Receive Material Back Modal */}
            <Dialog open={returnOpen} onOpenChange={setReturnOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Receive Material Back ({detail?.gate_pass_no})</DialogTitle>
                    </DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            const qty = Number(returnForm.returned_qty || 0);
                            if (qty <= 0 || qty > Number(detail?.pending_qty || 0)) {
                                toast.error(`Enter a valid quantity between 0.01 and ${detail?.pending_qty}.`);
                                return;
                            }
                            returnMut.mutate({ id: detail.id, body: { ...returnForm, returned_qty: qty } });
                        }}
                        className="space-y-3 text-xs"
                    >
                        <div className="rounded border border-amber-200 bg-amber-50 px-3 py-2 font-semibold text-amber-900">
                            Remaining Pending Qty: <strong>{detail?.pending_qty ?? 0}</strong> (of {detail?.total_qty ?? 0})
                        </div>
                        <label className="block space-y-1">
                            <span className="font-semibold">Return Date *</span>
                            <input type="date" required value={returnForm.return_date} onChange={(e) => setReturnForm((f) => ({ ...f, return_date: e.target.value }))} className="h-9 w-full rounded border px-2.5" />
                        </label>
                        <label className="block space-y-1">
                            <span className="font-semibold">Returned Quantity *</span>
                            <input type="number" step="any" min="0.01" max={detail?.pending_qty || undefined} required value={returnForm.returned_qty} onChange={(e) => setReturnForm((f) => ({ ...f, returned_qty: e.target.value }))} className="h-9 w-full rounded border px-2.5 font-bold" />
                        </label>
                        <div className="text-[11px] font-semibold text-slate-600">
                            Pending After This Return: <strong className="text-slate-900">{Math.max(0, Number(detail?.pending_qty || 0) - Number(returnForm.returned_qty || 0))}</strong>
                        </div>
                        <label className="block space-y-1">
                            <span className="font-semibold">Material Received By</span>
                            <input value={returnForm.material_received_by} onChange={(e) => setReturnForm((f) => ({ ...f, material_received_by: e.target.value }))} className="h-9 w-full rounded border px-2.5" />
                        </label>
                        <label className="block space-y-1">
                            <span className="font-semibold">Remarks</span>
                            <input value={returnForm.remarks} onChange={(e) => setReturnForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded border px-2.5" />
                        </label>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setReturnOpen(false)}>Cancel</Button>
                            <Button type="submit" disabled={returnMut.isPending} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                                {returnMut.isPending ? "Saving..." : "Save Return Entry"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Mark Dispatched / Close Modal (Non-Returnable) */}
            <Dialog open={dispatchOpen} onOpenChange={setDispatchOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Mark as Dispatched / Close ({detail?.gate_pass_no})</DialogTitle>
                    </DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            closeMut.mutate({ id: detail.id, body: dispatchForm });
                        }}
                        className="space-y-3 text-xs"
                    >
                        <label className="block space-y-1">
                            <span className="font-semibold">Dispatch Date *</span>
                            <input type="date" required value={dispatchForm.dispatch_date} onChange={(e) => setDispatchForm((f) => ({ ...f, dispatch_date: e.target.value }))} className="h-9 w-full rounded border px-2.5" />
                        </label>
                        <label className="block space-y-1">
                            <span className="font-semibold">Courier Company Name</span>
                            <input value={dispatchForm.courier_company_name} onChange={(e) => setDispatchForm((f) => ({ ...f, courier_company_name: e.target.value }))} className="h-9 w-full rounded border px-2.5" />
                        </label>
                        <label className="block space-y-1">
                            <span className="font-semibold">AWB / Tracking No.</span>
                            <input value={dispatchForm.awb_tracking_no} onChange={(e) => setDispatchForm((f) => ({ ...f, awb_tracking_no: e.target.value }))} className="h-9 w-full rounded border px-2.5" />
                        </label>
                        <label className="block space-y-1">
                            <span className="font-semibold">Parcel Dispatch Date</span>
                            <input type="date" value={dispatchForm.parcel_dispatch_date} onChange={(e) => setDispatchForm((f) => ({ ...f, parcel_dispatch_date: e.target.value }))} className="h-9 w-full rounded border px-2.5" />
                        </label>
                        <label className="block space-y-1">
                            <span className="font-semibold">Remarks</span>
                            <input value={dispatchForm.dispatch_remarks} onChange={(e) => setDispatchForm((f) => ({ ...f, dispatch_remarks: e.target.value }))} className="h-9 w-full rounded border px-2.5" />
                        </label>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setDispatchOpen(false)}>Cancel</Button>
                            <Button type="submit" disabled={closeMut.isPending} className="bg-slate-900 text-white">
                                {closeMut.isPending ? "Closing..." : "Mark Dispatched & Close"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Approval Action Modal (uses pre-uploaded signature from Settings automatically) */}
            <Dialog open={Boolean(approvalModal)} onOpenChange={(o) => !o && setApprovalModal(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>{approvalModal?.label} Approval</DialogTitle>
                    </DialogHeader>
                    <div className="space-y-3 text-xs">
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
                            Gate Pass: <strong>#{detail?.gate_pass_no}</strong> ({detail?.company_name})
                            <p className="mt-1 text-[11px] text-slate-500">
                                Approving will automatically apply the signature configured in Approval Settings and stamp today&apos;s date (IST).
                            </p>
                        </div>
                        <label className="block space-y-1">
                            <span className="font-semibold">Remarks / Rejection Reason</span>
                            <input
                                value={approvalRemarks}
                                onChange={(e) => setApprovalRemarks(e.target.value)}
                                placeholder="Optional remarks (recommended for rejection)"
                                className="h-9 w-full rounded border px-2.5"
                            />
                        </label>
                    </div>
                    <DialogFooter className="gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            className="text-rose-700 border-rose-200 hover:bg-rose-50"
                            disabled={approveMut.isPending}
                            onClick={() => approveMut.mutate({ id: detail.id, body: { role: approvalModal.role, decision: "Rejected", signature: approvalSig || null, remarks: approvalRemarks || null } })}
                        >
                            <XCircle className="mr-1.5 h-3.5 w-3.5" /> Reject
                        </Button>
                        <Button
                            type="button"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white"
                            disabled={approveMut.isPending}
                            onClick={() => approveMut.mutate({ id: detail.id, body: { role: approvalModal.role, decision: "Approved", signature: approvalSig || null, remarks: approvalRemarks || null } })}
                        >
                            <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Approve
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* PO-style Auto-open Pending Approvals Popup */}
            <Dialog
                open={approvalPopupOpen && myPendingApprovals.length > 0}
                onOpenChange={(open) => {
                    if (!open) {
                        setApprovalPopupOpen(false);
                        setDismissedThisSession(true);
                    }
                }}
            >
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-amber-800">
                            <CheckCircle2 className="h-5 w-5 text-amber-600" />
                            Gate Pass Approvals Pending ({myPendingApprovals.length})
                        </DialogTitle>
                    </DialogHeader>
                    <p className="text-xs text-slate-600">
                        You have Gate Passes awaiting your approval (Store Manager → Authorized Signatory):
                    </p>
                    <div className="max-h-60 overflow-y-auto divide-y rounded-lg border">
                        {myPendingApprovals.map((gp) => (
                            <div key={gp.id} className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs">
                                <div>
                                    <p className="font-bold text-slate-900">GP #{gp.gate_pass_no} — {gp.company_name}</p>
                                    <p className="text-[11px] text-slate-500">
                                        {gp.gate_pass_type} • Qty: {gp.total_qty} •{" "}
                                        <span className="font-semibold text-amber-700">{gp.action_label}</span>
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    size="sm"
                                    className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                                    onClick={() => {
                                        setApprovalPopupOpen(false);
                                        setDismissedThisSession(true);
                                        setDetailId(gp.id);
                                    }}
                                >
                                    Review
                                </Button>
                            </div>
                        ))}
                    </div>
                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                                setApprovalPopupOpen(false);
                                setDismissedThisSession(true);
                            }}
                        >
                            Later
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* PO-style Real-time Gate Pass Notification Popup */}
            <Dialog open={Boolean(realtimePopup)} onOpenChange={(o) => !o && setRealtimePopup(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle className="text-base font-bold text-slate-900">
                            {realtimePopup?.title || "Gate Pass Update"}
                        </DialogTitle>
                    </DialogHeader>
                    <p className="text-sm text-slate-700">{realtimePopup?.message}</p>
                    <DialogFooter className="gap-2">
                        <Button type="button" variant="outline" onClick={() => setRealtimePopup(null)}>
                            Close
                        </Button>
                        {realtimePopup?.gate_pass_id && (
                            <Button
                                type="button"
                                className="bg-slate-900 hover:bg-slate-800 text-white"
                                onClick={() => {
                                    const id = realtimePopup.gate_pass_id;
                                    setRealtimePopup(null);
                                    setDetailId(id);
                                }}
                            >
                                Open Gate Pass
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Super Admin Approval & Numbering Settings Modal */}
            <Dialog open={configOpen} onOpenChange={setConfigOpen}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Gate Pass Approval &amp; Numbering Settings</DialogTitle>
                    </DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            saveConfigMut.mutate({
                                number_prefix: configForm.number_prefix.trim().toUpperCase(),
                                next_sequence_override: configForm.next_sequence_override ? Number(configForm.next_sequence_override) : null,
                                prepared_by_1_user_id: configForm.prepared_by_1_user_id ? Number(configForm.prepared_by_1_user_id) : null,
                                prepared_by_1_signature: configForm.prepared_by_1_signature || null,
                                prepared_by_2_user_id: configForm.prepared_by_2_user_id ? Number(configForm.prepared_by_2_user_id) : null,
                                prepared_by_2_signature: configForm.prepared_by_2_signature || null,
                                store_manager_user_id: configForm.store_manager_user_id ? Number(configForm.store_manager_user_id) : null,
                                store_manager_signature: configForm.store_manager_signature || null,
                                authorized_user_id: configForm.authorized_user_id ? Number(configForm.authorized_user_id) : null,
                                authorized_signature: configForm.authorized_signature || null,
                            });
                        }}
                        className="space-y-4 text-xs"
                    >
                        <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1">
                                <span className="font-semibold">Number Prefix *</span>
                                <input required value={configForm.number_prefix} onChange={(e) => setConfigForm((f) => ({ ...f, number_prefix: e.target.value }))} placeholder="GP" className="h-9 w-full rounded border px-2.5" />
                            </label>
                            <label className="space-y-1">
                                <span className="font-semibold">Next Sequence Override</span>
                                <input type="number" min="1" value={configForm.next_sequence_override} onChange={(e) => setConfigForm((f) => ({ ...f, next_sequence_override: e.target.value }))} placeholder="Auto" className="h-9 w-full rounded border px-2.5" />
                            </label>
                        </div>

                        {[
                            { label: "Prepared By — Person 1 (Auto-sign when logged in)", uidKey: "prepared_by_1_user_id", sigKey: "prepared_by_1_signature", tone: "border-cyan-200 bg-cyan-50/40" },
                            { label: "Prepared By — Person 2 (Auto-sign when logged in)", uidKey: "prepared_by_2_user_id", sigKey: "prepared_by_2_signature", tone: "border-cyan-200 bg-cyan-50/40" },
                            { label: "Store Manager Approver (Applied on Approval)", uidKey: "store_manager_user_id", sigKey: "store_manager_signature", tone: "border-slate-200 bg-slate-50/60" },
                            { label: "Authorized Signatory Approver (Applied on Approval)", uidKey: "authorized_user_id", sigKey: "authorized_signature", tone: "border-slate-200 bg-slate-50/60" },
                        ].map((slot) => (
                            <div key={slot.uidKey} className={`rounded-lg border p-3 space-y-2 ${slot.tone}`}>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-bold text-slate-800">{slot.label}</span>
                                    <div className="flex items-center gap-2">
                                        <label className="cursor-pointer rounded border border-indigo-300 bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-700 hover:bg-indigo-50">
                                            Upload Signature
                                            <input
                                                type="file"
                                                accept="image/png,image/jpeg,image/webp"
                                                className="hidden"
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    if (!file) return;
                                                    const reader = new FileReader();
                                                    reader.onload = () => setConfigForm((f) => ({ ...f, [slot.sigKey]: String(reader.result || "") }));
                                                    reader.readAsDataURL(file);
                                                }}
                                            />
                                        </label>
                                        {configForm[slot.sigKey] && (
                                            <button
                                                type="button"
                                                onClick={() => setConfigForm((f) => ({ ...f, [slot.sigKey]: "" }))}
                                                className="text-[10px] font-semibold text-rose-600 hover:underline"
                                            >
                                                Clear
                                            </button>
                                        )}
                                    </div>
                                </div>
                                <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
                                    <select
                                        value={configForm[slot.uidKey]}
                                        onChange={(e) => setConfigForm((f) => ({ ...f, [slot.uidKey]: e.target.value }))}
                                        className="h-9 min-w-0 flex-1 rounded border bg-white px-2.5"
                                    >
                                        <option value="">-- Select User --</option>
                                        {users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
                                    </select>
                                    <div className="h-11 w-36 shrink-0 rounded border border-dashed border-slate-300 bg-white grid place-items-center overflow-hidden px-1">
                                        {configForm[slot.sigKey] ? (
                                            <img src={configForm[slot.sigKey]} alt="Signature" className="max-h-10 max-w-full object-contain" />
                                        ) : (
                                            <span className="text-[10px] text-slate-400">No signature</span>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}

                        <p className="text-[11px] text-slate-500">
                            Next Auto Gate Pass No.: <strong className="text-slate-800">{config.next_gate_pass_no || "—"}</strong>
                        </p>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setConfigOpen(false)}>Cancel</Button>
                            <Button type="submit" disabled={saveConfigMut.isPending} className="bg-slate-900 text-white">
                                {saveConfigMut.isPending ? "Saving..." : "Save Settings"}
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </main>
    );
}
