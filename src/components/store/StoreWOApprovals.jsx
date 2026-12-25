import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, CheckCircle2, Clock3, FileCheck, XCircle } from "lucide-react";
import { actOnWOApproval, fetchMyPendingWOApprovals, fetchStoreWorkOrders } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import StoreWorkOrderSheet, { formatDate, formatNumber } from "@/components/store/StoreWorkOrderSheet";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatShortName } from "@/lib/format";

const money = v => `₹${Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const pendingApproversFor = (wo) => {
    if (!wo || (wo.status || "").startsWith("Rejected")) return [];
    const stages = {};
    (wo.approval_history || [])
        .filter(row => Number(row.approval_cycle || 1) === Number(wo.approval_cycle || 1))
        .forEach(row => {
            (stages[row.level_order] ||= []).push(row);
        });
    for (const rows of Object.values(stages).sort((a, b) => Number(a[0].level_order) - Number(b[0].level_order))) {
        const done = rows[0].approval_rule === "any" ? rows.some(r => r.action === "Approved") : rows.every(r => r.action === "Approved");
        if (!done) return rows.filter(r => r.action === "Pending").map(r => r.approver_name).filter(Boolean);
    }
    return [];
};

export default function StoreWOApprovals() {
    const qc = useQueryClient();
    const navigate = useNavigate();

    const { data: myOrders = [], isLoading: isLoadingMy } = useQuery({
        queryKey: ["my-pending-wo-approvals"],
        queryFn: fetchMyPendingWOApprovals,
    });

    const { data: allWorkOrders = [], isLoading: isLoadingAll } = useQuery({
        queryKey: ["store-work-orders"],
        queryFn: fetchStoreWorkOrders,
    });

    const allPendingOrders = useMemo(() => {
        return allWorkOrders.filter(
            o =>
                !o.short_closed &&
                !["Approved", "Final Approved", "Finally Approved", "Completed", "Short Closed"].includes(o.status) &&
                !(o.status || "").startsWith("Rejected")
        );
    }, [allWorkOrders]);

    const shortClosedOrders = useMemo(() => {
        return allWorkOrders.filter(o => o.short_closed || o.status === "Short Closed");
    }, [allWorkOrders]);

    const [tabOverride, setTabOverride] = useState(null);
    const currentTab = tabOverride ?? (myOrders.length > 0 ? "my" : "all");
    const displayedOrders =
        currentTab === "my"
            ? myOrders.filter(o => !o.short_closed && o.status !== "Short Closed")
            : currentTab === "short_closed"
              ? shortClosedOrders
              : allPendingOrders;
    const isLoading = currentTab === "my" ? isLoadingMy : isLoadingAll;

    const [selected, setSelected] = useState(null);
    const [reason, setReason] = useState("");
    const [remarks, setRemarks] = useState("");
    const [confirmDialog, setConfirmDialog] = useState(null);

    useEffect(() => {
        if (displayedOrders.length === 1 && !selected) {
            setSelected(displayedOrders[0]);
        }
    }, [displayedOrders, selected]);

    const action = useMutation({
        mutationFn: ({ id, action, rejection_reason, remarks }) =>
            actOnWOApproval(id, { action, rejection_reason, remarks }),
        onSuccess: (_, args) => {
            qc.invalidateQueries({ queryKey: ["my-pending-wo-approvals"] });
            qc.invalidateQueries({ queryKey: ["store-work-orders"] });
            setSelected(null);
            setReason("");
            setRemarks("");
            toast.success(`Work Order ${args.action.toLowerCase()} successfully.`);
        },
        onError: e => toast.error(e.message || "Failed to process approval action."),
    });

    const isActionableByMe = order => Boolean(order && myOrders.some(m => m.id === order.id));

    const handleApprove = () => {
        setConfirmDialog({
            title: "Approve Work Order",
            message: `Are you sure you want to approve Work Order ${selected?.order_number} for ${money(selected?.total_amount)}?`,
            confirmLabel: "Yes, Approve",
            confirmClass: "bg-emerald-600 hover:bg-emerald-700 text-white",
            onConfirm: () => {
                action.mutate({ id: selected.id, action: "Approved", remarks });
                setConfirmDialog(null);
            },
        });
    };

    const handleReject = () => {
        if (!reason.trim()) {
            toast.error("Rejection reason is required before rejecting.");
            return;
        }
        setConfirmDialog({
            title: "Reject Work Order",
            message: `Are you sure you want to reject Work Order ${selected?.order_number}?`,
            confirmLabel: "Yes, Reject",
            confirmClass: "bg-rose-600 hover:bg-rose-700 text-white",
            onConfirm: () => {
                action.mutate({ id: selected.id, action: "Rejected", rejection_reason: reason.trim(), remarks });
                setConfirmDialog(null);
            },
        });
    };

    return (
        <main className="min-h-[calc(100vh-4rem)] bg-white p-5 sm:p-8">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate("/store-purchase/work-orders")}
                        className="-ml-2 h-8 px-2 text-slate-600 hover:text-slate-900"
                    >
                        <ArrowLeft className="mr-1 h-4 w-4" /> Back to Work Orders
                    </Button>
                    <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-950">WO Approvals</h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Review pending Work Orders and approve or reject them independently from Purchase Orders.
                    </p>
                </div>
                <div className="flex items-center gap-2 rounded-lg border bg-slate-50 p-1">
                    <button
                        type="button"
                        onClick={() => {
                            setTabOverride("my");
                            setSelected(null);
                        }}
                        className={cn(
                            "rounded-md px-3 py-1.5 text-xs font-semibold transition",
                            currentTab === "my" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                        )}
                    >
                        My Pending ({myOrders.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setTabOverride("all");
                            setSelected(null);
                        }}
                        className={cn(
                            "rounded-md px-3 py-1.5 text-xs font-semibold transition",
                            currentTab === "all" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
                        )}
                    >
                        All Pending ({allPendingOrders.length})
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setTabOverride("short_closed");
                            setSelected(null);
                        }}
                        className={cn(
                            "rounded-md px-3 py-1.5 text-xs font-semibold transition",
                            currentTab === "short_closed" ? "bg-white text-rose-700 shadow-sm" : "text-slate-600 hover:text-slate-900"
                        )}
                    >
                        Short Closed ({shortClosedOrders.length})
                    </button>
                </div>
            </div>

            {isLoading ? (
                <div className="mt-12 text-center text-sm text-muted-foreground">Loading Work Order approvals...</div>
            ) : displayedOrders.length === 0 ? (
                <div className="mt-10 rounded-xl border bg-slate-50/70 p-12 text-center">
                    <FileCheck className="mx-auto h-10 w-10 text-emerald-500" />
                    <h2 className="mt-3 text-lg font-bold text-slate-900">No Pending Work Order Approvals</h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {currentTab === "my"
                            ? "You have no Work Orders waiting for your approval right now."
                            : "All Work Orders are currently approved or actioned."}
                    </p>
                </div>
            ) : (
                <div className="mt-6 grid gap-6 lg:grid-cols-12">
                    {/* Left list */}
                    <div className="space-y-3 lg:col-span-4">
                        {displayedOrders.map(wo => {
                            const awaiting = pendingApproversFor(wo);
                            const active = selected?.id === wo.id;
                            return (
                                <button
                                    key={wo.id}
                                    type="button"
                                    onClick={() => {
                                        setSelected(wo);
                                        setReason("");
                                        setRemarks("");
                                    }}
                                    className={cn(
                                        "w-full rounded-xl border p-4 text-left transition",
                                        active ? "border-cyan-500 bg-cyan-50/50 ring-2 ring-cyan-200" : "bg-white hover:bg-slate-50"
                                    )}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                            <span className="font-bold text-slate-900">WO #{wo.order_number}</span>
                                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                                                Work Order
                                            </span>
                                            {(wo.company || "").toLowerCase().includes("jb") ? (
                                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                                    JBEC
                                                </span>
                                            ) : (
                                                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                                                    Re-Bar
                                                </span>
                                            )}
                                        </div>
                                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 shrink-0">
                                            {wo.status}
                                        </span>
                                    </div>
                                    <p className="mt-1 text-sm font-medium text-slate-700">{wo.vendor_name}</p>
                                    <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                                        <span>{formatDate(wo.wo_date || wo.created_at)}</span>
                                        <span className="font-bold text-slate-900">{money(wo.total_amount)}</span>
                                    </div>
                                    {awaiting.length > 0 && (
                                        <p className="mt-1.5 flex items-center gap-1 text-[11px] text-amber-700">
                                            <Clock3 className="h-3 w-3" />
                                            Awaiting: {awaiting.map(formatShortName).join(", ")}
                                        </p>
                                    )}
                                </button>
                            );
                        })}
                    </div>

                    {/* Right detail & action */}
                    <div className="lg:col-span-8">
                        {selected ? (
                            <div className="space-y-5 rounded-xl border bg-slate-50/60 p-4 sm:p-6">
                                <StoreWorkOrderSheet order={selected} />

                                {isActionableByMe(selected) ? (
                                    <div className="rounded-xl border bg-white p-4 shadow-sm space-y-3">
                                        <h3 className="font-bold text-slate-900">Approval Decision</h3>
                                        <div className="grid gap-3 sm:grid-cols-2">
                                            <label className="block text-xs font-semibold text-slate-700">
                                                Remarks (optional)
                                                <input
                                                    value={remarks}
                                                    onChange={e => setRemarks(e.target.value)}
                                                    className="mt-1 h-9 w-full rounded-md border px-3 text-sm"
                                                    placeholder="Any approval notes..."
                                                />
                                            </label>
                                            <label className="block text-xs font-semibold text-slate-700">
                                                Rejection Reason (required if rejecting)
                                                <input
                                                    value={reason}
                                                    onChange={e => setReason(e.target.value)}
                                                    className="mt-1 h-9 w-full rounded-md border px-3 text-sm"
                                                    placeholder="Reason for rejection..."
                                                />
                                            </label>
                                        </div>
                                        <div className="flex justify-end gap-2 pt-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                className="border-rose-300 text-rose-700 hover:bg-rose-50"
                                                disabled={action.isPending}
                                                onClick={handleReject}
                                            >
                                                <XCircle className="mr-1.5 h-4 w-4" /> Reject
                                            </Button>
                                            <Button
                                                type="button"
                                                className="bg-emerald-600 text-white hover:bg-emerald-700"
                                                disabled={action.isPending}
                                                onClick={handleApprove}
                                            >
                                                <CheckCircle2 className="mr-1.5 h-4 w-4" /> Approve Work Order
                                            </Button>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800">
                                        <AlertCircle className="h-4 w-4 shrink-0" />
                                        <span>
                                            You are viewing this Work Order in read-only mode. Waiting for:{" "}
                                            <b>{pendingApproversFor(selected).join(", ") || "Assigned Approver"}</b>
                                        </span>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="rounded-xl border bg-slate-50/50 p-12 text-center text-sm text-muted-foreground">
                                Select a Work Order from the left to review and approve.
                            </div>
                        )}
                    </div>
                </div>
            )}

            <Dialog open={!!confirmDialog} onOpenChange={open => !open && setConfirmDialog(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>{confirmDialog?.title}</DialogTitle>
                        <DialogDescription>{confirmDialog?.message}</DialogDescription>
                    </DialogHeader>
                    <div className="flex justify-end gap-2 pt-3">
                        <Button variant="outline" onClick={() => setConfirmDialog(null)}>
                            Cancel
                        </Button>
                        <Button className={confirmDialog?.confirmClass} onClick={confirmDialog?.onConfirm}>
                            {confirmDialog?.confirmLabel}
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>
        </main>
    );
}
