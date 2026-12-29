import { Fragment, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Boxes, Check, CircleDollarSign, Eye, Filter, History, Package, Pencil, Plus, Search, Send, ShieldCheck, ShoppingCart, Trash2, Warehouse, Building2, Settings, ChevronDown, ChevronRight, ChevronUp, ExternalLink, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createStoreItem, deleteStoreItem, deleteStoreIssueTransaction, fetchStoreItemHistory, fetchStoreItemPONumbers, issueStoreItem, updateStoreItem, fetchStoreVendors, fetchItemMasterList, fetchUomOptions, fetchAllStoreTransactions, fetchInventoryVerifyStatus } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import ItemMasterManageDialog from "@/components/ItemMasterManageDialog";
import { UomManageDialog } from "@/components/UomManageDialog";
import StoreStockStatusDialog from "@/components/store/StoreStockStatusDialog";
import InventoryVerifyDialog from "@/components/store/InventoryVerifyDialog";
import { toast } from "sonner";

const emptyItem = () => ({ name: "", stock_item: "", vendor_name: "", reference_no: "", receipt_date: new Date().toISOString().slice(0, 10), uom: "Nos", location: "", required_for: "", quantity: "", previous_quantity: "0", current_month_quantity: "0", reorder_level: "0", rate: "" });
const emptyPlanningRow = (overrides = {}) => ({
    id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    existingId: null,
    txId: null,
    isOpening: false,
    receiptDate: "",
    referenceNo: "",
    vendorName: "",
    stock_item: "",
    previous_quantity: "0",
    current_month_quantity: "0",
    rate: "",
    isEditing: true,
    ...overrides,
});
const money = value => `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qty = value => Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const getItemReceiptDates = (item) => {
    const dates = new Set();
    if (Array.isArray(item?.po_references)) {
        item.po_references.forEach(p => {
            if (p?.date) dates.add(String(p.date).slice(0, 10));
        });
    }
    if (item?.receipt_date) {
        dates.add(String(item.receipt_date).slice(0, 10));
    }
    if (dates.size === 0 && item?.created_at) {
        dates.add(String(item.created_at).slice(0, 10));
    }
    return Array.from(dates).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort((a, b) => b.localeCompare(a));
};
const formatDateShort = (isoDate) => {
    if (!isoDate) return "—";
    const d = new Date(`${String(isoDate).slice(0, 10)}T00:00:00`);
    return Number.isNaN(d.getTime()) ? String(isoDate) : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
const groupSummaryColumnWidths = {
    "S.No.": "70px",
    "Group Name": "280px",
    "Total Items": "120px",
    "Previous Qty": "140px",
    "Current Month Qty": "165px",
    "Total Qty": "130px",
    "Issue Qty": "130px",
    "Available Qty": "165px",
    "Total Amount": "150px",
    "Overall Stock Status": "230px",
    "Actions": "140px",
};
const itemDetailsColumnWidths = {
    "S.No.": "60px",
    "Items Name": "180px",
    "Vendor": "160px",
    "Received Date": "130px",
    "U/M": "80px",
    "Previous Qty": "120px",
    "Current Month Qty": "150px",
    "Total Qty": "120px",
    "Issue Qty": "120px",
    "Available Qty": "155px",
    "Average Rate": "120px",
    "Rate": "100px",
    "Amount": "130px",
    "Location": "120px",
    "Status": "130px",
    "Actions": "240px",
};
const input = "mt-1.5 h-10 w-full rounded-md border border-slate-200 bg-background px-3 text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100";

function StatCard({ label, value, detail, icon: Icon, color }) { return <div className="rounded-xl border bg-white p-5 shadow-card"><div className="flex items-center gap-3"><div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${color}`}><Icon className="h-5 w-5" /></div><div><p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-0.5 text-2xl font-bold text-foreground">{value}</p>{detail && <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>}</div></div></div>; }
function Field({ label, children, className = "" }) {
    return (
        <div className={`flex flex-col justify-end text-sm font-medium text-slate-700 ${className}`}>
            <label className="text-xs font-semibold text-slate-700 min-h-[1.25rem] flex items-end">
                {label}
            </label>
            {children}
        </div>
    );
}

