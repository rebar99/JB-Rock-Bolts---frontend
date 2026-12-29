import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
    ArrowLeft,
    ArrowUpDown,
    Boxes,
    Calendar,
    ChevronDown,
    ChevronRight,
    Download,
    Eye,
    FileSpreadsheet,
    FileText,
    History,
    Layers,
    Printer,
    RefreshCw,
    Scale,
    Search,
    TrendingDown,
    TrendingUp,
    Users,
    X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { exportItemPurchasePriceAnalysisExcel, fetchItemPurchasePriceAnalysis } from "@/lib/api";
import { jbecLogo } from "@/assets/jbecLogoData";
import { toast } from "sonner";

const money = (v) =>
    v == null
        ? "—"
        : `₹${Number(v || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qty = (v) => Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 });
const fmtDate = (iso) => {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

const esc = (s) =>
    String(s ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");

function triggerPrintHtml(html, frameId = "_price_analysis_print_iframe") {
    let iframe = document.getElementById(frameId);
    if (!iframe) {
        iframe = document.createElement("iframe");
        iframe.id = frameId;
        iframe.style.cssText = "position:fixed;top:-9999px;left:-9999px;width:1px;height:1px;";
        document.body.appendChild(iframe);
    }
    const doc = iframe.contentDocument || iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
    }, 300);
}

function buildPrintableHtml(report, activeGroupName = null) {
    const groups = activeGroupName
        ? (report?.groups || []).filter((g) => g.group_name === activeGroupName)
        : (report?.groups || []);
    const filters = report?.filters || {};
    const filterNote = [
        `Date: ${filters.date_from || "All"} to ${filters.date_to || "All"}`,
        `Group: ${activeGroupName || (filters.group && filters.group !== "all" ? filters.group : "All")}`,
        `Vendor: ${filters.vendor && filters.vendor !== "all" ? filters.vendor : "All"}`,
        filters.search ? `Search: ${filters.search}` : "",
    ]
        .filter(Boolean)
        .join(" | ");

    let sectionsHtml = "";
    if (groups.length === 0) {
        sectionsHtml = `<p style="padding:20px;text-align:center;color:#64748b;">No records found.</p>`;
    } else {
        sectionsHtml = groups
            .map((g, gi) => {
                const rows = (g.items || [])
                    .map((it, ii) => {
                        const noHist = !it.has_history;
                        return `
                        <tr>
                            <td class="c">${ii + 1}</td>
                            <td class="l bold">${esc(it.item_name)}</td>
                            <td class="c">${esc(it.uom)}</td>
                            <td class="r">${noHist ? "No Purchase History" : esc(money(it.min_price))}</td>
                            <td class="r">${noHist ? "No Purchase History" : esc(money(it.max_price))}</td>
                            <td class="r">${it.avg_price == null ? "No Purchase History" : esc(money(it.avg_price))}</td>
                            <td class="r bold">${it.latest_price == null ? "No Purchase History" : esc(money(it.latest_price))}</td>
                            <td class="l">${esc(it.last_vendor || "—")}</td>
                            <td class="c">${esc(fmtDate(it.last_purchase_date))}</td>
                        </tr>`;
                    })
                    .join("");
                return `
                <div class="grp-block">
                    <div class="grp-head">${gi + 1}. ${esc(g.group_name)} (${g.total_items} items) — Min: ${g.min_price != null ? esc(money(g.min_price)) : "N/A"} | Max: ${g.max_price != null ? esc(money(g.max_price)) : "N/A"}</div>
                    <table>
                        <thead>
                            <tr>
                                <th style="width:5%;">S.No.</th>
                                <th class="l" style="width:27%;">Item Name</th>
                                <th style="width:7%;">UOM</th>
                                <th class="r" style="width:10%;">Min Price</th>
                                <th class="r" style="width:10%;">Max Price</th>
                                <th class="r" style="width:10%;">Avg Price</th>
                                <th class="r" style="width:10%;">Latest Price</th>
                                <th class="l" style="width:13%;">Last Vendor</th>
                                <th style="width:8%;">Last Date</th>
                            </tr>
                        </thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>`;
            })
            .join("");
    }

    return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Item Purchase Price Analysis</title>
<style>
@page { size: A4 landscape; margin: 8mm; }
* { box-sizing: border-box; }
body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; font-size: 10px; }
.hdr { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 10px; }
.hdr img { height: 34px; object-fit: contain; }
.hdr h1 { margin: 0; font-size: 16px; }
.hdr p { margin: 2px 0 0; font-size: 9px; color: #475569; }
.grp-block { margin-bottom: 12px; }
.grp-head { background: #0f172a; color: #fff; padding: 5px 8px; font-weight: bold; font-size: 10px; page-break-after: avoid; break-after: avoid; }
table { width: 100%; border-collapse: collapse; }
thead { display: table-header-group; }
tr { page-break-inside: avoid; break-inside: avoid; }
th, td { border: 1px solid #cbd5e1; padding: 4px 6px; }
th { background: #f1f5f9; font-size: 9px; text-transform: uppercase; }
.l { text-align: left; } .c { text-align: center; } .r { text-align: right; } .bold { font-weight: bold; }
</style>
</head>
<body>
<div class="hdr">
    <div style="display:flex;align-items:center;gap:10px;">
        <img src="${jbecLogo}" alt="Logo" />
        <div>
            <h1>Item Purchase Price Analysis</h1>
            <p>${esc(filterNote)}</p>
        </div>
    </div>
    <div style="text-align:right;font-size:9px;color:#475569;">
        Generated: ${esc(new Date().toLocaleString("en-IN"))}
    </div>
</div>
${sectionsHtml}
</body>
</html>`;
}

