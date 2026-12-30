import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
    addCouplerCNCProduction,
    addCouplerFFDispatch,
    addCouplerFFOpening,
    addCouplerPunchingTransfer,
    addCouplerSFOpening,
    deleteCouplerStockTx,
    exportCouplerStockLedgerExcel,
    fetchCouplerStockLedger,
    fetchCouplerStockOverview,
    fetchProdMachines,
    fetchProdSizes,
    updateCouplerStockTx,
} from "@/lib/api";
import { useResizableColumns } from "@/hooks/useResizableColumns";
import { useColumnFilters } from "@/hooks/useColumnFilters";
import { useSortableRows } from "@/hooks/useSortableRows";
import { FilterableHeader } from "@/components/FilterableHeader";
import { StickyScrollArea } from "@/components/StickyScrollArea";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ArrowRightLeft, BookOpen, Eye, FileSpreadsheet, FilterX, Pencil, Plus, Printer, RefreshCw, Search, Trash2, Truck } from "lucide-react";
import { toast } from "sonner";

const todayISO = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const cleanRemarks = (txt) => (txt ? String(txt).replace(/^\[(?:PUN|CNC|DRI|CUT)-\d{4}-\d+\]\s*/i, "").trim() : "");

const TX_LABELS = {
    SF_OPENING: "Opening Stock",
    CNC_PRODUCTION: "CNC Production",
    PUNCHING_TRANSFER: "Punching Transfer",
    FF_OPENING: "Opening Stock",
    DISPATCH: "Dispatch",
};

const TX_BADGE = {
    SF_OPENING: "bg-slate-100 text-slate-800",
    CNC_PRODUCTION: "bg-blue-100 text-blue-800",
    PUNCHING_TRANSFER: "bg-amber-100 text-amber-800",
    FF_OPENING: "bg-indigo-100 text-indigo-800",
    DISPATCH: "bg-emerald-100 text-emerald-800",
};

const SEMI_DEFAULT_WIDTHS = {
    sno: 65,
    coupler_size: 130,
    product_category: 165,
    sf_opening: 140,
    cnc_production: 150,
    punching_issue: 145,
    rejected_returned: 170,
    sf_available: 145,
    action: 175,
};

const FINAL_DEFAULT_WIDTHS = {
    sno: 65,
    coupler_size: 130,
    product_category: 165,
    ff_opening: 140,
    punching_completed: 175,
    dispatched: 130,
    ff_available: 150,
    action: 255,
};

const applyColFilters = (rowsList, activeFilters) => {
    const entries = Object.entries(activeFilters);
    if (!entries.length) return rowsList;
    return rowsList.filter((r) =>
        entries.every(([key, allowed]) => {
            const raw = r[key];
            const val = raw == null || raw === "" ? "—" : String(raw);
            return allowed.has(val);
        })
    );
};

