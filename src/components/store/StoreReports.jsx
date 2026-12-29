import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, BarChart3, Calendar, ChevronDown, ChevronUp, ChevronRight, Boxes, Download, ExternalLink, Eye, FileText, PackageCheck, Search, TrendingDown, TrendingUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchItemMasterList, fetchStoreMaterialReceipts, fetchStoreWorkOrders, resolveFileUrl } from "@/lib/api";
import GroupWiseStockReport from "./GroupWiseStockReport";
import GatePassReportPanel from "./GatePassReportPanel";
import ItemPurchasePriceAnalysis from "./ItemPurchasePriceAnalysis";
import PurchaseOrderSheet from "./PurchaseOrderSheet";
import StoreWorkOrderSheet from "./StoreWorkOrderSheet";
import { POQuantitySummary, ReceivedMaterialsSection } from "./StorePurchaseOrders";

const qty = value => Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
const money = value => `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Card({ label, value, detail, icon: Icon, color }) {
    return (
        <div className="rounded-xl border bg-white p-5 shadow-card">
            <div className="flex gap-3">
                <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${color}`}>
                    <Icon className="h-5 w-5" />
                </div>
                <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
                    <p className="mt-0.5 text-2xl font-bold">{value}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>
                </div>
            </div>
        </div>
    );
}

const csv = (filename, rows) => {
    const value = x => `"${String(x ?? "").replaceAll('"', '""')}"`;
    const text = rows.map(row => row.map(value).join(",")).join("\n");
    const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
};

