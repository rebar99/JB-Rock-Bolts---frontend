import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, BarChart3, ChevronDown, ChevronUp, ChevronRight, Boxes, Download, PackageCheck, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchStoreMaterialReceipts } from "@/lib/api";
import GroupWiseStockReport from "./GroupWiseStockReport";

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

export default function StoreReports({ inventory = [], orders = [] }) {
    const [tab, setTab] = useState("stock");
    const [search, setSearch] = useState("");
    const [poStatusFilter, setPoStatusFilter] = useState("all");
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
            return {
                ...o,
                poQty,
                receivedQty,
                pendingQty,
                category,
                categoryLabel,
                itemSummary,
            };
        }).filter((row) => {
            if (!q) return true;
            return `${row.order_number || ""} ${row.supplier || ""} ${row.company || ""} ${row.itemSummary || ""} ${row.status || ""} ${row.short_closed_reason || ""}`
                .toLowerCase()
                .includes(q);
        });
    }, [orders, search]);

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

    const exportCurrent = () => {
        if (tab === "stock") {
            csv("total-stock-report.csv", [
                ["Groups Name", "Items Name", "U/M", "Location", "Total Received", "Issued", "Available", "Rate", "Available Value", "Status"],
                ...stockRows.map(x => [x.name, x.stock_item, x.uom, x.location, x.total_quantity, x.issued_quantity, x.available_quantity, x.rate, x.remaining_stock_amount, x.status])
            ]);
        } else if (tab === "consumption") {
            csv("material-consumption-report.csv", [
                ["Groups Name", "Items Name", "Issued Quantity", "Available", "Rate", "Issued Value"],
                ...consumption.map(x => [x.name, x.stock_item, x.issued_quantity, x.available_quantity, x.rate, Number(x.issued_quantity || 0) * Number(x.rate || 0)])
            ]);
        } else if (tab === "suppliers") {
            csv("supplier-purchases-report.csv", [
                ["S.No.", "Vendor Name", "PO No.", "Company", "Items", "Value", "Total PO Qty", "Materials Received Qty", "Amount Paid", "Payment Outstanding", "Status"],
                ...supplierPurchaseRows.map((x, i) => [i + 1, x.vendor, x.po_number, (x.company || "").toLowerCase().includes("jbec") ? "JBEC" : "RE-Bar", x.items.map(it => it.name).join("; "), x.value, x.po_qty, x.received_qty, x.amount_paid, x.amount_pending, x.payment_status])
            ]);
        } else if (tab === "po-status") {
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
                ])
            ]);
        }
    };

    const tabs = [
        { id: "stock", label: "Total Stock" },
        { id: "group-wise-stock", label: "Group Wise Stock Report" },
        { id: "suppliers", label: "Supplier Purchases" },
        { id: "po-status", label: "View PO Status" },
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
                    {tab !== "group-wise-stock" && (
                        <Button onClick={exportCurrent}>
                            <Download className="mr-2 h-4 w-4" />
                            Export Current Report
                        </Button>
                    )}
                </div>

                {/* Top KPI Cards */}
                {tab !== "group-wise-stock" && (
                    <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                        <Card label="Available Stock" value={qty(totals.stock)} detail="Current quantity across materials" icon={PackageCheck} color="bg-emerald-50 text-emerald-700" />
                        <Card label="Issued Quantity" value={qty(totals.issued)} detail="Total material consumption" icon={BarChart3} color="bg-amber-50 text-amber-700" />
                        <Card label="Stock Alerts" value={qty(totals.low)} detail="Low stock or out of stock" icon={AlertTriangle} color="bg-rose-50 text-rose-700" />
                    </div>
                )}

                {/* Main Tabs Container */}
                <section className="mt-5 rounded-xl border bg-white shadow-card">
                    <div className="flex flex-col gap-4 border-b p-5 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
                            {tabs.map(x => (
                                <button
                                    key={x.id}
                                    onClick={() => setTab(x.id)}
                                    className={`rounded-md px-3 py-2 text-sm font-medium transition ${
                                        tab === x.id ? "bg-white text-primary shadow-sm" : "text-muted-foreground hover:text-foreground"
                                    }`}
                                >
                                    {x.label}
                                </button>
                            ))}
                        </div>

                        {tab !== "group-wise-stock" && (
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

                    {tab === "stock" && (
                        <div className="p-4 sm:p-5">
                            <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="text-xs text-muted-foreground">
                                    Showing <strong>{groupedStock.length}</strong> Groups ({stockRows.length} total items)
                                </div>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                        if (groupedStock.length > 0 && expandedStockGroups.size === groupedStock.length) {
                                            setExpandedStockGroups(new Set());
                                        } else {
                                            setExpandedStockGroups(new Set(groupedStock.map(g => g.groupName)));
                                        }
                                    }}
                                    className="h-8 text-xs border-slate-200 text-slate-700 hover:bg-slate-100 self-end sm:self-auto"
                                >
                                    {groupedStock.length > 0 && expandedStockGroups.size === groupedStock.length ? (
                                        <><ChevronUp className="mr-1.5 h-3.5 w-3.5" /> Collapse All Groups</>
                                    ) : (
                                        <><ChevronDown className="mr-1.5 h-3.5 w-3.5" /> Expand All Groups</>
                                    )}
                                </Button>
                            </div>

                            <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-14rem)] rounded-lg border border-slate-200">
                                <table className="w-full min-w-[1000px] text-sm">
                                    <thead className="sticky top-0 z-20 bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500 shadow-[0_1px_0_0_hsl(var(--border))]">
                                        <tr>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-3 py-3 w-14 text-center">S.No.</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 min-w-[240px]">Groups Name</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-center">Total Items</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Total Received</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Issued</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Available</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Available Value</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-center min-w-[230px]">Overall Status</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-center">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {groupedStock.length ? groupedStock.map((group, groupIdx) => {
                                            const isExpanded = expandedStockGroups.has(group.groupName);
                                            return (
                                                <Fragment key={group.groupName}>
                                                    {/* Main Group Summary Row */}
                                                    <tr
                                                        onClick={() => toggleStockGroup(group.groupName)}
                                                        className={`border-b transition-colors cursor-pointer select-none ${
                                                            isExpanded ? "bg-cyan-50/40 hover:bg-cyan-50/60" : "hover:bg-slate-50"
                                                        }`}
                                                    >
                                                        <td className="px-3 py-3.5 text-center font-medium text-muted-foreground">{groupIdx + 1}</td>
                                                        <td className="px-4 py-3.5">
                                                            <div className="flex items-center gap-2">
                                                                <span className={`grid h-6 w-6 place-items-center rounded transition-transform ${isExpanded ? "rotate-90 text-cyan-700 bg-cyan-100" : "text-slate-400 hover:text-slate-700"}`}>
                                                                    <ChevronRight className="h-4 w-4" />
                                                                </span>
                                                                <span className="font-semibold text-slate-900 hover:text-cyan-700 text-sm">{group.groupName}</span>
                                                            </div>
                                                        </td>
                                                        <td className="px-4 py-3.5 text-center">
                                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                                                {group.totalItems} {group.totalItems === 1 ? "Item" : "Items"}
                                                            </span>
                                                        </td>
                                                        <td className="px-4 py-3.5 text-right font-medium text-slate-700">{qty(group.totalReceived)}</td>
                                                        <td className="px-4 py-3.5 text-right font-bold text-amber-700">{qty(group.issued)}</td>
                                                        <td className="px-4 py-3.5 text-right font-bold text-emerald-700">{qty(group.available)}</td>
                                                        <td className="px-4 py-3.5 text-right font-bold text-slate-900">{money(group.totalValue)}</td>
                                                        <td className="px-4 py-3.5 text-center">
                                                            <div className="flex flex-col items-center gap-1">
                                                                <Status value={group.status} />
                                                                <div className="flex flex-wrap items-center justify-center gap-1 text-[9.5px] font-medium leading-tight">
                                                                    <span className="whitespace-nowrap rounded border border-emerald-200/80 bg-emerald-50 px-1 py-0.5 text-emerald-700">
                                                                        In Stock: {group.inStockCount}
                                                                    </span>
                                                                    <span className="whitespace-nowrap rounded border border-amber-200/80 bg-amber-50 px-1 py-0.5 text-amber-700">
                                                                        Low Stock: {group.lowStockCount}
                                                                    </span>
                                                                    <span className="whitespace-nowrap rounded border border-rose-200/80 bg-rose-50 px-1 py-0.5 text-rose-700">
                                                                        Out of Stock: {group.outOfStockCount}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td className="px-4 py-3 text-center" onClick={e => e.stopPropagation()}>
                                                            <Button
                                                                variant={isExpanded ? "secondary" : "outline"}
                                                                size="sm"
                                                                onClick={() => toggleStockGroup(group.groupName)}
                                                                className={`h-7 px-2.5 text-xs font-medium ${
                                                                    isExpanded ? "bg-cyan-100 text-cyan-800 hover:bg-cyan-200" : "border-cyan-300 text-cyan-700 hover:bg-cyan-50"
                                                                }`}
                                                            >
                                                                {isExpanded ? (
                                                                    <><ChevronUp className="mr-1 h-3 w-3" />Hide Items</>
                                                                ) : (
                                                                    <><ChevronDown className="mr-1 h-3 w-3" />View Items</>
                                                                )}
                                                            </Button>
                                                        </td>
                                                    </tr>

                                                    {/* Expanded Items Sub-Table */}
                                                    {isExpanded && (
                                                        <tr className="bg-slate-50/80">
                                                            <td colSpan={9} className="p-0 border-b">
                                                                <div className="p-3.5 bg-slate-50/90 border-t border-slate-200 space-y-2">
                                                                    <div className="flex items-center gap-2 px-1">
                                                                        <span className="h-2 w-2 rounded-full bg-cyan-600" />
                                                                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                                                                            Items under &quot;{group.groupName}&quot; ({group.totalItems} {group.totalItems === 1 ? "item" : "items"})
                                                                        </h3>
                                                                    </div>
                                                                    <div className="overflow-x-auto overflow-y-auto max-h-[60vh] rounded-lg border border-slate-200 bg-white">
                                                                        <table className="w-full text-xs">
                                                                            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600 uppercase font-semibold shadow-[0_1px_0_0_hsl(var(--border))]">
                                                                                <tr>
                                                                                    <th className="sticky top-0 z-10 bg-slate-100 px-3 py-2 text-left">Items Name</th>
                                                                                    <th className="sticky top-0 z-10 bg-slate-100 px-3 py-2 text-center">U/M</th>
                                                                                    <th className="sticky top-0 z-10 bg-slate-100 px-3 py-2 text-left">Location</th>
                                                                                    <th className="sticky top-0 z-10 bg-slate-100 px-3 py-2 text-right">Total Received</th>
                                                                                    <th className="sticky top-0 z-10 bg-slate-100 px-3 py-2 text-right">Issued</th>
                                                                                    <th className="sticky top-0 z-10 bg-slate-100 px-3 py-2 text-right font-bold text-emerald-800">Available</th>
                                                                                    <th className="sticky top-0 z-10 bg-slate-100 px-3 py-2 text-right">Rate</th>
                                                                                    <th className="sticky top-0 z-10 bg-slate-100 px-3 py-2 text-right font-bold">Available Value</th>
                                                                                    <th className="sticky top-0 z-10 bg-slate-100 px-3 py-2 text-center">Status</th>
                                                                                </tr>
                                                                            </thead>
                                                                            <tbody className="divide-y divide-slate-100">
                                                                                {group.items.map((it, itemIdx) => (
                                                                                    <tr key={it.id || `${group.groupName}-${itemIdx}`} className="hover:bg-slate-50">
                                                                                        <td className="px-3 py-2 font-medium text-slate-900">{it.stock_item || it.name || "—"}</td>
                                                                                        <td className="px-3 py-2 text-center text-slate-600">{it.uom || "Nos"}</td>
                                                                                        <td className="px-3 py-2 text-slate-600">{it.location || "—"}</td>
                                                                                        <td className="px-3 py-2 text-right text-slate-700">{qty(it.total_quantity)}</td>
                                                                                        <td className="px-3 py-2 text-right text-amber-700 font-semibold">{qty(it.issued_quantity)}</td>
                                                                                        <td className="px-3 py-2 text-right text-emerald-700 font-bold">{qty(it.available_quantity)}</td>
                                                                                        <td className="px-3 py-2 text-right text-slate-600">{money(it.rate)}</td>
                                                                                        <td className="px-3 py-2 text-right font-semibold text-slate-900">{money(it.remaining_stock_amount)}</td>
                                                                                        <td className="px-3 py-2 text-center">
                                                                                            <Status value={it.status} />
                                                                                        </td>
                                                                                    </tr>
                                                                                ))}
                                                                            </tbody>
                                                                        </table>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    )}
                                                </Fragment>
                                            );
                                        }) : (
                                            <tr>
                                                <td colSpan={9} className="p-12 text-center text-muted-foreground">
                                                    No material stock records found.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {tab === "suppliers" && (
                        <div className="p-4 sm:p-5">
                            {/* Count */}
                            <div className="mb-4 flex items-center justify-end">
                                <div className="text-xs text-muted-foreground">
                                    Showing <strong>{supplierPurchaseRows.length}</strong> records
                                </div>
                            </div>

                            {/* Single unified table: Vendor+PO grouped, Items as expandable dropdown */}
                            <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-14rem)] rounded-lg border border-slate-200">
                                <table className="w-full min-w-[1000px] text-sm">
                                    <thead className="sticky top-0 z-20 bg-slate-50 text-left text-xs font-bold uppercase tracking-wider text-slate-500 shadow-[0_1px_0_0_hsl(var(--border))]">
                                        <tr>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-3 py-3 w-14 text-center">S.No.</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3">Vendor Name</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3">PO No.</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 min-w-[280px]">Items</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Value</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Total PO Qty</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Materials Received</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Amount Paid</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-right">Payment Outstanding</th>
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-center">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {supplierPurchaseRows.length ? supplierPurchaseRows.map((row, i) => {
                                            const isOpen = !!expandedRows[i];
                                            const itemCount = row.items.length;
                                            return (
                                                <>
                                                    <tr key={`row-${i}`} className="hover:bg-slate-50">
                                                        <td className="px-3 py-3.5 text-center text-muted-foreground">{i + 1}</td>
                                                        <td className="px-4 py-3.5 font-semibold text-slate-900">{row.vendor}</td>
                                                        <td className="px-4 py-3.5">
                                                            <div className="flex flex-col gap-1 items-start">
                                                                <span className="font-semibold text-cyan-700">{row.po_number}</span>
                                                                {row.company && (
                                                                    <span
                                                                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold tracking-wide border ${
                                                                            row.company.toLowerCase().includes("jbec")
                                                                                ? "bg-red-50 text-red-700 border-red-200"
                                                                                : "bg-blue-50 text-blue-700 border-blue-200"
                                                                        }`}
                                                                        title={row.company}
                                                                    >
                                                                        {row.company.toLowerCase().includes("jbec") ? "JBEC" : "RE-Bar"}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        </td>
                                                        {/* Items column — dropdown trigger */}
                                                        <td className="px-4 py-3.5">
                                                            {itemCount === 0 ? (
                                                                <span className="text-slate-400">—</span>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setExpandedRows(prev => ({ ...prev, [i]: !prev[i] }))}
                                                                    className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-left text-xs font-semibold text-slate-700 hover:bg-slate-200 transition"
                                                                >
                                                                    <span className="whitespace-normal break-words">{row.items[0]?.name}</span>
                                                                    {itemCount > 1 && (
                                                                        <span className="shrink-0 rounded-full bg-cyan-100 px-1.5 py-0.5 text-[10px] font-bold text-cyan-700">+{itemCount - 1}</span>
                                                                    )}
                                                                    {itemCount > 1 && (isOpen
                                                                        ? <ChevronUp className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                                                                        : <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                                                                    )}
                                                                </button>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3.5 text-right font-bold text-slate-900">{money(row.value)}</td>
                                                        <td className="px-4 py-3.5 text-right font-semibold text-slate-600">{row.po_qty || "—"}</td>
                                                        <td className="px-4 py-3.5 text-right font-bold text-emerald-700">{row.received_qty}</td>
                                                        <td className="px-4 py-3.5 text-right font-semibold text-emerald-700">{money(row.amount_paid)}</td>
                                                        <td className="px-4 py-3.5 text-right font-bold text-rose-700">{money(row.amount_pending)}</td>
                                                        <td className="px-4 py-3.5 text-center">
                                                            <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                                                row.payment_status === "Paid"
                                                                    ? "bg-emerald-100 text-emerald-800"
                                                                    : row.payment_status === "Partially Paid"
                                                                        ? "bg-amber-100 text-amber-800"
                                                                        : "bg-rose-100 text-rose-800"
                                                            }`}>
                                                                {row.payment_status}
                                                            </span>
                                                        </td>
                                                    </tr>
                                                    {/* Expanded items dropdown rows */}
                                                    {isOpen && itemCount > 1 && row.items.slice(1).map((it, j) => (
                                                        <tr key={`row-${i}-item-${j}`} className="bg-slate-50/60">
                                                            <td className="px-3 py-2.5 text-center text-muted-foreground/50 text-xs">{j + 2}</td>
                                                            <td className="px-4 py-2.5 text-slate-400 text-xs italic"></td>
                                                            <td className="px-4 py-2.5 text-slate-400 text-xs italic"></td>
                                                            <td className="px-4 py-2.5">
                                                                <div className="ml-3 border-l-2 border-cyan-200 pl-2.5 text-xs font-medium text-slate-700 leading-relaxed whitespace-normal break-words">
                                                                    {it.name}
                                                                </div>
                                                            </td>
                                                            <td className="px-4 py-2.5 text-right text-xs text-slate-500">{it.value > 0 ? money(it.value) : "—"}</td>
                                                            <td className="px-4 py-2.5 text-right text-xs text-slate-500">{it.po_qty || "—"}</td>
                                                            <td className="px-4 py-2.5 text-right text-xs font-semibold text-emerald-600">{it.received_qty}</td>
                                                            <td colSpan="3" className="px-4 py-2.5 text-xs text-slate-400 text-center"></td>
                                                        </tr>
                                                    ))}
                                                </>
                                            );
                                        }) : (
                                            <tr>
                                                <td colSpan="10" className="p-12 text-center text-muted-foreground">
                                                    No materials received from suppliers yet.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}

                    {tab === "po-status" && (
                        <div className="p-4 sm:p-5 space-y-4">
                            {/* Summary Filter Buttons */}
                            <div className="flex flex-wrap items-center gap-2">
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
                                            <th className="sticky top-0 z-20 border-b bg-slate-50 px-4 py-3 text-center">PO Status</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {filteredPoStatusRows.length > 0 ? filteredPoStatusRows.map((row, idx) => (
                                            <tr key={row.id || idx} className="hover:bg-slate-50">
                                                <td className="px-3 py-3.5 text-center text-muted-foreground">{idx + 1}</td>
                                                <td className="px-4 py-3.5">
                                                    <div className="flex flex-col items-start gap-1">
                                                        <span className="font-semibold text-cyan-700">{row.order_number}</span>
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
                                                <td className="px-4 py-3.5 text-right font-semibold text-slate-700">{qty(row.poQty)}</td>
                                                <td className="px-4 py-3.5 text-right font-bold text-emerald-700">{qty(row.receivedQty)}</td>
                                                <td className="px-4 py-3.5 text-right font-bold text-amber-700">{qty(row.pendingQty)}</td>
                                                <td className="px-4 py-3.5 text-right font-bold text-slate-900 whitespace-nowrap">{money(row.grand_total)}</td>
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
                                                <td colSpan="10" className="p-12 text-center text-muted-foreground">
                                                    No Purchase Orders found for this status.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </section>
            </div>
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