function PriceStatCard({ label, value, sub, icon: Icon, color }) {
    return (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
                <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg ${color}`}>
                    <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
                    <p className="mt-0.5 truncate text-xl font-bold tabular-nums text-slate-900">{value}</p>
                    {sub ? <p className="mt-0.5 text-xs text-slate-500">{sub}</p> : null}
                </div>
            </div>
        </div>
    );
}

const GROUPS_PAGE_SIZE = 15;

export default function ItemPurchasePriceAnalysis({ orders = [], onOpenPo = null }) {
    const [search, setSearch] = useState("");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [groupFilter, setGroupFilter] = useState("all");
    const [vendorFilter, setVendorFilter] = useState("all");
    const [expandedGroups, setExpandedGroups] = useState({});
    const [activeGroupName, setActiveGroupName] = useState(null);
    const [groupPage, setGroupPage] = useState(1);
    const [exportingExcel, setExportingExcel] = useState(false);

    // Popups
    const [priceDetailModal, setPriceDetailModal] = useState(null); // { title, record, badgeClass }
    const [historyModalItem, setHistoryModalItem] = useState(null);
    const [historySort, setHistorySort] = useState("desc"); // desc = newest first, asc = oldest first
    const [vendorCompItem, setVendorCompItem] = useState(null);

    const queryParams = useMemo(
        () => ({
            date_from: dateFrom || undefined,
            date_to: dateTo || undefined,
            group: groupFilter !== "all" ? groupFilter : undefined,
            vendor: vendorFilter !== "all" ? vendorFilter : undefined,
            search: search.trim() || undefined,
        }),
        [dateFrom, dateTo, groupFilter, vendorFilter, search]
    );

    const { data, isLoading, isFetching, error, refetch } = useQuery({
        queryKey: ["item-purchase-price-analysis", queryParams],
        queryFn: () => fetchItemPurchasePriceAnalysis(queryParams),
    });

    const groups = data?.groups || [];
    const summary = data?.summary || {};
    const availableGroups = data?.available_groups || [];
    const availableVendors = data?.available_vendors || [];

    const activeGroup = useMemo(() => {
        if (!activeGroupName) return null;
        return groups.find((g) => g.group_name === activeGroupName) || null;
    }, [groups, activeGroupName]);

    const totalGroupPages = Math.max(1, Math.ceil(groups.length / GROUPS_PAGE_SIZE));
    const pagedGroups = useMemo(() => {
        const safePage = Math.min(groupPage, totalGroupPages);
        const start = (safePage - 1) * GROUPS_PAGE_SIZE;
        return groups.slice(start, start + GROUPS_PAGE_SIZE);
    }, [groups, groupPage, totalGroupPages]);

    const toggleGroup = (name) => {
        setExpandedGroups((prev) => ({ ...prev, [name]: !prev[name] }));
    };

    const clearFilters = () => {
        setSearch("");
        setDateFrom("");
        setDateTo("");
        setGroupFilter("all");
        setVendorFilter("all");
        setActiveGroupName(null);
        setGroupPage(1);
    };

    const handleExcel = async () => {
        try {
            setExportingExcel(true);
            await exportItemPurchasePriceAnalysisExcel({
                ...queryParams,
                group: activeGroupName || queryParams.group,
            });
            toast.success("Excel report downloaded.");
        } catch (err) {
            toast.error(err?.message || "Failed to export Excel.");
        } finally {
            setExportingExcel(false);
        }
    };

    const handlePrint = () => {
        if (!data) return toast.error("Report data not loaded yet.");
        triggerPrintHtml(buildPrintableHtml(data, activeGroupName), "_price_analysis_print");
    };

    const handlePdf = () => {
        if (!data) return toast.error("Report data not loaded yet.");
        triggerPrintHtml(buildPrintableHtml(data, activeGroupName), "_price_analysis_pdf");
        toast.info("Choose 'Save as PDF' in the print dialog to download PDF.");
    };

    const findPoOrder = (poNumber) => {
        if (!poNumber || !Array.isArray(orders)) return null;
        const target = String(poNumber).trim().toLowerCase();
        return orders.find((o) => String(o?.order_number || "").trim().toLowerCase() === target) || null;
    };

    const handleOpenPoByNumber = (poNumber) => {
        const matched = findPoOrder(poNumber);
        if (matched && onOpenPo) {
            onOpenPo(matched);
        } else if (poNumber && poNumber !== "—") {
            toast.info(`PO ${poNumber} details not found in current list.`);
        }
    };

    const renderItemRow = (it, idx) => {
        const noHist = !it.has_history;
        const noFiltered = !it.has_filtered_history;
        const hasAnyPo = (it.history?.length || 0) > 0 || (it.other_uom_records?.length || 0) > 0;
        return (
            <tr key={it.id || idx} className="hover:bg-slate-50/90 transition-colors">
                <td className="px-3 py-3 text-center text-xs text-slate-500">{idx + 1}</td>
                <td className="px-3 py-3">
                    {hasAnyPo ? (
                        <button
                            type="button"
                            onClick={() => {
                                setHistorySort("desc");
                                setHistoryModalItem(it);
                            }}
                            className="font-semibold text-slate-900 hover:text-cyan-700 hover:underline text-left cursor-pointer"
                            title="Click to view all Purchase Orders & price history for this item"
                        >
                            {it.item_name}
                        </button>
                    ) : (
                        <div className="font-semibold text-slate-900">{it.item_name}</div>
                    )}
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-medium text-slate-700">
                            {it.uom}
                        </span>
                        {it.other_uom_records_count > 0 && (
                            <button
                                type="button"
                                onClick={() => {
                                    setHistorySort("desc");
                                    setHistoryModalItem(it);
                                }}
                                className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 hover:bg-amber-100 cursor-pointer"
                                title="Click to view PO(s) with different UOM"
                            >
                                {it.other_uom_records_count} diff UOM
                            </button>
                        )}
                    </div>
                </td>
                <td className="px-3 py-3 text-right whitespace-nowrap">
                    {noHist ? (
                        <span className="text-[11px] italic text-slate-400">No Purchase History</span>
                    ) : (
                        <button
                            type="button"
                            onClick={() =>
                                setPriceDetailModal({
                                    title: "Minimum Purchase Price Details",
                                    record: it.min_record,
                                    badgeClass: "bg-emerald-100 text-emerald-800",
                                })
                            }
                            className="font-bold text-emerald-700 hover:text-emerald-900 hover:underline tabular-nums cursor-pointer"
                            title="Click to view minimum price purchase details"
                        >
                            {money(it.min_price)}
                        </button>
                    )}
                </td>
                <td className="px-3 py-3 text-right whitespace-nowrap">
                    {noHist ? (
                        <span className="text-[11px] italic text-slate-400">No Purchase History</span>
                    ) : (
                        <button
                            type="button"
                            onClick={() =>
                                setPriceDetailModal({
                                    title: "Maximum Purchase Price Details",
                                    record: it.max_record,
                                    badgeClass: "bg-rose-100 text-rose-800",
                                })
                            }
                            className="font-bold text-rose-700 hover:text-rose-900 hover:underline tabular-nums cursor-pointer"
                            title="Click to view maximum price purchase details"
                        >
                            {money(it.max_price)}
                        </button>
                    )}
                </td>
                <td className="px-3 py-3 text-right whitespace-nowrap tabular-nums text-slate-800 font-medium">
                    {noHist || noFiltered || it.avg_price == null ? (
                        <span className="text-[11px] italic text-slate-400">No Purchase History</span>
                    ) : (
                        money(it.avg_price)
                    )}
                </td>
                <td className="px-3 py-3 text-right whitespace-nowrap">
                    {noHist || noFiltered || it.latest_price == null ? (
                        <span className="text-[11px] italic text-slate-400">No Purchase History</span>
                    ) : (
                        <button
                            type="button"
                            onClick={() =>
                                setPriceDetailModal({
                                    title: "Latest Purchase Price Details",
                                    record: it.latest_record,
                                    badgeClass: "bg-blue-100 text-blue-800",
                                })
                            }
                            className="font-bold text-blue-700 hover:text-blue-900 hover:underline tabular-nums cursor-pointer"
                            title="Click to view latest price purchase details"
                        >
                            {money(it.latest_price)}
                        </button>
                    )}
                </td>
                <td className="px-3 py-3 text-xs text-slate-700 max-w-[190px] truncate" title={it.last_vendor || ""}>
                    {it.last_vendor || "—"}
                </td>
                <td className="px-3 py-3 text-center whitespace-nowrap text-xs text-slate-600">
                    {fmtDate(it.last_purchase_date)}
                </td>
                <td className="px-3 py-3 text-center whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!it.history || it.history.length === 0}
                            onClick={() => {
                                setHistorySort("desc");
                                setHistoryModalItem(it);
                            }}
                            className="h-7 px-2 text-[11px] border-cyan-200 bg-cyan-50/70 text-cyan-800 hover:bg-cyan-100"
                        >
                            <History className="mr-1 h-3 w-3" />
                            Price History
                        </Button>
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!it.vendor_comparison || it.vendor_comparison.length === 0}
                            onClick={() => setVendorCompItem(it)}
                            className="h-7 px-2 text-[11px] border-indigo-200 bg-indigo-50/70 text-indigo-800 hover:bg-indigo-100"
                        >
                            <Scale className="mr-1 h-3 w-3" />
                            Vendors ({it.vendor_comparison?.length || 0})
                        </Button>
                    </div>
                </td>
            </tr>
        );
    };

    const renderItemTable = (items) => (
        <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-sm">
                <thead className="bg-slate-100 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    <tr>
                        <th className="px-3 py-2.5 text-center w-12">S.No.</th>
                        <th className="px-3 py-2.5 text-left min-w-[240px]">Item Name / UOM</th>
                        <th className="px-3 py-2.5 text-right">Min Price</th>
                        <th className="px-3 py-2.5 text-right">Max Price</th>
                        <th className="px-3 py-2.5 text-right">Average Price</th>
                        <th className="px-3 py-2.5 text-right">Latest Price</th>
                        <th className="px-3 py-2.5 text-left">Last Vendor</th>
                        <th className="px-3 py-2.5 text-center">Last Purchase Date</th>
                        <th className="px-3 py-2.5 text-center">Action</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                    {items.length > 0 ? (
                        items.map((it, idx) => renderItemRow(it, idx))
                    ) : (
                        <tr>
                            <td colSpan={9} className="p-8 text-center text-slate-500">
                                No items found in this group.
                            </td>
                        </tr>
                    )}
                </tbody>
            </table>
        </div>
    );

    const sortedHistory = useMemo(() => {
        if (!historyModalItem) return [];
        const main = (historyModalItem.history || []).map((r) => ({ ...r, _isOtherUom: false }));
        const other = (historyModalItem.other_uom_records || []).map((r) => ({ ...r, _isOtherUom: true }));
        const copy = [...main, ...other];
        copy.sort((a, b) => {
            const da = a.purchase_date || "";
            const db = b.purchase_date || "";
            return historySort === "asc" ? da.localeCompare(db) : db.localeCompare(da);
        });
        return copy;
    }, [historyModalItem, historySort]);

    return (
        <div className="p-4 sm:p-5 space-y-4">
            {/* Header / Export Actions */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                        {activeGroup && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setActiveGroupName(null)}
                                className="h-8 px-2.5"
                            >
                                <ArrowLeft className="mr-1 h-3.5 w-3.5" />
                                All Groups
                            </Button>
                        )}
                        <span>
                            {activeGroup ? `Price Analysis — ${activeGroup.group_name}` : "Item Purchase Price Analysis"}
                        </span>
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Actual Purchase Order &amp; Materials Received rates (cancelled/rejected excluded). Click Min, Max, or Latest price for full invoice details.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
                        <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
                        Refresh
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={handleExcel} disabled={exportingExcel || isLoading}>
                        <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5 text-emerald-700" />
                        {exportingExcel ? "Exporting..." : "Excel"}
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={handlePdf} disabled={isLoading}>
                        <Download className="mr-1.5 h-3.5 w-3.5 text-rose-700" />
                        PDF
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={handlePrint} disabled={isLoading}>
                        <Printer className="mr-1.5 h-3.5 w-3.5 text-slate-700" />
                        Print
                    </Button>
                </div>
            </div>

            {/* Filters Bar */}
            <div className="grid gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 md:grid-cols-2 xl:grid-cols-6">
                <div className="relative xl:col-span-2">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                        value={search}
                        onChange={(e) => {
                            setSearch(e.target.value);
                            setGroupPage(1);
                        }}
                        placeholder="Search item / group / vendor / PO..."
                        className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-xs outline-none focus:border-slate-500"
                    />
                </div>
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 h-9">
                    <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <input
                        type="date"
                        value={dateFrom}
                        onChange={(e) => setDateFrom(e.target.value)}
                        title="From Date"
                        className="w-full text-xs outline-none bg-transparent"
                    />
                </div>
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 h-9">
                    <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                    <input
                        type="date"
                        value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)}
                        title="To Date"
                        className="w-full text-xs outline-none bg-transparent"
                    />
                </div>
                <select
                    value={groupFilter}
                    onChange={(e) => {
                        setGroupFilter(e.target.value);
                        setActiveGroupName(null);
                        setGroupPage(1);
                    }}
                    className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-slate-500"
                >
                    <option value="all">All Groups</option>
                    {availableGroups.map((g) => (
                        <option key={g} value={g}>{g}</option>
                    ))}
                </select>
                <div className="flex items-center gap-1.5">
                    <select
                        value={vendorFilter}
                        onChange={(e) => {
                            setVendorFilter(e.target.value);
                            setGroupPage(1);
                        }}
                        className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-slate-500"
                    >
                        <option value="all">All Vendors</option>
                        {availableVendors.map((v) => (
                            <option key={v} value={v}>{v}</option>
                        ))}
                    </select>
                    {(search || dateFrom || dateTo || groupFilter !== "all" || vendorFilter !== "all") && (
                        <Button type="button" variant="outline" size="icon" className="h-9 w-9 shrink-0" onClick={clearFilters} title="Clear filters">
                            <X className="h-4 w-4" />
                        </Button>
                    )}
                </div>
            </div>

            {/* Summary KPI Cards */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <PriceStatCard
                    label="Total Groups"
                    value={summary.total_groups ?? 0}
                    sub="From Inventory"
                    icon={Layers}
                    color="bg-slate-100 text-slate-700"
                />
                <PriceStatCard
                    label="Total Items"
                    value={summary.total_items ?? 0}
                    sub={`${summary.items_without_history ?? 0} without purchase history`}
                    icon={Boxes}
                    color="bg-cyan-50 text-cyan-700"
                />
                <PriceStatCard
                    label="Items w/ Price History"
                    value={summary.items_with_history ?? 0}
                    sub="Tracked across PO & Receipts"
                    icon={TrendingUp}
                    color="bg-emerald-50 text-emerald-700"
                />
                <PriceStatCard
                    label="Purchase Records"
                    value={summary.total_records ?? 0}
                    sub={dateFrom || dateTo ? `${dateFrom || "Start"} → ${dateTo || "Now"}` : "All active records"}
                    icon={FileText}
                    color="bg-indigo-50 text-indigo-700"
                />
            </div>

            {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
                    {error.message || "Failed to load Item Purchase Price Analysis."}
                </div>
            )}

            {isLoading ? (
                <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
                    Loading Item Purchase Price Analysis...
                </div>
            ) : activeGroup ? (
                <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                    <div className="bg-[#0F172A] px-4 py-3 text-white flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-bold uppercase tracking-wide flex items-center gap-2">
                            <Boxes className="h-4 w-4 text-slate-300" />
                            {activeGroup.group_name} ({activeGroup.total_items} Items)
                        </div>
                        <div className="text-xs text-slate-300 flex items-center gap-3">
                            <span>Min: <strong className="text-emerald-300">{activeGroup.min_price != null ? money(activeGroup.min_price) : "N/A"}</strong></span>
                            <span>Max: <strong className="text-rose-300">{activeGroup.max_price != null ? money(activeGroup.max_price) : "N/A"}</strong></span>
                        </div>
                    </div>
                    {renderItemTable(activeGroup.items || [])}
                </div>
            ) : (
                <div className="space-y-3">
                    <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                        <div className="overflow-x-auto">
                            <table className="w-full min-w-[850px] table-fixed text-sm">
                                <thead className="bg-[#0F172A] text-white text-xs font-bold uppercase tracking-wider">
                                    <tr>
                                        <th className="px-4 py-3 text-center w-[7%]">S.No.</th>
                                        <th className="px-4 py-3 text-left w-[25%]">Group Name</th>
                                        <th className="px-4 py-3 text-right w-[15%]">Total Items</th>
                                        <th className="px-4 py-3 text-right w-[18%]">Min Price</th>
                                        <th className="px-4 py-3 text-right w-[18%]">Max Price</th>
                                        <th className="px-4 py-3 text-center w-[17%]">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                    {pagedGroups.length > 0 ? (
                                        pagedGroups.map((g, idx) => {
                                            const expanded = Boolean(expandedGroups[g.group_name]);
                                            const globalIdx = (Math.min(groupPage, totalGroupPages) - 1) * GROUPS_PAGE_SIZE + idx + 1;
                                            return (
                                                <Fragment key={g.group_name}>
                                                    <tr className="hover:bg-slate-50 transition-colors">
                                                        <td className="px-4 py-3 text-center text-slate-500 font-medium">{globalIdx}</td>
                                                        <td className="px-4 py-3 max-w-[280px]">
                                                            <button
                                                                type="button"
                                                                onClick={() => toggleGroup(g.group_name)}
                                                                className="inline-flex max-w-full items-center gap-2 font-bold text-slate-900 hover:text-cyan-700 text-left"
                                                            >
                                                                {expanded ? (
                                                                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                                                                ) : (
                                                                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
                                                                )}
                                                                <span className="truncate">{g.group_name}</span>
                                                            </button>
                                                        </td>
                                                        <td className="px-4 py-3 text-right">
                                                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                                                                {g.total_items}
                                                            </span>
                                                        </td>
                                                        <td className="px-4 py-3 text-right font-bold tabular-nums text-emerald-700">
                                                            {g.min_price != null ? money(g.min_price) : <span className="text-xs font-normal italic text-slate-400">No History</span>}
                                                        </td>
                                                        <td className="px-4 py-3 text-right font-bold tabular-nums text-rose-700">
                                                            {g.max_price != null ? money(g.max_price) : <span className="text-xs font-normal italic text-slate-400">No History</span>}
                                                        </td>
                                                        <td className="px-4 py-3 text-center">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                onClick={() => setActiveGroupName(g.group_name)}
                                                                className="h-8 border-cyan-200 bg-cyan-50/70 text-cyan-800 hover:bg-cyan-100"
                                                            >
                                                                <Eye className="mr-1.5 h-3.5 w-3.5" />
                                                                View Details
                                                            </Button>
                                                        </td>
                                                    </tr>
                                                    {expanded && (
                                                        <tr>
                                                            <td colSpan={6} className="bg-slate-50 p-3 border-t border-slate-200">
                                                                <div className="rounded-lg border border-slate-200 overflow-hidden bg-white">
                                                                    {renderItemTable(g.items || [])}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    )}
                                                </Fragment>
                                            );
                                        })
                                    ) : (
                                        <tr>
                                            <td colSpan={6} className="p-12 text-center text-slate-500">
                                                No inventory groups match the selected filters.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Pagination */}
                    {totalGroupPages > 1 && (
                        <div className="flex items-center justify-between text-xs text-slate-600 px-1">
                            <span>
                                Showing page <strong>{Math.min(groupPage, totalGroupPages)}</strong> of <strong>{totalGroupPages}</strong> ({groups.length} groups)
                            </span>
                            <div className="flex items-center gap-1.5">
                                <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={groupPage <= 1}
                                    onClick={() => setGroupPage((p) => Math.max(1, p - 1))}
                                >
                                    Previous
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    disabled={groupPage >= totalGroupPages}
                                    onClick={() => setGroupPage((p) => Math.min(totalGroupPages, p + 1))}
                                >
                                    Next
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Min / Max / Latest Price Detail Modal */}
            <Dialog open={Boolean(priceDetailModal)} onOpenChange={(open) => { if (!open) setPriceDetailModal(null); }}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            {priceDetailModal?.title}
                        </DialogTitle>
                        <DialogDescription>
                            Complete purchase record details from {priceDetailModal?.record?.source || "system"}.
                        </DialogDescription>
                    </DialogHeader>
                    {priceDetailModal?.record && (
                        <div className="grid grid-cols-2 gap-3 text-sm pt-2">
                            <div className="col-span-2 rounded-lg border bg-slate-50 p-3">
                                <p className="text-[11px] font-semibold uppercase text-slate-500">Item Name</p>
                                <p className="font-bold text-slate-900">{priceDetailModal.record.item_name}</p>
                                <p className="text-xs text-slate-500 mt-0.5">Group: {priceDetailModal.record.group_name}</p>
                            </div>
                            <div className="rounded-lg border p-2.5">
                                <p className="text-[11px] text-slate-500">Vendor Name</p>
                                <p className="font-semibold text-slate-900">{priceDetailModal.record.vendor_name}</p>
                            </div>
                            <div className="rounded-lg border p-2.5">
                                <p className="text-[11px] text-slate-500">Purchase Date</p>
                                <p className="font-semibold text-slate-900">{fmtDate(priceDetailModal.record.purchase_date)}</p>
                            </div>
                            <div className="rounded-lg border p-2.5">
                                <p className="text-[11px] text-slate-500">PO Number</p>
                                {findPoOrder(priceDetailModal.record.po_number) && onOpenPo ? (
                                    <button
                                        type="button"
                                        onClick={() => handleOpenPoByNumber(priceDetailModal.record.po_number)}
                                        className="font-semibold text-cyan-700 hover:text-cyan-900 hover:underline cursor-pointer"
                                        title="Click to open full Purchase Order"
                                    >
                                        {priceDetailModal.record.po_number}
                                    </button>
                                ) : (
                                    <p className="font-semibold text-slate-900">{priceDetailModal.record.po_number}</p>
                                )}
                            </div>
                            <div className="rounded-lg border p-2.5">
                                <p className="text-[11px] text-slate-500">Invoice Number</p>
                                <p className="font-semibold text-slate-900">{priceDetailModal.record.invoice_number}</p>
                            </div>
                            <div className="rounded-lg border p-2.5">
                                <p className="text-[11px] text-slate-500">Received Quantity</p>
                                <p className="font-semibold text-slate-900 tabular-nums">
                                    {qty(priceDetailModal.record.quantity)} {priceDetailModal.record.uom}
                                </p>
                            </div>
                            <div className="rounded-lg border p-2.5">
                                <p className="text-[11px] text-slate-500">Purchase Rate ({priceDetailModal.record.uom})</p>
                                <p className={`inline-block rounded px-2 py-0.5 font-bold tabular-nums ${priceDetailModal.badgeClass}`}>
                                    {money(priceDetailModal.record.unit_rate)}
                                </p>
                            </div>
                            <div className="col-span-2 rounded-lg border p-2.5 flex items-center justify-between">
                                <div>
                                    <p className="text-[11px] text-slate-500">Tax Basis</p>
                                    <p className="font-semibold text-slate-900">{priceDetailModal.record.gst_status}</p>
                                </div>
                                <div className="text-right">
                                    <p className="text-[11px] text-slate-500">Total (incl. GST)</p>
                                    <p className="font-bold text-slate-900 tabular-nums">{money(priceDetailModal.record.total_with_gst)}</p>
                                </div>
                            </div>
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            {/* Complete Price History Modal */}
            <Dialog open={Boolean(historyModalItem)} onOpenChange={(open) => { if (!open) setHistoryModalItem(null); }}>
                <DialogContent className="max-w-5xl max-h-[88vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex flex-wrap items-center justify-between gap-2 pr-6">
                            <span>Price History — {historyModalItem?.item_name}</span>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setHistorySort((s) => (s === "desc" ? "asc" : "desc"))}
                            >
                                <ArrowUpDown className="mr-1.5 h-3.5 w-3.5" />
                                {historySort === "desc" ? "Newest → Oldest" : "Oldest → Newest"}
                            </Button>
                        </DialogTitle>
                        <DialogDescription>
                            Group: {historyModalItem?.group_name} | UOM: {historyModalItem?.uom} | {sortedHistory.length} records
                        </DialogDescription>
                    </DialogHeader>
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full min-w-[850px] text-sm">
                            <thead className="bg-slate-100 text-xs font-bold uppercase text-slate-600 border-b">
                                <tr>
                                    <th className="px-3 py-2.5 text-center w-12">S.No.</th>
                                    <th className="px-3 py-2.5 text-left">Purchase Date</th>
                                    <th className="px-3 py-2.5 text-left">Vendor Name</th>
                                    <th className="px-3 py-2.5 text-left">PO Number</th>
                                    <th className="px-3 py-2.5 text-left">Invoice No.</th>
                                    <th className="px-3 py-2.5 text-right">Purchase Qty</th>
                                    <th className="px-3 py-2.5 text-center">UOM</th>
                                    <th className="px-3 py-2.5 text-right">Unit Price</th>
                                    <th className="px-3 py-2.5 text-left">GST</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {sortedHistory.map((h, i) => {
                                    const canOpenPo = Boolean(findPoOrder(h.po_number) && onOpenPo);
                                    return (
                                        <tr key={h.record_id || i} className={h._isOtherUom ? "bg-amber-50/40 hover:bg-amber-50/80" : "hover:bg-slate-50"}>
                                            <td className="px-3 py-2.5 text-center text-xs text-slate-500">{i + 1}</td>
                                            <td className="px-3 py-2.5 whitespace-nowrap text-xs font-medium">{fmtDate(h.purchase_date)}</td>
                                            <td className="px-3 py-2.5 text-xs font-semibold text-slate-900">{h.vendor_name}</td>
                                            <td className="px-3 py-2.5 text-xs whitespace-nowrap">
                                                {canOpenPo ? (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleOpenPoByNumber(h.po_number)}
                                                        className="font-semibold text-cyan-700 hover:text-cyan-900 hover:underline cursor-pointer"
                                                        title="Click to view full Purchase Order"
                                                    >
                                                        {h.po_number}
                                                    </button>
                                                ) : (
                                                    <span className="text-cyan-800">{h.po_number}</span>
                                                )}
                                            </td>
                                            <td className="px-3 py-2.5 text-xs text-slate-700 whitespace-nowrap">{h.invoice_number}</td>
                                            <td className="px-3 py-2.5 text-right text-xs tabular-nums">{qty(h.quantity)}</td>
                                            <td className="px-3 py-2.5 text-center text-xs">
                                                <span className={h._isOtherUom ? "rounded border border-amber-300 bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-900" : ""}>
                                                    {h.uom}
                                                </span>
                                            </td>
                                            <td className="px-3 py-2.5 text-right text-xs font-bold tabular-nums text-slate-900">{money(h.unit_rate)}</td>
                                            <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">{h.gst_status}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Vendor-wise Price Comparison Modal */}
            <Dialog open={Boolean(vendorCompItem)} onOpenChange={(open) => { if (!open) setVendorCompItem(null); }}>
                <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Users className="h-5 w-5 text-indigo-600" />
                            Vendor Price Comparison — {vendorCompItem?.item_name}
                        </DialogTitle>
                        <DialogDescription>
                            Sorted by lowest Min Price first (UOM: {vendorCompItem?.uom}, excluding GST for fair comparison).
                        </DialogDescription>
                    </DialogHeader>
                    <div className="overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full text-sm">
                            <thead className="bg-slate-100 text-xs font-bold uppercase text-slate-600 border-b">
                                <tr>
                                    <th className="px-3 py-2.5 text-left">Vendor Name</th>
                                    <th className="px-3 py-2.5 text-right">Min Price</th>
                                    <th className="px-3 py-2.5 text-right">Max Price</th>
                                    <th className="px-3 py-2.5 text-right">Latest Price</th>
                                    <th className="px-3 py-2.5 text-right">Average Price</th>
                                    <th className="px-3 py-2.5 text-right">Total Purchase Qty</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {(vendorCompItem?.vendor_comparison || []).map((vc, i) => (
                                    <tr key={vc.vendor_name} className={i === 0 ? "bg-emerald-50/60" : "hover:bg-slate-50"}>
                                        <td className="px-3 py-2.5 font-semibold text-slate-900">
                                            {vc.vendor_name}
                                            {i === 0 && (
                                                <span className="ml-2 inline-flex items-center gap-0.5 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                                    <TrendingDown className="h-3 w-3" /> Lowest
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-bold tabular-nums text-emerald-700">{money(vc.min_price)}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-rose-700">{money(vc.max_price)}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-blue-700">{money(vc.latest_price)}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-800">{money(vc.avg_price)}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums font-medium text-slate-700">
                                            {qty(vc.total_purchase_qty)} {vc.uom}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
}
