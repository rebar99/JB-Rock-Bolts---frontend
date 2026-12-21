import { useRef, useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConstants } from "@/lib/constants";
import { fetchReport, fetchFulfillmentReport, fetchPendingPOs, fetchPOFulfillmentSummary, openPODocument, exportCombinedReport, importCombinedReport, fetchSale, fetchSalesFilterOptions, fetchCreditNotesBySale, resolveFileUrl } from "@/lib/api";
import { inr, fmtDate, round2 } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { getCurrentUser } from "@/lib/currentUser";
import { toast } from "sonner";
import { Download, Upload, IndianRupee, Package, TrendingUp, ClipboardList, BarChart3, Clock, FileText, UploadCloud, Printer, CheckCircle2, LayoutDashboard, ChevronDown, Search, X, Eye } from "lucide-react";
import { useSortableRows } from "@/hooks/useSortableRows";
import { useResizableColumns } from "@/hooks/useResizableColumns";
import { useColumnFilters } from "@/hooks/useColumnFilters";
import { SortableHeader } from "@/components/SortableHeader";
import { FilterableHeader } from "@/components/FilterableHeader";
import { StickyScrollArea } from "@/components/StickyScrollArea";
import WorkOrderReport from "@/pages/WorkOrderReport";
import OverviewReport from "@/pages/OverviewReport";
import DataVerificationBadge from "@/components/DataVerificationBadge";
import { PurchaseOrderDetailsDialog } from "@/components/PurchaseOrderDetailsDialog";

// Guards footer quantity totals against floating-point drift from repeated
// addition (e.g. 0.1 + 0.2 producing 0.30000000000000004).
const roundQty = (n) => Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;

const parseDDMMYYYY = (str) => {
    if (!str || typeof str !== "string") return null;
    const parts = str.trim().split("-");
    if (parts.length !== 3) return null;
    const [dd, mm, yyyy] = parts.map(Number);
    if (!dd || !mm || !yyyy) return null;
    const d = new Date(yyyy, mm - 1, dd);
    return Number.isNaN(d.getTime()) ? null : d;
};

const getUploadedDocs = (row) => {
    const docs = [];
    const add = (raw, label) => {
        if (!raw) return;
        const urls = String(raw).split(";").map((u) => u.trim()).filter(Boolean);
        urls.forEach((url, i) => {
            const name = urls.length > 1 ? `${label} ${i + 1}` : label;
            const fileName = url.split("/").pop()?.split("?")[0] || name;
            docs.push({ label: name, url, fileName });
        });
    };
    add(row?.invoice_url, "Invoice");
    add(row?.e_way_bill_url, "e-Way Bill");
    add(row?.delivery_challan_url, "Challan");
    return docs;
};

const downloadUploadedFile = async (url, fileName) => {
    const fullUrl = resolveFileUrl(url);
    if (!fullUrl) return;
    try {
        const res = await fetch(fullUrl);
        if (!res.ok) throw new Error("Download failed");
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = fileName || "document";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(blobUrl);
    } catch {
        // Fallback: open in new tab if fetch/CORS blocks direct blob download
        const a = document.createElement("a");
        a.href = fullUrl;
        a.download = fileName || "document";
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        document.body.appendChild(a);
        a.click();
        a.remove();
    }
};

// Pill-style UOM filter tab — active uses the app's primary brand color
// (theme token, so it stays correct in dark mode too); inactive is a plain
// card surface with a subtle border. Scale + shadow give a tactile
// hover/press feel without introducing any new colors outside the theme.
const pillTabClass =
    "rounded-full px-5 py-2.5 text-[15px] font-semibold border transition-all duration-200 ease-in-out " +
    "hover:scale-[1.03] active:scale-[0.97] " +
    "data-[state=inactive]:bg-card data-[state=inactive]:text-foreground data-[state=inactive]:border-border " +
    "data-[state=inactive]:hover:border-primary/50 data-[state=inactive]:hover:bg-muted/50 " +
    "data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:border-primary data-[state=active]:shadow-md";

const SALES_WIDTHS = { sno: 56, date: 100, invoice_number: 130, po_number: 130, client_name: 150, project: 140, subtotal: 110, gst_amount: 110, price: 120, action: 96, payment_status: 100 };
const PENDING_WIDTHS = { sno: 56, date: 100, invoice_number: 140, po_number: 130, client_name: 140, project: 120, item: 160, total_qty: 100, delivered_qty: 100, pending_qty: 100, delivered_payment: 130, pending_total: 130, action: 72, status: 110 };
const COMPLETED_WIDTHS = { sno: 56, date: 100, client_name: 140, project: 120, po_number: 130, item: 160, total_required: 110, delivered: 110 };

// Column accessors shared by sorting and the Excel-style filter checklists —
// each returns the same value the column sorts by, so "Sort A to Z" and the
// filter's distinct-value list always agree with each other.
const CompletedColumnAccessors = {
    date: (r) => r.date,
    client_name: (r) => r.client_name,
    project: (r) => r.project,
    po_number: (r) => r.po_number,
    item: (r) => r.item,
    total_required: (r) => r.total_required,
    delivered: (r) => r.delivered,
};
const SalesColumnAccessors = {
    date: (r) => r.date,
    invoice_number: (r) => r.invoice_number,
    po_number: (r) => r.po_number,
    client_name: (r) => r.client_name,
    project: (r) => r.location,
    subtotal: (r) => r.subtotal,
    gst_amount: (r) => r.gst_amount,
    price: (r) => r.price,
    payment_status: (r) => r.payment_status,
};
const PendingColumnAccessors = {
    date: (r) => r.date,
    invoice_number: (r) => r.invoice_number,
    po_number: (r) => r.po_number,
    client_name: (r) => r.client_name,
    project: (r) => r.project,
    item: (r) => r.item,
    total_qty: (r) => r.total_qty,
    delivered_qty: (r) => r.delivered_qty,
    pending_qty: (r) => r.pending_qty,
    delivered_payment: (r) => r.delivered_payment,
    pending_total: (r) => r.pending_total,
    status: (r) => r.status,
};

const applyColumnFilters = (rows, filters, accessors) => {
    const keys = Object.keys(filters);
    if (keys.length === 0) return rows;
    return rows.filter((r) =>
        keys.every((k) => {
            const v = accessors[k](r);
            return filters[k].has(v == null || v === "" ? "—" : String(v));
        })
    );
};

const SHEET_OPTIONS = [
    { id: "completed",   label: "Completed PO Report", desc: "Purchase orders that are fully delivered" },
    { id: "sales",       label: "Sales Report",       desc: "Invoice records with payment status" },
    { id: "pending-pos", label: "Pending POs Report", desc: "Open purchase orders with pending values" },
];

