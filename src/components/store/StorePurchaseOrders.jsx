import { useEffect, useMemo, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { ArrowDownUp, Ban, CheckCircle2, ChevronDown, ChevronUp, Clock3, Eye, FileText, GripVertical, Package, Pencil, Plus, Printer, Search, Trash2, Truck, ClipboardCheck, BellRing, AlertCircle, XCircle, PackageCheck, ExternalLink, AlertTriangle, Boxes, Sliders, Hash } from "lucide-react";
import { Button } from "@/components/ui/button";
import PurchaseOrderForm from "@/components/store/PurchaseOrderForm";
import StorePOSequenceDialog from "@/components/store/StorePOSequenceDialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { completeStoreOrder, deleteStoreOrder, shortCloseStoreOrder, fetchItemMasterList, fetchMyPendingPOApprovals, fetchMyPONotifications, markPONotificationsRead, openLogStream, resolveFileUrl } from "@/lib/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import PurchaseOrderSheet, { printPurchaseOrder, getItemOnlyName, formatNumber, formatDate, escapeHtml } from "@/components/store/PurchaseOrderSheet";
export { getItemOnlyName };
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { formatShortName } from "@/lib/format";
import jbEngineeringLogo from "@/assets/jb-engineering-logo.jpg";

const columns = [
    { key: "select", label: "Select", width: 52, min: 52, align: "center" },
    { key: "sno", label: "S.No.", width: 80, min: 70, align: "center" },
    { key: "company", label: "Company", width: 140, min: 110, align: "center" },
    { key: "supplier", label: "Vendor", width: 230, min: 150 },
    { key: "item", label: "Item", width: 280, min: 150 },
    { key: "order_number", label: "PO #", width: 140, min: 110 },
    { key: "date", label: "PO Date", width: 130, min: 110 },
    { key: "quantity", label: "Order Qty", width: 120, min: 95, align: "right" },
    { key: "received_quantity", label: "Received Qty", width: 120, min: 95, align: "right" },
    { key: "amount", label: "Amount", width: 140, min: 105, align: "right" },
    { key: "status", label: "Status", width: 180, min: 150, align: "center" },
    { key: "activity", label: "Activity", width: 140, min: 110 },
    { key: "actions", label: "Actions", width: 160, min: 130, align: "center" },
];
const defaultWidths = Object.fromEntries(columns.map(column => [column.key, column.width]));
const itemText = order => (order.items || []).map(item => item.item_description).join(", ");
const latestActivity = order => order.activities?.[0] || {
    action: "Created",
    performed_by: order.created_by,
    created_at: order.created_at,
};
const quantityFor = order => (order.items || []).reduce((sum, item) => sum + Number(item.quantity || 0), 0);
const pendingApproversFor = order => {
    if ((order.status || "").startsWith("Rejected")) return [];
    const stages = {};
    (order.approval_history || []).filter(row => Number(row.approval_cycle || 1) === Number(order.approval_cycle || 1)).forEach(row => { (stages[row.level_order] ||= []).push(row); });
    for (const rows of Object.values(stages).sort((left, right) => Number(left[0].level_order) - Number(right[0].level_order))) {
        const done = rows[0].rule === "any" ? rows.some(row => row.action === "Approved") : rows.every(row => row.action === "Approved");
        if (!done) return rows.filter(row => row.action === "Pending").map(row => row.approver_name).filter(Boolean);
    }
    return [];
};
const approvalFlowFor = order => {
    const cycle = order.approval_cycle || 1;
    const hist = (order.approval_history || []).filter(r => Number(r.approval_cycle || 1) === Number(cycle));
    const s1Rows = hist.filter(r => r.level_order === 1 || r.workflow_role === "checked_by");
    const s2Rows = hist.filter(r => r.level_order === 2 || r.workflow_role === "approved_by");
    const s1 = s1Rows[0];
    const s2 = s2Rows[0];
    const s1Names = s1Rows.map(r => r.approver_name).filter(n => n && n !== "Approved By");
    const firstName = s1Names.length ? [...new Set(s1Names)].join(", ") : null;
    const s2Names = s2Rows.map(r => r.approver_name).filter(n => n && n !== "Final Approved By");
    const nextFromS1 = s1Rows.map(r => r.next_approver_name).find(Boolean);
    const secondName = s2Names.length ? [...new Set(s2Names)].join(", ") : (nextFromS1 || null);
    const s1Raw = s1 ? (s1.action || "Pending") : "Pending";
    const s1Status = s1Rows.some(r => r.action === "Approved") ? "Approved" : s1Raw === "Rejected" ? "Rejected" : "Pending";
    let s2Status = "Waiting";
    if (s2) { s2Status = s2Rows.some(r => r.action === "Approved") ? "Approved" : s2.action === "Rejected" ? "Rejected" : "Pending"; }
    else if (s1Status === "Rejected") { s2Status = "Cancelled"; }
    else if (["Finally Approved", "Approved", "Final Approved", "Completed"].includes(order.status)) { s2Status = "Approved"; }
    return { firstName, secondName, s1Status, s2Status };
};


function StatCard({ label, value, icon: Icon, color, onClick, className = "" }) {
    return <div onClick={onClick} className={`rounded-xl border bg-white p-5 shadow-card transition-all ${onClick ? "cursor-pointer hover:shadow-md hover:border-amber-300 active:scale-[0.99]" : ""} ${className}`}><div className="flex items-center gap-3"><div className={`grid h-11 w-11 place-items-center rounded-xl ${color}`}><Icon className="h-5 w-5" /></div><div><p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-0.5 text-2xl font-bold text-foreground">{value}</p></div></div></div>;
}

function SortHeader({ column, sort, onSort, width, onResizeStart }) {
    const active = sort.key === column.key;
    const Icon = active ? (sort.direction === "asc" ? ChevronUp : ChevronDown) : ArrowDownUp;
    const quantityHeader = column.key === "quantity" || column.key === "received_quantity";
    return <th style={{ width }} className={`group sticky top-0 z-20 border-r border-border bg-slate-50 px-3 py-3 last:border-r-0 ${column.align === "right" ? "text-right" : column.align === "center" ? "text-center" : "text-left"}`}><button type="button" onClick={() => onSort(column.key)} className={`inline-flex max-w-full items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${column.key === "sno" || quantityHeader ? "whitespace-nowrap" : ""} ${active ? "text-primary" : "text-foreground"}`}><span className={column.key === "sno" || quantityHeader ? "whitespace-nowrap" : "truncate"}>{column.label}</span><Icon className={`h-3.5 w-3.5 shrink-0 ${active ? "text-primary" : "text-muted-foreground"}`} /></button><button type="button" aria-label={`Resize ${column.label} column`} onMouseDown={event => onResizeStart(event, column)} className="absolute -right-2 top-0 z-10 grid h-full w-4 cursor-col-resize place-items-center opacity-0 transition-opacity group-hover:opacity-100"><GripVertical className="h-4 w-4 text-primary" /></button></th>;
}

export default function StorePurchaseOrders({ orders = [], ordersError = null, admin = false }) {
    const queryClient = useQueryClient();
    const { data: itemMasterList = [] } = useQuery({
        queryKey: ["item-master", "STORE"],
        queryFn: () => fetchItemMasterList("STORE"),
    });

    useEffect(() => {
        if (itemMasterList && itemMasterList.length) {
            window.__STORE_ITEM_MASTERS__ = itemMasterList;
        }
    }, [itemMasterList]);
    const navigate = useNavigate();
    const location = useLocation();
    const { user: currentUser } = useAuth();
    const [screen, setScreen] = useState("list");
    const [search, setSearch] = useState("");
    const [sort, setSort] = useState({ key: "sno", direction: "desc" });
    const [widths, setWidths] = useState(defaultWidths);
    const [selectedIds, setSelectedIds] = useState(new Set());
    const [viewOrder, setViewOrder] = useState(null);
    const [editingOrder, setEditingOrder] = useState(null);
    const [selectedCompany, setSelectedCompany] = useState(null);
    const [createType, setCreateType] = useState(null);
    const [reorderItem, setReorderItem] = useState(null);
    const [poSequenceModalOpen, setPoSequenceModalOpen] = useState(false);
    const [showPendingOnly, setShowPendingOnly] = useState(false);

    // Auto-activate pending filter when navigated from Approval Pending PO card
    useEffect(() => {
        if (location.state?.filterPending) {
            setShowPendingOnly(true);
            window.history.replaceState({}, document.title);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Auto-open PO form pre-filled when navigated here via Re-Order button from Inventory
    useEffect(() => {
        if (location.state?.reorderItem) {
            setReorderItem(location.state.reorderItem);
            setCreateType("Regular Vendor PO");
            setScreen("create");
            // Clear the navigation state so a page refresh doesn't re-trigger
            window.history.replaceState({}, document.title);
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    const { data: myPendingApprovals = [] } = useQuery({
        queryKey: ["my-pending-po-approvals"],
        queryFn: fetchMyPendingPOApprovals,
        refetchInterval: 30_000,
    });
    const { data: myPoNotifications = [] } = useQuery({
        queryKey: ["my-po-notifications"],
        queryFn: fetchMyPONotifications,
        refetchInterval: 15_000,
    });
    const [approvalPopupOpen, setApprovalPopupOpen] = useState(false);
    const [dismissedThisSession, setDismissedThisSession] = useState(false);
    const [realtimePopup, setRealtimePopup] = useState(null);

    const [dismissedNotifKeys, setDismissedNotifKeys] = useState(() => new Set());

    const handleDismissPopup = async (popupToDismiss = realtimePopup) => {
        if (!popupToDismiss) return;
        // 1. Immediately record key in state so it can NEVER re-trigger on close!
        const key = popupToDismiss.notifId ? `id_${popupToDismiss.notifId}` : `order_${popupToDismiss.order_id}_${popupToDismiss.title}`;
        setDismissedNotifKeys(prev => {
            const next = new Set(prev);
            next.add(key);
            if (popupToDismiss.order_id) next.add(`order_${popupToDismiss.order_id}`);
            if (popupToDismiss.notifId) next.add(`id_${popupToDismiss.notifId}`);
            return next;
        });
        setRealtimePopup(null);

        // 2. Mark read in database
        try {
            const ids = popupToDismiss.notifId ? [popupToDismiss.notifId] : [];
            await markPONotificationsRead(ids);
        } catch (_) {}
        queryClient.invalidateQueries({ queryKey: ["my-po-notifications"] });
    };

    // When persistent unread notifications exist in DB, show popup immediately on login
    // ONLY if not already dismissed in this session!
    useEffect(() => {
        if (!myPoNotifications.length || realtimePopup) return;
        const nextNotif = myPoNotifications.find(n => {
            if (dismissedNotifKeys.has(`id_${n.id}`) || dismissedNotifKeys.has(`order_${n.order_id}`)) {
                return false;
            }
            // Do NOT show rejection popup to Final Approved By (they are the one who rejected it!)
            if (n.title?.includes("Rejected") && n.message?.includes("by Final Approved By")) {
                const isFinalApprover = (currentUser?.name || "").toLowerCase() === "savita" || Number(currentUser?.id) === 16;
                if (isFinalApprover) return false;
            }
            return true;
        });
        if (nextNotif) {
            setRealtimePopup({
                notifId: nextNotif.id,
                title: nextNotif.title,
                message: nextNotif.message,
                order_id: nextNotif.order_id,
            });
        }
    }, [myPoNotifications, realtimePopup, dismissedNotifKeys]);

    useEffect(() => {
        if (!currentUser) return;
        const es = openLogStream((data) => {
            if (data?.type === "PO_NOTIFICATION") {
                const isRejByFinal = data.title?.includes("Rejected") && data.message?.includes("by Final Approved By");
                const isFinalApprover = (currentUser?.name || "").toLowerCase() === "savita" || Number(currentUser?.id) === 16;
                const sseKey = `order_${data.order_id}`;
                if (!dismissedNotifKeys.has(sseKey) && !(isRejByFinal && isFinalApprover)) {
                    setRealtimePopup(data);
                }
                queryClient.invalidateQueries({ queryKey: ["store-orders"] });
                queryClient.invalidateQueries({ queryKey: ["my-pending-po-approvals"] });
                queryClient.invalidateQueries({ queryKey: ["my-po-notifications"] });
                queryClient.invalidateQueries({ queryKey: ["store-dashboard"] });
                if (!(isRejByFinal && isFinalApprover)) {
                    toast.info(`${data.title}: ${data.message}`);
                }
            }
        }, undefined, currentUser, "Store");
        return () => es.close();
    }, [currentUser, queryClient]);

    useEffect(() => {
        if (myPendingApprovals.length > 0 && !dismissedThisSession) {
            setApprovalPopupOpen(true);
        }
    }, [myPendingApprovals.length, dismissedThisSession]);

    const rejectedMyOrders = useMemo(() => {
        return orders.filter(order => {
            const isRejected = (order.status || "").startsWith("Rejected");
            if (!isRejected) return false;
            const isPreparedBy = Number(order.created_by_user_id) === Number(currentUser?.id) ||
                (order.created_by_user_id == null && Boolean(currentUser?.name && order.created_by) &&
                 (order.created_by || "").toLowerCase() === (currentUser?.name || "").toLowerCase());
            return isPreparedBy;
        });
    }, [orders, currentUser]);
    const deleteOrder = useMutation({
        mutationFn: deleteStoreOrder,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["store-orders"] });
            queryClient.invalidateQueries({ queryKey: ["store-inventory"] });
            queryClient.invalidateQueries({ queryKey: ["store-dashboard"] });
            queryClient.invalidateQueries({ queryKey: ["recently-deleted"] });
            toast.success("Purchase Order moved to Recently Deleted.");
        },
        onError: error => {
            const msg = error?.message || "";
            if (msg.includes("material receipt") || msg.includes("Cannot delete PO")) {
                toast.error(
                    "Cannot delete this PO. Please delete all linked Materials Received entries first, then try again.",
                    { duration: 7000 }
                );
            } else {
                toast.error(msg);
            }
        }
    });
    const completeOrder = useMutation({ mutationFn: completeStoreOrder, onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["store-orders"] }); toast.success("Purchase Order marked as Completed."); }, onError: error => toast.error(error.message) });
    const [shortCloseTarget, setShortCloseTarget] = useState(null);
    const [shortCloseReason, setShortCloseReason] = useState("");
    const [shortClosedModalOpen, setShortClosedModalOpen] = useState(false);
    const shortClosedOrders = useMemo(
        () => orders.filter(o => o.short_closed || o.status === "Short Closed"),
        [orders]
    );
    const shortCloseOrder = useMutation({
        mutationFn: ({ id, reason }) => shortCloseStoreOrder(id, reason),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["store-orders"] });
            queryClient.invalidateQueries({ queryKey: ["store-po-notifications"] });
            setShortCloseTarget(null);
            setShortCloseReason("");
            toast.success("Purchase Order Short Closed and approvers notified.");
        },
        onError: error => toast.error(error.message),
    });
    // Purchase Orders already owns its Select + S.No. columns and native sort /
    // resize controls. Remove any earlier shared-table controls left by hot reload.
    useEffect(() => {
        const table = document.querySelector(".store-purchase-orders-table");
        if (!table) return;
        table.querySelectorAll(".store-sno-header, .store-sno-cell, .store-filter-trigger, .store-resize-handle").forEach(node => node.remove());
        table.querySelectorAll(".store-filter-header").forEach(node => node.classList.remove("store-filter-header"));
        table.dataset.storeEnhanced = "purchase-native";
    }, []);
    const parseStoreDate = (val) => {
        if (!val) return 0;
        const s = String(val).trim();
        const dMmmY = s.match(/^(\d{1,2})[\s\-\/]([A-Za-z]{3,})[\s\-\/](\d{4})/);
        if (dMmmY) {
            const months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
            const day = parseInt(dMmmY[1], 10);
            const monStr = dMmmY[2].toLowerCase().slice(0, 3);
            const month = months[monStr];
            const year = parseInt(dMmmY[3], 10);
            if (month !== undefined && !isNaN(day) && !isNaN(year)) return new Date(year, month, day).getTime();
        }
        const d = new Date(val).getTime();
        return isNaN(d) ? 0 : d;
    };

    const pendingStatuses = ["Approved", "Final Approved", "Finally Approved", "Completed"];
    const filtered = useMemo(() => orders.filter(order => {
        if (showPendingOnly && (pendingStatuses.includes(order.status) || (order.status || "").startsWith("Rejected"))) return false;
        const text = `${order.order_number} ${order.supplier} ${order.company || ""} ${order.reference || ""} ${itemText(order)}`.toLowerCase();
        return text.includes(search.toLowerCase());
    }).sort((a, b) => {
        const values = {
            sno: [Number(a.id || 0), Number(b.id || 0)],
            supplier: [a.supplier, b.supplier], item: [itemText(a), itemText(b)], order_number: [a.order_number, b.order_number],
            company: [a.company || "", b.company || ""],
            date: [parseStoreDate(a.po_date || a.created_at), parseStoreDate(b.po_date || b.created_at)],
            quantity: [quantityFor(a), quantityFor(b)], received_quantity: [Number(a.received_quantity || 0), Number(b.received_quantity || 0)],
            amount: [Number(a.grand_total || 0), Number(b.grand_total || 0)], status: [a.status, b.status],
            activity: [parseStoreDate(a.created_at), parseStoreDate(b.created_at)],
        };
        const pair = values[sort.key];
        if (!pair) return Number(b.id || 0) - Number(a.id || 0);
        const [left, right] = pair;
        const result = typeof left === "number" ? left - right : String(left || "").localeCompare(String(right || ""));
        if (result !== 0) return sort.direction === "asc" ? result : -result;
        return Number(b.id || 0) - Number(a.id || 0);
    }), [orders, search, sort, showPendingOnly]);
    const totals = useMemo(() => ({ count: orders.length, quantity: orders.reduce((sum, order) => sum + quantityFor(order), 0), value: orders.reduce((sum, order) => sum + Number(order.grand_total || 0), 0), pending: orders.filter(order => !["Approved", "Final Approved", "Finally Approved", "Completed"].includes(order.status) && !(order.status || "").startsWith("Rejected")).length }), [orders]);
    const toggleSort = key => setSort(current => current.key === key ? { key, direction: current.direction === "asc" ? "desc" : "asc" } : { key, direction: "asc" });
    const toggleSelected = id => setSelectedIds(current => { const next = new Set(current); next.has(id) ? next.delete(id) : next.add(id); return next; });
    const toggleAll = checked => setSelectedIds(checked ? new Set(filtered.map(order => order.id)) : new Set());
    const allSelected = filtered.length > 0 && filtered.every(order => selectedIds.has(order.id));
    const startResize = (event, column) => {
        event.preventDefault();
        const initialX = event.clientX; const initialWidth = widths[column.key];
        const onMove = moveEvent => setWidths(current => ({ ...current, [column.key]: Math.max(column.min, initialWidth + moveEvent.clientX - initialX) }));
        const onUp = () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
        window.addEventListener("mousemove", onMove); window.addEventListener("mouseup", onUp);
    };
    // Step 1: Select Company
    if (screen === "create" && !selectedCompany) {
        return (
            <main className="mx-auto max-w-4xl p-5 sm:p-8">
                <section className="rounded-2xl border bg-white p-6 shadow-card sm:p-8">
                    <div className="flex items-center gap-2">
                        <span className="rounded-full bg-cyan-100 px-3 py-1 text-xs font-bold text-cyan-800">
                            Step 1 of 2
                        </span>
                        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">Create PO</p>
                    </div>
                    <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold text-slate-950">Select Company</h1>
                    <p className="mt-2 text-sm text-muted-foreground">
                        Choose the company on whose behalf this Purchase Order is being issued.
                    </p>

                    <div className="mt-8 grid gap-5 sm:grid-cols-2">
                        {/* Option 1: Re-Bar Couplers */}
                        <button
                            type="button"
                            onClick={() => setSelectedCompany("RE-Bar Couplers India Private Limited")}
                            className="group relative flex flex-col justify-between rounded-2xl border-2 border-slate-200 bg-white p-6 text-left transition-all hover:border-red-600 hover:shadow-lg hover:bg-red-50/20 active:scale-[0.99]"
                        >
                            <div>
                                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                                    <img
                                        src={jbEngineeringLogo}
                                        alt="Re-Bar Couplers Logo"
                                        className="h-12 w-auto object-contain rounded border border-slate-200 p-0.5 bg-white"
                                    />
                                    <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                                        Re-Bar
                                    </span>
                                </div>
                                <h2 className="mt-4 text-base font-extrabold text-slate-950 group-hover:text-red-700 transition-colors">
                                    Re-Bar Couplers India Private Limited
                                </h2>
                            </div>
                            <div className="mt-5 flex items-center gap-2 text-xs font-bold text-red-600">
                                <span>Select Re-Bar Couplers</span>
                                <span className="transition-transform group-hover:translate-x-1">→</span>
                            </div>
                        </button>

                        {/* Option 2: JBEC Construction */}
                        <button
                            type="button"
                            onClick={() => setSelectedCompany("JBEC Construction India Private Limited")}
                            className="group relative flex flex-col justify-between rounded-2xl border-2 border-slate-200 bg-white p-6 text-left transition-all hover:border-green-700 hover:shadow-lg hover:bg-green-50/20 active:scale-[0.99]"
                        >
                            <div>
                                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                                    <img
                                        src={jbEngineeringLogo}
                                        alt="JBEC Engineering Logo"
                                        className="h-12 w-auto object-contain rounded border border-slate-200 p-0.5 bg-white"
                                    />
                                    <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-[11px] font-bold text-green-800">
                                        JBEC
                                    </span>
                                </div>
                                <h2 className="mt-4 text-base font-extrabold text-slate-950 group-hover:text-green-800 transition-colors">
                                    JBEC Construction India Private Limited
                                </h2>
                            </div>
                            <div className="mt-5 flex items-center gap-2 text-xs font-bold text-green-700">
                                <span>Select JBEC Construction</span>
                                <span className="transition-transform group-hover:translate-x-1">→</span>
                            </div>
                        </button>
                    </div>

                    <div className="mt-8 pt-4 border-t border-slate-100">
                        <Button type="button" variant="outline" onClick={() => { setScreen("list"); setSelectedCompany(null); }}>
                            Cancel
                        </Button>
                    </div>
                </section>
            </main>
        );
    }

    // Step 2: Select PO Type
    if (screen === "create" && !createType) {
        return (
            <main className="mx-auto max-w-3xl p-5 sm:p-8">
                <section className="rounded-2xl border bg-white p-6 shadow-card sm:p-8">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <span className="rounded-full bg-cyan-100 px-3 py-1 text-xs font-bold text-cyan-800">
                                Step 2 of 2
                            </span>
                            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-700">Create PO</p>
                        </div>
                        <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-md">
                            Company: <span className="text-cyan-700">{selectedCompany}</span>
                        </span>
                    </div>
                    <h1 className="mt-3 text-2xl font-extrabold text-slate-950">Select Purchase Order Type</h1>
                    <p className="mt-2 text-sm text-muted-foreground">Choose the flow that fits this vendor before filling the Purchase Order.</p>
                    <div className="mt-6 grid gap-4 sm:grid-cols-2">
                        <button type="button" onClick={() => setCreateType("Regular Vendor PO")} className="rounded-xl border-2 border-slate-200 p-5 text-left transition hover:border-cyan-600 hover:bg-cyan-50">
                            <h2 className="font-bold text-slate-950">Approved Vendor</h2>
                            <p className="mt-2 text-sm text-muted-foreground">Complete vendor details, GST, delivery address and standard terms.</p>
                        </button>
                        <button type="button" onClick={() => setCreateType("One Time Vendor PO")} className="rounded-xl border-2 border-slate-200 p-5 text-left transition hover:border-cyan-600 hover:bg-cyan-50">
                            <h2 className="font-bold text-slate-950">One Time PO</h2>
                            <p className="mt-2 text-sm text-muted-foreground">A clean, quick form with only the essential purchase details.</p>
                        </button>
                    </div>
                    <div className="mt-6 flex items-center gap-3">
                        <Button type="button" variant="outline" onClick={() => setSelectedCompany(null)}>
                            ← Back to Company Selection
                        </Button>
                        <Button type="button" variant="ghost" onClick={() => { setScreen("list"); setSelectedCompany(null); setCreateType(null); }}>
                            Cancel
                        </Button>
                    </div>
                </section>
            </main>
        );
    }

    if (screen === "create" || screen === "edit") return <PurchaseOrderForm orders={orders} admin={admin || (editingOrder && ["Rejected by Approved By", "Rejected by Final Approved By", "Rejected"].includes(editingOrder.status) && (Number(editingOrder.created_by_user_id) === Number(currentUser?.id) || (editingOrder.created_by_user_id == null && Boolean(currentUser?.name && editingOrder.created_by) && (editingOrder.created_by || "").toLowerCase() === (currentUser?.name || "").toLowerCase())))} editingOrder={editingOrder} initialCompany={selectedCompany || editingOrder?.company} initialPoType={createType} initialItem={reorderItem} backLabel={reorderItem ? "Back to Inventory" : "PO List"} onBack={() => { setScreen("list"); setEditingOrder(null); setCreateType(null); setSelectedCompany(null); if (reorderItem) { setReorderItem(null); navigate("/store-purchase/items"); } else { setReorderItem(null); } }} />;
    return <main className="min-h-[calc(100vh-4rem)] w-full bg-white px-4 py-7 sm:px-6 lg:px-8"><div className="w-full"><div className="relative text-center"><h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">Purchase Orders</h1><p className="mt-2 text-sm text-muted-foreground">Create vendor POs, track ordered quantities and view purchase details.</p><div className="mt-6 flex flex-wrap justify-end gap-2">
    {currentUser?.is_super_admin && (
        <Button
            variant="outline"
            onClick={() => setPoSequenceModalOpen(true)}
            className="border-amber-300 bg-amber-50/80 text-amber-900 hover:bg-amber-100 font-semibold shadow-2xs"
            title="Setup starting sequence number for RE-Bar and JBEC"
        >
            <Hash className="mr-1.5 h-4 w-4 text-amber-700" />
            PO Number Setup
        </Button>
    )}
    <Button variant="outline" onClick={() => navigate("/store-purchase/approvals")}>
        <ClipboardCheck className="mr-2 h-4 w-4" />PO Approvals
    </Button>
    <Button
        variant="outline"
        onClick={() => setShortClosedModalOpen(true)}
        className="border-rose-200 bg-rose-50/70 text-rose-800 hover:bg-rose-100 font-semibold shadow-2xs"
    >
        <Ban className="mr-1.5 h-4 w-4 text-rose-600" />
        Short Closed
        {shortClosedOrders.length > 0 && (
            <span className="ml-1.5 rounded-full bg-rose-200 px-1.5 py-0.5 text-[10.5px] font-bold text-rose-900">
                {shortClosedOrders.length}
            </span>
        )}
    </Button>
    {admin && (
        <Button onClick={() => { setSelectedCompany(null); setCreateType(null); setScreen("create"); }} className="bg-gradient-primary shadow-elegant hover:opacity-90">
            <Plus className="mr-2 h-4 w-4" />Create PO
        </Button>
    )}