export default function CouplerStockManagement() {
    const qc = useQueryClient();
    const [activeTab, setActiveTab] = useState("semi"); // semi | final
    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");
    const [search, setSearch] = useState("");

    const { widths: sfWidths, startResize: startSfResize } = useResizableColumns("coupler-stock-semi-widths", SEMI_DEFAULT_WIDTHS);
    const { widths: ffWidths, startResize: startFfResize } = useResizableColumns("coupler-stock-final-widths", FINAL_DEFAULT_WIDTHS);
    const { filters: sfFilters, setFilter: setSfFilter, clearAllFilters: clearAllSfFilters } = useColumnFilters();
    const { filters: ffFilters, setFilter: setFfFilter, clearAllFilters: clearAllFfFilters } = useColumnFilters();

    // Modals
    const [openingModal, setOpeningModal] = useState(null); // "semi" | "final" | null
    const [cncModalOpen, setCncModalOpen] = useState(false);
    const [punchModalOpen, setPunchModalOpen] = useState(false);
    const [dispatchModalOpen, setDispatchModalOpen] = useState(false);
    const [ledgerOpen, setLedgerOpen] = useState(false);
    const [ledgerTab, setLedgerTab] = useState("all"); // all | stock | dispatches
    const [editingTx, setEditingTx] = useState(null);
    const [deleteTxTarget, setDeleteTxTarget] = useState(null);
    const [multiOpeningTarget, setMultiOpeningTarget] = useState(null); // { product_size_id, coupler_size, txType } | null

    // Forms
    const [openForm, setOpenForm] = useState({ tx_date: todayISO(), product_size_id: "", quantity: "", unit: "Nos", remarks: "" });
    const [cncForm, setCncForm] = useState({ tx_date: todayISO(), product_size_id: "", quantity: "", machine_id: "", remarks: "" });
    const [punchForm, setPunchForm] = useState({ tx_date: todayISO(), product_size_id: "", issue_qty: "", final_qty: "", rejected_qty: "0", remarks: "" });
    const [dispForm, setDispForm] = useState({ dispatch_date: todayISO(), product_size_id: "", dispatch_qty: "", customer_name: "", customer_po_number: "", challan_number: "", vehicle_number: "", transporter_name: "", remarks: "" });
    const [editForm, setEditForm] = useState({});

    // Ledger Filters
    const [ledgerFrom, setLedgerFrom] = useState("");
    const [ledgerTo, setLedgerTo] = useState("");
    const [ledgerSizeId, setLedgerSizeId] = useState("");
    const [exportingExcel, setExportingExcel] = useState(false);

    const { data: overview, isFetching, refetch } = useQuery({
        queryKey: ["coupler-stock-overview", fromDate, toDate],
        queryFn: () => fetchCouplerStockOverview({ from_date: fromDate || undefined, to_date: toDate || undefined }),
        refetchInterval: 15_000,
    });
    const { data: sizes = [] } = useQuery({
        queryKey: ["prod-sizes", true],
        queryFn: () => fetchProdSizes(true),
    });
    const { data: machines = [] } = useQuery({
        queryKey: ["prod-machines"],
        queryFn: () => fetchProdMachines({ active_only: true }),
    });
    const cncMachines = useMemo(
        () => machines.filter((m) => (m.machine_type || "").toLowerCase().includes("cnc")),
        [machines]
    );

    const { data: ledgerRows = [], isFetching: loadingLedger } = useQuery({
        queryKey: ["coupler-stock-ledger", ledgerFrom, ledgerTo, ledgerSizeId],
        queryFn: () =>
            fetchCouplerStockLedger({
                from_date: ledgerFrom || undefined,
                to_date: ledgerTo || undefined,
                product_size_id: ledgerSizeId || undefined,
            }),
        enabled: ledgerOpen,
    });

    const invalidateAll = () => {
        ["coupler-stock-overview", "coupler-stock-ledger", "prod-fg-summary", "prod-stage-stock", "prod-dispatches", "prod-dashboard"].forEach((k) =>
            qc.invalidateQueries({ queryKey: [k] })
        );
    };

    const sfOpenMut = useMutation({
        mutationFn: addCouplerSFOpening,
        onSuccess: () => {
            toast.success("Semi Finished Opening Stock added.");
            invalidateAll();
            setOpeningModal(null);
        },
        onError: (e) => toast.error(e.message),
    });
    const ffOpenMut = useMutation({
        mutationFn: addCouplerFFOpening,
        onSuccess: () => {
            toast.success("Final Finished Opening Stock added.");
            invalidateAll();
            setOpeningModal(null);
        },
        onError: (e) => toast.error(e.message),
    });
    const cncMut = useMutation({
        mutationFn: addCouplerCNCProduction,
        onSuccess: () => {
            toast.success("CNC Production added to Semi Finished Stock.");
            invalidateAll();
            setCncModalOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });
    const punchMut = useMutation({
        mutationFn: addCouplerPunchingTransfer,
        onSuccess: () => {
            toast.success("Punching completed & stock automatically transferred.");
            invalidateAll();
            setPunchModalOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });
    const dispMut = useMutation({
        mutationFn: addCouplerFFDispatch,
        onSuccess: () => {
            toast.success("Dispatch saved & Final Finished Stock updated.");
            invalidateAll();
            setDispatchModalOpen(false);
        },
        onError: (e) => toast.error(e.message),
    });
    const editMut = useMutation({
        mutationFn: ({ id, body }) => updateCouplerStockTx(id, body),
        onSuccess: () => {
            toast.success("Transaction updated & stock recalculated.");
            invalidateAll();
            setEditingTx(null);
        },
        onError: (e) => toast.error(e.message),
    });
    const deleteMut = useMutation({
        mutationFn: (id) => deleteCouplerStockTx(id),
        onSuccess: () => {
            toast.success("Transaction deleted & stock recalculated.");
            invalidateAll();
            setDeleteTxTarget(null);
        },
        onError: (e) => toast.error(e.message),
    });

    const kpis = overview?.kpis || {};
    const items = overview?.items || [];
    const transactions = overview?.transactions || [];

    const filteredItems = useMemo(() => {
        const s = search.trim().toLowerCase();
        if (!s) return items;
        return items.filter(
            (i) =>
                (i.coupler_size || "").toLowerCase().includes(s) ||
                (i.product_category || "").toLowerCase().includes(s)
        );
    }, [items, search]);

    const sfFiltered = useMemo(() => applyColFilters(filteredItems, sfFilters), [filteredItems, sfFilters]);
    const ffFiltered = useMemo(() => applyColFilters(filteredItems, ffFilters), [filteredItems, ffFilters]);
    const { sortedRows: sfDisplayRows, sortConfig: sfSortConfig, setSort: setSfSort } = useSortableRows(sfFiltered);
    const { sortedRows: ffDisplayRows, sortConfig: ffSortConfig, setSort: setFfSort } = useSortableRows(ffFiltered);
    const displayRows = activeTab === "semi" ? sfDisplayRows : ffDisplayRows;
    const activeFilterCount = Object.keys(activeTab === "semi" ? sfFilters : ffFilters).length;

    const sfTransactions = useMemo(
        () => transactions.filter((t) => ["SF_OPENING", "CNC_PRODUCTION", "PUNCHING_TRANSFER"].includes(t.tx_type)),
        [transactions]
    );
    const ffTransactions = useMemo(
        () => transactions.filter((t) => ["FF_OPENING", "PUNCHING_TRANSFER", "DISPATCH"].includes(t.tx_type)),
        [transactions]
    );

    const punchSizeStock = useMemo(() => {
        if (!punchForm.product_size_id) return 0;
        const row = items.find((i) => String(i.product_size_id) === String(punchForm.product_size_id));
        return row ? Number(row.sf_available || 0) : 0;
    }, [items, punchForm.product_size_id]);

    const dispSizeStock = useMemo(() => {
        if (!dispForm.product_size_id) return 0;
        const row = items.find((i) => String(i.product_size_id) === String(dispForm.product_size_id));
        return row ? Number(row.ff_available || 0) : 0;
    }, [items, dispForm.product_size_id]);

    const openEditModal = (tx) => {
        setEditingTx(tx);
        setEditForm({
            tx_date: tx.tx_date,
            quantity: String(tx.quantity ?? 0),
            issue_qty: String(tx.issue_qty ?? 0),
            final_qty: String(tx.final_qty ?? 0),
            rejected_qty: String(tx.rejected_qty ?? 0),
            machine_id: tx.machine_id ? String(tx.machine_id) : "",
            customer_name: tx.customer_name || "",
            challan_number: tx.challan_number || "",
            vehicle_number: tx.vehicle_number || "",
            remarks: tx.remarks || "",
        });
    };

    const handlePrintLedgerPdf = () => {
        const body = ledgerRows
            .map(
                (r) => `<tr>
                    <td>${r.tx_date}</td>
                    <td><b>${r.coupler_size}</b></td>
                    <td>${TX_LABELS[r.tx_type] || r.tx_type}</td>
                    <td>${r.opening_stock}</td>
                    <td>${r.cnc_production}</td>
                    <td>${r.punching_issue}</td>
                    <td>${r.punching_completed}</td>
                    <td>${r.rejected_returned}</td>
                    <td>${r.dispatch}</td>
                    <td><b>${r.sf_closing_balance}</b></td>
                    <td><b>${r.ff_closing_balance}</b></td>
                    <td>${r.remarks || "—"}</td>
                </tr>`
            )
            .join("");
        const html = `<html><head><title>Coupler Stock Ledger</title><style>
            @page { size: A4 landscape; margin: 8mm; }
            body { font-family: Arial, sans-serif; font-size: 10px; color: #0f172a; }
            h2 { text-align: center; margin-bottom: 8px; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #94a3b8; padding: 4px 6px; text-align: center; }
            th { background: #1e293b; color: #fff; }
        </style></head><body>
            <h2>Coupler Stock Management — Complete Stock Ledger</h2>
            <table><thead><tr>
                <th>Date</th><th>Item / Size</th><th>Type</th><th>Opening Stock</th><th>CNC Production</th>
                <th>Punching Issue</th><th>Punching Completed</th><th>Rejected / Returned</th>
                <th>Dispatch</th><th>Semi Finished Bal</th><th>Final Finished Bal</th><th>Remarks</th>
            </tr></thead><tbody>${body}</tbody></table>
        </body></html>`;
        const iframe = document.createElement("iframe");
        iframe.style.position = "fixed";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "0";
        document.body.appendChild(iframe);
        const doc = iframe.contentWindow.document;
        doc.open();
        doc.write(html);
        doc.close();
        setTimeout(() => {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
            setTimeout(() => iframe.remove(), 1500);
        }, 300);
    };

    const activeTransactions = activeTab === "semi" ? sfTransactions : ffTransactions;

    return (
        <div className="space-y-5">
            {/* Top Full-Width Stock Management Tabs */}
            <div className="grid grid-cols-2 gap-1.5 rounded-xl border bg-slate-100 p-1.5 w-full">
                <button
                    type="button"
                    onClick={() => setActiveTab("semi")}
                    className={`w-full rounded-lg px-4 py-2.5 text-sm font-bold transition ${
                        activeTab === "semi" ? "bg-slate-900 text-white shadow-sm" : "text-slate-700 hover:bg-slate-200"
                    }`}
                >
                    Semi Finished Stock
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab("final")}
                    className={`w-full rounded-lg px-4 py-2.5 text-sm font-bold transition ${
                        activeTab === "final" ? "bg-slate-900 text-white shadow-sm" : "text-slate-700 hover:bg-slate-200"
                    }`}
                >
                    Final Finished Stock
                </button>
            </div>

            {/* Header + Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-bold text-slate-900">
                        {activeTab === "semi" ? "Coupler — Semi Finished Stock" : "Coupler — Final Finished Stock"}
                    </h2>
                    <p className="text-xs text-slate-500">
                        {activeTab === "semi"
                            ? "CNC Manufactured Stock, Punching Issue & Rejected / Returned Summary"
                            : "Punching Completed Stock, Dispatched & Available Balance"}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 h-8 text-xs">
                        <span className="text-[11px] font-semibold text-slate-500">From</span>
                        <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="bg-transparent text-xs outline-none" />
                        <span className="text-[11px] font-semibold text-slate-500 ml-1">To</span>
                        <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="bg-transparent text-xs outline-none" />
                        {(fromDate || toDate) && (
                            <button type="button" onClick={() => { setFromDate(""); setToDate(""); }} className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600">
                                Clear
                            </button>
                        )}
                    </div>
                    <div className="relative">
                        <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                        <input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search item / size..."
                            className="h-8 pl-8 pr-3 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                    </div>
                    <Button type="button" size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching} className="h-8">
                        <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Refresh
                    </Button>
                </div>
            </div>

            {/* 7. Stock Dashboard — Tab-Specific Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(activeTab === "semi"
                    ? [
                          ["Total Semi Finished Stock", kpis.total_semi_finished ?? 0, "text-blue-700"],
                          ["Today's CNC Production", kpis.todays_cnc_production ?? 0, "text-indigo-700"],
                          ["Total Punching Issue", items.reduce((s, r) => s + Number(r.punching_issue || 0), 0), "text-amber-700"],
                          ["Rejected / Returned Qty", kpis.rejected_returned ?? 0, "text-rose-700"],
                      ]
                    : [
                          ["Total Final Finished Stock", kpis.total_final_finished ?? 0, "text-emerald-700"],
                          ["Today's Punching", kpis.todays_punching ?? 0, "text-teal-700"],
                          ["Total Punching Completed", items.reduce((s, r) => s + Number(r.punching_completed || 0), 0), "text-indigo-700"],
                          ["Total Dispatched", kpis.total_dispatched ?? 0, "text-amber-700"],
                      ]
                ).map(([lbl, val, cls]) => (
                    <div key={lbl} className="rounded-xl border bg-white p-3.5 shadow-sm">
                        <p className="text-[11px] font-semibold uppercase text-slate-500">{lbl}</p>
                        <p className={`mt-1 text-xl font-bold tabular-nums ${cls}`}>{Number(val).toLocaleString("en-IN")} Nos</p>
                    </div>
                ))}
            </div>

            {/* Section Action Buttons */}
            <div className="flex flex-wrap items-center justify-end gap-2">
                    {activeTab === "semi" ? (
                        <>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                    setOpenForm({ tx_date: todayISO(), product_size_id: "", quantity: "", unit: "Nos", remarks: "" });
                                    setOpeningModal("semi");
                                }}
                            >
                                <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Opening Stock
                            </Button>
                        </>
                    ) : (
                        <>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                    setOpenForm({ tx_date: todayISO(), product_size_id: "", quantity: "", unit: "Nos", remarks: "" });
                                    setOpeningModal("final");
                                }}
                            >
                                <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Opening Stock
                            </Button>
                        </>
                    )}
            </div>

            {/* Item-Wise Stock Summary Table */}
            <div className="rounded-xl border bg-white shadow-sm">
                <div className="rounded-t-xl border-b bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-base text-slate-900">
                        {activeTab === "semi" ? "Semi Finished Stock (CNC Manufactured — Available for Punching)" : "Final Finished Stock (Punching Completed — Ready for Dispatch)"}
                    </span>
                    {activeFilterCount > 0 && (
                        <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={activeTab === "semi" ? clearAllSfFilters : clearAllFfFilters}
                            className="h-7 px-2.5 text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
                        >
                            <FilterX className="mr-1 h-3.5 w-3.5" /> Clear Filters ({activeFilterCount})
                        </Button>
                    )}
                </div>
                <StickyScrollArea>
                    <table className="w-full text-sm border-collapse">
                        <thead className="bg-slate-200/80 text-slate-800 border-b border-slate-300 text-xs font-bold uppercase tracking-wider">
                            {activeTab === "semi" ? (
                                <tr>
                                    <th style={{ width: sfWidths.sno, minWidth: sfWidths.sno, maxWidth: sfWidths.sno }} className="relative select-none px-3 py-3 text-center">
                                        <span>S.No.</span>
                                        <div onMouseDown={startSfResize("sno")} className="group absolute right-0 top-0 h-full w-2.5 cursor-col-resize hover:bg-primary/20 z-10 flex justify-center" title="Drag to resize column">
                                            <div className="w-[3px] h-full bg-border group-hover:bg-primary rounded-full transition-colors" />
                                        </div>
                                    </th>
                                    <FilterableHeader label="Item / Size" columnKey="coupler_size" width={sfWidths.coupler_size} onResizeStart={startSfResize("coupler_size")} sortConfig={sfSortConfig} setSort={setSfSort} rows={filteredItems} filterValue={sfFilters.coupler_size} onApplyFilter={setSfFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Category" columnKey="product_category" width={sfWidths.product_category} onResizeStart={startSfResize("product_category")} sortConfig={sfSortConfig} setSort={setSfSort} rows={filteredItems} filterValue={sfFilters.product_category} onApplyFilter={setSfFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Opening Stock" columnKey="sf_opening" type="number" width={sfWidths.sf_opening} onResizeStart={startSfResize("sf_opening")} sortConfig={sfSortConfig} setSort={setSfSort} rows={filteredItems} filterValue={sfFilters.sf_opening} onApplyFilter={setSfFilter} className="px-3 py-3" />
                                    <FilterableHeader label="CNC Production" columnKey="cnc_production" type="number" width={sfWidths.cnc_production} onResizeStart={startSfResize("cnc_production")} sortConfig={sfSortConfig} setSort={setSfSort} rows={filteredItems} filterValue={sfFilters.cnc_production} onApplyFilter={setSfFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Punching Issue" columnKey="punching_issue" type="number" width={sfWidths.punching_issue} onResizeStart={startSfResize("punching_issue")} sortConfig={sfSortConfig} setSort={setSfSort} rows={filteredItems} filterValue={sfFilters.punching_issue} onApplyFilter={setSfFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Rejected / Returned" columnKey="rejected_returned" type="number" width={sfWidths.rejected_returned} onResizeStart={startSfResize("rejected_returned")} sortConfig={sfSortConfig} setSort={setSfSort} rows={filteredItems} filterValue={sfFilters.rejected_returned} onApplyFilter={setSfFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Available Stock" columnKey="sf_available" type="number" width={sfWidths.sf_available} onResizeStart={startSfResize("sf_available")} sortConfig={sfSortConfig} setSort={setSfSort} rows={filteredItems} filterValue={sfFilters.sf_available} onApplyFilter={setSfFilter} className="px-3 py-3" />
                                    <th style={{ width: sfWidths.action, minWidth: sfWidths.action, maxWidth: sfWidths.action }} className="relative select-none px-3 py-3 text-center">
                                        <span>Action</span>
                                        <div onMouseDown={startSfResize("action")} className="group absolute right-0 top-0 h-full w-2.5 cursor-col-resize hover:bg-primary/20 z-10 flex justify-center" title="Drag to resize column">
                                            <div className="w-[3px] h-full bg-border group-hover:bg-primary rounded-full transition-colors" />
                                        </div>
                                    </th>
                                </tr>
                            ) : (
                                <tr>
                                    <th style={{ width: ffWidths.sno, minWidth: ffWidths.sno, maxWidth: ffWidths.sno }} className="relative select-none px-3 py-3 text-center">
                                        <span>S.No.</span>
                                        <div onMouseDown={startFfResize("sno")} className="group absolute right-0 top-0 h-full w-2.5 cursor-col-resize hover:bg-primary/20 z-10 flex justify-center" title="Drag to resize column">
                                            <div className="w-[3px] h-full bg-border group-hover:bg-primary rounded-full transition-colors" />
                                        </div>
                                    </th>
                                    <FilterableHeader label="Item / Size" columnKey="coupler_size" width={ffWidths.coupler_size} onResizeStart={startFfResize("coupler_size")} sortConfig={ffSortConfig} setSort={setFfSort} rows={filteredItems} filterValue={ffFilters.coupler_size} onApplyFilter={setFfFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Category" columnKey="product_category" width={ffWidths.product_category} onResizeStart={startFfResize("product_category")} sortConfig={ffSortConfig} setSort={setFfSort} rows={filteredItems} filterValue={ffFilters.product_category} onApplyFilter={setFfFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Opening Stock" columnKey="ff_opening" type="number" width={ffWidths.ff_opening} onResizeStart={startFfResize("ff_opening")} sortConfig={ffSortConfig} setSort={setFfSort} rows={filteredItems} filterValue={ffFilters.ff_opening} onApplyFilter={setFfFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Punching Completed" columnKey="punching_completed" type="number" width={ffWidths.punching_completed} onResizeStart={startFfResize("punching_completed")} sortConfig={ffSortConfig} setSort={setFfSort} rows={filteredItems} filterValue={ffFilters.punching_completed} onApplyFilter={setFfFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Dispatched" columnKey="dispatched" type="number" width={ffWidths.dispatched} onResizeStart={startFfResize("dispatched")} sortConfig={ffSortConfig} setSort={setFfSort} rows={filteredItems} filterValue={ffFilters.dispatched} onApplyFilter={setFfFilter} className="px-3 py-3" />
                                    <FilterableHeader label="Available Stock" columnKey="ff_available" type="number" width={ffWidths.ff_available} onResizeStart={startFfResize("ff_available")} sortConfig={ffSortConfig} setSort={setFfSort} rows={filteredItems} filterValue={ffFilters.ff_available} onApplyFilter={setFfFilter} className="px-3 py-3" />
                                    <th style={{ width: ffWidths.action, minWidth: ffWidths.action, maxWidth: ffWidths.action }} className="relative select-none px-3 py-3 text-center">
                                        <span>Action</span>
                                        <div onMouseDown={startFfResize("action")} className="group absolute right-0 top-0 h-full w-2.5 cursor-col-resize hover:bg-primary/20 z-10 flex justify-center" title="Drag to resize column">
                                            <div className="w-[3px] h-full bg-border group-hover:bg-primary rounded-full transition-colors" />
                                        </div>
                                    </th>
                                </tr>
                            )}
                        </thead>
                        <tbody className="divide-y">
                            {displayRows.length ? displayRows.map((r, idx) => (
                                <tr key={r.product_size_id} className="hover:bg-slate-50">
                                    <td className="px-3 py-3 text-center text-slate-500 tabular-nums">{idx + 1}</td>
                                    <td className="px-3 py-3 text-center font-bold text-slate-900">{r.coupler_size}</td>
                                    <td className="px-3 py-3 text-center">{r.product_category}</td>
                                    {activeTab === "semi" ? (
                                        <>
                                            <td className="px-3 py-3 text-center tabular-nums">{r.sf_opening} Nos</td>
                                            <td className="px-3 py-3 text-center font-semibold text-blue-700 tabular-nums">{r.cnc_production} Nos</td>
                                            <td className="px-3 py-3 text-center font-semibold text-amber-700 tabular-nums">{r.punching_issue} Nos</td>
                                            <td className="px-3 py-3 text-center font-semibold text-rose-700 tabular-nums">{r.rejected_returned} Nos</td>
                                            <td className="px-3 py-3 text-center font-bold text-emerald-700 tabular-nums">{r.sf_available} Nos</td>
                                        </>
                                    ) : (
                                        <>
                                            <td className="px-3 py-3 text-center tabular-nums">{r.ff_opening} Nos</td>
                                            <td className="px-3 py-3 text-center font-semibold text-indigo-700 tabular-nums">{r.punching_completed} Nos</td>
                                            <td className="px-3 py-3 text-center font-semibold text-amber-700 tabular-nums">{r.dispatched} Nos</td>
                                            <td className="px-3 py-3 text-center font-bold text-emerald-700 tabular-nums">{r.ff_available} Nos</td>
                                        </>
                                    )}
                                    <td className="px-3 py-3 text-center">
                                        <div className="inline-flex items-center justify-center gap-1.5">
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() => {
                                                    setLedgerSizeId(String(r.product_size_id));
                                                    setLedgerTab("all");
                                                    setLedgerOpen(true);
                                                }}
                                                className="h-8 px-3 text-xs text-indigo-700 border-indigo-200 hover:bg-indigo-50"
                                            >
                                                <Eye className="mr-1 h-3.5 w-3.5" /> View
                                            </Button>
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                onClick={() => {
                                                    const txType = activeTab === "semi" ? "SF_OPENING" : "FF_OPENING";
                                                    const matching = transactions.filter(
                                                        (t) => Number(t.product_size_id) === Number(r.product_size_id) && t.tx_type === txType
                                                    );
                                                    if (matching.length === 1) {
                                                        openEditModal(matching[0]);
                                                    } else if (matching.length > 1) {
                                                        setMultiOpeningTarget({
                                                            product_size_id: r.product_size_id,
                                                            coupler_size: r.coupler_size,
                                                            txType,
                                                        });
                                                    } else {
                                                        setOpenForm({
                                                            tx_date: todayISO(),
                                                            product_size_id: String(r.product_size_id),
                                                            quantity: "",
                                                            unit: "Nos",
                                                            remarks: "",
                                                        });
                                                        setOpeningModal(activeTab === "semi" ? "semi" : "final");
                                                    }
                                                }}
                                                className="h-8 px-3 text-xs"
                                            >
                                                <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                                            </Button>
                                            {activeTab !== "semi" && (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    disabled={Number(r.ff_available || 0) <= 0}
                                                    onClick={() => {
                                                        setDispForm({
                                                            dispatch_date: todayISO(),
                                                            product_size_id: String(r.product_size_id),
                                                            dispatch_qty: "",
                                                            customer_name: "",
                                                            customer_po_number: "",
                                                            challan_number: "",
                                                            vehicle_number: "",
                                                            transporter_name: "",
                                                            remarks: "",
                                                        });
                                                        setDispatchModalOpen(true);
                                                    }}
                                                    className="h-8 px-3 text-xs text-amber-700 border-amber-200 hover:bg-amber-50 disabled:opacity-40"
                                                >
                                                    <Truck className="mr-1 h-3.5 w-3.5" /> Dispatch
                                                </Button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            )) : (
                                <tr><td colSpan={activeTab === "semi" ? 9 : 8} className="p-8 text-center text-slate-400">No coupler sizes found.</td></tr>
                            )}
                        </tbody>
                        {displayRows.length > 0 && (
                            <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                                <tr>
                                    <td colSpan={3} className="px-3 py-3 text-right uppercase tracking-wider text-xs text-slate-700">
                                        Total ({displayRows.length} Items)
                                    </td>
                                    {activeTab === "semi" ? (
                                        <>
                                            <td className="px-3 py-3 text-center tabular-nums">
                                                {displayRows.reduce((s, r) => s + Number(r.sf_opening || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                            <td className="px-3 py-3 text-center text-blue-700 tabular-nums">
                                                {displayRows.reduce((s, r) => s + Number(r.cnc_production || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                            <td className="px-3 py-3 text-center text-amber-700 tabular-nums">
                                                {displayRows.reduce((s, r) => s + Number(r.punching_issue || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                            <td className="px-3 py-3 text-center text-rose-700 tabular-nums">
                                                {displayRows.reduce((s, r) => s + Number(r.rejected_returned || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                            <td className="px-3 py-3 text-center text-emerald-700 tabular-nums">
                                                {displayRows.reduce((s, r) => s + Number(r.sf_available || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                        </>
                                    ) : (
                                        <>
                                            <td className="px-3 py-3 text-center tabular-nums">
                                                {displayRows.reduce((s, r) => s + Number(r.ff_opening || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                            <td className="px-3 py-3 text-center text-indigo-700 tabular-nums">
                                                {displayRows.reduce((s, r) => s + Number(r.punching_completed || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                            <td className="px-3 py-3 text-center text-amber-700 tabular-nums">
                                                {displayRows.reduce((s, r) => s + Number(r.dispatched || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                            <td className="px-3 py-3 text-center text-emerald-700 tabular-nums">
                                                {displayRows.reduce((s, r) => s + Number(r.ff_available || 0), 0).toLocaleString("en-IN")} Nos
                                            </td>
                                        </>
                                    )}
                                    <td className="px-3 py-3" />
                                </tr>
                            </tfoot>
                        )}
                    </table>
                </StickyScrollArea>
            </div>

            {/* Opening Stock Modal (Semi Finished or Final Finished) */}
            <Dialog open={!!openingModal} onOpenChange={(o) => !o && setOpeningModal(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>
                            {openingModal === "semi" ? "Add Semi Finished Opening Stock" : "Add Final Finished Opening Stock"}
                        </DialogTitle>
                    </DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            const payload = {
                                tx_date: openForm.tx_date,
                                product_size_id: Number(openForm.product_size_id),
                                quantity: Number(openForm.quantity),
                                unit: openForm.unit || "Nos",
                                remarks: openForm.remarks || null,
                            };
                            if (openingModal === "semi") sfOpenMut.mutate(payload);
                            else ffOpenMut.mutate(payload);
                        }}
                        className="space-y-3 text-xs"
                    >
                        <label className="space-y-1 block">
                            <span className="font-semibold">Date *</span>
                            <input type="date" required value={openForm.tx_date} onChange={(e) => setOpenForm((f) => ({ ...f, tx_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1 block">
                            <span className="font-semibold">Item / Size *</span>
                            <select required value={openForm.product_size_id} onChange={(e) => setOpenForm((f) => ({ ...f, product_size_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                <option value="">-- Select Size --</option>
                                {sizes.map((s) => <option key={s.id} value={s.id}>{s.coupler_size} ({s.product_category})</option>)}
                            </select>
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1 block">
                                <span className="font-semibold">Opening Quantity *</span>
                                <input type="number" step="any" min="0.01" required value={openForm.quantity} onChange={(e) => setOpenForm((f) => ({ ...f, quantity: e.target.value }))} placeholder="e.g. 500" className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1 block">
                                <span className="font-semibold">Unit</span>
                                <input type="text" readOnly value={openForm.unit} className="h-9 w-full rounded-md border bg-slate-100 px-2" />
                            </label>
                        </div>
                        <label className="space-y-1 block">
                            <span className="font-semibold">Remarks</span>
                            <input type="text" value={openForm.remarks} onChange={(e) => setOpenForm((f) => ({ ...f, remarks: e.target.value }))} placeholder="Optional remarks" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setOpeningModal(null)}>Cancel</Button>
                            <Button type="submit" disabled={sfOpenMut.isPending || ffOpenMut.isPending}>Save Opening Stock</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* CNC Production Entry Modal */}
            <Dialog open={cncModalOpen} onOpenChange={setCncModalOpen}>
                <DialogContent className="max-w-md">
                    <DialogHeader><DialogTitle>CNC Production Entry (Semi Finished)</DialogTitle></DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            cncMut.mutate({
                                tx_date: cncForm.tx_date,
                                product_size_id: Number(cncForm.product_size_id),
                                quantity: Number(cncForm.quantity),
                                machine_id: Number(cncForm.machine_id),
                                remarks: cncForm.remarks || null,
                            });
                        }}
                        className="space-y-3 text-xs"
                    >
                        <label className="space-y-1 block">
                            <span className="font-semibold">Date *</span>
                            <input type="date" required value={cncForm.tx_date} onChange={(e) => setCncForm((f) => ({ ...f, tx_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1 block">
                            <span className="font-semibold">Item / Size *</span>
                            <select required value={cncForm.product_size_id} onChange={(e) => setCncForm((f) => ({ ...f, product_size_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                <option value="">-- Select Size --</option>
                                {sizes.map((s) => <option key={s.id} value={s.id}>{s.coupler_size}</option>)}
                            </select>
                        </label>
                        <label className="space-y-1 block">
                            <span className="font-semibold">CNC Machine *</span>
                            <select required value={cncForm.machine_id} onChange={(e) => setCncForm((f) => ({ ...f, machine_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                <option value="">-- Select CNC Machine --</option>
                                {(cncMachines.length ? cncMachines : machines).map((m) => (
                                    <option key={m.id} value={m.id}>{m.machine_name} ({m.machine_code})</option>
                                ))}
                            </select>
                        </label>
                        <label className="space-y-1 block">
                            <span className="font-semibold">Production Quantity (Nos) *</span>
                            <input type="number" step="any" min="0.01" required value={cncForm.quantity} onChange={(e) => setCncForm((f) => ({ ...f, quantity: e.target.value }))} placeholder="e.g. 200" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1 block">
                            <span className="font-semibold">Remarks</span>
                            <input type="text" value={cncForm.remarks} onChange={(e) => setCncForm((f) => ({ ...f, remarks: e.target.value }))} placeholder="Optional remarks" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setCncModalOpen(false)}>Cancel</Button>
                            <Button type="submit" disabled={cncMut.isPending}>Save CNC Production</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Punching Entry (Automatic Stock Transfer) Modal */}
            <Dialog open={punchModalOpen} onOpenChange={setPunchModalOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>Punching Entry (Automatic Stock Transfer)</DialogTitle>
                    </DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            const issue = Number(punchForm.issue_qty || 0);
                            const finalQ = Number(punchForm.final_qty || 0);
                            const rejQ = Number(punchForm.rejected_qty || 0);
                            if (issue <= 0) {
                                toast.error("Semi Finished Issue Quantity must be > 0.");
                                return;
                            }
                            if (issue > punchSizeStock) {
                                toast.error(`Issue quantity (${issue}) exceeds available Semi Finished Stock (${punchSizeStock} Nos).`);
                                return;
                            }
                            if (Math.abs((finalQ + rejQ) - issue) > 1e-4) {
                                toast.error("Final Finished + Rejected / Returned must equal Semi Finished Issue Quantity.");
                                return;
                            }
                            punchMut.mutate({
                                tx_date: punchForm.tx_date,
                                product_size_id: Number(punchForm.product_size_id),
                                issue_qty: issue,
                                final_qty: finalQ,
                                rejected_qty: rejQ,
                                remarks: punchForm.remarks || null,
                            });
                        }}
                        className="space-y-3 text-xs"
                    >
                        <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1 block">
                                <span className="font-semibold">Date *</span>
                                <input type="date" required value={punchForm.tx_date} onChange={(e) => setPunchForm((f) => ({ ...f, tx_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1 block">
                                <span className="font-semibold">Item / Size *</span>
                                <select required value={punchForm.product_size_id} onChange={(e) => setPunchForm((f) => ({ ...f, product_size_id: e.target.value }))} className="h-9 w-full rounded-md border px-2 bg-white">
                                    <option value="">-- Select Size --</option>
                                    {sizes.map((s) => <option key={s.id} value={s.id}>{s.coupler_size}</option>)}
                                </select>
                            </label>
                        </div>

                        {punchForm.product_size_id && (
                            <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 font-semibold text-blue-900">
                                Available Semi Finished Stock: {punchSizeStock} Nos
                            </div>
                        )}

                        <div className="grid grid-cols-3 gap-3">
                            <label className="space-y-1 block">
                                <span className="font-semibold">Semi Finished Issue Qty *</span>
                                <input
                                    type="number"
                                    step="any"
                                    min="0.01"
                                    required
                                    value={punchForm.issue_qty}
                                    onChange={(e) => {
                                        const iss = e.target.value;
                                        const rej = Number(punchForm.rejected_qty || 0);
                                        const fin = iss ? Math.max(0, Number(iss) - rej) : "";
                                        setPunchForm((f) => ({ ...f, issue_qty: iss, final_qty: fin === "" ? "" : String(fin) }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 font-bold"
                                />
                            </label>
                            <label className="space-y-1 block">
                                <span className="font-semibold">Final Finished Qty *</span>
                                <input
                                    type="number"
                                    step="any"
                                    min="0"
                                    required
                                    value={punchForm.final_qty}
                                    onChange={(e) => {
                                        const fin = e.target.value;
                                        const iss = Number(punchForm.issue_qty || 0);
                                        const rej = punchForm.issue_qty ? Math.max(0, iss - Number(fin || 0)) : "0";
                                        setPunchForm((f) => ({ ...f, final_qty: fin, rejected_qty: String(rej) }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 font-bold text-emerald-700"
                                />
                            </label>
                            <label className="space-y-1 block">
                                <span className="font-semibold">Rejected / Returned *</span>
                                <input
                                    type="number"
                                    step="any"
                                    min="0"
                                    required
                                    value={punchForm.rejected_qty}
                                    onChange={(e) => {
                                        const rej = e.target.value;
                                        const iss = Number(punchForm.issue_qty || 0);
                                        const fin = punchForm.issue_qty ? Math.max(0, iss - Number(rej || 0)) : "";
                                        setPunchForm((f) => ({ ...f, rejected_qty: rej, final_qty: fin === "" ? "" : String(fin) }));
                                    }}
                                    className="h-9 w-full rounded-md border px-2 font-bold text-rose-700"
                                />
                            </label>
                        </div>

                        <label className="space-y-1 block">
                            <span className="font-semibold">Remarks</span>
                            <input type="text" value={punchForm.remarks} onChange={(e) => setPunchForm((f) => ({ ...f, remarks: e.target.value }))} placeholder="Optional remarks" className="h-9 w-full rounded-md border px-2" />
                        </label>

                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setPunchModalOpen(false)}>Cancel</Button>
                            <Button type="submit" disabled={punchMut.isPending} className="bg-amber-600 hover:bg-amber-700 text-white">
                                Save &amp; Transfer Stock
                            </Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Dispatch Modal (Final Finished Stock) */}
            <Dialog open={dispatchModalOpen} onOpenChange={setDispatchModalOpen}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-lg font-bold text-slate-900">
                            <Truck className="h-5 w-5 text-amber-600" />
                            Dispatch — {sizes.find((s) => String(s.id) === String(dispForm.product_size_id))?.coupler_size || "Coupler"}
                        </DialogTitle>
                    </DialogHeader>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            const dq = Number(dispForm.dispatch_qty || 0);
                            if (dq > dispSizeStock) {
                                toast.error(`Dispatch quantity (${dq}) exceeds available balance (${dispSizeStock} Nos).`);
                                return;
                            }
                            dispMut.mutate({
                                dispatch_date: dispForm.dispatch_date,
                                product_size_id: Number(dispForm.product_size_id),
                                dispatch_qty: dq,
                                customer_name: dispForm.customer_name,
                                customer_po_number: dispForm.customer_po_number || null,
                                challan_number: dispForm.challan_number || null,
                                vehicle_number: dispForm.vehicle_number || null,
                                transporter_name: dispForm.transporter_name || null,
                                remarks: dispForm.remarks || null,
                            });
                        }}
                        className="space-y-3 text-xs"
                    >
                        <div className="rounded-lg border bg-slate-50 px-4 py-3 grid grid-cols-2 text-center">
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Available Balance</p>
                                <p className="mt-0.5 text-base font-bold text-emerald-700 tabular-nums">
                                    {dispSizeStock.toLocaleString("en-IN")} Nos
                                </p>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Remaining After Dispatch</p>
                                <p className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                                    {Math.max(0, dispSizeStock - Number(dispForm.dispatch_qty || 0)).toLocaleString("en-IN")} Nos
                                </p>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <label className="space-y-1 block">
                                <span className="font-semibold">Dispatch Date *</span>
                                <input type="date" required value={dispForm.dispatch_date} onChange={(e) => setDispForm((f) => ({ ...f, dispatch_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1 block">
                                <span className="font-semibold">Dispatch Qty (Nos) *</span>
                                <input
                                    type="number"
                                    step="any"
                                    min="0.01"
                                    required
                                    value={dispForm.dispatch_qty}
                                    onChange={(e) => setDispForm((f) => ({ ...f, dispatch_qty: e.target.value }))}
                                    placeholder={`Max ${dispSizeStock}`}
                                    className="h-9 w-full rounded-md border px-2 font-semibold"
                                />
                            </label>
                            <label className="space-y-1 block">
                                <span className="font-semibold">Customer Name *</span>
                                <input type="text" required value={dispForm.customer_name} onChange={(e) => setDispForm((f) => ({ ...f, customer_name: e.target.value }))} placeholder="Enter customer name" className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1 block">
                                <span className="font-semibold">Customer PO Number</span>
                                <input type="text" value={dispForm.customer_po_number} onChange={(e) => setDispForm((f) => ({ ...f, customer_po_number: e.target.value }))} placeholder="Optional PO No" className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1 block">
                                <span className="font-semibold">Challan Number</span>
                                <input type="text" value={dispForm.challan_number} onChange={(e) => setDispForm((f) => ({ ...f, challan_number: e.target.value }))} placeholder="Optional Challan No" className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <label className="space-y-1 block">
                                <span className="font-semibold">Vehicle Number</span>
                                <input type="text" value={dispForm.vehicle_number} onChange={(e) => setDispForm((f) => ({ ...f, vehicle_number: e.target.value }))} placeholder="Optional Vehicle No" className="h-9 w-full rounded-md border px-2" />
                            </label>
                        </div>
                        <label className="space-y-1 block">
                            <span className="font-semibold">Transporter Name</span>
                            <input type="text" value={dispForm.transporter_name} onChange={(e) => setDispForm((f) => ({ ...f, transporter_name: e.target.value }))} placeholder="Optional Transporter" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <label className="space-y-1 block">
                            <span className="font-semibold">Remarks</span>
                            <input type="text" value={dispForm.remarks} onChange={(e) => setDispForm((f) => ({ ...f, remarks: e.target.value }))} placeholder="Optional dispatch remarks" className="h-9 w-full rounded-md border px-2" />
                        </label>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setDispatchModalOpen(false)}>Cancel</Button>
                            <Button type="submit" disabled={dispMut.isPending} className="bg-slate-900 hover:bg-slate-800 text-white">Dispatch Material</Button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Multiple Opening Stock Entries Modal */}
            <Dialog open={!!multiOpeningTarget} onOpenChange={(o) => !o && setMultiOpeningTarget(null)}>
                <DialogContent className="max-w-lg">
                    <DialogHeader>
                        <DialogTitle>
                            Opening Stock Entries — {multiOpeningTarget?.coupler_size}
                        </DialogTitle>
                    </DialogHeader>
                    {multiOpeningTarget && (() => {
                        const entries = transactions.filter(
                            (t) =>
                                Number(t.product_size_id) === Number(multiOpeningTarget.product_size_id) &&
                                t.tx_type === multiOpeningTarget.txType
                        );
                        const total = entries.reduce((sum, t) => sum + Number(t.quantity || 0), 0);
                        return (
                            <div className="space-y-3 text-xs">
                                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
                                    Is item me <strong>{entries.length} Opening Stock entries</strong> alag-alag dates par hain. Total Opening Stock: <strong>{total.toLocaleString("en-IN")} Nos</strong>. Neeche se jo entry galat hai use Edit ya Delete karein.
                                </div>
                                <div className="max-h-64 overflow-auto rounded-lg border">
                                    <table className="w-full text-xs">
                                        <thead className="bg-slate-100 text-slate-700 border-b">
                                            <tr>
                                                <th className="p-2 text-center">Date</th>
                                                <th className="p-2 text-center">Quantity</th>
                                                <th className="p-2 text-left">Remarks</th>
                                                <th className="p-2 text-center">Action</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y">
                                            {entries.map((entry) => (
                                                <tr key={entry.id} className="hover:bg-slate-50">
                                                    <td className="p-2 text-center whitespace-nowrap">{entry.tx_date}</td>
                                                    <td className="p-2 text-center font-bold tabular-nums">{Number(entry.quantity || 0).toLocaleString("en-IN")} Nos</td>
                                                    <td className="p-2 text-left">{cleanRemarks(entry.remarks) || "—"}</td>
                                                    <td className="p-2 text-center">
                                                        <div className="inline-flex items-center gap-1">
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                className="h-7 px-2 text-[11px]"
                                                                onClick={() => openEditModal(entry)}
                                                            >
                                                                <Pencil className="h-3 w-3 mr-1" /> Edit
                                                            </Button>
                                                            <Button
                                                                type="button"
                                                                size="sm"
                                                                variant="outline"
                                                                className="h-7 px-2 text-[11px] text-rose-600 border-rose-200 hover:bg-rose-50"
                                                                onClick={() => setDeleteTxTarget(entry)}
                                                            >
                                                                <Trash2 className="h-3 w-3" />
                                                            </Button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                                <DialogFooter>
                                    <Button type="button" variant="outline" onClick={() => setMultiOpeningTarget(null)}>Close</Button>
                                </DialogFooter>
                            </div>
                        );
                    })()}
                </DialogContent>
            </Dialog>

            {/* Edit Transaction Modal */}
            <Dialog open={!!editingTx} onOpenChange={(o) => !o && setEditingTx(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader><DialogTitle>Edit Transaction ({TX_LABELS[editingTx?.tx_type] || editingTx?.tx_type})</DialogTitle></DialogHeader>
                    {editingTx && (
                        <form
                            onSubmit={(e) => {
                                e.preventDefault();
                                editMut.mutate({
                                    id: editingTx.id,
                                    body: {
                                        tx_date: editForm.tx_date,
                                        quantity: Number(editForm.quantity || 0),
                                        issue_qty: Number(editForm.issue_qty || 0),
                                        final_qty: Number(editForm.final_qty || 0),
                                        rejected_qty: Number(editForm.rejected_qty || 0),
                                        machine_id: editForm.machine_id ? Number(editForm.machine_id) : undefined,
                                        customer_name: editForm.customer_name,
                                        challan_number: editForm.challan_number,
                                        vehicle_number: editForm.vehicle_number,
                                        remarks: editForm.remarks,
                                    },
                                });
                            }}
                            className="space-y-3 text-xs"
                        >
                            <label className="space-y-1 block">
                                <span className="font-semibold">Date *</span>
                                <input type="date" required value={editForm.tx_date || ""} onChange={(e) => setEditForm((f) => ({ ...f, tx_date: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                            {editingTx.tx_type === "PUNCHING_TRANSFER" ? (
                                <div className="grid grid-cols-3 gap-2">
                                    <label className="space-y-1 block">
                                        <span className="font-semibold">Issue Qty *</span>
                                        <input type="number" step="any" min="0.01" required value={editForm.issue_qty} onChange={(e) => setEditForm((f) => ({ ...f, issue_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                    <label className="space-y-1 block">
                                        <span className="font-semibold">Final Qty *</span>
                                        <input type="number" step="any" min="0" required value={editForm.final_qty} onChange={(e) => setEditForm((f) => ({ ...f, final_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                    <label className="space-y-1 block">
                                        <span className="font-semibold">Rejected *</span>
                                        <input type="number" step="any" min="0" required value={editForm.rejected_qty} onChange={(e) => setEditForm((f) => ({ ...f, rejected_qty: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                </div>
                            ) : (
                                <label className="space-y-1 block">
                                    <span className="font-semibold">Quantity *</span>
                                    <input type="number" step="any" min="0.01" required value={editForm.quantity} onChange={(e) => setEditForm((f) => ({ ...f, quantity: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                </label>
                            )}
                            {editingTx.tx_type === "DISPATCH" && (
                                <div className="grid grid-cols-2 gap-2">
                                    <label className="col-span-2 space-y-1 block">
                                        <span className="font-semibold">Customer / Project *</span>
                                        <input type="text" required value={editForm.customer_name} onChange={(e) => setEditForm((f) => ({ ...f, customer_name: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                    <label className="space-y-1 block">
                                        <span className="font-semibold">Challan No</span>
                                        <input type="text" value={editForm.challan_number} onChange={(e) => setEditForm((f) => ({ ...f, challan_number: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                    <label className="space-y-1 block">
                                        <span className="font-semibold">Vehicle No</span>
                                        <input type="text" value={editForm.vehicle_number} onChange={(e) => setEditForm((f) => ({ ...f, vehicle_number: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                                    </label>
                                </div>
                            )}
                            <label className="space-y-1 block">
                                <span className="font-semibold">Remarks</span>
                                <input type="text" value={editForm.remarks || ""} onChange={(e) => setEditForm((f) => ({ ...f, remarks: e.target.value }))} className="h-9 w-full rounded-md border px-2" />
                            </label>
                            <DialogFooter>
                                <Button type="button" variant="outline" onClick={() => setEditingTx(null)}>Cancel</Button>
                                <Button type="submit" disabled={editMut.isPending}>Update &amp; Recalculate</Button>
                            </DialogFooter>
                        </form>
                    )}
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Modal */}
            <Dialog open={!!deleteTxTarget} onOpenChange={(o) => !o && setDeleteTxTarget(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader><DialogTitle>Confirm Delete Transaction</DialogTitle></DialogHeader>
                    <p className="text-sm text-muted-foreground">
                        Delete <strong>{TX_LABELS[deleteTxTarget?.tx_type]}</strong> for <strong>{deleteTxTarget?.coupler_size}</strong> ({deleteTxTarget?.tx_date})? Stock balances will be reversed and recalculated.
                    </p>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setDeleteTxTarget(null)}>Cancel</Button>
                        <Button variant="destructive" disabled={deleteMut.isPending} onClick={() => deleteMut.mutate(deleteTxTarget.id)}>
                            {deleteMut.isPending ? "Deleting..." : "Delete"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Complete Stock Ledger & Reports Modal */}
            <Dialog open={ledgerOpen} onOpenChange={setLedgerOpen}>
                <DialogContent className="max-w-6xl max-h-[90vh] flex flex-col">
                    <DialogHeader>
                        <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
                            <DialogTitle>
                                {activeTab === "semi"
                                    ? "Semi Finished Stock — Ledger & Activity"
                                    : "Final Finished Stock — Ledger & Activity"}
                            </DialogTitle>
                            <div className="flex gap-2">
                                <Button type="button" size="sm" variant="outline" onClick={handlePrintLedgerPdf}>
                                    <Printer className="mr-1.5 h-3.5 w-3.5" /> Export PDF / Print
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white"
                                    disabled={exportingExcel}
                                    onClick={async () => {
                                        setExportingExcel(true);
                                        try {
                                            await exportCouplerStockLedgerExcel({
                                                from_date: ledgerFrom || undefined,
                                                to_date: ledgerTo || undefined,
                                                product_size_id: ledgerSizeId || undefined,
                                            });
                                            toast.success("Excel downloaded.");
                                        } catch (err) {
                                            toast.error(err.message);
                                        } finally {
                                            setExportingExcel(false);
                                        }
                                    }}
                                >
                                    <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" /> {exportingExcel ? "Exporting..." : "Export Excel"}
                                </Button>
                            </div>
                        </div>
                    </DialogHeader>

                    <div className="flex flex-wrap items-end gap-3 text-xs border-b pb-3">
                        <label className="space-y-1">
                            <span className="font-semibold block">From Date</span>
                            <input type="date" value={ledgerFrom} onChange={(e) => setLedgerFrom(e.target.value)} className="h-8 rounded border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold block">To Date</span>
                            <input type="date" value={ledgerTo} onChange={(e) => setLedgerTo(e.target.value)} className="h-8 rounded border px-2" />
                        </label>
                        <label className="space-y-1">
                            <span className="font-semibold block">Item / Size</span>
                            <select value={ledgerSizeId} onChange={(e) => setLedgerSizeId(e.target.value)} className="h-8 rounded border px-2 bg-white">
                                <option value="">All Sizes</option>
                                {sizes.map((s) => <option key={s.id} value={s.id}>{s.coupler_size}</option>)}
                            </select>
                        </label>
                        <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => { setLedgerFrom(""); setLedgerTo(""); setLedgerSizeId(""); }}>
                            Reset
                        </Button>
                    </div>

                    {/* Tab-Specific Activity View (Semi Finished vs Final Finished) */}
                    {(() => {
                        const txById = new Map(transactions.map((t) => [t.id, t]));
                        if (activeTab === "semi") {
                            const sfAll = ledgerRows.filter((r) => ["SF_OPENING", "CNC_PRODUCTION", "PUNCHING_TRANSFER"].includes(r.tx_type));
                            const sfAdded = sfAll.filter((r) => ["SF_OPENING", "CNC_PRODUCTION"].includes(r.tx_type));
                            const sfIssued = sfAll.filter((r) => r.tx_type === "PUNCHING_TRANSFER");
                            const activeRows = ledgerTab === "stock" ? sfAdded : ledgerTab === "dispatches" ? sfIssued : sfAll;
                            return (
                                <>
                                    <div className="flex flex-wrap items-center gap-2 border-b pb-2.5">
                                        {[
                                            ["all", `All Activity (${sfAll.length})`],
                                            ["stock", `Opening & CNC Added (${sfAdded.length})`],
                                            ["dispatches", `Issued for Punching (${sfIssued.length})`],
                                        ].map(([k, label]) => (
                                            <button
                                                key={k}
                                                type="button"
                                                onClick={() => setLedgerTab(k)}
                                                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                                                    ledgerTab === k
                                                        ? "bg-slate-900 text-white shadow-sm"
                                                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                                                }`}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>

                                    <div className="overflow-auto flex-1 rounded border">
                                        <table className="w-full text-xs">
                                            <thead className="bg-slate-200/80 text-slate-800 sticky top-0 border-b uppercase">
                                                <tr>
                                                    <th className="p-2 text-center">Date</th>
                                                    <th className="p-2 text-center">Item / Size</th>
                                                    <th className="p-2 text-center">Type</th>
                                                    <th className="p-2 text-center">Opening Stock</th>
                                                    <th className="p-2 text-center">CNC Production</th>
                                                    <th className="p-2 text-center">Punching Issue</th>
                                                    <th className="p-2 text-center">Rejected / Returned</th>
                                                    <th className="p-2 text-center">Semi Fin. Closing</th>
                                                    <th className="p-2 text-center">Remarks</th>
                                                    <th className="p-2 text-center">Action</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y">
                                                {loadingLedger ? (
                                                    <tr><td colSpan={10} className="p-6 text-center text-slate-400">Loading semi finished activity...</td></tr>
                                                ) : activeRows.length ? activeRows.map((r) => {
                                                    const tx = txById.get(r.id);
                                                    return (
                                                    <tr key={r.id} className="hover:bg-slate-50">
                                                        <td className="p-2 text-center whitespace-nowrap">{r.tx_date}</td>
                                                        <td className="p-2 text-center font-bold">{r.coupler_size}</td>
                                                        <td className="p-2 text-center">
                                                            <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${TX_BADGE[r.tx_type] || "bg-slate-100 text-slate-700"}`}>
                                                                {TX_LABELS[r.tx_type] || r.tx_type}
                                                            </span>
                                                        </td>
                                                        <td className="p-2 text-center tabular-nums">{r.opening_stock}</td>
                                                        <td className="p-2 text-center text-blue-700 font-semibold tabular-nums">{r.cnc_production}</td>
                                                        <td className="p-2 text-center text-amber-700 font-semibold tabular-nums">{r.punching_issue}</td>
                                                        <td className="p-2 text-center text-rose-700 font-semibold tabular-nums">{r.rejected_returned}</td>
                                                        <td className="p-2 text-center font-bold text-emerald-700 tabular-nums">{r.sf_closing_balance}</td>
                                                        <td className="p-2 text-center">{cleanRemarks(r.remarks) || "—"}</td>
                                                        <td className="p-2 text-center whitespace-nowrap">
                                                            {tx ? (
                                                                <div className="inline-flex items-center gap-1">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => openEditModal(tx)}
                                                                        className="rounded border px-1.5 py-1 text-slate-600 hover:bg-slate-100"
                                                                        title="Edit Transaction"
                                                                    >
                                                                        <Pencil className="h-3 w-3" />
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setDeleteTxTarget(tx)}
                                                                        className="rounded border border-rose-200 px-1.5 py-1 text-rose-600 hover:bg-rose-50"
                                                                        title="Delete Transaction"
                                                                    >
                                                                        <Trash2 className="h-3 w-3" />
                                                                    </button>
                                                                </div>
                                                            ) : "—"}
                                                        </td>
                                                    </tr>
                                                    );
                                                }) : (
                                                    <tr><td colSpan={10} className="p-6 text-center text-slate-400">No semi finished activity found.</td></tr>
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                </>
                            );
                        }

                        const ffAll = ledgerRows.filter((r) => ["FF_OPENING", "PUNCHING_TRANSFER", "DISPATCH"].includes(r.tx_type));
                        const stockRows = ffAll.filter((r) => ["FF_OPENING", "PUNCHING_TRANSFER"].includes(r.tx_type));
                        const dispatchRows = ffAll.filter((r) => r.tx_type === "DISPATCH");
                        const activeRows = ledgerTab === "stock" ? stockRows : ffAll;
                        return (
                            <>
                                <div className="flex flex-wrap items-center gap-2 border-b pb-2.5">
                                    {[
                                        ["all", `All Activity (${ffAll.length})`],
                                        ["stock", `Stock Added & Updates (${stockRows.length})`],
                                        ["dispatches", `Dispatches (${dispatchRows.length})`],
                                    ].map(([k, label]) => (
                                        <button
                                            key={k}
                                            type="button"
                                            onClick={() => setLedgerTab(k)}
                                            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                                                ledgerTab === k
                                                    ? "bg-slate-900 text-white shadow-sm"
                                                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                                            }`}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>

                                <div className="overflow-auto flex-1 rounded border">
                                    {ledgerTab === "dispatches" ? (
                                        <table className="w-full text-xs">
                                            <thead className="bg-slate-200/80 text-slate-800 sticky top-0 border-b uppercase">
                                                <tr>
                                                    <th className="p-2 text-center">Date</th>
                                                    <th className="p-2 text-center">Item / Size</th>
                                                    <th className="p-2 text-center">Dispatch Qty</th>
                                                    <th className="p-2 text-center">Customer / Project</th>
                                                    <th className="p-2 text-center">Challan No</th>
                                                    <th className="p-2 text-center">Vehicle No</th>
                                                    <th className="p-2 text-center">Final Fin. Closing</th>
                                                    <th className="p-2 text-center">Remarks</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y">
                                                {loadingLedger ? (
                                                    <tr><td colSpan={8} className="p-6 text-center text-slate-400">Loading dispatches...</td></tr>
                                                ) : dispatchRows.length ? dispatchRows.map((r) => {
                                                    const tx = txById.get(r.id);
                                                    return (
                                                        <tr key={r.id} className="hover:bg-slate-50">
                                                            <td className="p-2 text-center whitespace-nowrap">{r.tx_date}</td>
                                                            <td className="p-2 text-center font-bold">{r.coupler_size}</td>
                                                            <td className="p-2 text-center text-emerald-700 font-bold tabular-nums">{r.dispatch} Nos</td>
                                                            <td className="p-2 text-center font-medium">{tx?.customer_name || "—"}</td>
                                                            <td className="p-2 text-center">{tx?.challan_number || "—"}</td>
                                                            <td className="p-2 text-center">{tx?.vehicle_number || "—"}</td>
                                                            <td className="p-2 text-center font-bold tabular-nums">{r.ff_closing_balance}</td>
                                                            <td className="p-2 text-center">{cleanRemarks(r.remarks) || "—"}</td>
                                                        </tr>
                                                    );
                                                }) : (
                                                    <tr><td colSpan={8} className="p-6 text-center text-slate-400">No dispatches found.</td></tr>
                                                )}
                                            </tbody>
                                        </table>
                                    ) : (
                                        <table className="w-full text-xs">
                                            <thead className="bg-slate-200/80 text-slate-800 sticky top-0 border-b uppercase">
                                                <tr>
                                                    <th className="p-2 text-center">Date</th>
                                                    <th className="p-2 text-center">Item / Size</th>
                                                    <th className="p-2 text-center">Type</th>
                                                    <th className="p-2 text-center">Opening Stock</th>
                                                    <th className="p-2 text-center">Punching Completed</th>
                                                    {ledgerTab === "all" && <th className="p-2 text-center">Dispatch</th>}
                                                    <th className="p-2 text-center">Final Fin. Closing</th>
                                                    <th className="p-2 text-center">Remarks</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y">
                                                {loadingLedger ? (
                                                    <tr><td colSpan={ledgerTab === "all" ? 8 : 7} className="p-6 text-center text-slate-400">Loading final finished activity...</td></tr>
                                                ) : activeRows.length ? activeRows.map((r) => (
                                                    <tr key={r.id} className="hover:bg-slate-50">
                                                        <td className="p-2 text-center whitespace-nowrap">{r.tx_date}</td>
                                                        <td className="p-2 text-center font-bold">{r.coupler_size}</td>
                                                        <td className="p-2 text-center">
                                                            <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${TX_BADGE[r.tx_type] || "bg-slate-100 text-slate-700"}`}>
                                                                {TX_LABELS[r.tx_type] || r.tx_type}
                                                            </span>
                                                        </td>
                                                        <td className="p-2 text-center tabular-nums">{r.opening_stock}</td>
                                                        <td className="p-2 text-center text-indigo-700 font-semibold tabular-nums">{r.punching_completed}</td>
                                                        {ledgerTab === "all" && <td className="p-2 text-center text-emerald-700 font-semibold tabular-nums">{r.dispatch}</td>}
                                                        <td className="p-2 text-center font-bold text-emerald-700 tabular-nums">{r.ff_closing_balance}</td>
                                                        <td className="p-2 text-center">{cleanRemarks(r.remarks) || "—"}</td>
                                                    </tr>
                                                )) : (
                                                    <tr><td colSpan={ledgerTab === "all" ? 8 : 7} className="p-6 text-center text-slate-400">No final finished activity found.</td></tr>
                                                )}
                                            </tbody>
                                        </table>
                                    )}
                                </div>
                            </>
                        );
                    })()}
                </DialogContent>
            </Dialog>
        </div>
    );
}
