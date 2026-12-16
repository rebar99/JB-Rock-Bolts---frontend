import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    AlertCircle,
    Ban,
    BellRing,
    ClipboardCheck,
    Clock3,
    ExternalLink,
    Eye,
    FileText,
    Hash,
    Pencil,
    Plus,
    Printer,
    Receipt,
    Search,
    ShieldCheck,
    Trash2,
    Truck,
    Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
    deleteStoreWorkOrder,
    deleteStoreWorkOrderBill,
    fetchMyPendingWOApprovals,
    fetchStoreWorkOrders,
    fetchStoreWOSequenceConfig,
    resolveFileUrl,
    saveStoreWOSequenceConfig,
    shortCloseStoreWorkOrder,
    uploadStoreWorkOrderBill,
} from "@/lib/api";
import StoreWorkOrderForm from "@/components/store/StoreWorkOrderForm";
import StoreWorkOrderSheet, { formatDate, formatNumber, printWorkOrder } from "@/components/store/StoreWorkOrderSheet";
import { useAuth } from "@/context/AuthContext";
import { formatShortName } from "@/lib/format";
import { toast } from "sonner";

function StatCard({ label, value, icon: Icon, color, onClick }) {
    return (
        <div
            onClick={onClick}
            className={`rounded-xl border bg-white p-5 shadow-card transition-all ${
                onClick ? "cursor-pointer hover:border-amber-300 hover:shadow-md active:scale-[0.99]" : ""
            }`}
        >
            <div className="flex items-center gap-3">
                <div className={`grid h-11 w-11 place-items-center rounded-xl ${color}`}>
                    <Icon className="h-5 w-5" />
                </div>
                <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
                    <p className="mt-0.5 text-2xl font-bold text-foreground">{value}</p>
                </div>
            </div>
        </div>
    );
}

const approvalFlowFor = (wo) => {
    const cycle = wo.approval_cycle || 1;
    const hist = (wo.approval_history || []).filter(r => Number(r.approval_cycle || 1) === Number(cycle));
    const s1Rows = hist.filter(r => r.level_order === 1 || r.workflow_role === "checked_by");
    const s2Rows = hist.filter(r => r.level_order === 2 || r.workflow_role === "approved_by");
    const s1 = s1Rows[0];
    const s2 = s2Rows[0];
    const firstName = s1Rows.map(r => r.approver_name).filter(Boolean).join(", ") || null;
    const secondName = s2Rows.map(r => r.approver_name).filter(Boolean).join(", ") || s1?.next_approver_name || null;
    const s1Status = s1Rows.some(r => r.action === "Approved") ? "Approved" : s1?.action === "Rejected" ? "Rejected" : s1 ? "Pending" : "Auto";
    let s2Status = secondName ? "Waiting" : null;
    if (s2) {
        s2Status = s2Rows.some(r => r.action === "Approved") ? "Approved" : s2.action === "Rejected" ? "Rejected" : "Pending";
    } else if (s1Status === "Rejected") {
        s2Status = "Cancelled";
    } else if (["Finally Approved", "Approved", "Final Approved"].includes(wo.status) && secondName) {
        s2Status = "Approved";
    }
    return { firstName, secondName, s1Status, s2Status };
};