</div></div>
        <div className="mt-6 grid gap-4 sm:grid-cols-3"><StatCard label="Total Purchase Orders" value={formatNumber(totals.count)} icon={FileText} color="bg-primary/10 text-primary" /><StatCard label="Total Purchase Value" value={`₹${formatNumber(totals.value)}`} icon={Truck} color="bg-success/15 text-success" /><StatCard label="Approval Pending PO" value={formatNumber(totals.pending)} icon={Clock3} color="bg-warning/15 text-warning" onClick={() => navigate("/store-purchase/approvals")} /></div>
        {myPendingApprovals.length > 0 && (
            <div className="mt-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/90 p-4 shadow-sm">
                <div className="flex items-center gap-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-200 text-amber-900 shadow-sm">
                        <BellRing className="h-5 w-5 animate-bounce" />
                    </div>
                    <div>
                        <p className="font-bold text-amber-950 text-sm">
                            {myPendingApprovals.length} Purchase Order{myPendingApprovals.length > 1 ? "s" : ""} Waiting For Your Approval
                        </p>
                        <p className="text-xs text-amber-800">
                            Action required: Review and take action on the pending PO(s) assigned to you.
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <Button
                        size="sm"
                        className="bg-amber-600 hover:bg-amber-700 text-white font-semibold shadow-sm"
                        onClick={() => setApprovalPopupOpen(true)}
                    >
                        View Alert
                    </Button>
                    <Button
                        size="sm"
                        variant="outline"
                        className="border-amber-400 bg-white hover:bg-amber-100 text-amber-950 font-semibold"
                        onClick={() => navigate("/store-purchase/purchase", { state: { filterPending: true } })}
                    >
                        <ClipboardCheck className="mr-1.5 h-3.5 w-3.5" />
                        PO Approvals ({myPendingApprovals.length})
                    </Button>
                </div>
            </div>
        )}
        {rejectedMyOrders.length > 0 && (
            <div className="mt-4 space-y-3">
                {rejectedMyOrders.map(ro => {
                    const lastRejection = (ro.approval_history || []).slice().reverse().find(a => a.action === "Rejected");
                    const reason = lastRejection?.rejection_reason || "No rejection reason provided.";
                    return (
                        <div key={ro.id} className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50/95 p-4 shadow-sm">
                            <div className="flex items-start sm:items-center gap-3">
                                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-rose-200 text-rose-900 shadow-sm">
                                    <AlertCircle className="h-5 w-5" />
                                </div>
                                <div>
                                    <p className="font-bold text-rose-950 text-sm">
                                        PO {ro.order_number} was {ro.status}
                                    </p>
                                    <p className="text-xs text-rose-800 mt-0.5">
                                        <b>Rejection Reason:</b> {reason}
                                    </p>
                                    <p className="text-[11px] text-rose-700 mt-0.5">
                                        As Prepared By, you can edit and resubmit this PO, or delete it.
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                                <Button
                                    size="sm"
                                    className="bg-rose-600 hover:bg-rose-700 text-white font-semibold shadow-sm"
                                    onClick={() => { setEditingOrder(ro); setScreen("edit"); }}
                                >
                                    <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit &amp; Resubmit
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    className="border-rose-300 bg-white hover:bg-rose-100 text-rose-900 font-semibold"
                                    onClick={() => {
                                        if (window.confirm(`Delete rejected Purchase Order ${ro.order_number}?`)) {
                                            deleteOrder.mutate(ro.id);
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
        <section className="mt-5 rounded-xl border bg-white p-4 shadow-card"><div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by vendor, PO number, item or reference..." className="h-10 w-full rounded-lg border bg-slate-50 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/20" /></div></section>
        {selectedIds.size > 0 && <div className="mt-5 flex items-center justify-between rounded-lg border border-primary/20 bg-primary/5 px-4 py-2.5 text-sm"><span className="font-medium">{selectedIds.size} purchase order{selectedIds.size === 1 ? "" : "s"} selected</span><Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>Clear selection</Button></div>}
        <section className="mt-5 overflow-hidden rounded-xl border bg-white shadow-card"><div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-14rem)]"><table className="store-purchase-orders-table w-full table-fixed text-sm" style={{ minWidth: columns.reduce((sum, column) => sum + widths[column.key], 0) }}><colgroup>{columns.map(column => <col key={column.key} style={{ width: widths[column.key] }} />)}</colgroup><thead className="sticky top-0 z-20 bg-slate-50 shadow-[0_1px_0_0_hsl(var(--border))]"><tr>{columns.map(column => column.key === "select" ? <th key={column.key} className="sticky top-0 z-20 border-r border-border bg-slate-50 px-3 py-3 text-center"><Checkbox checked={allSelected} onCheckedChange={toggleAll} aria-label="Select all purchase orders" /></th> : column.key === "actions" ? <th key={column.key} className="sticky top-0 z-20 border-r border-border bg-slate-50 px-3 py-3 text-center text-xs font-bold uppercase tracking-wider">Actions</th> : <SortHeader key={column.key} column={column} sort={sort} onSort={toggleSort} width={widths[column.key]} onResizeStart={startResize} />)}</tr></thead><tbody>{filtered.length ? filtered.map((order, index) => { const items = order.items || []; const quantity = quantityFor(order); const activity = latestActivity(order); const awaiting = pendingApproversFor(order); const flow = approvalFlowFor(order); const rejected = ["Rejected by Approved By", "Rejected by Final Approved By", "Rejected"].includes(order.status); const isPreparedBy = Number(order.created_by_user_id) === Number(currentUser?.id) || (order.created_by_user_id == null && Boolean(currentUser?.name && order.created_by) && (order.created_by || "").toLowerCase() === (currentUser?.name || "").toLowerCase()) || admin; const isBothApproved = ["Finally Approved", "Approved", "Final Approved", "Completed"].includes(order.status) || Boolean(order.short_closed || order.status === "Short Closed"); const isShortClosed = Boolean(order.short_closed || order.status === "Short Closed"); const canEditOrder = !isBothApproved && !isShortClosed && ((rejected && isPreparedBy) || (isPreparedBy && order.status === "Pending Approval") || admin); return <tr key={order.id} className="border-t transition-colors hover:bg-slate-50"><td className="px-3 py-4 text-center"><Checkbox checked={selectedIds.has(order.id)} onCheckedChange={() => toggleSelected(order.id)} aria-label={`Select ${order.order_number}`} /></td><td className="px-3 py-4 text-center text-muted-foreground">{index + 1}</td><td className="px-2 py-4 text-center">{((order.company || "").toLowerCase().includes("jbec")) ? <span className="inline-block rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10.5px] px-2 py-0.5 whitespace-nowrap">JBEC</span> : <span className="inline-block rounded-full bg-rose-100 text-rose-800 font-bold text-[10.5px] px-2 py-0.5 whitespace-nowrap">Re-Bar</span>}</td><td className="px-3 py-4 cursor-pointer hover:bg-slate-100/70 transition-colors" title={`Click to view PO ${order.order_number}`} onClick={() => setViewOrder(order)}><p className="truncate font-semibold text-primary hover:underline" title={order.supplier}>{order.supplier}</p><p className="mt-1 truncate text-xs text-muted-foreground" title={order.vendor_gst || "GST not added"}>{order.vendor_gst || "GST not added"}</p></td><td className="px-3 py-4 cursor-pointer hover:bg-slate-100/70 transition-colors" title={`Click to view PO ${order.order_number}`} onClick={() => setViewOrder(order)}><p className="truncate font-medium hover:text-primary hover:underline" title={itemText(order)}>{items.length ? itemText(order) : "—"}</p><p className="mt-1 text-xs text-muted-foreground">{items.length} item{items.length === 1 ? "" : "s"}</p></td><td className="truncate px-3 py-4 font-semibold text-primary cursor-pointer hover:underline hover:bg-slate-100/70 transition-colors" title={`Click to view PO ${order.order_number}`} onClick={() => setViewOrder(order)}>{order.order_number}</td><td className="px-3 py-4 whitespace-nowrap">{formatDate(order.po_date || order.created_at)}</td><td className="px-3 py-4 text-right font-medium">{formatNumber(quantity)}</td><td className="px-3 py-4 text-right font-medium">{formatNumber(order.received_quantity)}</td><td className="px-3 py-4 text-right font-semibold">₹{formatNumber(order.grand_total)}</td><td className="px-3 py-4 text-center"><span className={`inline-block max-w-full truncate rounded-full px-2.5 py-1 text-[11px] font-bold ${ isShortClosed ? "bg-amber-100 text-amber-800" : ["Finally Approved","Approved","Final Approved","Completed"].includes(order.status) ? "bg-green-50 text-green-700" : (order.status||"").startsWith("Rejected") ? "bg-red-50 text-red-700" : "bg-blue-50 text-blue-700" }`}>{isShortClosed ? "Short Closed" : ["Finally Approved", "Final Approved"].includes(order.status) ? "Approval" : order.status}</span>{isShortClosed && order.short_closed_reason && <p className="mt-1 truncate text-[10px] text-amber-700 cursor-help" title={`Reason: ${order.short_closed_reason}`}>Reason: {order.short_closed_reason}</p>}<div className="mt-1.5 space-y-0.5 text-[10px]"><div className="flex flex-wrap items-center justify-center gap-1">{flow.firstName && <span className="truncate font-medium text-slate-700 max-w-[130px] cursor-help" title={flow.firstName}>{formatShortName(flow.firstName)}</span>}<span className={`rounded px-1 font-bold ${flow.s1Status === "Approved" ? "bg-green-50 text-green-600" : flow.s1Status === "Rejected" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-600"}`}>{flow.s1Status}</span></div><div className="flex flex-wrap items-center justify-center gap-1">{flow.secondName && <span className="truncate font-medium text-slate-700 max-w-[130px] cursor-help" title={flow.secondName}>{formatShortName(flow.secondName)}</span>}<span className={`rounded px-1 font-bold ${flow.s2Status === "Approved" ? "bg-green-50 text-green-600" : flow.s2Status === "Rejected" ? "bg-red-50 text-red-600" : flow.s2Status === "Cancelled" ? "bg-slate-100 text-slate-400" : flow.s2Status === "Waiting" ? "bg-slate-50 text-slate-400" : "bg-amber-50 text-amber-600"}`}>{flow.s2Status}</span></div>{(quantity > 0 && Number(order.received_quantity || 0) >= quantity) && <div className="mt-1.5 flex items-center justify-center"><span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">Fully Received</span></div>}</div></td><td className="px-3 py-4"><p className="truncate text-xs font-semibold text-foreground cursor-help" title={activity.performed_by || "Not recorded"}>{activity.performed_by ? formatShortName(activity.performed_by) : "Not recorded"}</p><p className="mt-1 truncate text-xs font-medium">{activity.action}</p><p className="mt-1 truncate text-xs text-muted-foreground">{formatDate(activity.created_at)}</p></td><td className="px-3 py-4 text-center"><div className="flex items-center justify-center gap-1.5"><Button type="button" variant="ghost" size="icon" title="View full PO" onClick={() => setViewOrder(order)}><Eye className="h-4 w-4 text-slate-700 hover:text-primary" /></Button><Button type="button" variant="ghost" size="icon" title={isBothApproved ? "Editing disabled (Finally Approved)" : canEditOrder ? (rejected ? "Edit and resubmit rejected PO" : "Edit PO") : "Editing not permitted"} disabled={!canEditOrder} className={canEditOrder ? "text-blue-600 hover:text-blue-800" : "opacity-30 cursor-not-allowed text-slate-400"} onClick={() => { if (canEditOrder) { setEditingOrder(order); setScreen("edit"); } }}><Pencil className="h-4 w-4" /></Button><Button type="button" variant="ghost" size="icon" title={isBothApproved ? "Print / Save PDF" : "Print disabled (Approval pending)"} disabled={!isBothApproved} className={isBothApproved ? "text-slate-700 hover:text-primary" : "opacity-30 cursor-not-allowed text-slate-400"} onClick={() => { if (isBothApproved) printPurchaseOrder(order, itemMasterList); }}><Printer className="h-4 w-4" /></Button>{admin && !isShortClosed && order.status !== "Completed" && !rejected && <Button type="button" variant="ghost" size="icon" title="Short Close PO" className="text-amber-600 hover:text-amber-800 hover:bg-amber-50" onClick={() => { setShortCloseTarget(order); setShortCloseReason(""); }}><Ban className="h-4 w-4" /></Button>}{!isShortClosed && <Button type="button" variant="ghost" size="icon" title="Delete PO" className="text-destructive hover:text-destructive" disabled={deleteOrder.isPending} onClick={() => { if (window.confirm(`Move Purchase Order ${order.order_number} to Recently Deleted? It will be kept for 24 hours.`)) deleteOrder.mutate(order.id); }}><Trash2 className="h-4 w-4" /></Button>}</div></td></tr>; }) : <tr><td colSpan={columns.length} className="px-4 py-14 text-center text-sm text-muted-foreground">{search ? "No Purchase Order matched your search." : "No Purchase Orders yet. Use Create PO to create the first vendor purchase order."}</td></tr>}</tbody></table></div><p className="border-t bg-slate-50 px-4 py-2.5 text-xs text-muted-foreground">Click a header to sort. Drag the right edge of a column to change its width.</p></section><Dialog open={!!viewOrder} onOpenChange={open => !open && setViewOrder(null)}>
            <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto bg-slate-100 p-4 sm:p-6">
                <DialogHeader className="mb-2">
                    <DialogTitle className="flex items-center justify-between pr-6">
                        <span>Purchase Order {viewOrder?.order_number}</span>
                        {["Approved", "Final Approved", "Finally Approved", "Completed"].includes(viewOrder?.status) ? (
                            <Button size="sm" variant="outline" onClick={() => printPurchaseOrder(viewOrder, itemMasterList)}>
                                <Printer className="mr-1.5 h-3.5 w-3.5" /> Print / Save PDF
                            </Button>
                        ) : (
                            <span className="text-xs font-normal text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                                Print disabled (Approval pending)
                            </span>
                        )}
                    </DialogTitle>
                </DialogHeader>
                {viewOrder && (
                    <div className="space-y-6 text-slate-900">
                        {(() => {
                            const isRejected = (viewOrder.status || "").startsWith("Rejected");
                            if (!isRejected) return null;
                            const lastRej = (viewOrder.approval_history || []).slice().reverse().find(a => a.action === "Rejected");
                            const reason = lastRej?.rejection_reason || "No rejection reason provided.";
                            const rejectedBy = lastRej?.approver_name;
                            const role = (viewOrder.status || "").includes("Final") ? "Final Approved By" : "Approved By";
                            return (
                                <div className="rounded-xl border-2 border-rose-300 bg-rose-50/95 p-4 shadow-sm">
                                    <div className="flex items-start gap-3">
                                        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-rose-100 text-rose-700">
                                            <AlertCircle className="h-5 w-5" />
                                        </div>
                                        <div className="flex-1">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="rounded-full bg-rose-200 px-2.5 py-0.5 text-xs font-bold text-rose-800">
                                                    {viewOrder.status}
                                                </span>
                                                {lastRej?.action_at && (
                                                    <span className="text-xs text-rose-700 font-medium">
                                                        Actioned: {formatDate(lastRej.action_at)}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="mt-2 text-sm font-bold text-rose-950">
                                                Rejected by: <span className="text-rose-700">{role}</span>{rejectedBy ? ` (${rejectedBy})` : ""}
                                            </p>
                                            <div className="mt-2 rounded-lg border border-rose-200 bg-white p-3 shadow-inner">
                                                <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">Rejection Reason:</p>
                                                <p className="mt-1 text-sm font-semibold text-slate-900 leading-relaxed whitespace-pre-line">
                                                    {reason}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            );
                        })()}
                        {(viewOrder.short_closed || viewOrder.status === "Short Closed") && (
                            <div className="rounded-xl border-2 border-amber-300 bg-amber-50 p-4 shadow-sm">
                                <div className="flex items-start gap-3">
                                    <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700">
                                        <Ban className="h-5 w-5" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-bold text-amber-900">
                                            This Purchase Order is Short Closed
                                        </p>
                                        <p className="mt-1 text-xs text-amber-800">
                                            Short Closed By: <span className="font-semibold">{viewOrder.short_closed_by || "Admin"}</span>
                                            {viewOrder.short_closed_at ? ` · ${formatDate(viewOrder.short_closed_at)}` : ""}
                                        </p>
                                        {viewOrder.short_closed_reason && (
                                            <div className="mt-2 rounded-lg border border-amber-200 bg-white px-3 py-2">
                                                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Short Close Reason:</p>
                                                <p className="mt-0.5 text-sm font-semibold text-slate-900 whitespace-pre-line">{viewOrder.short_closed_reason}</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                        <PurchaseOrderSheet order={viewOrder} itemMasterList={itemMasterList} />

                        <POQuantitySummary order={viewOrder} />

                        <ReceivedMaterialsSection order={viewOrder} />

                        <ActivityLog order={viewOrder} />
                        {viewOrder.status?.startsWith("Rejected by") && (Number(viewOrder.created_by_user_id) === Number(currentUser?.id) || (viewOrder.created_by_user_id == null && (viewOrder.created_by || "").toLowerCase() === (currentUser?.name || "").toLowerCase())) && <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => { setEditingOrder(viewOrder); setViewOrder(null); setScreen("edit"); }}><Pencil className="mr-2 h-4 w-4" />Edit and Resubmit</Button><Button variant="destructive" disabled={deleteOrder.isPending} onClick={() => { if (window.confirm(`Delete rejected Purchase Order ${viewOrder.order_number}?`)) { deleteOrder.mutate(viewOrder.id); setViewOrder(null); } }}><Trash2 className="mr-2 h-4 w-4" />Delete</Button></div>}
                    </div>
                )}
            </DialogContent>
        </Dialog>
        <Dialog open={!!shortCloseTarget} onOpenChange={open => { if (!open) { setShortCloseTarget(null); setShortCloseReason(""); } }}>
            <DialogContent className="sm:max-w-md bg-white p-6">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-lg font-bold text-slate-900">
                        <Ban className="h-5 w-5 text-amber-600" />
                        Short Close Purchase Order
                    </DialogTitle>
                </DialogHeader>
                {shortCloseTarget && (
                    <div className="space-y-4 pt-2">
                        <div className="rounded-lg border bg-slate-50 p-3 text-xs space-y-1">
                            <p><span className="text-muted-foreground">PO Number:</span> <strong className="text-slate-900">{shortCloseTarget.order_number}</strong></p>
                            <p><span className="text-muted-foreground">Vendor:</span> <strong className="text-slate-900">{shortCloseTarget.supplier}</strong></p>
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-sm font-semibold text-slate-800">
                                Reason for Short Close <span className="text-destructive">*</span>
                            </label>
                            <textarea
                                rows={3}
                                autoFocus
                                value={shortCloseReason}
                                onChange={e => setShortCloseReason(e.target.value)}
                                placeholder="Enter reason why this PO is being short closed..."
                                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
                            />
                            <p className="text-[11px] text-muted-foreground">
                                Both approvers who approved this PO will be notified with this reason.
                            </p>
                        </div>
                        <div className="flex justify-end gap-2 pt-2">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => { setShortCloseTarget(null); setShortCloseReason(""); }}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="button"
                                className="bg-amber-600 hover:bg-amber-700 text-white"
                                disabled={!shortCloseReason.trim() || shortCloseOrder.isPending}
                                onClick={() => {
                                    if (!shortCloseReason.trim()) {
                                        toast.error("Please enter a reason for short close.");
                                        return;
                                    }
                                    shortCloseOrder.mutate({ id: shortCloseTarget.id, reason: shortCloseReason.trim() });
                                }}
                            >
                                {shortCloseOrder.isPending ? "Short Closing..." : "Confirm Short Close"}
                            </Button>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
        <Dialog open={approvalPopupOpen} onOpenChange={setApprovalPopupOpen}>
            <DialogContent className="sm:max-w-xl max-h-[85vh] overflow-y-auto border-amber-300 bg-white p-6 shadow-2xl">
                <DialogHeader className="space-y-2">
                    <div className="flex items-center gap-3">
                        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-amber-100 text-amber-700 shadow-sm">
                            <BellRing className="h-6 w-6" />
                        </div>
                        <div>
                            <DialogTitle className="text-xl font-bold text-slate-900">
                                Pending PO Approval Required
                            </DialogTitle>
                            <DialogDescription className="text-sm text-slate-600">
                                You have <span className="font-bold text-amber-700">{myPendingApprovals.length}</span> Purchase Order{myPendingApprovals.length > 1 ? "s" : ""} waiting for your approval.
                            </DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                <div className="mt-4 max-h-72 space-y-3 overflow-y-auto pr-1">
                    {myPendingApprovals.map(order => {
                        const isJbec = (order.company || "").toLowerCase().includes("jbec");
                        return (
                        <div key={order.id} className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 transition-all hover:border-amber-300">
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-extrabold text-primary text-base">
                                            {order.order_number}
                                        </span>
                                        <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold ${isJbec ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                                            {isJbec ? "JBEC PO" : "Re-Bar PO"}
                                        </span>
                                        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                                            {order.status}
                                        </span>
                                    </div>
                                    <p className="mt-1 text-sm font-semibold text-slate-800 truncate">
                                        Vendor: {order.supplier}
                                    </p>
                                    <p className="text-xs text-muted-foreground mt-0.5">
                                        Requested by: <span className="font-medium text-slate-700">{order.created_by || "—"}</span> · Date: {formatDate(order.po_date || order.created_at)}
                                    </p>
                                    {order.items && order.items.length > 0 && (
                                        <p className="text-xs text-slate-600 mt-1 truncate">
                                            Item: {order.items.map(i => i.item_description).join(", ")}
                                        </p>
                                    )}
                                </div>
                                <div className="text-right shrink-0">
                                    <p className="text-[11px] text-muted-foreground uppercase font-semibold">Grand Total</p>
                                    <p className="text-base font-extrabold text-slate-900 mt-0.5">
                                        ₹{Number(order.grand_total || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                                    </p>
                                    <Button
                                        size="sm"
                                        className="mt-2 text-xs bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                                        onClick={() => {
                                            setApprovalPopupOpen(false);
                                            navigate("/store-purchase/approvals", { state: { poId: order.id, order } });
                                        }}
                                    >
                                        Review &amp; Approve
                                    </Button>
                                </div>
                            </div>
                        </div>
                        );
                    })}
                </div>

                <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-between items-center gap-3 border-t pt-4">
                    <Button
                        variant="outline"
                        className="w-full sm:w-auto text-slate-600"
                        onClick={() => {
                            setApprovalPopupOpen(false);
                            setDismissedThisSession(true);
                        }}
                    >
                        Remind Me Later
                    </Button>
                    <Button
                        className="w-full sm:w-auto bg-gradient-primary text-white font-bold shadow-md hover:opacity-95"
                        onClick={() => {
                            setApprovalPopupOpen(false);
                            navigate("/store-purchase/approvals");
                        }}
                    >
                        <ClipboardCheck className="mr-2 h-4 w-4" />
                        Go to PO Approvals ({myPendingApprovals.length})
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
        <Dialog open={!!realtimePopup} onOpenChange={(open) => !open && handleDismissPopup()}>
            <DialogContent className="sm:max-w-lg border-2 bg-white p-6 shadow-2xl">
                <DialogHeader className="space-y-3">
                    <div className="flex items-center gap-3">
                        <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${
                            realtimePopup?.title?.includes("Rejected") ? "bg-rose-100 text-rose-700" :
                            realtimePopup?.title?.includes("Approved") ? "bg-emerald-100 text-emerald-700" :
                            realtimePopup?.title?.includes("Stock Alert") ? "bg-orange-100 text-orange-700" : "bg-amber-100 text-amber-700"
                        }`}>
                            {realtimePopup?.title?.includes("Rejected") ? <AlertCircle className="h-6 w-6" /> :
                             realtimePopup?.title?.includes("Approved") ? <CheckCircle2 className="h-6 w-6" /> :
                             realtimePopup?.title?.includes("Stock Alert") ? <AlertTriangle className="h-6 w-6" /> : <BellRing className="h-6 w-6" />}
                        </div>
                        <div>
                            <DialogTitle className="text-lg font-bold text-slate-900">
                                {realtimePopup?.title}
                            </DialogTitle>
                            <DialogDescription className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2 flex-wrap">
                                <span>
                                    {realtimePopup?.title?.includes("Stock Alert")
                                        ? "Inventory Low Stock / Out of Stock Alert"
                                        : "Purchase Order Workflow Notification"}
                                </span>
                                {(() => {
                                    if (realtimePopup?.title?.includes("Stock Alert")) return null;
                                    const target = realtimePopup?.order_id ? orders.find(o => o.id === realtimePopup.order_id) : null;
                                    const companyText = target?.company || "";
                                    const isJbec = companyText.toLowerCase().includes("jbec") || (realtimePopup?.title || "").toLowerCase().includes("jbec");
                                    const isRebar = companyText ? !isJbec : (realtimePopup?.title || "").toLowerCase().includes("re-bar");
                                    if (!isJbec && !isRebar) return null;
                                    return (
                                        <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${isJbec ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                                            {isJbec ? "JBEC PO" : "Re-Bar PO"}
                                        </span>
                                    );
                                })()}
                            </DialogDescription>
                        </div>
                    </div>
                </DialogHeader>
                <div className={`my-2 rounded-xl border p-4 ${
                    realtimePopup?.title?.includes("Stock Alert")
                        ? "border-orange-200 bg-orange-50"
                        : "border-slate-200 bg-slate-50"
                }`}>
                    <p className="text-sm font-medium text-slate-800 leading-relaxed">
                        {realtimePopup?.message}
                    </p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                    <Button variant="outline" onClick={() => handleDismissPopup()}>
                        Dismiss
                    </Button>
                    {realtimePopup?.title?.includes("Stock Alert") && (
                        <Button
                            className="bg-orange-600 text-white font-semibold hover:bg-orange-700"
                            onClick={() => { navigate("/store-purchase/items"); handleDismissPopup(); }}
                        >
                            <Package className="mr-1.5 h-4 w-4" />
                            View Inventory
                        </Button>
                    )}
                    {(() => {
                        if (realtimePopup?.title?.includes("Stock Alert")) return null;
                        const target = realtimePopup?.order_id ? orders.find(o => o.id === realtimePopup.order_id) : null;
                        const isPreparedBy = target && (
                            Number(target.created_by_user_id) === Number(currentUser?.id) ||
                            (Boolean(currentUser?.name && target.created_by) &&
                             (target.created_by || "").toLowerCase() === (currentUser?.name || "").toLowerCase()) ||
                            admin
                        );
                        const isRejected = realtimePopup?.title?.includes("Rejected");

                        if (target && isRejected && isPreparedBy) {
                            return (
                                <>
                                    <Button
                                        variant="outline"
                                        className="text-destructive hover:bg-destructive/10"
                                        disabled={deleteOrder.isPending}
                                        onClick={() => {
                                            if (window.confirm(`Delete rejected Purchase Order ${target.order_number}?`)) {
                                                deleteOrder.mutate(target.id);
                                                handleDismissPopup();
                                            }
                                        }}
                                    >
                                        <Trash2 className="mr-1.5 h-4 w-4" />
                                        Delete
                                    </Button>
                                    <Button
                                        className="bg-primary text-white font-semibold"
                                        onClick={() => {
                                            setEditingOrder(target);
                                            setScreen("edit");
                                            handleDismissPopup();
                                        }}
                                    >
                                        <Pencil className="mr-1.5 h-4 w-4" />
                                        Edit & Resubmit
                                    </Button>
                                </>
                            );
                        }
                        if (target) {
                            return (
                                <Button
                                    className="bg-primary text-white font-semibold"
                                    onClick={() => {
                                        setViewOrder(target);
                                        handleDismissPopup();
                                    }}
                                >
                                    <Eye className="mr-1.5 h-4 w-4" />
                                    View PO
                                </Button>
                            );
                        }
                        return null;
                    })()}
                </div>
            </DialogContent>
        </Dialog>
        <StorePOSequenceDialog open={poSequenceModalOpen} onOpenChange={setPoSequenceModalOpen} />
        <Dialog open={shortClosedModalOpen} onOpenChange={setShortClosedModalOpen}>
            <DialogContent className="sm:max-w-4xl max-h-[85vh] overflow-y-auto bg-white">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-rose-800">
                        <Ban className="h-5 w-5 text-rose-600" />
                        Short Closed Purchase Orders ({shortClosedOrders.length})
                    </DialogTitle>
                    <DialogDescription>
                        List of purchase orders that have been short closed.
                    </DialogDescription>
                </DialogHeader>
                {shortClosedOrders.length === 0 ? (
                    <div className="py-12 text-center text-sm text-muted-foreground">
                        No short closed purchase orders found.
                    </div>
                ) : (
                    <div className="mt-3 overflow-x-auto rounded-lg border">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-50 text-left border-b">
                                <tr>
                                    <th className="p-3 font-semibold text-slate-700 whitespace-nowrap">Short Closed Date</th>
                                    <th className="p-3 font-semibold text-slate-700">PO #</th>
                                    <th className="p-3 font-semibold text-slate-700 text-center">Company</th>
                                    <th className="p-3 font-semibold text-slate-700">Vendor</th>
                                    <th className="p-3 font-semibold text-slate-700 text-right">Amount</th>
                                    <th className="p-3 font-semibold text-slate-700">Reason</th>
                                    <th className="p-3 font-semibold text-slate-700 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {shortClosedOrders.map(order => {
                                    const isJbec = (order.company || "").toLowerCase().includes("jbec");
                                    return (
                                        <tr key={order.id} className="border-t hover:bg-slate-50/80">
                                            <td className="p-3 text-slate-600 whitespace-nowrap">
                                                {order.short_closed_at ? formatDate(order.short_closed_at) : "—"}
                                            </td>
                                            <td className="p-3 font-bold text-primary whitespace-nowrap">{order.order_number}</td>
                                            <td className="p-3 text-center">
                                                <span className={`inline-block rounded-full px-2 py-0.5 text-[10.5px] font-bold ${isJbec ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                                                    {isJbec ? "JBEC" : "Re-Bar"}
                                                </span>
                                            </td>
                                            <td className="p-3 font-medium text-slate-900">{order.supplier}</td>
                                            <td className="p-3 text-right font-semibold whitespace-nowrap">₹{formatNumber(order.grand_total)}</td>
                                            <td className="p-3 text-xs text-slate-600 max-w-[220px] truncate" title={order.short_closed_reason || "—"}>
                                                {order.short_closed_reason || "—"}
                                            </td>
                                            <td className="p-3 text-right">
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => {
                                                        setShortClosedModalOpen(false);
                                                        setViewOrder(order);
                                                    }}
                                                    className="gap-1"
                                                >
                                                    <Eye className="h-3.5 w-3.5" /> View
                                                </Button>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    </div></main>;
}

function Detail({ label, value, full }) { return <div className={full ? "sm:col-span-2 lg:col-span-3" : ""}><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 whitespace-pre-line font-medium">{value || "—"}</p></div>; }

export function POQuantitySummary({ order }) {
    if (!order) return null;

    const items = order.items || order.line_items || [];
    const receipts = (order.material_receipts || []).filter(r => !r.is_deleted);

    const totalPoQty = items.length > 0
        ? items.reduce((sum, item) => sum + Number(item.quantity || 0), 0)
        : Number(order.quantity || 0);

    const totalReceivedQty = Number(order.received_quantity ?? 0) > 0
        ? Number(order.received_quantity)
        : receipts.reduce((sum, r) => sum + (r.lines || []).reduce((lSum, l) => lSum + Number(l.received_quantity || 0), 0), 0);

    const totalPendingQty = Math.max(0, totalPoQty - totalReceivedQty);
    const percentReceived = totalPoQty > 0 ? Math.min(100, Math.round((totalReceivedQty / totalPoQty) * 100)) : 0;

    const isFullyReceived = totalPoQty > 0 && totalReceivedQty >= totalPoQty;
    const isPartiallyReceived = totalReceivedQty > 0 && totalReceivedQty < totalPoQty;

    const uoms = [...new Set(items.map(i => i.uom).filter(Boolean))];
    const commonUom = uoms.length === 1 ? ` ${uoms[0]}` : "";

    return (
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                    <div className="grid h-8 w-8 place-items-center rounded-lg bg-blue-50 text-blue-700 shadow-sm">
                        <Boxes className="h-4 w-4" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-sm text-slate-900">PO Quantity Summary</h3>
                            <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold border ${
                                isFullyReceived 
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200" 
                                    : isPartiallyReceived 
                                        ? "bg-amber-50 text-amber-700 border-amber-200" 
                                        : "bg-slate-50 text-slate-700 border-slate-200"
                            }`}>
                                <span className={`h-1.5 w-1.5 rounded-full ${isFullyReceived ? "bg-emerald-500" : isPartiallyReceived ? "bg-amber-500 animate-pulse" : "bg-slate-400"}`} />
                                {isFullyReceived ? "Fully Received" : isPartiallyReceived ? "Partially Received" : "Pending Receipt"}
                            </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Order quantity fulfillment tracking against Purchase Order
                        </p>
                    </div>
                </div>

                <div className="text-right">
                    <span className="text-xs font-semibold text-slate-600">
                        {percentReceived}% Fulfilled
                    </span>
                </div>
            </div>

            {/* 3 Main KPI Cards */}
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {/* 1. PO Qty */}
                <div className="rounded-xl border border-blue-200/80 bg-gradient-to-br from-blue-50/80 to-blue-50/30 p-3.5 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700">PO Qty</span>
                        <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800">Total Ordered</span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-1.5">
                        <span className="text-2xl font-extrabold text-blue-950">
                            {totalPoQty.toLocaleString("en-IN")}
                        </span>
                        {commonUom && <span className="text-xs font-bold text-blue-700">{commonUom}</span>}
                    </div>
                    <p className="mt-1 text-[11px] text-blue-600">Total ordered quantity in PO</p>
                </div>

                {/* 2. Materials Received Qty */}
                <div className="rounded-xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 to-emerald-50/30 p-3.5 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Materials Received Qty</span>
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">Delivered</span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-1.5">
                        <span className="text-2xl font-extrabold text-emerald-950">
                            {totalReceivedQty.toLocaleString("en-IN")}
                        </span>
                        {commonUom && <span className="text-xs font-bold text-emerald-700">{commonUom}</span>}
                    </div>
                    <p className="mt-1 text-[11px] text-emerald-600">Verified received quantity in store</p>
                </div>

                {/* 3. Pending Qty */}
                <div className="rounded-xl border border-amber-200/80 bg-gradient-to-br from-amber-50/80 to-amber-50/30 p-3.5 shadow-sm">
                    <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700">Pending Qty</span>
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${totalPendingQty > 0 ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
                            {totalPendingQty > 0 ? "Remaining" : "Nil"}
                        </span>
                    </div>
                    <div className="mt-2 flex items-baseline gap-1.5">
                        <span className={`text-2xl font-extrabold ${totalPendingQty > 0 ? "text-amber-950" : "text-emerald-700"}`}>
                            {totalPendingQty.toLocaleString("en-IN")}
                        </span>
                        {commonUom && <span className="text-xs font-bold text-amber-700">{commonUom}</span>}
                    </div>
                    <p className="mt-1 text-[11px] text-amber-600">
                        {totalPendingQty > 0 ? "Balance quantity remaining to arrive" : "All ordered materials received"}
                    </p>
                </div>
            </div>

            {/* Progress Bar */}
            <div className="mt-3">
                <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                    <span>Delivery Progress</span>
                    <span className="font-semibold text-slate-700">{percentReceived}% completed</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div 
                        className={`h-full transition-all duration-500 ${isFullyReceived ? "bg-emerald-500" : "bg-gradient-to-r from-blue-500 to-emerald-500"}`} 
                        style={{ width: `${percentReceived}%` }} 
                    />
                </div>
            </div>
        </section>
    );
}

export function ReceivedMaterialsSection({ order }) {
    const receipts = order.material_receipts || [];
    const money = (val) => `₹${Number(val || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const PAYMENT_COLORS = {
        "Unpaid": "border-rose-200 bg-rose-50 text-rose-700",
        "Partially Paid": "border-amber-200 bg-amber-50 text-amber-700",
        "Paid": "border-emerald-200 bg-emerald-50 text-emerald-700",
    };

    if (!receipts || receipts.length === 0) {
        return (
            <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <div className="flex items-center gap-2">
                    <PackageCheck className="h-5 w-5 text-cyan-700" />
                    <div>
                        <h3 className="font-semibold text-slate-900">Materials Received</h3>
                        <p className="text-xs text-muted-foreground">Goods received records against this Purchase Order.</p>
                    </div>
                </div>
                <div className="mt-3 rounded-lg border border-dashed border-slate-200 bg-white/70 p-4 text-center text-xs text-muted-foreground">
                    No materials have been received yet against this Purchase Order.
                </div>
            </section>
        );
    }

    return (
        <section className="rounded-xl border border-cyan-200/90 bg-gradient-to-b from-cyan-50/30 to-slate-50/40 p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                    <div className="grid h-8 w-8 place-items-center rounded-lg bg-cyan-600 text-white shadow-sm">
                        <PackageCheck className="h-4 w-4" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-slate-900">Materials Received</h3>
                            <span className="rounded-full bg-cyan-100 px-2 py-0.5 text-xs font-bold text-cyan-800">
                                {receipts.length} {receipts.length === 1 ? "Receipt" : "Receipts"}
                            </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Goods received records and invoice details against this Purchase Order
                        </p>
                    </div>
                </div>
            </div>

            <div className="space-y-4">
                {receipts.map((receipt, idx) => {
                    const totalQty = (receipt.lines || []).reduce((sum, l) => sum + Number(l.received_quantity || 0), 0);
                    const invTotal = Number(receipt.invoice_total || 0);
                    const amtPaid = Number(receipt.amount_paid || 0);
                    const balance = invTotal - amtPaid;

                    return (
                        <div key={receipt.id || idx} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                            {/* Receipt Header Banner */}
                            <div className="flex flex-col gap-3 border-b border-slate-100 pb-3 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex flex-wrap items-center gap-2.5">
                                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-cyan-100 text-xs font-bold text-cyan-800">
                                        {idx + 1}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                        <span className="text-xs font-medium text-slate-500">Invoice:</span>
                                        <span className="rounded bg-slate-900 px-2.5 py-1 text-xs font-bold text-white tracking-wide">
                                            {receipt.invoice_number || "—"}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1 text-xs text-slate-600">
                                        <span className="font-medium text-slate-500">Date:</span>
                                        <span className="font-semibold text-slate-900">{formatDate(receipt.invoice_date) || receipt.invoice_date || "—"}</span>
                                    </div>
                                    {receipt.vendor_code && (
                                        <span className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
                                            Vendor Code: <strong className="text-slate-800">{receipt.vendor_code}</strong>
                                        </span>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
                                        Received
                                    </span>
                                    <span className={`rounded-full border px-3 py-1 text-xs font-bold ${PAYMENT_COLORS[receipt.payment_status] || PAYMENT_COLORS["Unpaid"]}`}>
                                        {receipt.payment_status || "Unpaid"}
                                    </span>
                                    {receipt.bill_file_url && (
                                        <a
                                            href={resolveFileUrl(receipt.bill_file_url)}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-200 bg-cyan-50 px-3 py-1 text-xs font-medium text-cyan-700 transition hover:bg-cyan-100"
                                            title="View / Download Bill"
                                        >
                                            <FileText className="h-3.5 w-3.5" />
                                            <span>View Bill</span>
                                            <ExternalLink className="h-3 w-3" />
                                        </a>
                                    )}
                                </div>
                            </div>

                            {/* Lines Table */}
                            <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                                        <tr>
                                            <th className="px-3 py-2.5 text-center w-14 whitespace-nowrap">S.No.</th>
                                            <th className="px-3 py-2.5">Item Description</th>
                                            <th className="px-3 py-2.5 text-right">Ordered Qty</th>
                                            <th className="px-3 py-2.5 text-right">Received Qty</th>
                                            <th className="px-3 py-2.5 text-center">U/M</th>
                                            <th className="px-3 py-2.5 text-right">Unit Rate</th>
                                            <th className="px-3 py-2.5 text-right">Amount</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {(receipt.lines || []).map((line, lIdx) => (
                                            <tr key={line.id || lIdx} className="hover:bg-slate-50/50">
                                                <td className="px-3 py-2 text-center text-slate-500 font-medium">{line.line_number || lIdx + 1}</td>
                                                <td className="px-3 py-2 font-medium text-slate-900">{line.item_description}</td>
                                                <td className="px-3 py-2 text-right text-slate-600">{Number(line.ordered_quantity || 0).toLocaleString("en-IN")}</td>
                                                <td className="px-3 py-2 text-right font-bold text-emerald-700">{Number(line.received_quantity || 0).toLocaleString("en-IN")}</td>
                                                <td className="px-3 py-2 text-center text-slate-600">{line.uom || "Nos"}</td>
                                                <td className="px-3 py-2 text-right text-slate-700">{money(line.unit_rate)}</td>
                                                <td className="px-3 py-2 text-right font-bold text-slate-900">{money(line.amount)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {/* Receipt Metrics & Totals */}
                            <div className="mt-3 grid grid-cols-2 gap-3 rounded-lg border border-slate-100 bg-slate-50 p-3 sm:grid-cols-3 lg:grid-cols-6 text-xs">
                                <div>
                                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Received Qty</p>
                                    <p className="mt-0.5 font-bold text-slate-900">{totalQty.toLocaleString("en-IN")}</p>
                                </div>
                                <div>
                                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Taxable Value</p>
                                    <p className="mt-0.5 font-semibold text-slate-900">{money(receipt.taxable_amount)}</p>
                                </div>
                                <div>
                                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Freight</p>
                                    <p className="mt-0.5 font-semibold text-slate-900">{money(receipt.freight_charge)}</p>
                                </div>
                                <div>
                                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">GST ({Number(receipt.gst_rate || 0)}%)</p>
                                    <p className="mt-0.5 font-semibold text-slate-900">{money(receipt.gst_amount)}</p>
                                </div>
                                <div>
                                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Invoice Total</p>
                                    <p className="mt-0.5 font-bold text-cyan-800">{money(receipt.invoice_total)}</p>
                                </div>
                                <div>
                                    <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Payment Info</p>
                                    <p className="mt-0.5 font-semibold">
                                        <span className="text-emerald-700">{money(receipt.amount_paid || 0)}</span>
                                        {balance > 0 && <span className="text-rose-600 ml-1">({money(balance)} due)</span>}
                                    </p>
                                </div>
                            </div>

                            {/* Receipt Footer: Remarks & Activity */}
                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-muted-foreground">
                                <div>
                                    {receipt.remarks ? (
                                        <span><strong className="text-slate-700">Remarks:</strong> {receipt.remarks}</span>
                                    ) : (
                                        receipt.reference ? <span><strong className="text-slate-700">Ref:</strong> {receipt.reference}</span> : null
                                    )}
                                </div>
                                <div className="flex items-center gap-3">
                                    {receipt.created_by && (
                                        <span>Received By: <strong className="text-slate-700">{receipt.created_by}</strong></span>
                                    )}
                                    {receipt.created_at && (
                                        <span>{formatDate(receipt.created_at)}</span>
                                    )}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </section>
    );
}

function ActivityLog({ order }) {
    const recorded = order.activities || [];
    // Older POs may have update entries recorded before the audit table was
    // introduced. Always show their original creator alongside later changes.
    const hasCreatedEntry = recorded.some(activity => String(activity.action).toLowerCase() === "created");
    const activities = hasCreatedEntry
        ? recorded
        : [...recorded, { action: "PO Created", details: "Purchase Order created.", performed_by: order.created_by, created_at: order.created_at }];
    return <section className="rounded-xl border bg-slate-50/70 p-4"><div className="mb-4 flex items-center gap-2"><Clock3 className="h-4 w-4 text-primary" /><div><h3 className="font-semibold">Activity Log</h3><p className="text-xs text-muted-foreground">Creator and every user who updates this Purchase Order.</p></div></div><div className="space-y-3">{activities.map((activity, index) => <div key={activity.id || `${activity.action}-${activity.created_at}-${index}`} className="border-l-2 border-primary/30 pl-3"><p className="text-xs font-semibold uppercase tracking-wide text-primary">{activity.action}</p><p className="mt-0.5 font-medium cursor-help" title={activity.performed_by || "Not recorded"}>{activity.performed_by ? formatShortName(activity.performed_by) : "Not recorded"}</p><p className="mt-0.5 text-xs text-muted-foreground">{formatDate(activity.created_at)}{activity.details ? ` · ${activity.details}` : ""}</p></div>)}</div></section>;
}