export default function StoreReports({ inventory = [], orders = [], admin = false }) {
    const [tab, setTab] = useState("group-wise-stock");
    const [search, setSearch] = useState("");
    const [poStatusFilter, setPoStatusFilter] = useState("all");
    const [poDateFrom, setPoDateFrom] = useState("");
    const [poDateTo, setPoDateTo] = useState("");
    const [showPoSummary, setShowPoSummary] = useState(true);
    const [woStatusFilter, setWoStatusFilter] = useState("all");
    const [woDateFrom, setWoDateFrom] = useState("");
    const [woDateTo, setWoDateTo] = useState("");
    const [showWoSummary, setShowWoSummary] = useState(true);
    const [viewPoOrder, setViewPoOrder] = useState(null);
    const [viewWoOrder, setViewWoOrder] = useState(null);
    const { data: workOrders = [] } = useQuery({
        queryKey: ["store-work-orders"],
        queryFn: fetchStoreWorkOrders,
    });
    const { data: itemMasterList = [] } = useQuery({
        queryKey: ["item-master", "STORE"],
        queryFn: () => fetchItemMasterList("STORE"),
    });
    const [expandedRows, setExpandedRows] = useState({}); // track which vendor+po rows are expanded
    const [expandedStockGroups, setExpandedStockGroups] = useState(new Set()); // track expanded stock valuation groups

    const toggleStockGroup = (groupName) => {
        setExpandedStockGroups(prev => {
            const next = new Set(prev);
            if (next.has(groupName)) {
                next.delete(groupName);
            } else {
                next.add(groupName);
            }
            return next;
        });
    };

    const totals = useMemo(() => ({
        stock: inventory.reduce((sum, x) => sum + Number(x.available_quantity || 0), 0),
        value: inventory.reduce((sum, x) => sum + Number(x.remaining_stock_amount || 0), 0),
        issued: inventory.reduce((sum, x) => sum + Number(x.issued_quantity || 0), 0),
        low: inventory.filter(x => x.status !== "In Stock").length,
        poValue: orders.reduce((sum, x) => sum + Number(x.grand_total || x.subtotal || 0), 0)
    }), [inventory, orders]);

    const stockRows = inventory.filter(x => `${x.name} ${x.stock_item || ""} ${x.location || ""}`.toLowerCase().includes(search.toLowerCase()));

    const groupedStock = useMemo(() => {
        const map = new Map();
        stockRows.forEach(item => {
            const groupName = (item.name || "").trim() || "Uncategorized";
            if (!map.has(groupName)) {
                map.set(groupName, {
                    groupName,
                    items: [],
                    totalItems: 0,
                    totalReceived: 0,
                    issued: 0,
                    available: 0,
                    totalValue: 0,
                    inStockCount: 0,
                    lowStockCount: 0,
                    outOfStockCount: 0,
                    hasOutOfStock: false,
                    hasLowStock: false,
                });
            }
            const g = map.get(groupName);
            g.items.push(item);
            g.totalItems += 1;
            g.totalReceived += Number(item.total_quantity || 0);
            g.issued += Number(item.issued_quantity || 0);
            g.available += Number(item.available_quantity || 0);
            g.totalValue += Number(item.remaining_stock_amount || 0);
            if (item.status === "Out of Stock") {
                g.hasOutOfStock = true;
                g.outOfStockCount += 1;
            } else if (item.status === "Low Stock") {
                g.hasLowStock = true;
                g.lowStockCount += 1;
            } else {
                g.inStockCount += 1;
            }
        });

        return Array.from(map.values()).map(g => ({
            ...g,
            status: g.hasOutOfStock ? "Out of Stock" : g.hasLowStock ? "Low Stock" : "In Stock"
        }));
    }, [stockRows]);
    const alerts = stockRows.filter(x => x.status !== "In Stock");
    const consumption = stockRows.filter(x => Number(x.issued_quantity) > 0);

    const { data: allReceipts = [] } = useQuery({ queryKey: ["store-material-receipts"], queryFn: fetchStoreMaterialReceipts });

    // Supplier Purchases: Vendor+PO grouped rows (items as dropdown list)
    const supplierPurchaseRows = useMemo(() => {
        const q = search.toLowerCase();
        const poMap = new Map();
        allReceipts.forEach(receipt => {
            const poOrder = orders.find(o => String(o.id) === String(receipt.order_id) || (receipt.order_number && o.order_number === receipt.order_number));
            const key = `${receipt.vendor_name || poOrder?.supplier || ""}__${receipt.order_number || receipt.order_id || ""}`;
            const amountPaid = Number(receipt.amount_paid || 0);
            const invoiceTotal = Number(receipt.invoice_total || 0);
            const pending = Math.max(0, invoiceTotal - amountPaid);
            const comp = receipt.company || poOrder?.company || "RE-Bar Couplers India Private Limited";
            const existing = poMap.get(key) || {
                vendor: receipt.vendor_name || poOrder?.supplier || "—",
                po_number: receipt.order_number || poOrder?.order_number || "—",
                company: comp,
                items: [], // { name, po_qty, received_qty, value }
                value: invoiceTotal > 0 ? invoiceTotal : Number(poOrder?.grand_total || 0),
                po_qty: 0,
                received_qty: 0,
                amount_paid: amountPaid,
                amount_pending: pending,
                payment_status: receipt.payment_status || (pending <= 0 && amountPaid > 0 ? "Paid" : amountPaid > 0 ? "Partially Paid" : "Unpaid"),
            };
            if (!existing.company && comp) {
                existing.company = comp;
            }
            (receipt.lines || []).forEach(line => {
                const poItem = (poOrder?.items || []).find(i => i.item_description === line.item_description);
                const lineAmt = Number(line.amount || (Number(line.received_quantity || 0) * Number(line.unit_rate || 0)) || poItem?.amount || 0);
                existing.received_qty += Number(line.received_quantity || 0);
                existing.po_qty += Number(poItem?.quantity || 0);
                const existItem = existing.items.find(it => it.name === line.item_description);
                if (existItem) {
                    existItem.received_qty += Number(line.received_quantity || 0);
                    existItem.po_qty += Number(poItem?.quantity || 0);
                    existItem.value += lineAmt;
                } else {
                    existing.items.push({
                        name: line.item_description || "—",
                        po_qty: Number(poItem?.quantity || 0),
                        received_qty: Number(line.received_quantity || 0),
                        value: lineAmt,
                    });
                }
            });
            poMap.set(key, existing);
        });
        const rows = [];
        poMap.forEach(row => {
            if (!q || `${row.vendor} ${row.po_number} ${row.company || ""} ${row.items.map(i => i.name).join(" ")}`.toLowerCase().includes(q)) {
                rows.push(row);
            }
        });
        return rows;
    }, [allReceipts, orders, search]);

    // supplierPoRows not needed anymore (table is unified)
    // const supplierPoRows = supplierPurchaseRows;

    const poStatusRows = useMemo(() => {
        const q = search.trim().toLowerCase();
        return (orders || []).map((o) => {
            const items = Array.isArray(o.items) ? o.items : [];
            const poQty = items.length > 0
                ? items.reduce((sum, it) => sum + Number(it.quantity || 0), 0)
                : Number(o.quantity || 0);
            const receivedQty = Number(o.received_quantity || 0);
            const isShortClosed = Boolean(o.short_closed || o.status === "Short Closed");
            const isCompleted = !isShortClosed && (o.status === "Completed" || (poQty > 0 && receivedQty >= poQty));
            const category = isShortClosed ? "short_closed" : isCompleted ? "completed" : "pending";
            const categoryLabel = isShortClosed ? "Short Closed PO" : isCompleted ? "Complete PO" : "Pending PO";
            const pendingQty = isShortClosed ? 0 : Math.max(0, poQty - receivedQty);
            const itemSummary = items.length > 0
                ? items.map((it) => it.item_description || it.item_name || it.name).filter(Boolean).join(", ")
                : (o.item_name || "—");
            const uniqueUoms = Array.from(new Set(
                (items.length > 0 ? items.map((it) => (it.uom || it.unit || "").trim()) : [(o.uom || "").trim()])
                    .filter(Boolean)
            ));
            const uom = uniqueUoms.length === 1 ? uniqueUoms[0] : uniqueUoms.join("/");
            const matchedReceipts = (Array.isArray(o.material_receipts) && o.material_receipts.length > 0)
                ? o.material_receipts
                : allReceipts.filter((r) => String(r.order_id) === String(o.id) || (o.order_number && r.order_number === o.order_number));
            const uploadedFiles = matchedReceipts
                .filter((r) => r.bill_file_url)
                .map((r, rIdx) => ({
                    id: r.id || rIdx,
                    url: r.bill_file_url,
                    invoice_number: r.invoice_number || `Receipt #${rIdx + 1}`,
                    invoice_date: r.invoice_date || "",
                }));
            return {
                ...o,
                material_receipts: matchedReceipts,
                uploadedFiles,
                poQty,
                receivedQty,
                pendingQty,
                uom,
                category,
                categoryLabel,
                itemSummary,
            };
        }).filter((row) => {
            const rawDate = row.po_date || row.created_at || "";
            const rowDate = rawDate ? String(rawDate).slice(0, 10) : "";
            if (poDateFrom && (!rowDate || rowDate < poDateFrom)) return false;
            if (poDateTo && (!rowDate || rowDate > poDateTo)) return false;
            if (!q) return true;
            return `${row.order_number || ""} ${row.supplier || ""} ${row.company || ""} ${row.itemSummary || ""} ${row.status || ""} ${row.short_closed_reason || ""}`
                .toLowerCase()
                .includes(q);
        });
    }, [orders, allReceipts, search, poDateFrom, poDateTo]);

    const poStatusCounts = useMemo(() => ({
        all: poStatusRows.length,
        completed: poStatusRows.filter((r) => r.category === "completed").length,
        pending: poStatusRows.filter((r) => r.category === "pending").length,
        short_closed: poStatusRows.filter((r) => r.category === "short_closed").length,
    }), [poStatusRows]);

    const filteredPoStatusRows = useMemo(() => {
        if (poStatusFilter === "all") return poStatusRows;
        return poStatusRows.filter((r) => r.category === poStatusFilter);
    }, [poStatusRows, poStatusFilter]);

    const poSummary = useMemo(() => {
        const rows = filteredPoStatusRows;
        const totalPoQty = rows.reduce((sum, r) => sum + Number(r.poQty || 0), 0);
        const totalReceivedQty = rows.reduce((sum, r) => sum + Number(r.receivedQty || 0), 0);
        const totalPendingQty = rows.reduce((sum, r) => sum + Number(r.pendingQty || 0), 0);
        const totalGrandAmount = rows.reduce((sum, r) => sum + Number(r.grand_total || 0), 0);
        if (rows.length === 0) {
            return {
                highestPo: null,
                lowestPo: null,
                totalPoQty,
                totalReceivedQty,
                totalPendingQty,
                totalGrandAmount,
            };
        }
        const highestPo = rows.reduce((best, cur) =>
            Number(cur.grand_total || 0) > Number(best.grand_total || 0) ? cur : best
        , rows[0]);
        const positiveRows = rows.filter((r) => Number(r.grand_total || 0) > 0);
        const lowSource = positiveRows.length > 0 ? positiveRows : rows;
        const lowestPo = lowSource.reduce((best, cur) =>
            Number(cur.grand_total || 0) < Number(best.grand_total || 0) ? cur : best
        , lowSource[0]);
        return {
            highestPo,
            lowestPo,
            totalPoQty,
            totalReceivedQty,
            totalPendingQty,
            totalGrandAmount,
        };
    }, [filteredPoStatusRows]);

    const woStatusRows = useMemo(() => {
        const q = search.trim().toLowerCase();
        const now = new Date();
        const todayYmd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        return (workOrders || []).map((w) => {
            const isShortClosed = Boolean(w.short_closed || w.status === "Short Closed");
            const compDate = w.completion_date ? String(w.completion_date).slice(0, 10) : null;
            const isApproved = ["Finally Approved", "Approved", "Final Approved", "Completed"].includes(w.status);
            const isCompleted = !isShortClosed && isApproved && Boolean(w.status === "Completed" || (compDate && todayYmd > compDate));
            const category = isShortClosed ? "short_closed" : isCompleted ? "completed" : "processing";
            const categoryLabel = isShortClosed ? "Short Closed WO" : isCompleted ? "Complete WO" : "Processing WO";
            const workSummary = [w.title || "HYDRA WORK ORDER", w.hydra_capacity].filter(Boolean).join(" · ");
            const uploadedFiles = w.bill_file_url
                ? [{
                    id: w.id || 0,
                    url: w.bill_file_url,
                    label: "Work Order Bill",
                    uploaded_at: w.bill_uploaded_at || w.wo_date || "",
                }]
                : [];
            return {
                ...w,
                uploadedFiles,
                category,
                categoryLabel,
                workSummary,
            };
        }).filter((row) => {
            const rawDate = row.wo_date || row.created_at || "";
            const rowDate = rawDate ? String(rawDate).slice(0, 10) : "";
            if (woDateFrom && (!rowDate || rowDate < woDateFrom)) return false;
            if (woDateTo && (!rowDate || rowDate > woDateTo)) return false;
            if (!q) return true;
            return `${row.order_number || ""} ${row.vendor_name || ""} ${row.company || ""} ${row.workSummary || ""} ${row.status || ""} ${row.short_closed_reason || ""}`
                .toLowerCase()
                .includes(q);
        });
    }, [workOrders, search, woDateFrom, woDateTo]);

    const woStatusCounts = useMemo(() => ({
        all: woStatusRows.length,
        completed: woStatusRows.filter((r) => r.category === "completed").length,
        processing: woStatusRows.filter((r) => r.category === "processing").length,
        short_closed: woStatusRows.filter((r) => r.category === "short_closed").length,
    }), [woStatusRows]);

    const filteredWoStatusRows = useMemo(() => {
        if (woStatusFilter === "all") return woStatusRows;
        return woStatusRows.filter((r) => r.category === woStatusFilter);
    }, [woStatusRows, woStatusFilter]);

    const woSummary = useMemo(() => {
        const rows = filteredWoStatusRows;
        const totalGrandAmount = rows.reduce((sum, r) => sum + Number(r.total_amount || 0), 0);
        if (rows.length === 0) {
            return {
                highestWo: null,
                lowestWo: null,
                totalGrandAmount,
            };
        }
        const highestWo = rows.reduce((best, cur) =>
            Number(cur.total_amount || 0) > Number(best.total_amount || 0) ? cur : best
        , rows[0]);
        const positiveRows = rows.filter((r) => Number(r.total_amount || 0) > 0);
        const lowSource = positiveRows.length > 0 ? positiveRows : rows;
        const lowestWo = lowSource.reduce((best, cur) =>
            Number(cur.total_amount || 0) < Number(best.total_amount || 0) ? cur : best
        , lowSource[0]);
        return {
            highestWo,
            lowestWo,
            totalGrandAmount,
        };
    }, [filteredWoStatusRows]);

    const exportCurrent = () => {
        if (tab === "po-status") {
            csv("po-status-report.csv", [
                ["S.No.", "PO No.", "Company", "Vendor", "PO Date", "Items", "PO Qty", "Received Qty", "Pending Qty", "Grand Total", "PO Status", "Approval / Workflow Status", "Short Close Reason"],
                ...filteredPoStatusRows.map((r, i) => [
                    i + 1,
                    r.order_number,
                    (r.company || "").toLowerCase().includes("jbec") ? "JBEC" : "RE-Bar",
                    r.supplier,
                    r.po_date || r.created_at || "",
                    r.itemSummary,
                    r.poQty,
                    r.receivedQty,
                    r.pendingQty,
                    r.grand_total || 0,
                    r.categoryLabel,
                    r.status,
                    r.short_closed_reason || "",
                ]),
                [
                    "",
                    "TOTAL",
                    "",
                    "",
                    "",
                    `${filteredPoStatusRows.length} POs`,
                    poSummary.totalPoQty,
                    poSummary.totalReceivedQty,
                    poSummary.totalPendingQty,
                    poSummary.totalGrandAmount,
                    "",
                    "",
                    "",
                ],
            ]);
        } else if (tab === "wo-status") {
            csv("wo-status-report.csv", [
                ["S.No.", "WO No.", "Company", "Vendor", "WO Date", "Work", "Start Date", "Completion Date", "Grand Total", "WO Status", "Approval / Workflow Status", "Short Close Reason"],
                ...filteredWoStatusRows.map((r, i) => [
                    i + 1,
                    r.order_number,
                    (r.company || "").toLowerCase().includes("jbec") ? "JBEC" : "RE-Bar",
                    r.vendor_name,
                    r.wo_date || r.created_at || "",
                    r.workSummary,
                    r.work_start_date || "",
                    r.completion_date || "",
                    r.total_amount || 0,
                    r.categoryLabel,
                    r.status,
                    r.short_closed_reason || "",
                ]),
                [
                    "",
                    "TOTAL",
                    "",
                    "",
                    "",
                    `${filteredWoStatusRows.length} WOs`,
                    "",
                    "",
                    woSummary.totalGrandAmount,
                    "",
                    "",
                    "",
                ],
            ]);
        }
    };

    const tabs = [
        { id: "group-wise-stock", label: "Group Wise Stock Report" },
        { id: "daily-wise-report", label: "Daily Monitoring Stock" },
        { id: "po-status", label: "View PO Status" },
        { id: "wo-status", label: "View WO Status" },
        { id: "gate-pass-status", label: "View Gate Pass Status" },
        { id: "item-price-analysis", label: "Item Purchase Price Analysis" },
    ];

    return (
        <main className="min-h-[calc(100vh-4rem)] w-full bg-white px-4 py-7 sm:px-6 lg:px-8">
            <div className="w-full">
                {/* Header */}
                <div className="flex flex-col gap-4 text-center sm:flex-row sm:items-end sm:justify-between sm:text-left">
                    <div className="sm:pl-0">
                        <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">Store Reports</h1>
                        <p className="mt-2 text-sm text-muted-foreground">Stock, valuation, material consumption and purchase analysis.</p>
                    </div>
                    {tab !== "group-wise-stock" && tab !== "daily-wise-report" && tab !== "gate-pass-status" && tab !== "item-price-analysis" && (
                        <Button onClick={exportCurrent}>
                            <Download className="mr-2 h-4 w-4" />
                            Export Current Report
                        </Button>
                    )}
                </div>

                {/* Main Tabs Container */}
                <section className="mt-5 rounded-xl border bg-white shadow-card">
                    <div className="flex flex-col gap-4 border-b p-5 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex flex-wrap gap-1.5 rounded-lg border border-slate-300 bg-slate-200/90 p-1.5">
                            {tabs.map(x => (
                                <button
                                    key={x.id}
                                    onClick={() => setTab(x.id)}
                                    className={`rounded-md px-3.5 py-2 text-sm font-semibold transition ${
                                        tab === x.id
                                            ? "bg-slate-900 text-white shadow-sm"
                                            : "text-slate-800 hover:bg-slate-300/70 hover:text-slate-950"
                                    }`}
                                >
                                    {x.label}
                                </button>
                            ))}
                        </div>

                        {tab !== "group-wise-stock" && tab !== "daily-wise-report" && tab !== "item-price-analysis" && (
                            <div className="relative w-full lg:w-80">
                                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <input
                                    value={search}
                                    onChange={e => setSearch(e.target.value)}
                                    placeholder="Search current report..."
                                    className="h-10 w-full rounded-lg border bg-slate-50 pl-9 pr-3 text-sm"
                                />
                            </div>
                        )}
                    </div>

                    {tab === "group-wise-stock" && <GroupWiseStockReport />}
                    {tab === "daily-wise-report" && <GroupWiseStockReport mode="daily" admin={admin} />}

                    {tab === "po-status" && (
                        <div className="p-4 sm:p-5 space-y-4">
                            {/* Summary Filter Buttons + Date Range Filter */}
                            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowPoSummary((v) => !v)}
                                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                                            showPoSummary
                                                ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                                                : "border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100"
                                        }`}
                                    >
                                        <BarChart3 className="h-3.5 w-3.5" />
                                        <span>PO Summary</span>
                                    </button>

                                    {[
                                        { id: "all", label: "All POs", count: poStatusCounts.all, activeCls: "border-slate-900 bg-slate-900 text-white", idleCls: "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100" },
                                        { id: "completed", label: "Complete PO", count: poStatusCounts.completed, activeCls: "border-emerald-600 bg-emerald-600 text-white", idleCls: "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" },
                                        { id: "pending", label: "Pending PO", count: poStatusCounts.pending, activeCls: "border-blue-600 bg-blue-600 text-white", idleCls: "border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100" },
                                        { id: "short_closed", label: "Short Closed PO", count: poStatusCounts.short_closed, activeCls: "border-amber-600 bg-amber-600 text-white", idleCls: "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100" },
                                    ].map((f) => {
                                        const active = poStatusFilter === f.id;
                                        return (
                                            <button
                                                key={f.id}
                                                type="button"
                                                onClick={() => setPoStatusFilter(f.id)}
                                                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${active ? f.activeCls : f.idleCls}`}
                                            >
                                                <span>{f.label}</span>
                                                <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${active ? "bg-white/20 text-white" : "bg-white text-slate-800"}`}>
                                                    {f.count}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                                        <Calendar className="h-3.5 w-3.5 text-slate-500" />
                                        <span>From</span>
                                        <input
                                            type="date"
                                            value={poDateFrom}
                                            onChange={(e) => setPoDateFrom(e.target.value)}
                                            className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800 focus:border-slate-500 focus:outline-none"
                                        />
                                    </div>
                                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                                        <span>To</span>
                                        <input
                                            type="date"
                                            value={poDateTo}
                                            onChange={(e) => setPoDateTo(e.target.value)}
                                            className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800 focus:border-slate-500 focus:outline-none"
                                        />
                                    </div>
                                    {(poDateFrom || poDateTo) && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setPoDateFrom("");
                                                setPoDateTo("");
                                            }}
                                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                                            title="Clear date filter"
                                        >
                                            <X className="h-3.5 w-3.5" />
                                            Clear
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* PO Summary: Highest & Lowest Amount PO */}
                            {showPoSummary && (
                                <div className="grid gap-3 md:grid-cols-2">
                                    <button
                                        type="button"
                                        disabled={!poSummary.highestPo}
                                        onClick={() => poSummary.highestPo && setViewPoOrder(poSummary.highestPo)}
                                        className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-left transition hover:bg-emerald-50 disabled:opacity-60"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white">
                                                <TrendingUp className="h-5 w-5" />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                                                    Highest Amount PO
                                                </p>
                                                {poSummary.highestPo ? (
                                                    <p className="truncate text-sm font-semibold text-slate-900">
                                                        {poSummary.highestPo.order_number}
                                                        <span className="ml-1.5 text-xs font-normal text-slate-600">
                                                            · {poSummary.highestPo.supplier || "—"}
                                                        </span>
                                                    </p>
                                                ) : (
                                                    <p className="text-sm text-slate-500">No PO found</p>
                                                )}
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="text-lg font-extrabold tabular-nums text-emerald-900">
                                                {poSummary.highestPo ? money(poSummary.highestPo.grand_total) : "—"}
                                            </p>
                                            {poSummary.highestPo && (poSummary.highestPo.po_date || poSummary.highestPo.created_at) && (
                                                <p className="text-[11px] text-emerald-700">
                                                    {new Date(poSummary.highestPo.po_date || poSummary.highestPo.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                                                </p>
                                            )}
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        disabled={!poSummary.lowestPo}
                                        onClick={() => poSummary.lowestPo && setViewPoOrder(poSummary.lowestPo)}
                                        className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-left transition hover:bg-amber-50 disabled:opacity-60"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-amber-500 text-white">
                                                <TrendingDown className="h-5 w-5" />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                                                    Lowest Amount PO
                                                </p>
                                                {poSummary.lowestPo ? (
                                                    <p className="truncate text-sm font-semibold text-slate-900">
                                                        {poSummary.lowestPo.order_number}
                                                        <span className="ml-1.5 text-xs font-normal text-slate-600">
                                                            · {poSummary.lowestPo.supplier || "—"}
                                                        </span>
                                                    </p>
                                                ) : (
                                                    <p className="text-sm text-slate-500">No PO found</p>
                                                )}
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="text-lg font-extrabold tabular-nums text-amber-900">
                                                {poSummary.lowestPo ? money(poSummary.lowestPo.grand_total) : "—"}
                                            </p>
                                            {poSummary.lowestPo && (poSummary.lowestPo.po_date || poSummary.lowestPo.created_at) && (
                                                <p className="text-[11px] text-amber-700">
                                                    {new Date(poSummary.lowestPo.po_date || poSummary.lowestPo.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                                                </p>
                                            )}
                                        </div>
                                    </button>
                                </div>
                            )}

                            {/* PO Status Table */}
                            <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-18rem)] rounded-lg border border-slate-200">
                                <table className="w-full min-w-[1050px] text-sm">
                                    <thead className="sticky top-0 z-20 bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500 shadow-[0_1px_0_0_hsl(var(--border))]">
                                        <tr>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-3 py-3 w-12 text-center">S.No.</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3">PO No.</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3">Vendor Name</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3">PO Date</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 min-w-[220px]">Items</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">PO Qty</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Received Qty</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Pending Qty</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Grand Total</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-center">Action</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-center">PO Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {filteredPoStatusRows.length > 0 ? filteredPoStatusRows.map((row, idx) => (
                                            <tr
                                                key={row.id || idx}
                                                onClick={() => setViewPoOrder(row)}
                                                title="Click to view PO details, materials received & uploaded files"
                                                className="cursor-pointer transition-colors hover:bg-cyan-50/40"
                                            >
                                                <td className="px-3 py-3.5 text-center text-muted-foreground">{idx + 1}</td>
                                                <td className="px-4 py-3.5">
                                                    <div className="flex flex-col items-start gap-1">
                                                        <button
                                                            type="button"
                                                            onClick={() => setViewPoOrder(row)}
                                                            title="Click to view PO details & materials received"
                                                            className="font-semibold text-cyan-700 hover:text-cyan-900 hover:underline cursor-pointer text-left whitespace-nowrap"
                                                        >
                                                            {row.order_number}
                                                        </button>
                                                        {row.company && (
                                                            <span
                                                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide border ${
                                                                    row.company.toLowerCase().includes("jbec")
                                                                        ? "bg-red-50 text-red-700 border-red-200"
                                                                        : "bg-blue-50 text-blue-700 border-blue-200"
                                                                }`}
                                                            >
                                                                {row.company.toLowerCase().includes("jbec") ? "JBEC" : "RE-Bar"}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3.5 font-semibold text-slate-900">{row.supplier || "—"}</td>
                                                <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-600">
                                                    {(row.po_date || row.created_at)
                                                        ? new Date(row.po_date || row.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
                                                        : "—"}
                                                </td>
                                                <td className="px-4 py-3.5 text-xs text-slate-700 max-w-[260px] truncate" title={row.itemSummary}>
                                                    {row.itemSummary}
                                                </td>
                                                <td className="px-4 py-3.5 text-right font-semibold text-slate-700 whitespace-nowrap">
                                                    {qty(row.poQty)}
                                                    {row.uom && <span className="ml-1 text-xs font-normal text-slate-500">{row.uom}</span>}
                                                </td>
                                                <td className="px-4 py-3.5 text-right font-bold text-emerald-700 whitespace-nowrap">
                                                    {qty(row.receivedQty)}
                                                    {row.uom && <span className="ml-1 text-xs font-normal text-emerald-600">{row.uom}</span>}
                                                </td>
                                                <td className="px-4 py-3.5 text-right font-bold text-amber-700 whitespace-nowrap">
                                                    {qty(row.pendingQty)}
                                                    {row.uom && <span className="ml-1 text-xs font-normal text-amber-600">{row.uom}</span>}
                                                </td>
                                                <td className="px-4 py-3.5 text-right font-bold text-slate-900 whitespace-nowrap">{money(row.grand_total)}</td>
                                                <td className="px-4 py-3.5 text-center">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="icon"
                                                            className="h-8 w-8 border-cyan-200 bg-cyan-50/70 text-cyan-700 hover:bg-cyan-100 hover:text-cyan-900"
                                                            title="View PO Details & Materials Received"
                                                            onClick={() => setViewPoOrder(row)}
                                                        >
                                                            <Eye className="h-4 w-4" />
                                                        </Button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setViewPoOrder(row)}
                                                            title={`${row.uploadedFiles.length} ${row.uploadedFiles.length === 1 ? "file" : "files"} uploaded against this PO — click to view details`}
                                                            className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-semibold transition ${
                                                                row.uploadedFiles.length > 0
                                                                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                                                    : "border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100"
                                                            }`}
                                                        >
                                                            <FileText className="h-3.5 w-3.5" />
                                                            <span>{row.uploadedFiles.length} {row.uploadedFiles.length === 1 ? "File" : "Files"}</span>
                                                        </button>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3.5 text-center">
                                                    <div className="flex flex-col items-center gap-1">
                                                        <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                                            row.category === "completed"
                                                                ? "bg-emerald-100 text-emerald-800"
                                                                : row.category === "short_closed"
                                                                    ? "bg-amber-100 text-amber-800"
                                                                    : "bg-blue-100 text-blue-800"
                                                        }`}>
                                                            {row.categoryLabel}
                                                        </span>
                                                        {row.category === "short_closed" && row.short_closed_reason && (
                                                            <span className="max-w-[180px] truncate text-[10px] text-amber-700" title={row.short_closed_reason}>
                                                                Reason: {row.short_closed_reason}
                                                            </span>
                                                        )}
                                                        {row.category === "pending" && row.status && (
                                                            <span className="text-[10px] text-slate-500">
                                                                {row.status}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )) : (
                                            <tr>
                                                <td colSpan="11" className="p-12 text-center text-muted-foreground">
                                                    No Purchase Orders found for this status.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                    {filteredPoStatusRows.length > 0 && (
                                        <tfoot className="sticky bottom-0 z-10 bg-slate-100 font-bold text-slate-900 shadow-[0_-1px_0_0_#cbd5e1]">
                                            <tr className="border-t-2 border-slate-300">
                                                <td colSpan={5} className="px-4 py-3 text-right text-xs font-extrabold uppercase tracking-wider text-slate-700">
                                                    Total ({filteredPoStatusRows.length} {filteredPoStatusRows.length === 1 ? "PO" : "POs"})
                                                </td>
                                                <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-slate-900">
                                                    {qty(poSummary.totalPoQty)}
                                                </td>
                                                <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-emerald-700">
                                                    {qty(poSummary.totalReceivedQty)}
                                                </td>
                                                <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-amber-700">
                                                    {qty(poSummary.totalPendingQty)}
                                                </td>
                                                <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-[#8B0000]">
                                                    {money(poSummary.totalGrandAmount)}
                                                </td>
                                                <td colSpan={2}></td>
                                            </tr>
                                        </tfoot>
                                    )}
                                </table>
                            </div>
                        </div>
                    )}

                    {tab === "wo-status" && (
                        <div className="p-4 sm:p-5 space-y-4">
                            <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                                <div className="flex flex-wrap items-center gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setShowWoSummary((v) => !v)}
                                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                                            showWoSummary
                                                ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                                                : "border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100"
                                        }`}
                                    >
                                        <BarChart3 className="h-3.5 w-3.5" />
                                        <span>WO Summary</span>
                                    </button>

                                    {[
                                        { id: "all", label: "All WOs", count: woStatusCounts.all, activeCls: "border-slate-900 bg-slate-900 text-white", idleCls: "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100" },
                                        { id: "completed", label: "Complete WO", count: woStatusCounts.completed, activeCls: "border-emerald-600 bg-emerald-600 text-white", idleCls: "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" },
                                        { id: "processing", label: "Processing WO", count: woStatusCounts.processing, activeCls: "border-blue-600 bg-blue-600 text-white", idleCls: "border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100" },
                                        { id: "short_closed", label: "Short Closed WO", count: woStatusCounts.short_closed, activeCls: "border-amber-600 bg-amber-600 text-white", idleCls: "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100" },
                                    ].map((f) => {
                                        const active = woStatusFilter === f.id;
                                        return (
                                            <button
                                                key={f.id}
                                                type="button"
                                                onClick={() => setWoStatusFilter(f.id)}
                                                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${active ? f.activeCls : f.idleCls}`}
                                            >
                                                <span>{f.label}</span>
                                                <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${active ? "bg-white/20 text-white" : "bg-white text-slate-800"}`}>
                                                    {f.count}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                                        <Calendar className="h-3.5 w-3.5 text-slate-500" />
                                        <span>From</span>
                                        <input
                                            type="date"
                                            value={woDateFrom}
                                            onChange={(e) => setWoDateFrom(e.target.value)}
                                            className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800 focus:border-slate-500 focus:outline-none"
                                        />
                                    </div>
                                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                                        <span>To</span>
                                        <input
                                            type="date"
                                            value={woDateTo}
                                            onChange={(e) => setWoDateTo(e.target.value)}
                                            className="h-8 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-800 focus:border-slate-500 focus:outline-none"
                                        />
                                    </div>
                                    {(woDateFrom || woDateTo) && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setWoDateFrom("");
                                                setWoDateTo("");
                                            }}
                                            className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                                            title="Clear date filter"
                                        >
                                            <X className="h-3.5 w-3.5" />
                                            Clear
                                        </button>
                                    )}
                                </div>
                            </div>

                            {showWoSummary && (
                                <div className="grid gap-3 md:grid-cols-2">
                                    <button
                                        type="button"
                                        disabled={!woSummary.highestWo}
                                        onClick={() => woSummary.highestWo && setViewWoOrder(woSummary.highestWo)}
                                        className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-left transition hover:bg-emerald-50 disabled:opacity-60"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-emerald-600 text-white">
                                                <TrendingUp className="h-5 w-5" />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                                                    Highest Amount WO
                                                </p>
                                                {woSummary.highestWo ? (
                                                    <p className="truncate text-sm font-semibold text-slate-900">
                                                        {woSummary.highestWo.order_number}
                                                        <span className="ml-1.5 text-xs font-normal text-slate-600">
                                                            · {woSummary.highestWo.vendor_name || "—"}
                                                        </span>
                                                    </p>
                                                ) : (
                                                    <p className="text-sm text-slate-500">No WO found</p>
                                                )}
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="text-lg font-extrabold tabular-nums text-emerald-900">
                                                {woSummary.highestWo ? money(woSummary.highestWo.total_amount) : "—"}
                                            </p>
                                            {woSummary.highestWo && (woSummary.highestWo.wo_date || woSummary.highestWo.created_at) && (
                                                <p className="text-[11px] text-emerald-700">
                                                    {new Date(woSummary.highestWo.wo_date || woSummary.highestWo.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                                                </p>
                                            )}
                                        </div>
                                    </button>

                                    <button
                                        type="button"
                                        disabled={!woSummary.lowestWo}
                                        onClick={() => woSummary.lowestWo && setViewWoOrder(woSummary.lowestWo)}
                                        className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-left transition hover:bg-amber-50 disabled:opacity-60"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-amber-500 text-white">
                                                <TrendingDown className="h-5 w-5" />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                                                    Lowest Amount WO
                                                </p>
                                                {woSummary.lowestWo ? (
                                                    <p className="truncate text-sm font-semibold text-slate-900">
                                                        {woSummary.lowestWo.order_number}
                                                        <span className="ml-1.5 text-xs font-normal text-slate-600">
                                                            · {woSummary.lowestWo.vendor_name || "—"}
                                                        </span>
                                                    </p>
                                                ) : (
                                                    <p className="text-sm text-slate-500">No WO found</p>
                                                )}
                                            </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <p className="text-lg font-extrabold tabular-nums text-amber-900">
                                                {woSummary.lowestWo ? money(woSummary.lowestWo.total_amount) : "—"}
                                            </p>
                                            {woSummary.lowestWo && (woSummary.lowestWo.wo_date || woSummary.lowestWo.created_at) && (
                                                <p className="text-[11px] text-amber-700">
                                                    {new Date(woSummary.lowestWo.wo_date || woSummary.lowestWo.created_at).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                                                </p>
                                            )}
                                        </div>
                                    </button>
                                </div>
                            )}

                            <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-18rem)] rounded-lg border border-slate-200">
                                <table className="w-full min-w-[1000px] text-sm">
                                    <thead className="sticky top-0 z-20 bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500 shadow-[0_1px_0_0_hsl(var(--border))]">
                                        <tr>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-3 py-3 w-12 text-center">S.No.</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3">WO No.</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3">Vendor Name</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3">WO Date</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 min-w-[200px]">Work</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3">Start Date</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3">Completion Date</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Grand Total</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-center">Action</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-center">WO Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {filteredWoStatusRows.length > 0 ? filteredWoStatusRows.map((row, idx) => (
                                            <tr
                                                key={row.id || idx}
                                                onClick={() => setViewWoOrder(row)}
                                                title="Click to view Work Order details & uploaded files"
                                                className="cursor-pointer transition-colors hover:bg-cyan-50/40"
                                            >
                                                <td className="px-3 py-3.5 text-center text-muted-foreground">{idx + 1}</td>
                                                <td className="px-4 py-3.5">
                                                    <div className="flex flex-col items-start gap-1">
                                                        <button
                                                            type="button"
                                                            onClick={() => setViewWoOrder(row)}
                                                            title="Click to view Work Order details & uploaded files"
                                                            className="font-semibold text-cyan-700 hover:text-cyan-900 hover:underline cursor-pointer text-left whitespace-nowrap"
                                                        >
                                                            {row.order_number}
                                                        </button>
                                                        {row.company && (
                                                            <span
                                                                className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide border ${
                                                                    row.company.toLowerCase().includes("jbec")
                                                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                                        : "bg-rose-50 text-rose-700 border-rose-200"
                                                                }`}
                                                            >
                                                                {row.company.toLowerCase().includes("jbec") ? "JBEC" : "RE-Bar"}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3.5 font-medium text-slate-900">{row.vendor_name}</td>
                                                <td className="px-4 py-3.5 whitespace-nowrap text-slate-600">{row.wo_date ? new Date(row.wo_date).toLocaleDateString("en-IN") : "—"}</td>
                                                <td className="px-4 py-3.5 text-slate-700">{row.workSummary}</td>
                                                <td className="px-4 py-3.5 whitespace-nowrap text-slate-600">{row.work_start_date ? new Date(row.work_start_date).toLocaleDateString("en-IN") : "—"}</td>
                                                <td className="px-4 py-3.5 whitespace-nowrap text-slate-600">{row.completion_date ? new Date(row.completion_date).toLocaleDateString("en-IN") : "—"}</td>
                                                <td className="px-4 py-3.5 text-right font-semibold">{money(row.total_amount)}</td>
                                                <td className="px-4 py-3.5 text-center">
                                                    <div className="flex items-center justify-center gap-1.5">
                                                        <Button
                                                            type="button"
                                                            variant="outline"
                                                            size="icon"
                                                            className="h-8 w-8 border-cyan-200 bg-cyan-50/70 text-cyan-700 hover:bg-cyan-100 hover:text-cyan-900"
                                                            title="View WO Details & Uploaded Files"
                                                            onClick={() => setViewWoOrder(row)}
                                                        >
                                                            <Eye className="h-4 w-4" />
                                                        </Button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setViewWoOrder(row)}
                                                            title={`${row.uploadedFiles.length} ${row.uploadedFiles.length === 1 ? "file" : "files"} uploaded against this WO — click to view details`}
                                                            className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-semibold transition ${
                                                                row.uploadedFiles.length > 0
                                                                    ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                                                    : "border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100"
                                                            }`}
                                                        >
                                                            <FileText className="h-3.5 w-3.5" />
                                                            <span>{row.uploadedFiles.length} {row.uploadedFiles.length === 1 ? "File" : "Files"}</span>
                                                        </button>
                                                    </div>
                                                </td>
                                                <td className="px-4 py-3.5 text-center">
                                                    <div className="flex flex-col items-center gap-1">
                                                        <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                                            row.category === "completed"
                                                                ? "bg-emerald-100 text-emerald-800"
                                                                : row.category === "short_closed"
                                                                    ? "bg-amber-100 text-amber-800"
                                                                    : "bg-blue-100 text-blue-800"
                                                        }`}>
                                                            {row.categoryLabel}
                                                        </span>
                                                        {row.category === "short_closed" && row.short_closed_reason && (
                                                            <span className="max-w-[180px] truncate text-[10px] text-amber-700" title={row.short_closed_reason}>
                                                                Reason: {row.short_closed_reason}
                                                            </span>
                                                        )}
                                                        {row.category === "processing" && row.status && (
                                                            <span className="text-[10px] text-slate-500">
                                                                {row.status}
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                            </tr>
                                        )) : (
                                            <tr>
                                                <td colSpan="10" className="p-12 text-center text-muted-foreground">
                                                    No Work Orders found for this status.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                    {filteredWoStatusRows.length > 0 && (
                                        <tfoot className="sticky bottom-0 z-10 bg-slate-100 font-bold text-slate-900 shadow-[0_-1px_0_0_#cbd5e1]">
                                            <tr className="border-t-2 border-slate-300">
                                                <td colSpan={7} className="px-4 py-3 text-right text-xs font-extrabold uppercase tracking-wider text-slate-700">
                                                    Total ({filteredWoStatusRows.length} {filteredWoStatusRows.length === 1 ? "WO" : "WOs"})
                                                </td>
                                                <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap text-[#8B0000]">
                                                    {money(woSummary.totalGrandAmount)}
                                                </td>
                                                <td colSpan={2}></td>
                                            </tr>
                                        </tfoot>
                                    )}
                                </table>
                            </div>
                        </div>
                    )}
                    {tab === "gate-pass-status" && <GatePassReportPanel />}
                    {tab === "item-price-analysis" && (
                        <ItemPurchasePriceAnalysis
                            orders={orders}
                            onOpenPo={(po) => setViewPoOrder(po)}
                        />
                    )}
                </section>
            </div>

            <Dialog open={!!viewPoOrder} onOpenChange={(open) => { if (!open) setViewPoOrder(null); }}>
                <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>
                            Purchase Order Details — {viewPoOrder?.order_number}
                        </DialogTitle>
                    </DialogHeader>
                    {viewPoOrder && (
                        <div className="space-y-5">
                            {/* Uploaded Files against this PO */}
                            <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <FileText className="h-4 w-4 text-cyan-700" />
                                        <h3 className="text-sm font-bold text-slate-900">
                                            Uploaded Files ({viewPoOrder.uploadedFiles?.length || 0})
                                        </h3>
                                    </div>
                                </div>
                                {viewPoOrder.uploadedFiles && viewPoOrder.uploadedFiles.length > 0 ? (
                                    <div className="mt-3 flex flex-wrap gap-2">
                                        {viewPoOrder.uploadedFiles.map((file, fIdx) => (
                                            <a
                                                key={file.id || fIdx}
                                                href={resolveFileUrl(file.url)}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex items-center gap-2 rounded-lg border border-cyan-200 bg-white px-3 py-2 text-xs font-semibold text-cyan-800 shadow-sm transition hover:bg-cyan-50"
                                            >
                                                <FileText className="h-3.5 w-3.5 text-cyan-700" />
                                                <span>Invoice: {file.invoice_number}</span>
                                                {file.invoice_date && (
                                                    <span className="text-[11px] font-normal text-slate-500">
                                                        ({new Date(`${String(file.invoice_date).slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })})
                                                    </span>
                                                )}
                                                <ExternalLink className="h-3 w-3 text-cyan-600" />
                                            </a>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="mt-2 text-xs text-muted-foreground">
                                        No files uploaded against this Purchase Order yet.
                                    </p>
                                )}
                            </section>

                            <PurchaseOrderSheet order={viewPoOrder} itemMasterList={itemMasterList} />
                            <POQuantitySummary order={viewPoOrder} />
                            <ReceivedMaterialsSection order={viewPoOrder} />
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            <Dialog open={!!viewWoOrder} onOpenChange={(open) => { if (!open) setViewWoOrder(null); }}>
                <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>
                            Work Order Details — {viewWoOrder?.order_number}
                        </DialogTitle>
                    </DialogHeader>
                    {viewWoOrder && (
                        <div className="space-y-5">
                            {/* Uploaded Files against this WO */}
                            <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <FileText className="h-4 w-4 text-cyan-700" />
                                        <h3 className="text-sm font-bold text-slate-900">
                                            Uploaded Files ({viewWoOrder.uploadedFiles?.length || 0})
                                        </h3>
                                    </div>
                                </div>
                                {viewWoOrder.uploadedFiles && viewWoOrder.uploadedFiles.length > 0 ? (
                                    <div className="mt-3 flex flex-wrap gap-2">
                                        {viewWoOrder.uploadedFiles.map((file, fIdx) => (
                                            <a
                                                key={file.id || fIdx}
                                                href={resolveFileUrl(file.url)}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex items-center gap-2 rounded-lg border border-cyan-200 bg-white px-3 py-2 text-xs font-semibold text-cyan-800 shadow-sm transition hover:bg-cyan-50"
                                            >
                                                <FileText className="h-3.5 w-3.5 text-cyan-700" />
                                                <span>{file.label}</span>
                                                {file.uploaded_at && (
                                                    <span className="text-[11px] font-normal text-slate-500">
                                                        ({new Date(`${String(file.uploaded_at).slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })})
                                                    </span>
                                                )}
                                                <ExternalLink className="h-3 w-3 text-cyan-600" />
                                            </a>
                                        ))}
                                    </div>
                                ) : (
                                    <p className="mt-2 text-xs text-muted-foreground">
                                        No files uploaded against this Work Order yet.
                                    </p>
                                )}
                            </section>

                            <StoreWorkOrderSheet order={viewWoOrder} />
                        </div>
                    )}
                </DialogContent>
            </Dialog>
        </main>
    );
}

function Status({ value }) {
    return (
        <span className={`rounded-full px-2 py-1 text-xs font-semibold ${
            value === "In Stock" ? "bg-emerald-50 text-emerald-700" : value === "Low Stock" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-700"
        }`}>
            {value}
        </span>
    );
}

function ReportTable({ headers, rows, empty }) {
    return (
        <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-14rem)]">
            <table className="w-full min-w-[900px] text-sm">
                <thead className="sticky top-0 z-20 bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500 shadow-[0_1px_0_0_hsl(var(--border))]">
                    <tr>
                        {headers.map(x => <th key={x} className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3">{x}</th>)}
                    </tr>
                </thead>
                <tbody>
                    {rows.length ? rows.map((row, i) => (
                        <tr key={i} className="border-b hover:bg-slate-50">
                            {row.map((cell, j) => <td key={j} className="px-4 py-4">{cell}</td>)}
                        </tr>
                    )) : (
                        <tr><td colSpan={headers.length} className="p-12 text-center text-muted-foreground">{empty}</td></tr>
                    )}
                </tbody>
            </table>
        </div>
    );
}