export default function StoreWorkOrders({ admin = false }) {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { user: currentUser } = useAuth();

    const { data: workOrders = [], isLoading } = useQuery({
        queryKey: ["store-work-orders"],
        queryFn: fetchStoreWorkOrders,
    });
    const { data: myPendingApprovals = [] } = useQuery({
        queryKey: ["my-pending-wo-approvals"],
        queryFn: fetchMyPendingWOApprovals,
        refetchInterval: 30_000,
    });
    const { data: seqConfigs = [] } = useQuery({
        queryKey: ["store-wo-sequence-config"],
        queryFn: fetchStoreWOSequenceConfig,
    });

    const [screen, setScreen] = useState("list");
    const [editingOrder, setEditingOrder] = useState(null);
    const [viewOrder, setViewOrder] = useState(null);
    const [search, setSearch] = useState("");
    const [seqModalOpen, setSeqModalOpen] = useState(false);
    const [shortCloseTarget, setShortCloseTarget] = useState(null);
    const [shortCloseReason, setShortCloseReason] = useState("");
    const [billTarget, setBillTarget] = useState(null);
    const [billFile, setBillFile] = useState(null);
    const [seqForm, setSeqForm] = useState({
        company: "RE-Bar Couplers India Private Limited",
        prefix: "",
        next_number: 1,
    });

    const deleteMutation = useMutation({
        mutationFn: deleteStoreWorkOrder,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["store-work-orders"] });
            queryClient.invalidateQueries({ queryKey: ["my-pending-wo-approvals"] });
            toast.success("Work Order moved to Recently Deleted.");
        },
        onError: err => toast.error(err.message || "Failed to delete Work Order."),
    });

    const saveSeqMutation = useMutation({
        mutationFn: saveStoreWOSequenceConfig,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["store-wo-sequence-config"] });
            setSeqModalOpen(false);
            toast.success("Work Order sequence saved.");
        },
        onError: err => toast.error(err.message || "Failed to save sequence."),
    });

    const shortCloseMutation = useMutation({
        mutationFn: ({ id, reason }) => shortCloseStoreWorkOrder(id, reason),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["store-work-orders"] });
            queryClient.invalidateQueries({ queryKey: ["my-pending-wo-approvals"] });
            setShortCloseTarget(null);
            setShortCloseReason("");
            toast.success("Work Order short closed.");
        },
        onError: err => toast.error(err.message || "Failed to short close Work Order."),
    });

    const uploadBillMutation = useMutation({
        mutationFn: ({ id, file }) => uploadStoreWorkOrderBill(id, file),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["store-work-orders"] });
            setBillTarget(null);
            setBillFile(null);
            toast.success("Work Order bill uploaded successfully.");
        },
        onError: err => toast.error(err.message || "Failed to upload bill."),
    });

    const deleteBillMutation = useMutation({
        mutationFn: deleteStoreWorkOrderBill,
        onSuccess: (updated) => {
            queryClient.invalidateQueries({ queryKey: ["store-work-orders"] });
            setBillTarget(updated);
            setBillFile(null);
            toast.success("Uploaded bill deleted.");
        },
        onError: err => toast.error(err.message || "Failed to delete bill."),
    });

    const totals = useMemo(() => {
        const value = workOrders.reduce((sum, w) => sum + Number(w.total_amount || 0), 0);
        const pending = workOrders.filter(
            w => !["Approved", "Final Approved", "Finally Approved", "Completed"].includes(w.status) && !(w.status || "").startsWith("Rejected")
        ).length;
        return { count: workOrders.length, value, pending };
    }, [workOrders]);

    const rejectedMyOrders = useMemo(() => {
        return workOrders.filter(w => {
            if (!(w.status || "").startsWith("Rejected")) return false;
            const isCreator =
                Number(w.created_by_user_id) === Number(currentUser?.id) ||
                (w.created_by && currentUser?.name && w.created_by.toLowerCase() === currentUser.name.toLowerCase());
            return isCreator || admin;
        });
    }, [workOrders, currentUser, admin]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return workOrders;
        return workOrders.filter(w =>
            [w.order_number, w.vendor_name, w.title, w.hydra_capacity, w.operator_name, w.vehicle_reg_no]
                .filter(Boolean)
                .some(v => String(v).toLowerCase().includes(q))
        );
    }, [workOrders, search]);

    if (screen === "create" || screen === "edit") {
        return (
            <StoreWorkOrderForm
                orders={workOrders}
                editingOrder={editingOrder}
                onBack={() => {
                    setScreen("list");
                    setEditingOrder(null);
                }}
            />
        );
    }

    return (
        <main className="min-h-[calc(100vh-4rem)] w-full bg-white px-4 py-7 sm:px-6 lg:px-8">
            <div className="w-full">
                <div className="relative text-center">
                    <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">Work Orders</h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                        Create Hydra &amp; service Work Orders, manage separate approvals and print PDF.
                    </p>
                    <div className="mt-6 flex flex-wrap justify-end gap-2">
                        {currentUser?.is_super_admin && (
                            <>
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        const existing = (seqConfigs || []).find(
                                            c => c.company === "RE-Bar Couplers India Private Limited"
                                        );
                                        setSeqForm({
                                            company: "RE-Bar Couplers India Private Limited",
                                            prefix: existing?.prefix ?? "",
                                            next_number: existing?.next_number ?? 1,
                                        });
                                        setSeqModalOpen(true);
                                    }}
                                    className="border-amber-300 bg-amber-50/80 font-semibold text-amber-900 hover:bg-amber-100"
                                >
                                    <Hash className="mr-1.5 h-4 w-4 text-amber-700" />
                                    WO Number Setup
                                </Button>
                                <Button
                                    variant="outline"
                                    onClick={() => navigate("/admin/wo-approval-settings")}
                                    className="border-cyan-300 bg-cyan-50/70 font-semibold text-cyan-900 hover:bg-cyan-100"
                                >
                                    <ShieldCheck className="mr-1.5 h-4 w-4 text-cyan-700" />
                                    WO Approval Settings
                                </Button>
                            </>
                        )}
                        <Button variant="outline" onClick={() => navigate("/store-purchase/wo-approvals")}>
                            <ClipboardCheck className="mr-2 h-4 w-4" />
                            WO Approvals
                            {myPendingApprovals.length > 0 && (
                                <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                    {myPendingApprovals.length}
                                </span>
                            )}
                        </Button>
                        {admin && (
                            <Button
                                onClick={() => {
                                    setEditingOrder(null);
                                    setScreen("create");
                                }}
                                className="bg-gradient-primary shadow-elegant hover:opacity-90"
                            >
                                <Plus className="mr-2 h-4 w-4" /> Create Work Order
                            </Button>
                        )}
                    </div>
                </div>

                {/* Stat Cards */}
                <div className="mt-6 grid gap-4 sm:grid-cols-3">
                    <StatCard label="Total Work Orders" value={totals.count} icon={FileText} color="bg-primary/10 text-primary" />
                    <StatCard
                        label="Total Work Order Value"
                        value={`₹${formatNumber(totals.value)}`}
                        icon={Truck}
                        color="bg-success/15 text-success"
                    />
                    <StatCard
                        label="Approval Pending WO"
                        value={totals.pending}
                        icon={Clock3}
                        color="bg-warning/15 text-warning"
                        onClick={() => navigate("/store-purchase/wo-approvals")}
                    />
                </div>

                {/* My Pending Approvals Banner */}
                {myPendingApprovals.length > 0 && (
                    <div className="mt-5 flex flex-col items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/90 p-4 shadow-sm sm:flex-row sm:items-center">
                        <div className="flex items-center gap-3">
                            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-200 text-amber-900">
                                <BellRing className="h-5 w-5 animate-bounce" />
                            </div>
                            <div>
                                <p className="text-sm font-bold text-amber-950">
                                    {myPendingApprovals.length} Work Order{myPendingApprovals.length > 1 ? "s" : ""} Waiting For Your Approval
                                </p>
                                <p className="text-xs text-amber-800">
                                    Review and approve or reject the Work Order(s) assigned to you.
                                </p>
                            </div>
                        </div>
                        <Button
                            size="sm"
                            className="bg-amber-600 font-semibold text-white hover:bg-amber-700"
                            onClick={() => navigate("/store-purchase/wo-approvals")}
                        >
                            <ClipboardCheck className="mr-1.5 h-3.5 w-3.5" />
                            Open WO Approvals ({myPendingApprovals.length})
                        </Button>
                    </div>
                )}

                {/* Rejected Work Orders Banner */}
                {rejectedMyOrders.length > 0 && (
                    <div className="mt-4 space-y-3">
                        {rejectedMyOrders.map(ro => {
                            const lastRej = (ro.approval_history || []).slice().reverse().find(a => a.action === "Rejected");
                            return (
                                <div
                                    key={ro.id}
                                    className="flex flex-col items-start justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50/95 p-4 shadow-sm sm:flex-row sm:items-center"
                                >
                                    <div className="flex items-start gap-3">
                                        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-200 text-rose-900">
                                            <AlertCircle className="h-5 w-5" />
                                        </div>
                                        <div>
                                            <p className="text-sm font-bold text-rose-950">
                                                WO {ro.order_number} was {ro.status}
                                            </p>
                                            <p className="mt-0.5 text-xs text-rose-800">
                                                <b>Rejection Reason:</b> {lastRej?.rejection_reason || "No reason provided."}
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            size="sm"
                                            className="bg-rose-600 font-semibold text-white hover:bg-rose-700"
                                            onClick={() => {
                                                setEditingOrder(ro);
                                                setScreen("edit");
                                            }}
                                        >
                                            <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit &amp; Resubmit
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            className="border-rose-300 bg-white text-rose-900 hover:bg-rose-100"
                                            onClick={() => {
                                                if (window.confirm(`Delete rejected Work Order ${ro.order_number}?`)) {
                                                    deleteMutation.mutate(ro.id);
                                                }
                                            }}
                                        >
                                            <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                                        </Button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}

                {/* Search */}
                <section className="mt-5 rounded-xl border bg-white p-4 shadow-card">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <input
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder="Search by vendor, WO number, capacity, operator or vehicle..."
                            className="h-10 w-full rounded-lg border bg-slate-50 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/20"
                        />
                    </div>
                </section>

                {/* Table */}
                <section className="mt-5 overflow-hidden rounded-xl border bg-white shadow-card">
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-700">
                                <tr className="border-b">
                                    <th className="border-r border-border px-3 py-3 text-center">S.No.</th>
                                    <th className="border-r border-border px-3 py-3 text-center">Company</th>
                                    <th className="border-r border-border px-3 py-3 text-left">Vendor</th>
                                    <th className="border-r border-border px-3 py-3 text-left">Work</th>
                                    <th className="border-r border-border px-3 py-3 text-left">WO No.</th>
                                    <th className="border-r border-border px-3 py-3 text-left">WO Date</th>
                                    <th className="border-r border-border px-3 py-3 text-right">Amount</th>
                                    <th className="border-r border-border px-3 py-3 text-center">Status</th>
                                    <th className="px-3 py-3 text-center">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {isLoading ? (
                                    <tr>
                                        <td colSpan={9} className="px-4 py-12 text-center text-muted-foreground">
                                            Loading Work Orders...
                                        </td>
                                    </tr>
                                ) : filtered.length ? (
                                    filtered.map((wo, idx) => {
                                        const flow = approvalFlowFor(wo);
                                        const isApproved = ["Finally Approved", "Approved", "Final Approved", "Completed"].includes(wo.status);
                                        const isShortClosed = Boolean(wo.short_closed || wo.status === "Short Closed");
                                        const isRejected = (wo.status || "").startsWith("Rejected");
                                        const isCreator =
                                            Number(wo.created_by_user_id) === Number(currentUser?.id) ||
                                            (wo.created_by && currentUser?.name && wo.created_by.toLowerCase() === currentUser.name.toLowerCase()) ||
                                            admin;
                                        const canEdit = !isApproved && !isShortClosed && ((isRejected && isCreator) || (isCreator && wo.status === "Pending Approval") || admin);

                                        return (
                                            <tr key={wo.id} className="hover:bg-slate-50">
                                                <td className="px-3 py-3.5 text-center text-muted-foreground">{idx + 1}</td>
                                                <td className="px-3 py-3.5 text-center">
                                                    {(wo.company || "").toLowerCase().includes("jb") ? (
                                                        <span className="inline-block rounded-full bg-emerald-100 px-2 py-0.5 text-[10.5px] font-bold text-emerald-800">
                                                            JB Engg
                                                        </span>
                                                    ) : (
                                                        <span className="inline-block rounded-full bg-rose-100 px-2 py-0.5 text-[10.5px] font-bold text-rose-800">
                                                            Re-Bar
                                                        </span>
                                                    )}
                                                </td>
                                                <td
                                                    className="cursor-pointer px-3 py-3.5 hover:bg-slate-100/70"
                                                    onClick={() => setViewOrder(wo)}
                                                >
                                                    <p className="font-semibold text-primary hover:underline">{wo.vendor_name}</p>
                                                    <p className="text-xs text-muted-foreground">{wo.vendor_contact || wo.vendor_gst || "—"}</p>
                                                </td>
                                                <td
                                                    className="cursor-pointer px-3 py-3.5 hover:bg-slate-100/70"
                                                    onClick={() => setViewOrder(wo)}
                                                >
                                                    <p className="font-medium">{wo.title || "HYDRA WORK ORDER"}</p>
                                                    <p className="text-xs text-muted-foreground">
                                                        {[wo.hydra_capacity, wo.operator_name].filter(Boolean).join(" · ") || "—"}
                                                    </p>
                                                </td>
                                                <td
                                                    className="cursor-pointer px-3 py-3.5 font-semibold text-primary hover:underline"
                                                    onClick={() => setViewOrder(wo)}
                                                >
                                                    {wo.order_number}
                                                </td>
                                                <td className="whitespace-nowrap px-3 py-3.5">{formatDate(wo.wo_date || wo.created_at)}</td>
                                                <td className="px-3 py-3.5 text-right font-semibold">₹{formatNumber(wo.total_amount)}</td>
                                                <td className="px-3 py-3.5 text-center">
                                                    <span
                                                        className={`inline-block rounded-full px-2.5 py-1 text-[11px] font-bold ${
                                                            isShortClosed
                                                                ? "bg-amber-100 text-amber-800"
                                                                : isApproved
                                                                  ? "bg-green-50 text-green-700"
                                                                  : isRejected
                                                                    ? "bg-red-50 text-red-700"
                                                                    : "bg-blue-50 text-blue-700"
                                                        }`}
                                                    >
                                                        {isShortClosed ? "Short Closed" : ["Finally Approved", "Final Approved"].includes(wo.status) ? "Approved" : wo.status}
                                                    </span>
                                                    {isShortClosed && wo.short_closed_reason && (
                                                        <p className="mt-1 truncate text-[10px] text-amber-700 cursor-help" title={`Reason: ${wo.short_closed_reason}`}>
                                                            Reason: {wo.short_closed_reason}
                                                        </p>
                                                    )}
                                                    {flow.firstName && (
                                                        <div className="mt-1 space-y-0.5 text-[10px]">
                                                            <div className="flex items-center justify-center gap-1">
                                                                <span className="truncate font-medium text-slate-700">
                                                                    {formatShortName(flow.firstName)}
                                                                </span>
                                                                <span
                                                                    className={`rounded px-1 font-bold ${
                                                                        flow.s1Status === "Approved"
                                                                            ? "bg-green-50 text-green-600"
                                                                            : flow.s1Status === "Rejected"
                                                                              ? "bg-red-50 text-red-600"
                                                                              : "bg-amber-50 text-amber-600"
                                                                    }`}
                                                                >
                                                                    {flow.s1Status}
                                                                </span>
                                                            </div>
                                                            {flow.secondName && (
                                                                <div className="flex items-center justify-center gap-1">
                                                                    <span className="truncate font-medium text-slate-700">
                                                                        {formatShortName(flow.secondName)}
                                                                    </span>
                                                                    <span
                                                                        className={`rounded px-1 font-bold ${
                                                                            flow.s2Status === "Approved"
                                                                                ? "bg-green-50 text-green-600"
                                                                                : flow.s2Status === "Rejected"
                                                                                  ? "bg-red-50 text-red-600"
                                                                                  : "bg-amber-50 text-amber-600"
                                                                        }`}
                                                                    >
                                                                        {flow.s2Status}
                                                                    </span>
                                                                </div>
                                                            )}
                                                        </div>
                                                    )}
                                                    {isApproved && (() => {
                                                        const now = new Date();
                                                        const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
                                                        const compDate = wo.completion_date ? String(wo.completion_date).slice(0, 10) : null;
                                                        const startDate = wo.work_start_date ? String(wo.work_start_date).slice(0, 10) : null;
                                                        if (!compDate && !startDate) return null;
                                                        const isCompleted = Boolean(compDate && todayYmd > compDate);
                                                        return (
                                                            <div className="mt-1.5 flex items-center justify-center">
                                                                <span
                                                                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                                        isCompleted
                                                                            ? "bg-emerald-100 text-emerald-700"
                                                                            : "bg-cyan-100 text-cyan-800"
                                                                    }`}
                                                                >
                                                                    {isCompleted ? "Completed" : "Processing"}
                                                                </span>
                                                            </div>
                                                        );
                                                    })()}
                                                </td>
                                                <td className="px-3 py-3.5 text-center">
                                                    <div className="flex items-center justify-center gap-1">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            title="View Work Order"
                                                            onClick={() => setViewOrder(wo)}
                                                        >
                                                            <Eye className="h-4 w-4 text-slate-700 hover:text-primary" />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            disabled={!canEdit}
                                                            title={canEdit ? "Edit Work Order" : "Editing disabled"}
                                                            className={canEdit ? "text-blue-600 hover:text-blue-800" : "opacity-30"}
                                                            onClick={() => {
                                                                if (canEdit) {
                                                                    setEditingOrder(wo);
                                                                    setScreen("edit");
                                                                }
                                                            }}
                                                        >
                                                            <Pencil className="h-4 w-4" />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            disabled={!isApproved}
                                                            title={isApproved ? "Print / Save PDF" : "Print disabled (Approval pending)"}
                                                            className={isApproved ? "text-slate-700 hover:text-primary" : "opacity-30"}
                                                            onClick={() => {
                                                                if (isApproved) printWorkOrder(wo);
                                                            }}
                                                        >
                                                            <Printer className="h-4 w-4" />
                                                        </Button>
                                                        {wo.bill_file_url ? (
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon"
                                                                title="View / Manage Bill"
                                                                className="text-emerald-600 hover:bg-emerald-50 hover:text-emerald-800"
                                                                onClick={() => {
                                                                    setBillTarget(wo);
                                                                    setBillFile(null);
                                                                }}
                                                            >
                                                                <Receipt className="h-4 w-4" />
                                                            </Button>
                                                        ) : (
                                                            admin && (
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    title="Upload Bill (Max 200 KB)"
                                                                    className="text-cyan-600 hover:bg-cyan-50 hover:text-cyan-800"
                                                                    onClick={() => {
                                                                        setBillTarget(wo);
                                                                        setBillFile(null);
                                                                    }}
                                                                >
                                                                    <Upload className="h-4 w-4" />
                                                                </Button>
                                                            )
                                                        )}
                                                        {admin && !isShortClosed && wo.status !== "Completed" && !isRejected && (
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon"
                                                                title="Short Close WO"
                                                                className="text-amber-600 hover:bg-amber-50 hover:text-amber-800"
                                                                onClick={() => {
                                                                    setShortCloseTarget(wo);
                                                                    setShortCloseReason("");
                                                                }}
                                                            >
                                                                <Ban className="h-4 w-4" />
                                                            </Button>
                                                        )}
                                                        {!isShortClosed && (
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon"
                                                                title="Delete Work Order"
                                                                className="text-destructive hover:text-destructive"
                                                                onClick={() => {
                                                                    if (window.confirm(`Delete Work Order ${wo.order_number}?`)) {
                                                                        deleteMutation.mutate(wo.id);
                                                                    }
                                                                }}
                                                            >
                                                                <Trash2 className="h-4 w-4" />
                                                            </Button>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                ) : (
                                    <tr>
                                        <td colSpan={9} className="px-4 py-14 text-center text-sm text-muted-foreground">
                                            {search
                                                ? "No Work Order matched your search."
                                                : "No Work Orders yet. Click Create Work Order to create one."}
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>

                {/* View Work Order Dialog */}
                <Dialog open={!!viewOrder} onOpenChange={open => !open && setViewOrder(null)}>
                    <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto bg-slate-100 p-4 sm:p-6">
                        <DialogHeader className="mb-2">
                            <DialogTitle className="flex items-center justify-between pr-6">
                                <span>Work Order {viewOrder?.order_number}</span>
                                {["Approved", "Final Approved", "Finally Approved", "Completed"].includes(viewOrder?.status) ? (
                                    <Button size="sm" variant="outline" onClick={() => printWorkOrder(viewOrder)}>
                                        <Printer className="mr-1.5 h-3.5 w-3.5" /> Print / Save PDF
                                    </Button>
                                ) : (
                                    <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-normal text-amber-700">
                                        Print disabled (Approval pending)
                                    </span>
                                )}
                            </DialogTitle>
                        </DialogHeader>
                        {viewOrder && <StoreWorkOrderSheet order={viewOrder} />}
                    </DialogContent>
                </Dialog>

                {/* WO Sequence Setup Dialog */}
                <Dialog open={seqModalOpen} onOpenChange={setSeqModalOpen}>
                    <DialogContent className="max-w-md">
                        <DialogHeader>
                            <DialogTitle>Work Order Number Setup</DialogTitle>
                        </DialogHeader>
                        <form
                            onSubmit={e => {
                                e.preventDefault();
                                saveSeqMutation.mutate({
                                    company: seqForm.company,
                                    prefix: seqForm.prefix,
                                    next_number: Number(seqForm.next_number) || 1,
                                });
                            }}
                            className="space-y-4"
                        >
                            <label className="block text-sm font-medium">
                                Company
                                <select
                                    value={seqForm.company}
                                    onChange={e => {
                                        const comp = e.target.value;
                                        const existing = (seqConfigs || []).find(c => c.company === comp);
                                        setSeqForm({
                                            company: comp,
                                            prefix: existing?.prefix ?? "",
                                            next_number: existing?.next_number ?? 1,
                                        });
                                    }}
                                    className="mt-1.5 h-10 w-full rounded-md border px-3 text-sm"
                                >
                                    <option value="RE-Bar Couplers India Private Limited">
                                        RE-Bar Couplers India Private Limited
                                    </option>
                                    <option value="JB Engineering">JB Engineering</option>
                                </select>
                            </label>
                            <label className="block text-sm font-medium">
                                Prefix (optional, e.g. WO/)
                                <input
                                    value={seqForm.prefix}
                                    onChange={e => setSeqForm({ ...seqForm, prefix: e.target.value })}
                                    className="mt-1.5 h-10 w-full rounded-md border px-3 text-sm"
                                    placeholder="Leave blank for 01, 02..."
                                />
                            </label>
                            <label className="block text-sm font-medium">
                                Next Number
                                <input
                                    type="number"
                                    min="1"
                                    required
                                    value={seqForm.next_number}
                                    onChange={e => setSeqForm({ ...seqForm, next_number: e.target.value })}
                                    className="mt-1.5 h-10 w-full rounded-md border px-3 text-sm"
                                />
                            </label>
                            <div className="flex justify-end gap-2 pt-2">
                                <Button type="button" variant="outline" onClick={() => setSeqModalOpen(false)}>
                                    Cancel
                                </Button>
                                <Button type="submit" disabled={saveSeqMutation.isPending}>
                                    {saveSeqMutation.isPending ? "Saving..." : "Save Setup"}
                                </Button>
                            </div>
                        </form>
                    </DialogContent>
                </Dialog>

                {/* Short Close Work Order Dialog */}
                <Dialog
                    open={!!shortCloseTarget}
                    onOpenChange={open => {
                        if (!open) {
                            setShortCloseTarget(null);
                            setShortCloseReason("");
                        }
                    }}
                >
                    <DialogContent className="max-w-md">
                        <DialogHeader>
                            <DialogTitle>Short Close Work Order</DialogTitle>
                        </DialogHeader>
                        {shortCloseTarget && (
                            <div className="space-y-4">
                                <div className="rounded-lg border bg-slate-50 p-3 text-sm space-y-1">
                                    <p>
                                        <span className="text-muted-foreground">WO No.:</span>{" "}
                                        <strong>{shortCloseTarget.order_number}</strong>
                                    </p>
                                    <p>
                                        <span className="text-muted-foreground">Vendor:</span>{" "}
                                        <strong>{shortCloseTarget.vendor_name}</strong>
                                    </p>
                                </div>
                                <label className="block text-sm font-medium">
                                    Short Close Reason *
                                    <textarea
                                        rows={3}
                                        value={shortCloseReason}
                                        onChange={e => setShortCloseReason(e.target.value)}
                                        className="mt-1.5 w-full rounded-md border px-3 py-2 text-sm outline-none focus:border-amber-500"
                                        placeholder="Enter reason for short closing this Work Order..."
                                    />
                                </label>
                                <div className="flex justify-end gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => {
                                            setShortCloseTarget(null);
                                            setShortCloseReason("");
                                        }}
                                    >
                                        Cancel
                                    </Button>
                                    <Button
                                        type="button"
                                        className="bg-amber-600 text-white hover:bg-amber-700"
                                        disabled={!shortCloseReason.trim() || shortCloseMutation.isPending}
                                        onClick={() => {
                                            if (!shortCloseReason.trim()) return;
                                            shortCloseMutation.mutate({
                                                id: shortCloseTarget.id,
                                                reason: shortCloseReason.trim(),
                                            });
                                        }}
                                    >
                                        {shortCloseMutation.isPending ? "Short Closing..." : "Confirm Short Close"}
                                    </Button>
                                </div>
                            </div>
                        )}
                    </DialogContent>
                </Dialog>

                {/* Bill Upload / View Dialog (Max 200 KB) */}
                <Dialog
                    open={!!billTarget}
                    onOpenChange={open => {
                        if (!open) {
                            setBillTarget(null);
                            setBillFile(null);
                        }
                    }}
                >
                    <DialogContent className="max-w-md">
                        <DialogHeader>
                            <DialogTitle>
                                {billTarget?.bill_file_url ? "Work Order Bill" : "Upload Work Order Bill"}
                            </DialogTitle>
                        </DialogHeader>
                        {billTarget && (
                            <div className="space-y-4">
                                <div className="rounded-lg border bg-slate-50 p-3 text-sm space-y-1">
                                    <p>
                                        <span className="text-muted-foreground">WO No.:</span>{" "}
                                        <strong>{billTarget.order_number}</strong>
                                    </p>
                                    <p>
                                        <span className="text-muted-foreground">Vendor:</span>{" "}
                                        <strong>{billTarget.vendor_name}</strong>
                                    </p>
                                </div>

                                {billTarget.bill_file_url && (
                                    <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                                        <div className="flex items-center gap-2 text-sm font-medium text-emerald-900">
                                            <Receipt className="h-4 w-4 text-emerald-700" />
                                            <span>Bill Uploaded</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <a
                                                href={resolveFileUrl(billTarget.bill_file_url)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                                            >
                                                Open Bill <ExternalLink className="h-3.5 w-3.5" />
                                            </a>
                                            {admin && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    title="Delete Bill"
                                                    disabled={deleteBillMutation.isPending}
                                                    className="h-8 w-8 text-rose-600 hover:bg-rose-100 hover:text-rose-800"
                                                    onClick={() => {
                                                        if (window.confirm(`Delete uploaded bill for WO ${billTarget.order_number}?`)) {
                                                            deleteBillMutation.mutate(billTarget.id);
                                                        }
                                                    }}
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                )}

                                {admin && (
                                    <div className="space-y-2">
                                        <label className="block text-sm font-medium">
                                            {billTarget.bill_file_url ? "Replace Bill File" : "Select Bill File"}
                                            <input
                                                type="file"
                                                accept="application/pdf,image/*"
                                                onChange={e => {
                                                    const f = e.target.files?.[0];
                                                    if (!f) return;
                                                    if (f.size > 200 * 1024) {
                                                        toast.error("File size must be 200 KB or less.");
                                                        e.target.value = "";
                                                        setBillFile(null);
                                                        return;
                                                    }
                                                    setBillFile(f);
                                                }}
                                                className="mt-1.5 block w-full text-sm file:mr-3 file:rounded-md file:border-0 file:bg-cyan-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-cyan-700 hover:file:bg-cyan-100"
                                            />
                                        </label>
                                        <p className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                                            Maximum allowed file size: <strong>200 KB</strong> (PDF or Image).
                                        </p>
                                    </div>
                                )}

                                <div className="flex justify-end gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={() => {
                                            setBillTarget(null);
                                            setBillFile(null);
                                        }}
                                    >
                                        Close
                                    </Button>
                                    {admin && (
                                        <Button
                                            type="button"
                                            disabled={!billFile || uploadBillMutation.isPending}
                                            className="bg-cyan-600 text-white hover:bg-cyan-700"
                                            onClick={() => {
                                                if (billFile) {
                                                    uploadBillMutation.mutate({ id: billTarget.id, file: billFile });
                                                }
                                            }}
                                        >
                                            {uploadBillMutation.isPending ? "Uploading..." : "Upload Bill"}
                                        </Button>
                                    )}
                                </div>
                            </div>
                        )}
                    </DialogContent>
                </Dialog>
            </div>
        </main>
    );
}