function HistoryDialog({ item, admin = false, onDeleteIssue, isDeletingIssue = false, onClose }) {
    const { data: history = [], isLoading } = useQuery({ queryKey: ["store-item-history", item?.id], queryFn: () => fetchStoreItemHistory(item.id), enabled: !!item });
    return (
        <Dialog open={!!item} onOpenChange={open => !open && onClose()}>
            <DialogContent className="max-w-5xl">
                <DialogHeader>
                    <DialogTitle>{item?.name} — Stock history</DialogTitle>
                    <DialogDescription>All receipts and material issues are retained in this ledger.</DialogDescription>
                </DialogHeader>
                <div className="max-h-[60vh] overflow-auto rounded-lg border">
                    <table className="w-full min-w-[850px] text-sm">
                        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                            <tr>
                                <th className="px-4 py-3">Date</th>
                                <th className="px-4 py-3">PO No.</th>
                                <th className="px-4 py-3">Type</th>
                                <th className="px-4 py-3 text-right">Qty</th>
                                <th className="px-4 py-3">Required For</th>
                                <th className="px-4 py-3">Issued To / Vendor</th>
                                <th className="px-4 py-3">Location</th>
                                <th className="px-4 py-3 text-right">Received Rate</th>
                                <th className="px-4 py-3 text-right">Average Rate</th>
                                <th className="px-4 py-3 text-right">Amount</th>
                                {admin && <th className="px-4 py-3 text-center">Action</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {isLoading ? (
                                <tr>
                                    <td colSpan="10" className="p-8 text-center text-muted-foreground">Loading history…</td>
                                </tr>
                            ) : history.length ? (
                                history.map(row => (
                                    <tr key={row.id} className="border-t">
                                        <td className="px-4 py-3">{row.date ? new Date(`${row.date}T00:00:00`).toLocaleDateString("en-IN") : "—"}</td>
                                        <td className="px-4 py-3 font-medium text-blue-700">{row.po_number || "—"}</td>
                                        <td className="px-4 py-3">
                                            <span className={`rounded-full px-2 py-1 text-xs font-semibold ${row.type === "ISSUE" ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>
                                                {row.type}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-right font-medium">
                                            <div>{qty(row.quantity)} {row.manual_meter_quantity ? "Meter" : ""}</div>
                                            {row.original_quantity != null && (
                                                <span className="text-[10px] text-slate-500 font-normal block">
                                                    PO: {qty(row.original_quantity)} {row.original_uom || "Kg"}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3">{row.required_for || "—"}</td>
                                        <td className="px-4 py-3">{row.issued_to || row.vendor_name || "—"}</td>
                                        <td className="px-4 py-3">{row.location || "—"}</td>
                                        <td className="px-4 py-3 text-right">
                                            {row.type === "RECEIPT" && row.received_rate != null ? (
                                                <div>
                                                    <span className="font-semibold text-slate-900">{money(row.received_rate)}</span>
                                                    {row.original_uom && (
                                                        <span className="text-[10px] text-slate-500 font-normal block">
                                                            /{row.original_uom}
                                                        </span>
                                                    )}
                                                </div>
                                            ) : (
                                                "—"
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-right font-semibold text-cyan-900">
                                            {row.rate != null ? (
                                                <div>
                                                    <span>{money(row.rate)}</span>
                                                    {row.manual_meter_quantity && (
                                                        <span className="text-[10px] text-slate-500 font-normal block">
                                                            /Meter
                                                        </span>
                                                    )}
                                                </div>
                                            ) : (
                                                "—"
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-right font-medium">
                                            {money(
                                                row.amount != null
                                                    ? row.amount
                                                    : (row.quantity != null && row.rate != null && Number(row.rate) > 0
                                                        ? Number(row.quantity) * Number(row.rate)
                                                        : 0)
                                            )}
                                        </td>
                                        {admin && (
                                            <td className="px-4 py-3 text-center">
                                                {row.type === "ISSUE" && row.id && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        disabled={isDeletingIssue}
                                                        className="h-7 w-7 text-destructive hover:bg-rose-50 hover:text-destructive"
                                                        title="Delete issue and restore quantity to inventory"
                                                        onClick={() => onDeleteIssue?.(row.id, row.quantity, row.issued_to || row.required_for)}
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </Button>
                                                )}
                                            </td>
                                        )}
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan="10" className="p-8 text-center text-muted-foreground">No movements recorded yet.</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>Close</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function StockItemsDialog({ item, onClose }) {
    const rawRows = item?.stock_items?.length ? item.stock_items : item ? [{ id: "legacy", name: item.stock_item || "General", uom: item.uom, location: item.location, vendor_name: item.vendor_name, rate: item.rate, total_received_quantity: item.total_quantity, issued_quantity: item.issued_quantity, available_quantity: item.available_quantity, amount: item.remaining_stock_amount }] : [];
    const rows = rawRows.map(r => ({
        ...r,
        rate: item?.stock_items?.length <= 1 ? (item.rate ?? r.rate) : r.rate,
        amount: item?.stock_items?.length <= 1 ? (item.remaining_stock_amount ?? r.amount) : r.amount,
    }));
    return <Dialog open={!!item} onOpenChange={open => !open && onClose()}><DialogContent className="max-w-5xl"><DialogHeader><DialogTitle>{item?.name} — Items Name</DialogTitle><DialogDescription>All items names under this material master. A material can have multiple items names.</DialogDescription></DialogHeader><div className="max-h-[60vh] overflow-auto rounded-lg border"><table className="w-full min-w-[820px] text-sm"><thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">S.No.</th><th className="px-4 py-3">Items Name</th><th className="px-4 py-3">Vendor</th><th className="px-4 py-3">U/M</th><th className="px-4 py-3">Location</th><th className="px-4 py-3 text-right">Received</th><th className="px-4 py-3 text-right">Issued</th><th className="px-4 py-3 text-right">Available</th><th className="px-4 py-3 text-right">Rate</th><th className="px-4 py-3 text-right">Amount</th></tr></thead><tbody>{rows.map((stock, index) => <tr key={stock.id} className="border-t"><td className="px-4 py-3 text-center text-muted-foreground">{index + 1}</td><td className="px-4 py-3 font-semibold">{stock.name}</td><td className="px-4 py-3">{stock.vendor_name || "—"}</td><td className="px-4 py-3">{stock.uom || "Nos"}</td><td className="px-4 py-3">{stock.location || "—"}</td><td className="px-4 py-3 text-right">{qty(stock.total_received_quantity)}</td><td className="px-4 py-3 text-right">{qty(stock.issued_quantity)}</td><td className="px-4 py-3 text-right font-semibold text-emerald-700">{qty(stock.available_quantity)}</td><td className="px-4 py-3 text-right">{money(stock.rate)}</td><td className="px-4 py-3 text-right font-semibold">{money(stock.amount)}</td></tr>)}</tbody></table></div><DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter></DialogContent></Dialog>;
}

function VendorPODialog({ data, onClose, onNavigate }) {
    if (!data) return null;
    const { item, groupName } = data;

    // Dedicated endpoint: fetches POs from transactions + receipt chain + direct PO line search
    const { data: poNumbers = [], isLoading } = useQuery({
        queryKey: ["store-item-po-numbers", item?.id],
        queryFn: () => fetchStoreItemPONumbers(item.id),
        enabled: !!item?.id,
        staleTime: 0,
        refetchOnMount: "always",
    });

    // Also merge any po_references already on the item (from inventory response cache)
    const poList = useMemo(() => {
        const seen = new Map();

        // 1. From dedicated po-numbers endpoint (most complete source)
        (poNumbers || []).forEach(p => {
            const num = p.po_number || p.reference_no;
            if (num) {
                seen.set(num, {
                    po_number: num,
                    vendor_name: p.vendor_name || item?.vendor_name,
                    date: p.date,
                    quantity: p.quantity,
                    rate: p.rate,
                    uom: p.uom,
                    meter_quantity: p.meter_quantity ?? null,
                });
            }
        });

        // 2. From item.po_references in inventory response (merge or backup)
        (item?.po_references || []).forEach(p => {
            const num = p.po_number || p.reference_no;
            if (num) {
                if (seen.has(num)) {
                    const existing = seen.get(num);
                    if (existing.meter_quantity == null && p.meter_quantity != null) {
                        existing.meter_quantity = p.meter_quantity;
                    }
                    if (!existing.uom && p.uom) {
                        existing.uom = p.uom;
                    }
                } else {
                    seen.set(num, {
                        po_number: num,
                        vendor_name: p.vendor_name || item?.vendor_name,
                        date: p.date,
                        quantity: p.quantity,
                        rate: p.rate,
                        uom: p.uom,
                        meter_quantity: p.meter_quantity ?? null,
                    });
                }
            }
        });

        // 3. Fallback from item.reference_no
        if (item?.reference_no && !seen.has(item.reference_no)) {
            seen.set(item.reference_no, {
                po_number: item.reference_no,
                vendor_name: item.vendor_name,
                date: item.receipt_date,
                quantity: item.quantity,
                rate: item.rate,
                uom: item.uom,
                meter_quantity: (item?.uom || '').toLowerCase().includes('meter') ? item.quantity : null,
            });
        }

        return Array.from(seen.values());
    }, [poNumbers, item]);

    const hasMeterCol = useMemo(() => {
        const isMeterItem = (item?.uom || "").toLowerCase().includes("meter");
        const isPipeGroup = (data?.groupName || "").toLowerCase().includes("pipe");
        const hasMeterQty = poList.some(p => p.meter_quantity != null && Number(p.meter_quantity) > 0);
        return isMeterItem || isPipeGroup || hasMeterQty;
    }, [poList, item, data]);

    return (
        <Dialog open={!!data} onOpenChange={open => !open && onClose()}>
            <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-6">
                <DialogHeader className="pb-3 border-b">
                    <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                        <ReceiptText className="h-5 w-5 text-cyan-600" />
                        Purchase Orders — {item?.stock_item || item?.name}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground mt-1">
                        Vendor: <strong className="text-slate-800">{item?.vendor_name || "—"}</strong>
                    </DialogDescription>
                </DialogHeader>

                <div className="py-3 flex-1 overflow-y-auto">
                    {isLoading && poList.length === 0 ? (
                        <div className="p-8 text-center text-sm text-muted-foreground">Loading purchase orders…</div>
                    ) : poList.length === 0 ? (
                        <div className="p-8 text-center text-sm text-muted-foreground italic">
                            No PO numbers recorded for this item/vendor.
                        </div>
                    ) : (
                        <div className="overflow-x-auto rounded-lg border border-slate-200">
                            <table className="w-full text-sm">
                                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-600 border-b">
                                    <tr>
                                        <th className="px-3 py-2.5 text-center w-14 whitespace-nowrap">S.No.</th>
                                        <th className="px-3 py-2.5 text-left">PO Number</th>
                                        <th className="px-3 py-2.5 text-left">Received Date</th>
                                        <th className="px-3 py-2.5 text-right">Qty ({poList[0]?.uom || item?.uom || "Kg"})</th>
                                        {hasMeterCol && (
                                            <th className="px-3 py-2.5 text-right font-bold text-cyan-800">Qty (Meter)</th>
                                        )}
                                        <th className="px-3 py-2.5 text-right">Rate</th>
                                        <th className="px-3 py-2.5 text-center">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {poList.map((po, idx) => (
                                        <tr key={po.po_number || idx} className="hover:bg-slate-50/80 transition-colors">
                                            <td className="px-3 py-2.5 text-center text-xs text-muted-foreground">{idx + 1}</td>
                                            <td className="px-3 py-2.5 font-bold text-cyan-800">
                                                {po.po_number}
                                            </td>
                                            <td className="px-3 py-2.5 text-xs text-slate-600">
                                                {po.date ? new Date(po.date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—"}
                                            </td>
                                            <td className="px-3 py-2.5 text-right font-medium text-xs">
                                                {qty(po.quantity)} {po.uom || item?.uom || ""}
                                            </td>
                                            {hasMeterCol && (
                                                <td className="px-3 py-2.5 text-right text-xs font-bold text-cyan-700">
                                                    {po.meter_quantity != null ? `${qty(po.meter_quantity)} Meter` : "—"}
                                                </td>
                                            )}
                                            <td className="px-3 py-2.5 text-right text-xs">
                                                {po.rate ? money(po.rate) : "—"}
                                            </td>
                                            <td className="px-3 py-2.5 text-center">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    onClick={() => {
                                                        onClose();
                                                        onNavigate(po.po_number, groupName);
                                                    }}
                                                    className="h-7 px-2.5 gap-1 bg-cyan-700 hover:bg-cyan-800 text-white text-xs font-medium cursor-pointer"
                                                    title="View this bill in Materials Received"
                                                >
                                                    <span>View Bill</span>
                                                    <ExternalLink className="h-3 w-3" />
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                <DialogFooter className="pt-2 border-t flex justify-end">
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Close
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}


function AllIssueHistoryDialog({ open, admin = false, onDeleteIssue, isDeletingIssue = false, onClose }) {
    const [search, setSearch] = useState("");
    const { data: allTx = [], isLoading } = useQuery({
        queryKey: ["store-all-transactions"],
        queryFn: fetchAllStoreTransactions,
        enabled: open,
        staleTime: 30000,
    });

    const filtered = useMemo(() => {
        const q = search.toLowerCase().trim();
        return allTx.filter(tx => {
            if (tx.type === "RECEIPT") return false;
            if (!q) return true;
            return `${tx.stock_item || tx.item_name || ""} ${tx.issued_to || ""} ${tx.required_for || ""} ${tx.location || ""} ${tx.remarks || ""}`.toLowerCase().includes(q);
        });
    }, [allTx, search]);

    const totalIssuedQty = useMemo(() =>
        filtered.reduce((sum, tx) => sum + Number(tx.quantity || 0), 0),
        [filtered]
    );

    const totalIssuedAmount = useMemo(() =>
        filtered.reduce((sum, tx) => sum + Number(tx.amount || (Number(tx.quantity || 0) * Number(tx.rate || 0))), 0),
        [filtered]
    );

    return (
        <Dialog open={open} onOpenChange={val => !val && onClose()}>
            <DialogContent className="max-w-6xl max-h-[90vh] flex flex-col p-6">
                <DialogHeader className="pb-3 border-b">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pr-6">
                        <div>
                            <DialogTitle className="flex items-center gap-2 text-xl font-bold">
                                <History className="h-5 w-5 text-cyan-600" />
                                All Issue History
                            </DialogTitle>
                            <DialogDescription className="mt-1 text-xs">
                                Complete audit trail of all materials issued across departments, locations and persons.
                            </DialogDescription>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-xs bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-full font-semibold">
                                Total Records: {filtered.length}
                            </span>
                        </div>
                    </div>
                </DialogHeader>

                {/* Search Bar & Summary Stats */}
                <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="relative flex-1 max-w-md">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <input
                            type="text"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            placeholder="Search material, department, person, location, remarks..."
                            className="h-9 w-full rounded-lg border bg-slate-50 pl-9 pr-3 text-xs outline-none focus:ring-2 focus:ring-cyan-500/20"
                        />
                    </div>
                    <div className="flex items-center gap-4 text-xs">
                        <div className="text-slate-600">
                            Total Issued Qty: <strong className="text-slate-900">{qty(totalIssuedQty)}</strong>
                        </div>
                        <div className="text-slate-600">
                            Total Value: <strong className="text-emerald-700">{money(totalIssuedAmount)}</strong>
                        </div>
                    </div>
                </div>

                {/* Table */}
                <div className="flex-1 overflow-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[1000px] text-xs">
                        <thead className="bg-slate-50 text-slate-600 font-semibold uppercase tracking-wider sticky top-0 border-b">
                            <tr>
                                <th className="px-3 py-2.5 text-center w-12">S.No.</th>
                                <th className="px-3 py-2.5 text-left w-24">Date</th>
                                <th className="px-3 py-2.5 text-center w-20">Type</th>
                                <th className="px-3 py-2.5 text-left">Item Name</th>
                                <th className="px-3 py-2.5 text-right w-20">Qty</th>
                                <th className="px-3 py-2.5 text-right w-24">Average Rate</th>
                                <th className="px-3 py-2.5 text-right w-28">Amount</th>
                                <th className="px-3 py-2.5 text-left">Issued To / Dept</th>
                                <th className="px-3 py-2.5 text-left">Required For</th>
                                <th className="px-3 py-2.5 text-left">Location</th>
                                <th className="px-3 py-2.5 text-left">Remarks</th>
                                {admin && <th className="px-3 py-2.5 text-center w-16">Action</th>}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {isLoading ? (
                                <tr>
                                    <td colSpan="11" className="p-10 text-center text-muted-foreground">
                                        Loading issue transactions...
                                    </td>
                                </tr>
                            ) : filtered.length ? (
                                filtered.map((tx, idx) => (
                                    <tr key={tx.id || idx} className="hover:bg-slate-50/80 transition-colors">
                                        <td className="px-3 py-2 text-center text-slate-500">{idx + 1}</td>
                                        <td className="px-3 py-2 whitespace-nowrap text-slate-700 font-medium">
                                            {tx.date ? new Date(tx.date).toLocaleDateString("en-IN") : "—"}
                                        </td>
                                        <td className="px-3 py-2 text-center">
                                            <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                tx.type === "ISSUE" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-800"
                                            }`}>
                                                {tx.type}
                                            </span>
                                        </td>
                                        <td className="px-3 py-2 font-semibold text-slate-900">{tx.stock_item || tx.item_name}</td>
                                        <td className="px-3 py-2 text-right font-bold text-amber-800">{qty(tx.quantity)}</td>
                                        <td className="px-3 py-2 text-right text-slate-600">{money(tx.rate)}</td>
                                        <td className="px-3 py-2 text-right font-semibold text-slate-900">{money(tx.amount)}</td>
                                        <td className="px-3 py-2 text-slate-700">{tx.issued_to || "—"}</td>
                                        <td className="px-3 py-2 text-slate-600">{tx.required_for || "—"}</td>
                                        <td className="px-3 py-2 text-slate-600">{tx.location || "—"}</td>
                                        <td className="px-3 py-2 text-slate-500">{tx.remarks || "—"}</td>
                                        {admin && (
                                            <td className="px-3 py-2 text-center">
                                                {tx.type === "ISSUE" && tx.id && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        disabled={isDeletingIssue}
                                                        className="h-7 w-7 text-destructive hover:bg-rose-50 hover:text-destructive"
                                                        title="Delete issue and restore quantity to inventory"
                                                        onClick={() => onDeleteIssue?.(tx.id, tx.quantity, tx.issued_to || tx.required_for)}
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </Button>
                                                )}
                                            </td>
                                        )}
                                    </tr>
                                ))
                            ) : (
                                <tr>
                                    <td colSpan="11" className="p-10 text-center text-muted-foreground">
                                        <History className="mx-auto mb-2 h-7 w-7 text-slate-300" />
                                        No issue transactions found.
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                <DialogFooter className="pt-3 border-t flex justify-end">
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Close
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

export default function StoreItems({ inventory = [], admin = false, initialStockStatusOpen = false, loading = false, error = null, onRetry = null }) {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const targetGroup = searchParams.get("group");
    const { user } = useAuth();
    const isSuperAdmin = Boolean(user?.is_super_admin);
    const client = useQueryClient();
    const [stockStatusOpen, setStockStatusOpen] = useState(initialStockStatusOpen);
    const [allHistoryOpen, setAllHistoryOpen] = useState(false);
    const [verifyOpen, setVerifyOpen] = useState(false);
    const { data: verifyStatus } = useQuery({
        queryKey: ["inventory-verify-status"],
        queryFn: fetchInventoryVerifyStatus,
        staleTime: 30_000,
    });
    const [vendorPOsModal, setVendorPOsModal] = useState(null);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [groupFilter, setGroupFilter] = useState("");
    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");
    const [formOpen, setFormOpen] = useState(false);
    const [formMode, setFormMode] = useState("item");
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(emptyItem());
    const [planningItems, setPlanningItems] = useState([emptyPlanningRow()]);

    const { data: editHistory, isFetching: loadingPlanning, error: editHistoryError } = useQuery({
        queryKey: ["store-item-history", editing?.id],
        queryFn: () => fetchStoreItemHistory(editing.id),
        enabled: Boolean(formOpen && editing?.id),
    });

    useEffect(() => {
        if (!formOpen || !editing?.id) return;
        if (editHistoryError) {
            toast.error(`Failed to load receipt entries: ${editHistoryError.message || "Unknown error"}`);
            return;
        }
        if (!Array.isArray(editHistory)) return;

        const recTxs = editHistory.filter(t => t.type === "RECEIPT").slice().reverse();
        const now = new Date();
        const curMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
        const sumRecQty = recTxs.reduce((sum, t) => sum + (Number(t.quantity) || 0), 0);
        const totalReceived = Number(editing.total_quantity ?? editing.quantity ?? 0);
        const untrackedOpening = Math.max(0, Number((totalReceived - sumRecQty).toFixed(4)));

        const rows = [];
        let remainingPrev = Number(editing.previous_quantity || 0);
        if (untrackedOpening > 0.0001) {
            const openPrev = Math.min(untrackedOpening, remainingPrev > 0 ? remainingPrev : untrackedOpening);
            const openCurr = Math.max(0, Number((untrackedOpening - openPrev).toFixed(4)));
            remainingPrev = Math.max(0, Number((remainingPrev - openPrev).toFixed(4)));
            rows.push(
                emptyPlanningRow({
                    id: `opening-${editing.id}`,
                    existingId: editing.id,
                    isOpening: true,
                    stock_item: editing.stock_item || "",
                    previous_quantity: String(openPrev),
                    current_month_quantity: String(openCurr),
                    rate: String(editing.rate ?? 0),
                    isEditing: false,
                })
            );
        }
        recTxs.forEach(tx => {
            const txQty = Number(tx.quantity ?? 0);
            const txMonth = (tx.date || "").slice(0, 7);
            const isPrevDate = Boolean(txMonth && txMonth < curMonthKey);
            let prevPart = 0;
            let currPart = txQty;
            if (isPrevDate) {
                prevPart = txQty;
                currPart = 0;
                remainingPrev = Math.max(0, Number((remainingPrev - prevPart).toFixed(4)));
            } else if (remainingPrev > 0.0001) {
                prevPart = Math.min(txQty, remainingPrev);
                currPart = Math.max(0, Number((txQty - prevPart).toFixed(4)));
                remainingPrev = Math.max(0, Number((remainingPrev - prevPart).toFixed(4)));
            }
            rows.push(
                emptyPlanningRow({
                    id: `tx-${tx.id}`,
                    existingId: editing.id,
                    txId: tx.id,
                    receiptDate: tx.date || "",
                    referenceNo: tx.po_number || tx.reference_no || "",
                    vendorName: tx.vendor_name || "",
                    stock_item: editing.stock_item || "",
                    previous_quantity: String(prevPart),
                    current_month_quantity: String(currPart),
                    rate: String(tx.rate ?? 0),
                    isEditing: false,
                })
            );
        });
        if (rows.length > 0) {
            setPlanningItems(rows);
        }
    }, [formOpen, editing, editHistory, editHistoryError]);
    const [issuing, setIssuing] = useState(null);
    const [issue, setIssue] = useState({ quantity: "", required_for: "", issued_to: "", location: "", issue_date: new Date().toISOString().slice(0, 10), remarks: "" });
    const [viewing, setViewing] = useState(null);
    const [stockItemDetails, setStockItemDetails] = useState(null);
    const [manageItemsOpen, setManageItemsOpen] = useState(false);
    const [manageUomOpen, setManageUomOpen] = useState(false);

    const { data: vendorList = [] } = useQuery({
        queryKey: ["store-vendors"],
        queryFn: fetchStoreVendors,
    });

    const { data: itemMasterList = [] } = useQuery({
        queryKey: ["item-master", "STORE"],
        queryFn: () => fetchItemMasterList("STORE"),
    });

    const { data: uomOptions = [] } = useQuery({
        queryKey: ["uom", "STORE"],
        queryFn: () => fetchUomOptions("STORE"),
    });

    const cleanStr = (s) => (s || "").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();

    const officialGroupNames = useMemo(() => {
        const s = new Set();
        (itemMasterList || []).forEach(g => {
            if (g.name) s.add(cleanStr(g.name));
        });
        return s;
    }, [itemMasterList]);

    const sizeToGroupMap = useMemo(() => {
        const m = new Map();
        (itemMasterList || []).forEach(g => {
            if (g.name && Array.isArray(g.sizes)) {
                g.sizes.forEach(s => {
                    const sName = (s.size || s || "").trim();
                    if (sName) {
                        m.set(cleanStr(sName), { group: g.name.trim(), item: sName });
                    }
                });
            }
        });
        return m;
    }, [itemMasterList]);

    // Prefix-based lookup: "Cpc Cap" → finds "Cpc Cap 16 mm" etc.
    // Returns the group that owns the most sizes matching this prefix.
    const findByPrefix = useMemo(() => {
        // Build prefix → group map: for each size key, record all prefixes of length >= 4
        const prefixMap = new Map(); // cleanPrefix → { group, item, matchLen }
        (itemMasterList || []).forEach(g => {
            if (g.name && Array.isArray(g.sizes)) {
                g.sizes.forEach(s => {
                    const sName = (s.size || s || "").trim();
                    const sClean = cleanStr(sName);
                    if (sClean.length >= 4) {
                        // Store the full size key AND every prefix of it (min 4 chars)
                        for (let len = 4; len <= sClean.length; len++) {
                            const prefix = sClean.slice(0, len);
                            if (!prefixMap.has(prefix)) {
                                prefixMap.set(prefix, { group: g.name.trim(), item: sName, matchLen: len });
                            }
                        }
                    }
                });
            }
        });
        return prefixMap;
    }, [itemMasterList]);

    const normalizedInventory = useMemo(() => {
        return (inventory || []).map(rawItem => {
            let groupName = (rawItem.name || "").trim() || "Uncategorized";
            let stockItemName = (rawItem.stock_item || "").trim();

            const isOfficialGroup = officialGroupNames.has(cleanStr(groupName));

            // If group name is NOT one of our registered 17 groups (e.g. "Cpc Cap", "T Allen Key", "Addustable Wrech 14\""),
            // resolve its true parent group and item name from Item Master.
            if (!isOfficialGroup) {
                const combinedClean = cleanStr(`${groupName} ${stockItemName}`);
                // 1. Exact match (combined or single)
                let matched = sizeToGroupMap.get(combinedClean) || sizeToGroupMap.get(cleanStr(groupName));
                if (!matched) {
                    // 2. Prefix match — "Cpc Cap" (clean="cpccap") is prefix of "cpccap16mm"
                    matched = findByPrefix.get(combinedClean) || findByPrefix.get(cleanStr(groupName));
                }
                if (matched) {
                    groupName = matched.group;
                    // Keep existing stockItemName if it carries real info (not "General"/empty)
                    if (!stockItemName || stockItemName.toLowerCase() === "general") {
                        stockItemName = matched.item;
                    }
                }
            } else if (!stockItemName || stockItemName.toLowerCase() === "general") {
                const matched = sizeToGroupMap.get(cleanStr(groupName)) || findByPrefix.get(cleanStr(groupName));
                if (matched) {
                    groupName = matched.group;
                    stockItemName = matched.item;
                }
            }

            return {
                ...rawItem,
                name: groupName,
                stock_item: stockItemName || "General"
            };
        });
    }, [inventory, sizeToGroupMap, officialGroupNames, findByPrefix]);

    const groupOptions = useMemo(() => {
        const set = new Set();
        (itemMasterList || []).forEach(g => { if (g.name) set.add(g.name.trim()); });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [itemMasterList]);

    const selectedMasterGroup = useMemo(() => {
        if (!form.name) return null;
        return (itemMasterList || []).find(g => (g.name || "").trim().toLowerCase() === form.name.trim().toLowerCase()) || null;
    }, [itemMasterList, form.name]);

    const availableItemsForGroup = useMemo(() => {
        const set = new Set();
        if (selectedMasterGroup && selectedMasterGroup.sizes) {
            selectedMasterGroup.sizes.forEach(s => { if (s.size) set.add(s.size.trim()); });
        }
        if (form.name) {
            const norm = form.name.trim().toLowerCase();
            (normalizedInventory || []).forEach(i => {
                if ((i.name || "").trim().toLowerCase() === norm) {
                    if (i.stock_item) set.add(i.stock_item.trim());
                    if (i.stock_items?.length) {
                        i.stock_items.forEach(st => { if (st.name) set.add(st.name.trim()); });
                    }
                }
            });
        }
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [selectedMasterGroup, normalizedInventory, form.name]);

    const applyVendorToInventory = (vendor) => {
        if (!vendor) return;
        setForm(curr => ({
            ...curr,
            vendor_name: vendor.vendor_name,
        }));
        toast.success(`Vendor "${vendor.vendor_name}" selected.`);
    };

    const currentMatchedVendor = useMemo(() => {
        if (!form.vendor_name) return null;
        return vendorList.find(v => (v.vendor_name || "").trim().toLowerCase() === form.vendor_name.trim().toLowerCase()) || null;
    }, [vendorList, form.vendor_name]);

    const [expandedGroups, setExpandedGroups] = useState(new Set());

    const toggleGroup = (groupName) => {
        setExpandedGroups(prev => {
            const next = new Set(prev);
            if (next.has(groupName)) {
                next.delete(groupName);
            } else {
                next.add(groupName);
            }
            return next;
        });
    };

    const expandAll = () => {
        setExpandedGroups(new Set(groupedInventory.map(g => g.groupName)));
    };

    const collapseAll = () => {
        setExpandedGroups(new Set());
    };

    const filtered = useMemo(() => (normalizedInventory || []).filter(item => {
        const poRefs = (item.po_references || []).map(p => `${p.po_number || ""} ${p.reference_no || ""}`).join(" ");
        const txRefs = (item.transactions || []).map(t => t.reference_no || "").join(" ");
        const matchSearch = `${item.name || ""} ${item.stock_item || ""} ${item.vendor_name || ""} ${item.location || ""} ${item.reference_no || ""} ${poRefs} ${txRefs}`.toLowerCase().includes(search.toLowerCase().trim());
        const matchStatus =
            statusFilter === "all" ||
            (statusFilter === "in_stock" && item.status === "In Stock") ||
            (statusFilter === "low_stock" && item.status === "Low Stock") ||
            (statusFilter === "out_of_stock" && item.status === "Out of Stock");
        const matchGroup = !groupFilter || (item.name || "").trim().toLowerCase() === groupFilter.trim().toLowerCase();
        const matchDate = (!fromDate && !toDate) || getItemReceiptDates(item).some(d => (!fromDate || d >= fromDate) && (!toDate || d <= toDate));
        return matchSearch && matchStatus && matchGroup && matchDate;
    }), [normalizedInventory, search, statusFilter, groupFilter, fromDate, toDate]);

    const totals = useMemo(() => {
        const uniqueGroups = new Set((normalizedInventory || []).map(x => (x.name || "").trim()).filter(Boolean));
        return {
            groups: uniqueGroups.size,
            items: (normalizedInventory || []).length,
            available: (normalizedInventory || []).reduce((sum, x) => sum + Number(x.available_quantity || 0), 0),
            issued: (normalizedInventory || []).reduce((sum, x) => sum + Number(x.issued_quantity || 0), 0),
            value: (normalizedInventory || []).reduce((sum, x) => sum + Number(x.remaining_stock_amount || 0), 0),
            alerts: (normalizedInventory || []).filter(x => x.status !== "In Stock").length,
        };
    }, [normalizedInventory]);

    const groupedInventory = useMemo(() => {
        const map = new Map();

        filtered.forEach(item => {
            const groupName = (item.name || "").trim() || "Uncategorized";
            if (!map.has(groupName)) {
                map.set(groupName, {
                    groupName,
                    items: [],
                    totalItems: 0,
                    previousQuantity: 0,
                    currentMonthQuantity: 0,
                    totalQuantity: 0,
                    issuedQuantity: 0,
                    availableQuantity: 0,
                    totalAmount: 0,
                    uomSet: new Set(),
                    inStockCount: 0,
                    lowStockCount: 0,
                    outOfStockCount: 0,
                    hasOutOfStock: false,
                    hasLowStock: false,
                    allInStock: true,
                    status: "In Stock"
                });
            }
            const g = map.get(groupName);
            g.items.push(item);

            const prevQty = Number(item.previous_quantity || 0);
            const currQty = Number(item.current_month_quantity || 0);
            // Total Qty = Previous Qty + Current Month Qty
            const totQty = Number(item.total_quantity ?? (prevQty + currQty)) || 0;
            const issQty = Number(item.issued_quantity || 0);
            const availQty = Number(item.available_quantity ?? (totQty - issQty)) || 0;
            const amt = Number(item.remaining_stock_amount ?? ((item.rate || 0) * availQty)) || 0;

            g.previousQuantity += prevQty;
            g.currentMonthQuantity += currQty;
            g.totalQuantity += totQty;
            g.issuedQuantity += issQty;
            g.availableQuantity += availQty;
            g.totalAmount += amt;
            if (item.uom) g.uomSet.add(item.uom);

            if (item.status === "Out of Stock" || availQty <= 0) {
                g.hasOutOfStock = true;
                g.outOfStockCount += 1;
                g.allInStock = false;
            } else if (item.status === "Low Stock") {
                g.hasLowStock = true;
                g.lowStockCount += 1;
                g.allInStock = false;
            } else {
                g.inStockCount += 1;
            }
        });

        const groups = [];
        const normalizeUomKey = (u) => {
            if (!u) return "";
            const clean = String(u).trim().toLowerCase();
            if (["mt", "meter", "meters", "mtr", "mtrs", "m"].includes(clean)) {
                return "meter";
            }
            if (["nos", "no", "nos.", "number", "numbers", "pcs", "pc", "piece", "pieces"].includes(clean)) {
                return "nos";
            }
            if (["kg", "kgs", "kilogram", "kilograms"].includes(clean)) {
                return "kg";
            }
            if (["set", "sets"].includes(clean)) {
                return "set";
            }
            return clean;
        };

        map.forEach(g => {
            g.totalItems = g.items.length;
            const normSet = new Set([...g.uomSet].map(normalizeUomKey).filter(Boolean));
            if (normSet.size === 1) {
                const normKey = [...normSet][0];
                if (normKey === "meter") {
                    const hasMt = [...g.uomSet].some(u => String(u).trim().toUpperCase() === "MT");
                    g.uom = hasMt ? "MT" : ([...g.uomSet][0] || "Meter");
                } else {
                    g.uom = [...g.uomSet][0] || null;
                }
            } else {
                g.uom = null;
            }
            g.items.sort((a, b) => (a.stock_item || "").localeCompare(b.stock_item || ""));

            if (g.availableQuantity <= 0 || g.hasOutOfStock) {
                g.status = "Out of Stock";
            } else if (g.hasLowStock) {
                g.status = "Low Stock";
            } else {
                g.status = "In Stock";
            }
            groups.push(g);
        });

        return groups.sort((a, b) => a.groupName.localeCompare(b.groupName));
    }, [filtered]);

    // Auto-expand all matching groups when search or date filter is active
    useEffect(() => {
        if (search.trim() || fromDate || toDate) {
            setExpandedGroups(new Set(groupedInventory.map(g => g.groupName)));
        } else if (targetGroup) {
            setExpandedGroups(prev => new Set([...prev, targetGroup]));
            setTimeout(() => {
                const el = document.getElementById(`group-${encodeURIComponent(targetGroup)}`);
                if (el) {
                    el.scrollIntoView({ behavior: "smooth", block: "center" });
                }
            }, 250);
        } else {
            setExpandedGroups(new Set());
        }
    }, [search, fromDate, toDate, targetGroup, groupedInventory.length]); // eslint-disable-line react-hooks/exhaustive-deps

    const isAllExpanded = groupedInventory.length > 0 && expandedGroups.size === groupedInventory.length;

    const refresh = () => {
        client.invalidateQueries({ queryKey: ["store-inventory"] });
        client.invalidateQueries({ queryKey: ["store-dashboard"] });
        client.invalidateQueries({ queryKey: ["item-master", "STORE"] });
    };
    const save = useMutation({
        mutationFn: async (entries) => {
            const results = [];
            for (const entry of entries) {
                if (entry.existingId) {
                    results.push(await updateStoreItem(entry.existingId, entry.payload));
                } else {
                    results.push(await createStoreItem(entry.payload));
                }
            }
            return results;
        },
        onSuccess: (_, entries) => {
            refresh();
            if (editing?.id) {
                client.invalidateQueries({ queryKey: ["store-item-history", editing.id] });
            }
            setFormOpen(false);
            toast.success(
                editing
                    ? "Material details updated."
                    : formMode === "stock"
                        ? `New stock received for ${entries.length} ${entries.length === 1 ? "item" : "items"} and available quantity updated.`
                        : `${entries.length} ${entries.length === 1 ? "item" : "items"} saved and stock updated.`
            );
        },
        onError: error => toast.error(error.message),
    });
    const doIssue = useMutation({ mutationFn: data => issueStoreItem(issuing.id, data), onSuccess: () => { refresh(); client.invalidateQueries({ queryKey: ["store-item-history", issuing.id] }); setIssuing(null); toast.success("Material issued and available stock updated."); }, onError: error => toast.error(error.message) });
    const deleteIssue = useMutation({
        mutationFn: txId => deleteStoreIssueTransaction(txId),
        onSuccess: (res) => {
            refresh();
            client.invalidateQueries({ queryKey: ["store-item-history"] });
            client.invalidateQueries({ queryKey: ["store-all-transactions"] });
            client.invalidateQueries({ queryKey: ["store-stock-status"] });
            toast.success(res?.detail || "Issue deleted and quantity restored to inventory.");
        },
        onError: error => toast.error(error.message),
    });
    const handleDeleteIssue = (txId, issueQty, issuedTo) => {
        if (!txId || txId === "legacy-issue") return;
        const label = issuedTo ? ` (${issuedTo})` : "";
        if (!window.confirm(`Delete issue of ${qty(issueQty)} units${label} and add this quantity back to inventory?`)) {
            return;
        }
        deleteIssue.mutate(txId);
    };
    const remove = useMutation({ mutationFn: deleteStoreItem, onSuccess: () => { refresh(); toast.success("Material deleted successfully."); }, onError: error => toast.error(error.message) });
    const openCreate = () => {
        setFormMode("item");
        setEditing(null);
        setForm(emptyItem());
        setPlanningItems([emptyPlanningRow()]);
        setFormOpen(true);
    };
    const openNewStock = () => {
        setFormMode("stock");
        setEditing(null);
        setForm(emptyItem());
        setPlanningItems([emptyPlanningRow()]);
        setFormOpen(true);
    };
    const openEdit = item => {
        setFormMode("edit");
        setEditing(item);
        setForm({ ...emptyItem(), ...item, quantity: item.total_quantity ?? item.quantity ?? 0, rate: item.rate ?? 0, receipt_date: item.receipt_date || "" });
        setPlanningItems([
            emptyPlanningRow({
                id: `edit-${item.id}`,
                existingId: item.id,
                stock_item: item.stock_item || "",
                previous_quantity: String(item.previous_quantity ?? 0),
                current_month_quantity: String(item.current_month_quantity ?? 0),
                rate: String(item.rate ?? 0),
                isEditing: false,
            }),
        ]);
        setFormOpen(true);
    };

    const addPlanningRow = () => {
        setPlanningItems(prev => [...prev, emptyPlanningRow()]);
    };
    const updatePlanningRow = (id, field, value) => {
        setPlanningItems(prev => prev.map(row => (row.id === id ? { ...row, [field]: value } : row)));
    };
    const toggleEditPlanningRow = (id, nextEditing) => {
        setPlanningItems(prev => prev.map(row => (row.id === id ? { ...row, isEditing: nextEditing } : row)));
    };
    const deletePlanningRow = (id) => {
        setPlanningItems(prev => prev.filter(row => row.id !== id));
    };
    const issueEntries = useMemo(() => {
        if (!formOpen || !editing?.id) return [];
        const issTxs = Array.isArray(editHistory)
            ? editHistory.filter(t => t.type === "ISSUE").slice().reverse()
            : [];
        if (issTxs.length > 0) {
            return issTxs.map(tx => {
                const q = Number(tx.quantity || 0);
                const r = Number(tx.rate || 0);
                const amt = r > 0 ? q * r : Number(tx.amount || 0);
                return {
                    id: tx.id,
                    date: tx.date || "",
                    issuedTo: tx.issued_to || tx.required_for || "Issued",
                    quantity: q,
                    rate: r,
                    amount: amt,
                };
            });
        }
        const fallbackIssued = Number(editing.issued_quantity || 0);
        if (fallbackIssued > 0) {
            const r = Number(editing.average_rate ?? editing.rate ?? 0);
            return [
                {
                    id: "legacy-issue",
                    date: "",
                    issuedTo: "Issued Stock",
                    quantity: fallbackIssued,
                    rate: r,
                    amount: fallbackIssued * r,
                },
            ];
        }
        return [];
    }, [formOpen, editing, editHistory]);

    const planningTotals = useMemo(() => {
        let prevQty = 0;
        let currQty = 0;
        let totalQty = 0;
        let grandAmount = 0;
        for (const row of planningItems) {
            const p = Number(row.previous_quantity) || 0;
            const c = Number(row.current_month_quantity) || 0;
            const t = p + c;
            const r = Number(row.rate) || 0;
            prevQty += p;
            currQty += c;
            totalQty += t;
            grandAmount += t * r;
        }
        const avgRate = totalQty > 0 ? grandAmount / totalQty : 0;
        const issuedQty = issueEntries.reduce((s, e) => s + e.quantity, 0);
        const issuedAmount = issueEntries.reduce((s, e) => s + e.amount, 0);
        const netPrevQty = Math.max(0, prevQty - issuedQty);
        const remIssued = Math.max(0, issuedQty - prevQty);
        const netCurrQty = Math.max(0, currQty - remIssued);
        const availableQty = Math.max(0, totalQty - issuedQty);
        const netAmount = availableQty <= 0 ? 0 : Math.max(0, grandAmount - issuedAmount);
        const netAvgRate = availableQty > 0 ? netAmount / availableQty : 0;
        return {
            prevQty,
            currQty,
            netPrevQty,
            netCurrQty,
            totalQty,
            avgRate,
            grandAmount,
            issuedQty,
            issuedAmount,
            availableQty,
            netAmount,
            netAvgRate,
        };
    }, [planningItems, issueEntries]);

    const submit = event => {
        event.preventDefault();
        if (!admin) return;
        const groupName = form.name.trim();
        if (!groupName) return toast.error("Please select a Group Name.");
        if (!planningItems.length) return toast.error("Please add at least one item in Quantity Planning.");
        if (formMode === "stock" && !inventory.some(item => item.name.toLowerCase() === groupName.toLowerCase())) {
            return toast.error("New Stock ke liye existing material select karein. Naya material Add Inventory se banayein.");
        }

        const validatedRows = [];
        for (let i = 0; i < planningItems.length; i++) {
            const row = planningItems[i];
            const prevQty = Number(row.previous_quantity || 0);
            const currQty = Number(row.current_month_quantity || 0);
            const totalQty = prevQty + currQty;
            const rateVal = Number(row.rate || 0);
            const itemName = (row.stock_item || "").trim() || (planningItems.length === 1 ? (form.stock_item || "").trim() : "");

            if (planningItems.length > 1 && !itemName) {
                return toast.error(`Please select or enter Item Name for row #${i + 1}.`);
            }
            if (!editing && totalQty <= 0) {
                return toast.error(`Total Quantity must be greater than zero for ${itemName || `row #${i + 1}`}.`);
            }
            if (row.rate === "" || Number.isNaN(rateVal) || rateVal < 0) {
                return toast.error(`Please enter a valid Rate for ${itemName || `row #${i + 1}`}.`);
            }

            validatedRows.push({
                row,
                itemName,
                prevQty,
                currQty,
                totalQty,
                rateVal,
            });
        }

        if (editing) {
            const editingItemNorm = (editing.stock_item || "").trim().toLowerCase();
            const sameItemRows = [];
            const otherItemRows = [];
            for (const vr of validatedRows) {
                const rowItemNorm = vr.itemName.toLowerCase();
                if (vr.row.txId || vr.row.isOpening || vr.row.existingId === editing.id || rowItemNorm === editingItemNorm || !rowItemNorm) {
                    sameItemRows.push(vr);
                } else {
                    otherItemRows.push(vr);
                }
            }

            const totalPrev = sameItemRows.reduce((s, r) => s + r.prevQty, 0);
            const totalCurr = sameItemRows.reduce((s, r) => s + r.currQty, 0);
            const entries = [
                {
                    existingId: editing.id,
                    payload: {
                        ...form,
                        name: groupName,
                        stock_item: (form.stock_item || editing.stock_item || "").trim(),
                        quantity: totalPrev + totalCurr,
                        previous_quantity: totalPrev,
                        current_month_quantity: totalCurr,
                        reorder_level: Number(form.reorder_level || 0),
                        rate: sameItemRows.length ? sameItemRows[sameItemRows.length - 1].rateVal : Number(form.rate || 0),
                        receipt_entries: sameItemRows.map(r => ({
                            tx_id: r.row.txId || null,
                            is_opening: Boolean(r.row.isOpening),
                            previous_quantity: r.prevQty,
                            current_month_quantity: r.currQty,
                            rate: r.rateVal,
                            receipt_date: r.row.receiptDate || null,
                            vendor_name: r.row.vendorName || form.vendor_name || null,
                            reference_no: r.row.referenceNo || form.reference_no || null,
                        })),
                    },
                },
                ...otherItemRows.map(r => ({
                    existingId: null,
                    payload: {
                        ...form,
                        name: groupName,
                        stock_item: r.itemName,
                        quantity: r.totalQty,
                        previous_quantity: r.prevQty,
                        current_month_quantity: r.currQty,
                        reorder_level: Number(form.reorder_level || 0),
                        rate: r.rateVal,
                    },
                })),
            ];
            save.mutate(entries);
            return;
        }

        const entries = validatedRows.map(r => ({
            existingId: null,
            payload: {
                ...form,
                name: groupName,
                stock_item: r.itemName,
                quantity: r.totalQty,
                previous_quantity: r.prevQty,
                current_month_quantity: r.currQty,
                reorder_level: Number(form.reorder_level || 0),
                rate: r.rateVal,
            },
        }));
        save.mutate(entries);
    };
    const selectExisting = value => {
        const found = inventory.find(x => x.name.toLowerCase() === value.toLowerCase());
        if (found) {
            setForm(current => ({
                ...current,
                name: found.name,
                stock_item: current.stock_item || found.stock_item || "",
                uom: current.uom || found.uom || "Nos",
                location: current.location || found.location || "",
                vendor_name: current.vendor_name || "",
                rate: current.rate || found.rate || 0
            }));
        } else {
            setForm(current => ({ ...current, name: value }));
        }
    };
    const handleSelectGroup = value => {
        selectExisting(value);
    };
    return <main className="min-h-[calc(100vh-4rem)] w-full bg-white px-4 py-7 sm:px-6 lg:px-8"><div className="w-full"><div className="relative text-center"><h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">Inventory & Material Stock</h1><p className="mt-2 text-sm text-muted-foreground">Maintain material receipts, available stock, rate history and issues in one place.</p><div className="mt-6 flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => setVerifyOpen(true)} className={verifyStatus?.all_verified ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 hover:text-emerald-900 shadow-sm font-semibold" : "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 hover:text-amber-900 shadow-sm font-semibold"}><ShieldCheck className={`mr-2 h-4 w-4 ${verifyStatus?.all_verified ? "text-emerald-600" : "text-amber-600"}`} />{verifyStatus?.all_verified ? `Verified (${verifyStatus?.verified_count}/${verifyStatus?.total_verifiers})` : verifyStatus?.total_verifiers > 0 ? `Verify (${verifyStatus?.verified_count}/${verifyStatus?.total_verifiers})` : "Verify"}</Button><Button variant="outline" onClick={() => setAllHistoryOpen(true)} className="border-cyan-300 bg-cyan-50/70 text-cyan-800 hover:bg-cyan-100 hover:text-cyan-900 shadow-sm font-semibold"><History className="mr-2 h-4 w-4 text-cyan-600" />All Issue History</Button>{isSuperAdmin && <Button variant="outline" onClick={() => setStockStatusOpen(true)} className="border-violet-300 bg-violet-50 text-violet-700 hover:bg-violet-100 hover:text-violet-800"><ShieldCheck className="mr-2 h-4 w-4 text-violet-600" />Manage Stock Status</Button>}{admin && <Button onClick={openCreate} className="bg-gradient-primary shadow-elegant hover:opacity-90"><Plus className="mr-2 h-4 w-4" />Add Inventory</Button>}</div></div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5"><StatCard label="Total Groups" value={`${qty(totals.groups)} (${qty(totals.items)} Items)`} icon={Boxes} color="bg-primary/10 text-primary" /><StatCard label="Available Stock" value={qty(totals.available)} icon={Warehouse} color="bg-cyan-50 text-cyan-700" /><StatCard label="Issued Quantity" value={qty(totals.issued)} icon={Send} color="bg-amber-50 text-amber-700" /><StatCard label="Stock Alerts" value={qty(totals.alerts)} detail="Low stock or out of stock" icon={AlertTriangle} color="bg-rose-50 text-rose-700" /><StatCard label="Remaining Stock Value" value={money(totals.value)} icon={CircleDollarSign} color="bg-emerald-50 text-emerald-700" /></div>
        <section className="mt-5 rounded-xl border bg-white p-4 shadow-card"><div className="flex flex-wrap items-center gap-3"><div className="relative flex-1 min-w-[220px]"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search group, items name, vendor, PO reference or location..." className="h-10 w-full rounded-lg border bg-slate-50 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/20" /></div><div className="flex flex-wrap items-center gap-2"><Filter className="h-4 w-4 text-muted-foreground" /><div className="flex flex-wrap items-center gap-1.5"><span className="text-xs font-medium text-slate-500 whitespace-nowrap">Date:</span><input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} title="From Date" className="h-10 rounded-lg border bg-slate-50 px-2.5 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-primary/20" /><span className="text-xs text-slate-400">to</span><input type="date" value={toDate} onChange={e => setToDate(e.target.value)} title="To Date" className="h-10 rounded-lg border bg-slate-50 px-2.5 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-primary/20" />{(fromDate || toDate) && <button type="button" onClick={() => { setFromDate(""); setToDate(""); }} className="h-10 rounded-lg border bg-slate-50 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100">Clear</button>}</div><select value={groupFilter} onChange={e => setGroupFilter(e.target.value)} className="h-10 rounded-lg border bg-slate-50 px-3 text-sm outline-none focus:ring-2 focus:ring-primary/20"><option value="">All Groups</option>{groupOptions.map(g => <option key={g} value={g}>{g}</option>)}</select><select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="h-10 rounded-lg border bg-slate-50 px-3 text-sm outline-none focus:ring-2 focus:ring-primary/20"><option value="all">All Status</option><option value="in_stock">In Stock</option><option value="low_stock">Low Stock</option><option value="out_of_stock">Out of Stock</option></select><Button type="button" variant="outline" size="sm" onClick={isAllExpanded ? collapseAll : expandAll} className="h-10 text-xs border-slate-200 text-slate-700 hover:bg-slate-100">{isAllExpanded ? (<><ChevronUp className="mr-1.5 h-3.5 w-3.5" />Collapse All Groups</>) : (<><ChevronDown className="mr-1.5 h-3.5 w-3.5" />Expand All Groups</>)}</Button></div></div></section>
        <section className="mt-5 overflow-hidden rounded-xl border bg-white shadow-card"><div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-14rem)]"><table key="inventory-grouped-table-v1" data-store-grouped="true" className="w-full min-w-[1600px] table-fixed text-sm store-inventory-grouped-table"><thead className="sticky top-0 z-20 bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500 shadow-[0_1px_0_0_hsl(var(--border))]"><tr>{["S.No.", "Group Name", "Total Items", "Previous Qty", "Current Month Qty", "Total Qty", "Issue Qty", "Available Qty", "Total Amount", "Overall Stock Status", "Actions"].map(h => <th key={h} style={{ width: groupSummaryColumnWidths[h], minWidth: groupSummaryColumnWidths[h] }} className={`sticky top-0 z-20 border-b bg-slate-50 px-3 py-3 ${h === "S.No." || ["Total Items", "Previous Qty", "Current Month Qty", "Total Qty", "Issue Qty", "Available Qty", "Total Amount", "Overall Stock Status", "Actions"].includes(h) ? "whitespace-nowrap text-center" : ""}`}>{h}</th>)}</tr></thead><tbody>{groupedInventory.length ? groupedInventory.map((group, groupIndex) => {
            const isExpanded = expandedGroups.has(group.groupName);
            return (
                <Fragment key={group.groupName}>
                    {/* Main Group Summary Row */}
                    <tr
                        id={`group-${encodeURIComponent(group.groupName)}`}
                        onClick={() => toggleGroup(group.groupName)}
                        className={`border-b transition-colors cursor-pointer select-none ${isExpanded ? "bg-cyan-50/40 hover:bg-cyan-50/60" : "hover:bg-slate-50"}`}
                    >
                        <td className="px-3 py-4 text-center font-medium text-muted-foreground">{groupIndex + 1}</td>
                        <td className="px-3 py-4">
                            <div className="flex items-center gap-2">
                                <span className={`grid h-6 w-6 place-items-center rounded transition-transform ${isExpanded ? "rotate-90 text-cyan-700 bg-cyan-100" : "text-slate-400 hover:text-slate-700"}`}><ChevronRight className="h-4 w-4" /></span>
                                <span className="font-semibold text-slate-900 hover:text-cyan-700 text-sm">{group.groupName}</span>
                            </div>
                        </td>
                        <td className="px-3 py-4 text-center">
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">{group.totalItems} {group.totalItems === 1 ? "Item" : "Items"}</span>
                        </td>
                        <td className="px-3 py-4 text-center font-medium text-slate-700">{qty(group.previousQuantity)}</td>
                        <td className="px-3 py-4 text-center font-medium text-slate-700">{qty(group.currentMonthQuantity)}</td>
                        <td className="px-3 py-4 text-center font-bold text-slate-900">{qty(group.totalQuantity)}</td>
                        <td className="px-3 py-4 text-center text-amber-700 font-bold">{qty(group.issuedQuantity)}</td>
                        <td className="px-3 py-4 text-center font-bold text-emerald-700">{qty(group.availableQuantity)}{group.uom && <span className="ml-1 text-xs font-normal text-emerald-600">{group.uom}</span>}</td>
                        <td className="px-3 py-4 text-center font-bold text-slate-900">{money(group.totalAmount)}</td>
                        <td className="px-3 py-4 text-center">
                            <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs font-semibold leading-tight">
                                <span className="whitespace-nowrap rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-emerald-700">
                                    In Stock: {group.inStockCount}
                                </span>
                                <span className="whitespace-nowrap rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-amber-700">
                                    Low Stock: {group.lowStockCount}
                                </span>
                                <span className="whitespace-nowrap rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-rose-700">
                                    Out of Stock: {group.outOfStockCount}
                                </span>
                            </div>
                        </td>
                        <td className="px-3 py-3 text-center" onClick={e => e.stopPropagation()}>
                            <Button variant={isExpanded ? "secondary" : "outline"} size="sm" onClick={() => toggleGroup(group.groupName)} className={`h-8 text-xs font-medium ${isExpanded ? "bg-cyan-100 text-cyan-800 hover:bg-cyan-200" : "border-cyan-300 text-cyan-700 hover:bg-cyan-50"}`}>
                                {isExpanded ? (<><ChevronUp className="mr-1 h-3.5 w-3.5" />Hide Details</>) : (<><ChevronDown className="mr-1 h-3.5 w-3.5" />View Details</>)}
                            </Button>
                        </td>
                    </tr>

                    {/* Expanded Items Sub-Section */}
                    {isExpanded && (
                        <tr className="bg-slate-50/80">
                            <td colSpan={11} className="p-0 border-b">
                                <div className="p-4 bg-slate-50/80 border-t border-slate-200 space-y-3">
                                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                                        <div className="flex items-center gap-2">
                                            <span className="h-2 w-2 rounded-full bg-cyan-600" />
                                            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                                                Items under &quot;{group.groupName}&quot; ({group.totalItems} {group.totalItems === 1 ? "item" : "items"})
                                            </h2>
                                        </div>
                                        {admin && (
                                            <Button type="button" size="sm" variant="outline" onClick={() => { setFormMode("item"); setEditing(null); setForm({ ...emptyItem(), name: group.groupName }); setPlanningItems([emptyPlanningRow()]); setFormOpen(true); }} className="h-7 text-xs border-cyan-300 text-cyan-700 hover:bg-cyan-50">
                                                <Plus className="mr-1 h-3 w-3" />
                                                Add Item to {group.groupName}
                                            </Button>
                                        )}
                                    </div>

                                    {/* Nested Table for items */}
                                    <div className="overflow-x-auto overflow-y-auto max-h-[60vh] rounded-lg border border-slate-200 bg-white shadow-sm">
                                        <table className="w-full min-w-[1750px] table-fixed text-sm">
                                            <thead className="sticky top-0 z-10 bg-slate-100 text-left text-xs font-semibold uppercase tracking-wider text-slate-600 border-b shadow-[0_1px_0_0_hsl(var(--border))]">
                                                <tr>
                                                    {["S.No.", "Items Name", "Vendor", "Received Date", "U/M", "Previous Qty", "Current Month Qty", "Total Qty", "Issue Qty", "Available Qty", "Average Rate", "Amount", "Location", "Status", "Actions"].map(h => (
                                                        <th key={h} style={{ width: itemDetailsColumnWidths[h], minWidth: itemDetailsColumnWidths[h] }} className={`sticky top-0 z-10 bg-slate-100 px-3 py-2.5 ${["S.No.", "Received Date", "U/M", "Previous Qty", "Current Month Qty", "Total Qty", "Issue Qty", "Available Qty", "Average Rate", "Amount", "Location", "Status", "Actions"].includes(h) ? "text-center whitespace-nowrap" : ""}`}>
                                                            {h}
                                                        </th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {group.items.map((item, itemIdx) => (
                                                    <tr key={item.id} className="transition-colors hover:bg-slate-50/80">
                                                        <td className="px-3 py-3 text-center text-muted-foreground text-xs">{itemIdx + 1}</td>
                                                        <td className="px-3 py-3 font-medium text-slate-900">{item.stock_item || "—"}</td>
                                                        <td className="px-3 py-3">
                                                            {item.vendor_name ? (
                                                                  <div>
                                                                      <button
                                                                          type="button"
                                                                          onClick={(e) => {
                                                                              e.stopPropagation();
                                                                              setVendorPOsModal({ item, groupName: group.groupName });
                                                                          }}
                                                                          className="font-medium text-slate-900 hover:text-cyan-700 hover:underline cursor-pointer text-left block transition-colors"
                                                                          title="Click vendor name to view all Purchase Orders"
                                                                      >
                                                                          {item.vendor_name}
                                                                      </button>
                                                                      <button
                                                                          type="button"
                                                                          onClick={(e) => {
                                                                              e.stopPropagation();
                                                                              setVendorPOsModal({ item, groupName: group.groupName });
                                                                          }}
                                                                          className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-700 hover:text-cyan-900 hover:underline cursor-pointer"
                                                                          title="Click to view all PO numbers for this vendor"
                                                                      >
                                                                          <span>View All POs</span>
                                                                          <ExternalLink className="h-2.5 w-2.5 opacity-70" />
                                                                      </button>
                                                                  </div>
                                                            ) : (
                                                                  <span className="text-muted-foreground">—</span>
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-3 text-center text-xs">
                                                            {(() => {
                                                                const allDates = getItemReceiptDates(item);
                                                                const matchingDates = (fromDate || toDate)
                                                                    ? allDates.filter(d => (!fromDate || d >= fromDate) && (!toDate || d <= toDate))
                                                                    : allDates;
                                                                const displayDates = matchingDates.length > 0 ? matchingDates : allDates;
                                                                if (displayDates.length === 0) return <span className="text-muted-foreground">—</span>;
                                                                return (
                                                                    <div className="flex flex-col items-center gap-0.5">
                                                                        <span className="font-medium text-slate-700 whitespace-nowrap">{formatDateShort(displayDates[0])}</span>
                                                                        {allDates.length > 1 && (
                                                                            <button
                                                                                type="button"
                                                                                onClick={(e) => { e.stopPropagation(); setViewing(item); }}
                                                                                className="text-[10px] font-medium text-cyan-700 hover:underline"
                                                                                title={allDates.map(formatDateShort).join(", ")}
                                                                            >
                                                                                +{allDates.length - 1} more
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })()}
                                                        </td>
                                                        <td className="px-3 py-3 text-center text-slate-600">{item.uom || "Nos"}</td>
                                                        <td className="px-3 py-3 text-center text-slate-700">{qty(item.previous_quantity)}</td>
                                                        <td className="px-3 py-3 text-center text-slate-700">{qty(item.current_month_quantity)}</td>
                                                        <td className="px-3 py-3 text-center font-medium text-slate-900">{qty(item.total_quantity)}</td>
                                                        <td className="px-3 py-3 text-center text-amber-700 font-medium">{qty(item.issued_quantity)}</td>
                                                        <td className="px-3 py-3 text-center font-semibold text-emerald-700">{qty(item.available_quantity)}{item.uom && <span className="ml-1 text-xs font-normal text-emerald-600">{item.uom}</span>}</td>
                                                        <td className="px-3 py-3 text-center font-medium">{money(Number(item.available_quantity || 0) <= 0 && Number(item.total_quantity || 0) <= 0 ? 0 : (item.average_rate ?? item.rate))}</td>
                                                        <td className="px-3 py-3 text-center font-semibold text-slate-900">{money(item.amount ?? item.remaining_stock_amount)}</td>
                                                        <td className="px-3 py-3 text-center text-slate-600">{item.location || "—"}</td>
                                                        <td className="px-3 py-3 text-center">
                                                            <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${item.status === "In Stock" ? "bg-emerald-50 text-emerald-700" : item.status === "Low Stock" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700"}`}>{item.status}</span>
                                                        </td>
                                                        <td className="px-3 py-2.5 text-center" onClick={e => e.stopPropagation()}>
                                                            <div className="flex items-center justify-center gap-1">
                                                                <Button variant="ghost" size="icon" className="h-8 w-8" title="View history" onClick={() => setViewing(item)}><Eye className="h-4 w-4" /></Button>
                                                                {admin && (
                                                                    <>
                                                                        <Button variant="ghost" size="icon" className="h-8 w-8" title="Edit material" onClick={() => openEdit(item)}><Pencil className="h-4 w-4" /></Button>
                                                                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" title="Delete material" disabled={remove.isPending} onClick={() => { if (window.confirm(`Delete ${item.name} (${item.stock_item || "General"})? This permanently removes its stock and transaction history.`)) remove.mutate(item.id); }}><Trash2 className="h-4 w-4" /></Button>
                                                                        <Button size="sm" className="h-8 text-xs" disabled={Number(item.available_quantity) <= 0} onClick={() => { setIssuing(item); setIssue({ quantity: "", required_for: item.required_for || "", issued_to: "", location: "", issue_date: new Date().toISOString().slice(0, 10), remarks: "" }); }}><Send className="mr-1.5 h-3.5 w-3.5" />Issue Material</Button>
                                                                        <Button size="sm" variant="outline" className="h-8 text-xs border-orange-300 text-orange-700 hover:bg-orange-50" title="Create a Purchase Order to re-order this material" onClick={() => navigate("/store-purchase", { state: { reorderItem: item } })}><ShoppingCart className="mr-1.5 h-3.5 w-3.5" />Re-Order</Button>
                                                                    </>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                            <tfoot className="bg-slate-50 font-semibold text-slate-800 border-t text-xs">
                                                <tr>
                                                    <td colSpan={5} className="px-3 py-2.5 text-right uppercase tracking-wider text-slate-500 font-bold">{group.groupName} Total:</td>
                                                    <td className="px-3 py-2.5 text-center">{qty(group.previousQuantity)}</td>
                                                    <td className="px-3 py-2.5 text-center">{qty(group.currentMonthQuantity)}</td>
                                                    <td className="px-3 py-2.5 text-center font-bold">{qty(group.totalQuantity)}</td>
                                                    <td className="px-3 py-2.5 text-center text-amber-700 font-bold">{qty(group.issuedQuantity)}</td>
                                                    <td className="px-3 py-2.5 text-center text-emerald-700 font-bold">{qty(group.availableQuantity)}{group.uom && <span className="ml-1 text-xs font-normal text-emerald-600">{group.uom}</span>}</td>
                                                    <td className="px-3 py-2.5 text-center text-muted-foreground">—</td>
                                                    <td className="px-3 py-2.5 text-center font-bold">{money(group.totalAmount)}</td>
                                                    <td colSpan={3} className="px-3 py-2.5"></td>
                                                </tr>
                                            </tfoot>
                                        </table>
                                    </div>
                                </div>
                            </td>
                        </tr>
                    )}
                </Fragment>
            );
        }) : loading ? (
            <tr><td colSpan={11} className="p-12 text-center text-muted-foreground"><div className="mx-auto mb-3 h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />Loading inventory items...</td></tr>
        ) : error ? (
            <tr><td colSpan={11} className="p-12 text-center text-destructive">
                <p className="font-semibold">Unable to load inventory data</p>
                <p className="mt-1 text-xs text-muted-foreground">{String(error?.message || "Server error occurred while loading inventory.")}</p>
                {onRetry && <Button variant="outline" size="sm" onClick={onRetry} className="mt-3">Retry</Button>}
            </td></tr>
        ) : <tr><td colSpan={11} className="p-12 text-center text-muted-foreground"><Package className="mx-auto mb-3 h-8 w-8 text-slate-300" />No materials or groups found. Add the first material receipt to begin stock management.</td></tr>}</tbody></table></div></section></div>
        <Dialog open={formOpen} onOpenChange={setFormOpen}><DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto"><DialogHeader><DialogTitle>{editing ? "Edit Material Details" : formMode === "stock" ? "Receive New Stock" : "Add Inventory / Receive Material"}</DialogTitle><DialogDescription>{editing ? "Update the material master fields. Stock balance is protected by the transaction ledger." : formMode === "stock" ? "Select an existing material to add a new stock receipt. Its available quantity and rate history will update automatically." : "A matching material name updates its stock instead of creating a duplicate master."}</DialogDescription></DialogHeader><form onSubmit={submit} className="space-y-5">                    <section className="rounded-xl border bg-card p-5">
                        <div className="flex items-center gap-2.5">
                            <Building2 className="h-5 w-5 text-cyan-700" />
                            <div>
                                <h2 className="font-bold">Vendor Details</h2>
                                <p className="text-xs text-muted-foreground">Select a registered vendor to auto-fill details, or enter manually.</p>
                            </div>
                        </div>

                        <div className="mt-4 grid items-end gap-4 md:grid-cols-2 lg:grid-cols-4">
                            <Field label="Select Vendor">
                                <select
                                    value={currentMatchedVendor ? currentMatchedVendor.vendor_name : ""}
                                    onChange={(e) => {
                                        const chosen = vendorList.find(v => v.vendor_name === e.target.value);
                                        if (chosen) applyVendorToInventory(chosen);
                                        else if (e.target.value === "") setForm(curr => ({ ...curr, vendor_name: "" }));
                                    }}
                                    className={input}
                                >
                                    <option value="">-- Select Vendor to Auto-fill --</option>
                                    {vendorList.filter(v => v.status !== "Inactive").map(v => (
                                        <option key={v.id} value={v.vendor_name}>
                                            {v.vendor_name} {v.person_name ? `(${v.person_name})` : ""} {v.vendor_gst ? `• GST: ${v.vendor_gst}` : ""}
                                        </option>
                                    ))}
                                </select>
                            </Field>

                            <Field label="Vendor Name">
                                <input
                                    value={form.vendor_name || ""}
                                    onChange={e => {
                                        const val = e.target.value;
                                        setForm(curr => ({ ...curr, vendor_name: val }));
                                        const matched = vendorList.find(v => (v.vendor_name || "").trim().toLowerCase() === val.trim().toLowerCase());
                                        if (matched) applyVendorToInventory(matched);
                                    }}
                                    className={input}
                                    placeholder="Select or enter vendor"
                                    list="store-vendors"
                                />
                                <datalist id="store-vendors">
                                    {vendorList.map(x => <option key={x.id} value={x.vendor_name} />)}
                                </datalist>
                            </Field>

                            <Field label="PO / Reference No.">
                                <input
                                    value={form.reference_no || ""}
                                    onChange={e => setForm({ ...form, reference_no: e.target.value })}
                                    className={input}
                                    placeholder="e.g. PO-0199 or Bill No"
                                />
                            </Field>

                            <Field label="Receipt Date">
                                <input
                                    type="date"
                                    value={form.receipt_date || ""}
                                    onChange={e => setForm({ ...form, receipt_date: e.target.value })}
                                    className={input}
                                />
                            </Field>
                        </div>
                    </section>
                    <section className="rounded-xl border bg-card p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h2 className="font-bold">Material Details</h2>
                                <p className="mt-1 text-xs text-muted-foreground">Select Group Name and its corresponding Item Name.</p>
                            </div>
                            <div className="flex gap-2">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setManageItemsOpen(true)}
                                    className="text-xs h-8 border-cyan-300 text-cyan-700 hover:bg-cyan-50"
                                >
                                    <Settings className="mr-1.5 h-3.5 w-3.5" />
                                    Manage Items (Add Group & Item)
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setManageUomOpen(true)}
                                    className="text-xs h-8 border-cyan-300 text-cyan-700 hover:bg-cyan-50"
                                >
                                    <Settings className="mr-1.5 h-3.5 w-3.5" />
                                    Manage UOM
                                </Button>
                            </div>
                        </div>
                        <div className="mt-4 grid items-end gap-4 md:grid-cols-2 lg:grid-cols-3">
                            <Field label="Groups Name *">
                                <select
                                    required
                                    value={form.name}
                                    onChange={e => handleSelectGroup(e.target.value)}
                                    className={input}
                                >
                                    <option value="">-- Select Group Name --</option>
                                    {groupOptions.map(g => (
                                        <option key={g} value={g}>{g}</option>
                                    ))}
                                </select>
                            </Field>

                            <Field label="Items Name">
                                <select
                                    value={form.stock_item || ""}
                                    onChange={e => {
                                        const val = e.target.value;
                                        setForm(curr => ({ ...curr, stock_item: val }));
                                        setPlanningItems(prev => {
                                            if (prev.length === 1 && (!prev[0].stock_item || prev[0].stock_item === form.stock_item)) {
                                                return [{ ...prev[0], stock_item: val }];
                                            }
                                            return prev;
                                        });
                                    }}
                                    className={input}
                                    disabled={!form.name}
                                >
                                    <option value="">
                                        {!form.name ? "-- First Select Group Name --" : availableItemsForGroup.length ? "-- Select Item Name --" : "-- No items in this group --"}
                                    </option>
                                    {availableItemsForGroup.map(item => (
                                        <option key={item} value={item}>{item}</option>
                                    ))}
                                </select>
                            </Field>

                            <Field label="U/M">
                                <select value={form.uom || "Nos"} onChange={e => setForm({ ...form, uom: e.target.value })} className={input}>
                                    <option value="">Select</option>
                                    {uomOptions.length ? uomOptions.map(option => <option key={option.id} value={option.name}>{option.name}</option>) : <option value="Nos">Nos</option>}
                                </select>
                            </Field>
                            <Field label="Location">
                                <input value={form.location || ""} onChange={e => setForm({ ...form, location: e.target.value })} className={input} />
                            </Field>
                            <Field label="Required For">
                                <input value={form.required_for || ""} onChange={e => setForm({ ...form, required_for: e.target.value })} className={input} />
                            </Field>
                            <Field label="Reorder Level">
                                <input type="number" min="0" step="0.01" value={form.reorder_level} onChange={e => setForm({ ...form, reorder_level: e.target.value })} className={input} />
                            </Field>
                        </div>
                    </section>
                    <section className="overflow-hidden rounded-xl border bg-card">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
                            <div>
                                <div className="flex items-center gap-2.5">
                                    <h2 className="font-bold">Quantity Planning</h2>
                                    <span className="inline-flex items-center rounded-full bg-cyan-50 px-2.5 py-0.5 text-xs font-semibold text-cyan-700 border border-cyan-200">
                                        {planningItems.length} {planningItems.length === 1 ? "Item" : "Items"}
                                    </span>
                                    {loadingPlanning && (
                                        <span className="text-xs text-muted-foreground">Loading receipt entries…</span>
                                    )}
                                </div>
                                <p className="mt-1 text-xs text-muted-foreground">
                                    Total Quantity is automatically calculated: Previous Qty (Opening) + Current Month Qty (Inward). Amount = Total Quantity × Rate.
                                </p>
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={addPlanningRow}
                                className="h-8 text-xs border-cyan-300 text-cyan-700 hover:bg-cyan-50"
                            >
                                <Plus className="mr-1.5 h-3.5 w-3.5" />
                                Add Item
                            </Button>
                        </div>
                        <div className="max-h-[48vh] overflow-y-auto overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 z-10 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500 border-b shadow-[0_1px_0_0_hsl(var(--border))]">
                                    <tr>
                                        <th className="sticky top-0 z-10 bg-slate-50 px-2.5 py-3 w-14 text-center whitespace-nowrap">Sr. No.</th>
                                        <th className="sticky top-0 z-10 bg-slate-50 px-3 py-3 min-w-[180px] whitespace-nowrap">Item Name</th>
                                        <th className="sticky top-0 z-10 bg-slate-50 px-3 py-3 w-36 text-right">Previous Qty (Opening)</th>
                                        <th className="sticky top-0 z-10 bg-slate-50 px-3 py-3 w-36 text-right">Current Qty (Inward)</th>
                                        <th className="sticky top-0 z-10 bg-slate-50 px-3 py-3 w-32 text-right">Total Qty</th>
                                        <th className="sticky top-0 z-10 bg-slate-50 px-3 py-3 w-32 text-right whitespace-nowrap">Rate</th>
                                        <th className="sticky top-0 z-10 bg-slate-50 px-3 py-3 w-36 text-right whitespace-nowrap">Amount</th>
                                        <th className="sticky top-0 z-10 bg-slate-50 px-2.5 py-3 w-24 text-center whitespace-nowrap">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {planningItems.length === 0 ? (
                                        <tr>
                                            <td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">
                                                No item entries added. Click <span className="font-semibold text-cyan-700">+ Add Item</span> to add an item entry.
                                            </td>
                                        </tr>
                                    ) : (
                                        planningItems.map((row, idx) => {
                                            const prevQty = Number(row.previous_quantity) || 0;
                                            const currQty = Number(row.current_month_quantity) || 0;
                                            const totalQty = prevQty + currQty;
                                            const rateVal = Number(row.rate) || 0;
                                            const rowAmount = totalQty * rateVal;
                                            const itemSelectOptions = row.stock_item && !availableItemsForGroup.includes(row.stock_item)
                                                ? [row.stock_item, ...availableItemsForGroup]
                                                : availableItemsForGroup;

                                            return (
                                                <tr key={row.id} className={row.isEditing ? "bg-white" : "bg-slate-50/40 hover:bg-slate-50"}>
                                                    <td className="p-3 text-center text-xs font-medium text-slate-500">
                                                        {idx + 1}
                                                    </td>
                                                    <td className="p-3">
                                                        {row.isEditing ? (
                                                            itemSelectOptions.length > 0 ? (
                                                                <select
                                                                    value={row.stock_item || ""}
                                                                    onChange={e => updatePlanningRow(row.id, "stock_item", e.target.value)}
                                                                    className="h-9 w-full rounded border border-slate-200 bg-white px-2 text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
                                                                >
                                                                    <option value="">-- Select Item Name --</option>
                                                                    {itemSelectOptions.map(opt => (
                                                                        <option key={opt} value={opt}>{opt}</option>
                                                                    ))}
                                                                </select>
                                                            ) : (
                                                                <input
                                                                    type="text"
                                                                    placeholder={form.name ? "Enter item name" : "Select Group Name first"}
                                                                    value={row.stock_item || ""}
                                                                    onChange={e => updatePlanningRow(row.id, "stock_item", e.target.value)}
                                                                    className="h-9 w-full rounded border border-slate-200 bg-white px-2 text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
                                                                />
                                                            )
                                                        ) : (
                                                            <div>
                                                                <span className="font-medium text-slate-900">{row.stock_item || "General"}</span>
                                                                {(row.isOpening || row.receiptDate || row.referenceNo) && (
                                                                    <p className="mt-0.5 text-[11px] text-slate-500">
                                                                        {row.isOpening
                                                                            ? "Opening Balance"
                                                                            : [
                                                                                row.receiptDate ? new Date(`${row.receiptDate}T00:00:00`).toLocaleDateString("en-IN") : "",
                                                                                row.referenceNo || "",
                                                                                row.vendorName || "",
                                                                            ].filter(Boolean).join(" • ")}
                                                                    </p>
                                                                )}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="p-3 text-right tabular-nums">
                                                        {row.isEditing ? (
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                step="0.01"
                                                                placeholder="0"
                                                                value={row.previous_quantity}
                                                                onChange={e => updatePlanningRow(row.id, "previous_quantity", e.target.value)}
                                                                className="h-9 w-full rounded border border-slate-200 px-2 text-right text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
                                                            />
                                                        ) : (
                                                            <span className="text-slate-700">{qty(prevQty)}</span>
                                                        )}
                                                    </td>
                                                    <td className="p-3 text-right tabular-nums">
                                                        {row.isEditing ? (
                                                            <input
                                                                required
                                                                type="number"
                                                                min="0"
                                                                step="0.01"
                                                                placeholder="0"
                                                                value={row.current_month_quantity}
                                                                onChange={e => updatePlanningRow(row.id, "current_month_quantity", e.target.value)}
                                                                className="h-9 w-full rounded border border-slate-200 px-2 text-right text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
                                                            />
                                                        ) : (
                                                            <span className="text-slate-700">{qty(currQty)}</span>
                                                        )}
                                                    </td>
                                                    <td className="p-3 text-right tabular-nums">
                                                        {row.isEditing ? (
                                                            <input
                                                                type="text"
                                                                readOnly
                                                                value={qty(totalQty)}
                                                                className="h-9 w-full rounded border border-slate-200 bg-slate-50 px-2 text-right font-bold text-slate-900"
                                                                title="Auto-calculated: Previous Month Qty + Current Month Qty"
                                                            />
                                                        ) : (
                                                            <span className="font-bold text-slate-900">{qty(totalQty)}</span>
                                                        )}
                                                    </td>
                                                    <td className="p-3 text-right tabular-nums">
                                                        {row.isEditing ? (
                                                            <input
                                                                required
                                                                type="number"
                                                                min="0"
                                                                step="0.01"
                                                                placeholder="0"
                                                                value={row.rate}
                                                                onChange={e => updatePlanningRow(row.id, "rate", e.target.value)}
                                                                className="h-9 w-full rounded border border-slate-200 px-2 text-right text-sm outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100"
                                                            />
                                                        ) : (
                                                            <span className="text-slate-700">{money(rateVal)}</span>
                                                        )}
                                                    </td>
                                                    <td className="p-3 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                                        {money(rowAmount)}
                                                    </td>
                                                    <td className="p-3 text-center">
                                                        <div className="flex items-center justify-center gap-1">
                                                            {row.isEditing ? (
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    className="h-8 w-8 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700"
                                                                    title="Save / Done editing row"
                                                                    onClick={() => toggleEditPlanningRow(row.id, false)}
                                                                >
                                                                    <Check className="h-4 w-4" />
                                                                </Button>
                                                            ) : (
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    className="h-8 w-8 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                                                    title="Edit item"
                                                                    onClick={() => toggleEditPlanningRow(row.id, true)}
                                                                >
                                                                    <Pencil className="h-4 w-4" />
                                                                </Button>
                                                            )}
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-8 w-8 text-destructive hover:bg-rose-50 hover:text-destructive"
                                                                title="Delete item"
                                                                onClick={() => deletePlanningRow(row.id)}
                                                            >
                                                                <Trash2 className="h-4 w-4" />
                                                            </Button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                                <tfoot className="border-t-2 border-slate-200 bg-slate-50 tabular-nums">
                                    <tr>
                                        <td colSpan={2} className="px-4 py-3 text-left text-sm font-bold uppercase tracking-wide text-slate-700">
                                            {issueEntries.length > 0 ? `Total Received (${planningItems.length} ${planningItems.length === 1 ? "Item" : "Items"})` : `Grand Total (${planningItems.length} ${planningItems.length === 1 ? "Item" : "Items"})`}
                                        </td>
                                        <td className="px-3 py-3 text-right text-sm font-bold text-slate-900">
                                            {qty(planningTotals.prevQty)}
                                        </td>
                                        <td className="px-3 py-3 text-right text-sm font-bold text-slate-900">
                                            {qty(planningTotals.currQty)}
                                        </td>
                                        <td className="px-3 py-3 text-right text-sm font-bold text-slate-900">
                                            {qty(planningTotals.totalQty)}
                                        </td>
                                        <td className="px-3 py-3 text-right text-sm font-bold text-slate-900 whitespace-nowrap" title="Weighted Average Rate (Total Amount / Total Qty)">
                                            <div>{money(planningTotals.avgRate)}</div>
                                            <span className="block text-[10px] font-medium uppercase text-slate-500">Avg Rate</span>
                                        </td>
                                        <td className="px-3 py-3 text-right text-base font-bold text-slate-900 whitespace-nowrap">
                                            {money(planningTotals.grandAmount)}
                                        </td>
                                        <td />
                                    </tr>
                                    {issueEntries.map((iss, idx) => (
                                        <tr key={`iss-${iss.id || idx}`} className="border-t border-amber-200/70 bg-amber-50/50 text-amber-900">
                                            <td colSpan={4} className="px-4 py-2.5 text-left text-xs font-semibold">
                                                <span>Less: Issued — {iss.issuedTo}</span>
                                                {iss.date && (
                                                    <span className="ml-2 font-normal text-amber-700">
                                                        ({new Date(`${iss.date}T00:00:00`).toLocaleDateString("en-IN")})
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-3 py-2.5 text-right text-sm font-bold text-amber-800">
                                                -{qty(iss.quantity)}
                                            </td>
                                            <td className="px-3 py-2.5 text-right text-sm font-medium text-amber-800 whitespace-nowrap">
                                                {money(iss.rate)}
                                            </td>
                                            <td className="px-3 py-2.5 text-right text-sm font-bold text-amber-800 whitespace-nowrap">
                                                -{money(iss.amount)}
                                            </td>
                                            <td className="px-2 py-2 text-center">
                                                {admin && iss.id && iss.id !== "legacy-issue" && (
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        disabled={deleteIssue.isPending}
                                                        className="h-7 w-7 text-destructive hover:bg-rose-50 hover:text-destructive"
                                                        title="Delete issue and restore quantity to inventory"
                                                        onClick={() => handleDeleteIssue(iss.id, iss.quantity, iss.issuedTo)}
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                    {issueEntries.length > 0 && (
                                        <tr className="border-t-2 border-emerald-200 bg-emerald-50/60">
                                            <td colSpan={2} className="px-4 py-3 text-left text-sm font-bold uppercase tracking-wide text-emerald-900">
                                                Grand Total (Available Stock)
                                            </td>
                                            <td className="px-3 py-3 text-right text-sm font-semibold text-emerald-800">
                                                {qty(planningTotals.netPrevQty)}
                                            </td>
                                            <td className="px-3 py-3 text-right text-sm font-semibold text-emerald-800">
                                                {qty(planningTotals.netCurrQty)}
                                            </td>
                                            <td className="px-3 py-3 text-right text-sm font-bold text-emerald-900">
                                                {qty(planningTotals.availableQty)}
                                            </td>
                                            <td className="px-3 py-3 text-right text-sm font-bold text-emerald-900 whitespace-nowrap" title="Net Average Rate (Net Amount / Available Qty)">
                                                <div>{money(planningTotals.netAvgRate)}</div>
                                                <span className="block text-[10px] font-medium uppercase text-emerald-700">Avg Rate</span>
                                            </td>
                                            <td className="px-3 py-3 text-right text-base font-bold text-emerald-900 whitespace-nowrap">
                                                {money(planningTotals.netAmount)}
                                            </td>
                                            <td />
                                        </tr>
                                    )}
                                </tfoot>
                            </table>
                        </div>
                    </section>
                    <DialogFooter><Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancel</Button>{admin && <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving…" : editing ? "Save Changes" : formMode === "stock" ? "Receive New Stock" : "Save Material"}</Button>}</DialogFooter></form></DialogContent></Dialog>
        <Dialog open={!!issuing} onOpenChange={open => !open && setIssuing(null)}><DialogContent className="max-w-3xl"><DialogHeader><DialogTitle>Issue Material</DialogTitle><DialogDescription>Material information is auto-filled. Only enter the issue transaction details.</DialogDescription></DialogHeader>{issuing && <form noValidate onSubmit={e => { e.preventDefault(); const requested = Number(issue.quantity); if (!requested || requested <= 0) return toast.error("Enter a valid issue quantity."); if (requested > Number(issuing.available_quantity)) return toast.error(`Insufficient stock. Only ${qty(issuing.available_quantity)} units are available.`); if (!issue.issued_to?.trim() && !issue.location?.trim()) return toast.error("Select department/person or enter location."); doIssue.mutate({ ...issue, quantity: requested }); }} className="space-y-5"><div className="grid gap-3 rounded-xl border bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4"><div><span className="text-xs text-muted-foreground">Groups Name</span><p className="font-semibold">{issuing.name}</p></div><div><span className="text-xs text-muted-foreground">Items Name / U/M</span><p>{issuing.stock_item || "—"} · {issuing.uom}</p></div><div><span className="text-xs text-muted-foreground">Available Quantity</span><p className="font-bold text-cyan-700">{qty(issuing.available_quantity)} {issuing.uom}</p></div><div><span className="text-xs text-muted-foreground">Current Average Rate</span><p className="font-bold text-slate-800">{money(issuing.average_rate ?? issuing.rate)}</p></div><div><span className="text-xs text-muted-foreground">Calculated Issue Amount</span><p className="font-bold text-amber-700">{money((Number(issue.quantity) || 0) * Number((issuing.average_rate ?? issuing.rate) || 0))}</p></div><div><span className="text-xs text-muted-foreground">Remaining Stock After Issue</span><p className="font-bold text-emerald-700">{qty(Math.max(0, Number(issuing.available_quantity) - (Number(issue.quantity) || 0)))} · {money(Math.max(0, Number(issuing.available_quantity) - (Number(issue.quantity) || 0)) * Number((issuing.average_rate ?? issuing.rate) || 0))}</p></div><div><span className="text-xs text-muted-foreground">Location</span><p>{issuing.location || "—"}</p></div></div><div className="grid gap-4 md:grid-cols-2"><Field label="Issue Quantity *"><input required autoFocus type="number" min="0.01" step="0.01" value={issue.quantity} onChange={e => setIssue({ ...issue, quantity: e.target.value })} className={input} /></Field><Field label="Required For"><input value={issue.required_for} onChange={e => setIssue({ ...issue, required_for: e.target.value })} className={input} /></Field><Field label="Issued To / Department / Person"><select value={issue.issued_to} onChange={e => setIssue({ ...issue, issued_to: e.target.value })} className={input}><option value="">Select department / person</option><option value="Production Department">Production Department</option><option value="Engineering Workshop">Engineering Workshop</option><option value="Electrical Engineering">Electrical Engineering</option><option value="Administration">Administration</option><option value="Construction / Building">Construction / Building</option><option value="Sites">Sites</option></select></Field><Field label="Location"><input type="text" list="storeitems-dest-locations" placeholder="Enter destination location" value={issue.location || ""} onChange={e => setIssue({ ...issue, location: e.target.value })} className={input} /><datalist id="storeitems-dest-locations">{[...new Set(inventory.map(i => i.location).filter(Boolean))].map(loc => <option key={loc} value={loc} />)}</datalist></Field><Field label="Issue Date"><input type="date" value={issue.issue_date} onChange={e => setIssue({ ...issue, issue_date: e.target.value })} className={input} /></Field></div><Field label="Remarks / Purpose"><textarea value={issue.remarks} onChange={e => setIssue({ ...issue, remarks: e.target.value })} className="mt-1.5 min-h-20 w-full rounded-md border p-3 text-sm" /></Field><DialogFooter><Button type="button" variant="outline" onClick={() => setIssuing(null)}>Cancel</Button><Button type="submit" disabled={doIssue.isPending}>{doIssue.isPending ? "Issuing…" : "Save Issue"}</Button></DialogFooter></form>}</DialogContent></Dialog><HistoryDialog item={viewing} admin={admin} onDeleteIssue={handleDeleteIssue} isDeletingIssue={deleteIssue.isPending} onClose={() => setViewing(null)} /><StockItemsDialog item={stockItemDetails} onClose={() => setStockItemDetails(null)} /><ItemMasterManageDialog open={manageItemsOpen} onOpenChange={setManageItemsOpen} type="STORE" /><UomManageDialog open={manageUomOpen} onOpenChange={setManageUomOpen} type="STORE" />
        <InventoryVerifyDialog open={verifyOpen} onOpenChange={setVerifyOpen} isSuperAdmin={isSuperAdmin} /><StoreStockStatusDialog open={stockStatusOpen} onOpenChange={setStockStatusOpen} fallbackItems={inventory} /><AllIssueHistoryDialog open={allHistoryOpen} admin={admin} onDeleteIssue={handleDeleteIssue} isDeletingIssue={deleteIssue.isPending} onClose={() => setAllHistoryOpen(false)} />
        <VendorPODialog
            data={vendorPOsModal}
            onClose={() => setVendorPOsModal(null)}
            onNavigate={(poNum, grpName) => {
                navigate(`/store-purchase/materials-received?search=${encodeURIComponent(poNum)}&from=inventory&group=${encodeURIComponent(grpName)}`);
            }}
        />
    </main>;
}

