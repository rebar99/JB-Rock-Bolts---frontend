import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/StatusBadge";
import { fetchWorkOrderReport, fetchWorkOrder, openWODocument, fetchWorkOrderSalesReport, exportCombinedWorkOrderReport, importCombinedWorkOrderReport, fetchWorkOrderSale, fetchWOSalesFilterOptions, fetchCreditNotesByWOSale, resolveFileUrl } from "@/lib/api";
import { inr, fmtDate, fmtDateTime, round2 } from "@/lib/format";
import { getCurrentUser } from "@/lib/currentUser";
import { Download, Upload, UploadCloud, FileText, Search, ClipboardList, CheckCircle2, Clock, TrendingUp, Eye, BarChart3, IndianRupee, Printer, ChevronDown, X } from "lucide-react";
import { toast } from "sonner";
import { useSortableRows } from "@/hooks/useSortableRows";
import { useResizableColumns } from "@/hooks/useResizableColumns";
import { useColumnFilters } from "@/hooks/useColumnFilters";
import { SortableHeader } from "@/components/SortableHeader";
import { FilterableHeader } from "@/components/FilterableHeader";
import { StickyScrollArea } from "@/components/StickyScrollArea";
import { WorkOrderDetailsDialog } from "@/components/WorkOrderDetailsDialog";

const roundQty = round2;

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

// Pill-style UOM filter tab — same look as the Purchase Order Report's
// Completed/Pending UOM sub-tabs, duplicated locally (small, self-contained).
const pillTabClass =
    "rounded-full px-5 py-2.5 text-[15px] font-semibold border transition-all duration-200 ease-in-out " +
    "hover:scale-[1.03] active:scale-[0.97] " +
    "data-[state=inactive]:bg-card data-[state=inactive]:text-foreground data-[state=inactive]:border-border " +
    "data-[state=inactive]:hover:border-primary/50 data-[state=inactive]:hover:bg-muted/50 " +
    "data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:border-primary data-[state=active]:shadow-md";

const SHEET_OPTIONS = [
    { id: "completed", label: "Completed WO Report", desc: "Work orders that are fully completed" },
    { id: "sales",     label: "Sales Report",        desc: "Invoice records with payment status" },
    { id: "pending",   label: "Pending WOs Report",  desc: "Open work orders with pending values" },
];

const COMPLETED_WOR_WIDTHS = { sno: 56, wo_date: 100, client_name: 150, project: 130, wo_number: 130, item: 160, total_quantity: 110, completed_quantity: 110 };
const SALES_WOR_WIDTHS = { sno: 56, date: 100, invoice_number: 130, wo_number: 130, client_name: 150, subtotal: 110, gst_amount: 110, grand_total: 120, action: 96, payment_status: 100 };
const PENDING_WOR_WIDTHS = { sno: 56, wo_date: 100, wo_number: 130, client_name: 140, project: 120, item: 160, total_quantity: 100, completed_quantity: 100, pending_quantity: 100, action: 72, status: 110 };