const Reports = () => {
    const qc = useQueryClient();
    const { products } = useConstants();
    const [searchParams] = useSearchParams();
    const requestedSection = searchParams.get("section");
    const [reportSection, setReportSection] = useState(() => ["overview", "po", "wo"].includes(requestedSection) ? requestedSection : (sessionStorage.getItem('reports_section') || "po"));
    const initialTab = searchParams.get("tab");
    const [tab, setTab] = useState(() => {
        if (["completed", "sales", "pending"].includes(initialTab)) return initialTab;
        return sessionStorage.getItem('reports_tab') || "sales";
    });

    useEffect(() => {
        sessionStorage.setItem('reports_section', reportSection);
        sessionStorage.setItem('reports_tab', tab);
    }, [reportSection, tab]);
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [product, setProduct] = useState("all");
    const [selectedClients, setSelectedClients] = useState([]);
    const [clientDropdownOpen, setClientDropdownOpen] = useState(false);
    const [clientSearch, setClientSearch] = useState("");
    const [project, setProject] = useState("all");
    const [pendingUomTab, setPendingUomTab] = useState("all");
    const [pendingFrom, setPendingFrom] = useState("");
    const [pendingTo, setPendingTo] = useState("");
    const [pendingProduct, setPendingProduct] = useState("all");
    const [pendingSelectedClients, setPendingSelectedClients] = useState([]);
    const [pendingClientDropdownOpen, setPendingClientDropdownOpen] = useState(false);
    const [pendingClientSearch, setPendingClientSearch] = useState("");
    const [completedUomTab, setCompletedUomTab] = useState("all");

    // ── Combined export dialog ────────────────────────────────────────────────
    const [exportOpen, setExportOpen] = useState(false);
    const [exportSheets, setExportSheets] = useState(["completed", "sales", "pending-pos"]);
    const [exportFrom, setExportFrom] = useState("");
    const [exportTo, setExportTo] = useState("");
    const [exporting, setExporting] = useState(false);

    const toggleSheet = (id, checked) =>
        setExportSheets(prev => checked ? [...prev, id] : prev.filter(s => s !== id));

    const handleCombinedExport = async () => {
        if (exportSheets.length === 0) return toast.error("Select at least one report section");
        setExporting(true);
        const tid = toast.loading("Preparing combined Excel export…");
        try {
            const params = {};
            if (exportFrom) params.from_date = new Date(exportFrom).toISOString();
            if (exportTo)   params.to_date   = new Date(exportTo).toISOString();
            await exportCombinedReport(exportSheets, params);
            toast.success(
                `Exported ${exportSheets.length} sheet${exportSheets.length > 1 ? "s" : ""} to Excel`,
                { id: tid }
            );
            setExportOpen(false);
        } catch (err) {
            toast.error("Export failed: " + err.message, { id: tid });
        } finally {
            setExporting(false);
        }
    };

    // ── Combined import dialog ────────────────────────────────────────────────
    const [importOpen, setImportOpen] = useState(false);
    const [importFile, setImportFile] = useState(null);
    const [importConflict, setImportConflict] = useState("skip");
    const [importing, setImporting] = useState(false);
    const [importResult, setImportResult] = useState(null);
    const importFileRef = useRef(null);

    const openImport = () => {
        setImportFile(null);
        setImportResult(null);
        setImportOpen(true);
    };

    const handleImport = async () => {
        if (!importFile) return toast.error("Please select an Excel (.xlsx) file");
        setImporting(true);
        const tid = toast.loading("Importing…");
        try {
            const result = await importCombinedReport(importFile, importConflict, getCurrentUser());
            setImportResult(result);
            toast.success(
                `Import done — Created: ${result.created}, Updated: ${result.updated}, Skipped: ${result.skipped}`,
                { id: tid, duration: 6000 }
            );
            qc.invalidateQueries({ queryKey: ["report"] });
            qc.invalidateQueries({ queryKey: ["fulfillmentReport"] });
            qc.invalidateQueries({ queryKey: ["pendingPOsReport"] });
            qc.invalidateQueries({ queryKey: ["purchase-orders"] });
            qc.invalidateQueries({ queryKey: ["sales"] });
        } catch (err) {
            toast.error("Import failed: " + err.message, { id: tid });
        } finally {
            setImporting(false);
        }
    };

    // ── Query params ──────────────────────────────────────────────────────────
    const { data: salesFilterOptions } = useQuery({
        queryKey: ["salesFilterOptions"],
        queryFn: fetchSalesFilterOptions,
    });
    // Strip "M/s." prefix for sorting/deduplication (same logic as Dashboard)
    const stripMs = (s) => (s || "").replace(/^(m\/s\.?\s*)+/i, "").trim();

    const salesClientOptions = useMemo(() => {
        const raw = salesFilterOptions?.clients ?? [];
        const seen = new Set();
        return raw
            .filter((c) => {
                const key = stripMs(c).toLowerCase();
                if (!key || seen.has(key)) return false;
                seen.add(key);
                return true;
            })
            .sort((a, b) => stripMs(a).localeCompare(stripMs(b)));
    }, [salesFilterOptions]);

    const salesProductOptions = salesFilterOptions?.products ?? [];
    const salesProjectOptions = salesFilterOptions?.projects ?? [];

    const filteredClientOptions = useMemo(() => {
        const q = clientSearch.trim().toLowerCase();
        if (!q) return salesClientOptions;
        return salesClientOptions.filter((c) => c.toLowerCase().includes(q));
    }, [salesClientOptions, clientSearch]);

    const toggleClientSelection = (clientName) => {
        setSelectedClients((prev) =>
            prev.includes(clientName)
                ? prev.filter((c) => c !== clientName)
                : [...prev, clientName]
        );
    };

    const salesParams = {
        from_date: from ? new Date(from).toISOString() : undefined,
        to_date:   to   ? new Date(to).toISOString()   : undefined,
        product:   product !== "all" ? product : undefined,
        client:    selectedClients.length > 0 ? selectedClients.join("||") : undefined,
        project:   project !== "all" ? project : undefined,
    };
    const { data: salesData,       isLoading: salesLoading }       = useQuery({ queryKey: ["report", salesParams],            queryFn: () => fetchReport(salesParams),          enabled: tab === "sales" });

    // Footer totals: summed straight from the exact rows the table below
    // renders (search/date-filter, then Excel-style column-filter) — so they
    // always match what's on screen. No separate query, no cache; this
    // recomputes on every render, which means it automatically reflects any
    // add/edit/delete/filter/search change.
    const salesRows = salesData?.rows ?? [];
    const { filters: salesFilters, setFilter: setSalesFilter } = useColumnFilters();
    const salesFilteredRows = applyColumnFilters(salesRows, salesFilters, SalesColumnAccessors);
    const salesTotals = {
        subtotal: salesFilteredRows.reduce((s, r) => s + (r.subtotal ?? 0), 0),
        gst: salesFilteredRows.reduce((s, r) => s + (r.gst_amount ?? 0), 0),
        creditNote: salesFilteredRows.reduce((s, r) => s + (r.credit_note_amount ?? 0), 0),
        freight: salesFilteredRows.reduce((s, r) => s + (r.freight ?? 0), 0),
        discountingCharges: salesFilteredRows.reduce((s, r) => s + (r.discounting_charges ?? 0), 0),
        // Grand Total = Subtotal + Freight + Discounting Charges + GST - Credit Note.
        // Using r.price (which clamps to 0 when CN > gross) would exclude CN
        // deductions on zero-qty invoices. Summing sub+freight+discounting+gst−cn per row gives
        // the correct net total that matches what is visible in the columns.
        grandTotal: salesFilteredRows.reduce((s, r) => s + (r.subtotal ?? 0) + (r.freight ?? 0) + (r.discounting_charges ?? 0) + (r.gst_amount ?? 0) - (r.credit_note_amount ?? 0), 0),
    };
    const [selectedClientForPending, setSelectedClientForPending] = useState(null);
    const { data: pendingData,     isLoading: pendingLoading }     = useQuery({ queryKey: ["pendingPOsReport"],                queryFn: fetchPendingPOs,                         enabled: tab === "pending" || !!selectedClientForPending });
    const { data: completedData,   isLoading: completedLoading }   = useQuery({ queryKey: ["fulfillmentReport"],               queryFn: () => fetchFulfillmentReport({}),        enabled: tab === "completed" });

    // Completed POs — the fulfillment report already gives Delivered/Pending
    // per PO; a PO counts as "Completed" here once nothing is left pending
    // (pending <= 0), regardless of the tiny floating-point noise repeated
    // qty additions elsewhere can leave behind. Then filtered by the
    // selected UOM tab (All/Nos/Meter), same pattern as Pending POs.
    const completedRowsCompleted = (completedData?.rows ?? []).filter((r) => (r.pending ?? 0) <= 0.0001);
    const completedRowsAll = completedUomTab === "all"
        ? completedRowsCompleted
        : completedRowsCompleted.filter((r) => (r.uom || "").trim().toLowerCase() === completedUomTab);
    const { filters: completedFilters, setFilter: setCompletedFilter } = useColumnFilters();
    const completedFilteredRows = applyColumnFilters(completedRowsAll, completedFilters, CompletedColumnAccessors);
    const completedTotals = {
        required: roundQty(completedFilteredRows.reduce((s, r) => s + (r.total_required ?? 0), 0)),
        delivered: roundQty(completedFilteredRows.reduce((s, r) => s + (r.delivered ?? 0), 0)),
        uom: completedFilteredRows[0]?.uom || "Nos",
    };

    // Pending POs — filtered by the selected UOM tab (All/Nos/Meter),
    // top filter bar (From Date, To Date, Client Name, Product), and then by
    // any active Excel-style column filters. The table body, KPI cards, and
    // footer totals all read from this same filtered array.
    const pendingRowsAll = pendingData?.rows ?? [];

    const selectedClientPendingPOs = useMemo(() => {
        if (!selectedClientForPending) return [];
        const key = stripMs(selectedClientForPending).toLowerCase();
        if (!key) return [];
        return pendingRowsAll.filter((r) => stripMs(r.client_name).toLowerCase() === key);
    }, [pendingRowsAll, selectedClientForPending]);

    const selectedClientPendingTotals = useMemo(() => ({
        count: selectedClientPendingPOs.length,
        totalQty: roundQty(selectedClientPendingPOs.reduce((s, r) => s + (r.total_qty ?? 0), 0)),
        deliveredQty: roundQty(selectedClientPendingPOs.reduce((s, r) => s + (r.delivered_qty ?? 0), 0)),
        pendingQty: roundQty(selectedClientPendingPOs.reduce((s, r) => s + (r.pending_qty ?? 0), 0)),
        pendingValue: selectedClientPendingPOs.reduce((s, r) => s + (r.pending_total ?? 0), 0),
        deliveredPayment: selectedClientPendingPOs.reduce((s, r) => s + (r.delivered_payment ?? 0), 0),
    }), [selectedClientPendingPOs]);

    const pendingClientOptions = useMemo(() => {
        const seen = new Set();
        return pendingRowsAll
            .map((r) => (r.client_name || "").trim())
            .filter((c) => {
                const key = stripMs(c).toLowerCase();
                if (!key || seen.has(key)) return false;
                seen.add(key);
                return true;
            })
            .sort((a, b) => stripMs(a).localeCompare(stripMs(b)));
    }, [pendingRowsAll]);

    const filteredPendingClientOptions = useMemo(() => {
        const q = pendingClientSearch.trim().toLowerCase();
        if (!q) return pendingClientOptions;
        return pendingClientOptions.filter((c) => c.toLowerCase().includes(q));
    }, [pendingClientOptions, pendingClientSearch]);

    const togglePendingClientSelection = (clientName) => {
        setPendingSelectedClients((prev) =>
            prev.includes(clientName)
                ? prev.filter((c) => c !== clientName)
                : [...prev, clientName]
        );
    };

    const pendingProductOptions = useMemo(() => {
        const set = new Set();
        pendingRowsAll.forEach((r) => {
            const raw = (r.item || "").trim();
            if (!raw || raw === "—") return;
            raw.split(",").forEach((part) => {
                const p = part.trim();
                if (p) set.add(p);
            });
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [pendingRowsAll]);

    const pendingRowsByTopFilters = useMemo(() => {
        const fromD = pendingFrom ? new Date(pendingFrom + "T00:00:00") : null;
        const toD = pendingTo ? new Date(pendingTo + "T23:59:59") : null;
        const selectedKeys = new Set(pendingSelectedClients.map((c) => stripMs(c).toLowerCase()));
        const prodLower = pendingProduct !== "all" ? pendingProduct.toLowerCase() : null;

        return pendingRowsAll.filter((r) => {
            if (fromD || toD) {
                const rowDate = parseDDMMYYYY(r.date);
                if (!rowDate) return false;
                if (fromD && rowDate < fromD) return false;
                if (toD && rowDate > toD) return false;
            }
            if (selectedKeys.size > 0) {
                const rowClientKey = stripMs(r.client_name || "").toLowerCase();
                if (!selectedKeys.has(rowClientKey)) return false;
            }
            if (prodLower) {
                const rowItem = (r.item || "").toLowerCase();
                if (!rowItem.includes(prodLower)) return false;
            }
            return true;
        });
    }, [pendingRowsAll, pendingFrom, pendingTo, pendingSelectedClients, pendingProduct]);

    const pendingRows = pendingUomTab === "all"
        ? pendingRowsByTopFilters
        : pendingRowsByTopFilters.filter((r) => (r.uom || "").trim().toLowerCase() === pendingUomTab);
    const { filters: pendingFilters, setFilter: setPendingFilter } = useColumnFilters();
    const pendingFilteredRows = applyColumnFilters(pendingRows, pendingFilters, PendingColumnAccessors);
    const pendingTotals = {
        totalQty: roundQty(pendingFilteredRows.reduce((s, r) => s + (r.total_qty ?? 0), 0)),
        deliveredQty: roundQty(pendingFilteredRows.reduce((s, r) => s + (r.delivered_qty ?? 0), 0)),
        pendingQty: roundQty(pendingFilteredRows.reduce((s, r) => s + (r.pending_qty ?? 0), 0)),
        deliveredPayment: pendingFilteredRows.reduce((s, r) => s + (r.delivered_payment ?? 0), 0),
        pendingPayment: pendingFilteredRows.reduce((s, r) => s + (r.pending_total ?? 0), 0),
        uom: pendingFilteredRows[0]?.uom || "Nos",
    };

    const { widths: salesWidths, startResize: startSalesResize } = useResizableColumns("colw:reports-sales", SALES_WIDTHS);
    const { sortedRows: sortedSalesRows, sortConfig: salesSortConfig, setSort: setSalesSort } = useSortableRows(salesFilteredRows);

    const { widths: pendingWidths, startResize: startPendingResize } = useResizableColumns("colw:reports-pending", PENDING_WIDTHS);
    const { sortedRows: sortedPendingRows, sortConfig: pendingSortConfig, setSort: setPendingSort } = useSortableRows(pendingFilteredRows);

    const { widths: completedWidths, startResize: startCompletedResize } = useResizableColumns("colw:reports-completed", COMPLETED_WIDTHS);
    const { sortedRows: sortedCompletedRows, sortConfig: completedSortConfig, setSort: setCompletedSort } = useSortableRows(completedFilteredRows);

    const [selectedPOId, setSelectedPOId] = useState(null);
    const [viewPODetailId, setViewPODetailId] = useState(null);
    const { data: selectedPO, isLoading: selectedPOLoading } = useQuery({
        queryKey: ["po-fulfillment-summary", selectedPOId],
        queryFn: () => fetchPOFulfillmentSummary(selectedPOId),
        enabled: !!selectedPOId,
    });
    const closeViewingPO = () => setSelectedPOId(null);
    const poDeliveryStatusBadge = (status) =>
        status === "Completed" ? "Delivered" : status === "Short Closed" ? "Short Closed" : status;

    const [selectedSaleId, setSelectedSaleId] = useState(null);
    const { data: selectedSale, isLoading: selectedSaleLoading } = useQuery({
        queryKey: ["sale-details", selectedSaleId],
        queryFn: () => fetchSale(selectedSaleId),
        enabled: !!selectedSaleId,
    });
    const { data: saleCreditNotes = [] } = useQuery({
        queryKey: ["credit-notes-by-sale", selectedSaleId],
        queryFn: () => fetchCreditNotesBySale(selectedSaleId),
        enabled: !!selectedSaleId,
    });
    const closeViewingSale = () => setSelectedSaleId(null);

    return (
        <div className="space-y-6">
            {/* ── Page header ─────────────────────────────────────────────────── */}
            <div className="text-center space-y-1">
                <h2 className="text-3xl md:text-4xl font-extrabold tracking-tight text-foreground">Reports & Analytics</h2>
                <p className="text-sm text-muted-foreground">Analyze your sales performance and order fulfillment.</p>
            </div>

            {/* ── Data Verification Status Banner ─────────────────────────────── */}
            <DataVerificationBadge />

            {/* ── Report section selector ─────────────────────────────────────── */}
            <Tabs value={reportSection} onValueChange={setReportSection} className="w-full">
                <TabsList className="grid w-full grid-cols-3 mb-6 p-1 bg-muted/50 rounded-xl">
                    <TabsTrigger value="overview" className="rounded-lg py-2 transition-all data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-md dark:data-[state=active]:bg-white dark:data-[state=active]:text-slate-900">
                        <LayoutDashboard className="h-4 w-4 mr-2" /> Overview
                    </TabsTrigger>
                    <TabsTrigger value="po" className="rounded-lg py-2 transition-all data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-md dark:data-[state=active]:bg-white dark:data-[state=active]:text-slate-900">
                        <FileText className="h-4 w-4 mr-2" /> Purchase Order Report
                    </TabsTrigger>
                    <TabsTrigger value="wo" className="rounded-lg py-2 transition-all data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-md dark:data-[state=active]:bg-white dark:data-[state=active]:text-slate-900">
                        <ClipboardList className="h-4 w-4 mr-2" /> Work Order Report
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="overview" className="space-y-6">
                    <OverviewReport />
                </TabsContent>

                <TabsContent value="po" className="space-y-6">
            <div className="flex flex-wrap items-end justify-end gap-3">
                <div className="flex flex-wrap gap-2">
                    <Button onClick={() => setExportOpen(true)} variant="outline" className="border-green-500 text-green-700 hover:bg-green-50">
                        <Download className="h-4 w-4 mr-2" /> Export Excel
                    </Button>
                    <Button onClick={openImport} variant="outline" className="border-blue-500 text-blue-700 hover:bg-blue-50">
                        <Upload className="h-4 w-4 mr-2" /> Import Excel
                    </Button>
                </div>
            </div>

            {/* ── Report tabs ─────────────────────────────────────────────────── */}
            <Tabs value={tab} onValueChange={setTab} className="w-full">
                <TabsList className="grid w-full grid-cols-3 mb-6 p-1 bg-muted/50 rounded-xl">
                    <TabsTrigger value="completed" className="rounded-lg py-2 transition-all data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-md dark:data-[state=active]:bg-white dark:data-[state=active]:text-slate-900">
                        <CheckCircle2 className="h-4 w-4 mr-2" /> Completed PO
                    </TabsTrigger>
                    <TabsTrigger value="sales" className="rounded-lg py-2 transition-all data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-md dark:data-[state=active]:bg-white dark:data-[state=active]:text-slate-900">
                        <BarChart3 className="h-4 w-4 mr-2" /> Sales
                    </TabsTrigger>
                    <TabsTrigger value="pending" className="rounded-lg py-2 transition-all data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-md dark:data-[state=active]:bg-white dark:data-[state=active]:text-slate-900">
                        <Clock className="h-4 w-4 mr-2" /> Pending POs
                    </TabsTrigger>
                </TabsList>

                {/* ── Completed PO Tab ─────────────────────────────────────────── */}
                <TabsContent value="completed" className="space-y-6">
                    <Tabs value={completedUomTab} onValueChange={setCompletedUomTab}>
                        <TabsList className="bg-transparent p-0 h-auto inline-flex flex-wrap gap-2 sm:gap-3">
                            <TabsTrigger value="all" className={pillTabClass}>All</TabsTrigger>
                            <TabsTrigger value="nos" className={pillTabClass}>Nos</TabsTrigger>
                            <TabsTrigger value="meter" className={pillTabClass}>Meter</TabsTrigger>
                        </TabsList>
                    </Tabs>
                    <Card className="shadow-card">
                        <StickyScrollArea scrollClassName="overflow-y-auto max-h-[calc(100vh-15rem)]">
                            <table className="w-full text-sm table-fixed">
                                <thead className="sticky top-0 z-20 bg-muted text-foreground text-sm font-bold uppercase tracking-wider shadow-[0_1px_0_0_hsl(var(--border))]">
                                    <tr>
                                        <SortableHeader label="S.No." width={completedWidths.sno} onResizeStart={startCompletedResize("sno")} />
                                        <FilterableHeader label="Date" columnKey="date" type="date" accessor={CompletedColumnAccessors.date} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.date} onResizeStart={startCompletedResize("date")} rows={completedRowsAll} filterValue={completedFilters.date} onApplyFilter={setCompletedFilter} />
                                        <FilterableHeader label="Client Name" columnKey="client_name" accessor={CompletedColumnAccessors.client_name} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.client_name} onResizeStart={startCompletedResize("client_name")} rows={completedRowsAll} filterValue={completedFilters.client_name} onApplyFilter={setCompletedFilter} />
                                        <FilterableHeader label="Project" columnKey="project" accessor={CompletedColumnAccessors.project} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.project} onResizeStart={startCompletedResize("project")} rows={completedRowsAll} filterValue={completedFilters.project} onApplyFilter={setCompletedFilter} />
                                        <FilterableHeader label="PO Number" columnKey="po_number" accessor={CompletedColumnAccessors.po_number} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.po_number} onResizeStart={startCompletedResize("po_number")} rows={completedRowsAll} filterValue={completedFilters.po_number} onApplyFilter={setCompletedFilter} />
                                        <FilterableHeader label="Item" columnKey="item" accessor={CompletedColumnAccessors.item} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.item} onResizeStart={startCompletedResize("item")} rows={completedRowsAll} filterValue={completedFilters.item} onApplyFilter={setCompletedFilter} />
                                        <FilterableHeader label="PO Quantity" columnKey="total_required" type="number" align="right" accessor={CompletedColumnAccessors.total_required} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.total_required} onResizeStart={startCompletedResize("total_required")} rows={completedRowsAll} filterValue={completedFilters.total_required} onApplyFilter={setCompletedFilter} />
                                        <FilterableHeader label="Delivered Quantity" columnKey="delivered" type="number" align="right" accessor={CompletedColumnAccessors.delivered} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.delivered} onResizeStart={startCompletedResize("delivered")} rows={completedRowsAll} filterValue={completedFilters.delivered} onApplyFilter={setCompletedFilter} />
                                    </tr>
                                </thead>
                                <tbody>
                                    {completedLoading && <tr><td colSpan={8} className="px-5 py-12 text-center text-muted-foreground">Loading...</td></tr>}
                                    {sortedCompletedRows.map((r, idx) => (
                                        <tr key={r.id} className={`border-t border-border hover:bg-muted/30 transition-colors text-[12.5px]${r.remark ? " bg-amber-50 dark:bg-amber-950/20" : ""}`}>
                                            <td className="px-2 py-3 text-center text-muted-foreground">{idx + 1}</td>
                                            <td className="px-2 py-3 text-center text-muted-foreground whitespace-nowrap">{r.date}</td>
                                            <td className="px-2 py-3 text-center font-semibold text-foreground truncate" title={r.client_name}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedPOId(r.id)}>
                                                    {r.client_name}
                                                </button>
                                            </td>
                                            <td className="px-2 py-3 text-center text-muted-foreground truncate" title={r.project}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedPOId(r.id)}>
                                                    {r.project}
                                                </button>
                                            </td>
                                            <td className="px-2 py-3 text-center font-semibold text-primary truncate" title={r.po_number}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedPOId(r.id)}>
                                                    {r.po_number}
                                                </button>
                                            </td>
                                            <td className="px-2 py-3 text-center text-foreground font-medium truncate" title={r.item}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedPOId(r.id)}>
                                                    {r.item}
                                                </button>
                                            </td>
                                            <td className="px-2 py-3 text-center font-medium whitespace-nowrap">{r.total_required} <span className="text-[10px] text-muted-foreground">{r.uom}</span></td>
                                            <td className="px-2 py-3 text-center font-bold text-success whitespace-nowrap" style={{color:"var(--success)"}}>{r.delivered} <span className="text-[10px] text-muted-foreground">{r.uom}</span></td>
                                        </tr>
                                    ))}
                                    {!completedLoading && sortedCompletedRows.length === 0 && (
                                        <tr><td colSpan={8} className="px-5 py-12 text-center text-muted-foreground">No completed POs yet.</td></tr>
                                    )}
                                </tbody>
                                {!completedLoading && completedFilteredRows.length > 0 && (
                                    <tfoot>
                                        <tr className="border-t-2 text-sm" style={{ backgroundColor: "#EFF6FF", borderTopColor: "#2563EB" }}>
                                            <td className="p-2 text-center font-bold" style={{ color: "#1D4ED8" }} colSpan={6}>TOTAL</td>
                                            <td className="px-2 py-3 text-center font-bold text-blue-600 whitespace-nowrap">
                                                {completedTotals.required} <span className="text-[10px] font-normal text-muted-foreground">{completedTotals.uom}</span>
                                            </td>
                                            <td className="px-2 py-3 text-center font-bold text-green-600 whitespace-nowrap">
                                                {completedTotals.delivered} <span className="text-[10px] font-normal text-muted-foreground">{completedTotals.uom}</span>
                                            </td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </StickyScrollArea>
                    </Card>
                </TabsContent>

                {/* ── Sales Tab ────────────────────────────────────────────────── */}
                <TabsContent value="sales" className="space-y-6">
                    <Card className="p-5 shadow-card">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="space-y-2">
                                <Label>From Date</Label>
                                <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label>To Date</Label>
                                <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label>Client Name</Label>
                                <Popover open={clientDropdownOpen} onOpenChange={setClientDropdownOpen}>
                                    <PopoverTrigger asChild>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            role="combobox"
                                            aria-expanded={clientDropdownOpen}
                                            className="w-full justify-between font-normal h-10 px-3"
                                        >
                                            <span className="truncate text-left">
                                                {selectedClients.length === 0
                                                    ? "All"
                                                    : selectedClients.length === 1
                                                        ? selectedClients[0]
                                                        : `${selectedClients.length} clients selected`}
                                            </span>
                                            <ChevronDown className="h-4 w-4 shrink-0 opacity-50 ml-2" />
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-[320px] p-0" align="start">
                                        <div className="p-2 border-b border-border flex items-center gap-2">
                                            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
                                            <Input
                                                value={clientSearch}
                                                onChange={(e) => setClientSearch(e.target.value)}
                                                placeholder="Search clients..."
                                                className="h-8 border-0 p-0 focus-visible:ring-0 shadow-none text-sm"
                                            />
                                            {clientSearch && (
                                                <button
                                                    type="button"
                                                    onClick={() => setClientSearch("")}
                                                    className="text-muted-foreground hover:text-foreground"
                                                >
                                                    <X className="h-3.5 w-3.5" />
                                                </button>
                                            )}
                                        </div>
                                        <div className="max-h-64 overflow-y-auto p-1">
                                            <div
                                                onClick={() => setSelectedClients([])}
                                                className="flex items-center gap-2 px-2 py-1.5 text-sm rounded-sm cursor-pointer hover:bg-accent"
                                            >
                                                <Checkbox
                                                    checked={selectedClients.length === 0}
                                                    onCheckedChange={() => setSelectedClients([])}
                                                />
                                                <span className="font-medium">All</span>
                                            </div>
                                            {filteredClientOptions.map((c) => {
                                                const checked = selectedClients.includes(c);
                                                return (
                                                    <div
                                                        key={c}
                                                        onClick={() => toggleClientSelection(c)}
                                                        className="flex items-center gap-2 px-2 py-1.5 text-sm rounded-sm cursor-pointer hover:bg-accent"
                                                    >
                                                        <Checkbox
                                                            checked={checked}
                                                            onCheckedChange={() => toggleClientSelection(c)}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                        <span className="truncate" title={c}>{c}</span>
                                                    </div>
                                                );
                                            })}
                                            {filteredClientOptions.length === 0 && (
                                                <div className="py-4 text-center text-xs text-muted-foreground">
                                                    No clients found
                                                </div>
                                            )}
                                        </div>
                                        {selectedClients.length > 0 && (
                                            <div className="p-2 border-t border-border flex items-center justify-between text-xs bg-muted/30">
                                                <span className="text-muted-foreground">
                                                    {selectedClients.length} selected
                                                </span>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    className="h-6 px-2 text-xs"
                                                    onClick={() => setSelectedClients([])}
                                                >
                                                    Clear
                                                </Button>
                                            </div>
                                        )}
                                    </PopoverContent>
                                </Popover>
                            </div>
                            <div className="space-y-2">
                                <Label>Product</Label>
                                <Select value={product} onValueChange={setProduct}>
                                    <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All</SelectItem>
                                        {salesProductOptions.map((p) => (
                                            <SelectItem key={p} value={p}>{p}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </Card>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                        <Card className="p-5 shadow-card border-l-4 border-primary">
                            <div className="flex items-center gap-3">
                                <div className="h-11 w-11 rounded-xl bg-primary/10 grid place-items-center"><IndianRupee className="h-5 w-5 text-primary" /></div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Total Basic Sales</div>
                                    <div className="text-2xl font-bold text-foreground">{inr(salesData?.rows?.reduce((s, r) => s + (r.subtotal ?? 0), 0) ?? 0)}</div>
                                </div>
                            </div>
                        </Card>
                        <Card className="p-5 shadow-card border-l-4 border-blue-500">
                            <div className="flex items-center gap-3">
                                <div className="h-11 w-11 rounded-xl bg-blue-500/10 grid place-items-center"><TrendingUp className="h-5 w-5 text-blue-500" /></div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Total GST Amount</div>
                                    <div className="text-2xl font-bold text-foreground">{inr(salesData?.rows?.reduce((s, r) => s + (r.gst_amount ?? 0), 0) ?? 0)}</div>
                                </div>
                            </div>
                        </Card>
                        <Card className="p-5 shadow-card border-l-4 border-success">
                            <div className="flex items-center gap-3">
                                <div className="h-11 w-11 rounded-xl bg-success/15 grid place-items-center"><TrendingUp className="h-5 w-5 text-success" /></div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Total Basic Sales + GST</div>
                                    <div className="text-2xl font-bold text-foreground">{inr(salesData?.rows?.reduce((s, r) => s + (r.subtotal ?? 0) + (r.gst_amount ?? 0), 0) ?? 0)}</div>
                                </div>
                            </div>
                        </Card>
                        <Card className="p-5 shadow-card border-l-4 border-accent">
                            <div className="flex items-center gap-3">
                                <div className="h-11 w-11 rounded-xl bg-accent/15 grid place-items-center"><Package className="h-5 w-5 text-accent" /></div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Total no. Invoice</div>
                                    <div className="text-2xl font-bold text-foreground">{salesData?.record_count ?? 0}</div>
                                </div>
                            </div>
                        </Card>
                    </div>
                    <Card className="shadow-card">
                        <StickyScrollArea scrollClassName="overflow-y-auto max-h-[calc(100vh-15rem)]">
                            <table className="w-full text-sm table-fixed">
                                <thead className="sticky top-0 z-20 bg-muted text-foreground text-sm font-bold uppercase tracking-wider shadow-[0_1px_0_0_hsl(var(--border))]">
                                    <tr>
                                        <SortableHeader label="S.No." width={salesWidths.sno} onResizeStart={startSalesResize("sno")} />
                                        <FilterableHeader label="Invoice Date" columnKey="date" type="date" accessor={SalesColumnAccessors.date} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.date} onResizeStart={startSalesResize("date")} rows={salesRows} filterValue={salesFilters.date} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="Invoice No" columnKey="invoice_number" accessor={SalesColumnAccessors.invoice_number} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.invoice_number} onResizeStart={startSalesResize("invoice_number")} rows={salesRows} filterValue={salesFilters.invoice_number} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="PO No" columnKey="po_number" accessor={SalesColumnAccessors.po_number} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.po_number} onResizeStart={startSalesResize("po_number")} rows={salesRows} filterValue={salesFilters.po_number} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="Client Name" columnKey="client_name" accessor={SalesColumnAccessors.client_name} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.client_name} onResizeStart={startSalesResize("client_name")} rows={salesRows} filterValue={salesFilters.client_name} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="Project" columnKey="project" accessor={SalesColumnAccessors.project} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.project} onResizeStart={startSalesResize("project")} rows={salesRows} filterValue={salesFilters.project} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="Subtotal" columnKey="subtotal" type="number" align="right" accessor={SalesColumnAccessors.subtotal} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.subtotal} onResizeStart={startSalesResize("subtotal")} rows={salesRows} filterValue={salesFilters.subtotal} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="GST Amount" columnKey="gst_amount" type="number" align="right" accessor={SalesColumnAccessors.gst_amount} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.gst_amount} onResizeStart={startSalesResize("gst_amount")} rows={salesRows} filterValue={salesFilters.gst_amount} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="Grand Total" columnKey="price" type="number" align="right" accessor={SalesColumnAccessors.price} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.price} onResizeStart={startSalesResize("price")} rows={salesRows} filterValue={salesFilters.price} onApplyFilter={setSalesFilter} />
                                        <SortableHeader label="Action" width={salesWidths.action} onResizeStart={startSalesResize("action")} />
                                        <FilterableHeader label="Payment" columnKey="payment_status" accessor={SalesColumnAccessors.payment_status} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.payment_status} onResizeStart={startSalesResize("payment_status")} rows={salesRows} filterValue={salesFilters.payment_status} onApplyFilter={setSalesFilter} />
                                    </tr>
                                </thead>
                                <tbody>
                                    {salesLoading && <tr><td colSpan={11} className="px-5 py-12 text-center text-muted-foreground">Loading...</td></tr>}
                                    {sortedSalesRows.map((r, idx) => (
                                        <tr key={r.id} className={`border-t border-border hover:bg-muted/30 transition-colors text-[12.5px]${r.payment_note ? " bg-amber-50 dark:bg-amber-950/20" : ""}`}>
                                            <td className="px-2 py-3 text-center text-muted-foreground">{idx + 1}</td>
                                            <td className="px-2 py-3 text-center text-muted-foreground whitespace-nowrap">{r.date}</td>
                                            <td className="px-2 py-3 text-center text-primary font-medium truncate" title={r.invoice_number}>
                                                {r.invoice_number ? (
                                                    <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedSaleId(r.id)}>
                                                        {r.invoice_number}
                                                    </button>
                                                ) : "—"}
                                            </td>
                                            <td className="px-2 py-3 text-center text-muted-foreground truncate" title={r.po_number}>
                                                {r.po_number && r.po_id ? (
                                                    <button
                                                        type="button"
                                                        className="text-center w-full text-primary font-medium hover:underline focus:outline-none truncate"
                                                        title={`View PO ${r.po_number}`}
                                                        onClick={() => setViewPODetailId(r.po_id)}
                                                    >
                                                        {r.po_number}
                                                    </button>
                                                ) : (r.po_number || "—")}
                                            </td>
                                            <td className="px-2 py-3 text-center font-semibold text-foreground truncate" title={r.client_name ? `Click to view pending POs for ${r.client_name}` : undefined}>
                                                {r.client_name ? (
                                                    <button
                                                        type="button"
                                                        className="text-center w-full font-semibold text-foreground hover:text-primary hover:underline focus:outline-none truncate"
                                                        onClick={() => setSelectedClientForPending(r.client_name)}
                                                    >
                                                        {r.client_name}
                                                    </button>
                                                ) : "—"}
                                            </td>
                                            <td className="px-2 py-3 text-center text-muted-foreground truncate" title={r.location}>{r.location || "—"}</td>
                                            <td className="px-2 py-3 text-center font-medium">{inr(r.subtotal)}</td>
                                            <td className="px-2 py-3 text-center font-medium text-blue-500">{inr(r.gst_amount)}</td>
                                            <td className="px-2 py-3 text-center font-bold text-foreground">
                                                <div>{inr(r.price)}</div>
                                                {Number(r.freight || 0) > 0 && (
                                                    <div
                                                        className="mt-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400 leading-tight"
                                                        title={`Freight: ${inr(r.freight)}`}
                                                    >
                                                        Include Freight ({inr(r.freight)})
                                                    </div>
                                                )}
                                                {Number(r.discounting_charges || 0) > 0 && (
                                                    <div
                                                        className="mt-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-400 leading-tight"
                                                        title={`Miscellaneous Charges: ${inr(r.discounting_charges)}`}
                                                    >
                                                        Include Miscellaneous ({inr(r.discounting_charges)})
                                                    </div>
                                                )}
                                                {Number(r.credit_note_amount || 0) > 0 && (
                                                    <div
                                                        className="mt-0.5 text-[10px] font-medium text-red-500 leading-tight"
                                                        title={`Credit Note Deducted: -${inr(r.credit_note_amount)}${r.credit_note_numbers ? ` (${r.credit_note_numbers})` : ""}`}
                                                    >
                                                        Credit Note (-{inr(r.credit_note_amount)})
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-2 py-3 text-center">
                                                {(() => {
                                                    const docs = getUploadedDocs(r);
                                                    if (docs.length === 0) {
                                                        return <span className="text-muted-foreground text-xs" title="No uploaded file">—</span>;
                                                    }
                                                    if (docs.length === 1) {
                                                        const doc = docs[0];
                                                        return (
                                                            <div className="flex items-center justify-center gap-1">
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    className="h-7 w-7 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                                                    title={`View ${doc.label}`}
                                                                    onClick={() => window.open(resolveFileUrl(doc.url), "_blank", "noopener,noreferrer")}
                                                                >
                                                                    <Eye className="h-4 w-4" />
                                                                </Button>
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    className="h-7 w-7 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                                                                    title={`Download ${doc.label}`}
                                                                    onClick={() => downloadUploadedFile(doc.url, doc.fileName)}
                                                                >
                                                                    <Download className="h-4 w-4" />
                                                                </Button>
                                                            </div>
                                                        );
                                                    }
                                                    return (
                                                        <Popover>
                                                            <PopoverTrigger asChild>
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="sm"
                                                                    className="h-7 px-2 text-[11px] gap-1"
                                                                    title={`${docs.length} uploaded files`}
                                                                >
                                                                    <FileText className="h-3.5 w-3.5" />
                                                                    <span>{docs.length}</span>
                                                                </Button>
                                                            </PopoverTrigger>
                                                            <PopoverContent className="w-64 p-2" align="end">
                                                                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground px-2 pb-1.5 border-b border-border mb-1">
                                                                    Uploaded Files ({docs.length})
                                                                </div>
                                                                <div className="space-y-1 max-h-60 overflow-y-auto">
                                                                    {docs.map((doc, i) => (
                                                                        <div key={i} className="flex items-center justify-between gap-2 px-2 py-1.5 rounded hover:bg-muted/60 text-xs">
                                                                            <span className="truncate font-medium" title={doc.fileName}>{doc.label}</span>
                                                                            <div className="flex items-center gap-0.5 shrink-0">
                                                                                <Button
                                                                                    type="button"
                                                                                    variant="ghost"
                                                                                    size="icon"
                                                                                    className="h-6 w-6 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                                                                    title={`View ${doc.label}`}
                                                                                    onClick={() => window.open(resolveFileUrl(doc.url), "_blank", "noopener,noreferrer")}
                                                                                >
                                                                                    <Eye className="h-3.5 w-3.5" />
                                                                                </Button>
                                                                                <Button
                                                                                    type="button"
                                                                                    variant="ghost"
                                                                                    size="icon"
                                                                                    className="h-6 w-6 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                                                                                    title={`Download ${doc.label}`}
                                                                                    onClick={() => downloadUploadedFile(doc.url, doc.fileName)}
                                                                                >
                                                                                    <Download className="h-3.5 w-3.5" />
                                                                                </Button>
                                                                            </div>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            </PopoverContent>
                                                        </Popover>
                                                    );
                                                })()}
                                            </td>
                                            <td className="px-2 py-3 text-center text-muted-foreground text-[11px]">{r.payment_status}</td>
                                        </tr>
                                    ))}
                                    {!salesLoading && sortedSalesRows.length === 0 && (
                                        <tr><td colSpan={11} className="px-5 py-12 text-center text-muted-foreground">No records match the filters.</td></tr>
                                    )}
                                </tbody>
                                {!salesLoading && salesFilteredRows.length > 0 && (
                                    <tfoot>
                                        <tr className="border-t-2 border-primary bg-slate-100 dark:bg-slate-800 text-sm">
                                            <td className="px-2 py-3 text-center font-bold text-primary tracking-wide" colSpan={6}>TOTAL</td>
                                            <td className="px-2 py-3 text-center font-bold text-primary">{inr(salesTotals.subtotal)}</td>
                                            <td className="px-2 py-3 text-center font-bold text-blue-500">{inr(salesTotals.gst)}</td>
                                            <td className="px-2 py-3 text-center font-bold text-success">
                                                <div>{inr(salesTotals.grandTotal)}</div>
                                                {salesTotals.freight > 0 && (
                                                    <div className="mt-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400 leading-tight">
                                                        Include Freight ({inr(salesTotals.freight)})
                                                    </div>
                                                )}
                                                {salesTotals.discountingCharges > 0 && (
                                                    <div className="mt-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 leading-tight">
                                                        Include Miscellaneous ({inr(salesTotals.discountingCharges)})
                                                    </div>
                                                )}
                                                {salesTotals.creditNote > 0 && (
                                                    <div className="mt-0.5 text-[10px] font-semibold text-red-500 leading-tight">
                                                        Credit Note (-{inr(salesTotals.creditNote)})
                                                    </div>
                                                )}
                                            </td>
                                            <td className="px-2 py-3"></td>
                                            <td className="px-2 py-3"></td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </StickyScrollArea>
                    </Card>
                </TabsContent>

                {/* ── Pending POs Tab ──────────────────────────────────────────── */}
                <TabsContent value="pending" className="space-y-6">
                    <Card className="p-5 shadow-card">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="space-y-2">
                                <Label>From Date</Label>
                                <Input type="date" value={pendingFrom} onChange={(e) => setPendingFrom(e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label>To Date</Label>
                                <Input type="date" value={pendingTo} onChange={(e) => setPendingTo(e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label>Client Name</Label>
                                <Popover open={pendingClientDropdownOpen} onOpenChange={setPendingClientDropdownOpen}>
                                    <PopoverTrigger asChild>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            role="combobox"
                                            aria-expanded={pendingClientDropdownOpen}
                                            className="w-full justify-between font-normal h-10 px-3"
                                        >
                                            <span className="truncate text-left">
                                                {pendingSelectedClients.length === 0
                                                    ? "All"
                                                    : pendingSelectedClients.length === 1
                                                        ? pendingSelectedClients[0]
                                                        : `${pendingSelectedClients.length} clients selected`}
                                            </span>
                                            <ChevronDown className="h-4 w-4 shrink-0 opacity-50 ml-2" />
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-[320px] p-0" align="start">
                                        <div className="p-2 border-b border-border flex items-center gap-2">
                                            <Search className="h-4 w-4 text-muted-foreground shrink-0" />
                                            <Input
                                                value={pendingClientSearch}
                                                onChange={(e) => setPendingClientSearch(e.target.value)}
                                                placeholder="Search clients..."
                                                className="h-8 border-0 p-0 focus-visible:ring-0 shadow-none text-sm"
                                            />
                                            {pendingClientSearch && (
                                                <button
                                                    type="button"
                                                    onClick={() => setPendingClientSearch("")}
                                                    className="text-muted-foreground hover:text-foreground"
                                                >
                                                    <X className="h-3.5 w-3.5" />
                                                </button>
                                            )}
                                        </div>
                                        <div className="max-h-64 overflow-y-auto p-1">
                                            <div
                                                onClick={() => setPendingSelectedClients([])}
                                                className="flex items-center gap-2 px-2 py-1.5 text-sm rounded-sm cursor-pointer hover:bg-accent"
                                            >
                                                <Checkbox
                                                    checked={pendingSelectedClients.length === 0}
                                                    onCheckedChange={() => setPendingSelectedClients([])}
                                                />
                                                <span className="font-medium">All</span>
                                            </div>
                                            {filteredPendingClientOptions.map((c) => {
                                                const checked = pendingSelectedClients.includes(c);
                                                return (
                                                    <div
                                                        key={c}
                                                        onClick={() => togglePendingClientSelection(c)}
                                                        className="flex items-center gap-2 px-2 py-1.5 text-sm rounded-sm cursor-pointer hover:bg-accent"
                                                    >
                                                        <Checkbox
                                                            checked={checked}
                                                            onCheckedChange={() => togglePendingClientSelection(c)}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                        <span className="truncate" title={c}>{c}</span>
                                                    </div>
                                                );
                                            })}
                                            {filteredPendingClientOptions.length === 0 && (
                                                <div className="py-4 text-center text-xs text-muted-foreground">
                                                    No clients found
                                                </div>
                                            )}
                                        </div>
                                        {pendingSelectedClients.length > 0 && (
                                            <div className="p-2 border-t border-border flex items-center justify-between text-xs bg-muted/30">
                                                <span className="text-muted-foreground">
                                                    {pendingSelectedClients.length} selected
                                                </span>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    className="h-6 px-2 text-xs"
                                                    onClick={() => setPendingSelectedClients([])}
                                                >
                                                    Clear
                                                </Button>
                                            </div>
                                        )}
                                    </PopoverContent>
                                </Popover>
                            </div>
                            <div className="space-y-2">
                                <Label>Product</Label>
                                <Select value={pendingProduct} onValueChange={setPendingProduct}>
                                    <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All</SelectItem>
                                        {pendingProductOptions.map((p) => (
                                            <SelectItem key={p} value={p}>{p}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </Card>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Card className="p-5 shadow-card border-l-4 border-success">
                            <div className="flex items-center gap-3">
                                <div className="h-11 w-11 rounded-xl bg-success/10 grid place-items-center"><IndianRupee className="h-5 w-5 text-success" /></div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Delivered Value</div>
                                    <div className="text-xl font-bold text-foreground">{inr(pendingTotals.deliveredPayment)}</div>
                                </div>
                            </div>
                        </Card>
                        <Card className="p-5 shadow-card border-l-4 border-indigo-500">
                            <div className="flex items-center gap-3">
                                <div className="h-11 w-11 rounded-xl bg-indigo-500/10 grid place-items-center"><ClipboardList className="h-5 w-5 text-indigo-500" /></div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Total Pending POs</div>
                                    <div className="text-xl font-bold text-foreground">{pendingFilteredRows.length}</div>
                                </div>
                            </div>
                        </Card>
                    </div>
                    <Tabs value={pendingUomTab} onValueChange={setPendingUomTab}>
                        <TabsList className="bg-transparent p-0 h-auto inline-flex flex-wrap gap-2 sm:gap-3">
                            <TabsTrigger value="all" className={pillTabClass}>All</TabsTrigger>
                            <TabsTrigger value="nos" className={pillTabClass}>Nos</TabsTrigger>
                            <TabsTrigger value="meter" className={pillTabClass}>Meter</TabsTrigger>
                        </TabsList>
                    </Tabs>
                    <Card className="shadow-card">
                        <StickyScrollArea scrollClassName="overflow-y-auto max-h-[calc(100vh-15rem)]">
                            <table className="w-full text-sm table-fixed">
                                <thead className="sticky top-0 z-20 bg-muted text-foreground text-sm font-bold uppercase tracking-wider shadow-[0_1px_0_0_hsl(var(--border))]">
                                    <tr>
                                        <SortableHeader label="S.No." width={pendingWidths.sno} onResizeStart={startPendingResize("sno")} />
                                        <FilterableHeader label="Date" columnKey="date" type="date" accessor={PendingColumnAccessors.date} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.date} onResizeStart={startPendingResize("date")} rows={pendingRows} filterValue={pendingFilters.date} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="PO Number" columnKey="po_number" accessor={PendingColumnAccessors.po_number} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.po_number} onResizeStart={startPendingResize("po_number")} rows={pendingRows} filterValue={pendingFilters.po_number} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Client" columnKey="client_name" accessor={PendingColumnAccessors.client_name} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.client_name} onResizeStart={startPendingResize("client_name")} rows={pendingRows} filterValue={pendingFilters.client_name} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Project" columnKey="project" accessor={PendingColumnAccessors.project} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.project} onResizeStart={startPendingResize("project")} rows={pendingRows} filterValue={pendingFilters.project} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Item" columnKey="item" accessor={PendingColumnAccessors.item} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.item} onResizeStart={startPendingResize("item")} rows={pendingRows} filterValue={pendingFilters.item} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Total Qty" columnKey="total_qty" type="number" align="right" accessor={PendingColumnAccessors.total_qty} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.total_qty} onResizeStart={startPendingResize("total_qty")} rows={pendingRows} filterValue={pendingFilters.total_qty} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Delivered Qty" columnKey="delivered_qty" type="number" align="right" accessor={PendingColumnAccessors.delivered_qty} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.delivered_qty} onResizeStart={startPendingResize("delivered_qty")} rows={pendingRows} filterValue={pendingFilters.delivered_qty} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Pending Qty" columnKey="pending_qty" type="number" align="right" accessor={PendingColumnAccessors.pending_qty} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.pending_qty} onResizeStart={startPendingResize("pending_qty")} rows={pendingRows} filterValue={pendingFilters.pending_qty} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Delivered Payment" columnKey="delivered_payment" type="number" align="right" accessor={PendingColumnAccessors.delivered_payment} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.delivered_payment} onResizeStart={startPendingResize("delivered_payment")} rows={pendingRows} filterValue={pendingFilters.delivered_payment} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Pending Payment" columnKey="pending_total" type="number" align="right" accessor={PendingColumnAccessors.pending_total} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.pending_total} onResizeStart={startPendingResize("pending_total")} rows={pendingRows} filterValue={pendingFilters.pending_total} onApplyFilter={setPendingFilter} />
                                        <SortableHeader label="Action" width={pendingWidths.action} onResizeStart={startPendingResize("action")} />
                                        <FilterableHeader label="Status" columnKey="status" accessor={PendingColumnAccessors.status} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.status} onResizeStart={startPendingResize("status")} rows={pendingRows} filterValue={pendingFilters.status} onApplyFilter={setPendingFilter} />
                                    </tr>
                                </thead>
                                <tbody>
                                    {pendingLoading && <tr><td colSpan={13} className="px-5 py-12 text-center text-muted-foreground">Loading...</td></tr>}
                                    {sortedPendingRows.map((r, idx) => (
                                        <tr key={r.id} className={`border-t border-border hover:bg-muted/30 transition-colors text-[12.5px]${r.remark ? " bg-amber-50 dark:bg-amber-950/20" : ""}`}>
                                            <td className="px-2 py-3 text-center text-muted-foreground">{idx + 1}</td>
                                            <td className="px-2 py-3 text-center text-muted-foreground whitespace-nowrap">{r.date}</td>
                                            <td className="px-2 py-3 text-center font-semibold text-primary truncate" title={r.po_number}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedPOId(r.id)}>
                                                    {r.po_number}
                                                </button>
                                            </td>
                                            <td className="px-2 py-3 text-center text-muted-foreground truncate" title={r.client_name}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedPOId(r.id)}>
                                                    {r.client_name}
                                                </button>
                                            </td>
                                            <td className="px-2 py-3 text-center text-muted-foreground truncate" title={r.project}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedPOId(r.id)}>
                                                    {r.project}
                                                </button>
                                            </td>
                                            <td className="px-2 py-3 text-center text-muted-foreground truncate" title={r.item}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedPOId(r.id)}>
                                                    {r.item}
                                                </button>
                                            </td>
                                            <td className="px-2 py-3 text-center font-medium whitespace-nowrap">{r.total_qty} <span className="text-[10px] text-muted-foreground">{r.uom || ''}</span></td>
                                            <td className="px-2 py-3 text-center font-bold whitespace-nowrap" style={{color:"var(--success)"}}>{r.delivered_qty || 0} <span className="text-[10px] text-muted-foreground">{r.uom || ''}</span></td>
                                            <td className="px-2 py-3 text-center font-bold whitespace-nowrap">{r.pending_qty} <span className="text-[10px] text-muted-foreground">{r.uom || ''}</span></td>
                                            <td className="px-2 py-3 text-center font-bold" style={{color:"var(--success)"}}>{inr(r.delivered_payment)}</td>
                                            <td className="px-2 py-3 text-center font-bold text-orange-500">{inr(r.pending_total)}</td>
                                            <td className="px-2 py-3 text-center">
                                                <div className="flex items-center justify-center">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-7 w-7 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                                        title={`View PO ${r.po_number}`}
                                                        onClick={() => setViewPODetailId(r.id)}
                                                    >
                                                        <Eye className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            </td>
                                            <td className="px-2 py-3 text-center"><div className="flex justify-center"><StatusBadge status={r.status} label={r.status} /></div></td>
                                        </tr>
                                    ))}
                                    {!pendingLoading && sortedPendingRows.length === 0 && (
                                        <tr><td colSpan={13} className="px-5 py-12 text-center text-muted-foreground">
                                            {pendingRowsAll.length > 0 ? "No pending POs match this UOM or filter." : "No pending POs found."}
                                        </td></tr>
                                    )}
                                </tbody>
                                {/* Totals below come straight from pendingFilteredRows (the same
                                    array the table renders) — no separate query, no cached value. */}
                                {!pendingLoading && pendingFilteredRows.length > 0 && (
                                    <tfoot>
                                        <tr className="border-t-2 text-sm" style={{ backgroundColor: "#EFF6FF", borderTopColor: "#2563EB" }}>
                                            <td className="px-2 py-3 text-center font-bold" style={{ color: "#1D4ED8" }} colSpan={6}>TOTAL</td>
                                            <td className="px-2 py-3 text-center font-bold text-blue-600 whitespace-nowrap">
                                                {pendingTotals.totalQty} <span className="text-[10px] font-normal text-muted-foreground">{pendingTotals.uom}</span>
                                            </td>
                                            <td className="px-2 py-3 text-center font-bold text-green-600 whitespace-nowrap">
                                                {pendingTotals.deliveredQty} <span className="text-[10px] font-normal text-muted-foreground">{pendingTotals.uom}</span>
                                            </td>
                                            <td className="px-2 py-3 text-center font-bold text-orange-600 whitespace-nowrap">
                                                {pendingTotals.pendingQty} <span className="text-[10px] font-normal text-muted-foreground">{pendingTotals.uom}</span>
                                            </td>
                                            <td className="px-2 py-3 text-center font-bold text-green-600">{inr(pendingTotals.deliveredPayment)}</td>
                                            <td className="px-2 py-3 text-center font-bold text-red-600">{inr(pendingTotals.pendingPayment)}</td>
                                            <td className="px-2 py-3"></td>
                                            <td className="px-2 py-3"></td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </StickyScrollArea>
                    </Card>
                </TabsContent>
            </Tabs>

            {/* ── Client Pending POs Dialog ──────────────────────────────────── */}
            <Dialog open={!!selectedClientForPending} onOpenChange={(open) => !open && setSelectedClientForPending(null)}>
                <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex flex-wrap items-center gap-2">
                            <span>Pending POs — {selectedClientForPending}</span>
                            {!pendingLoading && (
                                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 border border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800">
                                    {selectedClientPendingTotals.count} Pending
                                </span>
                            )}
                        </DialogTitle>
                    </DialogHeader>
                    {pendingLoading ? (
                        <div className="py-10 text-center text-muted-foreground text-sm">Loading pending POs…</div>
                    ) : selectedClientPendingPOs.length === 0 ? (
                        <div className="py-10 text-center space-y-1">
                            <CheckCircle2 className="h-8 w-8 mx-auto text-emerald-500" />
                            <div className="text-sm font-medium text-foreground">No pending POs for this client</div>
                            <div className="text-xs text-muted-foreground">All purchase orders for {selectedClientForPending} are completed or delivered.</div>
                        </div>
                    ) : (
                        <div className="space-y-4 py-1">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Pending POs</div>
                                    <div className="text-lg font-bold text-foreground">{selectedClientPendingTotals.count}</div>
                                </div>
                                <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Total Pending Qty</div>
                                    <div className="text-lg font-bold text-orange-600">{selectedClientPendingTotals.pendingQty}</div>
                                </div>
                                <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Total Pending Value</div>
                                    <div className="text-lg font-bold text-red-600">{inr(selectedClientPendingTotals.pendingValue)}</div>
                                </div>
                            </div>

                            <div className="rounded-lg border border-border overflow-x-auto">
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-muted text-muted-foreground font-semibold uppercase tracking-wider border-b border-border">
                                        <tr>
                                            <th className="p-2.5 text-center w-12">S.No.</th>
                                            <th className="p-2.5 whitespace-nowrap">Date</th>
                                            <th className="p-2.5 whitespace-nowrap">PO Number</th>
                                            <th className="p-2.5">Project</th>
                                            <th className="p-2.5">Item</th>
                                            <th className="p-2.5 text-right whitespace-nowrap">Total Qty</th>
                                            <th className="p-2.5 text-right whitespace-nowrap">Delivered Qty</th>
                                            <th className="p-2.5 text-right whitespace-nowrap">Pending Qty</th>
                                            <th className="p-2.5 text-right whitespace-nowrap">Pending Value</th>
                                            <th className="p-2.5 text-center">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {selectedClientPendingPOs.map((po, idx) => (
                                            <tr key={po.id} className="border-t border-border/60 hover:bg-muted/30">
                                                <td className="p-2.5 text-center text-muted-foreground">{idx + 1}</td>
                                                <td className="p-2.5 whitespace-nowrap text-muted-foreground">{po.date}</td>
                                                <td className="p-2.5 font-semibold whitespace-nowrap">
                                                    <button
                                                        type="button"
                                                        className="text-primary hover:underline focus:outline-none"
                                                        onClick={() => setSelectedPOId(po.id)}
                                                    >
                                                        {po.po_number}
                                                    </button>
                                                </td>
                                                <td className="p-2.5 text-muted-foreground max-w-[160px] truncate" title={po.project}>{po.project || "—"}</td>
                                                <td className="p-2.5 font-medium max-w-[200px] truncate" title={po.item}>{po.item || "—"}</td>
                                                <td className="p-2.5 text-right whitespace-nowrap">{po.total_qty} <span className="text-[10px] text-muted-foreground">{po.uom || ""}</span></td>
                                                <td className="p-2.5 text-right whitespace-nowrap text-emerald-600 font-semibold">{po.delivered_qty || 0} <span className="text-[10px] text-muted-foreground">{po.uom || ""}</span></td>
                                                <td className="p-2.5 text-right whitespace-nowrap text-orange-600 font-bold">{po.pending_qty} <span className="text-[10px] text-muted-foreground">{po.uom || ""}</span></td>
                                                <td className="p-2.5 text-right whitespace-nowrap text-red-600 font-bold">{inr(po.pending_total)}</td>
                                                <td className="p-2.5 text-center">
                                                    <div className="flex justify-center">
                                                        <StatusBadge status={po.status} label={po.status} />
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot>
                                        <tr className="border-t-2 border-primary/40 bg-muted/40 font-bold">
                                            <td colSpan={5} className="p-2.5 text-right">TOTAL</td>
                                            <td className="p-2.5 text-right whitespace-nowrap">{selectedClientPendingTotals.totalQty}</td>
                                            <td className="p-2.5 text-right whitespace-nowrap text-emerald-600">{selectedClientPendingTotals.deliveredQty}</td>
                                            <td className="p-2.5 text-right whitespace-nowrap text-orange-600">{selectedClientPendingTotals.pendingQty}</td>
                                            <td className="p-2.5 text-right whitespace-nowrap text-red-600">{inr(selectedClientPendingTotals.pendingValue)}</td>
                                            <td className="p-2.5"></td>
                                        </tr>
                                    </tfoot>
                                </table>
                            </div>
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setSelectedClientForPending(null)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* ── PO Fulfillment Summary Dialog ─────────────────────────────── */}
            <Dialog open={!!selectedPOId} onOpenChange={(open) => !open && closeViewingPO()}>
                <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader><DialogTitle>PO Fulfillment Summary</DialogTitle></DialogHeader>
                    {selectedPOLoading && <div className="py-10 text-center text-muted-foreground text-sm">Loading…</div>}
                    {selectedPO && !selectedPOLoading && (() => {
                        const po = selectedPO;
                        return (
                            <div className="space-y-5 py-2">

                                {/* Header fields */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                                    <Field label="PO Number" value={po.po_number} />
                                    <Field label="Client Name" value={po.client_name} />
                                    <Field label="Project Name" value={po.project || "—"} />
                                    <Field label="PO Date" value={po.po_date || "—"} />
                                </div>

                                {/* Quantity summary */}
                                <div className="grid grid-cols-3 gap-3">
                                    <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">PO Quantity</div>
                                        <div className="text-lg font-bold text-foreground">{po.po_quantity} <span className="text-xs font-normal text-muted-foreground">{po.uom}</span></div>
                                    </div>
                                    <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Delivered Quantity</div>
                                        <div className="text-lg font-bold text-success">{po.delivered_quantity} <span className="text-xs font-normal text-muted-foreground">{po.uom}</span></div>
                                    </div>
                                    <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Pending Quantity</div>
                                        <div className="text-lg font-bold text-warning">{po.pending_quantity} <span className="text-xs font-normal text-muted-foreground">{po.uom}</span></div>
                                    </div>
                                </div>

                                {/* Financial summary */}
                                <div className="p-3 rounded-lg bg-slate-100 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
                                    <div className="flex items-center gap-6">
                                        <div className="flex items-center gap-2">
                                            <span className="text-sm font-medium text-slate-600">Sub Total:</span>
                                            <span className="text-sm font-bold text-slate-900">{inr(po.subtotal)}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-sm font-medium text-slate-600">GST:</span>
                                            <span className="text-sm font-bold text-slate-900">{inr(po.gst_amount)}</span>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 bg-primary/10 px-3 py-1.5 rounded-md border border-primary/20">
                                        <span className="text-xs font-bold text-primary uppercase tracking-wider">Grand Total:</span>
                                        <span className="text-base font-black text-primary">{inr(po.grand_total)}</span>
                                    </div>
                                </div>

                                {/* Dispatch history */}
                                <div className="space-y-2">
                                    <Label className="text-sm font-semibold">Dispatch History</Label>
                                    <div className="rounded-lg border border-border overflow-x-auto">
                                        <table className="w-full text-xs text-left">
                                            <thead className="bg-muted text-muted-foreground font-medium border-b border-border">
                                                <tr>
                                                    <th className="p-2">Invoice Date</th>
                                                    <th className="p-2">Invoice No.</th>
                                                    <th className="p-2">Item</th>
                                                    <th className="p-2 text-right">Dispatch Qty</th>
                                                    <th className="p-2 text-right">Amount</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {po.dispatch_history.map((d, idx) => (
                                                    <tr key={idx} className="border-b border-border/50">
                                                        <td className="p-2 whitespace-nowrap">{d.date}</td>
                                                        <td className="p-2">{d.invoice_number || "—"}</td>
                                                        <td className="p-2 max-w-[200px] truncate" title={d.item || ""}>{d.item || "—"}</td>
                                                        <td className="p-2 text-right whitespace-nowrap">{d.dispatch_qty} <span className="text-muted-foreground">{d.uom}</span></td>
                                                        <td className="p-2 text-right font-medium">{inr(d.amount)}</td>
                                                    </tr>
                                                ))}
                                                {po.dispatch_history.length === 0 && (
                                                    <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">No dispatches yet.</td></tr>
                                                )}
                                            </tbody>
                                            {po.dispatch_history.length > 0 && (
                                                <tfoot>
                                                    <tr className="border-t border-border bg-muted/30 font-semibold">
                                                        <td className="p-2" colSpan={4}>Total <span className="font-normal text-muted-foreground">(Incl. GST)</span></td>
                                                        <td className="p-2 text-right">
                                                            {inr(po.dispatch_history.reduce((sum, d) => sum + (d.amount || 0), 0))}
                                                        </td>
                                                    </tr>
                                                </tfoot>
                                            )}
                                        </table>
                                    </div>
                                </div>

                                {/* Dispatch / payment / status summary */}
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-sm">
                                    <Field label="Total Dispatches" value={po.total_dispatches} />
                                    <Field label="Last Invoice Date" value={po.last_dispatch_date || "-"} />
                                    <div>
                                        <div className="text-[11px] uppercase tracking-wider text-muted-foreground mb-1">Delivery Status</div>
                                        <StatusBadge status={poDeliveryStatusBadge(po.delivery_status)} label={po.delivery_status} />
                                    </div>
                                    <Field label="Payment Received" value={inr(po.payment_received)} />
                                    <Field label="Pending Payment" value={inr(po.pending_payment)} />
                                </div>

                            </div>
                        );
                    })()}
                    <DialogFooter>
                        <Button variant="outline" onClick={closeViewingPO}>Close</Button>
                        {selectedPO && (
                            <Button variant="outline" onClick={() => openPODocument(selectedPO.po_id)}>
                                <Printer className="h-4 w-4 mr-2" /> Print PO
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* ── Purchase Order Details Dialog (same view as Purchase Orders page) ── */}
            <PurchaseOrderDetailsDialog poId={viewPODetailId} onClose={() => setViewPODetailId(null)} />

            {/* ── Sale Details Dialog ────────────────────────────────────────────── */}
            <Dialog open={!!selectedSaleId} onOpenChange={(open) => !open && closeViewingSale()}>
                <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader><DialogTitle>Invoice Details</DialogTitle></DialogHeader>
                    {selectedSaleLoading && <div className="py-10 text-center text-muted-foreground text-sm">Loading…</div>}
                    {selectedSale && !selectedSaleLoading && (() => {
                        const sale = selectedSale;
                        const activeCreditNotes = saleCreditNotes.filter((cn) => cn.status !== "Cancelled");
                        const totalCreditNoteAmount = activeCreditNotes.reduce((sum, cn) => sum + Number(cn.total_amount || 0), 0);
                        const netAfterCN = Math.max(0, Number(sale.grand_total || 0) - totalCreditNoteAmount);
                        return (
                            <div className="space-y-5 py-2">
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                                    <Field label="Invoice Number" value={sale.invoice_number || "—"} />
                                    <Field label="PO Number" value={sale.po_number || "—"} />
                                    <Field label="Client Name" value={sale.client_name || "—"} />
                                    <Field label="Project Name" value={sale.project || "—"} />
                                </div>

                                <div className="rounded-lg border border-border overflow-x-auto">
                                    <table className="w-full text-xs text-left">
                                        <thead className="bg-muted text-muted-foreground font-medium border-b border-border">
                                            <tr>
                                                <th className="p-2">Item</th>
                                                <th className="p-2 text-center">Qty</th>
                                                <th className="p-2 text-right">Rate</th>
                                                <th className="p-2 text-right">GST</th>
                                                <th className="p-2 text-right">Total</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(sale.items || []).map((it, idx) => (
                                                <tr key={idx} className="border-b border-border/50">
                                                    <td className="p-2 font-medium">{it.item}</td>
                                                    <td className="p-2 text-center">{it.quantity} {it.uom}</td>
                                                    <td className="p-2 text-right">{inr(it.unit_price)}</td>
                                                    <td className="p-2 text-right">{inr(it.gst_amount)} ({it.gst_rate}%)</td>
                                                    <td className="p-2 text-right font-bold">{inr(it.total_amount)}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                        <tfoot className="bg-muted/50 font-semibold">
                                            <tr>
                                                <td colSpan="4" className="p-2 text-right">Subtotal:</td>
                                                <td className="p-2 text-right">{inr(sale.subtotal)}</td>
                                            </tr>
                                            <tr>
                                                <td colSpan="4" className="p-2 text-right">Total GST:</td>
                                                <td className="p-2 text-right">{inr(sale.gst_amount)}</td>
                                            </tr>
                                            <tr>
                                                <td colSpan="4" className="p-2 text-right">Freight:</td>
                                                <td className="p-2 text-right">{inr(sale.freight)}</td>
                                            </tr>
                                            {Number(sale.discounting_charges || 0) > 0 && (
                                                <tr>
                                                    <td colSpan="4" className="p-2 text-right">Discounting Charges:</td>
                                                    <td className="p-2 text-right">
                                                        {inr(sale.discounting_charges)}
                                                        <span className="ml-1.5 text-xs font-semibold px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                                            {sale.discounting_gst_type || "Without GST"}
                                                        </span>
                                                    </td>
                                                </tr>
                                            )}
                                            <tr className="text-primary bg-primary/5 text-sm">
                                                <td colSpan="4" className="p-2 text-right">Grand Total:</td>
                                                <td className="p-2 text-right">{inr(sale.grand_total)}</td>
                                            </tr>
                                            {activeCreditNotes.length > 0 && (
                                                <>
                                                    <tr className="text-red-600 dark:text-red-400 bg-red-50/70 dark:bg-red-950/30">
                                                        <td colSpan="4" className="p-2 text-right">
                                                            Credit Note ({activeCreditNotes.map((cn) => cn.cn_number).join(", ")}):
                                                        </td>
                                                        <td className="p-2 text-right">-{inr(totalCreditNoteAmount)}</td>
                                                    </tr>
                                                    <tr className="text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30 text-sm font-bold border-t border-border">
                                                        <td colSpan="4" className="p-2 text-right">Net Payable (After Credit Note):</td>
                                                        <td className="p-2 text-right">{inr(netAfterCN)}</td>
                                                    </tr>
                                                </>
                                            )}
                                        </tfoot>
                                    </table>
                                </div>

                                {saleCreditNotes.length > 0 && (
                                    <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/20 p-3 space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <h4 className="text-xs font-bold uppercase tracking-wider text-red-700 dark:text-red-400">
                                                Credit Note Details ({saleCreditNotes.length})
                                            </h4>
                                            {totalCreditNoteAmount > 0 && (
                                                <span className="text-xs font-bold text-red-600 dark:text-red-400">
                                                    Total Deducted: -{inr(totalCreditNoteAmount)}
                                                </span>
                                            )}
                                        </div>
                                        <div className="overflow-x-auto rounded-md border border-red-200/70 dark:border-red-900/50 bg-background">
                                            <table className="w-full text-xs text-left">
                                                <thead className="bg-muted/60 text-muted-foreground border-b border-border">
                                                    <tr>
                                                        <th className="px-3 py-1.5 font-medium">CN Code / No.</th>
                                                        <th className="px-3 py-1.5 font-medium">Date</th>
                                                        <th className="px-3 py-1.5 font-medium">Reason / Items</th>
                                                        <th className="px-3 py-1.5 text-right font-medium">Taxable</th>
                                                        <th className="px-3 py-1.5 text-right font-medium">GST</th>
                                                        <th className="px-3 py-1.5 text-right font-medium">CN Amount</th>
                                                        <th className="px-3 py-1.5 text-center font-medium">Status</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {saleCreditNotes.map((cn) => (
                                                        <tr key={cn.id} className="border-t border-border/60">
                                                            <td className="px-3 py-2 font-mono font-semibold text-primary whitespace-nowrap">{cn.cn_number}</td>
                                                            <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">{fmtDate(cn.cn_date)}</td>
                                                            <td className="px-3 py-2">
                                                                <div className="font-medium text-foreground">{cn.reason || "—"}</div>
                                                                {Array.isArray(cn.items) && cn.items.length > 0 && (
                                                                    <div className="text-[11px] text-muted-foreground mt-0.5">
                                                                        {cn.items.map((it) => `${it.item} (Credited: ${it.credit_qty ?? it.quantity ?? 0} ${it.uom || "Nos"}, Rem: ${Math.max(0, Number(it.original_qty || 0) - Number(it.credit_qty ?? it.quantity ?? 0))} ${it.uom || "Nos"})`).join(", ")}
                                                                    </div>
                                                                )}
                                                            </td>
                                                            <td className="px-3 py-2 text-right">{inr(cn.taxable_amount)}</td>
                                                            <td className="px-3 py-2 text-right text-blue-600">{inr(cn.gst_amount)}</td>
                                                            <td className="px-3 py-2 text-right font-bold text-red-600">-{inr(cn.total_amount)}</td>
                                                            <td className="px-3 py-2 text-center">
                                                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${cn.status === "Cancelled" ? "bg-red-100 text-red-700 border-red-200" : "bg-green-100 text-green-700 border-green-200"}`}>
                                                                    {cn.status}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}

                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                                    <Field label="Payment Status" value={sale.payment_status || "—"} />
                                    <Field label="Delivery Status" value={sale.delivery_status || "—"} />
                                    <Field label="Dispatch From" value={sale.dispatch_from || "—"} />
                                    <Field label="Ship To" value={sale.ship_to || "—"} />
                                </div>
                            </div>
                        );
                    })()}
                    <DialogFooter>
                        <Button variant="outline" onClick={closeViewingSale}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* ── Combined Export Dialog ───────────────────────────────────────── */}
            <Dialog open={exportOpen} onOpenChange={(o) => { if (!exporting) setExportOpen(o); }}>
                <DialogContent className="sm:max-w-md">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Download className="h-5 w-5 text-green-600" />
                            Export Reports to Excel
                        </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-5 py-2">
                        <div className="space-y-3">
                            <Label className="text-sm font-semibold">Select report sections to export</Label>
                            <p className="text-xs text-muted-foreground">
                                Each selected section will appear as a separate sheet in one Excel file.
                            </p>
                            {SHEET_OPTIONS.map(({ id, label, desc }) => (
                                <div key={id} className="flex items-start gap-3 rounded-lg border border-border p-3 hover:bg-muted/30 transition-colors">
                                    <Checkbox
                                        id={`exp-${id}`}
                                        checked={exportSheets.includes(id)}
                                        onCheckedChange={(checked) => toggleSheet(id, checked === true)}
                                        className="mt-0.5"
                                    />
                                    <div className="space-y-0.5 leading-tight">
                                        <Label htmlFor={`exp-${id}`} className="cursor-pointer font-medium text-sm">{label}</Label>
                                        <p className="text-xs text-muted-foreground">{desc}</p>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="space-y-2">
                            <Label className="text-sm font-semibold">Date range <span className="font-normal text-muted-foreground">(optional — applies to Fulfillment &amp; Sales)</span></Label>
                            <div className="grid grid-cols-2 gap-3">
                                <div className="space-y-1">
                                    <Label className="text-xs text-muted-foreground">From</Label>
                                    <Input type="date" value={exportFrom} onChange={(e) => setExportFrom(e.target.value)} />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs text-muted-foreground">To</Label>
                                    <Input type="date" value={exportTo} onChange={(e) => setExportTo(e.target.value)} />
                                </div>
                            </div>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setExportOpen(false)} disabled={exporting}>Cancel</Button>
                        <Button
                            onClick={handleCombinedExport}
                            disabled={exportSheets.length === 0 || exporting}
                            className="bg-green-600 hover:bg-green-700 text-white"
                        >
                            {exporting
                                ? "Exporting…"
                                : `Export${exportSheets.length > 0 ? ` (${exportSheets.length} sheet${exportSheets.length > 1 ? "s" : ""})` : ""}`}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* ── Combined Import Dialog ───────────────────────────────────────── */}
            <Dialog open={importOpen} onOpenChange={(o) => { setImportOpen(o); if (!o) { setImportFile(null); setImportResult(null); } }}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Upload className="h-5 w-5 text-blue-600" />
                            Import Combined Report Data
                        </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <p className="text-sm text-muted-foreground">
                            Upload a combined report Excel file. Sheets are detected by name and imported automatically:
                        </p>
                        <ul className="text-xs text-muted-foreground space-y-1 pl-2 border-l-2 border-border">
                            <li><span className="font-medium text-foreground">"Completed PO"</span> → Purchase Orders module</li>
                            <li><span className="font-medium text-foreground">"Pending POs"</span> → Purchase Orders module</li>
                            <li><span className="font-medium text-foreground">"Sales Report"</span> → Sales module</li>
                        </ul>

                        <div className="space-y-2">
                            <Label>Select file (.xlsx)</Label>
                            <div
                                className="border-2 border-dashed border-border rounded-lg p-6 text-center cursor-pointer hover:border-primary transition-colors"
                                onClick={() => importFileRef.current?.click()}
                            >
                                {importFile ? (
                                    <div className="flex items-center justify-center gap-2 text-sm text-green-700">
                                        <FileText className="h-4 w-4" />
                                        <span className="font-medium">{importFile.name}</span>
                                        <span className="text-muted-foreground">({(importFile.size / 1024).toFixed(1)} KB)</span>
                                    </div>
                                ) : (
                                    <div className="text-muted-foreground text-sm">
                                        <UploadCloud className="h-8 w-8 mx-auto mb-2 text-muted-foreground/50" />
                                        Click to choose or drop a file here
                                    </div>
                                )}
                            </div>
                            <input
                                ref={importFileRef}
                                type="file"
                                className="hidden"
                                accept=".xlsx"
                                onChange={(e) => { setImportFile(e.target.files[0] || null); setImportResult(null); }}
                            />
                        </div>

                        <div className="space-y-2">
                            <Label>If record already exists</Label>
                            <Select value={importConflict} onValueChange={setImportConflict}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="skip">Skip — keep existing record (safe)</SelectItem>
                                    <SelectItem value="update">Update — overwrite matching record</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {importResult && (
                            <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm space-y-2">
                                <div className="font-semibold text-foreground">Import Results</div>
                                <div className="flex gap-4 flex-wrap text-xs">
                                    <span className="text-green-700">Total Created: <strong>{importResult.created}</strong></span>
                                    <span className="text-blue-700">Total Updated: <strong>{importResult.updated}</strong></span>
                                    <span className="text-orange-600">Total Skipped: <strong>{importResult.skipped}</strong></span>
                                </div>
                                {importResult.sheets && Object.entries(importResult.sheets).map(([sheetName, r]) => (
                                    <div key={sheetName} className="border-t border-border pt-2">
                                        <div className="font-medium text-xs text-muted-foreground mb-1">{sheetName}</div>
                                        <div className="flex gap-3 flex-wrap text-xs">
                                            <span className="text-green-700">Created: <strong>{r.created}</strong></span>
                                            <span className="text-blue-700">Updated: <strong>{r.updated}</strong></span>
                                            <span className="text-orange-600">Skipped: <strong>{r.skipped}</strong></span>
                                        </div>
                                    </div>
                                ))}
                                {importResult.errors?.length > 0 && (
                                    <div className="border-t border-border pt-2">
                                        <div className="text-destructive font-medium text-xs mb-1">Errors ({importResult.errors.length}):</div>
                                        <ul className="space-y-0.5 max-h-28 overflow-y-auto">
                                            {importResult.errors.map((e, i) => (
                                                <li key={i} className="text-destructive text-xs">• {e}</li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setImportOpen(false)}>Close</Button>
                        <Button
                            onClick={handleImport}
                            disabled={!importFile || importing}
                            className="bg-blue-600 hover:bg-blue-700 text-white"
                        >
                            {importing ? "Importing…" : "Import"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
                </TabsContent>

                <TabsContent value="wo" className="space-y-6">
                    <WorkOrderReport />
                </TabsContent>
            </Tabs>
        </div>
    );
};

const Field = ({ label, value, full }) => (
    <div className={full ? "col-span-2" : ""}>
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="font-medium text-foreground break-words">{value ?? "—"}</div>
    </div>
);

export default Reports;