const CompletedWORColumnAccessors = {
    wo_date: (r) => r.wo_date,
    client_name: (r) => r.client_name,
    project: (r) => r.project,
    wo_number: (r) => r.wo_number,
    item: (r) => r.item,
    total_quantity: (r) => r.total_quantity,
    completed_quantity: (r) => r.completed_quantity,
};
const SalesWORColumnAccessors = {
    date: (r) => r.date,
    invoice_number: (r) => r.invoice_number,
    wo_number: (r) => r.wo_number,
    client_name: (r) => r.client_name,
    subtotal: (r) => r.subtotal,
    gst_amount: (r) => r.gst_amount,
    grand_total: (r) => r.grand_total,
    payment_status: (r) => r.payment_status,
};
const PendingWORColumnAccessors = {
    wo_date: (r) => r.wo_date,
    wo_number: (r) => r.wo_number,
    client_name: (r) => r.client_name,
    project: (r) => r.project,
    item: (r) => r.item,
    total_quantity: (r) => r.total_quantity,
    completed_quantity: (r) => r.completed_quantity,
    pending_quantity: (r) => r.pending_quantity,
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

const WorkOrderReport = () => {
    const [searchParams] = useSearchParams();
    const [search, setSearch] = useState("");
    const queryClient = useQueryClient();
    const importInputRef = useRef(null);

    const { data, isLoading } = useQuery({
        queryKey: ["workOrderReport"],
        queryFn: () => fetchWorkOrderReport(),
    });

    const allRows = data?.rows ?? [];
    const searchedRows = useMemo(() => {
        const s = search.toLowerCase();
        if (!s) return allRows;
        return allRows.filter((r) =>
            (r.wo_number || "").toLowerCase().includes(s) ||
            (r.client_name || "").toLowerCase().includes(s) ||
            (r.project || "").toLowerCase().includes(s) ||
            (r.item || "").toLowerCase().includes(s) ||
            (r.status || "").toLowerCase().includes(s)
        );
    }, [allRows, search]);

    const [tab, setTab] = useState(() => ["completed", "pending", "sales"].includes(searchParams.get("tab")) ? searchParams.get("tab") : "completed");
    const [completedUomTab, setCompletedUomTab] = useState("all");
    const [pendingUomTab, setPendingUomTab] = useState("all");
    const [pendingFrom, setPendingFrom] = useState("");
    const [pendingTo, setPendingTo] = useState("");
    const [pendingProduct, setPendingProduct] = useState("all");
    const [pendingSelectedClients, setPendingSelectedClients] = useState([]);
    const [pendingClientDropdownOpen, setPendingClientDropdownOpen] = useState(false);
    const [pendingClientSearch, setPendingClientSearch] = useState("");
    const [selectedClientForPending, setSelectedClientForPending] = useState(null);

    // ── Completed WO tab ────────────────────────────────────────────────────
    const completedRowsAll = useMemo(() => {
        const base = searchedRows.filter((r) => r.status === "Completed");
        return completedUomTab === "all" ? base : base.filter((r) => (r.uom || "").trim().toLowerCase() === completedUomTab);
    }, [searchedRows, completedUomTab]);
    const { filters: completedFilters, setFilter: setCompletedFilter } = useColumnFilters();
    const completedFilteredRows = applyColumnFilters(completedRowsAll, completedFilters, CompletedWORColumnAccessors);
    const completedTotals = {
        total: roundQty(completedFilteredRows.reduce((s, r) => s + (r.total_quantity ?? 0), 0)),
        completed: roundQty(completedFilteredRows.reduce((s, r) => s + (r.completed_quantity ?? 0), 0)),
        uom: completedFilteredRows[0]?.uom || "Nos",
    };
    const { widths: completedWidths, startResize: startCompletedResize } = useResizableColumns("colw:wor-completed", COMPLETED_WOR_WIDTHS);
    const { sortedRows: sortedCompletedRows, sortConfig: completedSortConfig, setSort: setCompletedSort } = useSortableRows(completedFilteredRows);

    // ── Sales WO tab (real Work Order Sale invoices) ────────────────────────
    const [salesFrom, setSalesFrom] = useState("");
    const [salesTo, setSalesTo] = useState("");
    const [salesClient, setSalesClient] = useState("all");
    const [salesProduct, setSalesProduct] = useState("all");

    const { data: woFilterOptions } = useQuery({
        queryKey: ["woSalesFilterOptions"],
        queryFn: fetchWOSalesFilterOptions,
    });
    const stripMsWO = (s) => (s || "").replace(/^(m\/s\.?\s*)+/i, "").trim();

    const woClientOptions = useMemo(() => {
        const raw = woFilterOptions?.clients ?? [];
        const seen = new Set();
        return raw
            .filter((c) => {
                const key = stripMsWO(c).toLowerCase();
                if (!key || seen.has(key)) return false;
                seen.add(key);
                return true;
            })
            .sort((a, b) => stripMsWO(a).localeCompare(stripMsWO(b)));
    }, [woFilterOptions]);

    const woProductOptions = woFilterOptions?.products ?? [];

    const salesParams = {
        from_date: salesFrom ? new Date(salesFrom).toISOString() : undefined,
        to_date: salesTo ? new Date(salesTo).toISOString() : undefined,
        client: salesClient !== "all" ? salesClient : undefined,
        product: salesProduct !== "all" ? salesProduct : undefined,
    };
    const { data: salesData, isLoading: salesLoading } = useQuery({
        queryKey: ["workOrderSalesReport", salesParams],
        queryFn: () => fetchWorkOrderSalesReport(salesParams),
    });
    const salesRowsAll = useMemo(() => {
        const rows = salesData?.rows ?? [];
        const s = search.toLowerCase();
        if (!s) return rows;
        return rows.filter((r) =>
            (r.wo_number || "").toLowerCase().includes(s) ||
            (r.client_name || "").toLowerCase().includes(s) ||
            (r.invoice_number || "").toLowerCase().includes(s)
        );
    }, [salesData, search]);
    const { filters: salesFilters, setFilter: setSalesFilter } = useColumnFilters();
    const salesFilteredRows = applyColumnFilters(salesRowsAll, salesFilters, SalesWORColumnAccessors);
    const salesTotals = {
        subtotal: salesFilteredRows.reduce((s, r) => s + (r.subtotal ?? 0), 0),
        gst: salesFilteredRows.reduce((s, r) => s + (r.gst_amount ?? 0), 0),
        creditNote: salesFilteredRows.reduce((s, r) => s + (r.credit_note_amount ?? 0), 0),
        freight: salesFilteredRows.reduce((s, r) => s + (r.freight ?? 0), 0),
        grandTotal: salesFilteredRows.reduce((s, r) => s + (r.grand_total ?? 0), 0),
    };
    const { widths: salesWidths, startResize: startSalesResize } = useResizableColumns("colw:wor-sales", SALES_WOR_WIDTHS);
    const { sortedRows: sortedSalesRows, sortConfig: salesSortConfig, setSort: setSalesSort } = useSortableRows(salesFilteredRows);

    // ── Pending WO tab (anything not yet Completed) ─────────────────────────
    const pendingBaseRows = useMemo(() => searchedRows.filter((r) => r.status !== "Completed"), [searchedRows]);

    const pendingWOClientOptions = useMemo(() => {
        const seen = new Set();
        return pendingBaseRows
            .map((r) => (r.client_name || "").trim())
            .filter((c) => {
                const key = stripMsWO(c).toLowerCase();
                if (!key || seen.has(key)) return false;
                seen.add(key);
                return true;
            })
            .sort((a, b) => stripMsWO(a).localeCompare(stripMsWO(b)));
    }, [pendingBaseRows]);

    const filteredPendingWOClientOptions = useMemo(() => {
        const q = pendingClientSearch.trim().toLowerCase();
        if (!q) return pendingWOClientOptions;
        return pendingWOClientOptions.filter((c) => c.toLowerCase().includes(q));
    }, [pendingWOClientOptions, pendingClientSearch]);

    const togglePendingWOClientSelection = (clientName) => {
        setPendingSelectedClients((prev) =>
            prev.includes(clientName)
                ? prev.filter((c) => c !== clientName)
                : [...prev, clientName]
        );
    };

    const pendingWOProductOptions = useMemo(() => {
        const set = new Set();
        pendingBaseRows.forEach((r) => {
            const raw = (r.item || "").trim();
            if (!raw || raw === "—") return;
            raw.split(",").forEach((part) => {
                const p = part.trim();
                if (p) set.add(p);
            });
        });
        return Array.from(set).sort((a, b) => a.localeCompare(b));
    }, [pendingBaseRows]);

    const pendingRowsByTopFilters = useMemo(() => {
        const fromD = pendingFrom ? new Date(pendingFrom + "T00:00:00") : null;
        const toD = pendingTo ? new Date(pendingTo + "T23:59:59") : null;
        const selectedKeys = new Set(pendingSelectedClients.map((c) => stripMsWO(c).toLowerCase()));
        const prodLower = pendingProduct !== "all" ? pendingProduct.toLowerCase() : null;

        return pendingBaseRows.filter((r) => {
            if (fromD || toD) {
                const rowDate = parseDDMMYYYY(r.wo_date);
                if (!rowDate) return false;
                if (fromD && rowDate < fromD) return false;
                if (toD && rowDate > toD) return false;
            }
            if (selectedKeys.size > 0) {
                const rowClientKey = stripMsWO(r.client_name || "").toLowerCase();
                if (!selectedKeys.has(rowClientKey)) return false;
            }
            if (prodLower) {
                const rowItem = (r.item || "").toLowerCase();
                if (!rowItem.includes(prodLower)) return false;
            }
            return true;
        });
    }, [pendingBaseRows, pendingFrom, pendingTo, pendingSelectedClients, pendingProduct]);

    const pendingRowsAll = useMemo(() => {
        return pendingUomTab === "all"
            ? pendingRowsByTopFilters
            : pendingRowsByTopFilters.filter((r) => (r.uom || "").trim().toLowerCase() === pendingUomTab);
    }, [pendingRowsByTopFilters, pendingUomTab]);

    const selectedClientPendingWOs = useMemo(() => {
        if (!selectedClientForPending) return [];
        const key = stripMsWO(selectedClientForPending).toLowerCase();
        if (!key) return [];
        return allRows
            .filter((r) => r.status !== "Completed")
            .filter((r) => stripMsWO(r.client_name).toLowerCase() === key);
    }, [allRows, selectedClientForPending]);

    const selectedClientPendingWOTotals = useMemo(() => ({
        count: selectedClientPendingWOs.length,
        totalQty: roundQty(selectedClientPendingWOs.reduce((s, r) => s + (r.total_quantity ?? 0), 0)),
        completedQty: roundQty(selectedClientPendingWOs.reduce((s, r) => s + (r.completed_quantity ?? 0), 0)),
        pendingQty: roundQty(selectedClientPendingWOs.reduce((s, r) => s + (r.pending_quantity ?? 0), 0)),
        value: selectedClientPendingWOs.reduce((s, r) => s + (r.grand_total ?? 0), 0),
    }), [selectedClientPendingWOs]);
    const { filters: pendingFilters, setFilter: setPendingFilter } = useColumnFilters();
    const pendingFilteredRows = applyColumnFilters(pendingRowsAll, pendingFilters, PendingWORColumnAccessors);
    const pendingTotals = {
        total: roundQty(pendingFilteredRows.reduce((s, r) => s + (r.total_quantity ?? 0), 0)),
        completed: roundQty(pendingFilteredRows.reduce((s, r) => s + (r.completed_quantity ?? 0), 0)),
        pending: roundQty(pendingFilteredRows.reduce((s, r) => s + (r.pending_quantity ?? 0), 0)),
        value: pendingFilteredRows.reduce((s, r) => s + (r.grand_total ?? 0), 0),
        uom: pendingFilteredRows[0]?.uom || "Nos",
    };
    const { widths: pendingWidths, startResize: startPendingResize } = useResizableColumns("colw:wor-pending", PENDING_WOR_WIDTHS);
    const { sortedRows: sortedPendingRows, sortConfig: pendingSortConfig, setSort: setPendingSort } = useSortableRows(pendingFilteredRows);

    const [selectedId, setSelectedId] = useState(null);
    const [viewWODetailId, setViewWODetailId] = useState(null);
    const { data: selected, isLoading: selectedLoading } = useQuery({
        queryKey: ["work-order-view", selectedId],
        queryFn: () => fetchWorkOrder(selectedId),
    });

    const [selectedSaleId, setSelectedSaleId] = useState(null);
    const { data: selectedSale, isLoading: selectedSaleLoading } = useQuery({
        queryKey: ["work-order-sale-view", selectedSaleId],
        queryFn: () => fetchWorkOrderSale(selectedSaleId),
        enabled: !!selectedSaleId,
    });
    const { data: saleCreditNotes = [] } = useQuery({
        queryKey: ["credit-notes-by-wo-sale", selectedSaleId],
        queryFn: () => fetchCreditNotesByWOSale(selectedSaleId),
        enabled: !!selectedSaleId,
    });

    // ── Combined export dialog ───────────────────────────────────────────────
    const qc = useQueryClient();
    const [exportOpen, setExportOpen] = useState(false);
    const [exportSheets, setExportSheets] = useState(["completed", "sales", "pending"]);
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
            await exportCombinedWorkOrderReport(exportSheets, params);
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

    // ── Combined import (backup restore) ────────────────────────────────────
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

    const handleImportFileChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            setImportFile(file);
        }
    };

    const handleImport = async () => {
        if (!importFile) return toast.error("Please select an Excel (.xlsx) file");
        setImporting(true);
        const tid = toast.loading("Importing…");
        try {
            const result = await importCombinedWorkOrderReport(importFile, importConflict, getCurrentUser());
            setImportResult(result);
            toast.success(
                `Import done — Created: ${result.created}, Updated: ${result.updated}, Skipped: ${result.skipped}`,
                { id: tid, duration: 6000 }
            );
            qc.invalidateQueries({ queryKey: ["workOrderReport"] });
            qc.invalidateQueries({ queryKey: ["workOrderSalesReport"] });
            qc.invalidateQueries({ queryKey: ["work-orders"] });
            qc.invalidateQueries({ queryKey: ["work-order-sales"] });
        } catch (err) {
            toast.error("Import failed: " + err.message, { id: tid });
        } finally {
            setImporting(false);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-end gap-3">
                <div className="flex flex-wrap gap-2">
                    <Button onClick={() => setExportOpen(true)} variant="outline" className="border-green-500 text-green-700 hover:bg-green-50">
                        <Download className="h-4 w-4 mr-2" /> Export Excel
                    </Button>
                    <Button onClick={openImport} variant="outline" className="border-blue-500 text-blue-700 hover:bg-blue-50">
                        <Upload className="h-4 w-4 mr-2" /> Import Excel
                    </Button>
                    <input
                        ref={importInputRef}
                        type="file"
                        accept=".xlsx"
                        className="hidden"
                        onChange={handleImportFileChange}
                    />
                </div>
            </div>

            {/* ── Report tabs (same pattern as Purchase Order Report) ───────────── */}
            <Tabs value={tab} onValueChange={setTab} className="w-full">
                <TabsList className="grid w-full grid-cols-3 mb-6 p-1 bg-muted/50 rounded-xl">
                    <TabsTrigger value="completed" className="rounded-lg py-2 transition-all data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-md dark:data-[state=active]:bg-white dark:data-[state=active]:text-slate-900">
                        <CheckCircle2 className="h-4 w-4 mr-2" /> Completed WO
                    </TabsTrigger>
                    <TabsTrigger value="sales" className="rounded-lg py-2 transition-all data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-md dark:data-[state=active]:bg-white dark:data-[state=active]:text-slate-900">
                        <BarChart3 className="h-4 w-4 mr-2" /> Sales
                    </TabsTrigger>
                    <TabsTrigger value="pending" className="rounded-lg py-2 transition-all data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-md dark:data-[state=active]:bg-white dark:data-[state=active]:text-slate-900">
                        <Clock className="h-4 w-4 mr-2" /> Pending WO
                    </TabsTrigger>
                </TabsList>

                {/* ── Search ──────────────────────────────────────────────────── */}
                <Card className="p-4 shadow-card mb-6">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input placeholder="Search by client, project, work order number, status..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
                    </div>
                </Card>

                {/* ── Completed WO Tab ─────────────────────────────────────────── */}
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
                                        <FilterableHeader label="WO Date" columnKey="wo_date" type="date" accessor={CompletedWORColumnAccessors.wo_date} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.wo_date} onResizeStart={startCompletedResize("wo_date")} rows={completedRowsAll} filterValue={completedFilters.wo_date} onApplyFilter={setCompletedFilter} />
                                        <FilterableHeader label="Client" columnKey="client_name" accessor={CompletedWORColumnAccessors.client_name} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.client_name} onResizeStart={startCompletedResize("client_name")} rows={completedRowsAll} filterValue={completedFilters.client_name} onApplyFilter={setCompletedFilter} />
                                        <FilterableHeader label="Project" columnKey="project" accessor={CompletedWORColumnAccessors.project} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.project} onResizeStart={startCompletedResize("project")} rows={completedRowsAll} filterValue={completedFilters.project} onApplyFilter={setCompletedFilter} />
                                        <FilterableHeader label="WO Number" columnKey="wo_number" accessor={CompletedWORColumnAccessors.wo_number} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.wo_number} onResizeStart={startCompletedResize("wo_number")} rows={completedRowsAll} filterValue={completedFilters.wo_number} onApplyFilter={setCompletedFilter} />
                                        <FilterableHeader label="Item" columnKey="item" accessor={CompletedWORColumnAccessors.item} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.item} onResizeStart={startCompletedResize("item")} rows={completedRowsAll} filterValue={completedFilters.item} onApplyFilter={setCompletedFilter} />
                                        <FilterableHeader label="WO Quantity" columnKey="total_quantity" type="number" align="right" accessor={CompletedWORColumnAccessors.total_quantity} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.total_quantity} onResizeStart={startCompletedResize("total_quantity")} rows={completedRowsAll} filterValue={completedFilters.total_quantity} onApplyFilter={setCompletedFilter} />
                                        <FilterableHeader label="Completed Quantity" columnKey="completed_quantity" type="number" align="right" accessor={CompletedWORColumnAccessors.completed_quantity} sortConfig={completedSortConfig} setSort={setCompletedSort} width={completedWidths.completed_quantity} onResizeStart={startCompletedResize("completed_quantity")} rows={completedRowsAll} filterValue={completedFilters.completed_quantity} onApplyFilter={setCompletedFilter} />
                                    </tr>
                                </thead>
                                <tbody>
                                    {isLoading && <tr><td colSpan={8} className="px-5 py-12 text-center text-muted-foreground">Loading...</td></tr>}
                                    {sortedCompletedRows.map((r, idx) => (
                                        <tr key={r.id} className="border-t border-border hover:bg-muted/30 transition-colors text-[12.5px]">
                                            <td className="px-2 py-3 text-center text-muted-foreground">{idx + 1}</td>
                                            <td className="px-2 py-3 text-center text-muted-foreground whitespace-nowrap">{r.wo_date}</td>
                                            <td className="px-2 py-3 text-center font-semibold text-foreground truncate" title={r.client_name}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedId(r.id)}>{r.client_name}</button>
                                            </td>
                                            <td className="px-2 py-3 text-center text-muted-foreground truncate" title={r.project}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedId(r.id)}>{r.project}</button>
                                            </td>
                                            <td className="px-2 py-3 text-center font-semibold text-primary truncate" title={r.wo_number}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedId(r.id)}>{r.wo_number}</button>
                                            </td>
                                            <td className="px-2 py-3 text-center text-foreground font-medium truncate" title={r.item}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedId(r.id)}>{r.item}</button>
                                            </td>
                                            <td className="px-2 py-3 text-center font-medium whitespace-nowrap">{r.total_quantity} <span className="text-[10px] text-muted-foreground">{r.uom}</span></td>
                                            <td className="px-2 py-3 text-center font-bold text-success whitespace-nowrap">{r.completed_quantity} <span className="text-[10px] text-muted-foreground">{r.uom}</span></td>
                                        </tr>
                                    ))}
                                    {!isLoading && sortedCompletedRows.length === 0 && (
                                        <tr><td colSpan={8} className="px-5 py-12 text-center text-muted-foreground">No completed work orders yet.</td></tr>
                                    )}
                                </tbody>
                                {!isLoading && completedFilteredRows.length > 0 && (
                                    <tfoot>
                                        <tr className="border-t-2 text-sm" style={{ backgroundColor: "#EFF6FF", borderTopColor: "#2563EB" }}>
                                            <td className="p-2 text-center font-bold" style={{ color: "#1D4ED8" }} colSpan={6}>TOTAL</td>
                                            <td className="px-2 py-3 text-center font-bold text-blue-600 whitespace-nowrap">{completedTotals.total} <span className="text-[10px] font-normal text-muted-foreground">{completedTotals.uom}</span></td>
                                            <td className="px-2 py-3 text-center font-bold text-green-600 whitespace-nowrap">{completedTotals.completed} <span className="text-[10px] font-normal text-muted-foreground">{completedTotals.uom}</span></td>
                                        </tr>
                                    </tfoot>
                                )}
                            </table>
                        </StickyScrollArea>
                    </Card>
                </TabsContent>

                {/* ── Sales (In Progress) Tab ──────────────────────────────────── */}
                <TabsContent value="sales" className="space-y-6">
                    <Card className="p-5 shadow-card">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="space-y-2">
                                <Label>From Date</Label>
                                <Input type="date" value={salesFrom} onChange={(e) => setSalesFrom(e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label>To Date</Label>
                                <Input type="date" value={salesTo} onChange={(e) => setSalesTo(e.target.value)} />
                            </div>
                            <div className="space-y-2">
                                <Label>Client Name</Label>
                                <Select value={salesClient} onValueChange={setSalesClient}>
                                    <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All</SelectItem>
                                        {woClientOptions.map((c) => (
                                            <SelectItem key={c} value={c}>{c}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-2">
                                <Label>Product</Label>
                                <Select value={salesProduct} onValueChange={setSalesProduct}>
                                    <SelectTrigger><SelectValue placeholder="All" /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">All</SelectItem>
                                        {woProductOptions.map((p) => (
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
                                    <div className="text-2xl font-bold text-foreground">{inr(salesTotals.subtotal)}</div>
                                </div>
                            </div>
                        </Card>
                        <Card className="p-5 shadow-card border-l-4 border-blue-500">
                            <div className="flex items-center gap-3">
                                <div className="h-11 w-11 rounded-xl bg-blue-500/10 grid place-items-center"><TrendingUp className="h-5 w-5 text-blue-500" /></div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Total GST Amount</div>
                                    <div className="text-2xl font-bold text-foreground">{inr(salesTotals.gst)}</div>
                                </div>
                            </div>
                        </Card>
                        <Card className="p-5 shadow-card border-l-4 border-success">
                            <div className="flex items-center gap-3">
                                <div className="h-11 w-11 rounded-xl bg-success/15 grid place-items-center"><TrendingUp className="h-5 w-5 text-success" /></div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Total Basic Sales + GST</div>
                                    <div className="text-2xl font-bold text-foreground">{inr(salesTotals.subtotal + salesTotals.gst)}</div>
                                </div>
                            </div>
                        </Card>
                        <Card className="p-5 shadow-card border-l-4 border-accent">
                            <div className="flex items-center gap-3">
                                <div className="h-11 w-11 rounded-xl bg-accent/15 grid place-items-center"><ClipboardList className="h-5 w-5 text-accent" /></div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Total no. Invoice</div>
                                    <div className="text-2xl font-bold text-foreground">{salesFilteredRows.length}</div>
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
                                        <FilterableHeader label="Invoice Date" columnKey="date" type="date" accessor={SalesWORColumnAccessors.date} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.date} onResizeStart={startSalesResize("date")} rows={salesRowsAll} filterValue={salesFilters.date} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="Invoice No" columnKey="invoice_number" accessor={SalesWORColumnAccessors.invoice_number} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.invoice_number} onResizeStart={startSalesResize("invoice_number")} rows={salesRowsAll} filterValue={salesFilters.invoice_number} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="WO Number" columnKey="wo_number" accessor={SalesWORColumnAccessors.wo_number} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.wo_number} onResizeStart={startSalesResize("wo_number")} rows={salesRowsAll} filterValue={salesFilters.wo_number} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="Client Name" columnKey="client_name" accessor={SalesWORColumnAccessors.client_name} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.client_name} onResizeStart={startSalesResize("client_name")} rows={salesRowsAll} filterValue={salesFilters.client_name} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="Subtotal" columnKey="subtotal" type="number" align="right" accessor={SalesWORColumnAccessors.subtotal} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.subtotal} onResizeStart={startSalesResize("subtotal")} rows={salesRowsAll} filterValue={salesFilters.subtotal} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="GST Amount" columnKey="gst_amount" type="number" align="right" accessor={SalesWORColumnAccessors.gst_amount} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.gst_amount} onResizeStart={startSalesResize("gst_amount")} rows={salesRowsAll} filterValue={salesFilters.gst_amount} onApplyFilter={setSalesFilter} />
                                        <FilterableHeader label="Grand Total" columnKey="grand_total" type="number" align="right" accessor={SalesWORColumnAccessors.grand_total} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.grand_total} onResizeStart={startSalesResize("grand_total")} rows={salesRowsAll} filterValue={salesFilters.grand_total} onApplyFilter={setSalesFilter} />
                                        <SortableHeader label="Action" width={salesWidths.action} onResizeStart={startSalesResize("action")} />
                                        <FilterableHeader label="Payment" columnKey="payment_status" accessor={SalesWORColumnAccessors.payment_status} sortConfig={salesSortConfig} setSort={setSalesSort} width={salesWidths.payment_status} onResizeStart={startSalesResize("payment_status")} rows={salesRowsAll} filterValue={salesFilters.payment_status} onApplyFilter={setSalesFilter} />
                                    </tr>
                                </thead>
                                <tbody>
                                    {salesLoading && <tr><td colSpan={10} className="px-5 py-12 text-center text-muted-foreground">Loading...</td></tr>}
                                    {sortedSalesRows.map((r, idx) => (
                                        <tr key={r.id} className="border-t border-border hover:bg-muted/30 transition-colors text-[12.5px]">
                                            <td className="px-2 py-3 text-center text-muted-foreground">{idx + 1}</td>
                                            <td className="px-2 py-3 text-center text-muted-foreground whitespace-nowrap">{r.date}</td>
                                            <td className="px-2 py-3 text-center text-primary font-medium truncate" title={r.invoice_number}>
                                                {r.invoice_number ? (
                                                    <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedSaleId(r.id)}>
                                                        {r.invoice_number}
                                                    </button>
                                                ) : "—"}
                                            </td>
                                            <td className="px-2 py-3 text-center text-muted-foreground truncate" title={r.wo_number}>
                                                {r.wo_number && r.wo_id ? (
                                                    <button
                                                        type="button"
                                                        className="text-center w-full text-primary font-medium hover:underline focus:outline-none truncate"
                                                        title={`View WO ${r.wo_number}`}
                                                        onClick={() => setViewWODetailId(r.wo_id)}
                                                    >
                                                        {r.wo_number}
                                                    </button>
                                                ) : (r.wo_number || "—")}
                                            </td>
                                            <td className="px-2 py-3 text-center font-semibold text-foreground truncate" title={r.client_name ? `Click to view pending WOs for ${r.client_name}` : undefined}>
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
                                            <td className="px-2 py-3 text-center font-medium">{inr(r.subtotal)}</td>
                                            <td className="px-2 py-3 text-center font-medium text-blue-500">{inr(r.gst_amount)}</td>
                                            <td className="px-2 py-3 text-center font-bold text-foreground">
                                                <div>{inr(r.grand_total)}</div>
                                                {Number(r.freight || 0) > 0 && (
                                                    <div
                                                        className="mt-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400 leading-tight"
                                                        title={`Freight: ${inr(r.freight)}`}
                                                    >
                                                        Include Freight ({inr(r.freight)})
                                                    </div>
                                                )}
                                                {Number(r.credit_note_amount || 0) > 0 && (
                                                    <div
                                                        className="mt-0.5 text-[10px] font-medium text-red-500 leading-tight"
                                                        title={`Credit Note Deducted: -${inr(r.credit_note_amount)}`}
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
                                        <tr><td colSpan={10} className="px-5 py-12 text-center text-muted-foreground">No work order sales match the filters.</td></tr>
                                    )}
                                </tbody>
                                {!salesLoading && salesFilteredRows.length > 0 && (
                                    <tfoot>
                                        <tr className="border-t-2 border-primary bg-slate-100 dark:bg-slate-800 text-sm">
                                            <td className="px-2 py-3 text-center font-bold text-primary tracking-wide" colSpan={5}>TOTAL</td>
                                            <td className="px-2 py-3 text-center font-bold text-primary">{inr(salesTotals.subtotal)}</td>
                                            <td className="px-2 py-3 text-center font-bold text-blue-500">{inr(salesTotals.gst)}</td>
                                            <td className="px-2 py-3 text-center font-bold text-success">
                                                <div>{inr(salesTotals.grandTotal)}</div>
                                                {salesTotals.freight > 0 && (
                                                    <div className="mt-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400 leading-tight">
                                                        Include Freight ({inr(salesTotals.freight)})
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

                {/* ── Pending WO Tab ───────────────────────────────────────────── */}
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
                                            {filteredPendingWOClientOptions.map((c) => {
                                                const checked = pendingSelectedClients.includes(c);
                                                return (
                                                    <div
                                                        key={c}
                                                        onClick={() => togglePendingWOClientSelection(c)}
                                                        className="flex items-center gap-2 px-2 py-1.5 text-sm rounded-sm cursor-pointer hover:bg-accent"
                                                    >
                                                        <Checkbox
                                                            checked={checked}
                                                            onCheckedChange={() => togglePendingWOClientSelection(c)}
                                                            onClick={(e) => e.stopPropagation()}
                                                        />
                                                        <span className="truncate" title={c}>{c}</span>
                                                    </div>
                                                );
                                            })}
                                            {filteredPendingWOClientOptions.length === 0 && (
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
                                        {pendingWOProductOptions.map((p) => (
                                            <SelectItem key={p} value={p}>{p}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    </Card>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <Card className="p-5 shadow-card border-l-4 border-warning">
                            <div className="flex items-center gap-3">
                                <div className="h-11 w-11 rounded-xl bg-warning/10 grid place-items-center"><IndianRupee className="h-5 w-5 text-warning" /></div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Pending Value</div>
                                    <div className="text-xl font-bold text-foreground">{inr(pendingTotals.value)}</div>
                                </div>
                            </div>
                        </Card>
                        <Card className="p-5 shadow-card border-l-4 border-indigo-500">
                            <div className="flex items-center gap-3">
                                <div className="h-11 w-11 rounded-xl bg-indigo-500/10 grid place-items-center"><ClipboardList className="h-5 w-5 text-indigo-500" /></div>
                                <div>
                                    <div className="text-xs uppercase tracking-wider text-muted-foreground">Total Pending Work Orders</div>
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
                                        <FilterableHeader label="WO Date" columnKey="wo_date" type="date" accessor={PendingWORColumnAccessors.wo_date} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.wo_date} onResizeStart={startPendingResize("wo_date")} rows={pendingRowsAll} filterValue={pendingFilters.wo_date} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="WO Number" columnKey="wo_number" accessor={PendingWORColumnAccessors.wo_number} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.wo_number} onResizeStart={startPendingResize("wo_number")} rows={pendingRowsAll} filterValue={pendingFilters.wo_number} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Client" columnKey="client_name" accessor={PendingWORColumnAccessors.client_name} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.client_name} onResizeStart={startPendingResize("client_name")} rows={pendingRowsAll} filterValue={pendingFilters.client_name} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Project" columnKey="project" accessor={PendingWORColumnAccessors.project} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.project} onResizeStart={startPendingResize("project")} rows={pendingRowsAll} filterValue={pendingFilters.project} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Item" columnKey="item" accessor={PendingWORColumnAccessors.item} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.item} onResizeStart={startPendingResize("item")} rows={pendingRowsAll} filterValue={pendingFilters.item} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Total Qty" columnKey="total_quantity" type="number" align="right" accessor={PendingWORColumnAccessors.total_quantity} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.total_quantity} onResizeStart={startPendingResize("total_quantity")} rows={pendingRowsAll} filterValue={pendingFilters.total_quantity} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Completed Qty" columnKey="completed_quantity" type="number" align="right" accessor={PendingWORColumnAccessors.completed_quantity} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.completed_quantity} onResizeStart={startPendingResize("completed_quantity")} rows={pendingRowsAll} filterValue={pendingFilters.completed_quantity} onApplyFilter={setPendingFilter} />
                                        <FilterableHeader label="Pending Qty" columnKey="pending_quantity" type="number" align="right" accessor={PendingWORColumnAccessors.pending_quantity} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.pending_quantity} onResizeStart={startPendingResize("pending_quantity")} rows={pendingRowsAll} filterValue={pendingFilters.pending_quantity} onApplyFilter={setPendingFilter} />
                                        <SortableHeader label="Action" width={pendingWidths.action} onResizeStart={startPendingResize("action")} />
                                        <FilterableHeader label="Status" columnKey="status" accessor={PendingWORColumnAccessors.status} sortConfig={pendingSortConfig} setSort={setPendingSort} width={pendingWidths.status} onResizeStart={startPendingResize("status")} rows={pendingRowsAll} filterValue={pendingFilters.status} onApplyFilter={setPendingFilter} />
                                    </tr>
                                </thead>
                                <tbody>
                                    {isLoading && <tr><td colSpan={11} className="px-5 py-12 text-center text-muted-foreground">Loading...</td></tr>}
                                    {sortedPendingRows.map((r, idx) => (
                                        <tr key={r.id} className="border-t border-border hover:bg-muted/30 transition-colors text-[12.5px]">
                                            <td className="px-2 py-3 text-center text-muted-foreground">{idx + 1}</td>
                                            <td className="px-2 py-3 text-center text-muted-foreground whitespace-nowrap">{r.wo_date}</td>
                                            <td className="px-2 py-3 text-center font-semibold text-primary truncate" title={r.wo_number}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedId(r.id)}>{r.wo_number}</button>
                                            </td>
                                            <td className="px-2 py-3 text-center text-foreground truncate" title={r.client_name}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedId(r.id)}>{r.client_name}</button>
                                            </td>
                                            <td className="px-2 py-3 text-center text-muted-foreground truncate" title={r.project}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedId(r.id)}>{r.project}</button>
                                            </td>
                                            <td className="px-2 py-3 text-center text-foreground font-medium truncate" title={r.item}>
                                                <button type="button" className="text-center w-full text-primary hover:underline focus:outline-none" onClick={() => setSelectedId(r.id)}>{r.item}</button>
                                            </td>
                                            <td className="px-2 py-3 text-center font-medium whitespace-nowrap">{r.total_quantity} <span className="text-[10px] text-muted-foreground">{r.uom}</span></td>
                                            <td className="px-2 py-3 text-center font-bold text-success whitespace-nowrap">{r.completed_quantity} <span className="text-[10px] text-muted-foreground">{r.uom}</span></td>
                                            <td className="px-2 py-3 text-center font-bold text-warning whitespace-nowrap">{r.pending_quantity} <span className="text-[10px] text-muted-foreground">{r.uom}</span></td>
                                            <td className="px-2 py-3 text-center">
                                                <div className="flex items-center justify-center">
                                                    <Button
                                                        type="button"
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-7 w-7 text-blue-600 hover:text-blue-700 hover:bg-blue-50"
                                                        title={`View WO ${r.wo_number}`}
                                                        onClick={() => setViewWODetailId(r.id)}
                                                    >
                                                        <Eye className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            </td>
                                            <td className="px-2 py-3 text-center"><StatusBadge status={r.status} label={r.status} /></td>
                                        </tr>
                                    ))}
                                    {!isLoading && sortedPendingRows.length === 0 && (
                                        <tr><td colSpan={11} className="px-5 py-12 text-center text-muted-foreground">No pending work orders match the filters.</td></tr>
                                    )}
                                </tbody>
                                {!isLoading && pendingFilteredRows.length > 0 && (
                                    <tfoot>
                                        <tr className="border-t-2 border-warning bg-amber-50 dark:bg-amber-950 text-sm">
                                            <td className="px-2 py-3 text-center font-bold text-warning tracking-wide" colSpan={6}>TOTAL</td>
                                            <td className="px-2 py-3 text-center font-bold text-primary whitespace-nowrap">{pendingTotals.total} <span className="text-[10px] font-normal text-muted-foreground">{pendingTotals.uom}</span></td>
                                            <td className="px-2 py-3 text-center font-bold text-success whitespace-nowrap">{pendingTotals.completed} <span className="text-[10px] font-normal text-muted-foreground">{pendingTotals.uom}</span></td>
                                            <td className="px-2 py-3 text-center font-bold text-warning whitespace-nowrap">{pendingTotals.pending} <span className="text-[10px] font-normal text-muted-foreground">{pendingTotals.uom}</span></td>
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

            {/* ── Client Pending WOs Dialog ──────────────────────────────────── */}
            <Dialog open={!!selectedClientForPending} onOpenChange={(open) => !open && setSelectedClientForPending(null)}>
                <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex flex-wrap items-center gap-2">
                            <span>Pending WOs — {selectedClientForPending}</span>
                            {!isLoading && (
                                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 border border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800">
                                    {selectedClientPendingWOTotals.count} Pending
                                </span>
                            )}
                        </DialogTitle>
                    </DialogHeader>
                    {isLoading ? (
                        <div className="py-10 text-center text-muted-foreground text-sm">Loading pending work orders…</div>
                    ) : selectedClientPendingWOs.length === 0 ? (
                        <div className="py-10 text-center space-y-1">
                            <CheckCircle2 className="h-8 w-8 mx-auto text-emerald-500" />
                            <div className="text-sm font-medium text-foreground">No pending work orders for this client</div>
                            <div className="text-xs text-muted-foreground">All work orders for {selectedClientForPending} are completed.</div>
                        </div>
                    ) : (
                        <div className="space-y-4 py-1">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Pending WOs</div>
                                    <div className="text-lg font-bold text-foreground">{selectedClientPendingWOTotals.count}</div>
                                </div>
                                <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Total Pending Qty</div>
                                    <div className="text-lg font-bold text-orange-600">{selectedClientPendingWOTotals.pendingQty}</div>
                                </div>
                                <div className="rounded-lg border border-border bg-muted/20 p-3 text-center">
                                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Total Value</div>
                                    <div className="text-lg font-bold text-red-600">{inr(selectedClientPendingWOTotals.value)}</div>
                                </div>
                            </div>

                            <div className="rounded-lg border border-border overflow-x-auto">
                                <table className="w-full text-xs text-left">
                                    <thead className="bg-muted text-muted-foreground font-semibold uppercase tracking-wider border-b border-border">
                                        <tr>
                                            <th className="p-2.5 text-center w-12">S.No.</th>
                                            <th className="p-2.5 whitespace-nowrap">WO Date</th>
                                            <th className="p-2.5 whitespace-nowrap">WO Number</th>
                                            <th className="p-2.5">Project</th>
                                            <th className="p-2.5">Item</th>
                                            <th className="p-2.5 text-right whitespace-nowrap">Total Qty</th>
                                            <th className="p-2.5 text-right whitespace-nowrap">Completed Qty</th>
                                            <th className="p-2.5 text-right whitespace-nowrap">Pending Qty</th>
                                            <th className="p-2.5 text-center">Status</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {selectedClientPendingWOs.map((wo, idx) => (
                                            <tr key={wo.id} className="border-t border-border/60 hover:bg-muted/30">
                                                <td className="p-2.5 text-center text-muted-foreground">{idx + 1}</td>
                                                <td className="p-2.5 whitespace-nowrap text-muted-foreground">{wo.wo_date}</td>
                                                <td className="p-2.5 font-semibold whitespace-nowrap">
                                                    <button
                                                        type="button"
                                                        className="text-primary hover:underline focus:outline-none"
                                                        onClick={() => setSelectedId(wo.id)}
                                                    >
                                                        {wo.wo_number}
                                                    </button>
                                                </td>
                                                <td className="p-2.5 text-muted-foreground max-w-[160px] truncate" title={wo.project}>{wo.project || "—"}</td>
                                                <td className="p-2.5 font-medium max-w-[200px] truncate" title={wo.item}>{wo.item || "—"}</td>
                                                <td className="p-2.5 text-right whitespace-nowrap">{wo.total_quantity} <span className="text-[10px] text-muted-foreground">{wo.uom || ""}</span></td>
                                                <td className="p-2.5 text-right whitespace-nowrap text-emerald-600 font-semibold">{wo.completed_quantity || 0} <span className="text-[10px] text-muted-foreground">{wo.uom || ""}</span></td>
                                                <td className="p-2.5 text-right whitespace-nowrap text-orange-600 font-bold">{wo.pending_quantity} <span className="text-[10px] text-muted-foreground">{wo.uom || ""}</span></td>
                                                <td className="p-2.5 text-center">
                                                    <div className="flex justify-center">
                                                        <StatusBadge status={wo.status} label={wo.status} />
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                    <tfoot>
                                        <tr className="border-t-2 border-primary/40 bg-muted/40 font-bold">
                                            <td colSpan={5} className="p-2.5 text-right">TOTAL</td>
                                            <td className="p-2.5 text-right whitespace-nowrap">{selectedClientPendingWOTotals.totalQty}</td>
                                            <td className="p-2.5 text-right whitespace-nowrap text-emerald-600">{selectedClientPendingWOTotals.completedQty}</td>
                                            <td className="p-2.5 text-right whitespace-nowrap text-orange-600">{selectedClientPendingWOTotals.pendingQty}</td>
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

            {/* ── View Details Dialog ─────────────────────────────────────────── */}
            <Dialog open={!!selectedId} onOpenChange={(open) => !open && setSelectedId(null)}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader><DialogTitle>Work Order Details</DialogTitle></DialogHeader>
                    {selectedLoading && <div className="py-8 text-center text-muted-foreground text-sm">Loading...</div>}
                    {selected && (
                        <div className="space-y-4 py-2">
                            <div className="grid grid-cols-2 gap-4 text-sm">
                                <Field label="Client" value={selected.client_name} />
                                <Field label="Project" value={selected.project || "—"} />
                                <Field label="Work Order No." value={selected.wo_number} />
                                <Field label="Work Order Date" value={selected.wo_date ? fmtDate(selected.wo_date) : "—"} />
                                <Field label="Site Location" value={selected.site_location || "—"} />
                                <Field label="Engineer / Supervisor" value={selected.engineer_name || "—"} />
                                <Field label="Priority" value={selected.priority || "—"} />
                                <Field label="Target Completion" value={selected.target_completion_date ? fmtDate(selected.target_completion_date) : "—"} />
                            </div>

                            <div className="grid grid-cols-3 gap-4">
                                <Card className="p-3 shadow-none border border-border">
                                    <div className="text-[10px] uppercase text-muted-foreground">Total Qty</div>
                                    <div className="text-lg font-bold text-foreground">{selected.total_quantity} <span className="text-xs font-normal text-muted-foreground">{selected.uom}</span></div>
                                </Card>
                                <Card className="p-3 shadow-none border border-border">
                                    <div className="text-[10px] uppercase text-muted-foreground">Completed</div>
                                    <div className="text-lg font-bold text-success">{selected.completed_quantity} <span className="text-xs font-normal text-muted-foreground">{selected.uom}</span></div>
                                </Card>
                                <Card className="p-3 shadow-none border border-border">
                                    <div className="text-[10px] uppercase text-muted-foreground">Pending</div>
                                    <div className="text-lg font-bold text-warning">{selected.pending_quantity} <span className="text-xs font-normal text-muted-foreground">{selected.uom}</span></div>
                                </Card>
                            </div>

                            <div className="p-3 rounded-lg bg-slate-100 border border-slate-200 flex flex-wrap items-center justify-between gap-4">
                                <div className="flex items-center gap-6">
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm font-medium text-slate-600">Subtotal:</span>
                                        <span className="text-sm font-bold text-slate-900">{inr(selected.subtotal || 0)}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <span className="text-sm font-medium text-slate-600">GST:</span>
                                        <span className="text-sm font-bold text-slate-900">{inr(selected.gst_amount || 0)}</span>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 bg-primary/10 px-3 py-1.5 rounded-md border border-primary/20">
                                    <span className="text-xs font-bold text-primary uppercase tracking-wider">Grand Total:</span>
                                    <span className="text-base font-black text-primary">{inr(selected.grand_total || 0)}</span>
                                </div>
                            </div>

                            <div className="flex items-center justify-between">
                                <StatusBadge status={selected.status || "Pending"} label={selected.status || "Pending"} />
                                <span className="text-xs text-muted-foreground">Created by {selected.created_by || "—"} on {selected.created_at ? fmtDateTime(selected.created_at) : "—"}</span>
                            </div>

                            {selected.work_description && (
                                <div className="space-y-1.5">
                                    <Label className="text-xs text-muted-foreground">Work Description</Label>
                                    <Textarea value={selected.work_description} disabled rows={2} className="opacity-100" />
                                </div>
                            )}
                        </div>
                    )}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setSelectedId(null)}>Close</Button>
                        {selected && (
                            <Button variant="outline" onClick={() => openWODocument(selected.id)}>
                                <Printer className="h-4 w-4 mr-2" /> Print
                            </Button>
                        )}
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* 🔥 Work Order Details Dialog (same view as Work Orders page) 🔥 */}
            <WorkOrderDetailsDialog woId={viewWODetailId} onClose={() => setViewWODetailId(null)} />

            {/* 🔥 Work Order Sale Details Dialog 🔥 */}
            <Dialog open={!!selectedSaleId} onOpenChange={(open) => !open && setSelectedSaleId(null)}>
                <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader><DialogTitle>Invoice Details</DialogTitle></DialogHeader>
                    {selectedSaleLoading && <div className="py-10 text-center text-muted-foreground text-sm">Loading...</div>}
                    {selectedSale && !selectedSaleLoading && (() => {
                        const sale = selectedSale;
                        const activeCreditNotes = saleCreditNotes.filter((cn) => cn.status !== "Cancelled");
                        const totalCreditNoteAmount = activeCreditNotes.reduce((sum, cn) => sum + Number(cn.total_amount || 0), 0);
                        const netAfterCN = Math.max(0, Number(sale.grand_total || 0) - totalCreditNoteAmount);
                        return (
                            <div className="space-y-5 py-2">
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                                    <div className="space-y-1"><div className="text-xs text-muted-foreground">Invoice Number</div><div className="font-medium text-sm truncate" title={sale.invoice_number}>{sale.invoice_number || "-"}</div></div>
                                    <div className="space-y-1"><div className="text-xs text-muted-foreground">WO Number</div><div className="font-medium text-sm truncate" title={sale.wo_number}>{sale.wo_number || "-"}</div></div>
                                    <div className="space-y-1"><div className="text-xs text-muted-foreground">Client Name</div><div className="font-medium text-sm truncate" title={sale.client_name}>{sale.client_name || "-"}</div></div>
                                    <div className="space-y-1"><div className="text-xs text-muted-foreground">Invoice Date</div><div className="font-medium text-sm truncate" title={fmtDate(sale.invoice_date || sale.created_at)}>{fmtDate(sale.invoice_date || sale.created_at) || "-"}</div></div>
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
                                                    <td className="p-2 text-right">{inr(it.rate)}</td>
                                                    <td className="p-2 text-right text-muted-foreground">{it.gst_percent}%</td>
                                                    <td className="p-2 text-right font-medium">{inr(it.total_amount)}</td>
                                                </tr>
                                            ))}
                                            {(sale.items || []).length === 0 && (
                                                <tr><td colSpan={5} className="p-4 text-center text-muted-foreground">No items recorded.</td></tr>
                                            )}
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
                            </div>
                        );
                    })()}
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setSelectedSaleId(null)}>Close</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* ── Combined Export Dialog ──────────────────────────────────────── */}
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
                                        id={`wo-exp-${id}`}
                                        checked={exportSheets.includes(id)}
                                        onCheckedChange={(checked) => toggleSheet(id, checked === true)}
                                        className="mt-0.5"
                                    />
                                    <div className="space-y-0.5 leading-tight">
                                        <Label htmlFor={`wo-exp-${id}`} className="cursor-pointer font-medium text-sm">{label}</Label>
                                        <p className="text-xs text-muted-foreground">{desc}</p>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="space-y-2">
                            <Label className="text-sm font-semibold">Date range <span className="font-normal text-muted-foreground">(optional — applies to Completed &amp; Sales)</span></Label>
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

            {/* ── Import Dialog (backup restore) ──────────────────────────────── */}
            <Dialog open={importOpen} onOpenChange={(o) => { setImportOpen(o); if (!o) { setImportFile(null); setImportResult(null); } }}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Upload className="h-5 w-5 text-blue-600" />
                            Import Work Order Backup Data
                        </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <p className="text-sm text-muted-foreground">
                            Upload a Work Order backup Excel file. Sheets are detected by name and imported automatically:
                        </p>
                        <ul className="text-xs text-muted-foreground space-y-1 pl-2 border-l-2 border-border">
                            <li><span className="font-medium text-foreground">"Work Orders"</span> → Work Orders module</li>
                            <li><span className="font-medium text-foreground">"Work Order Sales"</span> → Work Order Sales module</li>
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
        </div>
    );
};

const Field = ({ label, value }) => (
    <div>
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="font-medium text-foreground break-words">{value ?? "—"}</div>
    </div>
);

export default WorkOrderReport;
